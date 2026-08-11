// The scene draws on the wall's browser.  →  npx tsx scripts/test-wall-compat.ts
//
// The wall does not run the browser you are reading this in. It runs
// footron-web-shell, an Electron 14 AppImage pinned in 2021 — Chromium 93.
//
// That gap has already cost us one deployment. `ctx.roundRect` is Chromium 99;
// on the wall it was simply not a function, the call threw, and because the
// entire scene is drawn in one pass inside one animation frame, the throw took
// out every pixel of the canvas. The HTML panels are React and kept rendering
// perfectly, so the exhibit ran all day looking like an empty middle with a
// codebook and a leaderboard around it. Nothing in the build, the tests, or a
// screenshot on a developer's Mac said a word about it.
//
// So this suite draws the real scene against a context that has exactly the 2D
// API Chromium 93 shipped, and fails on any call outside it. It is a stub, not
// a renderer: nothing here checks what the picture looks like — test-layout.ts
// and the screenshots do that. This checks only that every call the scene makes
// is one the wall can answer.
//
// Adding a modern canvas call is fine. Adding one without a fallback is what
// this catches.

import { buildHuffman } from '../src/lib/huffman.ts';
import { LONG_MESSAGES } from './long-messages.ts';
import { frameAt, phaseBoundaries } from '../src/lib/timeline.ts';
import { draw } from '../src/render/scene.ts';
import { check, done } from './check.ts';

/**
 * Everything CanvasRenderingContext2D had in Chromium 93, and nothing it didn't.
 *
 * Sourced from the 2D spec as of Electron 14 rather than from what this file
 * happens to need — a list trimmed to current usage would grow a hole the moment
 * someone drew something new.
 */
const CHROME_93_METHODS = new Set([
  'save', 'restore', 'scale', 'rotate', 'translate', 'transform', 'setTransform',
  'resetTransform', 'getTransform', 'createLinearGradient', 'createRadialGradient',
  'createConicGradient', 'createPattern', 'clearRect', 'fillRect', 'strokeRect',
  'beginPath', 'fill', 'stroke', 'clip', 'isPointInPath', 'isPointInStroke',
  'fillText', 'strokeText', 'measureText', 'drawImage', 'createImageData',
  'getImageData', 'putImageData', 'closePath', 'moveTo', 'lineTo',
  'quadraticCurveTo', 'bezierCurveTo', 'arcTo', 'rect', 'arc', 'ellipse',
  'setLineDash', 'getLineDash', 'drawFocusIfNeeded', 'reset',
]);

/** Properties that exist to be assigned. `letterSpacing` is Chromium 99. */
const CHROME_93_PROPS = new Set([
  'globalAlpha', 'globalCompositeOperation', 'filter', 'imageSmoothingEnabled',
  'imageSmoothingQuality', 'strokeStyle', 'fillStyle', 'shadowOffsetX',
  'shadowOffsetY', 'shadowBlur', 'shadowColor', 'lineWidth', 'lineCap',
  'lineJoin', 'miterLimit', 'lineDashOffset', 'font', 'textAlign',
  'textBaseline', 'direction',
]);

/**
 * A context that answers like Chromium 93 and complains like nothing else.
 *
 * Reads of an unknown property return undefined via the Proxy, which is exactly
 * what `typeof ctx.roundRect === 'function'` needs to see for a feature test to
 * work — so the fallback in scene.ts is genuinely exercised here rather than
 * merely compiled.
 */
