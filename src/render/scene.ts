/**
 * Everything drawn to the canvas, for one moment of the timeline.
 *
 * `draw()` is a pure function of (Huffman, Frame, size) — it holds no state
 * between calls and never mutates its inputs, so a frame can be re-rendered
 * from scratch after a resize and the whole scene can be scrubbed to any time.
 *
 * The scene is a single continuous picture, read top to bottom:
 *
 *   the message  →  falls into frequency stacks  →  the stacks merge upward
 *   into a tree  →  the tree is read back out as two bit-ribbons  →  a walker
 *   re-reads the shorter one and recovers the message it started as.
 */
import {
  decode,
  depth,
  leavesOf,
  type Branch,
  type HuffNode,
  type Huffman,
} from '../lib/huffman.ts';
import { forestAt, layoutForest, type Point } from '../lib/treeLayout.ts';
import {
  ACCENT,
  BRANCH,
  BRANCH_HOT,
  INK,
  INK_MUTED,
  OVERHEAD,
  WARN,
  alpha,
  letterColors,
} from '../lib/palette.ts';
import { displaySymbol } from '../lib/text.ts';
import { ease, easeBack, type Frame } from '../lib/timeline.ts';
import { regionsFor, type Rect, type Regions } from './regions.ts';
import { SHOW_TABLE_COST } from '../config.ts';

const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
const SANS = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Radius of the smallest branch node; heavier nodes grow from here. */
const NODE_MIN_R = 9;
const NODE_MAX_R = 30;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - h / 2, w, h, r);
}

function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number): void {
  ctx.font = `600 ${size}px ${SANS}`;
  ctx.fillStyle = INK_MUTED;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.letterSpacing = `${size * 0.14}px`;
  ctx.fillText(text, x, y);
  ctx.letterSpacing = '0px';
}

// ---------------------------------------------------------------------------
// positions
// ---------------------------------------------------------------------------

/**
 * Where every node sits — for the whole run, not for a moment.
 *
 * Because leaves are laid out in the finished tree's order from the first frame
 * and every branch sits at the midpoint of its children, a node's position is
 * the same at every step of the build. There is nothing to interpolate: nodes
 * appear at the place they will keep, and the row underneath them never moves.
 *
 * `frame` is unused for that reason, and kept in the signature because the
 * caller shouldn't have to know that positions are static.
 */
export function positionsAt(h: Huffman, _frame: Frame, tree: Rect): Map<number, Point> {
  return layoutForest([h.root], tree, leavesOf(h.root).length, depth(h.root));
}

/** Ids of nodes that exist on screen at this moment. */
function visibleNodes(h: Huffman, frame: Frame): Set<number> {
  const live = new Set<number>();
  const add = (n: HuffNode) => {
    live.add(n.id);
    if (n.kind === 'branch') {
      add(n.left);
      add(n.right);
    }
  };
  const done = frame.phase === 'gather' ? 0 : frame.phase === 'build' ? frame.step + 1 : h.steps.length;
  for (const r of forestAt(h.root, h.steps, done, h.nodes)) add(r);
  return live;
}

// ---------------------------------------------------------------------------
// pieces
// ---------------------------------------------------------------------------

