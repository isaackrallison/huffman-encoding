/**
 * Huffman coding — the whole algorithm, as pure data.
 *
 * The wall replays a *recorded* build rather than racing a live one, so this
 * module returns the merge sequence alongside the finished tree. Every step is
 * something the animation can draw and something a test can assert.
 *
 * Determinism matters more here than it usually does. Ties are common in short
 * text (MISSISSIPPI has two weight-4 nodes the moment S and I are counted), and
 * a tie broken differently on two frames would redraw a different tree for the
 * same word. The comparator below is a total order, so a given string always
 * produces byte-identical output — which is also what lets the demo reel be
 * pinned by tests.
 */

export interface Leaf {
  kind: 'leaf';
  id: number;
  /** Insertion order among leaves — the tie-break of last resort. */
  seq: number;
  weight: number;
  symbol: string;
}

export interface Branch {
  kind: 'branch';
  id: number;
  seq: number;
  weight: number;
  left: HuffNode;
  right: HuffNode;
}

export type HuffNode = Leaf | Branch;

/** One `merge` of the priority queue, in the order it happened. */
export interface MergeStep {
  /** Ids present in the queue *before* this merge, lightest first. */
  queue: number[];
  left: number;
  right: number;
  parent: number;
  weight: number;
}

export interface Code {
  symbol: string;
  bits: string;
  count: number;
}

export interface Huffman {
  text: string;
  /** Symbol counts, heaviest first, ties alphabetical. */
  counts: Code[];
  root: HuffNode;
  nodes: Map<number, HuffNode>;
  steps: MergeStep[];
  /** symbol → bit string. */
  codes: Map<string, string>;
  /** The full encoded message. */
  encoded: string;
  /**
   * Where each symbol ends in `encoded` — one bit index per character of
   * `text`, the last being `encoded.length`.
   *
   * A Huffman stream has no separators: the only thing that says where one
   * letter stops and the next starts is the walk down the tree. That is the
   * point of the code and a nuisance for anything that needs to land *on* a
   * letter, which is why the boundaries are recorded once here rather than
   * rediscovered by re-walking the tree. The decode highlight uses them to
   * make sure a lit path always reaches a leaf (see `Frame.lit`).
   */
  symbolEnds: number[];
  /** Bits a fixed-width code would need for the same message. */
  fixedBits: number;
  huffmanBits: number;
  /** Bits to write down the tree itself, so a decoder can read the message. */
  tableBits: number;
  /** What actually has to be stored or sent: message + table. */
  totalBits: number;
  /** 0…1, message only. Zero when Huffman saves nothing; never negative. */
  saved: number;
  /**
   * Saving once the table is counted. **Can be negative** — for a message with
   * a wide alphabet and few repeats, describing the code costs more than the
   * code saves.
   */
  savedWithTable: number;
}

/** Bits per symbol for the naive comparison ribbon: plain 8-bit ASCII. */
export const ASCII_BITS = 8;

/**
 * What it costs to write down the tree, in bits.
 *
 * A Huffman code is worthless without its codebook: whoever reads the bitstream
 * needs the same tree that produced it, so the honest size of a compressed
 * message is the message *plus* the table. Quoting only the message is the
 * comparison every explanation of Huffman quietly makes, and it is why the
 * exhibit draws the table as extra bits on the end of the bar rather than
 * mentioning it in a footnote.
 *
 * The tree is stored as a preorder walk: one bit per node saying branch (0) or
 * leaf (1), plus 8 bits for each leaf's symbol. A tree with n leaves has 2n − 1
 * nodes, so the whole table is `(2n − 1) + 8n` = **10n − 1** bits. There are
 * tighter schemes — canonical Huffman ships only the code lengths — but this one
 * is exactly what the picture on screen shows, and being able to point at the
 * thing you are counting is worth more here than the last few bits.
 */
export function tableCost(distinctSymbols: number): number {
  const n = Math.max(1, distinctSymbols);
  return 10 * n - 1;
}

/**
 * Total order over queue entries: lightest first; among equal weights, leaves
 * before branches (keeps single letters shallow, which reads better and matches
 * the textbook drawing of MISSISSIPPI); then by insertion order.
 */
function precedes(a: HuffNode, b: HuffNode): boolean {
  if (a.weight !== b.weight) return a.weight < b.weight;
  if (a.kind !== b.kind) return a.kind === 'leaf';
  return a.seq < b.seq;
}

/** Sorted insert — the queue is short (≤ ~64), so this beats a heap for clarity. */
function insert(queue: HuffNode[], node: HuffNode): void {
  let i = 0;
  while (i < queue.length && precedes(queue[i], node)) i++;
  queue.splice(i, 0, node);
}

/**
 * Count symbols in already-normalized text. Returns heaviest-first so the
 * histogram and the codebook agree on row order.
 */
export function countSymbols(text: string): Code[] {
  const tally = new Map<string, number>();
  for (const ch of text) tally.set(ch, (tally.get(ch) ?? 0) + 1);
  return [...tally]
    .map(([symbol, count]) => ({ symbol, count, bits: '' }))
    .sort((a, b) => b.count - a.count || (a.symbol < b.symbol ? -1 : 1));
}

