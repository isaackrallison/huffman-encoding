# Huffman

Pick a message on your phone and the wall builds the **shortest possible code** for
it, one merge at a time — letters fall into frequency stacks, the two lightest
stacks fuse over and over into a tree, the code is read off that tree, and your
message is redrawn as a bitstream that is visibly shorter than its plain-ASCII
twin. Then a walker re-reads those bits back into your letters, which is what
shows the code isn't merely short but unambiguous.

The idea it exists to land: **common letters get short codes, rare letters pay
for it.** That's the whole trick, and it is why a zip file is smaller than what
went into it.

There is a caveat that usually gets left out, and the exhibit can show it: **a
Huffman code is unreadable without its tree**, so the honest size of a
compressed message is the message *plus* the table that decodes it. Turn on
`SHOW_TABLE_COST` in `src/config.ts` and the table is drawn as extra bits on the
end of the bar — and for a message with a wide alphabet and few repeats, the bar
visibly runs past the ASCII bar it was supposed to beat. Sometimes compressing
isn't worth it.

It's **off by default**: it adds a second number to a wall people read for a few
seconds in passing, and it undercuts the headline the whole run builds up to.
Worth switching on for a class or a demo, where there is someone to talk over it.

Built with Vite + React + TypeScript, drawn on a 2-D canvas. No data pipeline,
no vendored assets, no network — everything on screen is computed in the browser
from the text you typed.

## Setup

```sh
npm install
npm run dev          # http://localhost:5173
```

There is no build step for data and nothing to download. The whole exhibit is
the algorithm plus a renderer.

## Using it

- **Pick a message** from the menu — words, sentences, or extremes. There is no
  typing anywhere: on the wall the picks live on a visitor's phone, and at a desk
  the same menu sits along the bottom, hidden on the wall by `.app.wall`. A free
  text field mostly drew names and hellos, which are short and all-distinct and
  so compress badly; a curated menu means every submission lands somewhere worth
  watching.
- Words with repeated letters compress hardest — `MISSISSIPPI`, `BOOKKEEPER`,
  `SENSELESSNESS`. The pangram barely compresses at all, which is itself worth
  seeing, and is why it's on the menu.
