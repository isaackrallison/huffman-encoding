/**
 * The numbers the exhibit exists to produce.
 *
 * The big line is the one that reads from across the room: this many bits became
 * that many. The small line under it is the honest one — a Huffman code can't be
 * read without the tree that made it, so the real cost of the message includes
 * writing that tree down. For a short message with a wide alphabet the table
 * costs more than the code saves, and it says so rather than quoting the
 * flattering number the way most explanations of Huffman do.
 *
 * That second line is off by default; see SHOW_TABLE_COST.
 */
import { SHOW_TABLE_COST } from '../config.ts';
import { ASCII_BITS, type Huffman } from '../lib/huffman.ts';

const pct = (n: number) => `${Math.round(Math.abs(n) * 100)}%`;

export default function StatsBar({ huff, revealed }: { huff: Huffman; revealed: boolean }) {
  const wins = huff.totalBits < huff.fixedBits;

  return (
    <section className={`stats${revealed ? ' shown' : ''}`} aria-live="polite">
      <div className="stats-main">
        <span className="from">{huff.fixedBits}</span>
        <span className="arrow">→</span>
        <span className="to">{huff.huffmanBits}</span>
        <span className="unit">bits</span>
        <span className="saved">{pct(huff.saved)} smaller</span>
        <span className="avg">
          {(huff.huffmanBits / huff.text.length).toFixed(2)} bits per letter, against {ASCII_BITS}
        </span>
      </div>
      {SHOW_TABLE_COST && (
        <p className={`stats-table${wins ? '' : ' loss'}`}>
          …but the code is unreadable without its tree. Writing that down costs{' '}
          <strong>{huff.tableBits} bits</strong> more, so the real total is{' '}
          <strong>{huff.totalBits}</strong> —{' '}
          {wins
            ? `still ${pct(huff.savedWithTable)} smaller than ASCII`
            : `${pct(huff.savedWithTable)} larger than ASCII, so here it isn't worth it`}
        </p>
      )}
    </section>
  );
}