function chromium93Context(): { ctx: CanvasRenderingContext2D; probed: string[]; assigned: string[] } {
  const probed: string[] = [];
  const assigned: string[] = [];
  const gradient = { addColorStop: () => {} };

  const base: Record<string, unknown> = {
    measureText: (t: string) => ({ width: t.length * 8, actualBoundingBoxAscent: 8, actualBoundingBoxDescent: 2 }),
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    createConicGradient: () => gradient,
    createPattern: () => null,
    getLineDash: () => [],
    getTransform: () => ({ a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 }),
    isPointInPath: () => false,
    isPointInStroke: () => false,
  };
  for (const name of CHROME_93_METHODS) if (!(name in base)) base[name] = () => {};
  for (const name of CHROME_93_PROPS) base[name] = '';

  const ctx = new Proxy(base, {
    has(target, prop: string) {
      // `'letterSpacing' in ctx` is how scene.ts feature-tests a property, and
      // it has to answer the way the wall would.
      return prop in target;
    },
    get(target, prop: string) {
      if (prop in target) return target[prop];
      // Undefined, not a throw — a feature test has to be able to ask. Calling
      // it throws on its own, which is what the fatal check below catches; the
      // name is recorded only so the report can say which API was reached for.
      probed.push(String(prop));
      return undefined;
    },
    set(target, prop: string, value) {
      // On the wall this is not an error and not a no-op-with-a-warning: it
      // silently does nothing at all. Recorded separately from a call, because
      // the consequence is a quietly wrong picture, not a blank one.
      if (!(prop in target)) assigned.push(String(prop));
      target[prop] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;

  return { ctx, probed, assigned };
}

const WALL = { w: 2736, h: 1216 };

// --- the whole sequence, on the wall's browser ------------------------------
{
  // One message per shape the renderer switches on: a short word (stepped
  // descent, spelled-out ribbons), a wide alphabet, the degenerate ladder, and
  // two page-length messages (wrapped block, summarized walk, sub-pixel cells).
  // The long pair no longer comes off the menu — see scripts/long-messages.ts —
  // but the wall can still be sent one, so it still has to draw one.
  const texts = [
    'MISSISSIPPI',
    'AAAAAAAAAB',
    'THE QUICK BROWN FOX JUMPS OVER THE LAZY DOG',
    ...LONG_MESSAGES,
  ];

  const reached = new Set<string>();
  const ignored = new Set<string>();
  let frames = 0;
  let threw = '';

  for (const text of texts) {
    const h = buildHuffman(text);
    const { ctx, probed, assigned } = chromium93Context();

    // Every phase, sampled at its start, middle and end — the edges matter,
    // since a phase's first and last frame take different branches from its
    // middle (an empty path, a completed one).
    const bounds = phaseBoundaries(h);
    const moments: number[] = [];
    for (let i = 0; i < bounds.length; i++) {
      const from = bounds[i].at;
      const to = bounds[i + 1]?.at ?? from + 2000;
      moments.push(from, from + (to - from) / 2, Math.max(from, to - 1));
    }

    for (const at of moments) {
      try {
        draw(ctx, WALL.w, WALL.h, h, frameAt(at, h, 1));
        frames++;
      } catch (err) {
        threw ||= `${text.slice(0, 20)} @${at}ms: ${err instanceof Error ? err.message : String(err)}`;
      }
    }
    for (const p of probed) reached.add(p);
    for (const a of assigned) ignored.add(a);
  }

  // The fatal one. A call into an API the wall lacks throws, and on the wall
  // that throw is the whole canvas.
  check(`the scene drew on Chromium 93 — ${frames} frames`, !threw, threw);

  // Reads are fine — that is what a feature test looks like from in here — but
  // a read the code then *uses* would have thrown above, so this only reports.
  if (reached.size) console.log(`      (feature-tested, not called: ${[...reached].join(', ')})`);

  // Assignments are the quiet ones: no error, no drawing, just a detail of the
  // design missing on the only screen that matters. Every one needs a deliberate
  // fallback or a deliberate decision, so the allowlist is empty and stays that
  // way until someone argues otherwise in writing.
  const ACCEPTED_DEGRADATIONS = new Set<string>();
  const unhandled = [...ignored].filter((p) => !ACCEPTED_DEGRADATIONS.has(p));
  check(
    'and set no canvas property the wall would silently ignore',
    unhandled.length === 0,
    unhandled.join(', ')
  );
}

// --- the fallback is real ---------------------------------------------------
{
  // Guards the guard: if `pathRoundRect` ever loses its feature test, the suite
  // above would still pass on a machine whose Node has no canvas at all. This
  // asserts the stub is actually withholding the API the wall withholds.
  const { ctx } = chromium93Context();
  check('the stub really lacks roundRect', typeof ctx.roundRect !== 'function');
  check('while keeping the arcTo it falls back to', typeof ctx.arcTo === 'function');
}

done();