function drawMessage(
  ctx: CanvasRenderingContext2D,
  R: Regions,
  h: Huffman,
  frame: Frame,
  colors: Map<string, string>,
  pos: Map<number, Point>
): void {
  const size = Math.min(R.h * 0.052, (R.w * 0.62) / Math.max(10, h.text.length) * 1.4);
  ctx.font = `700 ${size}px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const chars = [...h.text];
  const cw = size * 0.66;
  const x0 = R.w / 2 - (chars.length * cw) / 2 + cw / 2;

  // The headline stays put — it is what the visitor typed, and it has to remain
  // readable while its own letters are also falling into the histogram.
  const leafByStr = new Map(leavesOf(h.root).map((l) => [l.symbol, l]));

  chars.forEach((ch, i) => {
    const x = x0 + i * cw;
    ctx.fillStyle = alpha(colors.get(ch) ?? INK, frame.phase === 'gather' ? 0.95 : 0.45);
    ctx.fillText(displaySymbol(ch), x, R.messageY);

    if (frame.phase !== 'gather') return;
    // A copy of each letter falls into its stack, staggered so the message
    // drains left to right rather than collapsing all at once.
    const leaf = leafByStr.get(ch);
    const target = leaf && pos.get(leaf.id);
    if (!target) return;
    const stagger = chars.length > 1 ? (i / (chars.length - 1)) * 0.35 : 0;
    const t = ease(Math.min(1, Math.max(0, (frame.t - stagger) / 0.65)));
    if (t <= 0) return;
    const fy = lerp(R.messageY, R.histogram.y + R.histogram.h * 0.55, t);
    const fx = lerp(x, target.x, t);
    ctx.fillStyle = alpha(colors.get(ch) ?? INK, 0.9 * (1 - t * 0.6));
    ctx.font = `700 ${size * (1 - 0.35 * t)}px ${MONO}`;
    ctx.fillText(displaySymbol(ch), fx, fy);
    ctx.font = `700 ${size}px ${MONO}`;
  });
}

/** How big a letter tile is — shared, because the histogram hangs off it. */
function tileSize(R: Regions, leafCount: number): { w: number; h: number } {
  const slotW = R.histogram.w / Math.max(1, leafCount);
  // 0.72 rather than a snug fit: tiles slide past each other as the queue sorts,
  // and a wide alphabet needs the air between them to stay countable.
  const w = Math.min(slotW * 0.72, 56);
  return { w, h: Math.min(w, R.h * 0.052) };
}

/** Frequency stacks: one cell per occurrence, hanging below the leaf row. */
function drawHistogram(
  ctx: CanvasRenderingContext2D,
  R: Regions,
  h: Huffman,
  frame: Frame,
  colors: Map<string, string>,
  pos: Map<number, Point>
): void {
  const leaves = leavesOf(h.root);
  const slotW = R.histogram.w / Math.max(1, leaves.length);
  const barW = Math.min(slotW * 0.55, 40);
  const maxCount = Math.max(...leaves.map((l) => l.weight));
  const tile = tileSize(R, leaves.length);
  // Start clear of the letter tile the stack hangs from, and shrink the cells if
  // one letter is common enough that its column would overrun the strip.
  const top = R.histogram.y + tile.h / 2 + 8;
  const cellH = Math.min((R.histogram.y + R.histogram.h - top) / Math.max(1, maxCount), 15);

  for (const leaf of leaves) {
    const p = pos.get(leaf.id);
    if (!p) continue;
    const color = colors.get(leaf.symbol)!;
    // During `gather` the stack fills as the falling letters arrive.
    const filled = frame.phase === 'gather' ? Math.round(ease(frame.t) * leaf.weight) : leaf.weight;
    for (let i = 0; i < filled; i++) {
      ctx.fillStyle = alpha(color, 0.8 - Math.min(0.4, i * 0.03));
      roundRect(ctx, p.x, top + i * cellH + cellH / 2, barW, cellH * 0.74, 2);
      ctx.fill();
    }
    if (filled > 0) {
      ctx.font = `600 ${Math.max(10, R.h * 0.014)}px ${MONO}`;
      ctx.fillStyle = alpha(color, 0.7);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillText(String(filled), p.x, top + filled * cellH + 3);
    }
  }
}

function nodeRadius(weight: number, total: number): number {
  // Area ∝ weight, so the root really is the sum of what is under it.
  const f = Math.sqrt(weight / Math.max(1, total));
  return NODE_MIN_R + f * (NODE_MAX_R - NODE_MIN_R);
}

function drawTree(
  ctx: CanvasRenderingContext2D,
  R: Regions,
  h: Huffman,
  frame: Frame,
  colors: Map<string, string>,
  pos: Map<number, Point>,
  hotPath: Set<number>
): void {
  const live = visibleNodes(h, frame);
  const total = h.root.weight;
  const leaves = leavesOf(h.root);
  const { w: tileW, h: tileH } = tileSize(R, leaves.length);
  const merging = frame.phase === 'build' ? h.steps[frame.step] : undefined;
  const showBits = frame.phase !== 'gather' && frame.phase !== 'build';
  /**
   * The two nodes being joined right now. Nothing slides any more, so this is
   * how the build says where to look: the pair lights up, holds while their
   * parent grows over them, and goes out. One thing moving, in one place.
   */
  const armed = new Set(merging ? [merging.left, merging.right] : []);
  const armGlow = merging ? 0.35 + 0.65 * ease(Math.min(1, frame.stepT * 2.2)) : 0;

  // --- edges, behind everything ---
  for (const [id, node] of h.nodes) {
    if (node.kind !== 'branch' || !live.has(id)) continue;
    const p = pos.get(id);
    if (!p) continue;
    // An edge appears with its parent, so the merge in flight draws its two new
    // edges growing rather than snapping into place.
    const born = merging && merging.parent === id ? ease(frame.stepT) : 1;
    if (born <= 0.01) continue;

    for (const [child, bit] of [
      [node.left, '0'],
      [node.right, '1'],
    ] as [HuffNode, string][]) {
      const c = pos.get(child.id);
      if (!c) continue;
      const cx = lerp(p.x, c.x, born);
      const cy = lerp(p.y, c.y, born);
      const hot = hotPath.has(child.id) && hotPath.has(id);

      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(cx, cy);
      ctx.strokeStyle = hot ? ACCENT : alpha(BRANCH_HOT, 0.32 * born);
      ctx.lineWidth = hot ? 3.5 : 1.6;
      ctx.stroke();

      if (!showBits || born < 1) continue;
      // The bit that names this edge, set a little to the side of it. The offset
      // is along the edge's normal rather than a fixed left/right nudge, so on a
      // near-horizontal edge the digit lifts clear instead of landing on the line.
      const size = Math.max(11, R.h * 0.016);
      const dx = cx - p.x;
      const dy = cy - p.y;
      const len = Math.hypot(dx, dy) || 1;
      const off = size * 0.85;
      ctx.font = `700 ${size}px ${MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = hot ? ACCENT : alpha(INK_MUTED, 0.85);
      ctx.fillText(bit, (p.x + cx) / 2 - (dy / len) * off, (p.y + cy) / 2 + (dx / len) * off);
    }
  }

  // --- branch nodes ---
  for (const [id, node] of h.nodes) {
    if (node.kind !== 'branch' || !live.has(id)) continue;
    const p = pos.get(id);
    if (!p) continue;
    const born = merging && merging.parent === id ? frame.stepT : 1;
    if (born <= 0.01) continue;
    const r = nodeRadius(node.weight, total) * Math.max(0.01, easeBack(born));
    const hot = hotPath.has(id);
    const arm = armed.has(id) ? armGlow : 0;

    if (arm > 0) {
      ctx.beginPath();
      ctx.arc(p.x, p.y, r + 7, 0, Math.PI * 2);
      ctx.strokeStyle = alpha(ACCENT, 0.55 * arm);
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.beginPath();
    ctx.arc(p.x, p.y, r, 0, Math.PI * 2);
    ctx.fillStyle = hot ? alpha(ACCENT, 0.28) : 'rgba(12, 16, 32, 0.92)';
    ctx.fill();
    ctx.strokeStyle = hot || arm > 0 ? ACCENT : alpha(BRANCH_HOT, 0.55);
    ctx.lineWidth = hot || arm > 0 ? 2.5 : 1.4;
    ctx.stroke();

    ctx.font = `600 ${Math.max(10, r * 0.82)}px ${MONO}`;
    ctx.fillStyle = hot ? INK : alpha(INK, 0.75);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(node.weight), p.x, p.y);
  }

  // --- leaf tiles ---
  for (const leaf of leaves) {
    const p = pos.get(leaf.id);
    if (!p) continue;
    const color = colors.get(leaf.symbol)!;
    const hot = hotPath.has(leaf.id);
    const arm = armed.has(leaf.id) ? armGlow : 0;
    const pop = frame.phase === 'gather' ? ease(Math.min(1, frame.t / 0.5)) : 1;
    if (pop <= 0.01) continue;

    if (arm > 0) {
      roundRect(ctx, p.x, p.y, tileW + 13, tileH + 13, 11);
      ctx.strokeStyle = alpha(ACCENT, 0.55 * arm);
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.save();
    ctx.shadowColor = alpha(color, hot || arm > 0 ? 0.85 : 0.35);
    ctx.shadowBlur = hot ? 26 : 12 + 14 * arm;
    roundRect(ctx, p.x, p.y, tileW * pop, tileH * pop, 8);
    ctx.fillStyle = alpha(color, hot ? 0.95 : 0.22 + 0.28 * arm);
    ctx.fill();
    ctx.restore();

    roundRect(ctx, p.x, p.y, tileW * pop, tileH * pop, 8);
    ctx.strokeStyle = alpha(color, hot ? 1 : 0.7 + 0.3 * arm);
    ctx.lineWidth = hot || arm > 0 ? 2.5 : 1.5;
    ctx.stroke();

    ctx.font = `700 ${tileH * 0.56}px ${MONO}`;
    ctx.fillStyle = hot ? '#06070f' : color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(displaySymbol(leaf.symbol), p.x, p.y);
  }
}

