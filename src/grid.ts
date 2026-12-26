// One grid for the whole piece. Black is a single line everywhere, rows end where motifs end, and two seams that nearly meet do meet.
// It works on the piece at rest and tells each letter how far to move, so whatever moves keeps moving smoothly.
import { base, mirrored } from './magic.ts';
import { lap, room } from './letters.ts';
import { Spring } from './spring.ts';
import type { Aside, Cell, Rect, Scene, Style } from './types.ts';

const { abs, log, max, min, round } = Math;
const EPS = 1e-6, PACE = 11;
type Box = [left: number, top: number, right: number, bottom: number];
const box = ({ x, y, w, h }: Rect): Box => [x, y, x + w, y + h];
const rect = ([a, b, c, d]: Box): Rect => ({ x: a, y: b, w: max(0, c - a), h: max(0, d - b) });

/** An edge of some ink. `side` is where the black lies: -1 before it, 1 after it. `across` is what it spans the other way. */
interface Edge { box: Box; k: number; side: 1 | -1; across: [number, number]; cell: Cell }
/** Edges that share a line of black, and move together. `at` is the middle of that line, `to` where it goes. */
interface Seam { at: number; to: number; edges: Edge[]; set: boolean }
/** Typical row height, closer to the small rows. Weighted by area, so a row being born weighs nothing. */
export function grain(cells: Cell[]): number {
  let area = 0, sum = 0;
  for (const c of cells) { const a = max(0, c.w * c.h); area += a; sum += a / Math.sqrt(max(c.h, 1e-9)); }
  return sum > 0 ? (area / sum) ** 2 : 1;
}

interface Piece { cell: Cell; own: Box; hole?: Box }

/** All the seams of one axis (0 vertical ones, 1 horizontal ones), in order, those around the block left out. */
function seams(pieces: Piece[], axis: 0 | 1, size: number, gap: number): Seam[] {
  const edges: Edge[] = [], add = (cell: Cell, b: Box, k: number, side: 1 | -1) => edges.push({ box: b, k, side, across: [b[1 - axis], b[3 - axis]], cell });
  for (const { cell, own, hole } of pieces) {
    add(cell, own, axis, -1); add(cell, own, axis + 2, 1);
    if (!hole) continue;
    // The hole of an L lies over its foot, the one of a T under its bar.
    const over = hole[1] < own[1] + EPS;
    if (axis) { add(cell, hole, 1, over ? -1 : 1); add(cell, hole, 3, over ? -1 : 1); } else { add(cell, hole, 0, 1); add(cell, hole, 2, 1); }
  }
  const middle = (e: Edge) => e.box[e.k] + e.side * gap / 2, list: Seam[] = [];
  for (const e of edges.sort((a, b) => middle(a) - middle(b))) {
    const last = list.at(-1), at = middle(e);
    if (last && abs(last.at - at) < EPS) last.edges.push(e); else list.push({ at, to: at, edges: [e], set: false });
  }
  // Between two words the line is wider: both sides are one seam.
  for (let i = 0; i < list.length - 1; i++) {
    const a = list[i], b = list[i + 1], ends = a.edges.filter(e => e.side > 0), starts = b.edges.filter(e => e.side < 0);
    if (ends.length < a.edges.length || starts.length < b.edges.length || b.at - a.at > (axis ? 0 : .12 * size)) continue;
    if (!ends.some(e => starts.some(s => e.across[0] < s.across[1] - EPS && s.across[0] < e.across[1] - EPS))) continue;
    if (a.at < EPS || b.at > size - EPS) continue;
    list.splice(i, 2, { at: (a.at + b.at) / 2, to: (a.at + b.at) / 2, edges: [...a.edges, ...b.edges], set: false });
  }
  return list.filter(s => s.at > EPS && s.at < size - EPS);
}

const move = (list: Seam[]) => { for (const { at, to, edges } of list) for (const e of edges) e.box[e.k] += to - at; };

