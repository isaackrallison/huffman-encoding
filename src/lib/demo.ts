/**
 * The attract reel.
 *
 * An unattended wall has to explain itself, so each entry is chosen to teach one
 * thing about the code and is captioned with that thing rather than with a
 * description of what you can see. Between them they cover the whole range of
 * outcomes — the textbook case, the best case, the worst case, and the case
 * where Huffman is exactly a fixed-width code.
 *
 * Every entry is short on purpose. The decode walk is the payoff — the marker
 * descending the tree bit by bit — and it only gets drawn that way below
 * MAX_FLASH_HZ bits a second (see `isStepping`). Above that the walk falls back
 * to a summarized sweep, so a sentence or a page on the reel would mean an
 * unattended wall regularly skipping the one act that shows the code working.
 * Keeping every entry under the threshold also keeps their run lengths within
 * a few seconds of each other, so the loop paces evenly instead of stalling on
 * one long entry. Long messages are still reachable — they just arrive from a
 * visitor's phone, where someone is there to watch them.
 *
 * `scripts/test-demo.ts` asserts every entry still builds, still round-trips,
 * still lands in the compression band its caption claims, and still decodes
 * step by step — so a change to the tie-breaking rules can't quietly turn a
 * caption into a lie, and a longer entry can't quietly cost the reel its walk.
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
    tableCaption:
      'Eight letters, all equally common. Huffman can do no better than a balanced tree — three bits each — and writing that tree down costs more than the three bits save, so this one is not worth compressing at all.',
    savedRange: [0.6, 0.65],
  },
  {
    text: 'GATTACAGATTACA',
    caption: 'DNA has an alphabet of four, so six of ASCII’s eight bits are wasted on every base. Huffman gets it under two.',
    savedRange: [0.7, 0.8],
  },
  {
    text: 'BOOKKEEPER',
    caption: 'Doubled letters stack the histogram fast, and every stack that grows pulls its letter up the tree.',
    savedRange: [0.6, 0.72],
  },
];
