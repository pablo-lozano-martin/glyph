// Gives body to the strokes of letters.ts and paints a scene. Every gap is real geometry and stays transparent, and all the ink of one
// colour is a single path, so overlapping strokes leave no seams. Sizes follow the block, so a large export is the same picture.
import { bend, course, depth, motif, ROUND, shrink, SQUARE } from './motif.ts';
import type { Look, Palette, Rect, Scene, Style } from './types.ts';
import { grain } from './grid.ts';
import { base, FADES } from './magic.ts';
import { between } from './palette.ts';
import type { Manner } from './style.ts';
import { clamp, ease, lerp, shape, type Context, type Disc, type Drawing, type Metrics, type Stroke } from './letters.ts';

/**
 * Polygon whose corners are rounded by `r`.
 * A bend that is `own` to the letter, as in K or D, stays round when the piece goes square.
 */
interface Vertex { x: number; y: number; r: number; own?: boolean }
type Outline = Vertex[];

const { abs, hypot, max, min, sqrt } = Math;

/** What is left of the bends as the piece goes square: a big one would still look soft beside a square motif. */
const supple = (curve: number) => 1 - ease(depth(curve), depth(8), depth(SQUARE));

/** A gap much finer than the hairline of the piece is dirt: skip it, then cross quickly to its real width. */
const crisp = (v: number, hairline: number, fine: number) => { const w = v * ease(v, max(.6 * fine, hairline * .7), max(1.5 * fine, hairline)); return w < max(.5 * fine, hairline * .08) ? 0 : w; };

/** A decision of the letter under this name, on its way to `to`. */
type Near = Context['near'];

