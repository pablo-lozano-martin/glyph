import { Spring } from './spring.ts';
import { base as bare, mirrored } from './magic.ts';
import type { Cell, Compose, Letter, Rect, Scene } from './types.ts';

/*
 * The text is a ribbon and it is cut into zones, one under the other. A zone is a single row, or a column (a giant opening letter, or a
 * whole short word) with up to three rows beside it. `plan` takes the decisions, always whole: which words go together, which one
 * dominates, which L or T holds its neighbours. `compose` draws any plan, whole or half way: a cut inside a letter narrows it at the
 * end of a row while it widens at the start of the next. Rows and cells are born and die with zero area. `Flow` walks from one plan
 * to the next with springs, so the piece moves through half letters but never rests on one.
 */

/** Natural width of a letter one unit tall. */
const WIDTH: Record<string, number> = {
  I: .5, J: .82, M: 1.18, W: 1.18, O: 1, Q: 1, G: .98, L: .78, F: .8, E: .84, T: .9, Y: .92, 1: .64,
  '.': .34, ',': .34, ':': .34, '!': .36, '¡': .36, "'": .3, '"': .5, '-': .55, '(': .42, ')': .42, '=': .6, '_': .6, '*': .6, '€': .9, '%': 1, Æ: 1.25, Œ: 1.25,
};
/** How gladly it stretches, 0 to 1. */
const STRETCH: Record<string, number> = {
  E: 1, Z: .95, L: .9, T: .9, '-': .8, F: .75, H: .75, S: .5, U: .5, D: .5, N: .5, C: .45, B: .45, R: .45, M: .45,
  V: .35, Y: .35, J: .3, O: .15, Q: .1, I: 0, '.': 0, ',': 0, ':': 0, '!': 0, '¡': 0, "'": 0, '"': 0, '?': .1, '¿': .1, '(': 0, ')': 0, '*': 0, '%': .2, '&': .2,
};
/** How good it looks squat, 0 to 1. Anything not here never shares a column. */
const SQUAT: Record<string, number> = {
  O: 1, S: 1, E: 1, C: .95, U: .9, N: .9, I: .85, Z: .85, D: .85, Q: .8, B: .8, H: .75, M: .75, W: .7, G: .75, L: .6, A: .6, R: .6, P: .55,
  F: .4, J: .4, T: .4, X: .4, K: .35, V: .35, Y: .3,
  0: 1, 2: .9, 3: .9, 5: .9, 6: .9, 8: 1, 9: .9, 1: .5, 4: .5, 7: .5,
};
/** Width over height it can take before its sign is lost. */
const FLAT: Record<string, number> = { E: 3, Z: 3, S: 3, H: 3, T: 3, L: 3, F: 2.5, D: 2.5, C: 2.5, U: 2.5, N: 2.5, G: 2.3, P: 2.3, O: 2.3, I: .6, '!': .5, '-': 4, '=': 4, _: 5 };
const OPEN = /[VUYN]/; // two uprights and air between: a sliver of these cannot be read

const ZONES = 6, BESIDE = 3, CUTS = 1 + BESIDE; // each zone has the cut that ends its column, then one for each row. Unused ones have no height
const SEED = .004; // below this a letter is not there, so nothing moves when a dead one leaves the list
const WORD = 2, AIR = .15; // extra room between two words in a row: gaps, and times the height of the row
const STACK = .36; // natural width of two stacked letters, times what they measure side by side
const LEAST = 5; // gaps that fit in the narrowest letter
const FOOT = .3, BASE = .24; // height of an L's foot (or a T's bar) around the next letter, and around a whole group of rows

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const ramp = (x: number, a: number, b: number) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const or = (a: number, b: number) => a + b - a * b;
/** Shares `total` in proportion to `weights`, nobody above its limit (or below it). What does not fit in the limits goes to all, by `rest`. */
function pour(total: number, weights: number[], limits: number[], side: 1 | -1, rest: number[]): number[] {
  const n = weights.length, out = new Array<number>(n).fill(-1);
  let weight = 0, left = total;
  for (const w of weights) weight += w;
  const none = 1e-12 * weight;
  while (weight > none && (side > 0 || left > 0)) {
    const level = left / weight;
    let more = false;
    for (let i = 0; i < n; i++) if (out[i] < 0 && side * (level * weights[i] - limits[i]) > 0) { out[i] = limits[i]; left -= limits[i]; weight -= weights[i]; more = true; }
    if (!more) return out.map((x, i) => x < 0 ? level * weights[i] : x);
  }
  let all = 0, by = 0;
  for (let i = 0; i < n; i++) { all += limits[i]; by += rest[i]; }
  return limits.map((x, i) => side < 0 ? x * total / all : x + (total - all) * rest[i] / by);
}
const hosts = (base: string) => base === 'L' || base === 'T';

interface Item {
  id: number; ch: string; base: string; p: number;
  /** Mass on the ribbon, and where it starts. */
  m: number; at: number;
  /** Letters and word breaks before it, and 0..1 how much it opens a word. */
  count: number; words: number; opens: number;
  /** Appetite to be the wide one of its row, and how wide it can get. */
  pull: number; flat: number;
}

interface Text { items: Item[]; mass: number; count: number; words: number; peak: number }

function read(letters: Letter[]): Text {
  const items: Item[] = [];
  let mass = 0, count = 0, words = 0, spaced = 0, peak = 0;
  for (const { id, ch, presence } of letters) {
    const p = clamp((presence - SEED) / (1 - SEED));
    if (p <= 0) continue;
    if (ch.trim() === '') { spaced = or(spaced, p); continue; }
    const base = bare(ch);
    const opens = spaced * Math.min(1, count); // spaces before the first letter mean nothing
    words += opens * p;
    items.push({
      id, ch, base, p, m: p * (WIDTH[base] ?? .9), at: mass, count, words, opens,
      // The wave comes from the place in the text, so typing at the end leaves the start alone.
      pull: (STRETCH[base] ?? .4) + .4 * Math.sin(count * 2.4 + base.charCodeAt(0) * 1.7),
      flat: FLAT[base] ?? 2,
    });
    mass += items.at(-1)!.m; count += p; spaced *= 1 - p; peak = Math.max(peak, p);
  }
  return { items, mass, count, words, peak };
}

// ---------------------------------------------------------------- decisions

/** What each letter does. An L or T can hold the next letter, the second one too, or all the rows beside the column.
 * `stack`: the next letter stands under it.
 * `sun`: it is a full disc, in a square cell.
 * `star`: it outgrows the others, 1 the largest. `loud`: its whole word does, or gives way below 0. */
