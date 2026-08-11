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
  BG,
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

/**
 * How bright the moving highlights are allowed to get.
 *
 * The wall is 2.7 metres across and a visitor stands close enough to it that a
 * lit root-to-leaf path fills a good part of their field of view. Rate is
 * handled upstream — nothing relights faster than MAX_FLASH_HZ — but rate is
 * only half of it: what makes a flash a flash is the size of the luminance step,
 * and a tile going from 22% to 95% fill against a near-black background is a
 * large one. These ceilings keep the same reading (lit path, armed pair, calm
 * everything else) at a fraction of the swing.
 *
 * Deliberately not a `prefers-reduced-motion` branch. The wall is one kiosk
 * profile with nobody's preferences in it, so the safe version has to be the
 * only version rather than the one you opt into.
 */
const HOT_FILL = 0.62;
const HOT_GLOW = 14;
/** Peak of the armed-pair highlight, as a fraction of what it used to reach. */
const ARM_GLOW = 0.7;

/**
 * How a strike fades between one bolt and the next.
 *
 * When the bits go by too fast to walk, the path lands whole — root to leaf, on
 * the letter it just spelled — and then decays across the interval before the
 * next one instead of sitting at full brightness and cutting out. Two reasons,
 * and only one of them is how it looks:
 *
 * - a bolt that decays has a direction in time, so three a second read as three
 *   separate strikes rather than as a lamp being switched between positions;
 * - the luminance step at the switch is what makes a flash a flash, and a path
 *   that has already come down to FADE of its peak has two-fifths less of a step
 *   to make. The rate ceiling upstream is unchanged; this lowers the amplitude
 *   under it.
 *
 * The floor is not zero: going dark between strikes would add a second edge in
 * the opposite direction, which is exactly the pair of changes the limit counts.
 */
const STRIKE_FADE = 0.6;

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * A rounded-rectangle path, from the top-left corner.
 *
 * `ctx.roundRect` is Chromium 99, and the wall runs footron-web-shell, an
 * Electron 14 AppImage — Chromium 93. Calling it there throws, and because the
 * whole scene is drawn in one pass inside one animation frame, a single throw
 * took out every pixel of the canvas while the HTML panels around it carried on
 * rendering: an exhibit that looked like it had lost its middle.
 *
 * So this is the wall's floor, not a nicety. Native where it exists, four
 * `arcTo`s where it doesn't — one call, and nothing above here needs to know
 * which. See also the loop in render/useCanvas.ts, which no longer lets one bad
 * frame stop the next.
 */
function pathRoundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
): void {
  if (typeof ctx.roundRect === 'function') {
    ctx.roundRect(x, y, w, h, r);
    return;
  }
  // A radius over half the shorter side would make the arcs cross over.
  const k = Math.max(0, Math.min(r, Math.min(w, h) / 2));
  ctx.moveTo(x + k, y);
  ctx.arcTo(x + w, y, x + w, y + h, k);
  ctx.arcTo(x + w, y + h, x, y + h, k);
  ctx.arcTo(x, y + h, x, y, k);
  ctx.arcTo(x, y, x + w, y, k);
  ctx.closePath();
}

/** The same, centred on (x, y) — which is how most of this file thinks. */
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  ctx.beginPath();
  pathRoundRect(ctx, x - w / 2, y - h / 2, w, h, r);
}

/**
 * Left-aligned text with tracking.
 *
 * `ctx.letterSpacing` is Chromium 99 and the wall is on 93, where assigning it
 * is silently ignored rather than fatal — so unlike `roundRect` this was never
 * going to crash anything, it was just going to quietly drop the tracking off
 * every section label on the one screen it was designed for. Widely spaced small
 * caps are the house idiom shared with the other exhibits; losing it only on the
 * wall is the wrong way round.
 *
 * The fallback places each character by hand. Slower, but this draws three
 * labels a frame, and it is exact rather than approximate: `letterSpacing` adds
 * its value after every character, which is what the loop does.
 */
