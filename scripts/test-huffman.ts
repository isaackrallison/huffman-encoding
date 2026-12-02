// The algorithm itself.  →  npx tsx scripts/test-huffman.ts
//
// Three things are worth pinning here. That the code round-trips, because a
// wall that draws a decode walk producing the wrong letters is worse than one
// that draws nothing. That it is genuinely *optimal* and not merely plausible —
// checked against an exhaustive search rather than against a second Huffman
// implementation, which would only prove the two agree. And that it is
// deterministic, because the tree is redrawn every frame and a tie broken
// differently between frames would make it flicker between two shapes.

import {
  ASCII_BITS,
  buildHuffman,
  countSymbols,
  decode,
  depth,
  encode,
  leavesOf,
  tableCost,
} from '../src/lib/huffman.ts';
import { check, done } from './check.ts';

// --- round trip ------------------------------------------------------------
{
  const cases = ['MISSISSIPPI', 'A', 'AAAA', 'AB', 'TO BE OR NOT TO BE', 'ABCDEFGH', 'ZYXWVUTSRQPONMLKJIHGFEDCBA'];
  const bad = cases.filter((text) => {
    const h = buildHuffman(text);
    return decode(h.encoded, h.root).text !== text;
  });
  check('every case decodes back to itself', bad.length === 0, bad.join(', '));

  // Where each letter ends in the stream. A Huffman stream has no separators, so
  // this is the only thing that lets anything land *on* a letter rather than
  // part way into one — the decode highlight cuts the bitstream here so a lit
  // path always reaches a leaf. Checked by decoding each prefix: a prefix that
  // ends on a boundary yields exactly the characters up to it, with no bits
  // stranded part way down the tree.
  const wrong = cases.filter((text) => {
    const h = buildHuffman(text);
    if (h.symbolEnds.length !== [...text].length) return true;
    if (h.symbolEnds[h.symbolEnds.length - 1] !== h.encoded.length) return true;
    return h.symbolEnds.some((end, i) => decode(h.encoded.slice(0, end), h.root).text !== [...text].slice(0, i + 1).join(''));
  });
  check('every symbol boundary is where a letter really ends', wrong.length === 0, wrong.join(', '));
}

// --- MISSISSIPPI, the case everyone knows ----------------------------------
{
  const h = buildHuffman('MISSISSIPPI');
  const lengths = Object.fromEntries([...h.codes].map(([s, b]) => [s, b.length]));
  // Which specific bits each letter gets depends on tie-breaking, but the
  // *lengths* are forced: S and I appear four times, P twice, M once.
  check('code lengths are 1/2/3/3', lengths.S === 1 && lengths.I === 2 && lengths.P === 3 && lengths.M === 3,
    JSON.stringify(lengths));
  check('encodes to 21 bits', h.huffmanBits === 21, String(h.huffmanBits));
  check('ASCII would need 88', h.fixedBits === 88);
  check('saved is ~76%', Math.abs(h.saved - (1 - 21 / 88)) < 1e-12, `${(h.saved * 100).toFixed(1)}%`);
  check('one merge fewer than there are letters', h.steps.length === 3);
}

// --- prefix-free -----------------------------------------------------------
{
  const h = buildHuffman('THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG');
  const codes = [...h.codes.values()];
  const clash = codes.some((a) => codes.some((b) => a !== b && b.startsWith(a)));
  check('no code is a prefix of another', !clash);
  check('every symbol has a code', h.codes.size === countSymbols(h.text).length);
}

// --- optimality, against exhaustive search ---------------------------------
{
  /**
   * The cheapest total cost any prefix-free code could achieve for these
   * weights. By Kraft's inequality a length vector is realizable as a prefix
   * code exactly when Σ 2^-l ≤ 1, so searching length vectors is a complete
   * search over prefix codes — no tree enumeration needed.
   */
  function optimalCost(weights: number[]): number {
    const n = weights.length;
    const maxLen = Math.max(2, n);
    let best = Infinity;
    const recurse = (i: number, kraft: number, cost: number): void => {
      if (cost >= best) return;
      if (i === n) {
        best = cost;
        return;
      }
      for (let l = 1; l <= maxLen; l++) {
        // A longer code costs more here but leaves more Kraft budget for the
        // symbols after it, so a length that overflows is skipped, not final.
        const k = kraft + 2 ** -l;
        if (k > 1 + 1e-12) continue;
        recurse(i + 1, k, cost + weights[i] * l);
      }
    };
    recurse(0, 0, 0);
    return best;
  }

  const texts = [
    'MISSISSIPPI',
    'AAAAAAAAAB',
    'ABCDEFGH',
    'AABBBCCCCDDDDDEEEEEEE',
    'BANANA',
    'ABBCCCDDDDEEEEE',
    'HELLO WORLD',
  ];
  const wrong: string[] = [];
  for (const text of texts) {
    const h = buildHuffman(text);
    const weights = h.counts.map((c) => c.count);
    if (weights.length < 2) continue;
    const best = optimalCost(weights);
    if (h.huffmanBits !== best) wrong.push(`${text}: got ${h.huffmanBits}, best ${best}`);
  }
  check('matches an exhaustive search over all prefix codes', wrong.length === 0, wrong.join(' · '));
}