/**
 * One bit-ribbon. Cells are the same width in both ribbons — that shared scale
 * is the whole point, since it makes the saving a length you can see rather
 * than a percentage you have to trust.
 */
function drawRibbon(
  ctx: CanvasRenderingContext2D,
  rect: Rect,
  runs: { symbol: string; bits: string }[],
  cellW: number,
  colors: Map<string, string>,
  reveal: number,
  litUpTo: number
): void {
  const gap = cellW > 6 ? 1.5 : 0;
  let i = 0;
  const limit = Math.floor(reveal * runs.reduce((n, r) => n + r.bits.length, 0));

  for (const run of runs) {
    const color = colors.get(run.symbol) ?? INK;
    for (const bit of run.bits) {
      if (i >= limit) return;
      const x = rect.x + i * cellW;
      const lit = i < litUpTo;
      ctx.fillStyle = alpha(color, bit === '1' ? (lit ? 1 : 0.72) : lit ? 0.55 : 0.24);
      ctx.beginPath();
      ctx.roundRect(x, rect.y, Math.max(1, cellW - gap), rect.h, Math.min(3, cellW / 3));
      ctx.fill();

      if (cellW > 13) {
        ctx.font = `600 ${Math.min(rect.h * 0.6, cellW * 0.8)}px ${MONO}`;
        ctx.fillStyle = bit === '1' ? '#06070f' : alpha(INK, 0.85);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(bit, x + (cellW - gap) / 2, rect.y + rect.h / 2);
      }
      i++;
    }
  }
}