- **There were two page-length picks and there aren't any more.** A page of
  Moby-Dick and 780 bases of human mitochondrial DNA made the algorithm's best
  argument — at that length the codebook's cost finally disappears — and the
  wall's worst picture. Past 30 bits the decode walk stops being drawn edge by
  edge and becomes a root-to-leaf strike (see
  [The decode walk](#the-decode-walk-and-not-flashing-at-anybody)), so the act
  that shows the code *working* was the one act you couldn't watch, for two
  minutes at a stretch. Nothing on the menu is long enough to leave the stepped
  mode now.

  The renderer keeps every path those two exercised — the wrapped message block,
  the summarized ribbons, the striking walk — because the menu is the only
  *intended* input, not the only possible one: anything can arrive over the
  Footron socket, up to `MAX_LENGTH`. `scripts/long-messages.ts` holds
  page-length fixtures so the layout and wall-compat suites still draw one.
- The picks are duplicated in two places by necessity — `PICK_GROUPS` in
  `src/lib/text.ts` and `PICK_GROUPS` in `footron/controls/lib/index.js` — because
  the phone panel is bundled from a different repo and cannot import from `src`.
  `scripts/test-text.ts` reads the panel as text and fails if the two menus drift
  apart in either direction — a pick on the phone that the wall has dropped is a
  button that does nothing.
- **There is no scoreboard.** There was one — a "best so far" panel down the
  right-hand side, ranking the day's messages by how far each compressed. It
  read as the point of the exhibit rather than a footnote to it, and it made a
  wall about *how a code is built* into a wall about who found the squeakiest
  word. The right-hand column is now empty on purpose, and so is the top-right
  corner, where a line of instructions used to duplicate what the phone already
  says. What is left is the algorithm and the message you sent it.
- **The attract reel** starts itself and runs unattended, five entries each
  chosen to teach one thing: the textbook case, the most lopsided case, the flat
  case where Huffman can do no better than a fixed-width code, DNA, and doubled
  letters. That flat case, `ABCDEFGH`, is also the entry that comes out *bigger*
  once its code table is counted, which is why it carries a second caption for
  when `SHOW_TABLE_COST` is on. Any phone submission takes the wall back
  instantly.

  Every entry is short on purpose. The decode walk is only drawn edge by edge
  below the flash limit (see [The decode walk](#the-decode-walk-and-not-flashing-at-anybody)),
  so a sentence or a page on the reel would mean an unattended wall regularly
  skipping the one act that shows the code *working* — and it would stall the
  loop for three times as long as its neighbours. The sentence and the pangram
  used to be on the reel for that reason and are now menu-only, where someone is
  there to watch them. `scripts/test-demo.ts` asserts every entry still steps.

The reel is on by default — the wall has no start button, so the page has to
arrive already showing something worth looking at. Debug URL flags: `?noauto=1`
(no reel — plays one message and stops), `?text=WORD` (pin one message; how the
screenshot script gets a reproducible picture), `?wall=1` (preview the wall's
chrome — hides the development picker), `?ftmsg=1` (open a Footron socket
against a local messaging server).

## How it works

```
lib/huffman.ts     the algorithm, as pure data: tree, codebook, encode/decode,
                   and the merge sequence as a list of recorded steps
lib/treeLayout.ts  the forest at any step, and where each node sits
lib/timeline.ts    frameAt(elapsed) → which act, how far through, how many bits
                   decoded. Both the canvas and the HUD read this one function
lib/text.ts        normalizing whatever a phone sent
lib/palette.ts     categorical letter colors
lib/demo.ts        the attract reel and its captions
lib/footron.ts     the phone-control protocol
render/regions.ts  carving the wall into message / tree / histogram / ribbons
                   — Huffman ribbon directly under the tree that produced it,
                   the ASCII bar it is measured against below that
render/scene.ts    draw(ctx, huffman, frame) — pure, holds no state
```

Three decisions do most of the work:

**The build is replayed, not raced.** `buildHuffman` records every merge as it
happens; the animation walks that list. Any frame can be asked for directly,
which is what lets the sequence be scrubbed and lets the tests assert a specific
step without a canvas.

**Nothing moves.** Leaves are laid out in the *finished* tree's order from the
very first frame, and every branch sits at the midpoint of its two children — so
every node in the tree has one position for the entire build. Merging is said
with light rather than position: the two nodes being joined light up, hold while
their parent grows over them, and go out. One thing moving, in one place.

An earlier version drew the row in priority-queue order, lightest at the left,
so the pair about to merge was always the leftmost two. It read well as an idea
and badly as an animation — a merged node is heavier than what it swallowed, so
it slid right to find its place and everything lighter shifted under it. The
whole row rearranged on every beat, and a pangram is 26 beats. Ordering by the
finished tree costs the sorted reading and buys back total stillness; the pair is
still always adjacent, because siblings own neighbouring blocks of leaves.

**A node's height is its subtree depth, measured against the finished tree.**
The leaves stay on the bottom row with their frequency stacks, so the tree
visibly grows upward out of the counts rather than appearing beside them.

Ties are broken by a total order (weight, then leaves before branches, then
insertion). Short text is full of ties — `MISSISSIPPI` has two weight-4 nodes
the moment its letters are counted — and the tree is redrawn every frame, so a
tie broken differently between frames would make it flicker between two shapes.

### Nothing is persisted

No `localStorage`, no session carried between visitors. On the wall this is one
browser profile running all day, so anything that survived a submission would
belong to whoever happened to be there first. Nothing does: each message
replaces the last one entirely.

## Development

```sh
npm test        # seven suites: algorithm, text, layout, timeline, reel, protocol, wall compat
npm run lint
npm run build
npm run shoot   # screenshots at 2736 × 1216, one per act, plus launcher art
```

The code table is costed as a preorder walk of the tree: one bit per node saying
branch or leaf, plus 8 bits per leaf symbol. A tree with n leaves has 2n − 1
nodes, so the table is **10n − 1** bits. Tighter schemes exist — canonical
Huffman ships only the code lengths — but this one is exactly what the picture on
screen shows, and being able to point at the thing you are counting is worth more
here than the last few bits. Those figures are always computed, whatever
`SHOW_TABLE_COST` is set to, and always asserted — so the switched-off path can't
rot. The reel captions are checked from both sides: no default caption may
mention a cost the wall is hiding, and no table-mode caption may claim a loss
that isn't real.

The algorithm is checked against an **exhaustive search over all prefix codes**
(by Kraft's inequality, searching length vectors is a complete search) rather
than against a second Huffman implementation — which would only prove the two
agree. The reel's captions make factual claims about what is on screen, so each
one is asserted against the code it actually produces.

`npm run shoot` matters more than it looks. The wall is 2736 × 1216 and nobody
has a monitor that shape, so "it looked fine on my laptop" is not a check. It
drives headless Chrome at the true resolution on a *fixed virtual clock*, so
each act is captured at a known moment and two runs produce identical images.

### The wall's browser is older than you think

The wall does not run the browser you are testing in. It runs
[`footron-web-shell`](https://github.com/BYU-PCCL/footron-web-shell), an Electron
**14** AppImage whose only commit is from September 2021 — which is **Chromium
93**. Anything newer than that is not available on the one screen this is for.

This has already cost one deployment. `ctx.roundRect` is Chromium 99. On the wall
it was not a function, the call threw, and because the whole scene is drawn in
one pass inside one animation frame, that single throw took out *every pixel of
the canvas*. The React panels around it kept rendering perfectly, so the exhibit
ran looking like it had lost its middle — a title, a codebook, a leaderboard, and
a black hole between them. Nothing in the build, the tests, or a screenshot on a
developer's Mac said a word about it.

Three things now stand between that and the wall:

- **`build.target: 'chrome93'`** in `vite.config.ts`, so unsupported *syntax*
  becomes a difference in local build output instead of a blank page.
- **`scripts/test-wall-compat.ts`**, which draws every phase of every shape of
  message against a stub context holding exactly Chromium 93's 2D API. A call
  into anything newer fails the suite; an *assignment* to anything newer fails it
  separately, because that one is silent — `ctx.letterSpacing` (also Chromium 99)
  would have quietly dropped the tracking off every section label on the wall
  while looking perfect everywhere else.
- **The animation loop books its next frame before drawing and catches throws**
  (`render/useCanvas.ts`), so one bad frame can never again stop the exhibit for
  the rest of the day.

A syntax target and a runtime stub cover different halves of the problem, and
neither substitutes for the other.

## Shipping to the Footron wall

The wall runs experiences out of
[`BYU-PCCL/footron-data`](https://github.com/BYU-PCCL/footron-data), which serves
each experience's static directory at its own origin root. This app uses
relative asset paths (`base: './'`), which work there *and* under a path prefix,
so dev, `vite preview` and the wall all serve the identical tree.

We ship **prebuilt**: `dist/` is copied into `experiences/huffman/web/` with no
`package.json` beside it, so `build_experiences.py` copies it verbatim rather
than npm-installing React on the build machine. Word Graph and Planes both do
the same.

```sh
npm run build
npm run shoot          # regenerates footron/thumb.jpg and footron/wide.jpg
npm run footron        # validates, then copies into ../footron-data
```

`npm run footron` refuses to copy anything until the experience is actually
shippable: config keys present, `type: "web"`, at least one `action_hint`, a
`lifetime` long enough for one full run, `thumb.jpg` at exactly 800×800 and
`wide.jpg` at 1200×800 (`build_experiences.py` hard-fails without them), a
controls panel present, no root-absolute references in `dist/index.html`, and
`dist/` newer than `src/`. That last one is the failure that looks like nothing
at all — the wall runs whatever was built last, not what is in `src/`.

Finally, add `"huffman"` to `[interactive].experiences` in
`footron-data/tags.toml`. Without it the experience builds correctly and appears
nowhere; the packager says so if it's missing.

### Long messages

No pick sends one any more, but the socket can, so all of this still stands and
is still tested — with the fixtures in `scripts/long-messages.ts` in place of the
two picks that used to supply it.

A page is 780 characters against a word's eleven, and three parts of the scene
were written on the assumption that you could draw every character:

- the **headline** set one centred row of glyphs — a page that way is either a
  kilometre wide or two pixels tall. It now wraps into a block of up to six lines
  at the largest size that fits the corridor beside the codebook
  (`Regions.message`), and prose gets real spaces where a single word
  still prints `␣`.
- the **ribbons** drew one rounded rect per bit — 6,240 of them for the ASCII bar
  alone. Below two pixels a cell is narrower than its own corner radius, so each
  character is drawn as one block with brightness standing in for how many of its
  bits are 1s. Same picture, an eighth of the rectangles.
- the **histogram** drew one cell per occurrence; past ~100 the cells are thinner
  than the gaps and it reads as a smear, so it becomes a plain bar.

The tree needs none of this: the alphabet is capped at 37 by `normalize`, so a
page and a word produce trees of the same size. Only the message, the ribbons and
the decode line scale with length.

### The decode walk, and not flashing at anybody

The walker re-reading the bitstream back into letters is the payoff — it is what
shows the code isn't merely short but *unambiguous*. It is also the one part of
the scene that has to answer to a safety constraint: the wall is 2.7 m across and
visitors stand right in front of it, and the walker lights the path from root to
leaf in accent. Large, high contrast, 3–60 Hz is what provokes photosensitive
seizures, and `MAX_FLASH_HZ` (3, the WCAG 2.3.1 and Harding ceiling) is the
budget everything has to fit inside.

At the original 70 ms a bit the walk was fourteen decisions a second: too fast to
follow a single branch, and well over the limit. It now runs at
`DECODE_MS_PER_BIT` = **400 ms**, which buys back the full descent — and there are
two modes, chosen per message by `isStepping`:

- **stepping** — the marker glides down one edge at a time, the accent grows out
  of the parent behind it, and the path resets at the end of each symbol. This is
  *movement*, not blinking, and its rate is the bit rate, which `isStepping`
  gates at `MAX_FLASH_HZ`.
- **striking** — a sentence spells out faster than a descent can be followed, so
  the path lands whole instead: root to leaf, on the letter that just appeared on
  the decoded line, three times a second at most, dimming and thinning across the
  interval before the next one.

  This is the mode that changed. It used to relight `Frame.lit` as a *quantized
  bit count*, and a bit count lands wherever the clock falls — five bits into a
  seven-bit letter. So the wall lit two-thirds of a route to nowhere, held it
  still for a third of a second, and did it again somewhere else: every frame a
  legible picture of the decode, and not one of them a picture of a **letter**.
  `Frame.lit` is now snapped back to the nearest boundary in
  `Huffman.symbolEnds`, so a lit path always reaches the leaf that names a
  character. Where there is time we walk all the way down; where there isn't we
  still go all the way to the letter.

  The rate ceiling is untouched — but a strike that decays instead of holding and
  cutting out also *lowers the step at the switch*, which is the half of the
  flash question that rate alone doesn't answer. The floor is deliberately not
  zero: going dark between strikes would add a second edge in the opposite
  direction, which is the pair of changes the limit actually counts.

  It cannot be literally every letter. Three strikes a second against a pangram's
  3.6 letters a second means the odd letter is passed over — 81% of the pangram's
  letters get a bolt of their own, 94% of a short sentence's, and
  `scripts/test-timeline.ts` fails below 80%.

`DECODE_MS_MAX` (12 s) is what draws the line between the modes, and it is set so
the line lands somewhere meaningful: 12 s at 400 ms a bit is 30 bits, so **every
single word and every synthetic string on the menu gets the descent you can
follow**, and sentences get the strike. `DECODE_MS_PER_BIT` is 400 rather than
the 334 the limit strictly allows so that the reel's 1.15× nudge still leaves the
walk inside it — a demo loop that quietly lost the stepped descent would mean most
visitors never saw it. `scripts/test-timeline.ts` asserts all of it: the flash
invariant in whichever mode each message lands in, that the words group still
steps at reel speed, and that no strike ever stops part way down the tree. The
attract reel is held entirely on the stepping side of the line — see
[Using it](#using-it) — so an unattended wall shows the full descent every time
round the loop; only a phone submission reaches the strike.

The same limit holds from the other direction, and now holds by construction:
the build lights one pair per merge, so its rate is `speed / MERGE_MS`, and with
the phone's speed switch gone the fastest the wall ever runs is the reel's 1.15×
— 1.6 Hz. There used to be a 4× control (5.7 Hz, inside the photosensitive band),
then a 2× one; there is no longer a speed to raise at all. Peak brightness came
down alongside the rates (`HOT_FILL`, `HOT_GLOW`, `ARM_GLOW` in
`render/scene.ts`), since rate is only half of what makes a flash a flash; the
other half is the size of the luminance step.

None of this is behind `prefers-reduced-motion`. The wall is one kiosk profile
with nobody's preferences in it, so the safe version has to be the only version.

### The phone

The wall has no keyboard, so `footron/controls/lib/index.js` — a React panel
served to a visitor's phone by footron-web — is the only way to put a message
into this exhibit. Its stack is fixed by footron-web's bundle, not chosen: React 17,
Material-UI v4, Emotion, and `useMessaging` from `@footron/controls-client`.
Anything outside that set has to be pre-bundled into `lib/`.

The protocol is documented in a block comment on **both** sides
(`src/lib/footron.ts` and the controls panel) and pinned by
`scripts/test-footron.ts`:

```
{ type: "submit", value: "<text>" }         build the code for this text
{ type: "random" }                          a random word
```

That is the whole protocol. It used to carry three more messages — a play/stop
toggle for the attract reel, a speed switch and a replay button — and none of
them earned their place on a panel a visitor holds for thirty seconds. The reel
stops the moment a message is submitted and takes itself back after fifteen idle
seconds, so there was nothing for the toggle to do that waiting didn't; replay
was a second look at a sequence that comes round again anyway; and the speed
switch offered a slower or faster version of a pace already tuned for someone
reading it in passing. Removing them leaves the panel as one thing: pick a
message.

Unrecognized messages are ignored rather than thrown, in both directions: the
panel is built from a different repo on a different schedule, so a controls UI
newer than the deployed wall build has to degrade rather than crash — and a
phone still cached from before this trim can send `demo`, `speed` or `replay`
into a wall that no longer knows them. `scripts/test-footron.ts` pins that those
three are dropped quietly and still count as somebody being there.
