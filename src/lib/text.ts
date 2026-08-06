/**
 * Turning whatever a phone sent into something the wall can draw.
 *
 * Two failure modes to head off. An unbounded paste would produce a merge
 * animation that outlives the visitor's slot. And a message of pure punctuation
 * or emoji has no letters to count. So: cap the length, keep the characters a
 * letter tile can legibly hold, and reject what's left if it's empty.
 *
 * Note what the cap is *not* protecting against. The alphabet is bounded at 37
 * by the filter below, so length has no bearing on how wide the tree gets — a
 * page of prose and a single word both produce a tree you can read across the
 * hall. What length changes is the message row, the bit ribbons and the decode
 * line, and those now summarize instead of drawing every glyph (see
 * render/scene.ts). Hence a cap set by how long the sequence takes to play
 * rather than by what fits on screen.
 *
 * Nothing here is a security boundary — the text is drawn to a canvas, never to
 * HTML — but it is where a hostile or accidental input stops being a problem.
 */

/** Roughly a page of a book — beyond this the run outlasts a Footron slot. */
export const MAX_LENGTH = 1024;

/** Space is a real symbol and gets a real code; it just prints as `␣`. */
export const SPACE = ' ';

export function displaySymbol(symbol: string): string {
  return symbol === SPACE ? '␣' : symbol;
}

/**
 * Normalize submitted text: uppercase, collapse whitespace, keep letters,
 * digits and single spaces, truncate. Returns '' when nothing usable is left.
 */
export function normalize(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const kept = raw
    .toUpperCase()
    // Newlines and tabs become spaces *before* anything is deleted, so a line
    // break can't weld the last word of one line onto the first of the next.
    .replace(/\s+/g, ' ')
    // Latin letters and digits only: a tile has room for one glyph, and an
    // alphabet of CJK or emoji would blow past the palette and the layout.
    .replace(/[^A-Z0-9 ]/g, '')
    // …and collapse again, because deleting the punctuation between two spaces
    // leaves two. Space is a coded symbol here, so a doubled one is a phantom
    // character in the histogram and an extra code in the tree — it has to go.
    .replace(/ {2,}/g, ' ')
    .trim();
  if (!kept) return '';
  return kept.slice(0, MAX_LENGTH).trim();
}

/**
 * What a visitor can send.
 *
 * Nobody types here — not on the wall, where there is no keyboard, and not on
 * the phone, where a free text field mostly produced names and hellos: short,
 * all-distinct messages that compress badly and make the exhibit look like it
 * doesn't work. So the input is a menu, and every item on it is chosen to land
 * somewhere interesting on the savings bar.
 *
 * The groups are the four shapes worth seeing, in the order they teach best:
 * one word leaning hard on a few letters, a real sentence where the space wins,
 * a synthetic string at the edge of what Huffman can do, and — the case the
 * algorithm was actually built for — a long real message, where the codebook's
 * cost finally becomes small enough to disappear.
 *
 * The two long ones are deliberately the same length, 780 characters each, so
 * the pair is a controlled experiment: identical input size, and the only thing
 * that differs is the alphabet.
 *
 * Keep in sync with PICK_GROUPS in footron/controls/lib/index.js — the phone
 * panel is built from a different repo and cannot import this.
 */
export interface Pick {
  /** What the button says. Same as `text` unless the text is too long to be a label. */
  label: string;
  /** What is sent to the wall. Always already normalized. */
  text: string;
}

export interface PickGroup {
  label: string;
  items: readonly Pick[];
}

/**
 * Moby-Dick, chapter 1, first paragraph — public domain, and recognizable
 * enough that a visitor reads it as *a page of a book* rather than as a wall of
 * letters. Kept in its natural casing and punctuation here because that is what
 * anyone maintaining this file needs to read; `normalize` does the flattening,
 * so the source stays legible and the wall still gets its 37-symbol alphabet.
 *
 * The dashes are spaced deliberately: `normalize` deletes punctuation without
 * replacing it, so an unspaced em dash would weld "ago" and "never" into one
 * word that Melville did not write.
 */
const PAGE_ONE =
  'Call me Ishmael. Some years ago — never mind how long precisely — having ' +
  'little or no money in my purse, and nothing particular to interest me on ' +
  'shore, I thought I would sail about a little and see the watery part of the ' +
  'world. It is a way I have of driving off the spleen and regulating the ' +
  'circulation. Whenever I find myself growing grim about the mouth; whenever ' +
  'it is a damp, drizzly November in my soul; whenever I find myself ' +
  'involuntarily pausing before coffin warehouses, and bringing up the rear of ' +
  'every funeral I meet; and especially whenever my hypos get such an upper ' +
  'hand of me, that it requires a strong moral principle to prevent me from ' +
  'deliberately stepping into the street, and methodically knocking people’s ' +
  'hats off — then, I account it high time to get to sea as soon as I can.';

