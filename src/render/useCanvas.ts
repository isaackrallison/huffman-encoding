/**
 * A full-bleed canvas that stays sharp and keeps drawing.
 *
 * Device pixel ratio is capped at 2: the wall is 2736 × 1216, and a third
 * backing pixel per axis would cost 2.25× the fill rate for a difference nobody
 * standing in front of an LED wall can see. Sizing comes from a ResizeObserver
 * rather than `window.onresize`, so a layout change that doesn't resize the
 * window still gets a correct backing store.
 */
import { useEffect, useRef } from 'react';

export const MAX_DPR = 2;

/**
 * `onFrame` is called once per animation frame with a context already scaled to
 * CSS pixels, plus the CSS size. It is read from a ref, so a re-render with a
 * fresh closure doesn't restart the loop.
 */
export function useCanvas(
  onFrame: (ctx: CanvasRenderingContext2D, w: number, h: number) => void
): React.RefObject<HTMLCanvasElement | null> {
  const ref = useRef<HTMLCanvasElement>(null);
  const draw = useRef(onFrame);
  draw.current = onFrame;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let w = 0;
    let h = 0;
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR);
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();

    const observer = new ResizeObserver(resize);
    observer.observe(canvas);

    // The next frame is booked *before* this one is drawn, and a throw is caught
    // rather than allowed to escape. Both matter more than they look:
    //
    // The wall runs an Electron 14 shell — Chromium 93 — and one unsupported
    // canvas call used to throw out of `draw`, skip the re-schedule below it,
    // and stop the loop for good. The HTML panels kept rendering, so the exhibit
    // sat there all day looking like it had lost its middle. Nobody watching
    // could tell it from a blank centre by design.
    //
    // A frame is cheap and there are sixty a second, so the right response to a
    // bad one is to draw the next one. Logged once, because a genuinely broken
    // scene would otherwise write sixty lines a second into a console nobody is
    // reading until the machine runs out of memory.
    let complained = false;
    let raf = requestAnimationFrame(function loop() {
      raf = requestAnimationFrame(loop);
      if (w <= 0 || h <= 0) return;
      try {
        draw.current(ctx, w, h);
      } catch (err) {
        if (!complained) {
          complained = true;
          console.error('scene draw failed; the loop continues', err);
        }
      }
    });

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, []);

  return ref;
}
