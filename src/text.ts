// The text as a living list: typed letters grow in and deleted ones shrink out, each keeping its identity while it lasts.
import type { Letter } from './types.ts';
import { Spring } from './spring.ts';

const { min } = Math;

interface Glyph { ch: string; /** Where it sits in the field's value. */ start: number; end: number }
interface Live extends Glyph { id: number; grow: Spring }

// Firefox had no segmenter until 2024. There, a character and its accents are enough.
const segments = 'Segmenter' in Intl ? new Intl.Segmenter(undefined, { granularity: 'grapheme' }) : null;

const split = (s: string) => segments ? [...segments.segment(s)] : [...s.matchAll(/\P{M}\p{M}*|\p{M}+/gu)].map(({ 0: segment, index }) => ({ segment, index }));

/** What takes no room on a page, as the joiners and soft hyphens that come with a paste. */
const UNSEEN = /^[\p{Cc}\p{Cf}\p{M}]+$/u;

/** One entry per letter to draw. Most characters give one; ß gives two. */
const read = (value: string): Glyph[] => split(value).flatMap(({ segment, index }) =>
  split(segment.normalize('NFC').toUpperCase()).map(({ segment: ch }) => ({ ch: /\s/.test(ch) ? ' ' : ch, start: index, end: index + segment.length })))
  .filter(({ ch }) => !UNSEEN.test(ch));

export class Text {
  private items: Live[] = [];
  private next = 0;

  /** Changes only what differs, between the common beginning and the common end. */
  set(value: string): void {
    const now = read(value), old = this.items.filter(i => i.grow.target);
    let a = 0, z = 0;
    while (a < min(old.length, now.length) && old[a].ch === now[a].ch) a++;
    while (z < min(old.length, now.length) - a && old[old.length - 1 - z].ch === now[now.length - 1 - z].ch) z++;
    old.slice(a, old.length - z).forEach(i => { i.grow.target = 0; });
    const fresh = now.slice(a, now.length - z).map(g => {
      const grow = new Spring(0, 14);
      grow.target = 1;
      return { ...g, id: this.next++, grow };
    });
    const at = z ? this.items.indexOf(old[old.length - z]) : this.items.length;
    this.items.splice(at, 0, ...fresh);
    this.items.filter(i => i.grow.target).forEach((i, n) => { i.start = now[n].start; i.end = now[n].end; });
  }

  step(dt: number, still: boolean): boolean {
    const moving = this.items.map(i => { if (still) i.grow.settle(); return i.grow.step(dt); }).some(Boolean);
    this.items = this.items.filter(i => i.grow.target || i.grow.value > .002);
    return moving;
  }

  get letters(): Letter[] {
    return this.items.map(({ id, ch, grow }) => ({ id, ch, presence: Math.max(0, Math.min(1, grow.value)) }));
  }

  /** The letters as they will be. */
  get lasting(): Letter[] {
    return this.items.filter(i => i.grow.target).map(({ id, ch }) => ({ id, ch, presence: 1 }));
  }

  /** The letters that will stay, with their place in the field. */
  get settled(): readonly { id: number; start: number; end: number }[] {
    return this.items.filter(i => i.grow.target);
  }
}
