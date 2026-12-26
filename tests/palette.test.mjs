import test from 'node:test';
import assert from 'node:assert/strict';
import { Dye, paletteAt, PALETTES } from '../src/palette.ts';

const ROLES = ['ink', 'accent'];

const linear = hex => [1, 3, 5].map(i => {
  const v = parseInt(hex.slice(i, i + 2), 16) / 255;
  return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
});
function lab(hex) {
  const [r, g, b] = linear(hex);
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s,
    .0259040371 * l + .7827717662 * m - .808675766 * s];
}
const light = hex => { const [r, g, b] = linear(hex); return .2126 * r + .7152 * g + .0722 * b + .05; };
const apart = (a, b) => Math.hypot(...lab(a).map((v, i) => v - lab(b)[i]));

const STEP = .02, N = 50;
const disc = [];
for (let j = -N; j <= N; j++) for (let i = -N; i <= N; i++) {
  if (i * i + j * j <= N * N) disc.push([i * STEP, j * STEP]);
}

test('anchors sit in the disc under unique names', () => {
  assert.ok(PALETTES.length >= 20 && PALETTES.length <= 28);
  assert.equal(new Set(PALETTES.map(p => p.name)).size, PALETTES.length);
  for (const p of PALETTES) assert.ok(Math.hypot(p.x, p.y) <= 1, p.name);
});

test('every colour reads on black, gradients included', () => {
  for (const [x, y] of disc) {
    const p = paletteAt(x, y);
    for (const c of [...ROLES.map(r => p[r]), ...p.stops.map(s => s[1])]) {
      assert.match(c, /^#[0-9a-f]{6}$/);
      assert.ok(light(c) / .05 >= 4, `${c} at ${x}, ${y}`);
    }
  }
});

test('at its own place every palette is two clearly different colours', () => {
  for (const { name, x, y } of PALETTES) {
    const p = paletteAt(x, y);
    assert.ok(apart(p.ink, p.accent) >= .12, `${name}: ${p.ink} ${p.accent}`);
  }
});

test('discs always stand out from the letters', () => {
  for (const [x, y] of disc) {
    const p = paletteAt(x, y);
    assert.ok(apart(p.ink, p.accent) >= .12, `${x}, ${y}: ${p.ink} ${p.accent}`);
  }
});

test('no jumps: colours flow from any place to any other, and come to rest there', () => {
  for (const a of PALETTES) for (const b of PALETTES) {
    const dye = new Dye(), label = `${a.name} to ${b.name}`;
    dye.step(a.x, a.y, 0, false);
    let p = dye.now, moving = true;
    for (let i = 0; i < 180 && moving; i++) {
      moving = dye.step(b.x, b.y, 1 / 60, false);
      for (const r of ROLES) assert.ok(apart(p[r], dye.now[r]) < .14, `${label}: ${r} ${p[r]} ${dye.now[r]}`);
      p = dye.now;
    }
    assert.equal(moving, false, label);
    const end = paletteAt(b.x, b.y);
    for (const r of ROLES) assert.ok(apart(p[r], end[r]) < .005, label);
  }
});

test('cream, the whole hue circle and gradients all rule somewhere', () => {
  const at = PALETTES.map(p => paletteAt(p.x, p.y));
  const sectors = new Set(at.map(p => lab(p.ink)).filter(c => Math.hypot(c[1], c[2]) > .1)
    .map(c => Math.floor((Math.atan2(c[2], c[1]) / Math.PI + 1) * 4)));
  assert.ok(sectors.size >= 7, [...sectors].join());
  assert.ok(at.filter(p => lab(p.ink)[0] > .95).length >= 5);
  assert.ok(at.filter(p => p.flow > .6).length >= 4);
});

test('points outside are pulled to the rim', () => {
  assert.deepEqual(paletteAt(3, 4), paletteAt(.6, .8));
});