function drawRibbons(
  ctx: CanvasRenderingContext2D,
  R: Regions,
  h: Huffman,
  frame: Frame,
  colors: Map<string, string>
): void {
  if (frame.phase === 'gather' || frame.phase === 'build' || frame.phase === 'codes') return;
  const reveal = frame.phase === 'ribbons' ? ease(frame.t) : 1;
  const chars = [...h.text];
  const cellW = R.ascii.w / (chars.length * 8);

  const asciiRuns = chars.map((ch) => ({
    symbol: ch,
    bits: (ch.codePointAt(0)! & 0xff).toString(2).padStart(8, '0'),
  }));
  const huffRuns = chars.map((ch) => ({ symbol: ch, bits: h.codes.get(ch)! }));

  const lab = Math.max(10, R.h * 0.013);
  label(ctx, 'ASCII · 8 BITS EACH', R.ascii.x, R.ascii.y - R.ascii.h * 0.62, lab);
  label(ctx, 'HUFFMAN', R.huffman.x, R.huffman.y - R.huffman.h * 0.62, lab);

  drawRibbon(ctx, R.ascii, asciiRuns, cellW, colors, reveal, 0);
  drawRibbon(ctx, R.huffman, huffRuns, cellW, colors, reveal, frame.decoded);

  // --- the code table, drawn as what it is: more bits ---
  //
  // A Huffman code is useless without its codebook, so the honest length of the
  // compressed message is the message *plus* the tree that decodes it. Drawn
  // colourless and appended to the message bits at the same scale as everything
  // else, so the question "does it still fit under the ASCII bar?" is answered
  // by looking rather than by arithmetic — and sometimes the answer is no.
  //
  // Off by default; see SHOW_TABLE_COST.
  const loses = h.totalBits > h.fixedBits;
  const overhead = loses ? WARN : OVERHEAD;
  const gap = cellW > 6 ? 1.5 : 0;
  const tableStart = R.huffman.x + h.huffmanBits * cellW;
  const shown = Math.floor(h.tableBits * reveal);
  const rightEdge = R.ascii.x + R.ascii.w;
  // A bar that overruns is allowed into the right margin the ASCII bar stops
  // short of. Clipping both flush at the same x would make a 461-bit bar and a
  // 344-bit bar look identical, which is the one thing this must not do.
  const clipAt = R.w - R.pad * 0.5;
  let clipped = false;
  for (let i = 0; SHOW_TABLE_COST && i < shown; i++) {
    const x = tableStart + i * cellW;
    if (x > clipAt) {
      clipped = true;
      break;
    }
    // Alternating tone rather than 0s and 1s: the exact bits of a serialized
    // tree aren't the point, the fact that there are this many of them is.
    ctx.fillStyle = alpha(i % 2 ? overhead : BRANCH, 0.55);
    ctx.beginPath();
    ctx.roundRect(x, R.huffman.y + R.huffman.h * 0.16, Math.max(1, cellW - gap), R.huffman.h * 0.68, Math.min(3, cellW / 3));
    ctx.fill();
  }

  // Past the margin it runs out of wall. The end frays into the background and a
  // chevron says it carries on — "longer than the bar above, and then some".
  if (clipped) {
    const fade = ctx.createLinearGradient(clipAt - 110, 0, clipAt, 0);
    fade.addColorStop(0, 'rgba(6, 7, 15, 0)');
    fade.addColorStop(1, 'rgba(6, 7, 15, 1)');
    ctx.fillStyle = fade;
    ctx.fillRect(clipAt - 110, R.huffman.y - 2, 112, R.huffman.h + 4);

    ctx.fillStyle = alpha(WARN, 0.9);
    ctx.font = `700 ${Math.max(13, R.h * 0.02)}px ${MONO}`;
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';
    ctx.fillText('»', clipAt, R.huffman.y + R.huffman.h / 2);
  }

  // Where the ASCII bar above ends, carried down as a tick — the line the
  // Huffman bar has to stay left of to be worth doing at all. Only meaningful
  // once the table is counted; without it the bar is always well clear.
  if (SHOW_TABLE_COST && reveal > 0.99) {
    ctx.strokeStyle = alpha(loses ? WARN : INK_MUTED, 0.45);
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rightEdge, R.ascii.y + R.ascii.h);
    ctx.lineTo(rightEdge, R.huffman.y + R.huffman.h + 4);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // Counts, set at the end of each bar so each number sits exactly where its
  // length runs out — that gap between the two is the whole argument.
  const num = Math.max(12, R.h * 0.019);
  ctx.font = `600 ${num}px ${MONO}`;
  ctx.textBaseline = 'middle';

  /**
   * The ASCII bar runs nearly to the right margin, so on a narrow window its
   * count has nowhere to go. Rather than clamp it back on top of the bar it
   * moved onto, lift it to the label row and right-align it there.
   */
  const count = (text: string, rect: Rect, endX: number, color: string) => {
    ctx.fillStyle = color;
    const room = R.w - R.pad - ctx.measureText(text).width;
    if (endX + 12 <= room) {
      ctx.textAlign = 'left';
      ctx.fillText(text, endX + 12, rect.y + rect.h / 2);
    } else {
      ctx.textAlign = 'right';
      ctx.fillText(text, R.w - R.pad, rect.y - rect.h * 0.62);
    }
  };

  count(`${h.fixedBits} bits`, R.ascii, R.ascii.x + R.ascii.w * reveal, alpha(INK_MUTED, 0.9));

  // With the table counted the label sits after it and turns warm when the total
  // has overrun ASCII; without it, after the message bits, always in accent.
  count(
    SHOW_TABLE_COST ? `${h.huffmanBits} + ${h.tableBits} table = ${h.totalBits} bits` : `${h.huffmanBits} bits`,
    R.huffman,
    SHOW_TABLE_COST
      ? Math.min(clipAt, tableStart + shown * cellW)
      : lerp(R.huffman.x, tableStart, reveal),
    !SHOW_TABLE_COST || h.totalBits < h.fixedBits ? ACCENT : WARN
  );

  // Where the message ends and its table begins, marked on the bar itself so
  // the two numbers in the label have something to point at.
  if (SHOW_TABLE_COST && reveal > 0.99 && cellW > 2) {
    ctx.strokeStyle = alpha(INK, 0.5);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(tableStart - gap / 2, R.huffman.y - 3);
    ctx.lineTo(tableStart - gap / 2, R.huffman.y + R.huffman.h + 3);
    ctx.stroke();
  }
}

