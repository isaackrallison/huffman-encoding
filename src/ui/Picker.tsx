/**
 * The development picker.
 *
 * The wall has none — every real submission arrives from a visitor's phone — so
 * this panel exists to make the exhibit workable at a desk. It is hidden on the
 * wall (`.app.wall .picker` in index.css) rather than removed, so the code path
 * a developer exercises is the same one the phone drives: pick a message, send
 * it, watch the tree.
 */
import { PICK_GROUPS } from '../lib/text.ts';

export default function Picker({
  onSubmit,
  onRandom,
  current,
}: {
  onSubmit: (raw: string) => void;
  onRandom: () => void;
  /** The message on the wall right now, so the chip that put it there can say so. */
  current: string | undefined;
}) {
  return (
    <div className="picker">
      {PICK_GROUPS.map((group) => (
        <div key={group.label} className="picker-group">
          <span className="picker-label">{group.label}</span>
          <div className="picker-chips">
            {group.items.map((item) => (
              <button
                key={item.label}
                type="button"
                className={item.text === current ? 'chip on' : 'chip'}
                aria-pressed={item.text === current}
                onClick={() => onSubmit(item.text)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>
      ))}
      <button type="button" className="chip dice" onClick={onRandom} aria-label="Random pick">
        🎲 surprise me
      </button>
    </div>
  );
}
