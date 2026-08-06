/**
 * Display switches for the exhibit. Flip here and rebuild.
 */

/**
 * Show what the code table costs.
 *
 * A Huffman code is unreadable without the tree that made it, so the honest size
 * of a compressed message is the message *plus* that table. With this on, the
 * table is drawn as extra bits on the end of the Huffman bar, the headline stat
 * gains a second line with the real total, and a message with a wide alphabet
 * visibly overruns the ASCII bar it was supposed to beat — because sometimes
 * compressing genuinely isn't worth it.
 *
 * **Off by default.** It is the more honest picture and the more demanding one:
 * it adds a second number to a wall people read for a few seconds in passing,
 * and it undercuts the headline the exhibit spends its whole run building up to.
 * Worth turning on for a class, a demo, or anywhere there is someone to talk
 * over it; not the default for an unattended wall.
 *
 * Typed `boolean` rather than left to infer `false`, so the code behind the flag
 * stays live to the type checker and can't quietly rot while it's switched off.
 */
export const SHOW_TABLE_COST: boolean = false;

/**
 * How much brisker the attract reel runs than a live submission.
 *
 * Nobody is waiting on the reel, so it can push along. It lives here rather than
 * in App.tsx because it is no longer only a matter of pace: the decode walk
 * switches from a step-by-step descent to a summarized sweep above a bit rate
 * (see `isStepping` in lib/timeline.ts), and this multiplier feeds that rate. A
 * value that pushed the reel over the line would mean an unattended wall quietly
 * never showed the descent — so `scripts/test-timeline.ts` asserts against this
 * constant, and needs to be able to import it.
 */
export const REEL_SPEED = 1.15;
