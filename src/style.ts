// The map of forms: families placed on a disc. Weights and features come whole from one family, roundness and proportions blend in between.
import { ease } from './letters.ts';
import { Spring } from './spring.ts';
import type { Letter, Style } from './types.ts';

const BASE = {
  weight: .24, bar: 1, stem: 1, heft: 0, far: 0,  // thickness, times this on bars, on stems, how massive one stem is, and whether it is the last
  open: 0, gap: .009,                        // solid to open counters, and the line of the piece: between letters, slots and closed counters
  round: 1, soft: 1, scoop: 0,               // outer bends, ends of the lines, extra round inside a square corner
  leaf: 0, cusp: 0, crescent: 0,             // every other corner goes square, arches meet in a cusp, quarter round ends
  seam: 0,                                   // hairline at joints
  moons: 0, eyes: 0,                         // whether hollows and counters take a disc, if the look has them
  waist: 0,                                  // height of the waist, 1 low
};
type Form = typeof BASE;

interface Anchor { name: string; x: number; y: number; form: Form }

/** Angle in degrees clockwise from the top, distance from the centre. */
const place = (name: string, angle: number, r: number, form: Partial<Form>): Anchor => ({
  name, x: r * Math.sin(angle * Math.PI / 180), y: -r * Math.cos(angle * Math.PI / 180), form: { ...BASE, ...form },
});

const RIM = .88, RING = .46;
/** Solids at the top, massive stems on the right, light even strokes at the bottom, massive bars on the left. */
export const ANCHORS: Anchor[] = [
  place('orbit', 0, RIM, { gap: .013, moons: 1, eyes: 1, waist: -.5, cusp: 1 }),
  place('leaves', 30, RIM, { gap: .013, leaf: 1, waist: -.4, moons: 1 }),
  place('eclipse far', 60, RIM, { open: 1, weight: .14, heft: 1, far: 1, gap: .012, moons: 1, eyes: 1, waist: -.8, cusp: 1 }),
  place('post round', 90, RIM, { open: 1, weight: .3, bar: .32, stem: 1.35, gap: .011, scoop: 1, moons: 1, waist: .9, cusp: 1 }),
  place('post', 120, RIM, { open: 1, weight: .3, bar: .3, stem: 1.35, gap: .011, round: 0, scoop: 1.2, moons: 1, waist: -.8 }),
  place('eclipse', 150, RIM, { open: 1, weight: .13, heft: 1, gap: .012, moons: 1, eyes: 1 }),
  place('light', 180, RIM, { open: 1, weight: .16, gap: .01, moons: 1, eyes: 1, waist: -.5 }),
  place('light leaf', 210, RIM, { open: 1, weight: .18, gap: .01, leaf: 1, moons: 1, waist: .7 }),
  place('light bars', 240, RIM, { open: 1, weight: .22, bar: 1.3, stem: .55, gap: .01, scoop: 1, moons: 1, waist: .8 }),
  place('didot round', 270, RIM, { open: 1, bar: 1.25, stem: .38, gap: .012, scoop: 1.2, moons: 1, waist: .8, cusp: 1 }),
  place('target', 300, RIM, { open: 1, weight: .16, bar: 1.3, gap: .01, moons: 1, eyes: 1, waist: .6 }),
  place('block', 330, RIM, { open: 1, weight: .4, bar: .72, stem: 1.1, gap: .011, moons: 1, eyes: 1, round: 0, soft: 0, waist: -.6 }),

  place('petal', 30, RING, { open: 1, weight: .3, bar: .45, stem: 1.25, gap: .01, leaf: 1, scoop: .5, moons: 1, waist: -.6 }),
  place('stencil', 90, RING, { open: 1, weight: .32, bar: .6, stem: 1.25, gap: .008, crescent: 1, seam: 1, moons: 1, waist: -.4 }),
  place('light stems', 150, RING, { open: 1, weight: .22, bar: .55, stem: 1.3, gap: .01, moons: 1, waist: -.7 }),
  place('even', 210, RING, { open: 1, weight: .22, gap: .009, moons: 1, eyes: 1, waist: .5, cusp: 1 }),
  place('arch', 270, RING, { open: 1, weight: .3, bar: 1.5, stem: .45, gap: .009, scoop: 1.4, waist: -.9, cusp: 1, moons: 1 }),
  place('slab', 330, RING, { open: 1, weight: .34, bar: .62, stem: 1.2, gap: .008, moons: 1, eyes: 1, waist: -.5 }),

  place('didot', 0, 0, { open: 1, bar: 1.2, stem: .4, gap: .012, round: 0, scoop: 1.2, moons: 1, waist: .8 }),
];