interface Role { one: number; two: number; all: number; stack: number; star: number; loud: number; sun: number }
const ROLE = ['one', 'two', 'all', 'stack', 'star', 'loud', 'sun'] as const;
const quiet: Role = { one: 0, two: 0, all: 0, stack: 0, star: 0, loud: 0, sun: 0 };

interface Plan {
  /** Positions on the ribbon, zone by zone: the end of the column, then the end of each row beside it. */
  cuts: number[];
  rows: number;
  /** For each zone: 0 its column is just the start of a row, 1 it stands beside the rows. */
  leads: number[];
  roles: Map<number, Role>;
}

/** Letters from `start` to `head` stand in a column if there are several `ends`, one for each row. */
interface Zone { start: number; head: number; ends: number[] }

/** A plan that does not depend on how far each letter has grown. */
interface Decision {
  rows: number; beside: number; zones: Zone[];
  /** For each cut, the letter after it. None at the end of the text. */
  next: (number | undefined)[];
  /** The same for each zone, by its first letter. */
  places: Map<number, (number | undefined)[]>;
  roles: Map<number, Role>;
}

/** The nearest whole number, but the one we had before if it is nearly as good. */
const whole = (x: number, before?: number) => before !== undefined && Math.abs(x - before) < .58 ? before : Math.round(x);
/** A number from 0 to 1 that looks like chance and is always the same for a letter in a place. */
const luck = (i: number, base: string) => { const x = Math.sin(i * 78.233 + base.charCodeAt(0) * 12.9898) * 43758.5453; return x - Math.floor(x); };
const row = (start: number, end: number): Zone => ({ start, head: start + 1, ends: [end] });
const stands = (z: Zone) => z.ends.length > 1;

/** Best places to cut the letters of a word into rows of the given sizes, without a letter left alone. */
function breaks(items: Item[], from: number, to: number, sizes: number[]): number[] {
  const start = (i: number) => i < to ? items[i].at : items[to - 1].at + items[to - 1].m;
  const spare = to - from > sizes.length + 1;
  let best = new Array<number>(to + 1).fill(Infinity);
  best[from] = 0;
  const back = sizes.map((size, r) => {
    const next = new Array<number>(to + 1).fill(Infinity), origin = new Array<number>(to + 1).fill(from);
    const left = sizes.length - 1 - r;
    for (let a = from + r; a < to; a++) if (best[a] < Infinity) for (let b = left ? a + 1 : to; b <= to - left; b++) {
      const c = best[a] + ((start(b) - start(a)) / size - 1) ** 2 + (spare && b - a === 1 ? 1 : 0);
      if (c < next[b]) { next[b] = c; origin[b] = a; }
    }
    best = next;
    return origin;
  });
  const ends = [to];
  for (let r = sizes.length - 1; r > 0; r--) ends.unshift(back[r][ends[0]]);
  return ends;
}

/** How many rows, from the wide and low to the crowded. */
const ideal = (mass: number, wish: number, rows: number) => {
  const few = Math.max(1, Math.sqrt(.26 * mass / wish));
  return mix(few, Math.max(few, Math.sqrt(1.9 * mass / wish)), clamp(rows));
};

/** A single word: broken freely, its first letter may open several rows. */
function alone({ items, mass, count }: Text, v: Compose, before?: Decision): Pick<Decision, 'rows' | 'beside' | 'zones'> {
  const n = items.length, d = items[0].m, rest = mass - d;
  const room = Math.min(BESIDE, n - 1, Math.floor(rest / 1.6)); // rows that the letters after the opening one can fill
  const beside = room < 2 ? (n === 3 && v.lead > .5 ? 2 : 1) : Math.min(room, whole(1 + clamp(v.lead) * (room - 1), before?.beside));
  let rows = Math.min(n, ZONES, whole(ideal(mass, wished(v.aspect, count), v.rows), before?.rows));
  rows = Math.min(Math.max(rows, beside), n - (beside > 1 ? 1 : 0));
  if (n === 4 && rows === 3 && beside === 1) rows = 2; // two pairs
  if (beside === 1) {
    const ends = breaks(items, 0, n, new Array<number>(rows).fill(mass / rows));
    return { rows, beside, zones: ends.map((end, r) => row(r ? ends[r - 1] : 0, end)) };
  }
  const line = (rest + d * beside * beside) / rows, share = 1 - Math.min(.6, d * beside / line);
  const full = rest / (share * beside + rows - beside);
  const ends = breaks(items, 1, n, Array.from({ length: rows }, (_, r) => r < beside ? share * full : full));
  return { rows, beside, zones: [{ start: 0, head: 1, ends: ends.slice(0, beside) }, ...ends.slice(beside).map((end, r) => row(ends[beside + r - 1], end))] };
}

interface Word { start: number; end: number; m: number }

