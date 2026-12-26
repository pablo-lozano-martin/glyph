// Every letter is a few orthogonal strokes with bends, stretched into its cell. No outlines here, only where strokes run,
// how wide they are and which corners turn. draw.ts gives them body.
import type { Rect, Style } from './types.ts';

export type Point = readonly [number, number];
/** Share of a corner in the available length, and the least roundness it keeps in square styles. */
type Corner = number | readonly [share: number, keep: number];
/** `free` ends at an edge or in the air, `twin` too but on top of another stroke's end, `butt` against another stroke and may part from it by a hairline. */
type End = 'free' | 'twin' | 'butt';

export interface Stroke {
  points: Point[];
  widths: number[];
  corners: Corner[];
  from: End;
  to: End;
  closed?: boolean;
  /** Ceiling for the outer radius, of all bends or of each. */
  limit?: number | number[];
  /** Ceiling for the room of each bend, before the style takes its share. */
  reach?: number[];
  /** Radius of the counter when it hugs a disc, or of each of its corners, whatever the style. */
  counter?: number | number[];
  /** Ceiling for the extra round of each inner bend, half the opening it looks at. */
  mouth?: number[];
  /** 1 rounds the outside of the first end, as if it began to turn. */
  bow?: number;
  /** Radius of the hollow inside an open bend, as in L or J. */
  hollow?: number;
  /** Ceiling for the fillets of a joint that has a disc in its corner. */
  nook?: number;
  /** Ceiling for the outer radius once joints part, so that whatever lands on this stroke lands on a straight. */
  clear?: number;
  /** How deep a joint reaches into the other stroke while merged. */
  bury?: number;
  /** Least roundness of the free ends, whatever the style. */
  cap?: number;
  /** Its joints never part, whatever the style. */
  joined?: boolean;
  /** Free ends stay square, whatever the style. */
  sharp?: boolean;
}

export interface Disc { x: number; y: number; r: number }

/** A letter, or its accent, placed at `y` inside the cell. */
export interface Drawing { y: number; strokes: Stroke[]; discs: Disc[]; metrics: Metrics; style: Style }

export interface Metrics {
  /** Size against which thickness is measured. */ unit: number;
  gap: number;
  /** A thousandth of the block. Anything thinner is not drawn. */ fine: number;
  /** 0 merged joints, 1 joints parted by a hairline. */ seam: number;
  w: number; h: number;
}

export interface Context {
  gap: number; unit: number; fine: number; hole?: Rect;
  /** Share of its stems and of its bars that a letter keeps, to match the others of its height. */ fit?: readonly [stem: number, bar: number];
  /** Motifs are square, or on their way. */ square: boolean;
  /** Something the letter has or has not depending on its size: gives back how far it is on its way to `to`, which is where it rests. */
  near: (key: string, to: number) => number;
}

export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
/** Smooth step from 0 at `a` to 1 at `b`. */
export const ease = (v: number, a = 0, b = 1) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const { min, max, sqrt } = Math;
/** The widest bend that begins at 0 and still has a stem `v` thick covering its own straight course at `y`, so that a bar can land there. */
const arc = (y: number, v: number) => { const a = max(0, y), b = v * .6; return a + b + sqrt(2 * a * b); };

type Options = Partial<Pick<Stroke, 'from' | 'to' | 'closed' | 'limit' | 'reach' | 'counter' | 'mouth' | 'bow' | 'hollow' | 'nook' | 'clear' | 'bury' | 'cap' | 'joined' | 'sharp'>>;

const body = (s: Style) => max(1 - s.open, s.heft, ease(s.weight * max(s.bar, s.stem), .2, .28));
/** The stem and the foot of an L (or the bar of a T) that holds a neighbour, given the room for them: in a light piece massive ones would stick out. */
export const lap = (s: Style, h: number, unit: number, stem: number, foot: number): [stem: number, foot: number] => {
  const T = s.weight * sqrt(h * unit), light = 1 - body(s);
  return [lerp(stem, min(stem, T * s.stem), light), lerp(foot, min(foot, T * s.bar * 1.15), light)];
};

/** Letters with other than two stems and three bars side by side. */
const COUNT: Record<string, readonly [stems: number, bars: number]> = {
  B: [2, 4], C: [2, 2], D: [2, 2], J: [2, 2], K: [2, 4], L: [2, 2], M: [3, 2], N: [3, 2.4], O: [2, 2], Q: [2, 2], R: [2, 4], T: [2, 2], U: [2, 2.4], V: [2, 2.4], W: [3, 2], X: [2, 4],
  0: [2, 2], 1: [1, 4], 3: [2, 4], 7: [2, 2], 8: [2, 4], '&': [2, 4],
};
const STEMS = .76, BARS = .78;
/** The thickest stem and bar that fit in a letter `w` wide and `h` tall. */
export const room = (ch: string, w: number, h: number): [stem: number, bar: number] => { const [n, b] = COUNT[ch] ?? [2, 3]; return [w * STEMS / n, h * BARS / b]; };

class Pen {
  readonly strokes: Stroke[] = [];
  readonly discs: Disc[] = [];
  readonly m: Metrics;
  readonly w: number;
  readonly h: number;
  readonly s: Style;
  readonly cx: Context;
  readonly open: number;
  readonly waist: number;
  private readonly bar: number;
  private readonly stem: number;
  private asked = 0;

  constructor(w: number, h: number, s: Style, cx: Context) {
    this.w = w; this.h = h; this.s = s; this.cx = cx;
    const unit = sqrt(h * cx.unit), gap = min(cx.gap, w * .16, h * .1);
    const T = s.weight * unit, [stem, bar] = cx.fit ?? [1, 1];
    this.m = { unit, gap, w, h, fine: cx.fine, seam: s.seam };
    this.open = s.open;
    this.waist = clamp(s.waist, -1, 1);
    this.bar = T * s.bar * bar;
    this.stem = T * s.stem * stem;
  }

  /** Width of one of `n` stems and `b` bars side by side. */
  grid(n: number, b: number): [number, number] {
    const { w, h, m } = this;
    const stem = this.fit((w - (n - 1) * m.gap) / n, min(this.stem, w * STEMS / n));
    const bar = this.fit((h - (b - 1) * m.gap) / b, min(this.bar, h * BARS / b));
    return [stem, bar];
  }
  /** A single stem that takes `f` of the cell when solid. */
  one(f: number, w = this.w) { return this.heavy(lerp(f * w, min(this.stem, w * STEMS / 2), this.open), w); }
  /** The far side of a bowl. */
  side(f = .31) { return lerp(f * this.w, min(this.stem, this.w * STEMS / 2), this.open); }
  /** The first stem and the last one, and the opening between them. In styles of extreme contrast one of them is massive. */
  pair(v: number): [number, number] {
    const big = this.heavy(v), p = lerp(big, v, this.s.far), q = lerp(v, big, this.s.far), more = this.close(this.w - p - q) / (p + q);
    return [p + p * more, q + q * more];
  }
  /** The same for a stem and the far side of its bowl. */
  bowl(f: number, g = .31): [number, number] {
    const v = lerp(f * this.w, min(this.stem, this.w * STEMS / 2), this.open), a = this.side(g), p = lerp(this.heavy(v), v, this.s.far), q = lerp(a, this.heavy(a), this.s.far);
    return [p + this.close(this.w - p - q), q];
  }
  /** Three stems. A repeated letter leans on its first one. */
  three(v: number): [number, number, number] {
    const { w, s, m } = this, big = this.heavy(v, w, .34), p0 = lerp(big, v, s.far), z = lerp(v, big, s.far), p = lerp(p0, max(p0, w * .42), s.again * (1 - s.heft) * (1 - m.seam));
    const c = min(v, lerp(w - p - z - 2 * m.gap, max(v * .5, (w - p - z) / 2 - m.gap), s.open)), more = 2 * this.close((w - p - c - z) / 2) / (p + c + z);
    return [p + p * more, c + c * more, z + z * more];
  }
  /** Black inside a letter is the line of the piece, always as wide as the gap between letters, or clearly a void. Gives what the ink around an opening has to take.
   * Openings that are a pair go together: `least` is the smallest of them. */
  close(space: number, smallest = space) {
    const { gap } = this.m, least = VOID * gap, open = this.cx.near(`void ${this.asked++}`, smallest >= least * .97 ? 1 : 0);
    return (space - lerp(gap, max(space, least), open));
  }
  beam(f: number) { return this.fit(f * this.h, min(this.bar, this.h * .3)); }
  /** A massive stem in styles of extreme contrast. */
  heavy(v: number, w = this.w, most = .46) { return lerp(v, max(v, min(w * most, this.h * .6)), this.s.heft); }
  fit(solid: number, thin: number) { return lerp(solid, min(solid, thin), this.open); }

