import { Spring } from './spring.ts';
import type { Palette } from './types.ts';

type Vec = [number, number, number];

// name, x, y (y down), letters, discs, and for a gradient the colour the letters run to.
// The page is always black. One ink rules each piece and the other is its loud partner.
const TABLE: [string, number, number, string, string, string?][] = [
  ['indigo', -0.66, -0.68, '#7079f2', '#ff3b30'],
  ['tansu', -0.33, -0.81, '#fffbd2', '#eba71c'],
  ['emerald', 0.04, -0.81, '#0b9f62', '#ff2a3c'],
  ['regatta', 0.43, -0.82, '#fffbd2', '#2f66ff'],
  ['scarlet', -0.40, -0.49, '#ff2a30', '#fffbd2'],
  ['purple', -0.02, -0.43, '#a84fd2', '#fcd500'],
  ['sunset', 0.26, -0.52, '#ffb21e', '#fffbd2', '#a040ee'],
  ['aurora', 0.84, -0.47, '#bdee3c', '#ff5a3c', '#1592dc'],
  ['plum', -0.92, -0.29, '#fffbd2', '#ff4a9c'],
  ['turquoise', -0.52, -0.20, '#0fbcab', '#ffd02a'],
  ['petrol', 0.52, -0.25, '#0a8399', '#ff2338'],
  ['matcha', 0.96, -0.17, '#fffbd2', '#b9d800'],
  ['magenta', -0.92, 0.05, '#ea2d92', '#fffbd2'],
  ['vermilion', -0.61, 0.11, '#ff4f17', '#fffbd2'],
  ['kin', -0.32, 0.04, '#ffd970', '#f5302c', '#e07c0c'],
  ['cobalt', -0.01, -0.01, '#2f62ff', '#ff5a20'],
  ['lime', 0.28, 0.10, '#c6e000', '#ff3d9a'],
  ['crimson', 0.00, 0.32, '#dc2347', '#ffa3b8'],
  ['orange', 0.61, 0.22, '#ff8c0a', '#7f50ff'],
  ['grass', 0.96, 0.16, '#5cc030', '#ff5a1f'],
  ['bone', -0.83, 0.49, '#fffbd2', '#ff2b2b'],
  ['violet', -0.45, 0.37, '#7f58dc', '#ff3b30'],
  ['cerulean', 0.30, 0.43, '#2f9be0', '#ffd640'],
  ['uchu', 0.05, 0.65, '#62e0cf', '#ff4a3a', '#1a6edc'],
  ['harbour', 0.73, 0.56, '#fffbd2', '#ff6a14'],
  ['dusk', -0.50, 0.83, '#ff66a4', '#ffd21e', '#4c62ff'],
  ['target', -0.07, 0.97, '#fffbd2', '#ff5a2a'],
  ['yellow', 0.26, 0.92, '#fcd500', '#ff2f2b'],
];
// Hues are blended as plain numbers, which never goes through grey. Each role unrolls the hue circle from its own angle:
// the one direction in which its colours do not travel.
const CUT = [47, 209];
const REACH = .04, PACE = 11;

const cube = (v: number) => v * v * v;
const rad = Math.PI / 180;

function toLch(hex: string, cut: number): Vec {
  const [r, g, b] = [1, 3, 5].map(i => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4;
  }) as Vec;
  const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b);
  const m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b);
  const s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
  const A = 1.9779984951 * l - 2.428592205 * m + .4505937099 * s;
  const B = .0259040371 * l + .7827717662 * m - .808675766 * s;
  const h = Math.atan2(B, A) / rad;
  return [.2104542553 * l + .793617785 * m - .0040720468 * s, Math.hypot(A, B), h + 360 * Math.ceil((cut - h) / 360)];
}

function toRgb([L, C, h]: Vec): Vec {
  const a = C * Math.cos(h * rad), b = C * Math.sin(h * rad);
  const l = cube(L + .3963377774 * a + .2158037573 * b);
  const m = cube(L - .1055613458 * a - .0638541728 * b);
  const s = cube(L - .0894841775 * a - 1.291485548 * b);
  return [
    4.0767416621 * l - 3.3077115913 * m + .2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s,
    -.0041960863 * l - .7034186147 * m + 1.707614701 * s,
  ];
}

const fits = (c: Vec) => toRgb(c).every(v => v > -1e-4 && v < 1.0001);

/** Out of sRGB keeps lightness and hue and gives up only the chroma that does not fit. */
function toHex([L, C, h]: Vec): string {
  let lo = 0, hi = C;
  if (fits([L, C, h])) lo = C;
  else for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (fits([L, mid, h])) lo = mid; else hi = mid;
  }
  return '#' + toRgb([L, lo, h]).map(v => {
    const u = Math.min(1, Math.max(0, v));
    return Math.round(255 * (u <= .0031308 ? 12.92 * u : 1.055 * u ** (1 / 2.4) - .055)).toString(16).padStart(2, '0');
  }).join('');
}

