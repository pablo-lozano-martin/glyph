import test from 'node:test';
import { ALL, POINTS, cell, paint, within } from './draw.tools.mjs';

test('every character stays inside its cell, whatever the style and the proportions', () => {
  for (const a of POINTS) for (const ch of ALL) for (const [w, h] of [[.2, .25], [.6, .1], [.06, .4], [.015, .3], [.8, .5]]) {
    const c = cell(ch, w, h);
    within(paint([c], a), c, `${ch} at ${a.name} ${w}x${h}`);
  }
});