  /** Fillet where a bar meets a stem beside an opening of this size. */
  nick(space: number) { return min(max(0, space) / 2, max(this.s.soft * this.m.gap / 2, this.s.scoop * this.m.unit * .24)); }

  /** Three bars of about `t`: the first, the middle one and its centre, the last, and the two openings. */
  bars(t: number, lean = .7, at = this.mid(t, lean)) {
    const p = at - t * 1.5, q = this.h - at - t * 1.5, over = this.close(p, min(p, q)), under = this.close(q, min(p, q)), a = t + over / 2, b = t + (over + under) / 2, c = t + under / 2, up = at - t * 1.5 - over, y = a + up + b / 2;
    return { a, b, c, y, up, low: this.h - c - y - b / 2 };
  }
  /** Centre of the middle bar of a three bar letter. */
  mid(t: number, lean = .7) { const most = max(0, (this.h - 3 * t) / 2 - this.m.gap) * lean; return this.h / 2 + clamp(this.waist * this.h * .1, -most, most); }
  /** Where the bowl of a P, the arm of an F and the bar of an A end: letters in a row agree on it. */
  belt(t: number) { const { h, s } = this; return h * lerp(.61, max(lerp(.65, .58, s.moons), min(.67, 2 * t / h + .12)) + this.waist * .06, this.open); }
  /** Two bends share a bar, or part by a hairline. */
  lap(t: number) { return lerp(max(1, t * .5 * max(this.open, .2)), -this.m.gap / 2, ease(this.s.seam, .05, .4)); }
  /** The same where two bends of radius `r` meet at the side of the letter. They share little enough to leave a deep notch, never a nick. */
  notch(r: number, t: number) {
    const deep = min(3.4 * this.m.gap, r * .7), q = this.lap(t);
    return max(min(q, 1), min(q, r - sqrt(deep * (2 * r - deep))));
  }

  /** Bar of a bowl `h` tall: closes it to a slit when solid. `other` is the bowl it goes with. */
  half(h: number, t: number, other = h) { const bar = (h: number) => { const v = (h - this.m.gap) / 2; return lerp(v, min(v, t), this.open); }, b = bar(h); return b + this.close(h - 2 * b, min(h - 2 * b, other - 2 * bar(other))) / 2; }

  /** Size of the bite taken out of a solid L, J, T, F, 7. */
  bite(w = this.w) { return lerp(.46, .62, this.s.moons) * min(w, this.h); }
  leg(solid: number, w = this.w) { return this.heavy(this.fit(clamp(w - this.bite(w), w * .4, w * solid), min(this.stem, w * STEMS / 2)), w); }
  foot(solid: number) { const { h } = this, D = lerp(max(this.bite(), h * .56), this.bite(), this.s.moons); return this.fit(clamp(h - D, h * .3, h * solid), min(this.bar, h * .4)); }

  /** An L or T with a neighbour in its lap: the width it keeps for itself, and how far the neighbour has moved in. */
  host() { const H = this.cx.hole, zone = H ? min(H.x, this.w) : this.w; return { zone, near: H && zone > 0 ? ease(H.w / zone, 0, .7) : 0 }; }
  /** 0 where every stroke weighs the same and is light, 1 where mass may gather. */
  get body() { return body(this.s); }
  get floor() { const H = this.cx.hole; return H ? H.y + H.h : this.h; }
  post(v: number) { return min(v, this.heavy(this.fit(v, this.stem), v)); }

  put(points: Point[], widths: number[], corners: Corner[] = [], o: Options = {}) { this.strokes.push({ from: 'free', to: 'free', ...o, points, widths, corners }); }

  /** A disc too small to look meant is not there at all, and nothing makes room for it. */
  meant(key: string, r: number, fits = true) { return this.cx.near(key, fits && r > max(this.m.unit * .16, this.cx.unit * .13, this.cx.fine * 28) ? 1 : 0); }
  /** What the walls take of a counter `space` long and `across` wide so that it hugs its disc. */
  hug(space: number, across: number) { return this.cx.square ? 0 : this.body * this.s.eyes * this.meant(`hug ${this.asked++}`, min(space, across) / 2 - this.m.gap) * max(0, space - across); }
  /** The same for a hollow in the outline. */
  fill(space: number, across: number) { return this.body * this.s.moons * this.meant(`fill ${this.asked++}`, (min(space, across) - this.m.gap) / 2) * max(0, space - across); }
  /** `amount` is how far the style wants it. Its size alone decides whether it is there. */
  disc(x: number, y: number, r: number, amount: number, fits = true) { r *= amount * this.meant(`disc ${this.asked++}`, r, fits); if (r > .5 * this.m.fine) this.discs.push({ x, y, r }); }
  /** Disc in an open corner of the silhouette. sx, sy: 1 when it leans to the right, to the bottom. */
  moon(x0: number, y0: number, x1: number, y1: number, sx: number, sy: number, fits = true) {
    const { gap: g } = this.m, r = max(0, min(x1 - x0, y1 - y0) - g) / 2;
    const x = sx ? x1 - (x1 > this.w - 1 ? 0 : g) - r : x0 + (x0 < 1 ? 0 : g) + r, y = sy ? y1 - (y1 > this.h - 1 ? 0 : g) - r : y0 + (y0 < 1 ? 0 : g) + r;
    this.disc(x, y, r, this.s.moons, fits);
  }
  /** A disc in a counter, if it fills it. A square there would only look like a frame. */
  eye(x0: number, y0: number, x1: number, y1: number) { const w = x1 - x0, h = y1 - y0; this.disc((x0 + x1) / 2, (y0 + y1) / 2, max(0, min(w, h) / 2 - this.m.gap), this.s.eyes, !this.cx.square && max(w, h) < 1.2 * min(w, h)); }