/** Several words: each stays whole in its row or its column, and only a long one is broken, in rows of its own. The cheapest way wins. */
function phrase({ items, mass, count }: Text, words: Word[], v: Compose, before?: Decision): Pick<Decision, 'rows' | 'beside' | 'zones'> {
  const n = words.length, wish = wished(v.aspect, count), lead = clamp(v.lead), size = (w: Word) => w.end - w.start;
  const short = (i: number) => size(words[i]) <= 3;
  const together = (i: number) => short(i - 1) || short(i) ? .12 : .5; // two words in one row
  /** `load`: natural width of what the zone holds, for the height of one line. */
  interface Way { zones: Zone[]; lines: number; loads: number[]; cost: number; to: number }
  const ways = words.map((word, i) => {
    const list: Way[] = [], first = items[word.start];
    const add = (zones: Zone[], loads: number[], cost: number, to: number) => {
      const lines = zones.reduce((a, z) => a + z.ends.length, 0), z = zones[0], was = before?.places.get(first.id), now = [z.head, ...z.ends];
      const kept = was && was.length === now.length && now.every((i, k) => items[i]?.id === was[k]) ? .3 : 0;
      // Every text has its own taste, and it drifts over the map.
      const taste = .22 * Math.sin(6.3 * luck(z.ends[0] + 7 * lines, first.base) + 2.5 * v.tilt + 3 * v.swing + 2 * v.nest);
      list.push({ zones, loads, lines, cost: cost + taste - kept, to });
    };
    for (let j = i, load = 0, cost = 0; j < n; j++) {
      if (j > i) { cost += together(j); load += .5; }
      load += words[j].m;
      if (j > i && load > 14) break;
      add([row(word.start, words[j].end)], [load], cost, j + 1);
    }
    const rest = word.m - first.m, tail = size(word) - 1;
    for (let k = 2; k <= BESIDE; k++) {
      if (tail >= 2.5 * k) add([{ start: word.start, head: word.start + 1, ends: breaks(items, word.start + 1, word.end, new Array<number>(k).fill(rest / k)) }], [(first.m + rest / k / k) * k], .9 - 1.2 * lead, i + 1);
      if (tail >= 4 * k) {
        const ends = breaks(items, word.start, word.end, new Array<number>(k).fill(word.m / k));
        add(ends.map((end, r) => row(r ? ends[r - 1] : word.start, end)), ends.map(() => word.m / k), 1.2 - .06 * (tail - 8), i + 1);
      }
    }
    // The word in a column, the next ones in rows beside it.
    if (size(word) <= 6) {
      // In a long text three rows beside a word would be a footnote.
      const beside = (from: number, ends: number[], air: number, narrowest: number, widest: number, cost: number) => {
        if (ends.length > 1) add([{ start: word.start, head: word.end, ends }], [(word.m + .3 + 1 / air) * ends.length], .8 - 1.2 * lead + cost + (count > 12 && ends.length === BESIDE ? 2 : 0) + .15 * Math.log(widest / narrowest) ** 2 + 5 * Math.max(0, .32 - 1 / (1 + air * word.m)), from);
        if (ends.length === BESIDE) return;
        for (let j = from, load = 0, extra = 0; j < Math.min(n, from + 3); j++) {
          if (j > from) { extra += 1.5 * together(j); load += .5; }
          load += words[j].m;
          beside(j + 1, [...ends, words[j].end], air + 1 / load, Math.min(narrowest, load), Math.max(widest, load), cost + extra);
        }
      };
      beside(i + 1, [], 0, Infinity, 0, 0);
    }
    return list;
  });

  const aim = whole(Math.min(ZONES, ideal(mass, wish, v.rows)), before?.rows);
  let least = Infinity, zones: Zone[] = [], rows = 1;
  for (let lines = Math.max(1, aim - 1); lines <= Math.min(ZONES, aim + 2); lines++) {
    const price = (load: number) => { // like the others, and letters neither thin nor flat
      const shape = wish * lines / load;
      return .35 * Math.log(load * lines / mass) ** 2 + 5 * Math.max(0, .5 - shape) + 1.5 * Math.max(0, shape - 1.8);
    };
    const best = Array.from({ length: n + 1 }, () => new Array<number>(lines + 1).fill(Infinity)), from: (Way & { at: number })[][] = best.map(() => []);
    best[0][0] = 0;
    ways.forEach((list, i) => {
      for (const way of list) {
        let cost = way.cost;
        for (const load of way.loads) cost += price(load);
        for (let l = 0; l + way.lines <= lines; l++) {
          const all = best[i][l] + cost, to = l + way.lines;
          if (all < best[way.to][to]) { best[way.to][to] = all; from[way.to][to] = { ...way, at: i }; }
        }
      }
    });
    const cost = best[n][lines] + .3 * (lines - aim) ** 2;
    if (cost >= least) continue;
    least = cost; rows = lines; zones = [];
    for (let i = n, l = lines; i > 0;) { const way = from[i][l]; zones.unshift(...way.zones); i = way.at; l -= way.lines; }
  }
  // More words than there is room for: as even as can be.
  if (least === Infinity) { const per = Math.ceil(n / ZONES); rows = 0; for (let i = 0; i < n; i += per) { zones.push(row(words[i].start, words[Math.min(n, i + per) - 1].end)); rows++; } }
  return { rows, beside: 1, zones };
}

/** `letters` as they will be, each there or not. */
function decide(letters: Letter[], v: Compose, before?: Decision): Decision | undefined {
  const text = read(letters), { items } = text, n = items.length;
  if (!n) return before;
  const words: Word[] = [];
  items.forEach((it, i) => {
    if (!i || it.opens > .5) words.push({ start: i, end: i, m: 0 });
    const w = words.at(-1)!;
    w.end = i + 1; w.m += it.m;
  });
  const { rows, beside, zones } = words.length > 1 ? phrase(text, words, v, before) : alone(text, v, before);
  const next: (number | undefined)[] = [], id = (i: number) => items[i]?.id;
  for (let z = 0; z < ZONES; z++) {
    const { head, ends } = zones[z] ?? row(n, n);
    next.push(id(head));
    for (let r = 0; r < BESIDE; r++) next.push(id(ends[Math.min(r, ends.length - 1)]));
  }

  // Each L and T gives in at its own moment, so half way along `nest` some hold and some do not.
  const roles = new Map<number, Role>(), same = n > 2 && mirrored(items.map(it => it.base));
  for (const zone of zones) for (let i = zone.start; i < zone.ends.at(-1)!; i++) {
    const it = items[i], was = before?.roles.get(it.id), at = .25 + .4 * (it.count * .618 % 1);
    const column = stands(zone) && i < zone.head, giant = column && zone.head === zone.start + 1 && !(items[i + 1].opens > .5);
    // No room for an accent under a bar, and what reads the same both ways has nobody to hold.
    const bare = (k: number) => it.base !== 'T' || !items[k] || items[k].ch === items[k].base;
    const reach = (edge: number, held?: number) => hosts(it.base) && !same && bare(i + 1) && v.nest > edge + (held ? -.03 : .03) ? 1 : 0;
    const first = reach(at, was && (was.one || was.all));
    roles.set(it.id, { ...quiet, one: column ? 0 : first, two: column || it.base !== 'T' || !bare(i + 2) ? 0 : reach(at + .25, was?.two), all: giant ? first : 0 });
  }
  const places = new Map(zones.map(z => [items[z.start].id, [id(z.head), ...z.ends.map(id)]]));
  const decision = { rows, beside, zones, next, places, roles };
  const loud = words.length > 1 ? voices(items, words, v, decision, before) : undefined;
  stars(items, v, decision, loud, before);
  if (v.stack > .1) for (const id of stacks(letters, v, decision, before)) roles.set(id, stacked(roles.get(id)!));
  const sun = v.sun > .5 ? dawn(letters, v, decision, before) : undefined;
  if (sun !== undefined) roles.set(sun, { ...quiet, loud: roles.get(sun)!.loud, sun: 1 });
  return decision;
}

