/**
 * The exhibit.
 *
 * One submission at a time: text arrives (from a phone, the attract reel, or the
 * development input box), gets normalized, and starts the timeline over. The
 * canvas draws the scene; everything in here is the chrome around it and the
 * decision about what should be playing.
 *
 * Nothing is persisted. On the wall this is one browser profile running all day,
 * so carrying a session forward would hand one visitor's words to the next.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { REEL_SPEED, SHOW_TABLE_COST } from './config.ts';
import { buildHuffman, type Huffman } from './lib/huffman.ts';
import { REEL } from './lib/demo.ts';
import { MAX_SPEED, footronEnabled, useFootronControls } from './lib/footron.ts';
import { RANDOM_WORDS, normalize } from './lib/text.ts';
import { letterColors } from './lib/palette.ts';
import { frameAt, phaseBoundaries, totalDuration, type Phase } from './lib/timeline.ts';
import { draw } from './render/scene.ts';
import { useCanvas } from './render/useCanvas.ts';
import Codebook from './ui/Codebook.tsx';
import Leaderboard, { type Entry } from './ui/Leaderboard.tsx';
import StatsBar from './ui/StatsBar.tsx';
import Picker from './ui/Picker.tsx';

const FOOTRON = footronEnabled();
const params = new URLSearchParams(window.location.search);
/** `?wall=1` previews the wall's chrome without opening a socket — what the
 *  launcher art is shot through, since the wall has no development keyboard. */
const WALL_CHROME = FOOTRON || params.get('wall') === '1';

/**
 * How long the wall waits before taking itself back. Shorter on the wall than on
 * a desk: an exhibit that has been ignored for fifteen seconds should be
 * demonstrating itself again, whereas a developer staring at one tree should be
 * left alone for a while.
 */
const IDLE_MS = FOOTRON ? 15_000 : 45_000;
/** Beat between reel entries, after the sequence has finished playing. */
const REEL_HOLD_MS = 5_000;

const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** A random word, never the one already on screen. */
function pickWord(avoid: string | undefined): string {
  const pool = RANDOM_WORDS.filter((w) => w !== avoid);
  return pool[Math.floor(Math.random() * pool.length)];
}