  /** Counter of a round letter. A line when solid, standing or lying as the letter does. It never takes a disc: a circle in a circle is a target. */
  counter(w: number, h: number): [w: number, h: number] {
    const { gap } = this.m, lying = this.cx.near('lying', w > 1.2 * h ? 1 : 0);
    const a = lerp(gap, max(w * .3, w - h * .9), lying), b = lerp(max(h * .4, h - w * 1.1), gap, lying), [v, t] = this.grid(2, 2);
    // Heavy bars would leave a slit lying across an upright letter, which reads as a minus sign: they give way to a hole.
    const slit = this.cx.near('slit', h > w && h - 2 * t < VOID * gap && w - 2 * v > VOID * gap ? 1 : 0);
    const W0 = lerp(a, max(w - 2 * v, gap), this.open), H0 = lerp(b, max(h - 2 * t, gap, slit * max(h * .36, VOID * gap)), this.open);
    return [W0 - this.close(W0), H0 - this.close(H0)];
  }
  ring(corners: Corner[], [W, H] = this.counter(this.w, this.h)) {
    const { w, h } = this, t = (h - H) / 2, free = w - W, big = lerp(free / 2, max(free / 2, min(free * .82, w * .46, h * .6)), this.s.heft), v = lerp(big, free - big, this.s.far), u = free - v;
    this.put([[v / 2, t / 2], [w - u / 2, t / 2], [w - u / 2, h - t / 2], [v / 2, h - t / 2]], [t, u, t, v], corners, { closed: true });
    return [v, t, v + W, t + H] as const;
  }
  /** A dot in the ink of the letter: round, or square where the style is square. */
  dot(x: number, y: number, r: number) { this.put([[x, y - r], [x, y + r]], [2 * r], [], { cap: this.s.round }); }
}

/** The narrowest void, in gaps. */
const VOID = 3;
/** A bend that is round in square styles too. */
const ROUND: Corner = [1, 1];
const BOTH: Options = { from: 'butt', to: 'butt' }, START: Options = { from: 'butt' }, STOP: Options = { to: 'butt' };

/** M, and W upside down. Two arches meet in a cusp while joints are merged, and become one arch with a stem when they part. */
function arches(k: Pen, up: boolean) {
  const { w, h, s, m } = k, [v0, t] = k.grid(3, 2), [p, v, z] = k.three(v0), c = (p + w - z) / 2, y = (a: number) => up ? a : h - a;
  const cusp = s.cusp * (1 - ease(m.seam, 0, .08)), air = max(0, w - p - v - z) / 4, sides: Options = { limit: w / 2, clear: (w - v) / 2 - m.gap, mouth: [air, air] };
  // The outer bends of two arches have the room they would have in one.
  const span = w - (p + z) / 2, far = up ? 1 : 1 - s.leaf;
  if (cusp > 0) {
    k.put([[p / 2, y(h)], [p / 2, y(t / 2)], [c, y(t / 2)], [c, y(h)]], [p, t, v], [1, cusp], { ...sides, to: 'twin', reach: [(span + p) / (1 + far), w] });
    k.put([[c, y(h)], [c, y(t / 2)], [w - z / 2, y(t / 2)], [w - z / 2, y(h)]], [v, t, z], [cusp, up ? 1 : -1], { ...sides, from: 'twin', reach: [w, (span + z) * far / (1 + far)] });
  } else {
    k.put([[p / 2, y(h)], [p / 2, y(t / 2)], [w - z / 2, y(t / 2)], [w - z / 2, y(h)]], [p, t, z], [1, up ? 1 : -1], sides);
    k.put([[c, y(t)], [c, y(h)]], [v], [], { ...START, joined: true });
  }
}