/** The letters the walker has recovered so far, printed under the ribbon. */
function drawDecoded(
  ctx: CanvasRenderingContext2D,
  R: Regions,
  h: Huffman,
  frame: Frame,
  colors: Map<string, string>
): void {
  if (frame.phase !== 'decode' && frame.phase !== 'hold') return;
  const out = decode(h.encoded.slice(0, frame.decoded), h.root).text;
  const size = Math.max(13, R.h * 0.023);
  ctx.font = `700 ${size}px ${MONO}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  let x = R.huffman.x;
  label(ctx, 'DECODED', R.huffman.x, R.decodeY - size * 1.15, Math.max(10, R.h * 0.013));
  for (const ch of out) {
    ctx.fillStyle = colors.get(ch) ?? INK;
    ctx.fillText(displaySymbol(ch), x, R.decodeY);
    x += size * 0.62;
  }
  if (frame.phase === 'decode') {
    // A caret at the write head, blinking off the unscaled clock so it keeps a
    // steady rhythm no matter what speed the merges are running at.
    ctx.fillStyle = alpha(ACCENT, 0.4 + 0.6 * Math.abs(Math.sin(frame.elapsed / 260)));
    ctx.fillRect(x, R.decodeY - size * 0.55, size * 0.5, size * 0.1);
  }
}

/**
 * Nodes on the path the decode walker is currently descending: everything from
 * the root down to wherever it has got to inside the symbol it is reading.
 */
function hotPathAt(h: Huffman, frame: Frame): Set<number> {
  if (frame.phase !== 'decode' || h.root.kind !== 'branch') return new Set();

  let path = [h.root.id];
  let node: HuffNode = h.root;
  for (let i = 0; i < frame.decoded; i++) {
    node = h.encoded[i] === '0' ? (node as Branch).left : (node as Branch).right;
    path.push(node.id);
    if (node.kind === 'leaf') {
      // The symbol is complete. Its path stays lit while it is the newest thing
      // the walker produced, and only clears once the next bit arrives — so
      // every letter gets at least one frame showing the route that spelled it.
      if (i === frame.decoded - 1) break;
      path = [h.root.id];
      node = h.root;
    }
  }
  return new Set(path);
}

// ---------------------------------------------------------------------------

export function draw(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  huff: Huffman | null,
  frame: Frame
): void {
  ctx.clearRect(0, 0, w, h);
  if (!huff) return;

  const R = regionsFor(w, h, huff.counts.length);
  const colors = letterColors(huff.counts);
  const pos = positionsAt(huff, frame, R.tree);
  const hot = hotPathAt(huff, frame);

  drawMessage(ctx, R, huff, frame, colors, pos);
  drawHistogram(ctx, R, huff, frame, colors, pos);
  drawTree(ctx, R, huff, frame, colors, pos, hot);
  drawRibbons(ctx, R, huff, frame, colors);
  drawDecoded(ctx, R, huff, frame, colors);
}
