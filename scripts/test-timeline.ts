// The clock.  →  npx tsx scripts/test-timeline.ts
//
// Both the canvas and the HUD read their state out of frameAt(), so a gap or an
// overlap between phases would desynchronize them — the codebook fading in over
// a tree that is still merging, say. These assertions walk the whole sequence
// millisecond by millisecond and check it is continuous and monotonic.

import { buildHuffman } from '../src/lib/huffman.ts';
import {
  DECODE_MS_MAX,
  GATHER_MS,
  MAX_FLASH_HZ,
  MERGE_MS,
  decodeDuration,
  ease,
  frameAt,
  isStepping,
  phaseBoundaries,
  totalDuration,
  type Phase,
} from '../src/lib/timeline.ts';
import { REEL_SPEED } from '../src/config.ts';
import { PICK_GROUPS } from '../src/lib/text.ts';
import { LONG_PROSE } from './long-messages.ts';
import { check, done } from './check.ts';

/**
 * The fastest the wall can ever be running. There is no speed control any more
 * — a live submission plays at 1× and the attract reel gets REEL_SPEED — so the
 * reel's nudge *is* the ceiling the flash limits below are checked against.
 */
const MAX_WALL_SPEED = REEL_SPEED;

const h = buildHuffman('MISSISSIPPI');

// --- the phases run in order, once each ------------------------------------
{
  const seen: Phase[] = [];
  for (let t = 0; t <= totalDuration(h) + 500; t += 10) {
    const p = frameAt(t, h).phase;
    if (seen.at(-1) !== p) seen.push(p);
  }
  check('phases run in order', seen.join('→') === 'gather→build→codes→ribbons→decode→hold', seen.join('→'));
}

// --- the build visits every merge, in order --------------------------------
{
  const steps: number[] = [];
  for (let t = 0; t <= totalDuration(h); t += 5) {
    const f = frameAt(t, h);
    if (f.phase === 'build' && steps.at(-1) !== f.step) steps.push(f.step);
  }
  check('every merge gets a beat', steps.join(',') === h.steps.map((_, i) => String(i)).join(','), steps.join(','));
  check('each beat is MERGE_MS long', frameAt(GATHER_MS + MERGE_MS * 1.5, h).step === 1);
  check('stepT sweeps 0…1 within a beat', Math.abs(frameAt(GATHER_MS + MERGE_MS * 1.5, h).stepT - 0.5) < 1e-9);
}

// --- decode is monotonic and lands exactly on the last bit -----------------
{
  let prev = -1;
  let backwards = false;
  for (let t = 0; t <= totalDuration(h) + 1000; t += 3) {
    const f = frameAt(t, h);
    if (f.decoded < prev && f.phase !== 'gather') backwards = true;
    if (f.phase === 'decode' || f.phase === 'hold') prev = f.decoded;
  }
  check('the walker never runs backwards', !backwards);
  check('it starts at zero bits', frameAt(totalDuration(h) - decodeDuration(h) + 1, h).decoded === 0);
  check('it ends on the last bit', frameAt(totalDuration(h) + 1, h).decoded === h.encoded.length);
  check('hold is where it stays', frameAt(totalDuration(h) * 10, h).phase === 'hold');
}

// --- speed scales the whole thing, not just part of it ---------------------
{
  // At double speed, GATHER_MS of wall time is 2 × GATHER_MS of sequence: the
  // gather is over and 1500ms of merges (two 700ms beats) have gone by.
  const fast = frameAt(GATHER_MS, h, 2);
  check('double speed is two merges in by GATHER_MS', fast.phase === 'build' && fast.step === 2,
    `${fast.phase} ${fast.step}`);
  check('speed 1 is exactly at the build boundary', frameAt(GATHER_MS, h).phase === 'build');
  const slow = frameAt(GATHER_MS, h, 0.5);
  check('half speed is still gathering', slow.phase === 'gather');
}

// --- before the start, and a longer message --------------------------------
{
  check('negative time clamps to the start', frameAt(-9999, h).phase === 'gather' && frameAt(-9999, h).t === 0);
  const long = buildHuffman('THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG AND THEN SOME MORE');
  // A 300-bit message walked at DECODE_MS_PER_BIT would outlast the visitor's
  // slot, so the walk is capped — which is also what puts a message this long
  // into the summarized mode rather than the stepped one.
  check('long messages cap the decode walk', decodeDuration(long) <= DECODE_MS_MAX, `${decodeDuration(long)}ms`);
  check('and still finish inside a Footron lifetime', totalDuration(long) < 240_000);
}

