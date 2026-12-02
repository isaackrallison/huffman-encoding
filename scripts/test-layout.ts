// Where things are drawn.  →  npx tsx scripts/test-layout.ts
//
// The build animation is only legible if two things hold: nodes never jump, and
// subtrees stay contiguous. Both are properties of the layout rather than of the
// drawing code, so they can be asserted without a canvas — which is the reason
// the layout is a pure function in the first place.

import { buildHuffman, depth, leavesOf } from '../src/lib/huffman.ts';
import { forestAt, layoutForest, layoutTree } from '../src/lib/treeLayout.ts';
import { QR_GUARD, regionsFor } from '../src/render/regions.ts';
import { check, done } from './check.ts';

const BOX = { x: 0, y: 0, w: 1000, h: 400 };

// --- the forest collapses one node per step --------------------------------
{
  const h = buildHuffman('MISSISSIPPI');
  const sizes = h.steps.map((_, i) => forestAt(h.root, h.steps, i, h.nodes).length);
  check('starts as one root per symbol', sizes[0] === h.codes.size, String(sizes[0]));
  check('loses exactly one root per merge', sizes.every((n, i) => n === h.codes.size - i), sizes.join(','));
  const end = forestAt(h.root, h.steps, h.steps.length, h.nodes);
  check('ends as a single tree', end.length === 1 && end[0].id === h.root.id);
}

const TEXTS = ['MISSISSIPPI', 'SENSELESSNESS', 'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG', 'AAAAAAAAAB'];

// --- nothing moves ----------------------------------------------------------
{
  // The load-bearing property of the whole build. An earlier version drew the
  // row in priority-queue order, which meant every merge rearranged the entire
  // row — 26 of those in a row is a blur. Positions are now fixed from the first
  // frame; the only motion left is a node appearing where it belongs.
  const moved: string[] = [];
  for (const text of TEXTS) {
    const h = buildHuffman(text);
    const totalLeaves = leavesOf(h.root).length;
    const maxDepth = depth(h.root);
    const seen = new Map<number, string>();
    for (let step = 0; step <= h.steps.length; step++) {
      const pos = layoutForest(forestAt(h.root, h.steps, step, h.nodes), BOX, totalLeaves, maxDepth);
      for (const [id, p] of pos) {
        const at = `${p.x.toFixed(6)},${p.y.toFixed(6)}`;
        if (seen.has(id) && seen.get(id) !== at) moved.push(`${text}#${id}`);
        seen.set(id, at);
      }
    }
  }
  check('no node ever changes position during the build', moved.length === 0, moved.join(' '));
}

// --- the merging pair is still adjacent -------------------------------------
{
  // Position no longer says what is about to merge — light does (drawTree's
  // `armed`). But the pair must still be side by side, or the two nodes lighting
  // up could be at opposite ends of the wall.
  const apart: string[] = [];
  for (const text of TEXTS) {
    const h = buildHuffman(text);
    h.steps.forEach((s, i) => {
      const row = forestAt(h.root, h.steps, i, h.nodes).map((n) => n.id);
      if (Math.abs(row.indexOf(s.left) - row.indexOf(s.right)) !== 1) apart.push(`${text}#${i}`);
    });
  }
  check('the two nodes being merged are always neighbours', apart.length === 0, apart.join(' '));
}

// --- leaves stay on the bottom row, and nothing moves vertically ------------
{
  const h = buildHuffman('ABBCCCDDDDEEEEE');
  const totalLeaves = leavesOf(h.root).length;
  const maxDepth = depth(h.root);

  const ys = new Map<number, number>();
  let jumped = '';
  for (let step = 0; step <= h.steps.length; step++) {
    const pos = layoutForest(forestAt(h.root, h.steps, step, h.nodes), BOX, totalLeaves, maxDepth);
    for (const [id, p] of pos) {
      const seen = ys.get(id);
      // A node placed once keeps its height for the rest of the build; that is
      // what stops the tree from twitching every time the queue reorders.
      if (seen !== undefined && Math.abs(seen - p.y) > 1e-9) jumped += `${id} `;
      ys.set(id, p.y);
    }
  }
  check('no node ever changes height', jumped === '', jumped);

  const final = layoutTree(h.root, BOX);
  const bottom = BOX.y + BOX.h;
  check('every leaf sits on the bottom row', leavesOf(h.root).every((l) => Math.abs(final.get(l.id)!.y - bottom) < 1e-9));
  check('the root sits at the top', Math.abs(final.get(h.root.id)!.y - BOX.y) < 1e-9);
}

