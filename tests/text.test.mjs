import test from 'node:test';
import assert from 'node:assert/strict';
import { shape } from '../src/letters.ts';
import { styleAt } from '../src/style.ts';

const read = async fallback => {
  const { Segmenter } = Intl;
  if (fallback) delete Intl.Segmenter;
  const { Text } = await import(`../src/text.ts?${fallback}`);
  Intl.Segmenter = Segmenter;
  return value => { const text = new Text(); text.set(value); return text; };
};

test('one letter for each thing the eye counts, with or without a segmenter', async () => {
  for (const make of [await read(false), await read(true)]) {
    const signs = value => make(value).lasting.map(l => l.ch).join('|');
    assert.equal(signs('año n\u0303 straße'), 'A|Ñ|O| |Ñ| |S|T|R|A|S|S|E');
    assert.equal(signs('a\n\tb'), 'A| | |B');
    assert.equal(signs('🙂a'), '🙂|A');
    // What a paste brings along unseen: a joiner, a soft hyphen, an accent on nothing.
    assert.equal(signs('\u200ba\u200b\u00adb'), 'A|B');
    assert.equal(signs('\u0301'), '');
  }
  assert.equal((await read(false))('👨‍👩‍👧').lasting.length, 1);
});

test('letters keep their place in the field and their identity while others come and go', async () => {
  const text = (await read(false))('🙂 año');
  assert.deepEqual(text.settled.map(l => [l.start, l.end]), [[0, 2], [2, 3], [3, 4], [4, 5], [5, 6]]);
  const ids = text.lasting.map(l => l.id);
  text.set('🙂 a\u200bño');
  assert.deepEqual(text.lasting.map(l => l.id), ids);
  assert.deepEqual(text.settled.at(-1), { ...text.settled.at(-1), start: 6, end: 7 });
});

test('a pile of accents leaves room for the letter', () => {
  const cx = { gap: 5, unit: 300, fine: 1, square: false, near: (_, to) => to };
  for (const ch of ['E\u0302\u0301', 'E' + '\u0301'.repeat(30)]) for (const { strokes, metrics } of shape(ch, 200, 300, styleAt(0, 0), cx)) {
    assert.ok(metrics.h > 0, ch);
    for (const k of strokes) assert.ok(k.points.flat().every(Number.isFinite), ch);
  }
});
