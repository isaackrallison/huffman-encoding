/**
 * Best compression so far.
 *
 * This is the whole "game" — a target rather than a contest. There is no timer,
 * no round and no opponent, so the exhibit never has an awkward empty lobby or a
 * loser; a visitor who beats the top line has simply found a better word than
 * anyone before them today. Attract-reel entries count too, so the board is
 * never blank and always has something to beat.
 *
 * In memory only: the wall is one browser profile all day, and a board that
 * survived the session would belong to whoever happened to be there first.
 */

export interface Entry {
  text: string;
  saved: number;
}

const pct = (n: number) => `${Math.round(n * 100)}%`;

/**
 * A page of prose has no business being a leaderboard row, and the panel is a
 * fixed column on the wall — so a long entry is shown by its opening words.
 * Enough to recognize what you sent, which is all this line has to do.
 */
const MAX_ROW = 22;
const shorten = (text: string) => (text.length > MAX_ROW ? `${text.slice(0, MAX_ROW - 1)}…` : text);

export default function Leaderboard({ entries, challenge }: { entries: Entry[]; challenge: number }) {
  return (
    <section className="panel board shown" aria-label="Best compression so far">
      <h2>BEST SO FAR</h2>
      <ol>
        {entries.map((e, i) => (
          <li key={e.text}>
            <span className="rank">{i + 1}</span>
            <span className="word" title={e.text}>
              {shorten(e.text)}
            </span>
            <span className="saved">{pct(e.saved)}</span>
          </li>
        ))}
      </ol>
      {entries.length > 0 && (
        <p className="challenge">
          beat <strong>{pct(challenge)}</strong>
        </p>
      )}
    </section>
  );
}
