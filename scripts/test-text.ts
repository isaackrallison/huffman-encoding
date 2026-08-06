// Normalizing whatever a phone sends.  →  npx tsx scripts/test-text.ts
//
// Everything downstream assumes it is handed a short string of drawable
// characters, so this is where a paste, an emoji, or an empty submission has to
// stop. The text is only ever drawn to a canvas, never to HTML, so this isn't a
// security boundary — but a message that survives to buildHuffman and produces
// a 60-leaf tree is a wall nobody can read.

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
  const long = normalize('A'.repeat(500));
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
    for (const item of group.items) {
      check(`"${item}" survives normalization intact`, normalize(item) === item, normalize(item));
      check(`"${item}" is unique across the menu`, !seen.has(item));
      seen.add(item);
      // Every pick is a demonstration, so none of them may be a dud: a message
      // that saves nothing against ASCII is the one result the wall can't teach.
      const h = buildHuffman(item);
      check(`"${item}" is worth watching`, h.saved > 0.3, `${(h.saved * 100).toFixed(0)}%`);
    }
  }
  check('the dice draws from the menu', RANDOM_WORDS.length === seen.size);
}

done();
