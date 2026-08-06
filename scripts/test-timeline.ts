// The clock.  →  npx tsx scripts/test-timeline.ts
//
// Both the canvas and the HUD read their state out of frameAt(), so a gap or an
// overlap between phases would desynchronize them — the codebook fading in over
// a tree that is still merging, say. These assertions walk the whole sequence
// millisecond by millisecond and check it is continuous and monotonic.

import { buildHuffman } from '../src/lib/huffman.ts';
import {
  GATHER_MS,
  MERGE_MS,
  decodeDuration,
  ease,
  frameAt,
  phaseBoundaries,
  totalDuration,
  type Phase,
} from '../src/lib/timeline.ts';
import { check, done } from './check.ts';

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
  // A 300-bit message decoded at 70ms a bit would outlast the visitor's slot.
  check('long messages cap the decode walk', decodeDuration(long) <= 7000, `${decodeDuration(long)}ms`);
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

// --- easing ----------------------------------------------------------------
{
  check('ease is clamped at both ends', ease(-5) === 0 && ease(5) === 1);
  check('ease is symmetric about its midpoint', Math.abs(ease(0.5) - 0.5) < 1e-12);
}

done();
