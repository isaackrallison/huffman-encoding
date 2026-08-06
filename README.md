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
- The picks are duplicated in two places by necessity — `PICK_GROUPS` in
  `src/lib/text.ts` and `PICK_GROUPS` in `footron/controls/lib/index.js` — because
  the phone panel is bundled from a different repo and cannot import from `src`.
- **Best so far** on the right is the whole game: a target, not a contest. No
  timer, no rounds, no opponent, so there's never an empty lobby or a loser.
  In memory only — see [Nothing is persisted](#nothing-is-persisted).
- **The attract reel** starts itself and runs unattended, seven entries each
  chosen to teach one thing: the textbook case, the most lopsided case, the flat
  case where Huffman can do no better than a fixed-width code, DNA, a real
  English sentence, doubled letters, and a pangram — the one entry that comes out
  *bigger* once its code table is counted, which is why it carries a second
  caption for when `SHOW_TABLE_COST` is on. Any phone submission takes the wall
  back instantly.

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
browser profile running all day, so a leaderboard that survived would belong to
whoever happened to be there first.

## Development

```sh
npm test        # six suites: algorithm, text, layout, timeline, reel, protocol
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
{ type: "demo", action: "play" | "stop" }   the attract reel
{ type: "speed", value: 0.25…4 }            merge animation speed
{ type: "replay" }                          run the decode walk again
```

Unrecognized messages are ignored and out-of-range numbers are clamped: the
panel is built from a different repo on a different schedule, so a controls UI
newer than the deployed wall build has to degrade, not crash.