/** Outlines of a stroke, all wound the same way. Holes are wound the other way. */
function outline(k: Stroke, m: Metrics, s: Style, all: Stroke[], curve: number, near: Near): Outline[] {
  const { closed = false, widths: W, corners } = k, P = k.points.map(p => [p[0], p[1]] as [number, number]);
  const n = P.length, N = closed ? n : n - 1, bends = closed ? n : n - 2;
  const at = (i: number) => (i + N) % N;
  const D = Array.from({ length: N }, (_, i) => { const a = P[i], b = P[(i + 1) % n], l = hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; });

  // Joints: overlap by a pixel, or stop a hairline short.
  const bury = k.bury ?? 0, length0 = hypot(P[1][0] - P[0][0], P[1][1] - P[0][1]), seam = k.joined ? 0 : m.seam * (n === 2 && k.from === 'butt' && k.to === 'butt' ? near('joint', length0 > max(5 * m.gap, 1.6 * k.widths[0]) ? 1 : 0) : 1);
  const step = lerp(-bury, m.gap, ease(seam, .05, .4)), part = step > 0 ? crisp(step, m.gap * .8, m.fine) : 0, shift = part > 0 ? min(part, length0 / 2) : min(step, 0) - 1;
  if (!closed) {
    if (k.from === 'butt') { P[0][0] += D[0][0] * shift; P[0][1] += D[0][1] * shift; }
    if (k.to === 'butt') { P[n - 1][0] -= D[N - 1][0] * shift; P[n - 1][1] -= D[N - 1][1] * shift; }
  }
  const length = Array.from({ length: N }, (_, i) => { const a = P[i], b = P[(i + 1) % n]; return hypot(b[0] - a[0], b[1] - a[1]); });
  const tip = s.soft * m.gap / 2;

  // Radii. Two corners on one segment divide it by their shares.
  const share = corners.map(c => { const v = typeof c === 'number' ? c : c[0]; return v < 0 ? -v * (1 - s.leaf) : v; });
  const outer: number[] = [], inner: number[] = [], own: boolean[] = [], give = supple(curve);
  for (let i = 0; i < bends; i++) {
    const v = closed ? i : i + 1, a = at(v - 1), b = at(v), wa = W[a], wb = W[b], wide = max(wa, wb), c = corners[i] ?? 0, f = share[i] ?? 0;
    const room = (seg: number, other: number, cross: number) => {
      const o = closed ? (other + n) % n : other, g = o < 0 || o >= bends ? 0 : share[o] ?? 0;
      if (o < 0 || o >= bends) return length[seg] + cross / 2;
      return (length[seg] + cross) * f / (f + g || 1);
    };
    const reach = min(room(a, i - 1, wb), room(b, i + 1, wa), k.reach?.[i] ?? 1e9), sharp = c === 0;
    const keep = typeof c === 'number' ? 0 : c[1] * (c[0] < 0 ? 1 - s.leaf : 1);
    let R = reach * max(s.round * give, keep);
    own.push(keep > 0);
    R = min(R, (typeof k.limit === 'object' ? k.limit[i] : k.limit) ?? R);
    if (k.clear) R = lerp(R, min(R, max(0, k.clear)), m.seam);
    // Only the first bend has a disc in its lap, the rest is a curl.
    const hollow = i ? undefined : k.hollow;
    if (hollow !== undefined) R = min(R, lerp(R, hollow + wide, ease(s.moons, 0, .5)));
    const even = max(0, R - wide * shrink(own[i] ? bend(ROUND) : curve)), tight = lerp(min(even, m.gap / 2), even, s.open * s.open);
    // Next to a joint the inner bend leaves half the way to the fillet.
    const half = !closed && (i === 0 && k.from === 'butt' || i === bends - 1 && k.to === 'butt') ? max(0, min(i === 0 && k.from === 'butt' ? length[a] - wb / 2 : 1e9, i === bends - 1 && k.to === 'butt' ? length[b] - wa / 2 : 1e9)) / 2 : 1e9;
    const free = max(tight, sharp && !closed ? 0 : min(half, s.scoop * m.unit * .24, hollow === undefined ? 1e9 : lerp(1e9, hollow, ease(s.moons, 0, .01))));
    let r = max(min(free, k.mouth?.[i] ?? free), sharp ? 0 : tip, typeof k.counter === 'object' ? k.counter[i] : k.counter ?? 0, (hollow ?? 0) * s.round);
    // Two bends on one side of the counter have to fit in it.
    const side = (seg: number, before: number, after: number, other: number) => {
      const o = closed ? (other + n) % n : other;
      return o < 0 || o >= bends ? 1e9 : max(0, length[seg] - (W[at(before)] + W[at(after)]) / 2) * (k.counter ? .5 : f / (f + (share[o] ?? 0) || 1));
    };
    r = min(r, side(a, v - 2, v, i - 1), side(b, v - 1, v + 1, i + 1));
    inner.push(r);
    // A wide sweep around a tight corner must not eat the wall between them.
    const wall = .9 * min(wa, wb);
    outer.push(min(R, r + wa + wb - wall + sqrt(2 * (wa - wall) * (wb - wall))));
  }
  // A counter goes square with its disc.
  const hugs = typeof k.counter === 'number' && k.counter > m.gap;
  /** The stroke's contour, -1 on its left and 1 on its right. */
  const side = (t: 1 | -1): Outline => P.map((p, i) => {
    const a = closed || i > 0 ? at(i - 1) : -1, b = closed || i < n - 1 ? at(i) : -1;
    let [x, y] = p;
    if (a >= 0) { const z = t * W[a] / 2; x -= D[a][1] * z; y += D[a][0] * z; }
    if (b >= 0) { const z = t * W[b] / 2; x -= D[b][1] * z; y += D[b][0] * z; }
    if (a >= 0 && b >= 0) {
      const turn = D[a][0] * D[b][1] - D[a][1] * D[b][0], q = (1 + t * turn) / 2, c = closed ? i : i - 1, d = q * max(W[a], W[b]), even = max(0, outer[c] - d);
      return { x, y, r: lerp(even, inner[c], q * q * q), own: own[c] && (q > .5 || !hugs) };
    }
    return { x, y, r: 0 };
  });

  const out: Outline[] = [];
  const body = closed ? [side(1), side(-1).reverse()] : [[...side(1), ...side(-1).reverse()]];
  if (!closed) finish(body[0], k, m, s);
  out.push(...body);
  // Fillets where a stroke lands on another. They are gone by the time the joint opens.
  if (!closed && part === 0 && !bury) {
    const round = max(tip, s.scoop * m.unit * .24), r = min(typeof k.limit === 'number' ? k.limit : 1e9, lerp(round, min(round, k.nook ?? round), ease(s.moons, 0, .1)) * (1 - ease(step / m.gap, 0, .5)));
    if (r > .5 * m.fine) for (const end of [0, 1] as const) if ((end ? k.to : k.from) === 'butt') {
      const p = end ? P[n - 1] : P[0], d = end ? D[N - 1] : [-D[0][0], -D[0][1]], half = (end ? W[N - 1] : W[0]) / 2, long = length[end ? N - 1 : 0], bend = end ? bends - 1 : 0;
      // The straight part left by the nearest bend, on its inner side and on its outer one.
      const beside = n > 2 ? W[end ? N - 2 : 1] / 2 : 0, inside = n > 2 ? Math.sign(turn(k.points, bend)) * (end ? 1 : -1) : 0;
      for (const z of [1, -1] as const) { const q = min(r, inside ? z === inside ? long - beside - inner[bend] : long + beside - outer[bend] : long / 2, room(all, k, p, d, half, z, m, z === inside)); if (q > .5 * m.fine) out.push(fillet(p, d, half, q, z)); }
    }
  }
  return out;
}

