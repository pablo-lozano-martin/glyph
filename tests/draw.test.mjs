import test from 'node:test';
import assert from 'node:assert/strict';
import { ANCHORS, Manner, styleAt } from '../src/style.ts';
import { shape } from '../src/letters.ts';
import { ALL, BOX, LOOK, POINTS, SQUARE, around, cell, inked, openings, paint, palette, rest, trace, within } from './draw.tools.mjs';

test('about twenty anchors with their own name and place', () => {
  assert.ok(ANCHORS.length >= 16 && ANCHORS.length <= 24);
  assert.equal(new Set(ANCHORS.map(a => a.name)).size, ANCHORS.length);
  for (const a of ANCHORS) assert.ok(Math.hypot(a.x, a.y) <= 1.0001);
});

test('points outside the disc are pulled to the rim', () => {
  assert.deepEqual(styleAt(0, -3), styleAt(0, -1));
});

test('proportions cross the map without jumps', () => {
  for (let i = 0; i < 400; i++) {
    const t = i * 2.4, r = Math.sqrt(i / 400), d = 1e-4, a = styleAt(r * Math.cos(t), r * Math.sin(t)), b = styleAt(r * Math.cos(t) + d, r * Math.sin(t));
    for (const k in a) assert.ok(Math.abs(a[k] - b[k]) < .01, k);
  }
});

const FLAGS = ['seam', 'moons', 'eyes', 'cusp', 'heft', 'open'];
const WORD = [...'LETTERFORMS'].map((ch, id) => ({ id, ch, presence: 1 }));
const looks = m => WORD.map(l => m.of(l.id));

test('at rest a letter is whole: no feature is half there, and its weights are those of one family', () => {
  for (let i = 0; i < 300; i++) {
    const t = i * 2.4, r = Math.sqrt(i / 300), m = new Manner();
    m.step(WORD, r * Math.cos(t), r * Math.sin(t), 0, true);
    for (const s of looks(m)) {
      for (const k of FLAGS) assert.ok(s[k] === 0 || s[k] === 1, `${k} ${s[k]}`);
      assert.ok(ANCHORS.some(a => ['weight', 'bar', 'stem', 'open'].every(k => a.form[k] === s[k])));
    }
  }
});

test('letters move to a new point in time, and rest the same wherever they came from', () => {
  const [a, b] = ANCHORS, far = ANCHORS[9], m = new Manner(), fresh = new Manner();
  assert.equal(m.step(WORD, a.x, a.y, 1 / 60, false), false, 'the first time everything is in place');
  let frames = 0, last = looks(m);
  for (; m.step(WORD, far.x, far.y, 1 / 60, false); frames++) {
    const now = looks(m);
    now.forEach((s, i) => { for (const k of FLAGS) assert.ok(Math.abs(s[k] - last[i][k]) < .12, `${k} jumps`); });
    last = now;
    assert.ok(frames < 120, 'it comes to rest');
  }
  assert.ok(frames > 20);
  fresh.step(WORD, far.x, far.y, 0, true);
  assert.deepEqual(looks(m), looks(fresh));
  m.step(WORD, b.x, b.y, 0, true);
  fresh.step(WORD, b.x, b.y, 0, true);
  assert.deepEqual(looks(m), looks(fresh), 'without motion it is there at once');
});

test('hosts keep out of the hole', () => {
  for (const a of POINTS) for (const near of [.1, .5, 1]) {
    const w = .2 + .25 * near;
    const L = cell('L', w, .3, { hole: { x: .3, y: .2, w: .25 * near, h: .21 } });
    const T = cell('T', w, .3, { hole: { x: .3, y: .29, w: .25 * near, h: .21 } });
    for (const c of [L, T]) within(paint([c], a), c, `${c.ch} at ${a.name}`);
  }
});

test('a letter nested in an L or a T has a whole line of black around it, bends included', () => {
  for (const look of [LOOK, SQUARE, { ...LOOK, discs: 0 }]) for (const a of POINTS) for (const ch of 'LT') {
    const { gap } = styleAt(a.x, a.y), y = ch === 'L' ? 0 : .09, c = { id: 1, ch, x: 0, y: 0, w: .45, h: .3, hole: { x: .2, y, w: .25, h: .21 } };
    const { edges } = trace([c], rest([c], a), gap, BOX, look), at = (u, v) => inked(edges, BOX.x + u * BOX.w, BOX.y + v * BOX.w);
    const x0 = .2 + gap, y0 = ch === 'L' ? .21 - gap : .09 + gap, down = ch === 'L' ? 1 : -1;
    for (let i = 0; i <= 8; i++) { const t = i / 8 * Math.PI / 2; assert.ok(!at(x0 - .9 * gap * Math.cos(t), y0 + down * .9 * gap * Math.sin(t)), `${ch} at ${a.name}`); }
  }
});

test('a letter without width is not drawn, a hairline of it is a plain bar', () => {
  const at = { x: 0, y: 1 };
  assert.equal(paint([cell('A', 0, .3)], at).xs.length, 0);
  const bar = shape('A', 8, 300, styleAt(0, 1), { gap: 10, unit: 300, fine: 1, square: false, near: (_, to) => to });
  assert.equal(bar.length, 1);
  assert.deepEqual(bar[0].strokes.map(k => k.widths), [[8]]);
});

test('unknown characters become a disc', () => {
  for (const a of ANCHORS) for (const ch of ['🙂', '漢', '👩‍👩‍👧', '§']) {
    const seen = paint([cell(ch, .2, .2)], a);
    assert.equal(seen.radii.length, 1, `${ch} at ${a.name}`);
  }
});

