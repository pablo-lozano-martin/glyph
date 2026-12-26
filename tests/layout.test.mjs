import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Flow, compose, plan } from '../src/layout.ts';
import { GAP, base, RANGE, word, random, anywhere, anyText, parts, area, distance, check, mix, between2, play, place, story } from './layout.tools.mjs';

test('at rest: whole letters only, holes full or absent, everything decided', () => {
  for (let i = 0; i < 2000; i++) {
    const text = anyText(), v = anywhere(), letters = word(text), s = compose(letters, v, GAP), label = `"${text}" ${JSON.stringify(v)}`;
    check(s, letters, label);
    assert.equal(s.cells.length, letters.filter(l => l.ch !== ' ').length, label);
    const bare = compose(letters, v, 0);
    if (s.cells.length) assert.ok(Math.abs(area(bare.cells.flatMap(parts)) - bare.height) < 1e-9, `${label}: a void`);
  }
});

test('on the way: no overlap, nothing outside, every letter there and in order', () => {
  for (let i = 0; i < 6000; i++) {
    const text = anyText(), v = anywhere(), letters = word(text, () => random() < .3 ? random() : 1);
    const way = between2(plan(letters, v), plan(letters, anywhere()));
    check(compose(letters, v, random() * .03, way), letters, `"${text}" ${JSON.stringify(v)} [${letters.map(l => l.presence)}] ${JSON.stringify({ ...way, roles: [...way.roles] })}`);
  }
});

test('a nested letter leaves no void once the foot is under it', () => {
  for (const text of ['GLYPH', 'HOLA', 'LONDON', 'THE TIME', 'TYPE', 'HELLO']) for (const lead of [0, 1]) {
    const s = compose(word(text), { ...base, rows: .2, lead, nest: 1 }, 0);
    if (!lead) assert.ok(s.cells.some(c => c.hole), text);
    assert.ok(Math.abs(area(s.cells.flatMap(parts)) - s.height) < 1e-9, text);
  }
});

test('stacked pairs: whole words, good proportions, a third of the letters at most; none at 0', () => {
  let seen = 0;
  for (let i = 0; i < 3000; i++) {
    const text = anyText(), v = { ...anywhere(), stack: i % 4 ? random() : 0 }, letters = word(text), { roles } = plan(letters, v), label = `"${text}" ${JSON.stringify(v)}`;
    const { cells } = compose(letters, v, GAP), tops = cells.flatMap((c, k) => roles.get(c.id).stack ? [k] : []);
    if (!v.stack) assert.equal(tops.length, 0, label);
    assert.ok(tops.length <= Math.max(1, Math.round(cells.length / 6)), label);
    for (const k of tops) {
      const a = cells[k], b = cells[k + 1];
      seen++;
      assert.ok(b.id === a.id + 1 && Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.w - b.w) < 1e-9 && b.y > a.y + a.h && !a.hole && !b.hole, label);
      for (const c of [a, b]) assert.ok(c.w / c.h < 2.2 && c.w / c.h > .45, `${label}: ${c.ch} ${c.w / c.h}`);
    }
  }
  assert.ok(seen > 500, `${seen}`);
});

test('a letter is at least about five gaps wide', () => {
  for (let i = 0; i < 2000; i++) {
    const text = i % 4 ? anyText().slice(0, 14) : '2027 1964', v = anywhere(), { cells, gap } = compose(word(text), v, .018);
    for (const c of cells) assert.ok(c.w > 4 * gap, `"${text}" ${JSON.stringify(v)}: ${c.ch} ${c.w / gap}`);
  }
});

test('gaps are hairlines of one width inside a word', () => {
  const s = compose(word('GRAPE'), { ...base, rows: 0 }, GAP);
  s.cells.slice(1).forEach((c, i) => assert.ok(Math.abs(c.x - s.cells[i].x - s.cells[i].w - s.gap) < 1e-9));
});

/** Largest change along a path in n steps. A jump keeps its size however small the step; anything continuous shrinks with it. */
function worst(at, n) {
  let top = 0, where = 0, last = at(0);
  for (let i = 1; i <= n; i++) {
    const next = at(i / n), d = distance(last, next);
    if (d > top) { top = d; where = (i - .5) / n; }
    last = next;
  }
  return { top, where };
}
function continuous(at, label) {
  const { top, where } = worst(at, 400);
  // Zoom on the fastest moment until the step is small against the motion, then halve it.
  let a = 0, b = 1, spot = where;
  for (const width of [.008, .0002]) {
    a = Math.max(0, spot - width / 2); b = Math.min(1, spot + width / 2);
    spot = a + (b - a) * worst(u => at(a + (b - a) * u), 400).where;
  }
  const zoom = n => worst(u => at(a + (b - a) * u), n).top, coarse = zoom(400), fine = zoom(800);
  assert.ok(fine < .62 * coarse + 1e-7, `${label}: ${top.toFixed(4)} at ${where.toFixed(4)}, then ${coarse} and ${fine}`);
}

for (const key of ['tilt', 'swing', 'aspect', 'gap', 'plan', 'presence']) test(`continuous in ${key}`, () => {
  for (let i = 0; i < 80; i++) {
    const text = anyText(), v = anywhere(), letters = word(text, () => random() < .15 ? random() : 1), [a, b] = RANGE[key] ?? [0, .04];
    const from = plan(letters, v), to = plan(letters, anywhere()), way = between2(from, to), k = Math.floor(random() * text.length);
    const at = {
      gap: u => compose(letters, v, u * b, way),
      plan: u => compose(letters, v, GAP, between2(from, to, () => u)),
      presence: u => compose(letters.map((l, j) => j === k ? { ...l, presence: u } : l), v, GAP, way),
    }[key] ?? (u => compose(letters, { ...v, [key]: mix(a, b, u) }, GAP, way));
    continuous(at, `"${text}" ${key} ${JSON.stringify(v)} [${letters.map(l => l.presence)}]`);
  }
});