// --- determinism -----------------------------------------------------------
{
  const shape = (text: string) =>
    [...buildHuffman(text).codes].sort().map(([s, b]) => `${s}=${b}`).join(',');
  // Ties are everywhere in short text — MISSISSIPPI has two weight-4 nodes the
  // moment its letters are counted — so the same input must always break them
  // the same way or the drawn tree would change between frames.
  const same = ['MISSISSIPPI', 'ABCD', 'AABBCCDD'].every((t) => {
    const first = shape(t);
    for (let i = 0; i < 20; i++) if (shape(t) !== first) return false;
    return true;
  });
  check('the same text always yields the same code', same);
}

// --- degenerate alphabets --------------------------------------------------
{
  const one = buildHuffman('AAAA');
  check('a one-symbol tree is a bare leaf', one.root.kind === 'leaf');
  // Without the single-bit convention this symbol's code would be '', which
  // encodes to nothing and decodes forever.
  check('its symbol still gets one bit', one.codes.get('A') === '0');
  check('it encodes to one bit per letter', one.encoded === '0000');
  check('it decodes back', decode(one.encoded, one.root).text === 'AAAA');
  check('no merges happened', one.steps.length === 0);
  check('it still beats ASCII', one.saved === 1 - 4 / 32);

  const two = buildHuffman('AB');
  check('two symbols means one bit each', two.huffmanBits === 2);
  check('and one merge', two.steps.length === 1);
}

// --- structural helpers the renderer leans on ------------------------------
{
  const h = buildHuffman('ABBCCCDDDD');
  check('leaves and symbols agree', leavesOf(h.root).length === h.codes.size);
  check('depth equals the longest code', depth(h.root) === Math.max(...[...h.codes.values()].map((b) => b.length)));
  check('root weight is the message length', h.root.weight === h.text.length);
  check('every merge is recorded', h.steps.length === h.codes.size - 1);
  const total = h.counts.reduce((n, c) => n + c.count * (h.codes.get(c.symbol)!.length), 0);
  check('bit count is Σ count × code length', total === h.huffmanBits);
  check('fixed width is 8 bits a letter', h.fixedBits === h.text.length * ASCII_BITS);
  check('encode is the concatenation of codes', encode(h.text, h.codes) === h.encoded);
}

// --- what the code table costs ---------------------------------------------
{
  // A Huffman code is unreadable without its tree, so quoting only the message
  // length is the flattering comparison every explanation of Huffman makes. The
  // exhibit draws the table as extra bits, which only works if the number is
  // right: a preorder walk is one bit per node plus 8 bits per leaf symbol, and
  // a tree with n leaves has 2n − 1 nodes.
  check('the table is 10n − 1 bits', tableCost(4) === 39 && tableCost(1) === 9 && tableCost(27) === 269);
  const byHand = [1, 2, 4, 27].every((n) => tableCost(n) === 2 * n - 1 + 8 * n);
  check('which is the node bits plus the symbol bits', byHand);

  const miss = buildHuffman('MISSISSIPPI');
  check('MISSISSIPPI: 21 bits of message, 39 of table', miss.tableBits === 39 && miss.totalBits === 60);
  check('and it still beats ASCII once counted', miss.totalBits < miss.fixedBits);
  check('but by much less than the headline', miss.savedWithTable < miss.saved,
    `${(miss.savedWithTable * 100).toFixed(0)}% vs ${(miss.saved * 100).toFixed(0)}%`);

  // The case worth having on the wall: a wide alphabet with almost no repeats.
  // Describing the code costs more than the code saves, and savedWithTable has
  // to be allowed to go negative to say so.
  const pangram = buildHuffman('THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG');
  check('a pangram loses once the table is counted', pangram.totalBits > pangram.fixedBits,
    `${pangram.totalBits} vs ${pangram.fixedBits}`);
  check('and savedWithTable goes negative to say so', pangram.savedWithTable < 0,
    `${(pangram.savedWithTable * 100).toFixed(0)}%`);
  check('while the message-only figure still looks like a win', pangram.saved > 0.4);

  const skew = buildHuffman('AAAAAAAAAB');
  check('a lopsided message wins comfortably either way', skew.totalBits < skew.fixedBits);

  const consistent = ['A', 'AB', 'BANANA', 'HELLO WORLD'].every((t) => {
    const h = buildHuffman(t);
    return h.totalBits === h.huffmanBits + h.tableBits && h.tableBits === tableCost(h.codes.size);
  });
  check('total is always message plus table', consistent);
}

// --- the merge log the animation replays -----------------------------------
{
  const h = buildHuffman('MISSISSIPPI');
  const queueShrinks = h.steps.every((s, i) => s.queue.length === h.codes.size - i);
  check('each step records the queue before it', queueShrinks);
  const merged = h.steps.every((s) => {
    const parent = h.nodes.get(s.parent);
    return parent?.kind === 'branch' && parent.left.id === s.left && parent.right.id === s.right;
  });
  check('each step names the node it built', merged);
  const lightestFirst = h.steps.every((s) => h.nodes.get(s.left)!.weight <= h.nodes.get(s.right)!.weight);
  check('the lighter node is always the 0-branch', lightestFirst);
  check('the last merge produced the root', h.steps.at(-1)!.parent === h.root.id);
}

done();