/**
 * Human mitochondrial DNA — the revised Cambridge Reference Sequence
 * (NC_012920.1), bases 1–780, from NCBI. Real data, not a plausible-looking
 * string of ACGT: this is on a wall next to the words "human DNA", which is a
 * claim, and inventing the sequence would make it a false one.
 *
 * Cut to 780 bases to match PAGE_ONE exactly. Same length, four symbols instead
 * of twenty-five, and the result is the sharpest thing on the menu: the bases
 * here are *not* equally common — C appears 249 times and G only 107 — and
 * Huffman still gives all four a flat two-bit code, because a Huffman code is a
 * whole number of bits and there is nowhere for that skew to go. 75.0% smaller
 * than ASCII, and exactly 2.000 bits a base, which is what a fixed-width code
 * for four symbols would have cost anyway.
 */
const MITOCHONDRIAL_DNA = [
  "GATCACAGGTCTATCACCCTATTAACCACTCACGGGAGCTCTCCATGCATTTGGTATTTT",
  "CGTCTGGGGGGTATGCACGCGATAGCATTGCGAGACGCTGGAGCCGGAGCACCCTATGTC",
  "GCAGTATCTGTCTTTGATTCCTGCCTCATCCTATTATTTATCGCACCTACGTTCAATATT",
  "ACAGGCGAACATACTTACTAAAGTGTGTTAATTAATTAATGCTTGTAGGACATAATAATA",
  "ACAATTGAATGTCTGCACAGCCACTTTCCACACAGACATCATAACAAAAAATTTCCACCA",
  "AACCCCCCCTCCCCCGCTTCTGGCCACAGCACTTAAACACATCTCTGCCAAACCCCAAAA",
  "ACAAAGAACCCTAACACCAGCCTAACCAGATTTCAAATTTTATCTTTTGGCGGTATGCAC",
  "TTTTAACAGTCACCCCCCAACTAACACATTATTTTCCCCTCCCACTCCCATACTACTAAT",
  "CTCATCAATACAACCCCCGCCCATCCTACCCAGCACACACACACCGCTGCTAACCCCATA",
  "CCCCGAACCAACCAAACCCCAAAGACACCCCCCACAGTTTATGTAGCTTACCTCCTCAAA",
  "GCAATACACTGAAAATGTTTAGACGGGCTCACATCACCCCATAAACAAATAGGTTTGGTC",
  "CTAGCCTTTCTATTAGCTCTTAGTAAGATTACACATGCAAGCATCCCCGTTCCAGTGAGT",
  "TCACCCTCTAAATCACCACGATCAAAAGGAACAAGCATCAAGCACGCAGCAATGCAGCTC",
].join('');

/** A pick whose label is its own text, which is most of them. */
const plain = (text: string): Pick => ({ label: text, text });

export const PICK_GROUPS: readonly PickGroup[] = [
  {
    label: 'words',
    items: [
      'MISSISSIPPI',
      'BOOKKEEPER',
      'ABRACADABRA',
      'SENSELESSNESS',
      'HULLABALOO',
      'COMMITTEE',
      'TENNESSEE',
      'BANANA',
    ].map(plain),
  },
  {
    label: 'sentences',
    items: [
      'TO BE OR NOT TO BE',
      'SHE SELLS SEASHELLS BY THE SEASHORE',
      'HOW MUCH WOOD WOULD A WOODCHUCK CHUCK',
      'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG',
      'NEVER ODD OR EVEN',
    ].map(plain),
  },
  {
    label: 'extremes',
    items: ['AAAAAAAAAB', 'ABCDEFGH', 'GATTACAGATTACA', '0101010101010101'].map(plain),
  },
  {
    label: 'the long ones',
    items: [
      { label: '📖 MOBY-DICK, PAGE ONE', text: normalize(PAGE_ONE) },
      { label: '🧬 HUMAN MITOCHONDRIAL DNA', text: MITOCHONDRIAL_DNA },
    ],
  },
];

/** Every pick, flattened — what the shuffle button and the on-screen dice draw from. */
export const RANDOM_WORDS: readonly string[] = PICK_GROUPS.flatMap((g) => g.items.map((p) => p.text));
