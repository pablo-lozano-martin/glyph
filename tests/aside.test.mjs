import test from 'node:test';
import assert from 'node:assert/strict';
import { beside, inner } from '../src/aside.ts';
import { LOOKS } from '../src/look.ts';

const scene = { height: .5, size: 1, gap: .01, cells: [{ id: 1, ch: 'L', x: 0, y: 0, w: 1, h: .5, hole: { x: .4, y: 0, w: .6, h: .3 } }], marks: [] };
const near = (a, b, why) => assert.ok(Math.abs(a - b) < 1e-9, `${why}: ${a} ${b}`);
const ASIDES = LOOKS.filter(l => l.aside).flatMap(l => ['left', 'right', 'top', 'bottom'].map(side => ({ ...l.aside, side })));

test('letters and motifs fill the block together and never touch', () => {
  for (const a of ASIDES) for (const amount of [.05, .5, 1]) {
    const { height, cells: [c], marks } = beside(scene, { ...a, amount }), why = `${a.side} ${a.cols}x${a.rows} at ${amount}`;
    const xs = [c.x, c.x + c.w], ys = [c.y, c.y + c.h];
    for (const { x, y, r } of marks) {
      xs.push(x - r, x + r); ys.push(y - r, y + r);
      assert.ok(x + r < c.x || x - r > c.x + c.w || y + r < c.y || y - r > c.y + c.h, why);
    }
    near(Math.min(...xs), 0, why); near(Math.min(...ys), a.side === 'left' || a.side === 'right' ? 0 : Math.min(...ys), why);
    assert.ok(Math.max(...xs) < 1 + 1e-9 && Math.max(...ys) < height + 1e-9, why);
    if (amount === 1) { near(Math.max(...xs), 1, why); near(Math.max(...ys), height, why); near(Math.min(...ys), 0, why); }
    near(c.hole.x + c.hole.w, c.x + c.w, why);
  }
});

test('a grid folds away to nothing', () => {
  for (const a of ASIDES) {
    assert.equal(beside(scene, { ...a, amount: 0 }), scene);
    const { height, cells: [c] } = beside(scene, { ...a, amount: 1e-6 });
    assert.ok(Math.abs(height - .5) < 1e-5 && Math.abs(c.w - 1) < 1e-5 && Math.abs(c.x) < 1e-5);
  }
});

test('the whole keeps the proportion asked for, unless the letters would get too narrow', () => {
  for (const a of ASIDES) {
    const full = { ...a, amount: 1 }, aspect = inner(2.2, full);
    assert.ok(aspect >= 1 && aspect <= 3.4);
    if (aspect > 1 && aspect < 3.4) assert.ok(Math.abs(1 / beside({ ...scene, height: 1 / aspect }, full).height - 2.2) < .05, `${a.side} ${a.cols}x${a.rows}`);
  }
});
