// Page-length messages for the suites that need one.
//
// The menu used to carry two — a page of Moby-Dick and 780 bases of human
// mitochondrial DNA — and several tests reached into PICK_GROUPS for them,
// because a long message is what exercises the renderer's summarizing paths:
// the wrapped message block, sub-pixel ribbon cells, and the summarized decode
// walk. Those picks are gone (they were too long to walk the decode one bit at
// a time, which is the act the exhibit exists to show), but the paths are not:
// the Footron socket will hand the wall whatever a client sends, up to
// MAX_LENGTH, and it still has to draw it.
//
// So the long messages live here now — as test fixtures, which is what they had
// become. Generated rather than quoted, since nothing asserts on their content
// any more, only on their shape: one with a prose-sized alphabet, one with an
// alphabet of four. Both are 780 characters, the length the two picks shared.
import { normalize } from '../src/lib/text.ts';

const LENGTH = 780;

/** Prose: a wide-ish alphabet with the space as its most common symbol. */
export const LONG_PROSE = normalize(
  'CALL ME ISHMAEL SOME YEARS AGO NEVER MIND HOW LONG PRECISELY HAVING LITTLE '
    .repeat(12)
).slice(0, LENGTH);

/** Four symbols, unevenly weighted — the shape a sequence read has. */
export const LONG_SEQUENCE = 'GATTACAGGCCATTACCGGATCCAGTACGGTTACCAGGCA'
  .repeat(Math.ceil(LENGTH / 40))
  .slice(0, LENGTH);

/** Both, for suites that want to draw every shape a long message comes in. */
export const LONG_MESSAGES = [LONG_PROSE, LONG_SEQUENCE];
