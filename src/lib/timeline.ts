/**
 * The clock the whole exhibit runs on.
 *
 * Every submission plays the same five-act sequence, and both the canvas and
 * the HUD read their state out of this one pure function of elapsed time. That
 * keeps them in step without either owning the other, and it means the sequence
 * can be tested — and scrubbed to any moment — without a browser.
 *
 * Acts, in order:
 *   gather   the message's letters fly down into frequency stacks
 *   build    one merge per beat, the queue collapsing into a tree
 *   codes    the codebook is read off the finished tree
 *   ribbons  the message redrawn as bits, against its 8-bit ASCII twin
 *   decode   a walker re-reads those bits back into letters — stepping down the
 *            tree where there is time for it, striking root-to-leaf where there
 *            isn't (see `Frame.stepping`)
 *   hold     finished; waits for the next submission
 */
import type { Huffman } from './huffman.ts';

export type Phase = 'gather' | 'build' | 'codes' | 'ribbons' | 'decode' | 'hold';

export const GATHER_MS = 1500;
/** One merge. Slow enough to follow a single pair, fast enough that 20 don't drag. */
export const MERGE_MS = 700;
export const CODES_MS = 900;
export const RIBBONS_MS = 1000;
/**
 * Per encoded bit, then capped.
 *
 * This is the pace of the payoff — the walker re-reading the bitstream back into
 * letters, which is the step that shows the code isn't merely short but
 * unambiguous. At 70ms a bit it was a blur: fourteen decisions a second, far too
 * fast to follow a single one down the tree. Two fifths of a second per bit is a
 * pace you can actually watch a branch being taken at, and it is what lets the
 * full descent be drawn again rather than summarized. See MAX_FLASH_HZ.
 *
 * Set at 400 rather than the 334 the flash limit would strictly allow, so that
 * the reel's 1.15× nudge still leaves the walk inside it — a demo loop that
 * silently lost the stepped descent would mean most visitors never saw it.
 */
export const DECODE_MS_PER_BIT = 400;
/**
 * …but a long message still has to finish inside a visitor's attention span.
 *
 * This is also what draws the line between the two walk modes: 12s at 400ms a
 * bit is 30 bits, so every single word and every synthetic string on the menu
 * gets the full descent, and sentences and pages get the summarized sweep. One
 * word, one walk you can follow, is a line worth having land on a round number.
 */
export const DECODE_MS_MAX = 12_000;

/**
 * The most times a second anything large and bright on the wall may change.
 *
 * This is a safety limit, not a taste one. The decode walker lights the path
 * from the root down to a leaf in accent — metres of bright line and a filled
 * tile, on a 2.7m screen someone may be standing right in front of. Large, high
 * contrast, 3–60 Hz is the combination that provokes photosensitive seizures,
 * and three per second is the ceiling in WCAG 2.3.1 and the Harding test.
 *
 * Everything the walker does is held under it, by one of two means depending on
 * how fast the bits are going by — see `Frame.stepping`. Note that the limit is
 * on how often something may change, not on what it may show: the fast mode
 * strikes three times a second at most, but every strike it does draw runs the
 * whole way from the root to a letter. Showing less of the tree was never what
 * bought the safety.
 */
export const MAX_FLASH_HZ = 3;

export interface Frame {
  phase: Phase;
  /** Progress through the current phase, 0…1. */
  t: number;
  /** Merges completed. During `build` this is the index of the merge in flight. */
  step: number;
  /** Progress through the merge in flight, 0…1 (0 outside `build`). */
  stepT: number;
  /** Encoded bits consumed by the decode walker so far. */
  decoded: number;
  /**
   * `decoded` with its fraction kept — where the walker is *between* two nodes,
   * so the descent can be drawn as movement down an edge rather than as a jump
   * from one lit path to the next.
   */
  bit: number;
  /**
   * Whether the walk is slow enough to draw bit by bit.
   *
   * A short word decodes at DECODE_MS_PER_BIT and every branch can be followed.
   * A page has three thousand bits to get through inside DECODE_MS_MAX, which is
   * hundreds a second — too fast to see a single decision, and far too fast to
   * light the path for each one. So there are two modes, and this says which:
   *
   *   stepping   the marker glides down one edge at a time, edges light behind
   *              it as it passes and fade at the end of each symbol. Movement,
   *              not blinking, and gated to MAX_FLASH_HZ bits a second.
   *   striking   no descent to follow, so the whole path lands at once, like a
   *              bolt: root to leaf, on the letter it just spelled, no more than
   *              MAX_FLASH_HZ times a second — `lit` rather than `decoded`.
   *
   * The threshold is the same number in both cases, which is not a coincidence:
   * the rate at which a descent stops being followable is about the rate at
   * which relighting it starts being a flash.
   */
  stepping: boolean;
  /**
   * `decoded`, held still between strikes — and snapped **back to the end of a
   * symbol**, which is the whole character of the fast mode.
   *
   * Quantizing the bit count alone is what this used to do, and it produced the
   * thing that made the fast mode read as a slideshow: a tick lands 5 bits into
   * a 7-bit letter, so the wall lights two-thirds of a route to nowhere, holds
   * that still for a third of a second, and does it again somewhere else. Every
   * frame was a legible picture of the decode and none of them was a picture of
   * a *letter*.
   *
   * Snapping down to `Huffman.symbolEnds` costs the last part-symbol of each
   * tick and buys the only reading that matters: a path lit here always runs
   * root to leaf, and the leaf it ends on is the letter that just appeared on
   * the decoded line. See `strike` for the other half of it.
   */
  lit: number;
  /**
   * How long ago this strike landed, 0…1 across the interval before the next.
   *
   * 0 at the instant the bolt lands, 1 just before the following one. The
   * renderer decays the path's brightness across it, so a strike reads as an
   * event with a direction in time rather than as a lamp switched on for 333ms
   * and off again — and it lowers the luminance step at the moment of the
   * switch, which is the half of the flash question rate alone doesn't answer.
   *
   * 0 whenever the walk is `stepping`: there is nothing to decay, the descent
   * itself is the movement.
   */
  strike: number;
  /** Total elapsed, unscaled by speed — for ambient motion that shouldn't slow down. */
  elapsed: number;
}