/** Round and quarter round terminals, on the free ends only. */
function finish(body: Outline, k: Stroke, m: Metrics, s: Style) {
  const n = k.points.length;
  const set = (i: number, r: number) => { body[i].r = max(body[i].r, r); };
  for (const end of [0, 1] as const) {
    const kind = end ? k.to : k.from;
    if (kind === 'butt') continue;
    const w = end ? k.widths[k.widths.length - 1] : k.widths[0], r = end ? n - 1 : 0, l = 2 * n - 1 - r;
    // The outside of the nearest bend is rounded. A straight stroke rounds the corner that looks away from the letter.
    let away = turn(k.points, end ? n - 3 : 0) < 0 ? 1 : 0;
    if (kind === 'twin') away = .5;
    else if (n === 2) {
      const [x, y] = k.points[r], d = (body[r].x - body[l].x) / w * (x - m.w / 2) / m.w + (body[r].y - body[l].y) / w * (y - m.h / 2) / m.h;
      away = ease(d, -.1, .1);
    }
    const least = (k.cap ?? 0) / 2, quarter = max(k.sharp ? 0 : s.crescent, end ? 0 : k.bow ?? 0) * .98;
    set(r, w * max(least, quarter * away));
    set(l, w * max(least, quarter * (1 - away)));
  }
}
const turn = (p: Stroke['points'], i: number) => p.length < 3 ? 0 : (p[i + 1][0] - p[i][0]) * (p[i + 2][1] - p[i + 1][1]) - (p[i + 1][1] - p[i][1]) * (p[i + 2][0] - p[i + 1][0]);

/** Free space beside the end of a stroke: up to the edge of the letter, or half way to the next stroke. */
function room(all: Stroke[], self: Stroke, p: readonly number[], d: readonly number[], half: number, z: 1 | -1, m: Metrics, inside: boolean): number {
  const flat = d[0] !== 0, a = flat ? 1 : 0, across = p[a] + z * (flat ? d[0] : -d[1]) * half, up = z * (flat ? d[0] : -d[1]) > 0, along = p[1 - a] - d[1 - a] * 3;
  let free = up ? (flat ? m.h : m.w) - across : across;
  for (const k of all) for (let i = 0; i < k.widths.length; i++) {
    const s = k.points[i], e = k.points[(i + 1) % k.points.length];
    const lo = min(s[1 - a], e[1 - a]) - along, hi = max(s[1 - a], e[1 - a]) - along, w = k.widths[i];
    if (abs(s[a] - e[a]) > .01 || (k === self && abs(s[a] - p[a]) < .01) || lo > w || hi < -w) continue;
    const edge = up ? s[a] - w / 2 - across : across - s[a] - w / 2;
    // Where two bars share a place, each rounds only the side it bends to.
    if (edge > -half || !inside && lo <= 0 && hi >= 0 && edge > -2 * half - 1) free = min(free, max(0, edge / 2));
  }
  return free;
}

/** Concave corner between a stroke that ends at p, heading d, and the one it lands on. p is a pixel inside the latter. */
function fillet(p: readonly [number, number], d: readonly number[], half: number, r: number, z: 1 | -1): Outline {
  const at = (a: number, b: number, q = 0): Vertex => ({ x: p[0] + d[0] * a - d[1] * b * z, y: p[1] + d[1] * a + d[0] * b * z, r: q });
  const o = [at(.5, half - .5), at(.5, half + r), at(-1, half + r), at(-1, half, r), at(-1 - r, half), at(-1 - r, half - .5)];
  return z > 0 ? o.reverse() : o;
}

