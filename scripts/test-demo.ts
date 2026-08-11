// The attract reel.  →  npx tsx scripts/test-demo.ts
//
// An unattended wall spends most of its day playing this reel, and every caption
// makes a factual claim about what is on screen — "S and I get the shortest
// codes", "two bits each". A change to the tie-breaking rules or the normalizer
// could quietly turn one of those into a lie, so each entry is checked against
// the code it actually produces.

import { buildHuffman } from '../src/lib/huffman.ts';
import { REEL } from '../src/lib/demo.ts';
import { decode } from '../src/lib/huffman.ts';
import { normalize } from '../src/lib/text.ts';
import { isStepping, totalDuration } from '../src/lib/timeline.ts';
import { REEL_SPEED } from '../src/config.ts';
import { check, done } from './check.ts';

for (const entry of REEL) {
  const text = normalize(entry.text);
  check(`"${entry.text}" survives normalization intact`, text === entry.text, text);

  const h = buildHuffman(text);
  check(`"${entry.text}" round-trips`, decode(h.encoded, h.root).text === text);

  const [lo, hi] = entry.savedRange;
  check(
    `"${entry.text}" saves ${(h.saved * 100).toFixed(1)}%, within its caption's ${(lo * 100).toFixed(0)}–${(hi * 100).toFixed(0)}%`,
    h.saved >= lo && h.saved <= hi
  );

  check(`"${entry.text}" has a caption`, entry.caption.length > 20);
  // The reel must cycle inside a Footron slot, or a visitor sees one entry and
  // then the wall moves on to another experience mid-sentence.
  check(`"${entry.text}" plays in well under a slot`, totalDuration(h) < 60_000, `${Math.round(totalDuration(h) / 1000)}s`);
  // The descent is the payoff, and it is only drawn edge by edge below the
  // flash limit. An entry long enough to tip into the summarized sweep would
  // mean an unattended wall regularly skipping it — so the reel is kept to
  // messages short enough to walk. Measured at reel speed, which is what the
  // wall actually plays them at.
  check(`"${entry.text}" decodes step by step at reel speed`, isStepping(h, REEL_SPEED),
    `${h.encoded.length} bits`);
}

// --- and they run at roughly one pace --------------------------------------
{
  // Below the stepping threshold the decode is a flat 400ms a bit, so a reel of
  // short entries paces itself and every entry lands in the same handful of
  // seconds. This is the evenness that dropping the sentence and the pangram
  // bought — the pangram alone ran three times as long as the shortest entry —
  // and it is worth keeping. The band is deliberately loose: it is there to
  // catch a page-length entry creeping back in, not to police a second or two.
  const runs = REEL.map((e) => totalDuration(buildHuffman(e.text)) / REEL_SPEED);
  check('every entry plays in a comparable handful of seconds',
    Math.min(...runs) > 5_000 && Math.max(...runs) < 20_000,
    `${(Math.min(...runs) / 1000).toFixed(1)}–${(Math.max(...runs) / 1000).toFixed(1)}s`);
}

// --- the specific claims individual captions make --------------------------
{
  const miss = buildHuffman('MISSISSIPPI');
  check('MISSISSIPPI: S and I really do get the shortest codes',
    miss.codes.get('S')!.length <= 2 && miss.codes.get('I')!.length <= 2 &&
    miss.codes.get('M')!.length === 3);

  const flat = buildHuffman('ABCDEFGH');
  check('ABCDEFGH: every letter really does get three bits',
    [...flat.codes.values()].every((b) => b.length === 3));

  const dna = buildHuffman('GATTACAGATTACA');
  check('GATTACA: an alphabet of four, coded in under two bits a base',
    dna.codes.size === 4 && dna.huffmanBits / dna.text.length < 2,
    `${(dna.huffmanBits / dna.text.length).toFixed(2)} bits/base`);
  // The caption used to say seven, which is the figure for an alphabet of two.
  // Four symbols need two bits, so six of ASCII's eight are the waste.
  check('GATTACA: and six of ASCII\'s eight bits really are the waste',
    8 - Math.ceil(Math.log2(dna.codes.size)) === 6);

  const skew = buildHuffman('AAAAAAAAAB');
  check('AAAAAAAAAB: the tree is a two-leaf ladder', skew.steps.length === 1);

  // The claim the table-mode caption makes: eight equally common letters cost
  // three bits each, and the codebook that decodes them costs more than those
  // three bits ever saved.
  check('ABCDEFGH really is not worth compressing once its table is counted',
    flat.totalBits > flat.fixedBits, `${flat.totalBits} vs ${flat.fixedBits}`);
}

// --- the reel covers both answers ------------------------------------------
{
  // Most entries are a win, and at least one is not. If the entries that lose
  // once the code table is counted ever stopped losing, the reel would only
  // ever show Huffman working — which is the flattering half of the story.
  const withTable = REEL.map((e) => buildHuffman(e.text));
  check('at least one entry is a net loss with its table', withTable.some((h) => h.totalBits > h.fixedBits));
  check('and most are still a win',
    withTable.filter((h) => h.totalBits < h.fixedBits).length > withTable.length / 2);
}

// --- captions match whichever mode is switched on ---------------------------
{
  // SHOW_TABLE_COST is off by default, so the reel is normally read with the
  // table hidden. An entry whose lesson only makes sense *with* it has to carry
  // a second caption, or the wall would assert something it isn't showing.
  const tableTalk = /\btable\b|\btree down\b|writing (the|that)|worth compressing/i;
  const leaking = REEL.filter((e) => tableTalk.test(e.caption));
  check('no default caption talks about a cost the wall is hiding', leaking.length === 0,
    leaking.map((e) => e.text).join(' · '));

  const overClaiming = REEL.filter((e) => e.tableCaption && buildHuffman(e.text).totalBits <= buildHuffman(e.text).fixedBits);
  check('every table-mode caption belongs to an entry that really loses', overClaiming.length === 0,
    overClaiming.map((e) => e.text).join(' · '));

  check('the entry that loses carries both captions',
    REEL.some((e) => e.tableCaption && buildHuffman(e.text).totalBits > buildHuffman(e.text).fixedBits));
  check('both captions are written out, not one truncated from the other',
    REEL.every((e) => !e.tableCaption || (e.tableCaption.length > 40 && e.tableCaption !== e.caption)));
}

// --- the reel as a whole ---------------------------------------------------
{
  check('no entry appears twice', new Set(REEL.map((e) => e.text)).size === REEL.length);
  check('enough entries that the loop is not obvious', REEL.length >= 5);
  const span = REEL.map((e) => buildHuffman(e.text).saved);
  // The reel is meant to show the *range* of outcomes, not six versions of the
  // same result, so it should cover a wide band of compression ratios.
  check('the reel spans a wide range of savings', Math.max(...span) - Math.min(...span) > 0.2,
    `${(Math.min(...span) * 100).toFixed(0)}–${(Math.max(...span) * 100).toFixed(0)}%`);
}

done();
