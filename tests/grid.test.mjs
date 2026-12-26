import test from 'node:test';
import assert from 'node:assert/strict';
import { beside } from '../src/aside.ts';
import { Grid, grain } from '../src/grid.ts';
import { Flow } from '../src/layout.ts';
import { Dresser, LOOKS } from '../src/look.ts';
import { fades, fading } from '../src/magic.ts';
import { shape } from '../src/letters.ts';
import { ANCHORS, Manner, styleAt } from '../src/style.ts';

const EPS = 1e-6;
const TEXTS = ['PABLO', 'GLYPH', 'OVER THE MOON', 'JAZZ', 'A', 'OK', 'TYPOGRAPHY', 'NIGHT BUS', 'VOLCÁN', '2027', 'ILLICIT', 'ANNA', 'BOB', 'LULLABY', 'EXTRAORDINARY', 'WHY NOT?', 'SPHINX OF QUARTZ', 'MMM', 'KIDS EAT ZINC'];
const letters = text => [...text].map((ch, id) => ({ id, ch, presence: 1 }));

/** A piece at rest, before the motifs come in and after. */
function settle(text, look, style) {
  const items = letters(text), flow = new Flow(), dresser = new Dresser(), grid = new Grid(), form = styleAt(style.x, style.y);
  let chosen = new Set();
  for (let i = 0; i < 3; i++) {
    dresser.step(look.x, look.y, 0, true, { fades: fades(items), sunny: flow.sunny, fading: chosen.size > 0, count: items.filter(l => l.ch !== ' ').length });
    flow.step(items, dresser.now.compose, 0, true);
    grid.step(line => flow.rest(items, dresser.now.compose, line), form, dresser.now.aside, 0, true);
    chosen = dresser.now.fade ? fading(grid.cells, chosen) : new Set();
  }
  const plain = grid.lay(flow.scene(items, dresser.now.compose, grid.line)), aside = grid.fit(dresser.now.aside);
  return { items, look: dresser.now, plain, aside, whole: beside(plain, aside), chosen };
}
const every = check => { for (const text of TEXTS) for (const look of LOOKS) for (const style of [ANCHORS[0], ANCHORS[4], ANCHORS[9]]) check(settle(text, look, style), `${text} · ${look.name} · ${style.name}`); };
const over = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0) > EPS;

test('black is one line all over the piece', () => every(({ plain: { cells, gap, height } }, why) => {
  for (const a of cells) {
    assert.ok(a.x > -EPS && a.y > -EPS && a.x + a.w < 1 + EPS && a.y + a.h < height + EPS && a.w > 2 * gap && a.h > 2 * gap, why);
    if (a.hole) continue;
    // The nearest letter under this one, and the nearest one after it in the same word.
    const under = Math.min(...cells.filter(b => b !== a && !b.hole && b.y > a.y + a.h - EPS && over(a.x, a.x + a.w, b.x, b.x + b.w)).map(b => b.y - a.y - a.h));
    if (under < 3 * gap) assert.ok(Math.abs(under - gap) < 1e-3 * gap + EPS, `${why}: ${a.ch} ${under / gap}`);
    for (const b of cells) if (b !== a && !b.hole) assert.ok(!(over(a.x, a.x + a.w, b.x, b.x + b.w) && over(a.y, a.y + a.h, b.y, b.y + b.h)), `${why}: ${a.ch} over ${b.ch}`);
  }
}));

test('rows end where motifs end', () => every(({ whole: { cells, marks, gap }, aside }, why) => {
  if (!marks.length) return;
  const level = aside.side === 'left' || aside.side === 'right', n = level ? aside.rows : aside.cols;
  if (n < 2) return;
  const ends = marks.slice(0, n).map(m => (level ? m.y : m.x) + m.r), far = Math.max(...ends);
  const [p, s] = level ? ['x', 'w'] : ['y', 'h'], [q, l] = level ? ['y', 'h'] : ['x', 'w'], first = aside.side === 'left' || aside.side === 'top';
  const edge = first ? Math.min(...cells.map(c => c[p])) : Math.max(...cells.map(c => c[p] + c[s])), touching = cells.filter(c => Math.abs((first ? c[p] : c[p] + c[s]) - edge) < EPS);
  // The black between two letters, which is wider between two words, and the black between two motifs.
  const seams = [...new Set(touching.map(c => +(!level && c.hole && c.ch === 'T' ? c.hole.x : c[q] + c[l]).toFixed(6)))].filter(e => e < far - EPS).map(e => [e, Math.min(...touching.map(c => c[q]).filter(s => s > e))]);
  // As many of them meet as there can be: all the seams, or all the motifs.
  const met = seams.filter(([a, b]) => ends.some(m => m > a - EPS * 10 && m + gap < b + EPS * 10)).length;
  assert.ok(met >= Math.min(seams.length, n - 1), `${why}: ${met} of ${seams.length} with ${n} motifs`);
}));

test('two seams that nearly meet, meet', () => {
  let misses = 0, seams = 0;
  every(({ plain: { cells, gap } }) => {
    const xs = [...new Set(cells.flatMap(c => [+(c.x - gap / 2).toFixed(5)]))].filter(x => x > 0).sort((a, b) => a - b);
    xs.forEach((x, i) => { seams++; if (i && x - xs[i - 1] < 1.5 * gap) misses++; });
  });
  assert.ok(misses < .03 * seams, `${misses} of ${seams}`);
});

