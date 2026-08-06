/**
 * Screenshots at the wall's real size.  →  npm run shoot [text] [outDir]
 *
 * The wall is 2736 × 1216 and no developer has a monitor that shape, so
 * "it looked fine on my laptop" is not a check. This drives headless Chrome at
 * the true resolution and, more usefully, at a *fixed virtual clock* — so each
 * act of the sequence can be captured at a known moment and two runs produce
 * identical images. That makes it a regression check, not just a preview.
 *
 * It also produces the launcher art Footron requires: thumb.jpg (800×800) and
 * wide.jpg (1200×800), which build_experiences.py hard-fails without.
 */
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';

const CHROME =
  process.env.CHROME ??
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const WALL = { w: 2736, h: 1216 };
const PORT = 5179;

const text = process.argv[2] ?? 'MISSISSIPPI';
const outDir = resolve(process.argv[3] ?? 'shots');

// One frame per act, at the virtual time that act is halfway through. When to
// shoot depends on how many merges the message needs, so ask the timeline
// rather than keeping a second copy of its arithmetic here.
const probe = spawnSync('npx', ['tsx', 'scripts/boundaries.ts', text], { encoding: 'utf8' });
if (probe.status !== 0) {
  console.error(probe.stderr);
  process.exit(1);
}
const MOMENTS = JSON.parse(probe.stdout).map(({ name, at }) => [name, at]);

rmSync(outDir, { recursive: true, force: true });
mkdirSync(outDir, { recursive: true });

const server = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
  stdio: 'ignore',
  detached: false,
});
process.on('exit', () => server.kill());

// vite preview is up almost immediately, but the screenshot is silent if it
// isn't, so poll rather than guess.
const base = `http://localhost:${PORT}`;
for (let i = 0; i < 60; i++) {
  try {
    await fetch(base);
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 250));
  }
}

// `wall=1` hides the development keyboard, which does not exist on the wall and
// has no business in the launcher art.
const url = `${base}/?noauto=1&wall=1&text=${encodeURIComponent(text)}`;
for (const [name, ms] of MOMENTS) {
  const out = `${outDir}/${name}.png`;
  const res = spawnSync(
    CHROME,
    [
      '--headless',
      '--disable-gpu',
      '--hide-scrollbars',
      `--window-size=${WALL.w},${WALL.h}`,
      `--virtual-time-budget=${ms}`,
      `--screenshot=${out}`,
      url,
    ],
    { stdio: 'ignore' }
  );
  console.log(`${res.status === 0 ? '✓' : '✗'} ${name.padEnd(8)} ${String(ms).padStart(6)}ms → ${out}`);
}

// Launcher art for Footron, cut from the finished frame — build_experiences.py
// hard-fails without both of these, at exactly these sizes.
//
// Scale to 800 tall *first*, then centre-crop. Cropping the 2736-wide frame
// directly would take a 1200px window out of the middle, which is a zoomed-in
// slice of the tree rather than a picture of the exhibit.
//
// sips ships with macOS. On anything else, cut these two by hand.
const hold = `${outDir}/hold.png`;
const scaled = `${outDir}/.scaled.png`;
spawnSync('sips', ['--resampleHeight', '800', hold, '--out', scaled], { stdio: 'ignore' });

for (const [file, w, h] of [
  ['wide.jpg', 1200, 800],
  ['thumb.jpg', 800, 800],
]) {
  // Staged in footron/ because that is the only place they are used: it is what
  // scripts/package-footron.mjs validates and copies into footron-data.
  const out = resolve('footron', file);
  const res = spawnSync('sips', ['-s', 'format', 'jpeg', '-c', String(h), String(w), scaled, '--out', out], {
    stdio: 'ignore',
  });
  console.log(`${res.status === 0 ? '✓' : '✗'} ${file} ${w}×${h} → ${out}`);
}
rmSync(scaled, { force: true });

server.kill();
