/**
 * The attract reel.
 *
 * An unattended wall has to explain itself, so each entry is chosen to teach one
 * thing about the code and is captioned with that thing rather than with a
 * description of what you can see. Between them they cover the whole range of
 * outcomes — the textbook case, the best case, the worst case, and the case
 * where Huffman is exactly a fixed-width code.
 *
 * `scripts/test-demo.ts` asserts every entry still builds, still round-trips,
 * and still lands in the compression band its caption claims — so a change to
 * the tie-breaking rules can't quietly turn a caption into a lie.
 */

export interface DemoEntry {
  text: string;
  /** The one idea this entry is here to show. True whatever is switched on. */
  caption: string;
  /**
   * Used instead of `caption` when SHOW_TABLE_COST is on, for entries whose real
   * lesson is about the cost of the codebook. Kept separate rather than folded
   * into `caption` so the reel never claims something the wall isn't showing —
   * "not worth compressing" reads as nonsense next to a bar that is plainly
   * shorter, which is exactly what you see with the table hidden.
   */
  tableCaption?: string;
  /** Inclusive bounds on `saved`, asserted by the test suite. */
  savedRange: [number, number];
}

export const REEL: DemoEntry[] = [
  {
    text: 'MISSISSIPPI',
    caption: 'S and I appear four times each and get the shortest codes. M appears once and pays for it.',
    savedRange: [0.7, 0.8],
  },
  {
    text: 'AAAAAAAAAB',
    caption: 'The most lopsided case there is. One letter dominates, so the tree is a ladder and almost every bit vanishes.',
    savedRange: [0.85, 0.9],
  },
  {
    text: 'ABCDEFGH',
    caption: 'Eight letters, all equally common. Huffman can do no better than a balanced tree — three bits each, and no letter is cheaper than any other.',
    savedRange: [0.6, 0.65],
  },
  {
    text: 'GATTACAGATTACA',
    caption: 'DNA has an alphabet of four, so seven of ASCII’s eight bits are wasted on every base. Huffman gets it under two.',
    savedRange: [0.7, 0.8],
  },
  {
    text: 'TO BE OR NOT TO BE',
    caption: 'Real English. The space is the most common character in almost any sentence, so it wins the shortest code.',
    savedRange: [0.55, 0.72],
  },
  {
    text: 'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG',
    caption:
      'Twenty-seven different characters and hardly any repeated. Huffman still helps, but far less than a word that leans on two or three letters.',
    tableCaption:
      'Twenty-seven different characters and hardly any repeated. The message shrinks — but writing the tree down costs more than the tree saves, so this one is not worth compressing at all.',
    savedRange: [0.4, 0.48],
  },
  {
    text: 'BOOKKEEPER',
    caption: 'Doubled letters stack the histogram fast, and every stack that grows pulls its letter up the tree.',
    savedRange: [0.6, 0.72],
  },
];