test('a word that reads the same both ways is drawn the same both ways', () => {
  for (const text of ['ANNA', 'BOB', 'OTTO']) for (const look of LOOKS) {
    const { plain: { cells } } = settle(text, look, ANCHORS[0]);
    if (cells.some(c => c.hole || c.y > EPS || c.h !== cells[0].h)) continue;
    if (look.aside && (look.aside.side === 'bottom' || look.aside.side === 'top')) continue;
    cells.forEach((c, i) => assert.ok(Math.abs(c.w - cells.at(-1 - i).w) < .04, `${text} ${look.name}`));
  }
});

test('one effect at a time, and only where it suits', () => every(({ plain: { cells }, look, items, chosen }, why) => {
  const suns = cells.filter(c => c.sun);
  assert.ok(suns.length <= 1 && suns.length + (chosen.size > 0) + look.discs <= 1, why);
  for (const c of suns) assert.ok('O0'.includes(c.ch) && Math.abs(c.w / c.h - 1) < .08, `${why}: ${c.w / c.h}`);
  for (const id of chosen) assert.ok('CEFLTSZ2537'.includes(items[id].ch), why);
}));

test('a link brings the same piece, however late its letters come', () => {
  for (const look of LOOKS.filter(l => l.aside)) for (const text of ['HELLO WORLD', 'MADRID']) for (const at of ANCHORS) {
    const items = letters(text), ends = [false, true].map(late => {
      const flow = new Flow(), dresser = new Dresser(), grid = new Grid();
      for (let i = 0; i < 4; i++) {
        dresser.step(look.x, look.y, 0, true);
        // On the first frame of a fast load no letter has begun to grow.
        flow.step(late && !i ? items.map(l => ({ ...l, presence: 0 })) : items, dresser.now.compose, 0, true);
        grid.step(line => flow.rest(items, dresser.now.compose, line), styleAt(at.x, at.y), dresser.now.aside, 0, true);
      }
      return grid.fit(dresser.now.aside);
    });
    assert.deepEqual(ends[0], ends[1], `${text} ${look.name} ${at.name}`);
  }
});

test('the piece moves to its grid without a jump', () => {
  const items = letters('PABLO'), flow = new Flow(), dresser = new Dresser(), grid = new Grid(), form = styleAt(0, 0);
  let before;
  for (let i = 0; i <= 240; i++) {
    const a = Math.min(1, i / 180) * 2 * Math.PI;
    dresser.step(.85 * Math.sin(a), -.85 * Math.cos(a), 1 / 60, !i); flow.step(items, dresser.now.compose, 1 / 60, !i);
    grid.step(line => flow.rest(items, dresser.now.compose, line), form, dresser.now.aside, 1 / 60, !i);
    // What the grid adds to each letter.
    const plain = flow.scene(items, dresser.now.compose, grid.line).cells, added = grid.lay({ cells: plain }).cells.map((c, k) => [c.id, c.x - plain[k].x, c.y - plain[k].y]);
    if (before) for (const [id, x, y] of added) { const b = before.find(a => a[0] === id); assert.ok(Math.abs(x - b[1]) + Math.abs(y - b[2]) < .03, `letter ${id} at frame ${i}`); }
    before = added;
  }
});

test('a piece at rest is of one family, and stems that stand on one another are as thick', () => {
  const near = (_, to) => to, stem = (c, manner, gap, unit) => {
    const [{ strokes }] = shape(c.ch, c.w, c.h, { ...manner.of(c.id), moons: 0, eyes: 0 }, { gap, unit, fine: 1e-3, square: true, fit: c.fit, near });
    return Math.max(...strokes.flatMap(s => s.widths.filter((v, i) => s.points[i + 1] && Math.abs(s.points[i][0] - v / 2) < EPS && Math.abs(s.points[i + 1][0] - v / 2) < EPS)));
  };
  // The first is a border between two families, where H was of one and L of the other.
  for (const at of [{ x: 0, y: .49 }, ...ANCHORS.filter(a => a.form.open && !a.form.heft)]) {
    const items = letters('HOLA'), flow = new Flow(), dresser = new Dresser(), grid = new Grid(), manner = new Manner();
    manner.step(items, at.x, at.y, 0, true);
    for (const k of ['weight', 'bar', 'stem']) assert.equal(new Set(items.map(l => manner.of(l.id)[k])).size, 1, k);
    for (let i = 0; i < 2; i++) {
      dresser.step(.61, -.49, 0, true, { fades: false, sunny: false, fading: false, count: 4 });
      flow.step(items, dresser.now.compose, 0, true);
      grid.step(line => flow.rest(items, dresser.now.compose, line), manner.style, dresser.now.aside, 0, true);
    }
    const { cells } = grid.lay(flow.scene(items, dresser.now.compose, grid.line)), unit = grain(cells), [h, , l] = cells;
    assert.ok(Math.abs(h.x - l.x) < EPS && l.y > h.y, 'H stands on L');
    const [a, b] = [h, l].map(c => stem(c, manner, grid.line, unit));
    assert.ok(Math.abs(a / b - 1) < .01, `${at.name}: ${a} ${b}`);
  }
});
