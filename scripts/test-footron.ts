// The phone-controls protocol.  →  npx tsx scripts/test-footron.ts
//
// A visitor's phone is the wall's only keyboard, so a silently-dropped message
// is an input the exhibit simply doesn't respond to — and the phone panel is
// built from a different repo on a different schedule, so the two sides can and
// will drift. These assertions pin the wire format shared with
// footron/controls/lib/index.js; change one side and this should fail.

import { dispatchControlMessage, footronEnabled } from '../src/lib/footron.ts';
import { check, done } from './check.ts';

interface Calls {
  submit: string[];
  random: number;
  activity: number;
}

function spy() {
  const calls: Calls = { submit: [], random: 0, activity: 0 };
  return {
    calls,
    handlers: {
      onSubmit: (raw: string) => calls.submit.push(raw),
      onRandom: () => calls.random++,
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

// --- random ----------------------------------------------------------------
{
  const { calls, handlers } = spy();
  check('random is recognized', dispatchControlMessage({ type: 'random' }, handlers));
  check('it fires once', calls.random === 1);
}

// --- the retired transport controls ----------------------------------------
{
  // The panel used to offer play/stop, replay and a speed switch. The wall now
  // runs at one pace and takes itself back on its own, so those messages are
  // gone from both sides — but a phone cached from an older deploy can still
  // send them, and that has to be a no-op rather than a crash.
  const { calls, handlers } = spy();
  const retired = [
    { type: 'demo', action: 'play' },
    { type: 'demo', action: 'stop' },
    { type: 'replay' },
    { type: 'speed', value: 2 },
  ];
  check('none are recognized any more', retired.every((m) => !dispatchControlMessage(m, handlers)));
  check('and none reached a handler', calls.submit.length + calls.random === 0);
  check('but they still count as somebody being there', calls.activity === retired.length);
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
  check('unknown types reach no handler', calls.random === 0);
}

// --- activity --------------------------------------------------------------
{
  const { calls, handlers } = spy();
  for (const m of [
    { type: 'submit', value: 'A' },
    { type: 'random' },
    { type: 'replay' },
    { type: 'teleport' },
  ]) {
    dispatchControlMessage(m, handlers);
  }
  // Anything arriving from a phone means somebody is there, including a message
  // this build doesn't understand — that still shouldn't leave the wall thinking
  // it has been abandoned.
  check('every message notes activity, known or not', calls.activity === 4, String(calls.activity));
}

// --- the socket only opens where Footron runs one --------------------------
{
  check('enabled by ftMsgUrl', footronEnabled('?ftMsgUrl=ws://wall:8089/out'));
  check('enabled by the ftmsg dev flag', footronEnabled('?ftmsg=1'));
  check('off by default', !footronEnabled(''));
  check('off for unrelated flags', !footronEnabled('?auto=1&noauto=1'));
}

done();
