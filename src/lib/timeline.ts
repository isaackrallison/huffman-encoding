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
 *   decode   a walker re-reads those bits back into letters
 *   hold     finished; waits for the next submission
 */
import type { Huffman } from './huffman.ts';

export type Phase = 'gather' | 'build' | 'codes' | 'ribbons' | 'decode' | 'hold';

export const GATHER_MS = 1500;
/** One merge. Slow enough to follow a single pair, fast enough that 20 don't drag. */
export const MERGE_MS = 700;
export const CODES_MS = 900;
export const RIBBONS_MS = 1000;
/** Per encoded bit, then capped — a 200-bit message shouldn't take 20 seconds to re-read. */
export const DECODE_MS_PER_BIT = 70;
export const DECODE_MS_MAX = 7000;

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
  /** Total elapsed, unscaled by speed — for ambient motion that shouldn't slow down. */
  elapsed: number;
}

export function decodeDuration(h: Huffman): number {
  return Math.min(DECODE_MS_MAX, h.encoded.length * DECODE_MS_PER_BIT);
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

  let t = scaled;
  const frame: Frame = { phase: 'hold', t: 1, step: h.steps.length, stepT: 0, decoded: h.encoded.length, elapsed };

  if (t < GATHER_MS) {
    return { ...frame, phase: 'gather', t: t / GATHER_MS, step: 0, stepT: 0, decoded: 0 };
  }
  t -= GATHER_MS;

  if (t < buildMs) {
    const step = Math.floor(t / MERGE_MS);
    return { ...frame, phase: 'build', t: t / Math.max(1, buildMs), step, stepT: (t % MERGE_MS) / MERGE_MS, decoded: 0 };
  }
  t -= buildMs;

  if (t < CODES_MS) return { ...frame, phase: 'codes', t: t / CODES_MS, decoded: 0 };
  t -= CODES_MS;

  if (t < RIBBONS_MS) return { ...frame, phase: 'ribbons', t: t / RIBBONS_MS, decoded: 0 };
  t -= RIBBONS_MS;

  if (t < decodeMs) {
    const p = t / decodeMs;
    return { ...frame, phase: 'decode', t: p, decoded: Math.floor(p * h.encoded.length) };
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
