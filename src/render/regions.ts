/**
 * Carving the wall up.
 *
 * The wall is 2736 × 1216 — about 2.25:1, far wider than it is tall. That drives
 * every choice here. The tree is drawn top-down so its leaves spread across the
 * width there is plenty of, rather than fanning right into the height there
 * isn't. The two bit-ribbons run nearly the full width, because a length
 * comparison is exactly what a very wide screen is good at showing.
 *
 * Everything is a fraction of the viewport, so a 16:9 laptop gets a squarer but
 * still correct version of the same picture.
 */

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Regions {
  w: number;
  h: number;
  pad: number;
  /** Baseline the message text sits on, before its letters fall. */
  messageY: number;
  /** The tree grows upward into this box; its leaves sit on the bottom edge. */
  tree: Rect;
  /** Frequency stacks hang below the leaf row. */
  histogram: Rect;
  ascii: Rect;
  huffman: Rect;
  /** Where decoded letters are printed as the walker produces them. */
  decodeY: number;
}

/**
 * Footron's placard draws a QR code over the bottom-left corner (192px wide,
 * inset 20px). Nothing of ours may land inside this margin on the wall.
 */
export const QR_GUARD = 236;

/**
 * A four-leaf tree spread across 1,700 px of wall is mostly empty space with
 * some hairlines in it. Capping the per-leaf slot keeps small trees compact and
 * solid; a wide alphabet still gets the full width.
 */
export const MAX_SLOT = 210;

export function regionsFor(w: number, h: number, leaves = 8): Regions {
  const pad = Math.max(20, w * 0.012);
  const leafRow = h * 0.58;
  const ribbonLeft = Math.max(w * 0.09, QR_GUARD + pad);
  const ribbonRight = w * 0.94;
  const ribbonH = Math.max(16, h * 0.034);

  const fullW = w * 0.62;
  const treeW = Math.min(fullW, Math.max(1, leaves) * MAX_SLOT);
  const treeX = w / 2 - treeW / 2;
  const treeTop = h * 0.22;

  // Labels sit above their ribbon, so each ribbon needs a label's worth of
  // clearance over it — hence the 2.1× stride rather than a snug stack.
  const asciiY = h * 0.76;
  const huffmanY = asciiY + ribbonH * 2.1;

  return {
    w,
    h,
    pad,
    messageY: h * 0.145,
    tree: { x: treeX, y: treeTop, w: treeW, h: leafRow - treeTop },
    histogram: { x: treeX, y: leafRow, w: treeW, h: h * 0.09 },
    ascii: { x: ribbonLeft, y: asciiY, w: ribbonRight - ribbonLeft, h: ribbonH },
    huffman: { x: ribbonLeft, y: huffmanY, w: ribbonRight - ribbonLeft, h: ribbonH },
    decodeY: huffmanY + ribbonH * 2.4,
  };
}
