// What the tests of the drawing share.
import test from 'node:test';
import assert from 'node:assert/strict';
import { ANCHORS, Manner, styleAt } from '../src/style.ts';
import { draw } from '../src/draw.ts';
import { quarter } from '../src/motif.ts';

export const ALL = [...'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ0123456789ÁÀÂÄÍÜÇ.,!?-&\':;+/#@%¡¿()"=_*€ØÆŒÅ'];
export const palette = { ink: '#fff', accent: '#ff0', row: ['#a00', '#0a0', '#00a'], flow: 0, stops: [[0, '#f00'], [1, '#00f']] };
/** Round motifs with nothing else going on. */
export const LOOK = { corner: 2, aside: { side: 'left', cols: 1, rows: 1, amount: 0 }, discs: 1, fade: 0 };
export const SQUARE = { ...LOOK, corner: 24 };
export const BOX = { x: 100, y: 50, w: 1000, h: 1000 };

/** The letters of some cells, at rest at a point of the map. */
export const rest = (cells, { x, y }) => {
  const manner = new Manner();
  manner.step([...new Map(cells.map(c => [c.id, { id: c.id, ch: c.ch, presence: 1 }])).values()], x, y, 0, true);
  return manner;
};
/** Every point tried: the families, and the way between each one and the next. */
export const POINTS = ANCHORS.flatMap((a, i) => { const b = ANCHORS[(i + 1) % ANCHORS.length]; return [a, { name: `${a.name}+${b.name}`, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }]; });

/** A canvas that only takes notes. */
export function paint(cells, at, { colors = palette, box = BOX, look = LOOK, marks = [], fading } = {}) {
  const xs = [], ys = [], fills = [], radii = [], modes = [], see = (x, y) => { assert.ok(Number.isFinite(x + y)); xs.push(x); ys.push(y); };
  const disc = (x, y, r) => { radii.push(r); see(x - r, y - r); see(x + r, y + r); };
  let fill = '', mode = 'source-over';
  // Reading or setting anything else throws, so alpha, transform and the background are out of reach.
  const ctx = new Proxy({
    beginPath() {}, closePath() {}, moveTo: see, lineTo: see, arc: disc, rect: (x, y, w) => disc(x + w / 2, y + w / 2, w / 2),
    createLinearGradient: () => ({ addColorStop(at) { assert.ok(at >= 0 && at <= 1); } }),
    get globalCompositeOperation() { return mode; }, set globalCompositeOperation(v) { mode = v; modes.push(v); },
    set fillStyle(v) { fill = v; }, fill() { if (mode === 'source-over') fills.push(fill); },
  }, {
    get(o, k) { assert.ok(k in o, `uses ${String(k)}`); return o[k]; },
    set(o, k, v) { assert.ok(k === 'fillStyle' || k === 'globalCompositeOperation' && look.fade, `sets ${String(k)}`); o[k] = v; return true; },
  });
  draw(ctx, { height: 1, size: 1, gap: styleAt(at.x, at.y).gap, cells, marks, fading }, box, rest(cells, at), colors, look);
  assert.equal(mode, 'source-over');
  return { xs, ys, fills, radii, modes };
}
export const cell = (ch, w, h, more = {}) => ({ id: 1, ch, x: .1, y: .2, w, h, ...more });

export function within({ xs, ys }, { x, y, w, h }, label) {
  assert.ok(xs.length > 0, `${label} draws something`);
  for (const [list, lo, hi] of [[xs, BOX.x + x * BOX.w, BOX.x + (x + w) * BOX.w], [ys, BOX.y + y * BOX.w, BOX.y + (y + h) * BOX.w]]) {
    for (const v of list) assert.ok(v >= lo - 1.5 && v <= hi + 1.5, `${label}: ${v} outside ${lo}..${hi}`);
  }
}

/** The outlines of some cells as straight edges, and the discs apart. */
export function trace(cells, manner, gap, box, look = LOOK) {
  const edges = [], discs = [];
  let at = [0, 0], start = at;
  const line = (u, v) => { edges.push([...at, u, v]); at = [u, v]; }, disc = (x, y, r) => { discs.push({ x, y, r }); start = at = [x, y]; };
  const ctx = { beginPath() {}, fill() {}, fillStyle: '', moveTo(u, v) { at = start = [u, v]; }, lineTo: line, closePath() { line(...start); }, arc: disc, rect: (x, y, w) => disc(x + w / 2, y + w / 2, w / 2) };
  draw(ctx, { height: 1, size: 1, gap, cells, marks: [] }, box, manner, palette, look);
  return { edges, discs };
}
/** A point around a motif, `far` from its centre along the axes, at `t` = 0..1 of a turn. */
export const around = ({ x, y }, far, corner, t) => {
  const q = Math.floor(t * 4) % 4, [u, v] = quarter(corner, t * 4 % 1), [a, b] = [[u, v], [-v, u], [-u, -v], [v, -u]][q];
  return [x + far * a, y + far * b];
};

