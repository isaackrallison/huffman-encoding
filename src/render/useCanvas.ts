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

    let raf = requestAnimationFrame(function loop() {
      if (w > 0 && h > 0) draw.current(ctx, w, h);
      raf = requestAnimationFrame(loop);
    });

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, []);

  return ref;
}
