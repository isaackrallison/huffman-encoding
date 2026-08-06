/**
 * Prints the moment to screenshot each act of the sequence, as JSON.
 *
 * scripts/shoot.mjs needs to know when the build is halfway through for a given
 * message, and that depends on how many merges the message needs. Rather than
 * duplicate the timeline's arithmetic in the shooter, ask the timeline.
 *
 *   npx tsx scripts/boundaries.ts MISSISSIPPI
 */
import { buildHuffman } from '../src/lib/huffman.ts';
import { normalize } from '../src/lib/text.ts';
import { phaseBoundaries } from '../src/lib/timeline.ts';

/** How long to dwell on the finished picture before shooting it. */
const HOLD_DWELL_MS = 2500;

const h = buildHuffman(normalize(process.argv[2]) || 'MISSISSIPPI');
const bounds = phaseBoundaries(h);

console.log(
  JSON.stringify(
    bounds.map(({ phase, at }, i) => ({
      // The middle of each act, so nothing is caught on a boundary — except
      // `hold`, which is open-ended and just needs to have settled.
      name: phase,
      at: Math.round(i + 1 < bounds.length ? (at + bounds[i + 1].at) / 2 : at + HOLD_DWELL_MS),
    }))
  )
);