const LETTERS: Record<string, (k: Pen) => void> = {
  A(k) {
    const { w, h, m } = k, [v0, t] = k.grid(2, 3), [p0, q0] = k.pair(v0), bar = lerp(h * .2, t, k.open), top0 = lerp(h * .3, t, k.open);
    const y = max(top0 + m.gap + bar / 2, k.belt(t) - bar / 2), top = top0 + k.close(y - bar / 2 - top0), air = y - bar / 2 - top;
    const more = k.hug(w - p0 - q0, air), p = p0 + more * p0 / (p0 + q0), q = q0 + more * q0 / (p0 + q0), eye = max(0, min(w - p - q, air) / 2);
    k.put([[p / 2, h], [p / 2, top / 2], [w - q / 2, top / 2], [w - q / 2, h]], [p, top, q], [1, -1], { limit: min(arc(y - bar / 2 - k.nick(air), min(p, q)), lerp(w + h, max(min(p, q), top) + eye, k.s.eyes * k.open)), clear: y - bar / 2, mouth: [air / 2, air / 2] });
    k.put([[p, y], [w - q, y]], [bar], [], BOTH);
    k.eye(p, top, w - q, y - bar / 2);
  },
  B(k) {
    const { w, h } = k, [, t] = k.grid(2, 4), [v0, a] = k.bowl(.33), m = h * .5 + k.waist * h * .1, q = k.notch(min(w * .6, m / 2, (h - m) / 2), t), up = k.half(m + q, t, h - m + q), low = k.half(h - m + q, t, m + q), v = v0 + k.hug(w - v0 - a, min(m + q - 2 * up, h - m + q - 2 * low));
    k.put([[v, up / 2], [w - a / 2, up / 2], [w - a / 2, m + q - up / 2], [v, m + q - up / 2]], [up, a, up], [1, ROUND], BOTH);
    k.put([[v, m - q + low / 2], [w - a / 2, m - q + low / 2], [w - a / 2, h - low / 2], [v, h - low / 2]], [low, a, low], [ROUND, 1], BOTH);
    k.put([[v / 2, 0], [v / 2, h]], [v]);
    k.eye(v, up, w - a, m + q - up); k.eye(v, m - q + low, w - a, h - low);
  },
  C(k) {
    const { w, h, m } = k, [, thin] = k.grid(2, 2), v0 = k.one(.32), D = max(h * .3, min(h - 2 * k.s.weight * m.unit, w - v0 + m.gap)), t0 = lerp(thin, min(thin, (h - D) / 2), k.s.eyes * k.meant('mouth', D / 2 - m.gap) * (1 - k.open));
    const t1 = t0 + k.close(h - 2 * t0) / 2, t = t1 + k.hug(h - 2 * t1, w - v0 + m.gap) / 2, mouth = h - 2 * t, v = v0 + k.hug(w - v0 + m.gap, mouth), r = min(w - v - m.gap, mouth - 2 * m.gap) / 2;
    k.put([[w, t / 2], [v / 2, t / 2], [v / 2, h - t / 2], [w, h - t / 2]], [t, v, t], [1, -1], { counter: k.s.eyes * mouth / 2 });
    k.disc(w - r, h / 2, r, k.s.eyes, max(w - v + m.gap, mouth) < 2.4 * (r + m.gap));
  },
  D(k) { k.ring([0, [1, .55], [-1, .55], 0]); },
  E(k) {
    const { w, h } = k, [, t] = k.grid(1.4, 3), v = k.one(.3), { a, b, c, y, up, low } = k.bars(t), end = lerp(w, w * .88, ease(k.open, .4, 1));
    k.put([[v, y], [end, y]], [b], [], START);
    k.put([[w, a / 2], [v / 2, a / 2], [v / 2, h - c / 2], [w, h - c / 2]], [a, v, c], [1, -1], { clear: min(y, h - y) - b / 2, mouth: [up / 2, low / 2] });
  },
  F(k) {
    const { w, h } = k, [, t3] = k.grid(1.4, 3), v0 = k.leg(.5), low = k.belt(t3), t = k.half(low, t3), y = low - t / 2, v = min(v0 + k.fill(w - v0, h - low), max(v0, w * .55));
    k.put([[v, y], [lerp(w, max(w * .88, v + w * .1), ease(k.open, .4, 1)), y]], [t], [], { ...START, nook: min(w - v, h - low) / 2 });
    k.put([[w, t / 2], [v / 2, t / 2], [v / 2, h]], [t, v], [1], { limit: arc(y - t / 2 - k.nick(y - t * 1.5), v), clear: y - t / 2, mouth: [(y - t * 1.5) / 2] });
    k.moon(v, low, w, h, 0, 1);
  },
  G(k) {
    // The round of the counter ends before the bar, so its channel never closes.
    const { w, h, m } = k, [, t] = k.grid(2, 3), [p, v] = k.bowl(.32), { a, b, c, y, up, low } = k.bars(t, .5), x = min(w - v, lerp(p + m.gap, max(w * .5, p + m.gap), k.open));
    k.put([[w, a / 2], [p / 2, a / 2], [p / 2, h - c / 2], [w - v / 2, h - c / 2], [w - v / 2, y], [x - k.close(x - p), y]], [a, p, c, v, b], [1, -1, 1, 0], { mouth: [up * .9, low * .9, low * .9, low * .9] });
  },
  H(k) {
    const { w, h, m } = k, [v] = k.grid(2, 3), [p0, q0] = k.pair(v), t0 = k.beam(.28), y = h / 2 + k.waist * h * .1, tall = max(y, h - y) - t0 / 2;
    // Discs want a hollow as wide as tall: the stems give or take what they can, the bar the rest.
    const on = k.s.moons * k.meant('hollow', (min(tall, w - 2 * v) - m.gap) / 2), room = w - p0 - q0, span = lerp(room, clamp(room, min(tall, w - 2 * v), tall + m.gap), on), k0 = (w - span) / (p0 + q0), low = min(v, w * .2), p = clamp(p0 * k0, low, w - span - low), q = w - span - p;
    const t = lerp(t0, max(t0, min(h * .5, 2 * (max(y, h - y) - span + m.gap))), on);
    k.put([[p, y], [w - q, y]], [t], [], { ...BOTH, nook: span / 2 });
    k.put([[p / 2, 0], [p / 2, h]], [p]); k.put([[w - q / 2, 0], [w - q / 2, h]], [q]);
    pocket(k, p, 0, w - q, y - t / 2); pocket(k, p, y + t / 2, w - q, h);
  },
  I(k) {
    const { w, h } = k, { gap: g } = k.m, [v0, t] = k.grid(1, 3), thin = min(w, v0), side = (w - thin) / 2;
    // A wide thin stem gets serifs, any other fills the cell.
    const serif = side * k.cx.near('serif', k.open > .65 && w > 2 * thin && side > 2 * g ? 1 : 0), v = w - 2 * serif, full = min(w / 2, h * .3), moon = k.s.moons * k.meant('head', full, !k.cx.square) * ease(v / w, .8, 1), r = full * moon, y = 2 * r + g * ease(moon, 0, .3);
    k.put([[w / 2, y], [w / 2, h]], [v], [], { sharp: true }); // round ends would make it an O
    if (serif > .5 * k.m.fine) for (const at of [y + t / 2, h - t / 2]) { k.put([[0, at], [serif, at]], [t], [], STOP); k.put([[w - serif, at], [w, at]], [t], [], START); }
    k.disc(w / 2, r, r, moon ? 1 : 0);
  },
  J(k) {
    const { w, h } = k, v0 = k.leg(.55), t = k.foot(.42), v = v0 + k.fill(w - v0, h - t);
    k.put([[w - v / 2, 0], [w - v / 2, h - t / 2], [0, h - t / 2]], [v, t], [1], { hollow: min(w - v, h - t) / 2 });
    k.moon(0, 0, w - v, h - t, 1, 1);
  },
  K(k) {
    const { w, h } = k, [v0, t] = k.grid(2, 4), [p, v] = k.pair(v0), m = h / 2 + k.waist * h * .1, q = k.lap(t);
    k.put([[w - v / 2, 0], [w - v / 2, m + q - t / 2], [p, m + q - t / 2]], [v, t], [[1, .75]], STOP);
    k.put([[w - v / 2, h], [w - v / 2, m - q + t / 2], [p, m - q + t / 2]], [v, t], [[1, .75]], STOP);
    k.put([[p / 2, 0], [p / 2, h]], [p]);
  },
  L(k) {
    const { w, h } = k, { zone, near } = k.host();
    const t = lerp(k.foot(.4), h - k.floor, near), v0 = k.leg(.5, zone), v = lerp(v0 + k.fill(zone - v0, h - t), zone, near);
    k.put([[v / 2, 0], [v / 2, h - t / 2], [w, h - t / 2]], [v, t], [1], { limit: lerp(w + h, max(v, t) + k.m.gap, near), hollow: max(0, min(zone - v, h - t) / 2), mouth: [lerp(w + h, k.m.gap, near)] });
    k.moon(v, 0, zone, h - t, 0, 1);
  },
  M(k) { arches(k, true); },
  N(k) {
    const { w, h } = k, [v, t] = k.grid(3, 2.4), [p, m, q] = k.three(v), c = (p + w - q) / 2;
    k.put([[p / 2, h], [p / 2, t / 2], [c, t / 2], [c, h - t / 2], [w - q / 2, h - t / 2], [w - q / 2, 0]], [p, t, m, t, q], [1, -1, -1, 1]);
  },
  O(k) { k.ring([1, -1, 1, -1]); },
  P(k) {
    const { w, h } = k, [, t3] = k.grid(2, 3), [v0, a] = k.bowl(.4), y = k.belt(t3), t = k.half(y, t3), v = min(v0 + max(k.hug(w - v0 - a, y - 2 * t), k.fill(w - v0, h - y)), max(v0, w * .5));
    k.put([[v, t / 2], [w - a / 2, t / 2], [w - a / 2, y - t / 2], [v, y - t / 2]], [t, a, t], [1, -1], { ...BOTH, nook: min(w - v, h - y) / 2, limit: [w + h, w - v - min(k.s.scoop * k.m.unit * .24, (w - v) * .35)] });
    k.put([[v / 2, 0], [v / 2, h]], [v]);
    k.eye(v, t, w - a, y - t); k.moon(v, y, w, h, 0, 1);
  },
  Q(k) {
    const { w, h } = k, foot = min(w * .17, h * .2), W = w - foot, [cw, ch] = k.counter(W, h), v = (W - cw) / 2, t = (h - ch) / 2, air = min(cw, ch) / 2;
    k.put([[w, h - t / 2], [v / 2, h - t / 2], [v / 2, t / 2], [W - v / 2, t / 2], [W - v / 2, h - t]], [t, v, t, v], [1, 1, -1], { ...STOP, nook: air, mouth: [air, air, air] });
  },
  R(k) {
    const { w, h } = k, [, t] = k.grid(2, 4), [v0, a] = k.bowl(.34), m = h * .5 + k.waist * h * .1, q = k.notch(min(w * .6, m / 2), t), up = k.half(m + q, t), v = v0 + k.hug(w - v0 - a, m + q - 2 * up), leg = lerp(w - v - k.m.gap, a, k.open);
    k.put([[v, m - q + t / 2], [w - leg / 2, m - q + t / 2], [w - leg / 2, h]], [t, leg], [ROUND], START);
    k.put([[v, up / 2], [w - a / 2, up / 2], [w - a / 2, m + q - up / 2], [v, m + q - up / 2]], [up, a, up], [[1, .3], ROUND], BOTH);
    k.put([[v / 2, 0], [v / 2, h]], [v]);
    k.eye(v, up, w - a, m + q - up);
  },
  S(k) {
    const { w, h } = k, [, t] = k.grid(1.4, 3), [v, z] = k.bowl(.3, .3), { a, b, c, y, up, low } = k.bars(t);
    k.put([[w, a / 2], [v / 2, a / 2], [v / 2, y], [w - z / 2, y], [w - z / 2, h - c / 2], [0, h - c / 2]], [a, v, b, z, c], [[1, .5], [-1, .5], [-1, .5], [1, .5]], { mouth: [up / 2, up / 2, low / 2, low / 2] });
  },
  T(k) {
    const { w, h } = k, { zone, near } = k.host();
    const t = lerp(k.foot(.38), k.cx.hole?.y ?? h, near), v0 = k.one(.36, zone), v = lerp(v0 + 2 * k.fill((zone - v0) / 2, h - t), k.post(zone * .72), near), x = lerp(zone / 2, zone - v / 2, near);
    k.put([[x, t], [x, h]], [v], [], { ...START, nook: max(0, min(x - v / 2, h - t)) / 2, limit: lerp(w + h, k.m.gap, near) }); k.put([[0, t / 2], [w, t / 2]], [t]);
    k.moon(0, t, x - v / 2, h, 1, 0); k.moon(x + v / 2, t, zone, h, 0, 0);
  },
  U(k) {
    const { w, h } = k, [v] = k.grid(2, 2.4), [p, q] = k.pair(v), t = k.beam(.3);
    k.put([[p / 2, 0], [p / 2, h - t / 2], [w - q / 2, h - t / 2], [w - q / 2, 0]], [p, t, q], [1, 1]);
  },
  V(k) {
    // One long sweep into a straight stem. The counter ends in a point, so it is never a U.
    const { w, h } = k, [v1] = k.grid(2, 2.4), [p0, v0] = k.pair(v1), t = k.beam(.3), air = max(w - p0 - v0, min(w * .3, h * .5)), f = (w - air) / (p0 + v0), p = p0 * f, v = v0 * f;
    k.put([[p / 2, 0], [p / 2, h - t / 2], [w - v / 2, h - t / 2], [w - v / 2, 0]], [p, t, v], [[1, .95], 0], { counter: [min(air, h - t), 0], mouth: [min(air, h - t)] });
  },
  W(k) { arches(k, false); },
  X(k) {
    // Two round arcs back to back: the waist pulls in, so it is never an H. They never part.
    const { w, h } = k, [v0, t] = k.grid(2, 4), v = v0 + k.close(w - 2 * v0) / 2, m = h / 2 + k.waist * h * .1, q = max(1, t * .5 * max(k.open, .2)), bend: Corner[] = [[1, 1], [1, 1]], arcs = (y: number) => { const r = min((w - 2 * v) / 2, y - t); return { counter: [r, r], mouth: [r, r] }; };
    k.put([[v / 2, 0], [v / 2, m + q - t / 2], [w - v / 2, m + q - t / 2], [w - v / 2, 0]], [v, t, v], bend, arcs(m + q));
    k.put([[v / 2, h], [v / 2, m - q + t / 2], [w - v / 2, m - q + t / 2], [w - v / 2, h]], [v, t, v], bend, arcs(h - m + q));
  },
  Y(k) {
    // Wide, the waist climbs so that the stem keeps its length.
    const { w, h } = k, [v0, t] = k.grid(2, 3), v = v0 + k.close(w - 2 * v0) / 2, y = h * lerp(.58, .44, ease(w / h, 1, 1.9)) + k.waist * h * .1, s0 = k.one(.34), x = w / 2, s = s0 + 2 * k.fill(x - s0 / 2, h - y);
    k.put([[x, y], [x, h]], [s], [], { ...START, bury: t / 2 });
    k.put([[v / 2, 0], [v / 2, y - t / 2], [w - v / 2, y - t / 2], [w - v / 2, 0]], [v, t, v], [[-1, .6], [1, .6]], { clear: (w - s) / 2 - k.m.gap });
    k.moon(0, y, x - s / 2, h, 1, 1); k.moon(x + s / 2, y, w, h, 0, 1);
  },
  Z(k) {
    // Four equal corners, tighter than those of a 2.
    const { w, h } = k, [, t] = k.grid(1.4, 3), [v, z] = k.bowl(.3, .3), { a, b, c, y, up, low } = k.bars(t), even: Corner = [1, 0];
    k.put([[0, a / 2], [w - z / 2, a / 2], [w - z / 2, y], [v / 2, y], [v / 2, h - c / 2], [w, h - c / 2]], [a, z, b, v, c], [even, even, even, even], { limit: min(a, b, c, v, z) * .8, mouth: [up / 2, up / 2, low / 2, low / 2] });
  },
  1(k) {
    // A flag, a massive stem and a foot, solid in every style.
    const { w, h } = k, [, t0] = k.grid(1.8, 4), t = min(t0, h * .2), v = clamp(k.one(.5), w * .3, w * .52), x = w * .55, flag = clamp(k.beam(.24), t * .6, h * .26);
    k.put([[max(0, x - v / 2 - h * .4), flag / 2], [x, flag / 2], [x, h - t]], [flag, v], [[.8, .5]], STOP);
    k.put([[0, h - t / 2], [w, h - t / 2]], [t]);
  },
  2(k) {
    // Round above and lower at the waist than a Z.
    const { w, h } = k, [, t] = k.grid(1.4, 3), [v, z] = k.bowl(.3, .3), { a, b, c, y, up, low } = k.bars(t, .7, max(k.mid(t), min(h - t * 1.5 - k.m.gap, h * .56)));
    k.put([[0, a / 2], [w - z / 2, a / 2], [w - z / 2, y], [v / 2, y], [v / 2, h - c / 2], [w, h - c / 2]], [a, z, b, v, c], [ROUND, ROUND, [1, .7], 0], { bow: 1, mouth: [up / 2, up / 2, low / 2, low / 2] });
  },
  3(k) {
    const { w, h } = k, [, t] = k.grid(1.6, 4), v = k.one(.4), m = h / 2 + k.waist * h * .1, q = k.notch(min(w * .8, m / 2, (h - m) / 2), t), up = k.half(m + q, t, h - m + q), low = k.half(h - m + q, t, m + q);
    k.put([[0, up / 2], [w - v / 2, up / 2], [w - v / 2, m + q - up / 2], [w * .16, m + q - up / 2]], [up, v, up], [[1, .6], ROUND]);
    k.put([[w * .16, m - q + low / 2], [w - v / 2, m - q + low / 2], [w - v / 2, h - low / 2], [0, h - low / 2]], [low, v, low], [ROUND, [1, .6]]);
  },
  4(k) {
    const { w, h } = k, [v1, t] = k.grid(2, 3), v0 = v1 + k.close(w - 2 * v1) / 2, y = h * .6 + k.waist * h * .1, q = min(v0 + k.fill(w - v0, h - y - t / 2), max(v0, w * .45));
    k.put([[v0 / 2, 0], [v0 / 2, y], [w - q, y]], [v0, t], [1], { ...STOP, nook: max(0, min(w - q, h - y - t / 2)) / 2 });
    k.put([[w - q / 2, 0], [w - q / 2, h]], [q]);
    k.moon(0, y + t / 2, w - q, h, 0, 1);
  },
  5(k) {
    const { w, h } = k, [, t] = k.grid(1.4, 3), [v, z] = k.bowl(.3, .3), { a, b, c, y, up, low } = k.bars(t, .7, min(k.mid(t), max(t * 1.5 + k.m.gap, h * .44))), n = k.nick(up);
    k.put([[w, a / 2], [v / 2, a / 2], [v / 2, y], [w - z / 2, y], [w - z / 2, h - c / 2], [0, h - c / 2]], [a, v, b, z, c], [0, 0, ROUND, ROUND], { counter: [n, n, 0, 0], mouth: [up / 2, up / 2, low / 2, low / 2] });
  },
  6(k) {
    const { w, h } = k, [, t] = k.grid(2, 3), [p0, v] = k.bowl(.31), { a, b, c, y, up, low } = k.bars(t, .4), p = p0 + k.hug(w - p0 - v, low), least = min(y, h - y);
    k.put([[w, a / 2], [p / 2, a / 2], [p / 2, h - c / 2], [w - v / 2, h - c / 2], [w - v / 2, y], [p, y]], [a, p, c, v, b], [[1, .4], 1, 1, 1], { ...STOP, limit: arc(least - b / 2 - k.nick(min(up, low)), p), clear: least - b / 2, mouth: [up / 2, low / 2, low / 2, low / 2] });
    k.eye(p, y + b / 2, w - v, h - c);
  },
  7(k) {
    // An L upside down: one curve down from the bar.
    const { w, h } = k, v0 = k.leg(.5), t = k.foot(.36), v = v0 + k.fill(w - v0, h - t);
    k.put([[0, t / 2], [w - v / 2, t / 2], [w - v / 2, h]], [t, v], [[1, .8]], { hollow: min(w - v, h - t) / 2 });
    k.moon(0, t, w - v, h, 1, 0, !k.cx.square);
  },
  8(k) {
    // It pulls in at the waist, so it is one sign and not two.
    const { w, h } = k, [, t] = k.grid(2, 4), v1 = k.side(), v0 = v1 + k.close(w - 2 * v1) / 2, m = h / 2 + k.waist * h * .1, q = k.notch(min(w / 2, m / 2, (h - m) / 2), t), up = k.half(m + q, t, h - m + q), low = k.half(h - m + q, t, m + q), v = v0 + k.hug(w - 2 * v0, min(m + q - 2 * up, h - m + q - 2 * low)) / 2;
    const loop = (y0: number, y1: number, b: number): Point[] => [[v / 2, y0 + b / 2], [w - v / 2, y0 + b / 2], [w - v / 2, y1 - b / 2], [v / 2, y1 - b / 2]], end: Corner = [1, .35];
    k.put(loop(0, m + q, up), [up, v, up, v], [end, end, ROUND, ROUND], { closed: true }); k.put(loop(m - q, h, low), [low, v, low, v], [ROUND, ROUND, end, end], { closed: true });
    k.eye(v, up, w - v, m + q - up); k.eye(v, m - q + low, w - v, h - low);
  },
  9(k) {
    const { w, h } = k, [, t] = k.grid(2, 3), [p0, v] = k.bowl(.31), { a, b, c, y, up, low } = k.bars(t, .4), p = p0 + k.hug(w - p0 - v, up), least = min(y, h - y);
    k.put([[0, h - c / 2], [w - p / 2, h - c / 2], [w - p / 2, a / 2], [v / 2, a / 2], [v / 2, y], [w - p, y]], [c, p, a, v, b], [[1, .4], 1, 1, 1], { ...STOP, limit: arc(least - b / 2 - k.nick(min(up, low)), p), clear: least - b / 2, mouth: [low / 2, up / 2, up / 2, up / 2] });
    k.eye(v, a, w - p, y - b / 2);
  },
  '.'(k) { const { w, h } = k, r = min(w / 2, h * .2); k.dot(w / 2, h - r, r); },
  ','(k) { drop(k, k.h * .62, k.h); },
  "'"(k) { drop(k, 0, k.h * .38); },
  ':'(k) { const { w, h } = k, r = min(w / 2, h * .2); k.dot(w / 2, h * .1 + r, r); k.dot(w / 2, h - r, r); },
  ';'(k) { const { w, h } = k, r = min(w / 2, h * .2); k.dot(w / 2, h * .1 + r, r); drop(k, h * .62, h); },
  '!'(k) { const { w, h } = k, r = min(w / 2, h * .16); k.put([[w / 2, 0], [w / 2, h - 2 * r - k.m.gap]], [max(2 * r, k.fit(min(w, h * .5), 2 * r))]); k.dot(w / 2, h - r, r); },
  '?'(k) {
    const { w, h, m } = k, [, t] = k.grid(1.4, 4), v = k.one(.36), r = min(w * .24, h * .13), end = h - 2 * r - m.gap, x = max(w * .4, v / 2);
    // A neck of some length, or none: a short one is a step.
    const y = lerp(end - t / 2, h * .5, k.cx.near('neck', end - h * .5 - t / 2 > v * .6 ? 1 : 0));
    k.put([[0, t / 2], [w - v / 2, t / 2], [w - v / 2, y], [x, y], [x, end]], [t, v, t, v], [[1, .5], [1, .5], [1, 1]]);
    k.dot(x, h - r, r);
  },
  '¡'(k) { over(k, '!'); },
  '¿'(k) { over(k, '?'); },
  '"'(k) { const { w, h } = k, v = clamp(k.one(.4), w * .2, w * .42), x = max(v / 2, w * .24); k.put([[x, 0], [x, h * .36]], [v], [], { cap: k.s.round * .5 }); k.put([[w - x, 0], [w - x, h * .36]], [v], [], { cap: k.s.round * .5 }); },
  '('(k) { bracket(k, 1); },
  ')'(k) { bracket(k, 1); turn(k); },
  '['(k) { bracket(k, 0); },
  ']'(k) { bracket(k, 0); turn(k); },
  '{'(k) { bracket(k, .5, .3); },
  '}'(k) { bracket(k, .5, .3); turn(k); },
  '<'(k) {
    // Two arcs that meet in a point, in the middle of the cell.
    const { w, h } = k, W = min(w, h * .5), x = (w + W) / 2, [v0, t] = k.grid(1.6, 4), v = min(v0, W * .5), q = k.lap(t), m = h / 2;
    k.put([[x - v / 2, h * .1], [x - v / 2, m + q - t / 2], [x - W, m + q - t / 2]], [v, t], [ROUND]);
    k.put([[x - v / 2, h * .9], [x - v / 2, m - q + t / 2], [x - W, m - q + t / 2]], [v, t], [ROUND]);
  },
  '>'(k) { over(k, '<'); },
  '='(k) { const { w, h } = k, t = k.beam(.24), y = h / 2 - max(t / 2 + k.m.gap / 2, h * .16); k.put([[0, y], [w, y]], [t]); k.put([[0, h - y], [w, h - y]], [t]); },
  '_'(k) { const t = k.beam(.2); k.put([[0, k.h - t / 2], [k.w, k.h - t / 2]], [t]); },
  '*'(k) {
    // A cross with a dot in every corner.
    const { w, h } = k, H = min(h * .56, w * 1.1), v = min(k.one(.24), w * .24), t = min(k.beam(.2), H * .24), r = max(0, min((w - v) / 2, (H - t) / 2) - k.m.gap) * .36;
    k.put([[w / 2, 0], [w / 2, H]], [v]); k.put([[0, H / 2], [w / 2 - v / 2, H / 2]], [t], [], STOP); k.put([[w / 2 + v / 2, H / 2], [w, H / 2]], [t], [], START);
    for (const x of [r, w - r]) for (const y of [r, H - r]) k.dot(x, y, r);
  },
  '%'(k) {
    const { w, h } = k, r = min(w * .23, h * .2), v = min(k.one(.28), w * .26), t = clamp(k.beam(.26), h * .14, h - 4 * r - 2 * k.m.gap);
    k.put([[w - v / 2, 0], [w - v / 2, h / 2], [v / 2, h / 2], [v / 2, h]], [v, t, v], [[1, .7], [1, .7]]);
    loop(k, r, r, r); loop(k, w - r, h - r, r);
  },
  '€'(k) {
    // A C with two bars through its back.
    const { w, h } = k, [, t] = k.grid(1.6, 4), x = w * .16, v = min(k.one(.28), w * .32), b = min(t, h * .13), d = max(b / 2 + k.m.gap / 2, h * .1);
    k.put([[w, t / 2], [x + v / 2, t / 2], [x + v / 2, h - t / 2], [w, h - t / 2]], [t, v, t], [1, 1], { limit: arc(h / 2 - d - b / 2, v), mouth: [(h / 2 - d - b / 2 - t) / 2, (h / 2 - d - b / 2 - t) / 2] });
    for (const y of [h / 2 - d, h / 2 + d]) { k.put([[0, y], [x, y]], [b], [], { ...STOP, limit: 0, bury: v * .4 }); k.put([[x + v, y], [w * .86, y]], [b], [], START); }
  },
  'Æ'(k) {
    const { w, h } = k, [v0, t] = k.grid(2.6, 3), v = min(v0, w * .27), x = w * .54, y = k.mid(t), b = min(t, h * .24);
    k.put([[v / 2, h], [v / 2, t / 2], [w, t / 2]], [v, t], [1], { limit: arc(y - t / 2 - k.nick(y - t * 1.5), v), clear: y - t / 2, mouth: [(y - t * 1.5) / 2] });
    k.put([[x, t], [x, h]], [v], [], START); k.put([[v, y], [x - v / 2, y]], [b], [], BOTH);
    k.put([[x + v / 2, y], [w * .94, y]], [b], [], START); k.put([[x + v / 2, h - t / 2], [w, h - t / 2]], [t], [], START);
  },
  'Œ'(k) {
    const { w, h } = k, [v0, t] = k.grid(2.6, 3), v = min(v0, w * .27), x = w * .56, y = k.mid(t), b = min(t, h * .24);
    k.put([[w, t / 2], [v / 2, t / 2], [v / 2, h - t / 2], [w, h - t / 2]], [t, v, t], [1, -1]);
    k.put([[x, t], [x, h - t]], [v], [], BOTH); k.put([[x + v / 2, y], [w * .94, y]], [b], [], START);
  },
  'Ø'(k) {
    // The stroke climbs through the counter in two steps.
    const { w, h, m, s } = k, [W, H] = k.counter(w, h), cw = max(W, w * .46), ch = max(H, h * .6), v = min(cw * .3, k.fit(cw, s.weight * m.unit)), [x0, y0, x1, y1] = k.ring([1, 1, 1, 1], [cw, ch]), a = lerp(x0, x1, .3), b = lerp(x0, x1, .7);
    k.put([[b, y0], [b, h / 2], [a, h / 2], [a, y1]], [v, min(v, ch * .3), v], [[1, .6], [1, .6]], { ...BOTH, bury: y0 * .2 });
  },
  '-'(k) { const t = k.beam(.28); k.put([[0, k.h / 2], [k.w, k.h / 2]], [t]); },
  '+'(k) {
    const { w, h } = k, v = k.one(.32), t = k.beam(.3);
    k.put([[w / 2, 0], [w / 2, h]], [v]); k.put([[0, h / 2], [w / 2 - v / 2, h / 2]], [t], [], STOP); k.put([[w / 2 + v / 2, h / 2], [w, h / 2]], [t], [], START);
  },
  '/'(k) { const { w, h } = k, [, t] = k.grid(2, 2.6), v = k.side(.46); k.put([[w - v / 2, 0], [w - v / 2, h / 2], [v / 2, h / 2], [v / 2, h]], [v, t, v], [[1, .9], [1, .9]]); },
  '#'(k) {
    const { w, h } = k, [v0, t0] = k.grid(3.2, 3.2), v = min(v0, w * .23), t = min(t0, h * .23), x = [w * .3, w * .7];
    k.put([[x[0], 0], [x[0], h]], [v]); k.put([[x[1], 0], [x[1], h]], [v]);
    for (const y of [h * .3, h * .7]) { k.put([[0, y], [x[0] - v / 2, y]], [t], [], STOP); k.put([[x[0] + v / 2, y], [x[1] - v / 2, y]], [t], [], BOTH); k.put([[x[1] + v / 2, y], [w, y]], [t], [], START); }
  },
  '@'(k) {
    const { w, h, m } = k, [v0, t0] = k.grid(3, 3), v = min(v0, w * .22), t = min(t0, h * .2), air = max(m.gap, (h - 2 * t) * .27 * k.open), low = h - t - air;
    k.put([[w, h - t / 2], [v / 2, h - t / 2], [v / 2, t / 2], [w - v / 2, t / 2], [w - v / 2, low]], [t, v, t, v], [1, 1, 1], { limit: [w + h, w + h, arc(t + air, v)] });
    k.put([[w - v, h / 2], [v + min(air, (w - 2 * v) * .35), h / 2]], [low - t - air], [], { ...START, cap: k.s.round, bury: 1 });
  },
  '&'(k) {
    // An 8 that puts a foot out.
    const { w, h } = k, [, t] = k.grid(2, 4), v = k.side(.29), foot = min(w * .2, h * .22), W = w - foot, m = h * .44 + k.waist * h * .06, q = k.notch(min(W * .4, m / 2), t), i = W * .12, a = min(v, W * .28), air = max(0, W - 2 * v) / 2, up = k.half(m + q, t, h - m + q), low = k.half(h - m + q, t, m + q);
    k.put([[i + a / 2, up / 2], [W - i - a / 2, up / 2], [W - i - a / 2, m + q - up / 2], [i + a / 2, m + q - up / 2]], [up, a, up, a], [[1, .8], [1, .8], [1, 1], [1, 1]], { closed: true });
    k.put([[w, h - low / 2], [v / 2, h - low / 2], [v / 2, m - q + low / 2], [W - v / 2, m - q + low / 2], [W - v / 2, h - low]], [low, v, low, v], [[1, .5], [1, .9], [-1, .9]], { ...STOP, nook: air, mouth: [air, air, air] });
    k.eye(i + a, up, W - i - a, m + q - up); k.eye(v, m - q + low, W - v, h - low);
  },
};