/** Radii that fit: two bends that want more than the side between them share it. */
function radii(o: Outline, curve: number, closed = true): number[] {
  const n = o.length, give = supple(curve), r = o.map(v => v.own ? v.r : v.r * give);
  for (let i = 0; i < (closed ? n : n - 1); i++) {
    const a = o[i], j = (i + 1) % n, b = o[j], sum = a.r + b.r, l = hypot(a.x - b.x, a.y - b.y);
    if (sum > l) { r[i] = min(r[i], a.r * l / sum); r[j] = min(r[j], b.r * l / sum); }
  }
  return r;
}

/** Every bend of the piece is drawn here. */
function trace(c: CanvasRenderingContext2D, o: Outline, curve: number, fine: number) {
  const n = o.length, r = radii(o, curve), a = o[n - 1], b = o[0];
  const x = (a.x + b.x) / 2, y = (a.y + b.y) / 2;
  c.moveTo(x, y);
  for (let i = 0; i < n; i++) {
    const v = o[i], u = o[(i + n - 1) % n], w = o[(i + 1) % n], q = r[i];
    if (q <= .001) { c.lineTo(v.x, v.y); continue; }
    const l = hypot(v.x - u.x, v.y - u.y), m = hypot(w.x - v.x, w.y - v.y), dx = (v.x - u.x) / l * q, dy = (v.y - u.y) / l * q, ex = (w.x - v.x) / m * q, ey = (w.y - v.y) / m * q;
    // An even number of steps, so that one falls on the diagonal.
    const way = course(v.own ? bend(ROUND) : curve, 2 * clamp(Math.ceil(1.1 * sqrt(q / fine)), 3, 30));
    for (let j = 0; j < way.length; j += 2) { const f = 1 - way[j], s = 1 - way[j + 1]; c.lineTo(v.x - dx * s + ex * f, v.y - dy * s + ey * f); }
  }
  // Not closePath, which in Chrome costs more the longer the path already is.
  c.lineTo(x, y);
}

/** The end of a stroke that may fade away: where it is, the way out and how much of the stroke goes. */
interface Tip { x: number; y: number; dx: number; dy: number; wide: number; long: number }

/** The ends of a letter that look good fading, all alike. A letter that is not `chosen` lets go of its own. */
function tips({ strokes, metrics: m }: Drawing, ch: string, chosen: boolean, near: Near): Tip[] {
  const sides = FADES[base(ch)], out: (Tip & { on: number })[] = [];
  if (!sides) return out;
  strokes.forEach((k, i) => {
    if (k.closed) return;
    const n = k.points.length;
    for (const end of [0, 1] as const) {
      if ((end ? k.to : k.from) !== 'free') continue;
      const [x, y] = k.points[end ? n - 1 : 0], [u, v] = k.points[end ? n - 2 : 1], l = hypot(x - u, y - v) || 1, wide = k.widths[end ? n - 2 : 0], dx = (x - u) / l, dy = (y - v) / l;
      if (abs(dy) > .01 || !sides.includes(dx > 0 ? 'right' : 'left')) continue;
      const both = n === 2 && k.from === k.to, free = both ? l * .45 : l - (n > 2 ? k.widths[end ? n - 3 : 1] / 2 : 0);
      out.push({ x, y, dx, dy, wide, long: min(free * .85, max(wide * 1.6, m.unit * .4)), on: near(`tip ${i} ${end}`, chosen ? 1 : 0) });
    }
  });
  const long = min(...out.map(t => t.long));
  return out.map(t => ({ ...t, long: long * t.on })).filter(t => t.long > m.fine);
}

/** Rubs the ends out. What was under them stays transparent. */
function fade(c: CanvasRenderingContext2D, list: Tip[], amount: number, margin: number) {
  const before = c.globalCompositeOperation;
  c.globalCompositeOperation = 'destination-out';
  for (const { x, y, dx, dy, wide, long } of list) {
    const l = long * amount, half = wide / 2 + margin, g = c.createLinearGradient(x - dx * l, y - dy * l, x, y);
    for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, `rgba(0,0,0,${ease(i / 8, 0, .94).toFixed(3)})`);
    c.fillStyle = g;
    c.beginPath();
    const at = (a: number, b: number) => [x + dx * a - dy * b, y + dy * a + dx * b] as const;
    c.moveTo(...at(-l, -half)); c.lineTo(...at(margin, -half)); c.lineTo(...at(margin, half)); c.lineTo(...at(-l, half)); c.closePath();
    c.fill();
  }
  c.globalCompositeOperation = before;
}