/** Which points of a cell are covered, by nonzero winding. The points are scattered, so a straight edge never crosses many at once. */
export function sample(ch, manner, gap, rows = 300, n = 4) {
  const w = .5, h = .4, out = new Uint8Array(rows * n), { edges, discs } = trace([{ id: 1, ch, x: 0, y: 0, w, h }], manner, gap, { x: 0, y: 0, w: 1000, h: 1000 });
  const X = 1000 * w / n, Y = 1000 * h / rows, noise = v => { const s = Math.sin(v * 12.9898) * 43758.5453; return s - Math.floor(s); }, shift = j => noise(j + .5), level = j => (j + noise(j)) * Y, turns = new Int8Array(rows * (n + 1));
  for (const [a, b, c, d] of edges) for (let j = Math.max(0, Math.floor(Math.min(b, d) / Y)), y; j < rows && (y = level(j)) < Math.max(b, d); j++)
    if ((b <= y) !== (d <= y)) turns[j * (n + 1) + Math.max(0, Math.min(n, Math.ceil((a + (y - b) / (d - b) * (c - a)) / X - shift(j))))] += d > b ? 1 : -1;
  for (let j = 0; j < rows; j++) for (let i = 0, z = 0; i < n; i++) {
    z += turns[j * (n + 1) + i];
    out[j * n + i] = z || discs.some(o => Math.hypot((i + shift(j)) * X - o.x, level(j) - o.y) < o.r) ? 1 : 0;
  }
  return out;
}

/** Whether a point is inked. */
export const inked = (edges, x, y) => {
  let z = 0;
  for (const [a, b, c, d] of edges) if ((b <= y) !== (d <= y) && a + (y - b) / (d - b) * (c - a) < x) z += d > b ? 1 : -1;
  return z !== 0;
};

/**
 * How wide the black is in front of some points of the ink, measured across it: only where the ink on the other side faces back.
 * `n` points, scattered along the outlines, bends included.
 */
export function openings(edges, n) {
  const long = edges.filter(([a, b, c, d]) => Math.hypot(c - a, d - b) > 1e-6), out = [], total = long.reduce((v, [a, b, c, d]) => v + Math.hypot(c - a, d - b), 0);
  let left = total / n / 2;
  for (const [a, b, c, d] of long) {
    const l = Math.hypot(c - a, d - b), ux = (c - a) / l, uy = (d - b) / l;
    for (; left < l; left += total / n) {
      const x = a + ux * left, y = b + uy * left, side = [1, -1].map(z => inked(edges, x - uy * z * .01, y + ux * z * .01));
      if (side[0] === side[1]) continue;
      const z = side[0] ? -1 : 1, nx = -uy * z, ny = ux * z;
      let near = Infinity, facing = 0;
      for (const [p, q, r, s] of long) {
        const ex = r - p, ey = s - q, det = nx * ey - ny * ex;
        if (Math.abs(det) < 1e-9) continue;
        const t = ((p - x) * ey - (q - y) * ex) / det, u = ((p - x) * ny - (q - y) * nx) / det;
        if (t > .02 && t < near && u >= 0 && u <= 1) { near = t; facing = Math.abs(det) / Math.hypot(ex, ey); }
      }
      if (near < Infinity && facing > .995) out.push({ x, y, wide: near });
    }
    left -= l;
  }
  return out;
}

/** Goes from one family to another with every character, or with one in `of`, and looks closely at the biggest changes. */
export const smooth = (part, of) => test(`nothing pops: from one family to another, the biggest changes vanish when looked at closely (${part + 1} of ${of})`, () => {
  const nothing = () => {}, blind = { beginPath: nothing, closePath: nothing, moveTo: nothing, lineTo: nothing, arc: nothing, fill: nothing, rect: nothing };
  const copy = m => Object.assign(new Manner(), m, { own: new Map([...m.own].map(([id, own]) => [id, new Map([...own].map(([k, s]) => [k, Object.assign(Object.create(Object.getPrototypeOf(s)), s)]))])) });
  // Played frame by frame, because letters also decide while they are drawn. Any moment starts from its frame, so it can be looked at as closely as needed.
  const film = (ch, a, b) => {
    const letters = [{ id: 1, ch, presence: 1 }], m = new Manner(), { gap } = styleAt(b.x, b.y), scene = { height: .4, size: 1, gap, cells: [{ id: 1, ch, x: 0, y: 0, w: .5, h: .4 }], marks: [] };
    m.step(letters, a.x, a.y, 0, true);
    const frames = Array.from({ length: 55 }, () => { draw(blind, scene, BOX, m, palette, LOOK); const now = copy(m); m.step(letters, b.x, b.y, 1 / 60, false); return now; });
    return time => { const n = Math.floor(time * 60), now = copy(frames[n]); now.step(letters, b.x, b.y, time - n / 60, false); return sample(ch, now, gap); };
  };
  const change = (a, b) => a.reduce((v, p, i) => v + (p === b[i] ? 0 : 1), 0) / a.length;
  const split = (play, from, to, n) => {
    let last = play(from), t = from;
    return Array.from({ length: n }, (_, i) => {
      const next = from + (to - from) * (i + 1) / n, now = play(next), step = { size: change(last, now), from: t, to: next };
      last = now; t = next;
      return step;
    }).sort((p, q) => q.size - p.size);
  };
  const found = [];
  for (const seed of process.env.SEED ? [+process.env.SEED] : [0, 1, 2]) ALL.forEach((ch, i) => {
    if (i % of !== part) return;
    const a = ANCHORS[(i + seed) % ANCHORS.length], b = ANCHORS[(i * 7 + seed * 3 + 5) % ANCHORS.length];
    if (a === b) return;
    const play = film(ch, a, b);
    for (let step of split(play, 0, .9, 40).slice(0, 2)) {
      for (let z = 0; z < 5; z++) step = split(play, step.from, step.to, 6)[0];
      if (step.size > .012) found.push(`${ch} ${(step.size * 100).toFixed(1)}% ${a.name} > ${b.name} at ${step.from.toFixed(5)}s`);
    }
  });
  assert.deepEqual(found, []);
});
