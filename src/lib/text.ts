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
 * The groups are the three shapes worth seeing, in the order they teach best:
 * one word leaning hard on a few letters, a real sentence where the space wins,
 * and a synthetic string at the edge of what Huffman can do.
 *
 * There were two page-length picks here as well — Moby-Dick's first paragraph
 * and 780 bases of human mitochondrial DNA — and they are gone. They made the
 * best argument on the menu (a long message is where the codebook's cost
 * disappears) and the worst viewing: past 30 bits the decode walk stops being
 * drawn edge by edge and turns into a summarized sweep, so the one act that
 * shows the code *working* was the act you couldn't watch. Nothing on the menu
 * now runs long enough to leave the stepped mode.
 *
 * The wall still has to survive a long message — `normalize` caps at
 * MAX_LENGTH, and the renderer keeps its summarizing paths — because the menu
 * is the only *intended* input, not the only possible one: anything can arrive
 * over the Footron socket.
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
];

/** Every pick, flattened — what the shuffle button and the on-screen dice draw from. */
export const RANDOM_WORDS: readonly string[] = PICK_GROUPS.flatMap((g) => g.items.map((p) => p.text));
