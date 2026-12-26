// The map of looks: composition, motifs, corners and fades placed on the colour dial, as style.ts does with letterforms on the other one.
import { inner } from './aside.ts';
import { depth, exponent, ROUND, SQUARE } from './motif.ts';
import { Spring } from './spring.ts';
import type { Aside, Compose, Look } from './types.ts';

interface Anchor { name: string; x: number; y: number; corner: number; discs: number; fade: number; sun: number; aside?: Omit<Aside, 'amount'>; compose: Compose }
type Traits = Partial<Pick<Anchor, 'corner' | 'discs' | 'fade' | 'sun'>> & { aside?: [side: Aside['side'], cols: number, rows: number] };

/** Angle in degrees clockwise from the top, distance from the centre. */
const place = (name: string, angle: number, r: number, { aside, ...rest }: Traits, [rows, lead, tilt, swing, nest, aspect, stack]: number[]): Anchor => ({
  name, x: r * Math.sin(angle * Math.PI / 180), y: -r * Math.cos(angle * Math.PI / 180),
  corner: ROUND, discs: aside ? 0 : 1, fade: 0, sun: 0, ...rest,
  ...aside && { aside: { side: aside[0], cols: aside[1], rows: aside[2] } },
  compose: { rows, lead, tilt, swing, nest, aspect, stack, sun: rest.sun ?? 0 },
});

const RIM = .85, RING = .45;
/** Few and plain, all of them from the reference sheets. Square on the right, round everywhere else. */
export const LOOKS: Anchor[] = [
  place('row below', 180, RIM, { aside: ['bottom', 6, 1] }, [.3, 0, -.6, .9, .6, 2.6, 0]),
  place('short row below', 220, RIM, { aside: ['bottom', 4, 1] }, [.5, 0, .5, 1, .4, 1.9, .3]),
  place('column left', 260, RIM, { aside: ['left', 1, 3] }, [.6, 0, .3, .9, .4, 1.9, .3]),
  place('giant disc', 300, RIM, { aside: ['left', 1, 1] }, [1, 0, .2, .7, .2, 2, 0]),
  place('field of discs', 340, RIM, { aside: ['right', 6, 4] }, [.4, 0, .2, .7, .3, 2.2, 0]),
  place('fade', 20, RIM, { fade: 1, sun: 1 }, [.4, 0, -.4, .8, .4, 2.2, 0]),
  place('giant square', 60, RIM, { corner: SQUARE, aside: ['left', 1, 1] }, [1, 0, -.2, .7, .2, 2, 0]),
  place('squares', 100, RIM, { corner: SQUARE }, [.5, 1, .4, 1, .3, 1.8, .4]),
  place('column of squares', 140, RIM, { corner: SQUARE, aside: ['right', 1, 4] }, [.6, 0, -.8, 1, .4, 2.1, .6]),

  place('fade and lead', 0, RING, { fade: 1, sun: 1 }, [.6, 1, .5, .9, .4, 1.7, 0]),
  place('square bare', 72, RING, { corner: SQUARE, discs: 0 }, [.7, 1, .3, .9, .2, 1.7, .3]),
  place('column right', 144, RING, { aside: ['right', 1, 4] }, [.6, 0, -.4, .9, .5, 1.8, 0]),
  place('moons and lead', 216, RING, { sun: 1 }, [.6, 1, .4, 1, .6, 1.8, .4]),
  place('bare', 288, RING, { discs: 0 }, [.8, 1, .3, .8, .2, 1.6, 0]),

  place('moons', 0, 0, { sun: 1 }, [.3, 0, -.8, 1, .4, 2.4, .3]),
];

/** Width of the blend between two compositions. */
const REACH = .045;
const PACE = 11, SHUT = .02;
const KEYS = ['corner', 'amount', 'discs', 'fade', 'cols'] as const;
/** A field is no wider than the text can bear: a letter alone gets a single file. */
const field = (a: Aside, count: number) => a.cols > 1 && a.rows > 1 ? Math.max(1, Math.min(a.cols, count < 2 ? 1 : count + 1)) : a.cols;

/** Where the piece is heading at a point of the disc, y down. Compositions blend; everything else comes whole from the nearest look. */
function lookAt(x: number, y: number): Look {
  const r = Math.max(1, Math.hypot(x, y)), d = LOOKS.map(a => (x / r - a.x) ** 2 + (y / r - a.y) ** 2), least = Math.min(...d);
  const { corner, discs, fade, aside, compose: own } = LOOKS[d.indexOf(least)];
  const w = d.map(v => Math.exp((least - v) / REACH)), sum = w.reduce((a, b) => a + b), compose = { ...own };
  for (const k in compose) compose[k as keyof Compose] = LOOKS.reduce((v, a, i) => v + w[i] * a.compose[k as keyof Compose], 0) / sum;
  return { compose, corner, discs, fade, aside: aside ? { ...aside, amount: 1 } : { side: 'left', cols: 1, rows: 3, amount: 0 } };
}

/** The look on its way there. A grid of motifs folds away before another one opens. */
export class Dresser {
  now!: Look;
  /** The grid of motifs that is open, as its look has it. */
  private shown!: Aside;
  private readonly springs = Object.fromEntries(KEYS.map(k => [k, new Spring(0, PACE)])) as Record<(typeof KEYS)[number], Spring>;

  /** Advances `dt` seconds towards a point of the dial. Returns whether anything still moves.
   * One effect at a time: arms that fade if the text has them, or an O that is a full disc, or discs in the hollows of the letters. */
  step(x: number, y: number, dt: number, still: boolean, { fades, sunny, fading, count } = { fades: true, sunny: false, fading: true, count: 9 }): boolean {
    const to = lookAt(x, y), s = this.springs, first = !this.now, was = this.now ? this.shown : to.aside;
    const same = was.side === to.aside.side && was.cols === to.aside.cols && was.rows === to.aside.rows;
    const aside = to.aside.amount && (first || still || same || s.amount.value < SHUT) ? to.aside : { ...was, amount: 0 };
    const goal = { ...to, corner: depth(to.corner), amount: aside.amount, cols: field(aside, count) };
    this.shown = aside;
    if (goal.fade && fades) { goal.compose = { ...goal.compose, sun: 0 }; if (fading) goal.discs = 0; } else { goal.fade = 0; if (sunny) goal.discs = 0; }
    let moving = to.aside.amount !== aside.amount;
    if (!same || first) s.cols.value = goal.cols;
    for (const k of KEYS) {
      s[k].target = goal[k];
      if (first || still) s[k].settle(); else moving = s[k].step(dt) || moving;
    }
    const beside = { ...aside, cols: s.cols.value, amount: s.amount.value };
    this.now = { compose: { ...goal.compose, aspect: inner(to.compose.aspect, beside) }, corner: exponent(s.corner.value), discs: s.discs.value, fade: s.fade.value, aside: beside };
    return moving;
  }
}