/** What a letter takes from a single family: half a feature looks like dirt, and between massive and thin there is only dull. */
const WHOLE = ['weight', 'bar', 'stem', 'heft', 'far', 'open', 'scoop', 'leaf', 'cusp', 'crescent', 'seam', 'moons', 'eyes'] as const satisfies readonly (keyof Form)[];
/** How far from its neighbours a letter crosses into the next family, so that a piece turns letter by letter. */
const STRAY = .012;
/** Width of the blend between two families. */
const REACH = .045;
const PACE = 11;

const inside = (x: number, y: number): [number, number] => { const r = Math.max(1, Math.hypot(x, y)); return [x / r, y / r]; };
const away = (x: number, y: number) => ANCHORS.map(a => (x - a.x) ** 2 + (y - a.y) ** 2);

/** The family at a point of the map, or the one a letter belongs to there. */
function family(x: number, y: number, id?: number): Form {
  const [u, v] = inside(x, y), d = id === undefined ? away(u, v) : away(u + STRAY * Math.cos(id * 2.4), v + STRAY * Math.sin(id * 2.4));
  return ANCHORS[d.indexOf(Math.min(...d))].form;
}

/** How each letter looks right now. Decisions settle in time, like the layout, and everything else follows the map at once. */
export class Manner {
  private readonly own = new Map<number, Map<string, Spring>>();
  /** The letterform of the piece, before each letter takes its own side. */
  style: Style = {};
  private still = true;
  /** Whether something decided while drawing has yet to move. */
  awake = false;

  /** Advances `dt` seconds towards a point of the map. The same point always rests the same. Returns whether anything still moves. */
  step(letters: readonly Letter[], x: number, y: number, dt: number, still: boolean): boolean {
    this.style = styleAt(x, y); this.still = still;
    const here = new Set(letters.map(l => l.id));
    for (const id of this.own.keys()) if (!here.has(id)) this.own.delete(id);
    const seen = new Map<string, number>();
    for (const { id, ch, presence } of letters) {
      // A repeated one puts its mass elsewhere, so that it is not a copy.
      const form = family(x, y, id), times = seen.get(ch) ?? 0, again = times % 2;
      const own: Partial<Form> = { ...again && { far: 1 - form.far } };
      for (const k of WHOLE) this.near(id, k, own[k] ?? form[k]);
      this.near(id, 'again', again);
      if (presence > .5 && ch !== ' ') seen.set(ch, times + 1);
    }
    this.awake = false;
    let moving = false;
    for (const own of this.own.values()) for (const s of own.values()) moving = s.step(dt) || moving;
    return moving;
  }

  /** A decision of one letter on its way to `to`. The first time it is there at once. */
  near(id: number, key: string, to?: number): number {
    let own = this.own.get(id);
    if (!own) this.own.set(id, own = new Map());
    let s = own.get(key);
    if (!s) own.set(key, s = new Spring(to ?? 0, PACE));
    if (to !== undefined && s.target !== to) { s.target = to; if (this.still) s.settle(); else this.awake = true; }
    return s.value;
  }

  of(id: number): Style {
    // Nearly square is square: tiny bends only leave dents.
    const out: Style = { ...this.style, round: this.style.round * ease(this.style.round, .15, .35) };
    for (const k of [...WHOLE, 'again']) out[k] = this.near(id, k);
    return out;
  }
}

/** The letterform at a point of the disc, y down. Points outside are pulled to the rim. */
export function styleAt(x: number, y: number): Style {
  const d = away(...inside(x, y)), least = Math.min(...d), w = d.map(v => Math.exp((least - v) / REACH)), sum = w.reduce((a, b) => a + b);
  const style: Style = {};
  for (const k in BASE) style[k] = ANCHORS.reduce((v, a, i) => v + w[i] * a.form[k as keyof Form], 0) / sum;
  return style;
}
