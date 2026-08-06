/**
 * Phone controls for the Footron wall.
 *
 * The wall has no keyboard, so a visitor's phone is the only way to put text
 * into this exhibit — which is the entire interaction. Footron serves a small
 * React UI to the phone (`controls/lib/index.js` in the footron-data
 * experience) that talks to this page over a WebSocket; this module is the
 * receiving end.
 *
 * Protocol — keep in sync with footron/controls/lib/index.js:
 *
 *   { type: "submit", value: "<text>" }          build the code for this text
 *   { type: "random" }                           a random word from the built-in list
 *   { type: "demo", action: "play" | "stop" }    the attract reel
 *   { type: "speed", value: 0.5 | 1 | 2 }        merge animation speed
 *   { type: "replay" }                           run the decode walk again
 *
 * Anything unrecognized is ignored rather than thrown: the phone UI is built
 * from a different repo on a different schedule, so a controls panel newer than
 * the deployed wall build has to degrade, not crash. Numbers that arrive out of
 * range are clamped for the same reason — a phone that sends a speed this build
 * doesn't offer should still change the speed.
 */
import { useEffect, useRef } from 'react';
import { Messaging } from '@footron/messaging';

/**
 * Bounds on the animation-speed multiplier. Below this it stalls.
 *
 * The ceiling is a safety limit rather than a legibility one. Each merge lights
 * its pair once, so the build flashes at 1/MERGE_MS — 1.4 Hz at speed 1, and
 * 5.7 Hz at the 4× this used to allow, which is inside the band that triggers
 * photosensitive seizures on a screen this size. 2× holds it under 3 Hz, the
 * ceiling in WCAG 2.3.1. See MAX_FLASH_HZ in lib/timeline.ts.
 */
export const MIN_SPEED = 0.25;
export const MAX_SPEED = 2;

export interface FootronHandlers {
  onSubmit: (raw: string) => void;
  onRandom: () => void;
  onDemo: (on: boolean) => void;
  onSpeed: (multiplier: number) => void;
  onReplay: () => void;
  /** Called for every inbound message, before dispatch — resets the idle timer. */
  onActivity: () => void;
}

interface ControlMessage {
  type?: unknown;
  value?: unknown;
  action?: unknown;
}

/**
 * Footron passes the socket URL as `?ftMsgUrl=…`. Without it the client would
 * retry ws://localhost:8089 forever, so off the wall we simply don't connect —
 * `?ftmsg=1` forces it on for local testing against a dev messaging server.
 */
export function footronEnabled(search = window.location.search): boolean {
  const params = new URLSearchParams(search);
  return params.has('ftMsgUrl') || params.get('ftmsg') === '1';
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

/**
 * Route one inbound message. Pure, so the protocol is testable without a socket
 * (scripts/test-footron.ts). Returns whether the message was recognized.
 */
export function dispatchControlMessage(body: unknown, h: FootronHandlers): boolean {
  if (!body || typeof body !== 'object') return false;
  const msg = body as ControlMessage;
  h.onActivity();

  switch (msg.type) {
    case 'submit':
      if (typeof msg.value !== 'string' || !msg.value.trim()) return false;
      h.onSubmit(msg.value);
      return true;
    case 'random':
      h.onRandom();
      return true;
    case 'demo':
      // An absent action means play: the button that sends it is labelled "play".
      h.onDemo(msg.action !== 'stop');
      return true;
    case 'speed':
      // NaN and Infinity survive `typeof === 'number'` and would freeze or
      // fast-forward the whole build, so they're rejected before clamping.
      if (typeof msg.value !== 'number' || !Number.isFinite(msg.value) || msg.value <= 0) return false;
      h.onSpeed(clamp(msg.value, MIN_SPEED, MAX_SPEED));
      return true;
    case 'replay':
      h.onReplay();
      return true;
    default:
      return false;
  }
}

export function useFootronControls(handlers: FootronHandlers, enabled: boolean): void {
  // Held in a ref so a re-render's fresh callbacks don't tear down the socket.
  const ref = useRef(handlers);
  ref.current = handlers;

  useEffect(() => {
    if (!enabled) return;

    const client = new Messaging();
    const onMessage = (body: unknown) => dispatchControlMessage(body, ref.current);

    client.addMessageListener(onMessage);
    client.mount();
    return () => {
      client.removeMessageListener(onMessage);
      client.unmount();
    };
  }, [enabled]);
}