// --- the HUD's timers agree with the canvas's clock ------------------------
{
  // The panels are revealed by setTimeout while the canvas reads frameAt() every
  // frame. If these two disagreed, the codebook would fade in over a tree that
  // was still merging.
  const bounds = phaseBoundaries(h);
  check('boundaries cover every phase once', bounds.map((b) => b.phase).join('→') ===
    'gather→build→codes→ribbons→decode→hold');
  check('boundaries are in ascending order', bounds.every((b, i) => i === 0 || b.at > bounds[i - 1].at));
  const mismatch = bounds.filter((b) => frameAt(b.at + 1, h).phase !== b.phase);
  check('the canvas is in that phase one ms after each boundary', mismatch.length === 0,
    mismatch.map((b) => b.phase).join(','));
  check('and not before it', bounds.slice(1).every((b) => frameAt(b.at - 1, h).phase !== b.phase));

  // A single-symbol message has no merges, so `build` is zero-length. Both
  // clocks must skip it the same way rather than one of them stalling there.
  const solo = buildHuffman('AAAA');
  const soloBounds = phaseBoundaries(solo);
  check('a message with no merges has a zero-length build',
    soloBounds[1].at === soloBounds[2].at);
  check('and the canvas never reports building it', frameAt(soloBounds[1].at, solo).phase !== 'build');
}

// --- the flash limit -------------------------------------------------------
//
// A safety assertion, not a cosmetic one. The decode walker lights the path from
// the root down to a leaf in accent: metres of bright line and a filled tile, on
// a 2.7m screen at a viewing distance of about one. Large, high-contrast and
// 3–60 Hz is what provokes photosensitive seizures.
//
// There are two walk modes and the limit has to hold in both, so the invariant
// is stated once and checked whichever way a given message goes:
//
//   stepping   the path grows one edge per bit and resets once per symbol, so
//              its rate is the bit rate — which is what `isStepping` gates.
//   summarized the path is relit whole, from `lit`, which is quantized.
//
// Checked against the wall clock and at both speeds the wall can actually run:
// a live submission at 1×, and the reel's nudge on top of it.
{
  const minGapMs = 1000 / MAX_FLASH_HZ;

  // The last of these is longer than anything on the menu — the page-length
  // picks are gone, but the summarized mode is still reachable over the socket,
  // and it is the mode the flash limit was written for.
  for (const text of ['BANANA', 'MISSISSIPPI', 'TO BE OR NOT TO BE', LONG_PROSE]) {
    const m = buildHuffman(text);
    const name = text.length > 20 ? `${text.length} chars` : text;

    for (const speed of [1, MAX_WALL_SPEED]) {
      const label = `${name} at ${speed}×`;

      if (isStepping(m, speed)) {
        // Every frame of the phase must agree with the mode the message was
        // classified into, or the renderer draws one and the limit guards the
        // other.
        const disagrees = [];
        for (let ms = 0; ms <= totalDuration(m) / speed; ms += 7) {
          const f = frameAt(ms, m, speed);
          if (f.phase === 'decode' && !f.stepping) disagrees.push(ms);
        }
        check(`${label} steps, and every frame says so`, disagrees.length === 0);

        const rate = m.encoded.length / (decodeDuration(m) / speed / 1000);
        check(
          `${label} steps through ${rate.toFixed(2)} bits a second, under ${MAX_FLASH_HZ}`,
          rate <= MAX_FLASH_HZ
        );
      } else {
        // Measured as the shortest gap between two relights, not as a count over
        // the whole phase: a ten-bit message decodes in well under a second, and
        // a rate averaged over a window shorter than one tick says nothing about
        // whether two flashes landed on top of each other.
        let gap = Infinity;
        let prev = -1;
        let prevAt = -Infinity;
        // One-millisecond steps of real time: sampling coarser than the wall
        // refreshes could step straight over a flash and call it clean.
        for (let ms = 0; ms <= totalDuration(m) / speed; ms++) {
          const f = frameAt(ms, m, speed);
          if (f.phase !== 'decode') continue;
          if (prev === -1) {
            prev = f.lit;
            continue;
          }
          if (f.lit !== prev) {
            gap = Math.min(gap, ms - prevAt);
            prev = f.lit;
            prevAt = ms;
          }
        }
        check(
          `${label} summarizes, never relighting twice inside ${minGapMs.toFixed(0)}ms`,
          // Sampled on integer milliseconds, so a gap of exactly 1000/3 reads as 333.
          gap >= Math.floor(minGapMs),
          gap === Infinity ? 'never relights' : `${gap.toFixed(0)}ms`
        );
      }
    }
  }

  // --- and a strike always reaches a letter -------------------------------
  //
  // The fast mode's whole claim. `lit` used to be a quantized bit count, which
  // lands wherever the clock happens to fall — five bits into a seven-bit letter
  // is a route to nowhere, held still for a third of a second. Snapped back to a
  // symbol boundary it is always a complete root-to-leaf path, so what the wall
  // lights is always the letter the decoded line just printed.
  for (const text of ['TO BE OR NOT TO BE', 'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG', LONG_PROSE]) {
    const m = buildHuffman(text);
    const name = text.length > 20 ? `${text.length} chars` : text;
    const ends = new Set(m.symbolEnds);
    const stubs: number[] = [];
    const strays: number[] = [];

    for (let ms = 0; ms <= totalDuration(m); ms += 3) {
      const f = frameAt(ms, m);
      if (f.phase !== 'decode' || f.stepping) continue;
      // Bit 0 is "no letter yet", which is the one legitimate stopping place
      // that isn't a boundary. Anything else has to be one.
      if (f.lit !== 0 && !ends.has(f.lit)) stubs.push(f.lit);
      if (f.strike < 0 || f.strike >= 1) strays.push(f.strike);
    }

    check(`${name}: every strike lands on a whole letter`, stubs.length === 0,
      stubs.length ? `stopped mid-symbol at bit ${stubs[0]}` : '');
    check(`${name}: the decay stays inside one interval`, strays.length === 0);
  }

  // Nearly every letter of a sentence gets a bolt of its own. It cannot be
  // every letter: strikes are capped at MAX_FLASH_HZ and a sentence can spell
  // out faster than that, so where two letters finish inside one interval the
  // second one takes the strike. That is the trade the cap forces, and 80% is
  // the line below which the fast mode would be sampling rather than reading.
  for (const text of ['TO BE OR NOT TO BE', 'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG']) {
    const m = buildHuffman(text);
    const struck = new Set<number>();
    for (let ms = 0; ms <= totalDuration(m); ms++) {
      const f = frameAt(ms, m);
      if (f.phase === 'decode' && !f.stepping && f.lit > 0) struck.add(f.lit);
    }
    const share = struck.size / m.symbolEnds.length;
    check(`"${text.slice(0, 18)}…": most letters get a bolt of their own`, share >= 0.8,
      `${struck.size}/${m.symbolEnds.length} — ${(share * 100).toFixed(0)}%`);
  }

  // The strike decays instead of holding and cutting out, which is the other
  // half of the flash question — rate is capped upstream, this is amplitude.
  {
    const m = buildHuffman(LONG_PROSE);
    const decodeAt = totalDuration(m) - decodeDuration(m);
    const gap = 1000 / MAX_FLASH_HZ;
    const fresh = frameAt(decodeAt + gap * 2 + 4, m);
    const aged = frameAt(decodeAt + gap * 3 - 4, m);
    check('a strike is freshest when it lands and oldest just before the next',
      fresh.strike < 0.2 && aged.strike > 0.8, `${fresh.strike.toFixed(2)} → ${aged.strike.toFixed(2)}`);
    check('and a stepped walk has no decay to apply',
      frameAt(GATHER_MS + 1, buildHuffman('BANANA')).strike === 0);
  }

  // The merge highlight is capped by the speed ceiling instead: one arm-and-fade
  // per merge, so its rate is exactly speed/MERGE_MS.
  check(
    `the build cannot be driven past ${MAX_FLASH_HZ} Hz either`,
    (MAX_WALL_SPEED * 1000) / MERGE_MS <= MAX_FLASH_HZ,
    `${((MAX_WALL_SPEED * 1000) / MERGE_MS).toFixed(1)} Hz at ${MAX_WALL_SPEED}×`
  );
}