/**
 * Whether this message's descent can be drawn bit by bit at this speed.
 *
 * Measured against the wall clock, so asking for 2× can't push the walk past the
 * rate the limit exists to hold it under — it drops to the summarized mode
 * instead, which is capped by construction.
 */
export function isStepping(h: Huffman, speed = 1): boolean {
  const seconds = decodeDuration(h) / speed / 1000;
  return h.encoded.length / seconds <= MAX_FLASH_HZ;
}

export function decodeDuration(h: Huffman): number {
  return Math.min(DECODE_MS_MAX, h.encoded.length * DECODE_MS_PER_BIT);
}

/**
 * The last symbol boundary at or before `bits`.
 *
 * Binary search rather than a scan: a page is three thousand bits and this is
 * asked once a frame, sixty times a second.
 *
 * Zero means no symbol has finished yet — the first strike waits for the first
 * whole letter, which is a beat at most and is the difference between opening
 * on a letter and opening on a stub of a route.
 */
export function onSymbolBoundary(h: Huffman, bits: number): number {
  if (bits >= h.encoded.length) return h.encoded.length;
  let lo = 0;
  let hi = h.symbolEnds.length - 1;
  let found = 0;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (h.symbolEnds[mid] <= bits) {
      found = h.symbolEnds[mid];
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return found;
}

/** Total run length in ms at speed 1, excluding the open-ended `hold`. */
export function totalDuration(h: Huffman): number {
  return (
    GATHER_MS + h.steps.length * MERGE_MS + CODES_MS + RIBBONS_MS + decodeDuration(h)
  );
}

/**
 * When each phase starts, in ms at speed 1.
 *
 * The canvas reads the timeline every frame, but the HUD is React and only
 * changes at these six moments — so it schedules a timer for each one instead of
 * asking the animation loop what time it is sixty times a second.
 */
export function phaseBoundaries(h: Huffman): { phase: Phase; at: number }[] {
  const build = GATHER_MS + h.steps.length * MERGE_MS;
  const codes = build + CODES_MS;
  const ribbons = codes + RIBBONS_MS;
  return [
    { phase: 'gather', at: 0 },
    { phase: 'build', at: GATHER_MS },
    { phase: 'codes', at: build },
    { phase: 'ribbons', at: codes },
    { phase: 'decode', at: ribbons },
    { phase: 'hold', at: ribbons + decodeDuration(h) },
  ];
}

/**
 * Where the sequence is, `elapsed` ms after a submission landed.
 *
 * `speed` scales the whole thing; the phone can nudge it, and the reel runs
 * a touch faster than a live submission so an unattended wall cycles more.
 */
export function frameAt(elapsed: number, h: Huffman, speed = 1): Frame {
  const scaled = Math.max(0, elapsed) * speed;
  const buildMs = h.steps.length * MERGE_MS;
  const decodeMs = decodeDuration(h);

  const stepping = isStepping(h, speed);

  let t = scaled;
  const frame: Frame = {
    phase: 'hold',
    t: 1,
    step: h.steps.length,
    stepT: 0,
    decoded: h.encoded.length,
    bit: h.encoded.length,
    stepping,
    lit: h.encoded.length,
    strike: 0,
    elapsed,
  };
  const before = { decoded: 0, bit: 0, lit: 0, strike: 0 };

  if (t < GATHER_MS) {
    return { ...frame, ...before, phase: 'gather', t: t / GATHER_MS, step: 0, stepT: 0 };
  }
  t -= GATHER_MS;

  if (t < buildMs) {
    const step = Math.floor(t / MERGE_MS);
    return { ...frame, ...before, phase: 'build', t: t / Math.max(1, buildMs), step, stepT: (t % MERGE_MS) / MERGE_MS };
  }
  t -= buildMs;

  if (t < CODES_MS) return { ...frame, ...before, phase: 'codes', t: t / CODES_MS };
  t -= CODES_MS;

  if (t < RIBBONS_MS) return { ...frame, ...before, phase: 'ribbons', t: t / RIBBONS_MS };
  t -= RIBBONS_MS;

  if (t < decodeMs) {
    const p = t / decodeMs;
    // The strike interval follows real seconds on the wall, not scaled ones:
    // speeding the sequence up must not speed the flashing up with it.
    const gap = 1000 / MAX_FLASH_HZ;
    const ticks = (t / speed) / gap;
    const tick = Math.floor(ticks) * gap * speed;
    return {
      ...frame,
      phase: 'decode',
      t: p,
      bit: p * h.encoded.length,
      decoded: Math.floor(p * h.encoded.length),
      lit: onSymbolBoundary(h, Math.floor((tick / decodeMs) * h.encoded.length)),
      // Held at 0 while stepping — the descent is its own movement, and decaying
      // it as well would dim the very edge the marker is travelling down.
      strike: stepping ? 0 : ticks - Math.floor(ticks),
    };
  }

  return frame;
}

/** Smoothstep — used everywhere a value eases between two layouts. */
export function ease(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

/** Overshooting ease for things that land with a little weight. */
export function easeBack(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  const s = 1.6;
  const u = c - 1;
  return 1 + u * u * ((s + 1) * u + s);
}