/** Those not set follow the ones that are, in proportion. */
function follow(list: Seam[], size: number, gap: number): void {
  const fixed = [{ at: -gap / 2, to: -gap / 2 }, ...list.filter(s => s.set), { at: size + gap / 2, to: size + gap / 2 }];
  for (const s of list) if (!s.set) {
    const i = fixed.findIndex(f => f.at > s.at), a = fixed[i - 1], b = fixed[i];
    s.to = a.to + (s.at - a.at) * (b.to - a.to) / (b.at - a.at);
  }
}

/** For each place in `few`, one of `many`, in order. Both run between 0 and 1, ends left out. Cheapest change of proportions:
 * a letter suffers more from getting narrow (`narrow`: 1 if letters are the few, -1 if they are the many). */
function match(few: number[], many: number[], narrow: 1 | -1): { cost: number; picks: number[] } {
  const A = [0, ...few, 1], B = [0, ...many, 1], last = B.length - 1;
  let best = B.map((_, j) => ({ cost: j ? Infinity : 0, picks: [] as number[] }));
  for (let i = 1; i < A.length; i++) best = B.map((b, j) => {
    let least = { cost: Infinity, picks: [] as number[] };
    if (i === A.length - 1 ? j !== last : j === last) return least;
    for (let p = 0; p < j; p++) {
      const by = log((b - B[p]) / (A[i] - A[i - 1])), cost = best[p].cost + by * by * (by * narrow < 0 ? 2.5 : 1);
      if (cost < least.cost) least = { cost, picks: [...best[p].picks, j - 1] };
    }
    return least;
  });
  return { cost: best[last].cost, picks: best[last].picks.slice(0, -1) };
}

/** How many motifs, near `wish`, so that the seams that reach them fall between two of them. Sets those seams. */
function rule(list: Seam[], main: Seam[], size: number, gap: number, wish: number, was: number | undefined, spread: number): number {
  const whole = size + gap, at = main.map(s => (s.at + gap / 2) / whole), lines = (n: number) => Array.from({ length: n - 1 }, (_, i) => (i + 1) / n);
  let least = Infinity, count = wish, found: { picks: number[]; dense: boolean } | undefined;
  for (let n = max(wish > 3 ? 3 : 2, wish - spread); n <= wish + spread; n++) {
    const dense = main.length > n - 1, { cost: change, picks } = dense ? match(lines(n), at, -1) : match(at, lines(n), 1);
    const cost = change + .03 * (n - wish) ** 2 - (n === was ? .06 : 0) - (n === main.length + 1 ? .05 : 0);
    if (cost < least) { least = cost; count = n; found = { picks, dense }; }
  }
  found?.picks.forEach((k, i) => { const s = main[found!.dense ? k : i]; s.to = whole * (found!.dense ? i + 1 : k + 1) / count - gap / 2; s.set = true; });
  follow(list, size, gap);
  // The short ones between rows, if they are close to a line.
  const step = whole / count;
  for (const s of list) if (!s.set) {
    const line = round((s.to + gap / 2) / step) * step - gap / 2;
    if (abs(line - s.to) < .24 * step && line > EPS && line < size - EPS && !list.some(o => o !== s && abs(o.to - line) < .3 * step && o.edges.some(e => s.edges.some(f => f.cell === e.cell)))) { s.to = line; s.set = true; }
  }
  return count;
}

/** Two rows are as tall as each other, or clearly not. */
function level(list: Seam[], main: Seam[], size: number, gap: number): void {
  if (!main.length) return;
  const ends = [-gap / 2, ...main.map(s => s.at), size + gap / 2], tall = ends.slice(1).map((v, i) => ({ i, v: v - ends[i] })), out: number[] = [];
  tall.sort((a, b) => a.v - b.v);
  for (let i = 0, j = 0; i < tall.length; i = j) {
    while (j < tall.length && tall[j].v < 1.2 * tall[i].v) j++;
    const mean = tall.slice(i, j).reduce((a, t) => a + t.v, 0) / (j - i);
    for (const t of tall.slice(i, j)) out[t.i] = mean;
  }
  let y = -gap / 2;
  main.forEach((s, i) => { s.to = y += out[i]; s.set = true; });
  follow(list, size, gap);
}

