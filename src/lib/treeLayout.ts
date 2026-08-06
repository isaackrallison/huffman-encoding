/**
 * Where every node sits, at every stage of the build.
 *
 * The build is drawn as a *forest* that becomes a tree: each merge removes two
 * roots and puts one back. Three choices make that legible, and together they
 * add up to one strong guarantee — **nothing on screen ever moves.**
 *
 *  - **Leaves stay on the bottom row.** The frequency histogram the letters fell
 *    into is the same row the tree's leaves occupy, so the tree visibly grows
 *    upward out of the counts instead of appearing beside them.
 *  - **A node's height above that row is its subtree depth, measured against the
 *    finished tree's depth.** That scale is constant for the whole build.
 *  - **Leaves are laid out in the finished tree's order from the very first
 *    frame**, so a leaf is placed once and never slides. Since every branch sits
 *    at the midpoint of its two children, that fixes every position in the tree.
 *
 * An earlier version drew the row in priority-queue order, lightest at the left,
 * so the pair about to merge was always the leftmost two. It read well as an
 * idea and badly as an animation: a merged node is heavier than what it
 * swallowed, so it slid right to find its place and everything lighter shifted
 * under it — the entire row rearranged on every single beat, and 26 of those in
 * a row is a blur. Ordering by the finished tree costs the sorted reading and
 * buys back total stillness. What is merging is now said with light instead of
 * position (see `drawTree`), and the pair is still always adjacent, because
 * siblings occupy neighbouring blocks of leaves.
 */
import { depth, leavesOf, type HuffNode, type MergeStep } from './huffman.ts';

export interface Point {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Every node's position in the finished tree's left-to-right leaf order.
 *
 * A node's key is the index of its leftmost leaf, which is enough to sort the
 * forest into an order that never changes: each root owns a contiguous block of
 * the finished leaf sequence, and the blocks tile it in order.
 */
export function leafOrder(root: HuffNode): Map<number, number> {
  const key = new Map<number, number>();
  let next = 0;
  const walk = (n: HuffNode): number => {
    const at = n.kind === 'leaf' ? next++ : Math.min(walk(n.left), walk(n.right));
    key.set(n.id, at);
    return at;
  };
  walk(root);
  return key;
}

/**
 * The forest after `stepCount` merges, left to right.
 *
 * Which roots exist comes from the priority queue — each step records it as it
 * stood beforehand, so this is a lookup rather than a replay, and any frame can
 * be asked for directly. Where they sit does *not*: they are sorted into the
 * finished tree's order, which is what keeps the row still.
 */
export function forestAt(
  root: HuffNode,
  steps: MergeStep[],
  stepCount: number,
  nodes: Map<number, HuffNode>
): HuffNode[] {
  const step = steps[Math.min(stepCount, steps.length)];
  if (!step) return [root];
  const order = leafOrder(root);
  return step.queue
    .map((id) => nodes.get(id)!)
    .sort((a, b) => order.get(a.id)! - order.get(b.id)!);
}

/** Distance from a node down to its deepest leaf, in edges. */
const heightOf = depth;

/**
 * Lay out a forest inside `box`. `totalLeaves` and `maxDepth` come from the
 * finished tree so the scale never changes mid-build.
 */
export function layoutForest(
  roots: HuffNode[],
  box: Box,
  totalLeaves: number,
  maxDepth: number
): Map<number, Point> {
  const out = new Map<number, Point>();
  const slotW = box.w / Math.max(1, totalLeaves);
  const bottom = box.y + box.h;
  // A single-symbol tree has depth 0 and no room to grow; give it one level so
  // the root still sits above the row rather than on top of its own leaf.
  const levelH = box.h / Math.max(1, maxDepth);

  let slot = 0;
  const place = (node: HuffNode): number => {
    const y = bottom - heightOf(node) * levelH;
    let x: number;
    if (node.kind === 'leaf') {
      x = box.x + (slot + 0.5) * slotW;
      slot++;
    } else {
      x = (place(node.left) + place(node.right)) / 2;
    }
    out.set(node.id, { x, y });
    return x;
  };

  for (const r of roots) place(r);
  return out;
}

/** Convenience: layout for the finished tree filling `box`. */
export function layoutTree(root: HuffNode, box: Box): Map<number, Point> {
  return layoutForest([root], box, leavesOf(root).length, depth(root));
}