/** One word dominates, and the little ones give way. */
function voices(items: Item[], words: Word[], v: Compose, { zones, roles }: Decision, before?: Decision): Word {
  const n = words.length, giants = new Set(zones.filter(stands).map(z => z.start));
  const score = (w: Word, i: number) => .8 * luck(i, items[w.start].base) + (w.end - w.start > 3 ? .5 : 0) + .5 * v.tilt * (2 * i / (n - 1) - 1)
    + (giants.has(w.start) ? .5 : 0) + ((before?.roles.get(items[w.start].id)?.loud ?? 0) > 0 ? .12 : 0);
  const scores = words.map(score), loud = words[scores.indexOf(Math.max(...scores))];
  for (const w of words) for (let i = w.start; i < w.end; i++) roles.get(items[i].id)!.loud = w === loud ? 1 : w.end - w.start < 3 ? -.6 : 0;
  return loud;
}

/** Someone has to dominate in a short word on a row of its own, and letters that repeat themselves need different sizes. */
function stars(items: Item[], v: Compose, { zones, roles }: Decision, loud?: Word, before?: Decision): void {
  const n = items.length, base = (i: number) => items[i]?.base, star = (i: number, much: number) => { roles.get(items[i].id)!.star = much; };
  let run = false;
  for (let i = 0, k = 0; i < n; i = k) {
    while (k < n && base(k) === base(i)) k++;
    if (k - i < 3) continue;
    const first = Math.floor(luck(k - i, base(i)!) * 3);
    for (let j = i; j < k; j++) star(j, [1, 0, .4][(j - i + first) % 3]);
    run = true;
  }
  const was = !!before && [...before.roles.values()].some(role => role.star > 0);
  const zone = zones.find(z => !loud || z.start === loud.start), end = zone?.ends[0] ?? 0, size = zone ? end - zone.start : 0;
  if (run || !zone || stands(zone) || size !== (loud ? loud.end - loud.start : n) || size < 3 || size > 6 || v.swing < (was ? .45 : .5)) return;
  let best = -1, most = -1;
  for (let i = zone.start; i < end; i++) {
    const it = items[i], twin = size > 3 && (base(i - 1) === it.base || base(i + 1) === it.base); // those are a pair
    const score = luck(i, it.base) + .3 * (STRETCH[it.base] ?? .4);
    if ((WIDTH[it.base] ?? .9) >= .7 && !twin && !roles.get(it.id)!.one && score > most) { best = i; most = score; }
  }
  if (best >= 0) star(best, 1);
}

const stacked = (role: Role): Role => ({ ...role, one: 0, two: 0, stack: 1 });

/** The letters that take the next one under them: pairs that look good squat, in the tall rows, where the row would read as a fence. */
function stacks(letters: Letter[], v: Compose, decision: Decision, before?: Decision): number[] {
  const text = read(letters), { items } = text, n = items.length;
  if (n < 4) return [];
  const free = items.map(() => true); // columns stay as they are
  for (const z of decision.zones) if (stands(z)) free.fill(false, z.start, z.head);
  const chosen: number[] = [], draw = (roles = decision.roles) => compose(letters, v, .012, locate({ ...decision, roles }, text)).cells;
  const cells = draw(), tallest = Math.max(...cells.filter((_, i) => free[i]).map(c => c.h));
  const together = (i: number) => free[i] && i + 1 < n && cells[i + 1].x > cells[i].x
    && cells[i].y < cells[i + 1].y + cells[i + 1].h - 1e-9 && cells[i + 1].y < cells[i].y + cells[i].h - 1e-9;
  const nests = (i: number) => decision.roles.get(items[i].id)!.star > 0 || !!cells[i].hole || i > 0 && !!cells[i - 1].hole && together(i - 1);
  const pairs = items.flatMap((a, i) => {
    const b = items[i + 1], was = !!before?.roles.get(a.id)?.stack;
    if (!b || b.opens > .5 || !together(i) || nests(i) || nests(i + 1)) return [];
    if (!together(i - 1) && !together(i + 1)) return []; // a row of two would turn into two rows
    const fit = Math.min(SQUAT[a.base] ?? 0, SQUAT[b.base] ?? 0) + (a.base === b.base ? .35 : 0), { h } = cells[i];
    const need = .05 + .45 * clamp(1.1 - fit) + .2 * (a.count * .618 % 1) - (was ? .1 : 0);
    return fit >= .45 && v.stack > need && h > (was ? .7 : .8) * tallest && h > (was ? .17 : .19) ? [{ i, was, need }] : [];
  }).sort((a, b) => a.need - b.need);
  for (const { i, was } of pairs) {
    if (chosen.length >= Math.max(1, Math.round(n / 6))) break;
    if (chosen.some(j => Math.abs(i - j) < 3)) continue;
    const ids = [...chosen, i].map(j => items[j].id), slack = was ? .1 : 0;
    const drawn = draw(new Map([...decision.roles].map(([id, role]) => [id, ids.includes(id) ? stacked(role) : role])));
    if ([...chosen, i].flatMap(j => [drawn[j], drawn[j + 1]]).every(c => c.w < (1.9 + slack) * c.h && c.w > (.5 - slack) * c.h)) chosen.push(i);
  }
  return chosen.map(i => items[i].id);
}