/** Seams of different rows that nearly meet, meet. */
function meet(list: Seam[], near: number): void {
  const order = [...list].sort((a, b) => a.to - b.to);
  for (let i = 0; i < order.length; i++) {
    const group = [order[i]];
    while (i + 1 < order.length && order[i + 1].to - group[0].to < near && !(order[i + 1].set && group.some(s => s.set)) && !order[i + 1].edges.some(e => group.some(s => s.edges.some(f => f.cell === e.cell)))) group.push(order[++i]);
    if (group.length < 2) continue;
    const to = group.find(s => s.set)?.to ?? group.reduce((a, s) => a + s.to, 0) / group.length;
    for (const s of group) s.to = to;
  }
}

/** An L or a T is as thick as its style asks around the letters it holds, and they take the rest. */
function tuck(pieces: Piece[], style: Style, gap: number): void {
  const unit = grain(pieces.map(p => p.cell));
  const shift = (k: number, from: number, by: number, hole: Box) => { // whatever ends on that line moves with it
    for (const { own } of pieces) if (abs(own[k] - from) < EPS && own[0] > hole[0] - EPS && own[2] < hole[2] + EPS && own[1] > hole[1] - EPS && own[3] < hole[3] + EPS) own[k] += by;
  };
  for (const { own, hole } of pieces) if (hole) {
    const over = hole[1] < own[1] + EPS, stem = hole[0] - own[0], foot = over ? own[3] - hole[3] : hole[1] - own[1], [v, t] = lap(style, own[3] - own[1], unit, stem, foot);
    if (over) { shift(3, hole[3] - gap, foot - t, hole); hole[3] += foot - t; shift(0, hole[0] + gap, v - stem, [hole[0], hole[1], hole[2], hole[3]]); hole[0] += v - stem; } else { shift(1, hole[1] + gap, t - foot, hole); hole[1] += t - foot; }
  }
}

/** The least a letter keeps of its own thickness to be like the others. */
const LEAST = .7;
/** The stem and the bar a style asks of a letter. */
const wish = (style: Style, h: number, unit: number): [stem: number, bar: number] => { const T = style.weight * Math.sqrt(h * unit); return [T * style.stem, T * style.bar]; };
/** Letters as tall as each other have the same stems and the same bars, as thick as the one with the least room can take, or clearly not. */
function even(cells: Cell[], style: Style, unit = grain(cells)): Cell[] {
  const fit = cells.map(() => [1, 1] as [number, number]);
  const able = cells.map(c => { const want = wish(style, c.h, unit), has = room(base(c.ch), c.w, c.h); return c.hole || c.sun ? [1, 1] : want.map((v, k) => min(1, has[k] / v)); });
  const tall = cells.map((_, i) => i).sort((a, b) => cells[a].h - cells[b].h);
  for (let i = 0, j = 0; i < tall.length; i = j) {
    while (j < tall.length && cells[tall[j]].h < 1.12 * cells[tall[i]].h) j++;
    for (const k of [0, 1]) {
      let least = 0;
      // An I is all stem, whatever its width: it says nothing, and goes with the thickest.
      const like = tall.slice(i, j), rest = like.filter(n => cells[n].ch !== 'I').sort((a, b) => able[a][k] - able[b][k]);
      for (const n of rest) { if (able[n][k] * LEAST > least) least = able[n][k]; fit[n][k] = least; }
      for (const n of like) if (cells[n].ch === 'I') fit[n][k] = least || 1;
    }
  }
  return cells.map((c, i) => ({ ...c, fit: fit[i] }));
}

/** Gives a letter of a row another width. The others share what is left as they did. Not if it would change them too much. */
function resize(row: Piece[], one: Piece, to: number): boolean {
  const wide = one.own[2] - one.own[0], rest = row.reduce((a, p) => a + p.own[2] - p.own[0], 0) - wide, k = (rest + wide - to) / rest;
  if (!(k > .5 && k < 2)) return false;
  let x = row[0].own[0], end = x;
  row.forEach((p, j) => { const from = p.own[0], w = p.own[2] - from; x += j ? from - end : 0; end = p.own[2]; p.own[0] = x; x += p === one ? to : w * k; p.own[2] = x; });
  return true;
}

