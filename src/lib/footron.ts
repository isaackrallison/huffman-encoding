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
 *
 * Anything unrecognized is ignored rather than thrown: the phone UI is built
 * from a different repo on a different schedule, so a controls panel newer than
 * the deployed wall build has to degrade, not crash. The same goes the other
 * way — an older panel still sending the retired transport controls (demo,
 * speed, replay) is dropped quietly instead of taking the page down.
 */
import { useEffect, useRef } from 'react';
import { Messaging } from '@footron/messaging';

export interface FootronHandlers {
  onSubmit: (raw: string) => void;
  onRandom: () => void;
  /** Called for every inbound message, before dispatch — resets the idle timer. */
  onActivity: () => void;
}

interface ControlMessage {
  type?: unknown;
  value?: unknown;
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