/** Half a turn of what the pen has drawn. */
function turn({ strokes, discs, w, h }: Pen) {
  for (const k of strokes) k.points = k.points.map(([x, y]) => [w - x, h - y] as const);
  for (const d of discs) { d.x = w - d.x; d.y = h - d.y; }
}
function over(k: Pen, sign: string) { LETTERS[sign](k); turn(k); }

/** Slimmer than a C, and in the middle of a cell that is too wide for it. `nib` is the point of a brace. */
function bracket(k: Pen, round: number, nib = 0) {
  const { w, h } = k, W = min(w, h * .44), x = (w - W) / 2 + W * nib, v = min(k.one(.6), W * .6) * (1 - nib * .6), t = min(k.beam(.16), W * .7), bend: Corner[] = round ? [[round, round], [round, round]] : [0, 0];
  k.put([[x + W * (1 - nib), t / 2], [x + v / 2, t / 2], [x + v / 2, h - t / 2], [x + W * (1 - nib), h - t / 2]], [t, v, t], bend);
  if (nib) k.put([[x - W * nib, h / 2], [x, h / 2]], [t], [], STOP);
}

/** A small round o. */
function loop(k: Pen, x: number, y: number, r: number) {
  const t = min(k.fit(r * .56, k.s.weight * k.m.unit), r * .56), q = r - t / 2, c = (r - t) * k.s.round;
  k.put([[x - q, y - q], [x + q, y - q], [x + q, y + q], [x - q, y + q]], [t, t, t, t], [1, 1, 1, 1], { closed: true, counter: [c, c, c, c] });
}

