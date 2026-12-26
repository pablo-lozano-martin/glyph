// One curve rules both how corners turn and what the discs become, so letters and motifs always agree:
// |x|^n + |y|^n = 1 is a circle at 2 and a square far above.
const { SQRT2, PI } = Math;

export const ROUND = 2, SQUARE = 24;

/** How far the curve reaches along its diagonal. The same shape as a number that looks even to the eye, so this is what to blend. */
export const depth = (n: number) => 2 ** (-1 / n);
export const exponent = (d: number) => -1 / Math.log2(d);

/** Point of the quarter curve at t = 0..1, from (1, 0) to (0, 1). */
export function quarter(n: number, t: number): [number, number] {
  const a = t * PI / 2;
  return t <= 0 ? [1, 0] : t >= 1 ? [0, 1] : [Math.cos(a) ** (2 / n), Math.sin(a) ** (2 / n)];
}
const drawn = new Map<number, number[][]>();
/** The same curve in even steps, as x, y, x, y… A piece only has a few of them, so they are worked out once. */
export function course(n: number, steps: number): number[] {
  let own = drawn.get(n);
  if (!own) { if (drawn.size > 7) drawn.clear(); drawn.set(n, own = []); }
  return own[steps] ??= Array.from({ length: steps + 1 }, (_, i) => quarter(n, i / steps)).flat();
}
/** How much a bend's radius shrinks for each unit it moves inwards, so that a stroke keeps its width across the diagonal. 1 for circles. */
export const shrink = (n: number) => (SQRT2 - 1) / (SQRT2 * (1 - depth(n)));
/** Exponent for the bends of the letters. A true circle meets a straight with a kink the eye can see; a hair more eases into it. */
export const bend = (n: number) => Math.max(n, 2.2);

const STEPS = 28;

/** Adds a motif of radius `r` to a path. */
export function motif(c: Pick<CanvasRenderingContext2D, 'moveTo' | 'lineTo' | 'arc' | 'rect' | 'closePath'>, x: number, y: number, r: number, n: number): void {
  if (r <= 0) return;
  if (n > SQUARE * .98) return c.rect(x - r, y - r, 2 * r, 2 * r);
  if (n < ROUND * 1.005) { c.moveTo(x + r, y); c.arc(x, y, r, 0, 2 * PI); return c.closePath(); }
  const way = course(n, STEPS);
  for (let i = 0; i < 4 * STEPS; i++) {
    const at = i % STEPS * 2, u = way[at], v = way[at + 1], [a, b] = [[u, v], [-v, u], [-u, -v], [v, -u]][i / STEPS | 0];
    if (i) c.lineTo(x + r * a, y + r * b); else c.moveTo(x + r * a, y + r * b);
  }
  c.closePath();
}
