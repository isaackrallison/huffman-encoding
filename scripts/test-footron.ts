// The phone-controls protocol.  →  npx tsx scripts/test-footron.ts
//
// A visitor's phone is the wall's only keyboard, so a silently-dropped message
// is an input the exhibit simply doesn't respond to — and the phone panel is
// built from a different repo on a different schedule, so the two sides can and
// will drift. These assertions pin the wire format shared with
// footron/controls/lib/index.js; change one side and this should fail.

import { MAX_SPEED, MIN_SPEED, dispatchControlMessage, footronEnabled } from '../src/lib/footron.ts';
import { check, done } from './check.ts';

interface Calls {
  submit: string[];
  random: number;
  demo: boolean[];
  speed: number[];
  replay: number;
  activity: number;
}

function spy() {
  const calls: Calls = { submit: [], random: 0, demo: [], speed: [], replay: 0, activity: 0 };
  return {
    calls,
    handlers: {
      onSubmit: (raw: string) => calls.submit.push(raw),
      onRandom: () => calls.random++,
      onDemo: (on: boolean) => calls.demo.push(on),
      onSpeed: (m: number) => calls.speed.push(m),
      onReplay: () => calls.replay++,
      onActivity: () => calls.activity++,
    },
  };
}

// --- submit ----------------------------------------------------------------
{
  const { calls, handlers } = spy();
  check('submit is recognized', dispatchControlMessage({ type: 'submit', value: 'MISSISSIPPI' }, handlers));
  // Normalization belongs to the app, not the protocol — the wall has to see
  // exactly what was typed so its own rules are the only ones that apply.
  check('submit passes text through verbatim', calls.submit[0] === 'MISSISSIPPI');

  const rejected = [
    { type: 'submit' },
    { type: 'submit', value: '   ' },
    { type: 'submit', value: 42 },
    { type: 'submit', value: null },
  ];
  check('submit rejects empty, blank and non-string', rejected.every((m) => !dispatchControlMessage(m, handlers)));
  check('none of them reached the app', calls.submit.length === 1);
}

// --- random & replay -------------------------------------------------------
{
  const { calls, handlers } = spy();
  check('random is recognized', dispatchControlMessage({ type: 'random' }, handlers));
  check('replay is recognized', dispatchControlMessage({ type: 'replay' }, handlers));
  check('each fires once', calls.random === 1 && calls.replay === 1);
}

// --- demo ------------------------------------------------------------------
{
  const { calls, handlers } = spy();
  dispatchControlMessage({ type: 'demo', action: 'play' }, handlers);
  dispatchControlMessage({ type: 'demo', action: 'stop' }, handlers);
  dispatchControlMessage({ type: 'demo' }, handlers); // absent action = play
  check('demo play/stop/default', calls.demo.join(',') === 'true,false,true');
}

// --- speed -----------------------------------------------------------------
{
  const { calls, handlers } = spy();
  check('speed forwards a normal multiplier', dispatchControlMessage({ type: 'speed', value: 2 }, handlers));
  check('and it arrives unchanged', calls.speed[0] === 2);

  // Out of range is clamped, not refused: a panel offering a speed this build
  // doesn't know about should still change the speed.
  dispatchControlMessage({ type: 'speed', value: 100 }, handlers);
  dispatchControlMessage({ type: 'speed', value: 0.001 }, handlers);
  check('too fast is clamped', calls.speed[1] === MAX_SPEED);
  check('too slow is clamped', calls.speed[2] === MIN_SPEED);

  // These would freeze or fast-forward the whole build, and NaN survives a
  // naive `typeof === 'number'` check, so they are rejected outright.
  const bad = [0, -1, Number.NaN, Number.POSITIVE_INFINITY, '2', null].every(
    (value) => !dispatchControlMessage({ type: 'speed', value }, handlers)
  );
  check('zero, negative, NaN, Infinity and strings are refused', bad);
  check('no bad multiplier reached the app', calls.speed.length === 3);
}

// --- hostile and unknown input ---------------------------------------------
{
  const { calls, handlers } = spy();
  const junk = [
    null,
    undefined,
    'hello',
    7,
    {},
    [],
    { type: 'teleport' },
    { type: 'submit', value: '<img src=x onerror=alert(1)>' },
  ];
  let threw = false;
  let recognized = 0;
  for (const m of junk) {
    try {
      if (dispatchControlMessage(m, handlers)) recognized++;
    } catch {
      threw = true;
    }
  }
  check('garbage never throws', !threw);
  // The markup one *is* recognized — it is a valid submit, and the app's
  // normalizer is what strips it (scripts/test-text.ts). Everything else is not.
  check('only the valid submit is recognized', recognized === 1);
  check('unknown types reach no handler', calls.random + calls.demo.length + calls.speed.length === 0);
}

// --- activity --------------------------------------------------------------
{
  const { calls, handlers } = spy();
  for (const m of [
    { type: 'submit', value: 'A' },
    { type: 'random' },
    { type: 'speed', value: 1 },
    { type: 'demo', action: 'play' },
    { type: 'teleport' },
  ]) {
    dispatchControlMessage(m, handlers);
  }
  // Anything arriving from a phone means somebody is there, including a message
  // this build doesn't understand — that still shouldn't leave the wall thinking
  // it has been abandoned.
  check('every message notes activity, known or not', calls.activity === 5, String(calls.activity));
  check('demo play survives the activity reset', calls.demo.at(-1) === true);
}

// --- the socket only opens where Footron runs one --------------------------
{
  check('enabled by ftMsgUrl', footronEnabled('?ftMsgUrl=ws://wall:8089/out'));
  check('enabled by the ftmsg dev flag', footronEnabled('?ftmsg=1'));
  check('off by default', !footronEnabled(''));
  check('off for unrelated flags', !footronEnabled('?auto=1&noauto=1'));
}

done();