/** Comma and apostrophe: a short hook. */
function drop(k: Pen, y0: number, y1: number) {
  const { w } = k, h = y1 - y0, W = min(w, h), x = (w - W) / 2, thin = k.s.weight * k.m.unit, v = k.fit(W * .66, thin), t = k.fit(h * .5, thin);
  k.put([[x + W - v / 2, y0], [x + W - v / 2, y1 - t / 2], [x, y1 - t / 2]], [v, t], [[1, .8]]);
}

/** Discs above and below the bar of an H, where they fill the hollow. */
function pocket(k: Pen, x0: number, y0: number, x1: number, y1: number) {
  const { gap: g } = k.m, w = x1 - x0, h = y1 - y0, r = max(0, min(w - 2 * g, h - g)) / 2;
  k.disc((x0 + x1) / 2, y0 > 0 ? y1 - r : r, r, k.s.moons, max(w, h) < 2.8 * r);
}

/** Thickness of an accent. */
const accent = (k: Pen, solid: number) => min(k.fit(solid, k.s.weight * k.m.unit), k.w * .5);

const ACCENTS: Record<string, (k: Pen) => void> = {
  '\u0300'(k) { const { w, h } = k, t = accent(k, h); k.put([[0, t / 2], [w * .62 - t / 2, t / 2], [w * .62 - t / 2, h]], [t, t], [[1, 1]]); },
  '\u0301'(k) { const { w, h } = k, t = accent(k, h); k.put([[w * .38 + t / 2, h], [w * .38 + t / 2, t / 2], [w, t / 2]], [t, t], [[1, 1]]); },
  '\u0302'(k) { const { w, h } = k, t = accent(k, h); k.put([[w * .14 + t / 2, h], [w * .14 + t / 2, t / 2], [w * .86 - t / 2, t / 2], [w * .86 - t / 2, h]], [t, t, t], [[1, 1], [1, 1]]); },
  '\u0303'(k) { const { w, h } = k, t = accent(k, h * .56), v = min(w * .3, t); k.put([[0, h - t / 2], [w / 2, h - t / 2], [w / 2, t / 2], [w, t / 2]], [t, v, t], [[1, .9], [1, .9]]); },
  '\u030A'(k) { const { w, h } = k; loop(k, w / 2, h / 2, min(h, w) / 2); },
  '\u030C'(k) { ACCENTS['\u0302'](k); turn(k); },
  '\u0304'(k) { k.put([[0, k.h / 2], [k.w, k.h / 2]], [accent(k, k.h * .7)]); },
  '\u0307'(k) { k.dot(k.w / 2, k.h / 2, min(k.h, k.w) / 2); },
  '\u0308'(k) { const { w, h } = k, r = min(h / 2, w * .22), x = min(w * .25, r * 2); k.dot(w / 2 - x, h - r, r); k.dot(w / 2 + x, h - r, r); },
  '\u0327'(k) { const { w, h } = k, t = accent(k, h * .6); k.put([[w * .58, 0], [w * .58, h - t / 2], [w * .3, h - t / 2]], [t, t], [[1, .9]], { bury: 0 }); },
};