// --- the two walk modes ----------------------------------------------------
{
  // The line the exhibit is meant to draw: every single word gets the descent
  // you can follow, and it survives the reel's nudge. If a tuning change moves
  // DECODE_MS_PER_BIT or DECODE_MS_MAX, this is what notices.
  const words = PICK_GROUPS.find((g) => g.label === 'words')!;
  for (const { label, text } of words.items) {
    const m = buildHuffman(text);
    check(`"${label}" is walked bit by bit, even in the reel`, isStepping(m, REEL_SPEED));
  }

  // …and a page cannot be, which is the whole reason there are two modes. No
  // pick is this long any more; a phone can still send one.
  const m = buildHuffman(LONG_PROSE);
  check('a page is too fast to walk, and says so', !isStepping(m, 1),
    `${(m.encoded.length / (decodeDuration(m) / 1000)).toFixed(0)} bits/s`);
  check('and its fractional position still runs the full length',
    frameAt(totalDuration(m) - 1, m).bit > m.encoded.length - 2);
}

// --- easing ----------------------------------------------------------------
{
  check('ease is clamped at both ends', ease(-5) === 0 && ease(5) === 1);
  check('ease is symmetric about its midpoint', Math.abs(ease(0.5) - 0.5) < 1e-12);
}

done();