/** Weighted mean in OKLCH. Chroma also weighs the hue, so a near neutral takes the hue of its neighbours. */
function mix(colours: Vec[], weights: number[]): Vec {
  let L = 0, C = 0, h = 0, pull = 0;
  colours.forEach((c, i) => {
    const w = weights[i], p = w * (c[1] + .004);
    L += w * c[0]; C += w * c[1]; h += p * c[2]; pull += p;
  });
  return [L, C, h / pull];
}

/** Two colours mixed in OKLab. By hand, because the canvas of an older browser does not know color-mix. */
export function between(a: string, b: string, t: number): string {
  if (t <= .002) return a;
  if (t >= .998) return b;
  const p = toLch(a, 0), q = toLch(b, 0), [u, v] = [Math.cos, Math.sin].map(f => p[1] * f(p[2] * rad) * (1 - t) + q[1] * f(q[2] * rad) * t);
  return toHex([p[0] * (1 - t) + q[0] * t, Math.hypot(u, v), Math.atan2(v, u) / rad]);
}

const ROLES = CUT.map((cut, k) => TABLE.map(row => toLch(row[k + 3] as string, cut)));

/** How far each gradient travels from its ink, the short way round. Nothing for a flat ink. */
const RUN = TABLE.map(([, , , , , end], i): Vec => {
  if (!end) return [0, 0, 0];
  const a = ROLES[0][i], b = toLch(end, a[2] - 180);
  return [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
});

/** The short way round. */
const turn = (h: number) => ((h % 360) + 540) % 360 - 180;
/** How far a grid of motifs travels from the colour of the discs: to a neighbouring hue, lighter if there is one, never across the circle. */
const DRIFT = ROLES[1].map(([L, C, h]): Vec => {
  if (C < .08) return [-.14, .13, turn(80 - h)]; // cream warms up to gold
  const up = turn(95 - h); // the way to yellow, the lightest hue
  return Math.abs(up) < 50 ? [-.2, .04, up - 62] : [Math.min(.16, .86 - L), 0, Math.sign(up) * Math.min(52, Math.abs(up))];
});

/** Named places on the disc, for tests. */
export const PALETTES = TABLE.map(([name, x, y]) => ({ name, x, y }));

/** How much of each palette there is at a point of the unit disc, y down. Nearly everywhere it is a single one: halfway colours are seldom good. */
function weightsAt(x: number, y: number): number[] {
  const r = Math.max(1, Math.hypot(x, y));
  const d = TABLE.map(t => (x / r - t[1]) ** 2 + (y / r - t[2]) ** 2), near = Math.min(...d);
  const raw = d.map(v => Math.exp((near - v) / (2 * REACH * REACH))), sum = raw.reduce((a, b) => a + b);
  return raw.map(v => v / sum);
}

/** Palette at a point of the unit disc. Points outside are pulled to the rim. */
export const paletteAt = (x: number, y: number): Palette => blend(weightsAt(x, y));

/** The palette on its way there: a short drag crosses from one to the next, and the colours take their time. */
export class Dye {
  now!: Palette;
  private readonly springs = TABLE.map(() => new Spring(0, PACE));
  private x = 0;
  private y = 0;
  private moving = true;

  /** Advances `dt` seconds towards a point of the dial. Returns whether anything still moves. */
  step(x: number, y: number, dt: number, still: boolean): boolean {
    if (!this.moving && x === this.x && y === this.y) return false;
    this.x = x; this.y = y;
    const w = weightsAt(x, y), jump = still || !this.now;
    this.springs.forEach((s, i) => { s.target = w[i]; if (jump) s.settle(); });
    this.moving = this.springs.map(s => s.step(dt)).some(Boolean);
    const v = this.springs.map(s => Math.max(0, s.value)), sum = v.reduce((a, b) => a + b);
    this.now = blend(v.map(a => a / sum));
    return this.moving;
  }
}

function blend(w: number[]): Palette {
  const of = (values: number[]) => values.reduce((s, v, i) => s + v * w[i], 0);
  const [ink, accent] = ROLES.map(role => mix(role, w));
  const run = [0, 1, 2].map(k => of(RUN.map(v => v[k])));
  const along = (t: number) => toHex([ink[0] + run[0] * t, ink[1] + run[1] * t, ink[2] + run[2] * t]);
  const drift = [0, 1, 2].map(k => of(DRIFT.map(v => v[k])));
  return {
    row: [0, .25, .5, .75, 1].map(t => toHex([accent[0] + drift[0] * t, accent[1] + drift[1] * t, accent[2] + drift[2] * t])),
    ink: along(0), accent: toHex(accent),
    flow: of(RUN.map(v => v.some(Boolean) ? 1 : 0)),
    // From the far end back to the ink, by hue, so that the gradient never crosses grey.
    stops: [1, .75, .5, .25, 0].map((t, i): [number, string] => [i / 4, along(t)]),
  };
}