/** Letters in plain rows, side by side. */
function rows(pieces: Piece[]): Piece[][] {
  const out: Piece[][] = [];
  for (const p of pieces) {
    const row = out.at(-1), last = row?.at(-1)?.own;
    if (last && abs(last[1] - p.own[1]) < EPS && abs(last[3] - p.own[3]) < EPS && p.own[0] > last[0]) row!.push(p); else out.push([p]);
  }
  return out.filter(r => !r.some(p => p.hole));
}

interface Snapped { cells: Cell[]; count: number }

/** The same piece on its grid. `count` is how many motifs stand along the letters. */
function snap({ cells: loose, height, gap }: Scene, aside: Omit<Aside, 'amount'> | undefined, style?: Style, was?: number): Snapped {
  const pieces: Piece[] = loose.map(cell => ({ cell, own: box(cell), ...cell.hole && { hole: box(cell.hole) } }));
  const beside = aside?.side === 'left' || aside?.side === 'right', along = aside ? beside ? aside.rows : aside.cols : 1;
  let count = along;
  if (style) tuck(pieces, style, gap);

  const flat = seams(pieces, 1, height, gap), span = (s: Seam) => { const all = s.edges.map(e => e.across); return max(...all.map(a => a[1])) - min(...all.map(a => a[0])); };
  const full = flat.filter(s => span(s) > .45), edge = aside?.side === 'left' ? 0 : 1;
  if (beside && along > 1) {
    const touching = flat.filter(s => span(s) > .45 || s.edges.some(e => abs(e.across[edge] - edge) < EPS));
    count = rule(flat, touching, height, gap, along, was, along > 4 ? 2 : 1);
  } else level(flat, full, height, gap);
  move(flat);

  const locked = new Set<Cell>();
  for (const row of rows(pieces)) {
    // What reads the same both ways is drawn the same both ways.
    if (mirrored(row.map(p => base(p.cell.ch)))) {
      const a = row[0].own[0], z = row.at(-1)!.own[2], was = row.map(p => [p.own[0], p.own[2]] as const);
      // The same letter all along: an even row.
      if (row.length > 2 && row.every(p => p.cell.ch === row[0].cell.ch)) { const line = was[1][0] - was[0][1], w = (z - a - line * (row.length - 1)) / row.length; row.forEach((p, i) => { p.own[0] = a + i * (w + line); p.own[2] = p.own[0] + w; }); }
      else row.forEach((p, i) => { const [x, r] = was[i], [X, R] = was[was.length - 1 - i]; p.own[0] = (x + a + z - R) / 2; p.own[2] = (r + a + z - X) / 2; });
    }
    // Twins side by side are as wide as each other. Three in a row play with their sizes.
    const like = (i: number, j: number) => !!row[i] && !!row[j] && base(row[i].cell.ch) === base(row[j].cell.ch);
    for (let i = 1; i < row.length; i++) if (like(i - 1, i) && !like(i - 2, i) && !like(i, i + 1) && !row[i].cell.sun && !row[i - 1].cell.sun) {
      const a = row[i - 1].own, b = row[i].own, by = (b[2] - b[0] - a[2] + a[0]) / 2;
      a[2] += by; b[0] += by;
    }
    // An I is all stem: as wide as those of the others, when it nearly is.
    if (style && style.open === 1 && !style.heft && row.some(p => p.cell.ch === 'I') && row.some(p => p.cell.ch !== 'I')) {
      const now = pieces.map(p => ({ ...p.cell, ...rect(p.own) })), unit = grain(now), tall = row[0].own[3] - row[0].own[1];
      const thick = wish(style, tall, unit)[0] * even(now, style, unit)[pieces.findIndex(p => row.includes(p) && p.cell.ch === 'I')].fit![0];
      for (const p of row) { const w = p.own[2] - p.own[0]; if (p.cell.ch === 'I' && w > .55 * thick && w < 1.8 * thick) resize(row, p, thick); }
    }
    // A full disc is as wide as tall.
    const sun = row.find(p => p.cell.sun);
    if (sun && resize(row, sun, sun.own[3] - sun.own[1])) locked.add(sun.cell);
  }

  const upright = seams(pieces, 0, 1, gap);
  if (aside && !beside && along > 1) {
    const bottom = aside.side === 'bottom', touching = upright.filter(s => s.edges.some(e => bottom ? e.across[1] > height - EPS : e.across[0] < EPS));
    count = rule(upright, touching, 1, gap, along, was, 3);
  } else for (const s of upright) if (s.edges.some(e => locked.has(e.cell))) s.set = true;
  meet(upright, max(2.4 * gap, .034));
  move(upright);
  const cells = pieces.map(({ cell, own, hole }) => ({ ...cell, ...rect(own), ...hole && { hole: rect(hole) } }));
  return { count, cells: style ? even(cells, style) : cells };
}