/** The O that turns into a disc: the one with the most room, if what is left still reads and its neighbours keep their shape. */
function dawn(letters: Letter[], v: Compose, decision: Decision, before?: Decision): number | undefined {
  const text = read(letters), { items } = text;
  let best: number | undefined, most = 0;
  items.forEach((it, i) => {
    if (it.ch !== 'O' && it.ch !== '0') return;
    let a = i, z = i + 1;
    while (a > 0 && items[a].opens < .5) a--;
    while (z < items.length && items[z].opens < .5) z++;
    if (z - a < 3 || items.slice(a, z).every(o => o.base === it.base || o.base === 'I')) return;
    const was = before?.roles.get(it.id)?.sun ? .1 : 0, prior = items[i - 1], role = decision.roles.get(it.id)!, under = prior && decision.roles.get(prior.id)!.stack;
    if (role.stack || under) return;
    const cells = compose(letters, v, .012, locate({ ...decision, roles: new Map([...decision.roles, [it.id, { ...quiet, loud: role.loud, sun: 1 }]]) }, text)).cells, own = cells[i];
    const beside = cells.filter(c => c !== own && c.y < own.y + own.h - 1e-9 && own.y < c.y + c.h - 1e-9);
    const row = beside.filter(c => !c.hole && Math.abs(c.y - own.y) + Math.abs(c.h - own.h) < 1e-9); // they take what the disc leaves
    if (!row.length || own.w < (.94 - was) * own.h || cells.some((c, k) => c.w > (1.9 + was) * c.h && (decision.roles.get(c.id)!.stack || k > 0 && decision.roles.get(cells[k - 1].id)!.stack)) || beside.some(c => c.w < (/[I1.,!':]/.test(c.ch) ? .16 : .42 - was) * c.h)) return;
    const score = own.h + was + .001 * i;
    if (score > most) { most = score; best = it.id; }
  });
  return best;
}

function locate({ rows, zones, next, roles }: Decision, { items, mass }: Text): Plan {
  const at = new Map(items.map(it => [it.id, it.at]));
  return { rows, leads: Array.from({ length: ZONES }, (_, z) => zones[z] && stands(zones[z]) ? 1 : 0), roles, cuts: next.map(id => id === undefined ? mass : at.get(id) ?? mass) };
}

const none: Plan = { cuts: new Array<number>(ZONES * CUTS).fill(0), rows: 1, leads: new Array<number>(ZONES).fill(0), roles: new Map() };

/** The composition a text comes to rest on. */
export function plan(letters: Letter[], v: Compose): Plan {
  const as = (whole: (p: number) => number) => decide(letters.map(l => ({ ...l, presence: whole(l.presence) })), v);
  const decision = as(Math.round) ?? as(Math.ceil);
  return decision ? locate(decision, read(letters)) : none;
}

const PACE = 9;

const each = <T>(make: (key: keyof Role) => T) => Object.fromEntries(ROLE.map(k => [k, make(k)])) as Record<keyof Role, T>;

/** The plan in motion. */
export class Flow {
  private text: Text = read([]);
  private fate = new Map<number, { presence: number; stays: boolean }>();
  private decision: Decision | undefined;
  /** What the decision answers, and for how many frames it has been the same. */
  private asked = '';
  private same = 0;
  private cuts: Spring[] = [];
  private rows = new Spring(1, PACE);
  private leads = Array.from({ length: ZONES }, () => new Spring(0, PACE));
  private headMoves = this.leads.map(() => false);
  private roles = new Map<number, Record<keyof Role, Spring>>();

  /** Advances `dt` seconds towards the best plan for these letters. Returns whether it still moves. */
  step(letters: Letter[], v: Compose, dt: number, still: boolean): boolean {
    // A letter that grows is here to stay, one that shrinks is already gone from the plan.
    const fate = new Map<number, { presence: number; stays: boolean }>();
    for (const { id, presence } of letters) {
      const was = this.fate.get(id);
      fate.set(id, { presence, stays: !was || presence > was.presence || presence === was.presence && was.stays });
    }
    this.fate = fate;
    const text = read(letters), old = this.text;
    this.text = text;
    if (!text.items.length) { this.cuts = []; this.roles.clear(); this.decision = undefined; this.asked = ''; return false; }
    const asked = letters.map(l => fate.get(l.id)!.stays ? l.id : '').join() + Object.values(v);
    this.same = asked === this.asked ? this.same + 1 : 0;
    this.asked = asked;
    // A decision leans on the one before, so it may take a few turns. Now and then two of them would take turns for ever.
    if (this.same < 6) this.decision = decide(letters.map(l => ({ ...l, presence: fate.get(l.id)!.stays ? 1 : 0 })), v, this.decision);
    const to = this.decision ? locate(this.decision, text) : plan(letters, v);

    const jump = still || !this.cuts.length;
    if (!this.cuts.length) this.cuts = to.cuts.map(c => new Spring(c, PACE));
    const springs = [...this.cuts, this.rows, ...this.leads];
    const now = new Map(text.items.map(it => [it.id, it]));
    this.cuts.forEach((s, i) => { s.value = carry(s.value, old, text, now, to.cuts[i]); });
    // Outside a column it makes no difference which letter is the head.
    this.leads.forEach((lead, z) => {
      if (lead.value !== 0 || this.headMoves[z]) return;
      const head = this.cuts[z * CUTS];
      head.target = Math.min(to.cuts[z * CUTS], this.cuts[z * CUTS + 1].value); head.settle();
    });
    this.cuts.forEach((s, i) => { s.target = to.cuts[i]; });
    this.rows.target = to.rows; this.leads.forEach((s, z) => { s.target = to.leads[z]; });

    for (const id of this.roles.keys()) if (!fate.has(id)) this.roles.delete(id);
    for (const { id } of text.items) {
      const role = to.roles.get(id) ?? quiet, own = this.roles.get(id) ?? each(k => new Spring(role[k], PACE));
      this.roles.set(id, own);
      // A letter that leaves lets go of the others.
      for (const k of ROLE) { own[k].target = role[k]; springs.push(own[k]); }
    }
    if (jump) springs.forEach(s => s.settle());
    const moving = springs.map(s => s.step(dt));
    this.headMoves = this.leads.map((lead, z) => lead.value !== 0 || this.headMoves[z] && moving[z * CUTS]);
    return moving.some(Boolean);
  }

  /** Whether an O has turned into a disc, or is about to. */
  get sunny(): boolean { return !!this.decision && [...this.decision.roles.values()].some(r => r.sun); }

  /** Where these letters come to rest. */
  rest(letters: Letter[], v: Compose, gap: number): Scene {
    return this.decision ? compose(letters, v, gap, locate(this.decision, read(letters))) : { height: 1, gap: 0, cells: [], marks: [] };
  }

  scene(letters: Letter[], v: Compose, gap: number): Scene {
    const roles = new Map([...this.roles].map(([id, own]) => [id, each(k => own[k].value)]));
    return compose(letters, v, gap, { cuts: this.cuts.map(c => c.value), rows: this.rows.value, leads: this.leads.map(s => s.value), roles });
  }
}

/** Keeps a place in the text while letters grow, shrink, arrive and leave. Where letters have arrived it takes the side of `target`. */
function carry(x: number, from: Text, to: Text, now: Map<number, Item>, target: number): number {
  let lo = 0, hi = to.mass;
  for (const was of from.items) {
    const it = now.get(was.id);
    if (!it) continue;
    if (was.at + was.m <= x + 1e-9) lo = it.at + it.m;
    else if (was.at >= x - 1e-9) { hi = it.at; break; }
    else return it.at + it.m * (x - was.at) / was.m;
  }
  return clamp(target, lo, hi);
}

// ---------------------------------------------------------------- geometry

/** One or two letters stay close to a square. */
const wished = (aspect: number, count: number) => mix(1.1, aspect, ramp(count, .6, 4.5));

/** A letter, or the fraction `f` of it, in a row. */
interface Slot {
  it: Item; f: number; column: boolean; w: number; low: number; hard: number; keen: number; gap: number;
  /** Nested letters: who holds it, the room it makes, how far the foot is under it. */
  host: number; made: number; slid: number;
  /** An L or T: how firmly it holds, how much it is holding, how surely the coming letter is the first or the second after it. */
  grip: number; held: number; next: number; after: number;
  /** How firmly it takes the coming letter under it, how surely that is the next one, and what stands there: how much, how wide, which. */
  stack: number; near: number; full: number; bulk: number; under: { it: Item; m: number }[];
}

/** Tiles the letters into a block 1 wide. Continuous in every number of `v` and of the plan, in `gap` and in every presence. */
export function compose(letters: Letter[], v: Compose, gap: number, { cuts: raw, rows, leads, roles } = plan(letters, v)): Scene {
  const { items, mass, count, words, peak } = read(letters);
  if (!items.length) return { height: 1 / .95, gap: 0, cells: [], marks: [] };
  const swing = clamp(v.swing), wish = wished(v.aspect, count);

  // A stacked pair counts as one square. `held` and `under`: by the letter before.
  const widest: number[] = [];
  let held = 0, under = 0;
  for (const { id, p, flat } of items) {
    const { one, stack } = roles.get(id) ?? quiet;
    widest.push(p * mix(mix(flat, 1.2, one) * (1 - FOOT * held), .5, or(stack, under)));
    held = mix(held, one, p); under = mix(under, stack, p);
  }
  // Cuts in order, easing in and out of each letter they cross. Up to each: how wide the letters can get in all, and how much there is
  // of letters, of stars, of loud words.
  const cuts = [0], bends = [0], heads = [0], shine = [0], voice = [0];
  for (let r = 0, i = 0, last = 0, wide = 0, many = 0, stars = 0, louds = 0; r < raw.length; r++) {
    last = r === raw.length - 1 ? mass : clamp(raw[r], last, mass);
    for (; i < items.length - 1 && last > items[i].at + items[i].m; i++) {
      const { p, id } = items[i], { star, loud } = roles.get(id) ?? quiet;
      wide += widest[i]; many += p; stars += p * star; louds += p * loud;
    }
    const it = items[i], part = ramp((last - it.at) / it.m, .04, .96), { star, loud } = roles.get(it.id) ?? quiet;
    cuts.push(it.at + it.m * part);
    bends.push(wide + widest[i] * part); heads.push(many + it.p * part); shine.push(stars + it.p * part * star); voice.push(louds + it.p * part * loud);
  }

  // ---- How tall they are.
  const size = mix(.5, 1, swing); // how much larger a star is
  /** How much taller than its content asks, between two cuts. */
  const vigour = (a: number, b: number) => {
    const n = heads[b] - heads[a];
    return n <= 0 ? 1 : Math.exp(1.25 * clamp(v.tilt, -1, 1) * ((cuts[a] + cuts[b]) / mass - 1) + mix(.4, .75, swing) * (voice[b] - voice[a]) / n) * (1 + size * (shine[b] - shine[a]) / n);
  };
  const line = Math.max(1.4, .65 * mass / rows); // letters a row needs to reach its natural height
  const zones = leads.map((lead, z) => {
    const k = z * CUTS, start = cuts[k], split = cuts[k + 1], end = cuts[k + CUTS], d = split - start;
    // The head takes a column's width as soon as there is a second row beside it.
    const several = ramp(end - cuts[k + 2], 0, .5), enough = Math.min(line, .5 * (end - split));
    const alive: number[] = [], tall: number[] = [], floors: number[] = []; // is there a row at all, how tall, and under which height letters lose their sign
    let stack = 0;
    for (let r = k + 1; r < k + CUTS; r++) {
      const c = cuts[r + 1] - cuts[r], fed = c > 0 ? ramp(c, 0, enough) : 0, natural = c > 0 ? fed / c : 0;
      alive.push(ramp(c, 0, .3)); tall.push(natural * vigour(r, r + 1)); floors.push(c > 0 ? fed / (bends[r + 1] - bends[r]) : 0);
      stack += natural;
    }
    const all = end - start, content = d + (stack > 0 ? 1 / stack : 0), alone = ramp(all, 0, .3);
    /** The giant gives way when the letters beside it are cramped. */
    const narrow = (h: number) => { const wide = d * stack * clamp(1 / (h * content), .4, 1) ** .8; return stack > 0 ? wide / (1 + wide) : 1; };
    /** How firmly a letter of the column holds the rows beside it, once it has let go of the single letter it may have held. */
    const grasp = ({ id, at, m, p }: Item) => { const role = roles.get(id); return role ? Math.max(0, role.all - role.stack) * ramp(role.one, .5, 0) * clamp((Math.min(split, at + m) - Math.max(start, at)) / m) * p : 0; };
    let kept = 1; // of the height, over the foot or under the bar
    for (const it of items) { if (it.at >= split) break; kept *= 1 - BASE * ramp(grasp(it), 0, .5); }
    return {
      k, start, split, end, d, several, stands: or(lead, several), alive, tall, floors, alone, narrow, grasp,
      // The power below 1 keeps short rows from towering over the others.
      natural: all > 0 ? ramp(all, 0, line) * content ** -.7 * vigour(k, k + CUTS) : 0,
      low: (h: number) => all > 0 ? ramp(all, 0, clamp(mass / 5, 1.2, 3)) ** 2 * mix(1 / (bends[k + CUTS] - bends[k]), 1.5 * (floors[0] + floors[1] + floors[2]) * (1 - narrow(h)) / kept, or(lead, several)) : 0,
    };
  });

  const height = 1 / clamp(wish, Math.min(4.2, .36 * mass / rows ** 2), Math.max(.95, 1.9 * mass / rows ** 2));
  const most = Math.min(.1 * rows / (mass + words + 1), .12 * height / rows);
  const g = gap / (1 + (gap / most) ** 3) ** (1 / 3); // a crowded block closes its gaps
  /** The room a word leaves before it, in a row that tall. */
  const space = (h: number) => WORD * g + AIR * h * g / (g + .002);
  const steps: number[] = [];
  let room = height, before = 0, naturals = 0;
  for (const z of zones) { room -= steps[steps.length] = g * z.alone * before; before = or(before, z.alone); naturals += z.natural; }
  const heights = pour(room, zones.map(z => z.natural), zones.map(z => z.low(height * z.natural / naturals)), -1, zones.map(z => z.natural));

  const cells: Cell[] = [];
  let floor = 0;
  zones.forEach((zone, i) => { floor += steps[i]; if (zone.end > zone.start && heights[i] > 0) place(zone, floor, heights[i]); floor += heights[i]; });

  // The first letter typed, or a text being cleared, grows out of the centre of the block.
  const s = ramp(peak, 0, 1);
  const shrink = (q: Rect) => { q.x = .5 + (q.x - .5) * s; q.y = height / 2 + (q.y - height / 2) * s; q.w *= s; q.h *= s; };
  if (s < 1) for (const c of cells) { shrink(c); if (c.hole) shrink(c.hole); }
  return { height, gap: g * s, cells, marks: [] };

  // ---- Place the letters of a zone.
  function place({ k, start: opening, split, end, d, several, stands, alive, tall, floors, narrow, grasp }: typeof zones[number], ceiling: number, zoneHeight: number): void {
    const headWidth = narrow(zoneHeight), born = cells.length;
    // What is left for the rows beside the column. An L or T in it can hold them all: the foot takes the bottom, the bar the top.
    const seam = Math.min(g, .15 * zoneHeight);
    let top = ceiling, bottom = ceiling + zoneHeight;
    const column = new Map<number, { top: number; bottom: number; thick: number; slide: number }>();
    for (const it of items) {
      if (it.at >= split) break;
      if (it.at + it.m <= opening) continue;
      const grip = grasp(it), thick = BASE * (bottom - top);
      column.set(it.id, { top, bottom, thick, slide: ramp(grip, .5, 1) });
      if (it.base === 'T') top += (thick + seam) * ramp(grip, 0, .5); else bottom -= (thick + seam) * ramp(grip, 0, .5);
    }

    /** Lays the ribbon from a to b. The first row takes the column too. Returns where the column and its foot end. */
    function lay(a: number, b: number, x: number, y: number, w: number, h: number, first = false): { edge: number; foot: number } {
      const slots: Slot[] = [];
      if (h <= 0 || w <= 0 || !first && b <= a) return { edge: x, foot: x };
      let before = 0, close = 0, gaps = 0, last: Item | undefined; // `close`: comes right after a column
      const add = (it: Item, f: number, column: boolean) => {
        if (f <= 0) return;
        if (f > 1 - 1e-9) f = 1;
        const whole = f * it.p, holder = hosts(it.base), own = roles.get(it.id);
        const joined = 1 - it.opens;
        if (last && last !== it) for (const by of slots) if (by.it !== last) { // a word break passed on the way counts for all that follows
          const kept = 1 - last.opens * last.p;
          by.near *= kept; by.next *= kept; by.after *= kept;
        }
        last = it;
        // A letter goes under another the way it changes row: narrowing here while it grows there.
        for (let k = slots.length - 1, rest = f; k >= 0; k--) {
          const by = slots[k], part = rest * by.stack * by.near * joined;
          by.near *= 1 - whole;
          if (part <= 0) continue;
          by.under.push({ it, m: it.m * part }); by.bulk += it.m * part; by.full = or(by.full, part * it.p);
          rest -= part; f -= part;
        }
        const p = f * it.p, here = ramp(p, 0, .3);
        const s: Slot = { it, f, column, w: 0, low: 0, hard: 0, keen: 0, gap: here * before * (g + space(column ? zoneHeight : mix(h, .5 * zoneHeight, close)) * it.opens), host: -1, made: 0, slid: 0, held: 0, grip: holder ? p : 0, next: 1, after: 0,
          stack: own ? ramp(own.stack - Math.max(own.one, own.all), 0, 1) * ramp(p, .5, 1) * (column ? 1 - stands : 1) : 0, near: 1, full: 0, bulk: 0, under: [] };
        gaps += s.gap; before = or(before, here); close = mix(close, column ? stands : 0, here);
        for (let k = 0; k < slots.length; k++) {
          const by = slots[k], own = roles.get(by.it.id);
          if (by.grip <= .5 || !own) continue;
          const now = [by.next, by.after];
          by.after = by.after * (1 - whole) + (holder ? 0 : by.next * whole); by.next *= 1 - whole;
          const [next, after] = holder ? [by.next, by.after] : now; // an L or T blocks the way as it is typed
          // Up to .5 nothing moves, then the neighbour makes room, and from .75 the foot slides in. So two feet never reach for one letter.
          // An L or T is never nested itself, which would make the pattern of a whole chain hang on its first letter.
          const one = Math.max(0, own.one - own.stack) * (by.column ? 1 - several : 1); // a foot across the whole block would leave no room for the other rows
          // The rest of a letter that is leaving the column goes first under its own bar, or the bar would run over it.
          const held = by.it === it ? by.grip * mix(.5, 1, one) : by.grip * joined * (mix(.5, 1, one) * next + mix(.5, 1, Math.min(one, own.two)) * after);
          if (held <= .5 || f <= 0) continue;
          s.host = k;
          s.slid = ramp(held, .75, 1);
          s.made = ramp(held, .5, .75);
          by.held = or(by.held, here * s.slid);
        }
        if (f > 0) slots.push(s);
      };
      for (const it of items) {
        if (it.at + it.m <= (first ? opening : a)) continue;
        if (it.at >= b) break;
        if (first && it.at < split) add(it, clamp((Math.min(split, it.at + it.m) - Math.max(opening, it.at)) / it.m), true);
        add(it, clamp((Math.min(b, it.at + it.m) - Math.max(a, it.at)) / it.m), false);
      }
      if (!slots.length) return { edge: x, foot: x };

      // Widths: a readable minimum for everyone, then the slack goes by appetite. A letter that holds another keeps just its stem.
      const squeeze = Math.min(1, .24 * w / gaps), free = w - gaps * squeeze;
      const high = (s: Slot) => s.column ? zoneHeight : h;
      const plain = (s: Slot) => mix(s.it.m * s.f, STACK * (s.it.m * s.f + s.bulk), s.full);
      const share = (some: Slot[], width: number, weight: number) => {
        let bulk = 0, lows = 0, hard = 0, shares = 0;
        if (weight <= 0 || width <= 0) return;
        let many = 0;
        for (const s of some) { bulk += plain(s) * high(s); many += s.f * s.it.p; }
        const longest = (.2 + .8 / Math.max(1, many)) * width; // half a row for one letter is too much, a star aside
        const strength = 6 * swing / (1 + 1.6 * Math.max(0, width / bulk - .8));
        for (const s of some) {
          const bar = s.it.base === 'T', n = plain(s) * mix(1, bar ? .8 : .62, s.held);
          const star = roles.get(s.it.id)?.star ?? 0;
          const least = high(s) * mix(mix(.46, mix(.3, .42, s.full), swing) * n * (1 + size * star), (bar ? .4 : .32) * s.f * s.it.p, s.held);
          const airy = OPEN.test(s.it.base) && !s.column ? .36 * h * stands * (1 - s.held) * (1 - s.full) : 0; // beside the column
          const sun = roles.get(s.it.id)?.sun ?? 0, square = high(s) * s.f * s.it.p; // a disc is as wide as tall
          hard += s.hard = LEAST * g * s.f * s.it.p;
          lows += s.low = Math.max(0, mix(Math.max(least, airy * s.f * s.it.p), square, sun) - s.hard);
          shares += s.keen = n * Math.exp(strength * mix(mix(mix(s.it.pull + .4 * s.slid, 2, star), .35, s.full), 0, s.held));
        }
        const firm = Math.min(1, .94 * width / hard), kept = lows > 0 ? clamp((mix(.8, .7, swing) * width - hard * firm) / lows) : 0;
        const spare = width - hard * firm - lows * kept;
        const firsts = some.map(s => s.hard * firm + s.low * kept);
        const limits = some.map((s, i) => {
          const most = mix(mix(mix(s.it.flat, 1, s.full), 1.2, s.held), 1, roles.get(s.it.id)?.sun ?? 0) * high(s) * (1 - FOOT * s.made) * s.f * s.it.p;
          return Math.max(0, Math.min(some.length > 1 ? longest * (1 + .25 * (roles.get(s.it.id)?.star ?? 0)) : width, most) - firsts[i]);
        });
        const more = pour(spare, some.map(s => s.keen / shares), limits, 1, some.map(plain));
        some.forEach((s, i) => { s.w += weight * (firsts[i] + more[i]); });
      };
      for (const s of slots) s.gap *= squeeze;
      const head = slots.filter(s => s.column);
      let keen = 0;
      for (const s of head) keen += s.f * s.it.m / d * (1 - .3 * column.get(s.it.id)!.slide) * (1 + .5 * swing * (s.it.pull - .4));
      const wide = headWidth * keen / (headWidth * keen + 1 - headWidth), apart = head.length ? stands : 0;
      share(slots, free, 1 - apart);
      // A column gets its own width, and the letters beside it divide the rest.
      share(head, wide * free, apart);
      share(slots.filter(s => !s.column), free - wide * free, apart);

      const base = cells.length, placed: Cell[] = [];
      let edge = x, foot = x;
      for (const s of slots) {
        const at = s.column ? column.get(s.it.id)! : { top: y, bottom: y + h }, by = slots[s.host];
        x += s.gap;
        const cell: Cell = { id: s.it.id, ch: s.it.ch, x, y: at.top, w: s.w, h: at.bottom - at.top }, sun = roles.get(s.it.id)?.sun;
        if (sun) cell.sun = sun;
        if (by) {
          const holder = placed[s.host], thick = FOOT * holder.h, room = thick + Math.min(g, .3 * holder.h);
          const bar = by.it.base === 'T', over = bar ? holder.y + room - cell.y : cell.y + cell.h - (holder.y + holder.h - room);
          const less = clamp(over, 0, cell.h) * s.made;
          if (bar) cell.y += less;
          cell.h -= less;
          if (s.slid > 0) extend(holder, (s.gap + s.w) * s.slid, thick);
          if (by.column) foot = holder.x + holder.w;
        }
        cells.push(cell); placed.push(cell);
        x += s.w;
        if (s.column) edge = x;
        if (s.full > 0) {
          const share = .5 + .17 * swing * Math.sin(s.it.count * 1.9 + s.it.base.charCodeAt(0)), low = cell.h * share * s.full;
          const slit = Math.min(g, .1 * cell.h) * ramp(s.full, 0, .3);
          let left = cell.x;
          for (const { it, m } of s.under) {
            const w = cell.w * m / s.bulk;
            cells.push({ id: it.id, ch: it.ch, x: left, y: cell.y + cell.h - low, w, h: low });
            left += w;
          }
          cell.h -= low + slit;
        }
      }
      if (slots.some(s => s.under.length)) { // while letters come and go one may stand in two places: back to reading order
        const order = new Map(items.map((it, i) => [it.id, i]));
        cells.push(...cells.splice(base).sort((a, b) => order.get(a.id)! - order.get(b.id)!));
      }
      return { edge, foot: Math.max(foot, edge) };
    }

    let inner = bottom - top, seen = 0, stacked = 0;
    const steps: number[] = [];
    for (let r = 0; r < BESIDE; r++) { inner -= steps[r] = seam * alive[r] * seen; seen = or(seen, alive[r]); stacked += tall[r]; }
    const heights = stacked > 0 ? pour(inner, tall, floors.map(x => x * (1 - headWidth)), -1, tall) : [zoneHeight, 0, 0];

    let y = top, h = Math.max(1e-13, heights[0]);
    const { edge, foot } = lay(split, cuts[k + 2], 0, y, 1, h, true);
    for (let i = born; i < cells.length; i++) {
      const c = cells[i], own = column.get(c.id);
      if (!own || c.x >= edge) break;
      if (own.slide > 0) extend(c, (1 - c.x - c.w) * own.slide, own.thick);
    }
    let apart = 0, open = 1; // does a word end at the column?
    for (const it of items) if (it.at + it.m > split && open > 0) { const here = ramp(it.p * clamp((it.at + it.m - split) / it.m), 0, .3); apart += open * here * it.opens; open *= 1 - here; }
    const start = Math.min(1 - 1e-12, foot) + Math.min(.5 * (1 - foot), ramp(end - split, 0, .3) * (g + space(.5 * zoneHeight) * apart));
    for (let r = 1; r < BESIDE; r++) {
      y += h + steps[r];
      h = heights[r];
      lay(cuts[k + r + 1], cuts[k + r + 2], start, y, 1 - start, h);
    }
  }
}

/** Slides an L's foot or a T's bar further right. The hole is all that the letter gives up, hairline gaps included. */
function extend(cell: Cell, by: number, thick: number) {
  cell.hole ??= { x: cell.x + cell.w, y: cell.ch.startsWith('L') ? cell.y : cell.y + thick, w: 0, h: cell.h - thick };
  cell.hole.w += by;
  cell.w += by;
}
