// Tools shared by the layout tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Flow } from '../src/layout.ts';
import { Text } from '../src/text.ts';

export const GAP = .012;
export const base = { rows: .5, lead: 0, tilt: 0, swing: .5, nest: 0, stack: 0, aspect: 2, sun: 0 };
export const RANGE = { rows: [0, 1], lead: [0, 1], tilt: [-1, 1], swing: [0, 1], nest: [0, 1], stack: [0, 1], sun: [0, 1], aspect: [1.4, 3] };
export const word = (text, presence = () => 1) => [...text].map((ch, id) => ({ id, ch, presence: presence(id) }));

let seed = 7;
/** Each test file takes its own cases. */
export const deal = n => { seed = n; };
export const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
export const between = ([a, b]) => a + (b - a) * random();
export const anywhere = () => Object.fromEntries(Object.entries(RANGE).map(([k, r]) => [k, between(r)]));
export const anyText = () => {
  const from = 'AAEEIOULTTLSRNMKZHDGWÑ.  ', n = 1 + Math.floor(random() * (random() < .3 ? 40 : 12));
  return Array.from({ length: n }, () => from[Math.floor(random() * from.length)]).join('');
};

/** A cell as plain rectangles: whole, or its stem and its foot when it holds another letter. */
export function parts({ x, y, w, h, hole }) {
  if (!hole) return [{ x, y, w, h }];
  const under = hole.y <= y + 1e-9;
  return [{ x, y, w: hole.x - x, h }, { x: hole.x, y: under ? y + hole.h : y, w: x + w - hole.x, h: h - hole.h }];
}
export const area = rects => rects.reduce((s, r) => s + r.w * r.h, 0);
export const shared = (p, q) => {
  let s = 0;
  for (const a of p) for (const b of q)
    s += Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y));
  return s;
};

/** How much paint moves between two scenes, letter by letter. */
export function distance(a, b) {
  const group = s => { const m = new Map(); for (const c of s.cells) m.set(c.id, [...(m.get(c.id) ?? []), c]); return m; };
  const A = group(a), B = group(b);
  let d = Math.abs(a.height - b.height) + Math.abs(a.gap - b.gap);
  for (const id of new Set([...A.keys(), ...B.keys()])) {
    const p = A.get(id) ?? [], q = B.get(id) ?? [], P = p.flatMap(parts), Q = q.flatMap(parts);
    d += area(P) + area(Q) - 2 * shared(P, Q);
  }
  return d;
}

export function check(scene, letters, label) {
  const { cells, height } = scene;
  for (const c of cells) {
    for (const k of ['x', 'y', 'w', 'h']) assert.ok(Number.isFinite(c[k]), `${label}: ${c.ch}.${k} = ${c[k]}`);
    assert.ok(c.w >= 0 && c.h >= 0, `${label}: bad cell ${c.ch}`);
    for (const r of parts(c)) {
      assert.ok(r.w > -1e-9 && r.h > -1e-9, `${label}: hole larger than ${c.ch}`);
      assert.ok(r.x > -1e-9 && r.y > -1e-9 && r.x + r.w < 1 + 1e-9 && r.y + r.h < height + 1e-9, `${label}: ${c.ch} outside`);
    }
  }
  for (let i = 0; i < cells.length; i++) for (let j = i + 1; j < cells.length; j++)
    assert.ok(shared(parts(cells[i]), parts(cells[j])) < 1e-12, `${label}: ${cells[i].ch} over ${cells[j].ch}`);
  const order = cells.map(c => letters.findIndex(l => l.id === c.id));
  assert.deepEqual(order, [...order].sort((a, b) => a - b), `${label}: reading order`);
  assert.equal(new Set(order).size, letters.filter(l => l.ch !== ' ' && l.presence > .004).length, `${label}: missing letters`);
}

export const mix = (a, b, t) => a + (b - a) * t;
/** Any state on the way from one plan to another, each value at its own moment. */
export function between2(a, b, t = random) {
  const ids = new Set([...a.roles.keys(), ...b.roles.keys()]), zero = { one: 0, two: 0, all: 0, stack: 0, star: 0, loud: 0, sun: 0 };
  return {
    cuts: a.cuts.map((c, i) => mix(c, b.cuts[i], t())), rows: mix(a.rows, b.rows, t()), leads: a.leads.map((x, i) => mix(x, b.leads[i], t())),
    roles: new Map([...ids].map(id => {
      const p = a.roles.get(id) ?? zero, q = b.roles.get(id) ?? zero;
      return [id, Object.fromEntries(Object.keys(zero).map(k => [k, mix(p[k], q[k], t())]))];
    })),
  };
}

/** Plays edits and jumps on the map as they come, and measures the largest change of the picture from frame to frame. */
export function play(events, dt, seconds, checked = true) {
  const text = new Text(), flow = new Flow();
  let v = base, last, top = 0, when = 0, moving = true, e = 0;
  for (let n = 0; n * dt < seconds; n++) {
    while (e < events.length && events[e].at <= n * dt + 1e-9) { const { type, go } = events[e++]; if (type !== undefined) text.set(type); if (go) v = go; }
    const grows = text.step(dt, n === 0);
    moving = flow.step(text.letters, v, dt, n === 0) || grows;
    const s = flow.scene(text.letters, v, GAP);
    if (checked) check(s, text.letters, JSON.stringify(events));
    if (last) { const d = distance(last.s, s) - (v === last.v ? 0 : last.free(v)); if (d > top) { top = d; when = n * dt; } }
    // Tilt, swing and aspect follow the map directly, so what they do at a jump is not the flow's doing.
    last = { s, v, free: to => distance(s, flow.scene(text.letters, to, GAP)) };
  }
  return { top, when, moving, flow, text, v };
}
export const place = () => ({ ...base, rows: random(), lead: random(), nest: random(), stack: random() });
export const story = i => {
  const a = anyText().trim() || 'A', at = Math.floor(random() * a.length), kind = i % 6;
  const b = [a, a.slice(0, at) + 'XL'[i % 2] + a.slice(at), a.slice(0, at) + a.slice(at + 1), a.slice(1), anyText(), a + ' ' + anyText()][kind];
  return [{ at: 0, type: a, go: place() }, { at: .1, type: b, go: place() }, { at: .1 + random() * .3, go: place() }, { at: .5, type: kind % 2 ? a : b, go: place() }];
};

export const inTime = (from, to) => test(`in time: no jump after abrupt changes of text and place, also in mid flight, and it comes to rest (${from} to ${to})`, () => {
  deal(7 + from);
  for (let i = from; i < to; i++) {
    const events = story(i), a = play(events, 1 / 960, .9, false), b = play(events, 1 / 3840, .9, false), label = JSON.stringify(events);
    assert.ok(b.top < .6 * a.top + 1e-3, `${label}: ${a.top} at ${a.when}, then ${b.top} at ${b.when}`);
    const { moving, flow, text, v } = play(events, 1 / 60, 4);
    assert.equal(moving, false, `${label} does not stop`);
    const s = flow.scene(text.letters, v, GAP);
    assert.equal(s.cells.length, text.letters.filter(l => l.ch !== ' ').length, `${label}: rests on a split letter`);
  }
});