test('the motion of one frame is bounded', () => {
  // Paint that moves counts twice, where it was and where it is. A whole new text is another matter: everything is new.
  const most = (n, make) => { const tops = Array.from({ length: n }, (_, i) => play(make(i), 1 / 60, 1.2).top).sort((a, b) => a - b); return [n >> 1, Math.floor(.95 * n), n - 1].map(i => tops[i]); };
  const one = most(400, i => { const [a, b] = story(i % 4), at = place(); return [{ ...a, go: at }, i % 4 ? { ...b, at: .1, go: at } : b]; });
  const wild = most(400, i => story(i % 4));
  console.log(`motion per frame, in blocks (median, 95%, worst): one change ${one.map(x => x.toFixed(3))}, three on top of each other ${wild.map(x => x.toFixed(3))}`);
  assert.ok(one[2] < .7 && wild[2] < .75);
});

test('two layouts that beat each other do not keep the piece moving for ever', () => {
  for (const [text, v] of [
    ['RZTTRIGADOLDK', { rows: .377016745975429, lead: .17393624974916166, tilt: -.6017427649351106, swing: .9745506214570817, nest: .3842856662203584, aspect: 2.2692898180335987, stack: .26444089486328676, sun: .8763778302924167 }],
    ['ALAZZL  EWGIO', { rows: .5825642710925075, lead: .8874972936637424, tilt: .3686618744001238, swing: .9962498704245538, nest: .5843898414247136, aspect: 1.8339312129999246, stack: .3775173985288458, sun: .8894305492025948 }],
  ]) for (const from of [base, { ...base, rows: 1 }, { ...v, sun: 0 }]) {
    const flow = new Flow(), letters = word(text);
    flow.step(letters, from, 1 / 60, true);
    let moving = true;
    for (let i = 0; i < 180; i++) moving = flow.step(letters, v, 1 / 60, false);
    assert.equal(moving, false, text);
  }
});

test('still settles at once', () => {
  const flow = new Flow(), v = { ...base, rows: 1, lead: 1, nest: 1 };
  flow.step(word('LONDON'), base, .016, false);
  assert.equal(flow.step(word('LONDON'), v, .016, true), false);
  assert.ok(distance(flow.scene(word('LONDON'), v, GAP), compose(word('LONDON'), v, GAP)) < 1e-9);
});

test('a short text at rows 0 is a single row, and no letter is left alone in the last one', () => {
  for (const text of ['GLYPH', 'MADRID', 'TYPOGRAPHY']) for (const aspect of [1.6, 2, 2.8])
    assert.equal(new Set(compose(word(text), { ...base, rows: 0, aspect }, GAP).cells.map(c => c.y)).size, 1, text);
  for (const text of ['MADRID', 'GLYPH', 'LONDON', 'TYPOGRAPHY', 'BARCELONA']) for (let i = 0; i < 60; i++) {
    const { cells } = compose(word(text), { ...anywhere(), nest: 0, stack: 0 }, GAP), y = cells.at(-1).y;
    assert.ok(cells.filter(c => c.y === y).length > 1, text);
  }
});

test('degenerate texts', () => {
  for (const text of ['', ' ', '    ']) assert.deepEqual(compose(word(text), base, GAP).cells, []);
  for (const text of ['I', 'Ñ', ' A', 'A ', 'IIIIIIIIII', 'MMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMMM', 'A B C D E F G H I J K L M N O P Q R S T', 'A    B', '....', '12:30!', 'LLLLLL', 'TTTTTT'])
    for (const rows of [0, .5, 1]) for (const lead of [0, .5, 1]) for (const nest of [0, .5, 1]) for (const gap of [0, GAP, .2]) {
      const letters = word(text);
      check(compose(letters, { ...base, rows, lead, nest }, gap), letters, text);
    }
  const wild = compose(word('WILD'), { rows: 9, lead: -3, tilt: 40, swing: 7, nest: 8, stack: 5, aspect: 90 }, GAP);
  check(wild, word('WILD'), 'out of range');
});

test('fast enough for every frame', () => {
  const letters = word('THE QUICK BROWN FOX JUMPS OVER A LAZY DOG'.slice(0, 40)), n = 4000;
  const run = () => { const t = performance.now(); for (let i = 0; i < n; i++) compose(letters, { ...base, rows: i / n, lead: i % 7 / 6, nest: .5 }, GAP); return (performance.now() - t) / n; };
  run();
  const ms = Math.min(run(), run(), run());
  const frames = () => {
    const flow = new Flow(), t = performance.now();
    for (let i = 0; i < n; i++) { const v = { ...base, rows: i % 50 / 50, lead: i % 70 / 70 }; flow.step(letters, v, 1 / 60, false); flow.scene(letters, v, GAP); }
    return (performance.now() - t) / n;
  };
  const whole = Math.min(frames(), frames(), frames());
  console.log(`40 letters: plan and compose ${ms.toFixed(4)} ms, a frame of Flow ${whole.toFixed(4)} ms`);
  assert.ok(ms < .2 && whole < .2, `${ms} ms, ${whole} ms`);
});