export function draw(ctx: CanvasRenderingContext2D, scene: Scene, box: Rect, manner: Manner, palette: Palette, look: Look): void {
  const S = box.w, fine = S / 1000, inks: Outline[] = [], discs = new Map<string, Disc[]>(), curve = bend(look.corner), ends: Tip[] = [];
  const add = <T>(map: Map<string, T[]>, key: string, items: T[]) => { const l = map.get(key); if (l) l.push(...items); else map.set(key, [...items]); };
  const unit = grain(scene.cells) * S, gap = scene.gap * S;

  // A letter on its way to another row is in two cells. The larger one decides.
  const largest = new Map<number, number>();
  for (const { id, w, h } of scene.cells) largest.set(id, max(largest.get(id) ?? 0, w * h));

  for (const c of scene.cells) {
    const x = box.x + c.x * S, y = box.y + c.y * S, w = c.w * S, h = c.h * S;
    if (w < .3 * fine || h < .3 * fine) continue;
    const from = manner.of(c.id), own: Style = { ...from, moons: from.moons * look.discs, eyes: from.eyes * look.discs }, decides = c.w * c.h === largest.get(c.id), near: Near = (key, to) => manner.near(c.id, key, decides ? to : undefined);
    // An O that is a full disc: it opens from the middle until it covers the letter, which is round by then.
    const sun = clamp(c.sun ?? 0);
    if (sun > 0) { own.round = lerp(own.round, 1, sun); own.leaf *= 1 - sun; add(discs, palette.accent, [{ x: x + w / 2, y: y + h / 2, r: min(w, h) / 2 * sun }]); }
    if (sun > .995) continue;
    const cx: Context = { gap, unit, fine, near, fit: c.fit, square: look.corner > 4 };
    if (c.hole) cx.hole = { x: c.hole.x * S - c.x * S, y: c.hole.y * S - c.y * S, w: c.hole.w * S, h: c.hole.h * S };
    shape(c.ch, w, h, own, cx).forEach((drawing, part) => {
      const { y: dy, strokes, discs: moons, metrics: m, style: s } = drawing;
      const move = (o: Outline) => { for (const v of o) { v.x += x; v.y += y + dy; } return o; };
      strokes.forEach((k, i) => inks.push(...outline(k, m, s, strokes, curve, (key, to) => near(`${key} ${part} ${i}`, to)).map(move)));
      add(discs, palette.accent, moons.map(d => ({ x: d.x + x, y: d.y + y + dy, r: d.r })));
      if (look.fade > 0) ends.push(...tips(drawing, c.ch, !!scene.fading?.has(c.id), (key, to) => near(`${key} ${part}`, to)).map(t => ({ ...t, x: t.x + x, y: t.y + y + dy })));
    });
  }

  // Motifs outside the letters, each in its colour of the row.
  const hues = palette.row, mixed = new Map<number, string>();
  const hue = (t: number) => { const i = clamp(t) * (hues.length - 1), k = Math.floor(i); return between(hues[k], hues[min(k + 1, hues.length - 1)], i - k); };
  for (const { x, y, r, t } of scene.marks) {
    if (!mixed.has(t)) mixed.set(t, hue(t));
    if (r * S > .5 * fine) add(discs, mixed.get(t)!, [{ x: box.x + x * S, y: box.y + y * S, r: r * S }]);
  }

  const fill = (color: string): string | CanvasGradient => {
    if (palette.flow <= .002) return color;
    const g = ctx.createLinearGradient(box.x, box.y + box.h, box.x + box.w, box.y);
    for (const [at, stop] of palette.stops) g.addColorStop(clamp(at), between(color, stop, palette.flow));
    return g;
  };
  if (inks.length) { ctx.beginPath(); for (const o of inks) trace(ctx, o, curve, fine); ctx.fillStyle = fill(palette.ink); ctx.fill(); }
  if (ends.length) fade(ctx, ends, look.fade, gap * .4);
  for (const [color, list] of discs) { ctx.beginPath(); for (const { x, y, r } of list) motif(ctx, x, y, r, look.corner); ctx.fillStyle = color; ctx.fill(); }
}