const SLENDER = /[.,:;!¡'I]/;
/** Signs that share a drawing. */
const SAME: Record<string, string> = { '0': 'O', '‘': "'", '’': "'", '´': "'", '`': "'", '“': '"', '”': '"', '«': '"', '»': '"', '–': '-', '—': '-', '×': 'X', 'Ł': 'L', 'Đ': 'D', 'Ð': 'D' };

/** Strokes and discs of one character stretched into `w` by `h`, in the same units. */
export function shape(ch: string, w: number, h: number, style: Style, cx: Context): Drawing[] {
  const pen = (y: number, tall: number, s: Style, draw: (k: Pen) => void) => { const k = new Pen(w, tall, s, cx); draw(k); out.push({ y, strokes: k.strokes, discs: k.discs, metrics: k.m, style: s }); };
  const [first = '', ...marks] = ch.normalize('NFD'), base = SAME[first] ?? first, draw = LETTERS[base], out: Drawing[] = [], g = cx.gap;
  // Slender characters close by themselves.
  const slim = base in LETTERS && !SLENDER.test(base) ? ease(w, .8 * g, 1.6 * g) : 1;
  if (slim > 0) {
    // Accents take their own strip of the cell and stay plain.
    const plain: Style = { ...style, seam: 0, heft: 0, crescent: 0 };
    let top = 0, bottom = h;
    // Two at most, as in Ế: a pile of them would leave no letter.
    for (const m of marks.filter(m => ACCENTS[m]).slice(0, 2)) {
      const under = m === '\u0327', tall = min(h * (under ? .15 : m === '\u0308' ? .26 : .19), w * (m === '\u0308' ? .44 : .7));
      pen(under ? bottom - tall : top, tall, plain, ACCENTS[m]);
      const air = min(g, h * .07);
      if (under) bottom -= tall + air; else top += tall + air;
    }
    // In a small letter the cuts would leave crumbs.
    const cut = cx.near('cut', min(w, h) > 16 * g ? 1 : 0);
    pen(top, bottom - top, { ...style, seam: style.seam * cut, crescent: style.crescent * cut, moons: top > 0 && base === 'I' ? 0 : style.moons }, draw ?? (k => k.discs.push({ x: w / 2, y: h / 2, r: min(w, h) / 2 })));
  }
  // A letter squeezed to nothing closes into a plain bar.
  if (slim < 1) pen(0, h, style, k => { const t = h * (1 - slim); k.put([[w / 2, (h - t) / 2], [w / 2, (h + t) / 2]], [w]); });
  return out;
}