/** The widest line that suits a letter, over its height and over its width. */
const LOW = .09, SLIM = .15;
const NONE = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], FULL = [1, 1] as const;

/** The grid in motion: what each letter moves to be on it, and how many motifs there are. */
export class Grid {
  private moves = new Map<number, Spring[]>();
  private count = new Spring(1, PACE);
  private key = '';
  private width = new Spring(0, PACE);
  /** The letters where they will rest. */
  cells: Cell[] = [];

  /** Width of the black, the same all over the piece. */
  get line(): number { return this.width.value; }

  /** Advances `dt` seconds towards the grid of the piece at rest, drawn by `at` with a line of the given width. Returns whether anything still moves. */
  step(at: (line: number) => Scene, style: Style, aside: Aside, dt: number, still: boolean): boolean {
    // No wider than the smallest letter can take inside, so that it never has to use a finer one.
    const wish = style.gap, wide = at(wish), line = min(wish, max(.4 * wish, wide.cells.reduce((a, c) => min(a, c.h * LOW, c.w * SLIM), Infinity))), rest = line === wish ? wide : at(line);
    const fresh = !this.moves.size;
    this.width.target = line;
    if (fresh || still) this.width.settle();
    const key = `${aside.side} ${aside.side === 'left' || aside.side === 'right' ? aside.rows : aside.cols}`, on = aside.amount > 0, same = key === this.key;
    const { cells, count } = snap(rest, on ? aside : undefined, style, same ? this.count.target : undefined);
    // Not before there are letters: the count would lean on one that nobody saw, and a link would not always bring the same piece.
    if (on && cells.length) { this.count.target = count; if (!same) this.count.settle(); this.key = key; }
    this.cells = cells;
    const to = new Map<number, number[]>();
    cells.forEach((c, i) => {
      const from = rest.cells[i], a = [...box(from), ...from.hole ? box(from.hole) : NONE.slice(0, 4), ...FULL], b = [...box(c), ...c.hole ? box(c.hole) : NONE.slice(0, 4), ...c.fit ?? FULL];
      to.set(c.id, b.map((v, k) => v - a[k]));
    });
    for (const [id, move] of to) {
      const own = this.moves.get(id) ?? NONE.map(() => new Spring(0, PACE));
      this.moves.set(id, own);
      own.forEach((s, k) => { s.target = move[k]; if (fresh || still) s.settle(); });
    }
    for (const id of this.moves.keys()) if (!to.has(id)) this.moves.delete(id);
    if (still) this.count.settle();
    return [this.count, this.width, ...[...this.moves.values()].flat()].map(s => s.step(dt)).some(Boolean);
  }

  /** The piece as it is now, on the grid as it is now. */
  lay(scene: Scene): Scene {
    const shift = (r: Rect, by: number[]) => rect(box(r).map((v, k) => v + by[k]) as Box);
    return { ...scene, cells: scene.cells.map(c => {
      const own = this.moves.get(c.id)?.map(s => s.value);
      return own ? { ...c, ...shift(c, own), fit: [1 + own[8], 1 + own[9]] as const, ...c.hole && { hole: shift(c.hole, own.slice(4)) } } : c;
    }) };
  }

  /** The motifs with their number along the letters, not whole while one arrives. */
  fit(aside: Aside): Aside {
    return aside.side === 'left' || aside.side === 'right' ? { ...aside, rows: this.count.value } : { ...aside, cols: this.count.value };
  }
}
