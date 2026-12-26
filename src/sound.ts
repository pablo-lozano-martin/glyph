// Soft bubbles and a little air while the dials move, made on the spot. `Score` decides what is heard, `Sound` plays it.
import type { Mark } from './types.ts';

/** A round tone that slides up as it opens, or down when `up` is negative. `after` in seconds, `pan` from -1 to 1. */
export interface Bubble { after: number; pitch: number; pan: number; gain: number; up: number; long: number }
type Point = readonly [x: number, y: number];

const { abs, atan2, exp, hypot, max, min, PI, random, round } = Math;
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
      for (let k = 0; k < n; k++) bubbles.push({ after: k * each, pitch: note(low + k), pan: (marks[k].x - .5) * 1.4, gain: n === 1 ? .16 : n < 5 ? .1 : .06, up: .7, long: n === 1 ? 1.5 : 1 });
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

const LEVEL = .75, QUIET = 4000;

export class Sound {
  private ctx: AudioContext | null = null;
  private dry!: AudioNode;
  private room!: AudioNode;
  private wind!: { gain: AudioParam; tone: AudioParam };
  private out!: GainNode;
  private air = 0;
  private rest = 0;
  private on: boolean;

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

  play(bubbles: readonly Bubble[], air = 0): void {
    const ctx = this.ctx;
    if (!this.on || !ctx || !bubbles.length && air < .02 && !this.air) return;
    this.wake();
    if (ctx.state !== 'running') return; // or they would all burst together later
    for (const b of bubbles) this.bubble(b, ctx);
    const goal = air < .02 ? 0 : air;
    if (goal === this.air || goal && abs(goal - this.air) < .02) return;
    const slow = goal > this.air ? .14 : .6; // it swells with the gust and dies away after it
    this.air = goal;
    this.wind.gain.setTargetAtTime(goal ** 1.3 * .6, ctx.currentTime, slow);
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
    const noise = (seconds: number, make: (white: number, t: number) => number) => {
      const b = ctx.createBuffer(2, seconds * ctx.sampleRate, ctx.sampleRate);
      for (const c of [0, 1]) { const d = b.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = make(random() * 2 - 1, i / ctx.sampleRate); }
      return b;
    };
    // Nothing sharp gets out.
    this.out = new GainNode(ctx, { gain: this.on ? LEVEL : 0 });
    this.dry = filter('lowpass', 2600, .5);
    this.dry.connect(this.out).connect(ctx.destination);
    // A small room.
    this.room = new GainNode(ctx, { gain: .35 });
    this.room.connect(new ConvolverNode(ctx, { buffer: noise(.9, (w, t) => w * exp(-t / .16)) })).connect(this.dry);
    const air = new AudioBufferSourceNode(ctx, { buffer: noise(3, w => w * .5), loop: true }), tone = filter('bandpass', 210, .75), gain = new GainNode(ctx, { gain: 0 });
    air.connect(tone).connect(filter('lowpass', 900, .5)).connect(gain).connect(this.dry);
    air.start();
    this.wind = { gain: gain.gain, tone: tone.frequency };
  }

  private bubble({ after, pitch, pan, gain, up, long }: Bubble, ctx: AudioContext): void {
    const t = ctx.currentTime + after + .005, d = long * .062 * (450 / pitch) ** .55, end = t + d * 7;
    const tone = new OscillatorNode(ctx, { frequency: pitch * (1 - up / 2) }), swell = new GainNode(ctx, { gain: 0 }), place = new StereoPannerNode(ctx, { pan });
    tone.frequency.setTargetAtTime(pitch * (1 + up / 2), t, d * .8);
    swell.gain.setValueAtTime(0, t);
    swell.gain.linearRampToValueAtTime(gain, t + .012);
    swell.gain.setTargetAtTime(0, t + .012, d);
    tone.connect(swell).connect(place);
    place.connect(this.dry); place.connect(this.room);
    tone.start(t); tone.stop(end);
  }
}
