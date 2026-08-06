/**
 * The code, read off the finished tree.
 *
 * This is the payoff panel: it holds still while the canvas moves, so someone
 * who walks up mid-animation can still see what the exhibit is *for* — a table
 * of letters against bit strings, sorted by how common the letter is, so the
 * pattern (common → short) is the shape of the column rather than something you
 * have to be told.
 */
import type { Huffman } from '../lib/huffman.ts';
import { displaySymbol } from '../lib/text.ts';

export default function Codebook({
  huff,
  colors,
  revealed,
}: {
  huff: Huffman;
  colors: Map<string, string>;
  revealed: boolean;
}) {
  // A pangram has 27 symbols; a single column of those would run off the bottom
  // of the wall. Past a dozen rows it splits, which also keeps the column short
  // enough to take in at a glance.
  const wide = huff.counts.length > 12;

  return (
    <section
      className={`panel codebook${wide ? ' two-col' : ''}${revealed ? ' shown' : ''}`}
      aria-label="Codebook"
    >
      <h2>CODEBOOK</h2>
      <ol>
        {/* The panel fades in as one. An earlier version staggered each row by
            index, which looked nice for a short alphabet and left a pangram's
            second column stranded at a delay that never resolved. */}
        {huff.counts.map((c) => (
          <li key={c.symbol}>
            <span className="sym" style={{ color: colors.get(c.symbol) }}>
              {displaySymbol(c.symbol)}
            </span>
            <span className="count">×{c.count}</span>
            <span className="bits" style={{ color: colors.get(c.symbol) }}>
              {c.bits}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