/**
 * Walk the tree to read codes off it. Left edge = 0, right edge = 1.
 *
 * A one-symbol alphabet has no edges at all, so its code would be the empty
 * string — which encodes to nothing and decodes to an infinite loop. Such a
 * root gets the single bit `0`, the usual convention.
 */
export function readCodes(root: HuffNode): Map<string, string> {
  const codes = new Map<string, string>();
  if (root.kind === 'leaf') {
    codes.set(root.symbol, '0');
    return codes;
  }
  const walk = (node: HuffNode, bits: string): void => {
    if (node.kind === 'leaf') {
      codes.set(node.symbol, bits);
      return;
    }
    walk(node.left, bits + '0');
    walk(node.right, bits + '1');
  };
  walk(root, '');
  return codes;
}

export function encode(text: string, codes: Map<string, string>): string {
  let out = '';
  for (const ch of text) {
    const bits = codes.get(ch);
    if (bits === undefined) throw new Error(`no code for ${JSON.stringify(ch)}`);
    out += bits;
  }
  return out;
}

/**
 * Decode a bitstream against a tree. Returns the symbols *and* the node path,
 * because the wall's decode walker draws the path, not just the answer.
 */
export function decode(bits: string, root: HuffNode): { text: string; path: number[] } {
  const path: number[] = [];
  if (root.kind === 'leaf') {
    // Single-symbol tree: every bit is one whole symbol.
    for (let i = 0; i < bits.length; i++) path.push(root.id);
    return { text: root.symbol.repeat(bits.length), path };
  }
  let out = '';
  let node: HuffNode = root;
  for (const bit of bits) {
    node = bit === '0' ? (node as Branch).left : (node as Branch).right;
    path.push(node.id);
    if (node.kind === 'leaf') {
      out += node.symbol;
      node = root;
    }
  }
  return { text: out, path };
}

/** Every node in the tree, for id lookup during animation. */
function indexNodes(root: HuffNode, into: Map<number, HuffNode>): void {
  into.set(root.id, root);
  if (root.kind === 'branch') {
    indexNodes(root.left, into);
    indexNodes(root.right, into);
  }
}

/**
 * Build everything the wall needs from one already-normalized string.
 * Throws on empty text — callers normalize first and check.
 */
export function buildHuffman(text: string): Huffman {
  if (!text) throw new Error('buildHuffman: empty text');

  const counts = countSymbols(text);
  let nextId = 0;

  // Leaves enter the queue heaviest-first in `counts` order but are seeded into
  // the queue by the comparator, so seq is just a stable tie-break.
  const leaves: Leaf[] = counts.map((c, seq) => ({
    kind: 'leaf' as const,
    id: nextId++,
    seq,
    weight: c.count,
    symbol: c.symbol,
  }));

  const queue: HuffNode[] = [];
  for (const leaf of leaves) insert(queue, leaf);

  const steps: MergeStep[] = [];
  let seq = leaves.length;
  while (queue.length > 1) {
    const before = queue.map((n) => n.id);
    const left = queue.shift()!;
    const right = queue.shift()!;
    const parent: Branch = {
      kind: 'branch',
      id: nextId++,
      seq: seq++,
      weight: left.weight + right.weight,
      left,
      right,
    };
    steps.push({ queue: before, left: left.id, right: right.id, parent: parent.id, weight: parent.weight });
    insert(queue, parent);
  }

  const root = queue[0];
  const codes = readCodes(root);
  const encoded = encode(text, codes);
  const symbolEnds: number[] = [];
  {
    let at = 0;
    for (const ch of text) {
      at += codes.get(ch)!.length;
      symbolEnds.push(at);
    }
  }
  const fixedBits = text.length * ASCII_BITS;
  const huffmanBits = encoded.length;

  const nodes = new Map<number, HuffNode>();
  indexNodes(root, nodes);

  const tableBits = tableCost(counts.length);
  const totalBits = huffmanBits + tableBits;

  return {
    text,
    counts: counts.map((c) => ({ ...c, bits: codes.get(c.symbol) ?? '' })),
    root,
    nodes,
    steps,
    codes,
    encoded,
    symbolEnds,
    fixedBits,
    huffmanBits,
    tableBits,
    totalBits,
    saved: fixedBits === 0 ? 0 : Math.max(0, 1 - huffmanBits / fixedBits),
    // Not clamped: a wide alphabet with few repeats really can come out bigger,
    // and hiding that would be the same dishonesty the table cost exists to fix.
    savedWithTable: fixedBits === 0 ? 0 : 1 - totalBits / fixedBits,
  };
}

/**
 * Longest root-to-leaf path, in edges. The tree renderer needs this to pick a
 * vertical scale before it lays anything out.
 */
export function depth(node: HuffNode): number {
  return node.kind === 'leaf' ? 0 : 1 + Math.max(depth(node.left), depth(node.right));
}

/** Leaves left-to-right — the order they appear across the bottom of the tree. */
export function leavesOf(node: HuffNode): Leaf[] {
  if (node.kind === 'leaf') return [node];
  return [...leavesOf(node.left), ...leavesOf(node.right)];
}
