// The rules nobody sees. An effect only comes out where the text, the letters and their proportions suit it, and the piece has something else
// ready for when they do not. What suits what was settled by looking at every letter in every proportion, not by chance.
import type { Cell, Letter } from './types.ts';

const bases = new Map<string, string>();
/** The letter without its accents. */
export function base(ch: string): string {
  let own = bases.get(ch);
  if (own === undefined) bases.set(ch, own = ch.normalize('NFD').charAt(0));
  return own;
}

/** Ends that may fade, by the side they point to. They always go as a set: a single leg that fades looks like a mistake.
 * Only flat arms: letters that stand on their legs or close on themselves
 * are not here, and never fade. */
type Side = 'left' | 'right';
export const FADES: Record<string, Side[]> = {
  C: ['right'], E: ['right'], F: ['right'], L: ['right'], T: ['left', 'right'], S: ['left', 'right'], Z: ['left', 'right'],
  2: ['left', 'right'], 5: ['left', 'right'], 3: ['left'], 7: ['left'],
};
/** How good it looks, 0 to 1. A text needs one of the good ones to fade at all. */
const GRACE: Record<string, number> = { C: 1, E: 1, S: 1, Z: .95, F: .9, T: .85, 2: .9, 5: .9, 3: .7, 7: .6, L: .6 };

/** Whether a text has a letter that looks good fading, and others to stay whole beside it. What reads the same both ways has no end to fade. */
export const fades = (letters: Letter[]) => letters.filter(l => l.ch !== ' ').length > 1 && !mirrored(letters.map(l => base(l.ch))) && letters.some(l => (GRACE[base(l.ch)] ?? 0) >= .7);

/** The letters that fade in a piece at rest: the best few, apart from each other, with arms long enough for it. */
export function fading(cells: Cell[], before: ReadonlySet<number>): Set<number> {
  // Only the letters that lead the piece: on a small one it looks like dirt.
  const largest = Math.max(...cells.map(c => c.w * c.h)), list = cells.flatMap((c, i) => {
    const sides = FADES[base(c.ch)], was = before.has(c.id) ? .12 : 0;
    if (!sides || c.hole) return [];
    const shape = c.w / c.h, size = c.w * c.h / largest;
    if (shape < (base(c.ch) === 'T' ? 1.3 : .75) - was || size < .5 - was) return [];
    // At the end of a row the piece itself dissolves.
    const last = !cells.some(o => o.x > c.x && o.y < c.y + c.h && c.y < o.y + o.h);
    return [{ i, c, score: GRACE[base(c.ch)]! + .5 * size + .25 * Math.min(1.5, shape) + (last ? .35 : 0) + was }];
  }).sort((a, b) => b.score - a.score);
  const chosen: typeof list = [], most = Math.max(1, Math.round(cells.length / 6));
  for (const one of list) if (chosen.length < most && !chosen.some(o => Math.abs(o.i - one.i) < 2)) chosen.push(one);
  return new Set(chosen.map(o => o.c.id));
}

/** Reads the same both ways, so it is drawn the same both ways. */
export const mirrored = (signs: string[]) => signs.length > 1 && signs.every((s, i) => s === signs[signs.length - 1 - i]);
