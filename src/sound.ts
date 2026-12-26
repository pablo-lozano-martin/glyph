// Soft bubbles and a little air while the dials move, made on the spot. `Score` decides what is heard, `Sound` plays it.
import type { Mark } from './types.ts';

/** A round tone that slides up as it opens, or down when `up` is negative. `after` in seconds, `pan` from -1 to 1. */
export interface Bubble { after: number; pitch: number; pan: number; gain: number; up: number; long: number }
type Point = readonly [x: number, y: number];

const { abs, atan2, hypot, max, min, PI, random, round } = Math;
const PENTA = [0, 2, 4, 7, 9];
/** Whatever sounds at once is in tune: a scale of five notes from a low C. */
export const note = (k: number): number => 130.81 * 2 ** (Math.floor(k / 5) + PENTA[(k % 5 + 5) % 5] / 12);

/** How far a dot goes between two bubbles, and the most bubbles in a chord. */
const NOTCH = { form: .13, look: .15 }, CHORD = 10;

export class Score {
  private last: { form: Point; look: Point } | null = null;
  private gone = { form: 0, look: 0 };
  private open = false;

  /** What the frame sounds like. `air` is 0 when nothing moves and 1 in a gust. */
  step(form: Point, look: Point, marks: readonly Mark[], dt: number): { bubbles: Bubble[]; air: number } {
    const now = { form, look }, was = this.last, bubbles: Bubble[] = [], size = max(0, ...marks.map(m => m.r));
    this.last = now;
    if (!was) { this.open = size > .02; return { bubbles, air: 0 }; }
    let air = 0;
    for (const dial of ['form', 'look'] as const) {
      const [x, y] = now[dial], d = hypot(x - was[dial][0], y - was[dial][1]), pace = dt > 0 ? d / dt : 0;
      air = max(air, min(1, pace / 2.6));
      this.gone[dial] += d;
      if (this.gone[dial] < NOTCH[dial]) continue;
      this.gone[dial] %= NOTCH[dial]; // one at a time, however far it went
      const gain = .05 + .09 * min(1, pace / 3);
      // The letters bubble like water, higher where they are thin. The colours go up the scale around their dial.
      bubbles.push(dial === 'form' ? { after: 0, pitch: 170 + 60 * (1 - y) + 70 * (x + 1) + 28 * (random() - .5), pan: -.4, gain, up: .5, long: .9 }
        : { after: 0, pitch: note(5 + round((atan2(x, -y) / (2 * PI) + 1) % 1 * 6)), pan: .4, gain: gain * .8, up: .22, long: 1 });
    }
    // The motifs beside the letters open one after another, and close together.
    if (!this.open && size > .02) {
      this.open = true;
      const n = min(CHORD, marks.length), low = n === 1 ? -2 : n < 5 ? 1 : 3, each = min(.07, .5 / n);
      for (let k = 0; k < n; k++) bubbles.push({ after: k * each, pitch: note(low + k), pan: (marks[k].x - .5) * 1.4, gain: n === 1 ? .16 : n < 5 ? .1 : .06, up: .7, long: n === 1 ? 1.2 : 1 });
    } else if (this.open && size < .01) {
      this.open = false;
      bubbles.push({ after: 0, pitch: note(4), pan: 0, gain: .05, up: -.45, long: .9 });
    }
    return { bubbles, air };
  }
}

/** The sound of a letter that comes, or of one that goes. `at` is its place in the text, 0..1. */
export const key = (comes: boolean, at: number): Bubble =>
  ({ after: 0, pitch: note(5 + round(at * 6)), pan: (at - .5) * .8, gain: comes ? .08 : .035, up: comes ? .4 : -.4, long: comes ? 1 : .7 });

/** The first letters taking their places: one run up the scale, from left to right, and a low one to land on. */
export function arrival(letters: number): Bubble[] {
  const n = min(9, letters), each = min(.055, .36 / n);
  return [...Array.from({ length: n }, (_, i) => ({ ...key(true, 0), after: i * each, pitch: note(3 + i), pan: ((i + .5) / n - .5) * .9, gain: .07 })),
    ...n ? [{ after: n * each, pitch: note(0), pan: 0, gain: .1, up: .5, long: 1.2 }] : []];
}

const LEVEL = .675, QUIET = 4000;