function label(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, size: number): void {
  const spacing = size * 0.14;
  ctx.font = `600 ${size}px ${SANS}`;
  ctx.fillStyle = INK_MUTED;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';

  // Read through an index signature rather than testing `'letterSpacing' in
  // ctx`: the property is declared on the type, so `in` narrows the fallback
  // below to `never` and TypeScript rejects the very branch the wall runs.
  const tracks = typeof (ctx as unknown as Record<string, unknown>).letterSpacing === 'string';

  if (tracks) {
    ctx.letterSpacing = `${spacing}px`;
    ctx.fillText(text, x, y);
    ctx.letterSpacing = '0px';
    return;
  }

  let pen = x;
  for (const ch of text) {
    ctx.fillText(ch, pen, y);
    pen += ctx.measureText(ch).width + spacing;
  }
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

/**
 * How the headline is set: one big line for a word, a wrapped block for a page.
 *
 * A single centred row works up to a sentence and then stops — a page of prose
 * on one line is either a kilometre wide or two pixels tall. So the message is
 * laid out as a paragraph whenever it needs to be, at the largest size that
 * still fits the band above the tree.
 */
interface MessageLayout {
  lines: string[];
  /** Index into the message where each line starts, so a glyph knows its column. */
  starts: number[];
  size: number;
  cw: number;
  lineH: number;
  /** Baseline of the first line. */
  top: number;
  /** Left edge of each line, so short messages stay centred. */
  lefts: number[];
}

/** Lines above the tree. Past this the headline is competing with the tree for the wall. */
const MAX_MESSAGE_LINES = 6;
/**
 * How many letters may be in flight during `gather`.
 *
 * The fall is a texture, not a census — nobody counts the glyphs raining into
 * the stacks. A page would put 800 of them in the air, which costs a frame's
 * budget to say exactly what 160 evenly sampled ones say. The stacks still fill
 * to their true counts; only the animated copies are sampled.
 */
const MAX_FALLING = 160;

/** Greedy monospace wrap, breaking mid-word only for text that has no spaces. */
function wrapText(text: string, perLine: number): { lines: string[]; starts: number[] } {
  const lines: string[] = [];
  const starts: number[] = [];
  let at = 0;

  while (at < text.length) {
    if (text.length - at <= perLine) {
      starts.push(at);
      lines.push(text.slice(at));
      break;
    }
    // Break on the last space that fits; if there is none, break flush.
    const window = text.slice(at, at + perLine + 1);
    const space = window.lastIndexOf(' ');
    const cut = space > 0 ? space : perLine;
    starts.push(at);
    lines.push(text.slice(at, at + cut));
    at += cut;
    // The space we broke on belongs to neither line.
    if (text[at] === ' ') at += 1;
  }

  return { lines, starts };
}

/**
 * Laying out a page costs a wrap per candidate size, which is not something to
 * repeat sixty times a second for a headline that only changes when the message
 * or the window does. Keyed on exactly those.
 */
let messageCache: { key: string; layout: MessageLayout } | null = null;

function messageLayout(R: Regions, text: string): MessageLayout {
  const key = `${R.w}×${R.h}|${text}`;
  if (messageCache?.key === key) return messageCache.layout;

  const { x: bandX, y: bandTop, w: bandW, h: bandH } = R.message;
  const maxSize = R.h * 0.052;

  let best: MessageLayout | null = null;
  for (let size = maxSize; size >= 13; size *= 0.94) {
    const cw = size * 0.66;
    const lineH = size * 1.36;
    const perLine = Math.max(1, Math.floor(bandW / cw));
    const { lines, starts } = wrapText(text, perLine);
    if (lines.length > MAX_MESSAGE_LINES || lines.length * lineH > bandH) continue;

    const blockH = lines.length * lineH;
    // One line keeps the baseline the rest of the scene was composed around; a
    // block grows from the same optical centre instead.
    const top =
      lines.length === 1 ? R.messageY : Math.max(bandTop + lineH / 2, R.messageY - blockH / 2 + lineH / 2);
    best = {
      lines,
      starts,
      size,
      cw,
      lineH,
      top,
      lefts: lines.map((l) => bandX + bandW / 2 - (l.length * cw) / 2),
    };
    break;
  }

  // Longer than six lines will hold at a size anyone can read from across a
  // hall — so the headline stops being the whole message and becomes its
  // opening, ending in an ellipsis. Nothing downstream is truncated: the tree,
  // the ribbons and the counts are all still built from every character. This is
  // the one place that shows a sample, because it is the one place where showing
  // everything would mean showing it at two pixels tall.
  if (!best) {
    const size = 13;
    const cw = size * 0.66;
    const lineH = size * 1.36;
    const perLine = Math.max(1, Math.floor(bandW / cw));
    const rows = Math.max(1, Math.min(MAX_MESSAGE_LINES, Math.floor(bandH / lineH)));
    const { lines, starts } = wrapText(text, perLine);
    const kept = lines.slice(0, rows);
    kept[kept.length - 1] = `${kept[kept.length - 1].slice(0, perLine - 1)}…`;
    best = {
      lines: kept,
      starts: starts.slice(0, rows),
      size,
      cw,
      lineH,
      top: Math.max(bandTop + lineH / 2, R.messageY - (kept.length * lineH) / 2 + lineH / 2),
      lefts: kept.map((l) => bandX + bandW / 2 - (l.length * cw) / 2),
    };
  }

  messageCache = { key, layout: best };
  return best;
}

function drawMessage(
  ctx: CanvasRenderingContext2D,
  R: Regions,
  h: Huffman,
  frame: Frame,
  colors: Map<string, string>,
  pos: Map<number, Point>
): void {
  const L = messageLayout(R, h.text);
  ctx.font = `700 ${L.size}px ${MONO}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  // The headline stays put — it is what the visitor sent, and it has to remain
  // readable while its own letters are also falling into the histogram.
  const leafByStr = new Map(leavesOf(h.root).map((l) => [l.symbol, l]));
  const total = h.text.length;
  const stride = Math.max(1, Math.ceil(total / MAX_FALLING));

  /**
   * A word's headline prints its spaces as `␣`, which is how the exhibit says
   * "space is a character too, and it gets a code like any other". A paragraph
   * printed that way is a hedge of underscores you cannot read a sentence
   * through — and the lesson is already carried by the tile, the codebook and
   * the falling glyphs, all of which keep the `␣`. So prose gets real spaces.
   */
  const showBlanks = L.lines.length === 1;

  L.lines.forEach((line, row) => {
    const y = L.top + row * L.lineH;
    const x0 = L.lefts[row] + L.cw / 2;

    [...line].forEach((ch, col) => {
      const x = x0 + col * L.cw;
      ctx.fillStyle = alpha(colors.get(ch) ?? INK, frame.phase === 'gather' ? 0.95 : 0.45);
      ctx.fillText(showBlanks ? displaySymbol(ch) : ch, x, y);

      if (frame.phase !== 'gather') return;
      const i = L.starts[row] + col;
      if (i % stride !== 0) return;
      // A copy of the letter falls into its stack, staggered so the message
      // drains from the start rather than collapsing all at once.
      const leaf = leafByStr.get(ch);
      const target = leaf && pos.get(leaf.id);
      if (!target) return;
      const stagger = total > 1 ? (i / (total - 1)) * 0.35 : 0;
      const t = ease(Math.min(1, Math.max(0, (frame.t - stagger) / 0.65)));
      if (t <= 0) return;
      const fy = lerp(y, R.histogram.y + R.histogram.h * 0.55, t);
      const fx = lerp(x, target.x, t);
      ctx.fillStyle = alpha(colors.get(ch) ?? INK, 0.9 * (1 - t * 0.6));
      ctx.font = `700 ${L.size * (1 - 0.35 * t)}px ${MONO}`;
      ctx.fillText(displaySymbol(ch), fx, fy);
      ctx.font = `700 ${L.size}px ${MONO}`;
    });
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

  // Past a hundred-odd occurrences the individual cells are thinner than the gap
  // between them and the stack reads as a dashed smear. At that point it stops
  // pretending to be countable and becomes what it now is: a bar.
  const countable = cellH >= 3;

  for (const leaf of leaves) {
    const p = pos.get(leaf.id);
    if (!p) continue;
    const color = colors.get(leaf.symbol)!;
    // During `gather` the stack fills as the falling letters arrive.
    const filled = frame.phase === 'gather' ? Math.round(ease(frame.t) * leaf.weight) : leaf.weight;
    if (!countable) {
      if (filled > 0) {
        ctx.fillStyle = alpha(color, 0.62);
        roundRect(ctx, p.x, top + (filled * cellH) / 2, barW, filled * cellH, 2);
        ctx.fill();
      }
    } else {
      for (let i = 0; i < filled; i++) {
        ctx.fillStyle = alpha(color, 0.8 - Math.min(0.4, i * 0.03));
        roundRect(ctx, p.x, top + i * cellH + cellH / 2, barW, cellH * 0.74, 2);
        ctx.fill();
      }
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
  walk: Walker
): void {
  const hotPath = walk.path;
  // How bright the lit path is right now: full while the walker is stepping down
  // it, decaying while a strike ages. Everything on the path reads from this, so
  // the bolt dims as one piece rather than in parts.
  const heat = walk.heat;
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
  // Ramps up over the first half of the merge and holds. A ramp reads as "this
  // pair, now" without the abrupt on/off that a pulse would put on the wall
  // once per merge.
  const armGlow = merging ? ARM_GLOW * (0.5 + 0.5 * ease(Math.min(1, frame.stepT * 2.2))) : 0;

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
      ctx.strokeStyle = hot ? alpha(ACCENT, 0.8 * heat) : alpha(BRANCH_HOT, 0.32 * born);
      // The bolt thins as it fades as well as dimming — a line that only loses
      // alpha reads as a lamp on a dimmer, one that also narrows reads as
      // something that happened and is going out.
      ctx.lineWidth = hot ? 1.9 + 0.7 * heat : 1.6;
      ctx.stroke();

      // The edge the walker is on right now, lit only as far as it has got —
      // the accent grows out of the parent instead of the whole edge snapping
      // on. This is the movement: one line extending, sixty times a second.
      if (walk.edge && walk.edge.from === id && walk.edge.to === child.id) {
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(lerp(p.x, cx, walk.edge.t), lerp(p.y, cy, walk.edge.t));
        ctx.strokeStyle = alpha(ACCENT, 0.8);
        ctx.lineWidth = 2.6;
        ctx.stroke();
      }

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
      ctx.fillStyle = hot ? alpha(ACCENT, 0.55 + 0.45 * heat) : alpha(INK_MUTED, 0.85);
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
    ctx.fillStyle = hot ? alpha(ACCENT, 0.2 * heat) : 'rgba(12, 16, 32, 0.92)';
    ctx.fill();
    // Floored at the unlit stroke, so a node the bolt has passed through never
    // comes out fainter than one it missed.
    ctx.strokeStyle = hot
      ? alpha(ACCENT, Math.max(0.55, 0.85 * heat))
      : arm > 0
        ? alpha(ACCENT, 0.85)
        : alpha(BRANCH_HOT, 0.55);
    ctx.lineWidth = hot || arm > 0 ? 2.2 : 1.4;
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
    ctx.shadowColor = alpha(color, hot || arm > 0 ? 0.6 : 0.35);
    ctx.shadowBlur = hot ? HOT_GLOW : 12 + 8 * arm;
    roundRect(ctx, p.x, p.y, tileW * pop, tileH * pop, 8);
    ctx.fillStyle = alpha(color, hot ? HOT_FILL : 0.22 + 0.2 * arm);
    ctx.fill();
    ctx.restore();

    roundRect(ctx, p.x, p.y, tileW * pop, tileH * pop, 8);
    ctx.strokeStyle = alpha(color, hot ? 0.95 : 0.7 + 0.25 * arm);
    ctx.lineWidth = hot || arm > 0 ? 2.2 : 1.5;
    ctx.stroke();

    // The impact. A strike lands on its letter all at once, so the only thing
    // left to say *when* it landed is a ring pushed out of the tile as the bolt
    // above it fades. Costs one outline and reads across a room.
    if (!frame.stepping && frame.phase === 'decode' && walk.leaf === leaf.id) {
      const age = (1 - heat) / (1 - STRIKE_FADE);
      roundRect(ctx, p.x, p.y, tileW + 10 + 26 * age, tileH + 10 + 26 * age, 12);
      ctx.strokeStyle = alpha(ACCENT, 0.5 * (1 - age));
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    ctx.font = `700 ${tileH * 0.56}px ${MONO}`;
    // The lit tile keeps dark type: at HOT_FILL the fill is light enough to
    // carry it, and swapping the glyph's colour with the tile's is what made the
    // highlight read as a flash rather than as a spotlight.
    ctx.fillStyle = hot ? BG : color;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(displaySymbol(leaf.symbol), p.x, p.y);
  }

  // --- the walker ---
  //
  // Last, so it rides over the nodes it is passing. One small mark moving
  // continuously down an edge is what "follow the bits" looks like; it is also
  // the safest thing on the wall, since nothing about it switches on or off.
  if (walk.edge) {
    const from = pos.get(walk.edge.from);
    const to = pos.get(walk.edge.to);
    if (from && to) {
      const x = lerp(from.x, to.x, walk.edge.t);
      const y = lerp(from.y, to.y, walk.edge.t);
      ctx.save();
      ctx.shadowColor = alpha(ACCENT, 0.6);
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(x, y, 6.5, 0, Math.PI * 2);
      ctx.fillStyle = ACCENT;
      ctx.fill();
      ctx.restore();
    }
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

  // A page of prose is six thousand ASCII bits. Below about two pixels a cell is
  // narrower than the rounding on its own corners — there is no 0 or 1 left to
  // see — so each character is drawn as one block instead of eight, brightness
  // standing in for how many of its bits are 1s. Same picture, an eighth of the
  // rectangles, and the length comparison the ribbons exist for is untouched.
  if (cellW < 2) {
    for (const run of runs) {
      if (i >= limit) return;
      const color = colors.get(run.symbol) ?? INK;
      const ones = [...run.bits].filter((b) => b === '1').length;
      const shown = Math.min(run.bits.length, limit - i);
      const lit = i + run.bits.length <= litUpTo;
      ctx.fillStyle = alpha(color, (0.3 + 0.45 * (ones / run.bits.length)) * (lit ? 1.35 : 1));
      ctx.beginPath();
      ctx.rect(rect.x + i * cellW, rect.y, Math.max(0.6, shown * cellW), rect.h);
      ctx.fill();
      i += run.bits.length;
    }
    return;
  }

  for (const run of runs) {
    const color = colors.get(run.symbol) ?? INK;
    for (const bit of run.bits) {
      if (i >= limit) return;
      const x = rect.x + i * cellW;
      const lit = i < litUpTo;
      ctx.fillStyle = alpha(color, bit === '1' ? (lit ? 1 : 0.72) : lit ? 0.55 : 0.24);
      ctx.beginPath();
      pathRoundRect(ctx, x, rect.y, Math.max(1, cellW - gap), rect.h, Math.min(3, cellW / 3));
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
    pathRoundRect(ctx, x, R.huffman.y + R.huffman.h * 0.16, Math.max(1, cellW - gap), R.huffman.h * 0.68, Math.min(3, cellW / 3));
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

  // Where the ASCII bar ends, carried across as a tick — the line the Huffman
  // bar has to stay left of to be worth doing at all. Only meaningful once the
  // table is counted; without it the bar is always well clear. Drawn from the
  // ASCII bar's near edge to the Huffman bar's far one, whichever of the two
  // sits on top, so the tick still spans the gap if the ribbons are reordered.
  if (SHOW_TABLE_COST && reveal > 0.99) {
    const asciiAbove = R.ascii.y < R.huffman.y;
    const from = asciiAbove ? R.ascii.y + R.ascii.h : R.ascii.y;
    const to = asciiAbove ? R.huffman.y + R.huffman.h + 4 : R.huffman.y - 4;
    ctx.strokeStyle = alpha(loses ? WARN : INK_MUTED, 0.45);
    ctx.setLineDash([3, 4]);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(rightEdge, from);
    ctx.lineTo(rightEdge, to);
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

  const step = size * 0.62;
  label(ctx, 'DECODED', R.huffman.x, R.decodeY - size * 1.15, Math.max(10, R.h * 0.013));

  // One line, running off the right of the wall for anything longer than a
  // sentence — so it scrolls like a teletype and shows the tail the walker is
  // producing now, which is the part with the caret on it. A leading ellipsis
  // says the letters kept going back that way.
  const room = Math.floor((R.w - R.pad - R.huffman.x) / step);
  const overrun = out.length > room;
  const shown = overrun ? out.slice(out.length - room + 1) : out;

  let x = R.huffman.x;
  if (overrun) {
    ctx.fillStyle = alpha(INK_MUTED, 0.7);
    ctx.fillText('…', x, R.decodeY);
    x += step;
  }
  for (const ch of shown) {
    ctx.fillStyle = colors.get(ch) ?? INK;
    ctx.fillText(displaySymbol(ch), x, R.decodeY);
    x += step;
  }
  if (frame.phase === 'decode') {
    // A caret at the write head, blinking off the unscaled clock so it keeps a
    // steady rhythm no matter what speed the merges are running at.
    ctx.fillStyle = alpha(ACCENT, 0.5 + 0.5 * Math.abs(Math.sin(frame.elapsed / 420)));
    ctx.fillRect(x, R.decodeY - size * 0.55, size * 0.5, size * 0.1);
  }
}

/**
 * Where the decode walker is.
 *
 * Two shapes of answer, chosen by `Frame.stepping` (see lib/timeline.ts). When
 * the bits are slow enough to follow, this reports the descent in progress — the
 * edges already taken for the symbol being read, and how far down the next one
 * the walker has got, so the tree can show it *moving* rather than blinking from
 * one finished path to the next.
 *
 * When they are not, there is no descent to follow, so it reports the last
 * *completed* symbol's path — root to leaf, whole, no more than MAX_FLASH_HZ
 * times a second, decaying between strikes. A path that ends part way down is a
 * picture of nothing: the leaf is what names the letter, and the letter is what
 * the visitor is being asked to connect the bits to.
 */
interface Walker {
  /** Nodes lit right now: the root, and everything descended through since. */
  path: Set<number>;
  /** The edge being travelled, and how far along it the marker sits. */
  edge?: { from: number; to: number; t: number };
  /** The leaf just arrived at, if the walker is sitting on one. */
  leaf?: number;
  /**
   * How bright the path is, 1 down to STRIKE_FADE.
   *
   * Always 1 while stepping. In the fast mode it decays across the strike, so
   * the bolt dims as it ages. The leaf it landed on is deliberately left out of
   * this: the letter is the answer and holds steady until the next one, and a
   * tile fading under its own glyph would cost the reading to buy nothing.
   */
  heat: number;
}

const EMPTY_WALK: Walker = { path: new Set(), heat: 1 };

function walkerAt(h: Huffman, frame: Frame): Walker {
  if (frame.phase !== 'decode' || h.root.kind !== 'branch') return EMPTY_WALK;

  // How many bits have been fully consumed, and how far into the next one.
  // `lit` is snapped back to a symbol boundary, so the fast mode's path always
  // ends on a leaf — the bolt reaches the letter or it isn't drawn.
  const done = frame.stepping ? Math.floor(frame.bit) : frame.lit;
  const into = frame.stepping ? frame.bit - done : 0;

  let path = [h.root.id];
  let node: HuffNode = h.root;
  for (let i = 0; i < done; i++) {
    node = h.encoded[i] === '0' ? (node as Branch).left : (node as Branch).right;
    path.push(node.id);
    if (node.kind === 'leaf') {
      // The symbol is complete. Its path stays lit while it is the newest thing
      // the walker produced, and only clears once the next bit arrives — so
      // every letter gets at least one frame showing the route that spelled it.
      if (i === done - 1) break;
      path = [h.root.id];
      node = h.root;
    }
  }

  const walk: Walker = {
    path: new Set(path),
    heat: frame.stepping ? 1 : 1 - (1 - STRIKE_FADE) * ease(frame.strike),
  };
  if (node.kind === 'leaf' && path.length > 1) walk.leaf = node.id;

  // The bit in flight: the marker is somewhere along the edge it names. A leaf
  // is the end of a symbol, so the walker restarts from the root for this one.
  if (frame.stepping && done < h.encoded.length) {
    const from = node.kind === 'leaf' ? h.root : node;
    const next = h.encoded[done] === '0' ? from.left : from.right;
    walk.edge = { from: from.id, to: next.id, t: into };
    if (node.kind === 'leaf') walk.path = new Set([h.root.id]);
  }

  return walk;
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
  const walk = walkerAt(huff, frame);

  drawMessage(ctx, R, huff, frame, colors, pos);
  drawHistogram(ctx, R, huff, frame, colors, pos);
  drawTree(ctx, R, huff, frame, colors, pos, walk);
  drawRibbons(ctx, R, huff, frame, colors);
  drawDecoded(ctx, R, huff, frame, colors);
}
