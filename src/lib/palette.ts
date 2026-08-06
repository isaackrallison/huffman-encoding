/**
 * Colors.
 *
 * Letters are a **categorical** encoding, not a magnitude one — "S" is not more
 * than "M", it is simply a different thing — so this is a categorical palette
 * cycled by frequency rank, not a sequential ramp. (Contrast ../Planes, which
 * uses a lightness ramp because altitude *is* a magnitude.) Frequency is carried
 * by node size and by the printed count, so color never has to encode it.
 *
 * Rank order rather than alphabet order means the letters that dominate a given
 * message always land on the first, most-separated slots. With ≤ 8 distinct
 * letters — most short submissions — no color repeats at all.
 *
 * Every colored mark also carries its letter as text, so the palette is a
 * wayfinding aid rather than the only channel; nothing is lost to color-vision
 * deficiency or to a wall panel that has drifted warm.
 */

/** Validated 8-slot categorical palette for dark backgrounds. */
export const LETTER_COLORS = [
  '#7dd3fc', // sky
  '#fca5a5', // coral
  '#86efac', // mint
  '#fcd34d', // amber
  '#c4b5fd', // violet
  '#f9a8d4', // rose
  '#5eead4', // teal
  '#fdba74', // orange
] as const;

export const BG = '#06070f';
export const INK = '#eceef8';
export const INK_MUTED = '#8a90ad';
export const ACCENT = '#7dd3fc';
/** Internal (non-letter) nodes carry no symbol, so they stay neutral. */
export const BRANCH = '#5b6484';
export const BRANCH_HOT = '#aab4d8';
/** The code table: overhead, not message, so it is deliberately colourless. */
export const OVERHEAD = '#6b7599';
/** For the case where the table costs more than the code saves. */
export const WARN = '#f0a882';

/**
 * symbol → color, assigned by descending frequency. `ranked` is the
 * heaviest-first symbol list, i.e. `Huffman.counts`.
 */
export function letterColors(ranked: { symbol: string }[]): Map<string, string> {
  const out = new Map<string, string>();
  ranked.forEach((c, i) => out.set(c.symbol, LETTER_COLORS[i % LETTER_COLORS.length]));
  return out;
}

/** `#rrggbb` at `alpha`, for glows and fills without a second palette. */
export function alpha(hex: string, a: number): string {
  const n = parseInt(hex.slice(1), 16);
  // Clamped rather than trusted: callers scale alpha by animation factors, and
  // canvas silently drops a fill whose rgba() string is out of range — which
  // shows up as a mark that vanishes at exactly its brightest moment.
  const c = Math.min(1, Math.max(0, a));
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${c})`;
}