export class Sound {
  private ctx: AudioContext | null = null;
  private soft!: AudioNode;
  private wind!: { gain: AudioParam; tone: AudioParam };
  private out!: GainNode;
  private air = 0;
  private rest = 0;
  private on: boolean;
  blocked = false;

  constructor(on: boolean) {
    this.on = on;
    // Browsers only let a page be heard after a click, a tap or a key.
    for (const e of ['pointerdown', 'pointerup', 'keydown']) addEventListener(e, () => this.wake(), { capture: true, passive: true });
    document.addEventListener('visibilitychange', () => { if (document.hidden) void this.ctx?.suspend(); });
  }

  get audible(): boolean { return this.on; }
  set audible(on: boolean) {
    this.on = on;
    if (this.ctx) this.out.gain.setTargetAtTime(on ? LEVEL : 0, this.ctx.currentTime, .02);
    if (on) { this.wake(); this.play([key(true, .5)]); }
  }

  /** Plays as the page opens. Most browsers do not let a page be heard before it is touched, and then `blocked` stays true. */
  open(bubbles: readonly Bubble[]): void {
    this.wake();
    const from = performance.now();
    this.blocked = this.on;
    this.ctx?.resume().then(() => { if (performance.now() - from < 250) { this.blocked = false; this.play(bubbles); } }, () => {});
  }

  play(bubbles: readonly Bubble[], air = 0): void {
    const ctx = this.ctx;
    if (!this.on || !ctx || !bubbles.length && air < .02 && !this.air) return;
    this.wake();
    if (ctx.state !== 'running') return; // or they would all burst together later
    for (const b of bubbles) this.bubble(b, ctx);
    const goal = air < .02 ? 0 : air;
    if (goal === this.air || goal && abs(goal - this.air) < .02) return;
    const slow = goal > this.air ? .14 : .22; // it swells with the gust and dies away after it
    this.air = goal;
    this.wind.gain.setTargetAtTime(goal ** 1.3 * .065, ctx.currentTime, slow);
    this.wind.tone.setTargetAtTime(210 + 780 * goal, ctx.currentTime, slow);
  }

  /** The audio device sleeps while there is nothing to hear. */
  private wake(): void {
    if (!this.on || document.hidden) return;
    try {
      if (!this.ctx) this.build(this.ctx = new AudioContext());
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
    } catch { this.on = false; return; } // a browser without sound
    clearTimeout(this.rest);
    this.rest = window.setTimeout(() => { void this.ctx!.suspend(); }, QUIET);
  }

  private build(ctx: AudioContext): void {
    const filter = (type: BiquadFilterType, frequency: number, Q: number) => new BiquadFilterNode(ctx, { type, frequency, Q });
    const noise = ctx.createBuffer(2, 3 * ctx.sampleRate, ctx.sampleRate);
    for (const side of [0, 1]) { const d = noise.getChannelData(side); for (let i = 0; i < d.length; i++) d[i] = random() - .5; }
    // Nothing sharp gets out.
    this.out = new GainNode(ctx, { gain: this.on ? LEVEL : 0 });
    this.soft = filter('lowpass', 2600, .5);
    this.soft.connect(this.out).connect(ctx.destination);
    const air = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true }), tone = filter('bandpass', 210, .75), gain = new GainNode(ctx, { gain: 0 });
    air.connect(tone).connect(filter('lowpass', 900, .5)).connect(gain).connect(this.soft);
    air.start();
    this.wind = { gain: gain.gain, tone: tone.frequency };
  }

  private bubble({ after, pitch, pan, gain, up, long }: Bubble, ctx: AudioContext): void {
    const t = ctx.currentTime + after + .005, d = long * .036 * (450 / pitch) ** .55, end = t + d * 7;
    const tone = new OscillatorNode(ctx, { frequency: pitch * (1 - up / 2) }), swell = new GainNode(ctx, { gain: 0 }), place = new StereoPannerNode(ctx, { pan });
    tone.frequency.setTargetAtTime(pitch * (1 + up / 2), t, d * .8);
    swell.gain.setValueAtTime(0, t);
    swell.gain.linearRampToValueAtTime(gain, t + .012);
    swell.gain.setTargetAtTime(0, t + .012, d);
    tone.connect(swell).connect(place).connect(this.soft);
    tone.start(t); tone.stop(end);
  }
}
