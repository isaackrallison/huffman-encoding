// Normalizing whatever a phone sends.  →  npx tsx scripts/test-text.ts
//
// Everything downstream assumes it is handed a short string of drawable
// characters, so this is where a paste, an emoji, or an empty submission has to
// stop. The text is only ever drawn to a canvas, never to HTML, so this isn't a
// security boundary — but a message that survives to buildHuffman and produces
// a 60-leaf tree is a wall nobody can read.

import { readFileSync } from 'node:fs';
import { MAX_LENGTH, PICK_GROUPS, RANDOM_WORDS, normalize } from '../src/lib/text.ts';
import { buildHuffman } from '../src/lib/huffman.ts';
import { check, done } from './check.ts';

check('uppercases', normalize('mississippi') === 'MISSISSIPPI');
check('keeps digits', normalize('base 64') === 'BASE 64');
check('collapses runs of whitespace', normalize('a \t\n  b') === 'A B');
check('drops punctuation and accents', normalize('¡Hola, señor!') === 'HOLA SEOR');
check('drops emoji and CJK', normalize('🎉漢字') === '');
check('trims', normalize('  hi  ') === 'HI');

check('rejects the empty string', normalize('') === '');
check('rejects whitespace only', normalize('   ') === '');
check('rejects punctuation only', normalize('!!! ???') === '');
check('rejects non-strings', [null, undefined, 42, {}, []].every((v) => normalize(v) === ''));

{
  const long = normalize('A'.repeat(MAX_LENGTH * 2));
  check('truncates a paste', long.length === MAX_LENGTH, `${long.length}`);
  // A trailing space would survive the slice and become a symbol nobody typed.
  const cut = normalize('AB '.repeat(100));
  check('never ends on a space', !cut.endsWith(' '), JSON.stringify(cut.slice(-4)));
}

{
  // Markup is inert here — the string is drawn to a canvas, not parsed — but it
  // should still come out as something the tree can hold.
  const hostile = normalize('<img src=x onerror=alert(1)>');
  check('markup reduces to plain letters', hostile === 'IMG SRCX ONERRORALERT1', hostile);
  check('and still builds', buildHuffman(hostile).encoded.length > 0);
}

{
  // Space is a real symbol with a real code — in English it is usually the most
  // common character on the wall, which is a large part of the point.
  const h = buildHuffman(normalize('to be or not to be'));
  check('space is coded, not stripped', h.codes.has(' '));
  check('space is the most common symbol here', h.counts[0].symbol === ' ');
}

// --- the menu ---------------------------------------------------------------
//
// Nobody types into this exhibit any more: PICK_GROUPS is the whole input
// surface, so a pick that normalizes to something else would put a message on
// the wall that no chip on the phone is highlighted for.
{
  const seen = new Set<string>();
  for (const group of PICK_GROUPS) {
    check(`"${group.label}" offers something`, group.items.length > 0);
    for (const { label, text } of group.items) {
      check(`"${label}" survives normalization intact`, normalize(text) === text);
      check(`"${label}" is unique across the menu`, !seen.has(text));
      check(`"${label}" fits the cap`, text.length <= MAX_LENGTH, `${text.length} chars`);
      seen.add(text);
      // Every pick is a demonstration, so none of them may be a dud: a message
      // that saves nothing against ASCII is the one result the wall can't teach.
      const h = buildHuffman(text);
      check(`"${label}" is worth watching`, h.saved > 0.3, `${(h.saved * 100).toFixed(0)}%`);
    }
  }
  check('the dice draws from the menu', RANDOM_WORDS.length === seen.size);
}

{
  // Doubled spaces used to survive here: whitespace was collapsed before
  // punctuation was deleted, so " — " left two spaces behind and the wall grew
  // a phantom symbol with its own code.
  check('a spaced dash leaves one space', normalize('ago — never') === 'AGO NEVER', normalize('ago — never'));
  check('a line break does not weld two words', normalize('one\ntwo') === 'ONE TWO');
  check('no message ever contains a double space', PICK_GROUPS.every((g) => g.items.every((p) => !p.text.includes('  '))));
}

{
  // The phone panel is bundled from a different repo and cannot import any of
  // this, so its menu is a hand-kept duplicate of PICK_GROUPS. A pick that
  // drifted between the two would put a message on the wall that no button on
  // the phone is highlighted for, so the copies are compared directly, by
  // reading the panel as text.
  //
  // This used to compare only the two page-length picks, which were far too
  // long to eyeball. They are gone, and the check widened to the whole menu
  // rather than being deleted with them: the duplication is what makes drift
  // possible, and that hasn't changed.
  const src = readFileSync(new URL('../footron/controls/lib/index.js', import.meta.url), 'utf8');
  // Every pick over there is a bare string in an array passed to `.map(plain)`.
  // The array body may not contain a bracket of its own, or the match could
  // start at the opening bracket of PICK_GROUPS and swallow a group label.
  const panel = [...src.matchAll(/\[([^[\]]*?)\]\.map\(\s*plain\s*\)/g)].flatMap((m) =>
    [...m[1].matchAll(/"([^"]*)"/g)].map((q) => q[1])
  );
  const wall = PICK_GROUPS.flatMap((g) => g.items.map((p) => p.text));

  check('the panel offers the same number of picks', panel.length === wall.length,
    `panel ${panel.length}, wall ${wall.length}`);
  const drifted = wall.filter((text) => !panel.includes(text));
  check('every pick is character-for-character what the phone sends', drifted.length === 0,
    drifted.join(' · '));
  const orphaned = panel.filter((text) => !wall.includes(text));
  check('and the phone offers nothing the wall has dropped', orphaned.length === 0,
    orphaned.join(' · '));

  // The panel must not still be carrying the long messages as dead constants —
  // they are the one thing here big enough to matter to a phone's bundle.
  check('no page-length text is left in the panel',
    !/\]\.join\(/.test(src) && !/PAGE_ONE|MITOCHONDRIAL/.test(src));
}

done();