// --- a subtree occupies a contiguous run of slots ---------------------------
{
  const h = buildHuffman('SENSELESSNESS');
  const totalLeaves = leavesOf(h.root).length;
  const maxDepth = depth(h.root);
  let broken = '';
  for (let step = 0; step <= h.steps.length; step++) {
    const roots = forestAt(h.root, h.steps, step, h.nodes);
    const pos = layoutForest(roots, BOX, totalLeaves, maxDepth);
    // Reading the whole forest left to right must visit each tree's leaves in
    // one unbroken run — otherwise a merge would have to drag a leaf across
    // somebody else's subtree to reach its new parent.
    const order = [...pos].filter(([id]) => h.nodes.get(id)!.kind === 'leaf').sort((a, b) => a[1].x - b[1].x);
    let i = 0;
    for (const r of roots) {
      for (const leaf of leavesOf(r)) {
        if (order[i][0] !== leaf.id) broken += `step ${step} slot ${i} `;
        i++;
      }
    }
  }
  check('every subtree keeps a contiguous run of slots', broken === '', broken);
}

// --- a parent is centred over its children ---------------------------------
{
  const h = buildHuffman('BOOKKEEPER');
  const pos = layoutTree(h.root, BOX);
  const off = [...h.nodes.values()].filter((n) => {
    if (n.kind !== 'branch') return false;
    const mid = (pos.get(n.left.id)!.x + pos.get(n.right.id)!.x) / 2;
    return Math.abs(pos.get(n.id)!.x - mid) > 1e-9;
  });
  check('every branch is centred over its two children', off.length === 0);
}

// --- degenerate trees still land inside the box ----------------------------
{
  for (const text of ['A', 'AB', 'AAAAAAAAAB']) {
    const h = buildHuffman(text);
    const pos = layoutTree(h.root, BOX);
    const inside = [...pos.values()].every(
      (p) => p.x >= BOX.x && p.x <= BOX.x + BOX.w && p.y >= BOX.y - 1e-9 && p.y <= BOX.y + BOX.h + 1e-9
    );
    check(`"${text}" lays out inside the box`, inside);
  }
}

// --- the wall's reserved corner --------------------------------------------
{
  // Footron draws a placard QR over the bottom-left corner. Anything of ours
  // that starts left of the guard would be covered by it on the wall.
  const R = regionsFor(2736, 1216);
  check('ribbons clear the placard QR', R.ascii.x >= QR_GUARD && R.huffman.x >= QR_GUARD,
    `${Math.round(R.huffman.x)} vs ${QR_GUARD}`);
  check('ribbons stay on screen', R.ascii.x + R.ascii.w <= 2736);
  check('the decode line stays on screen', R.decodeY < 1216);
  const meets = (a: number, b: number) => Math.abs(a - b) < 1e-9;
  check('the tree sits above the leaf row', meets(R.tree.y + R.tree.h, R.histogram.y));
  // The Huffman ribbon sits directly under the tree that produced it, with the
  // ASCII bar it is measured against below that — so a visitor can read a leaf
  // straight down into its bits without an unrelated bar in between.
  check('the histogram clears the ribbons', R.histogram.y + R.histogram.h < R.huffman.y);
  check('the huffman ribbon is the one nearest the tree', R.huffman.y < R.ascii.y);
  check('the ribbons do not overlap', R.huffman.y + R.huffman.h < R.ascii.y);
  check('the decode line clears both ribbons', R.ascii.y + R.ascii.h < R.decodeY);

  // The same picture has to survive a 16:9 development window.
  const wide = regionsFor(1280, 720);
  check(
    '16:9 keeps the same vertical order',
    meets(wide.tree.y + wide.tree.h, wide.histogram.y) &&
      wide.histogram.y + wide.histogram.h < wide.huffman.y &&
      wide.huffman.y + wide.huffman.h < wide.ascii.y &&
      wide.decodeY < 720
  );

  // A four-leaf tree given the full 1,700px of a wall is mostly empty space, so
  // small alphabets get a narrower box and stay centred.
  check('a small tree is capped and centred', regionsFor(2736, 1216, 4).w === 2736 &&
    regionsFor(2736, 1216, 4).tree.w < regionsFor(2736, 1216, 26).tree.w);
  check('a wide alphabet still gets the full box',
    regionsFor(2736, 1216, 26).tree.w === regionsFor(2736, 1216, 40).tree.w);
}

done();