test('ink is batched, one fill per colour, and flow turns inks into gradients', () => {
  const light = ANCHORS.find(a => a.name === 'light'), cells = [...'GLYPH'].map((ch, i) => ({ ...cell(ch, .1, .3), id: i, x: i * .11 }));
  const { fills } = paint(cells, light);
  assert.equal(new Set(fills).size, fills.length);
  assert.ok(fills.length <= 2);
  assert.equal(typeof paint(cells, light, { colors: { ...palette, flow: .5 } }).fills[0], 'object');
});

test('one ink: only discs take another colour', () => {
  const cells = [...'GLYPHTOY'].map((ch, i) => ({ ...cell(ch, .11, .3), id: i, x: i * .115 }));
  for (const a of POINTS) assert.ok(paint(cells, a).fills.every(f => f === palette.ink || f === palette.accent), a.name);
});

test('discs are large or absent', () => {
  for (const a of POINTS) for (const ch of 'LTJPYHOF7') for (const [w, h] of [[.3, .3], [.12, .3], [.3, .1], [.06, .2], [.5, .12]])
    for (const r of paint([cell(ch, w, h)], a).radii) assert.ok(r > .1 * h * BOX.w * .98, `${ch} at ${a.name} ${w}x${h}`);
});

test('the look rules the discs: one at 1, none at 0', () => {
  for (const a of ANCHORS.filter(a => a.form.moons)) for (const discs of [0, 1])
    assert.equal(paint([cell('L', .3, .3)], a, { look: { ...LOOK, discs } }).radii.length, discs);
});

test('motifs outside the letters take the colours of the row in order, and need no letters', () => {
  const marks = [0, .5, 1].map((t, i) => ({ x: .2 + .3 * i, y: .2, r: .1, t }));
  const seen = paint([], ANCHORS[0], { marks });
  assert.deepEqual(seen.fills, palette.row);
  assert.deepEqual(seen.radii.map(r => Math.round(r)), [100, 100, 100]);
});

test('fading only rubs ink out, never a leg, and the canvas gets its mode back', () => {
  const cells = [...'FELTREES'].map((ch, id) => ({ ...cell(ch, .11, .15), id, x: id * .12 })), fading = new Set(cells.map(c => c.id));
  for (const a of ANCHORS) {
    const look = { ...LOOK, discs: 0, fade: 1 }, { modes, fills } = paint(cells, a, { look, fading });
    assert.deepEqual(modes, ['destination-out', 'source-over'], a.name);
    assert.deepEqual(fills, paint(cells, a, { look: { ...LOOK, discs: 0 } }).fills);
    for (const ch of 'ABDHIKMNOPQRUVWXY048') assert.deepEqual(paint([{ ...cell(ch, .3, .3), id: 0 }], a, { look, fading: new Set([0]) }).modes, [], ch);
  }
});

test('a large export is the same picture as the screen', () => {
  const small = { x: 0, y: 0, w: 700, h: 700 }, large = { x: 0, y: 0, w: 4200, h: 4200 };
  for (const a of ANCHORS) for (const ch of 'AGLHO8') {
    const [p, q] = [small, large].map(b => paint([cell(ch, .3, .3)], a, { box: b }));
    assert.equal(p.xs.length, q.xs.length, `${ch} at ${a.name}`);
    p.xs.forEach((x, i) => assert.ok(Math.abs(x - q.xs[i] / 6) < 2.5, `${ch} at ${a.name}: ${x} and ${q.xs[i] / 6}`));
  }
});

test('no disc touches ink, round or square: there is a gap all around it', () => {
  const found = [];
  // The same letter twice, so that its second version and its plain one are tried too.
  for (const look of [LOOK, SQUARE]) for (const a of ANCHORS) for (const ch of ALL) for (const [w, h] of [[.3, .3], [.14, .3], [.3, .14], [.5, .16], [.08, .2]]) {
    const cells = [0, 1, 2].map(id => ({ id, ch: id === 1 && w === .3 ? 'E' : ch, x: id * 2, y: 0, w, h })), { gap } = styleAt(a.x, a.y), { edges, discs } = trace(cells, rest(cells, a), gap, BOX, look);
    for (const d of discs) for (let i = 0; i < 72; i++) if (inked(edges, ...around(d, d.r + gap * BOX.w * .3, look.corner, i / 72))) { found.push(`${ch} at ${a.name} ${w}x${h} ${look.corner}`); break; }
  }
  assert.deepEqual([...new Set(found)], []);
});

test('an upright O has a hole, never a slit across it', () => {
  let seen = 0;
  for (const a of ANCHORS) for (const [w, h] of [[.13, .16], [.16, .2], [.2, .22], [.13, .34], [.3, .35]]) {
    const { gap } = styleAt(a.x, a.y), cx = { gap, unit: .3, fine: .001, square: false, near: (_, to) => to }, manner = rest([cell('O', w, h)], a), own = manner.of(1);
    const [{ strokes: [{ widths: [top, right, bottom, left] }] }] = shape('O', w, h, own, cx), W = w - left - right, H = h - top - bottom;
    if (own.open < 1 || W < 2 * gap) continue;
    seen++;
    assert.ok(H > 2.5 * gap, `${a.name} ${w}x${h}: ${(W / gap).toFixed(1)} by ${(H / gap).toFixed(1)} gaps`);
  }
  assert.ok(seen > 20);
});
