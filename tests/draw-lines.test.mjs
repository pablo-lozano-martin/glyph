import test from 'node:test';
import assert from 'node:assert/strict';
import { ANCHORS, styleAt } from '../src/style.ts';
import { BOX, LOOK, SQUARE, openings, rest, trace } from './draw.tools.mjs';

test('one line for the whole piece: the black inside a letter is as wide as the gap, or clearly a void', () => {
  const found = [];
  for (const look of [LOOK, { ...LOOK, corner: 4 }, SQUARE]) for (const a of ANCHORS) for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') for (const [w, h] of [[.3, .3], [.13, .34], [.4, .17]]) {
    const cells = [0, 1].map(id => ({ id, ch: id ? ch : 'I', x: id * 2, y: 0, w, h })), { gap } = styleAt(a.x, a.y), { edges } = trace(cells, rest(cells, a), gap, BOX, { ...look, discs: 0 });
    const own = edges.filter(e => e[0] > 1500);
    for (const { wide, x, y } of openings(own, 90)) {
      const v = wide / BOX.w; // where two bends meet the black ends in a point, and on a bend it is measured a little askew
      if (v > .2 * gap && v < 2.8 * gap && Math.abs(v / gap - 1) > .14) { found.push(`${ch} at ${a.name} ${w}x${h} ${look.corner}: ${(v / gap).toFixed(2)} gaps at ${((x - 2100) / BOX.w).toFixed(3)}, ${((y - 50) / BOX.w).toFixed(3)}`); break; }
    }
  }
  assert.deepEqual(found, []);
});
