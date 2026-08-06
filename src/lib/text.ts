/**
 * Turning whatever a phone sent into something the wall can draw.
 *
 * Two failure modes to head off. A 4,000-character paste would produce a tree
 * with 60+ leaves at four pixels each — unreadable, and a merge animation that
 * outlives the visitor's slot. And a message of pure punctuation or emoji has no
 * letters to count. So: cap the length, keep the characters a letter tile can
 * legibly hold, and reject what's left if it's empty.
 *
 * Nothing here is a security boundary — the text is drawn to a canvas, never to
 * HTML — but it is where a hostile or accidental input stops being a problem.
 */

/** Beyond this the tree stops being readable across the wall. */
export const MAX_LENGTH = 64;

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
    .replace(/\s+/g, ' ')
    // Latin letters and digits only: a tile has room for one glyph, and an
    // alphabet of CJK or emoji would blow past the palette and the layout.
    .replace(/[^A-Z0-9 ]/g, '')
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
 * Keep in sync with SUGGESTIONS in footron/controls/lib/index.js — the phone
 * panel is built from a different repo and cannot import this.
 */
export interface PickGroup {
  label: string;
  items: readonly string[];
}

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
    ],
  },
  {
    label: 'sentences',
    items: [
      'TO BE OR NOT TO BE',
      'SHE SELLS SEASHELLS BY THE SEASHORE',
      'HOW MUCH WOOD WOULD A WOODCHUCK CHUCK',
      'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG',
      'NEVER ODD OR EVEN',
    ],
  },
  {
    label: 'extremes',
    items: ['AAAAAAAAAB', 'ABCDEFGH', 'GATTACAGATTACA', '0101010101010101'],
  },
] as const;

/** Every pick, flattened — what the shuffle button and the on-screen dice draw from. */
export const RANDOM_WORDS: readonly string[] = PICK_GROUPS.flatMap((g) => g.items);
