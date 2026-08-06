/**
 * Ship to the wall.  →  npm run footron [--into=../footron-data]
 *
 * Validates first, copies second. Everything checked below is something that
 * either fails the footron-data build outright or, worse, succeeds and produces
 * an exhibit that is subtly broken on the wall and fine on a laptop — a missing
 * thumbnail, a root-absolute asset path, a stale bundle from before the last
 * edit. None of those are visible from here without looking for them.
 *
 * We ship *prebuilt*: dist/ is copied into experiences/<id>/web/ with no
 * package.json alongside it, so build_experiences.py copies it verbatim instead
 * of trying to npm install React on the build machine. Word Graph and Planes
 * both do the same.
 */
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, resolve } from 'node:path';

const into = resolve(
  process.argv.find((a) => a.startsWith('--into='))?.slice('--into='.length) ?? '../footron-data'
);
const STAGE = resolve('footron');
const DIST = resolve('dist');

const problems = [];
const fail = (msg) => problems.push(msg);

// --- config -----------------------------------------------------------------

const configPath = join(STAGE, 'config.json');
if (!existsSync(configPath)) fail(`missing ${configPath}`);
const config = existsSync(configPath) ? JSON.parse(readFileSync(configPath, 'utf8')) : {};

for (const key of ['id', 'type', 'title', 'description', 'action_hints', 'layout', 'lifetime', 'queueable']) {
  if (config[key] === undefined) fail(`config.json is missing "${key}"`);
}
if (config.type !== 'web') fail(`config.json type is "${config.type}", expected "web"`);
if (config.layout !== 'full') fail(`config.json layout is "${config.layout}", expected "full"`);
// The hints are the only instructions a visitor gets in the launcher, before
// they have seen the exhibit at all.
if (!Array.isArray(config.action_hints) || config.action_hints.length === 0) {
  fail('config.json needs at least one action_hint');
}
// A full run of the sequence plus a look at the result needs more than a minute.
if (!(config.lifetime >= 120)) fail(`config.json lifetime ${config.lifetime}s is too short for one full run`);

// --- launcher art -----------------------------------------------------------

/** Pixel size via sips, which ships with macOS. Returns null if unavailable. */
function imageSize(path) {
  const res = spawnSync('sips', ['-g', 'pixelWidth', '-g', 'pixelHeight', path], { encoding: 'utf8' });
  if (res.status !== 0) return null;
  const w = /pixelWidth: (\d+)/.exec(res.stdout);
  const h = /pixelHeight: (\d+)/.exec(res.stdout);
  return w && h ? { w: +w[1], h: +h[1] } : null;
}

for (const [file, w, h] of [
  ['thumb.jpg', 800, 800],
  ['wide.jpg', 1200, 800],
]) {
  const path = join(STAGE, file);
  if (!existsSync(path)) {
    fail(`missing ${file} — build_experiences.py hard-fails without it. Run: npm run shoot`);
    continue;
  }
  const size = imageSize(path);
  if (size && (size.w !== w || size.h !== h)) fail(`${file} is ${size.w}×${size.h}, expected ${w}×${h}`);
}

// --- phone controls ---------------------------------------------------------

const controls = join(STAGE, 'controls', 'lib', 'index.js');
// Without these the wall has no keyboard at all, and this exhibit is only a
// demo reel — so a missing controls panel is a broken experience, not a warning.
if (!existsSync(controls)) fail(`missing ${controls} — the wall has no other input`);

// --- the build --------------------------------------------------------------

const indexHtml = join(DIST, 'index.html');
if (!existsSync(indexHtml)) {
  fail('no dist/ — run: npm run build');
} else {
  const html = readFileSync(indexHtml, 'utf8');
  // Relative paths work at an origin root *and* under a path prefix, so dev,
  // preview and the wall all serve the identical tree.
  const absolute = [...html.matchAll(/(?:src|href)="(\/[^/][^"]*)"/g)].map((m) => m[1]);
  if (absolute.length) fail(`dist/index.html has root-absolute references: ${absolute.join(', ')}`);

  // A stale bundle is the failure that looks like nothing at all: the wall runs
  // whatever was built last, not what is in src/.
  const newest = (dir) =>
    readdirSync(dir, { withFileTypes: true }).reduce((t, e) => {
      const p = join(dir, e.name);
      return Math.max(t, e.isDirectory() ? newest(p) : statSync(p).mtimeMs);
    }, 0);
  if (newest(resolve('src')) > newest(DIST)) fail('dist/ is older than src/ — run: npm run build');
}

// --- report and copy --------------------------------------------------------

if (problems.length) {
  console.error(`\n${problems.length} problem${problems.length > 1 ? 's' : ''}:\n`);
  for (const p of problems) console.error(`  ✗ ${p}`);
  process.exit(1);
}

if (!existsSync(into)) {
  console.error(`✗ ${into} does not exist — pass --into=<path to footron-data>`);
  process.exit(1);
}

const dest = join(into, 'experiences', config.id);
rmSync(join(dest, 'web'), { recursive: true, force: true });
cpSync(DIST, join(dest, 'web'), { recursive: true });
for (const file of ['config.json', 'thumb.jpg', 'wide.jpg']) cpSync(join(STAGE, file), join(dest, file));
rmSync(join(dest, 'controls'), { recursive: true, force: true });
cpSync(join(STAGE, 'controls'), join(dest, 'controls'), { recursive: true });

console.log(`✓ ${config.id} → ${dest}`);

// Listing is a separate file and easy to forget; without it the experience
// builds correctly and appears nowhere in the launcher.
const tags = join(into, 'tags.toml');
if (existsSync(tags) && !readFileSync(tags, 'utf8').includes(`"${config.id}"`)) {
  console.log(`\n!  add "${config.id}" to [interactive].experiences in ${tags}`);
  console.log('   until then it builds correctly and appears nowhere.');
}