export default function App() {
  const [huff, setHuff] = useState<Huffman | null>(null);
  const [caption, setCaption] = useState<string | null>(null);
  const [phase, setPhase] = useState<Phase>('gather');
  const [speed, setSpeed] = useState(1);
  const [auto, setAuto] = useState(!params.has('noauto'));
  const [board, setBoard] = useState<Entry[]>([]);
  const [toast, setToast] = useState<string | null>(null);

  const startedAt = useRef(0);
  const lastActivity = useRef(performance.now());
  const reelIndex = useRef(-1);

  const play = useCallback((text: string, why: string | null) => {
    const built = buildHuffman(text);
    startedAt.current = performance.now();
    setHuff(built);
    setCaption(why);
    setPhase('gather');
    setBoard((prev) => {
      const next = [...prev.filter((e) => e.text !== built.text), { text: built.text, saved: built.saved }];
      return next.sort((a, b) => b.saved - a.saved).slice(0, 5);
    });
  }, []);

  /** A visitor's text takes the wall away from the reel. */
  const submit = useCallback(
    (raw: string) => {
      const text = normalize(raw);
      if (!text) {
        setToast('letters and numbers only');
        return;
      }
      setToast(null);
      setAuto(false);
      lastActivity.current = performance.now();
      play(text, null);
    },
    [play]
  );

  const random = useCallback(() => {
    setAuto(false);
    lastActivity.current = performance.now();
    play(pickWord(huff?.text), null);
  }, [play, huff]);

  const replay = useCallback(() => {
    if (huff) startedAt.current = performance.now();
  }, [huff]);

  const advanceReel = useCallback(() => {
    reelIndex.current = (reelIndex.current + 1) % REEL.length;
    const entry = REEL[reelIndex.current];
    play(entry.text, (SHOW_TABLE_COST && entry.tableCaption) || entry.caption);
  }, [play]);

  // --- what should be playing -------------------------------------------------

  // Zero clicks are possible on the wall, so the page has to arrive already
  // showing something worth looking at.
  useEffect(() => {
    if (params.has('noauto')) {
      // `?text=` pins one message: how scripts/shoot.mjs gets the same picture
      // out of two runs, and the quickest way to look at a specific tree.
      play(normalize(params.get('text')) || RANDOM_WORDS[0], null);
      return;
    }
    advanceReel();
  }, [advanceReel, play]);

  // Idle → hand the wall back to the reel. Reduced motion gets the button but
  // never the automatic start.
  useEffect(() => {
    if (params.has('noauto') || REDUCED_MOTION) return;
    const note = () => {
      lastActivity.current = performance.now();
    };
    const events = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    for (const e of events) window.addEventListener(e, note, { passive: true });
    const poll = window.setInterval(() => {
      if (performance.now() - lastActivity.current > IDLE_MS) setAuto(true);
    }, 2000);
    return () => {
      for (const e of events) window.removeEventListener(e, note);
      window.clearInterval(poll);
    };
  }, []);

  // While the reel has the wall, step it on once each sequence has finished.
  useEffect(() => {
    if (!auto || !huff) return;
    const ms = totalDuration(huff) / REEL_SPEED + REEL_HOLD_MS;
    const elapsed = performance.now() - startedAt.current;
    const id = window.setTimeout(advanceReel, Math.max(500, ms - elapsed));
    return () => window.clearTimeout(id);
  }, [auto, huff, advanceReel]);

  // --- phone controls ---------------------------------------------------------

  useFootronControls(
    {
      onSubmit: submit,
      onRandom: random,
      onDemo: (on) => {
        setAuto(on);
        if (on) advanceReel();
      },
      onSpeed: setSpeed,
      onReplay: replay,
      onActivity: () => {
        lastActivity.current = performance.now();
      },
    },
    FOOTRON
  );

  // --- the canvas -------------------------------------------------------------

  // Clamped, not just multiplied: the reel's nudge on top of a phone's 2× would
  // put the merge highlight back over 3 Hz, which is the one thing MAX_SPEED
  // exists to prevent. See MAX_FLASH_HZ in lib/timeline.ts.
  const effectiveSpeed = Math.min(MAX_SPEED, auto ? speed * REEL_SPEED : speed);
  const canvasRef = useCanvas(
    useCallback(
      (ctx, w, h) => {
        if (!huff) {
          ctx.clearRect(0, 0, w, h);
          return;
        }
        draw(ctx, w, h, huff, frameAt(performance.now() - startedAt.current, huff, effectiveSpeed));
      },
      [huff, effectiveSpeed]
    )
  );

  // The HUD changes at six known moments, so it gets six timers rather than a
  // setState inside the animation loop — the panels then reveal themselves on
  // schedule instead of on whenever React next decides to flush a frame.
  useEffect(() => {
    if (!huff) return;
    const elapsed = performance.now() - startedAt.current;
    const timers = phaseBoundaries(huff).map(({ phase: p, at }) => {
      const delay = at / effectiveSpeed - elapsed;
      if (delay <= 0) {
        setPhase(p);
        return 0;
      }
      return window.setTimeout(() => setPhase(p), delay);
    });
    return () => timers.forEach((t) => t && window.clearTimeout(t));
  }, [huff, effectiveSpeed]);

  const colors = useMemo(() => (huff ? letterColors(huff.counts) : new Map()), [huff]);
  const revealed = phase !== 'gather' && phase !== 'build';
  const best = board[0]?.saved ?? 0;

  return (
    <div className={`app${WALL_CHROME ? ' wall' : ''}`}>
      <canvas ref={canvasRef} />

      <header className="title">
        <h1>HUFFMAN</h1>
        <p>
          the shortest possible code for one message — common letters get short
          codes, rare ones pay for it
        </p>
      </header>

      <p className="hint">
        {WALL_CHROME
          ? 'scan the code and pick a message — the wall builds its code in front of you'
          : 'pick a message below'}
      </p>

      {huff && <Codebook huff={huff} colors={colors} revealed={revealed} />}
      {huff && <StatsBar huff={huff} revealed={revealed} />}
      <Leaderboard entries={board} challenge={best} />

      {caption && <p className="caption">{caption}</p>}
      {toast && <p className="toast">{toast}</p>}

      <Picker onSubmit={submit} onRandom={random} current={huff?.text} />
    </div>
  );
}
