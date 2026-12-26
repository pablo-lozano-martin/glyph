import { Spring } from './spring.ts';

/** A round control with one point. x and y live in the unit disc, y down. */
export class Pad {
  /** What the piece follows, softly. */
  readonly x = new Spring(0, 9);
  readonly y = new Spring(0, 9);
  /** What the eye sees under the finger, almost at once. */
  private readonly handle = [new Spring(0, 45), new Spring(0, 45)];
  private readonly dot: HTMLElement;
  private readonly root: HTMLElement;
  private half = 0;
  private spot = '';
  private readonly changed: () => void;

  constructor(root: HTMLElement, [x, y]: [number, number], changed: () => void) {
    this.root = root;
    this.changed = changed;
    this.dot = root.querySelector('b')!;
    this.move(x, y);
    for (const s of [this.x, this.y, ...this.handle]) s.settle();

    const follow = (e: PointerEvent) => {
      const r = root.getBoundingClientRect();
      this.move((e.clientX - r.left) / r.width * 2 - 1, (e.clientY - r.top) / r.height * 2 - 1);
      changed();
    };
    root.addEventListener('pointerdown', e => { if (e.button) return; root.setPointerCapture(e.pointerId); follow(e); });
    root.addEventListener('pointermove', e => { if (root.hasPointerCapture(e.pointerId)) follow(e); });
    root.addEventListener('dblclick', () => this.go(0, 0));
    root.addEventListener('keydown', e => {
      if (e.key === 'Home') { e.preventDefault(); return this.go(0, 0); }
      const step = e.shiftKey ? .2 : .05, to: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }, d = to[e.key];
      if (!d) return;
      e.preventDefault();
      this.move(this.x.target + d[0], this.y.target + d[1]);
      changed();
    });
  }

  /** Glides to a place by itself. */
  go(x: number, y: number): void { this.move(x, y); this.handle.forEach(s => { s.stiffness = 14; }); this.changed(); }

  private move(x: number, y: number): void {
    const r = Math.max(1, Math.hypot(x, y));
    this.handle.forEach(s => { s.stiffness = 45; });
    this.x.target = this.handle[0].target = x / r;
    this.y.target = this.handle[1].target = y / r;
    const [h, v] = [x / r, -y / r].map(n => Math.round(n * 100));
    this.root.setAttribute('aria-valuenow', `${h}`);
    this.root.setAttribute('aria-valuetext', `${h} across, ${v} up`);
  }

  /** Learns its size on the page. */
  fit(): void { this.half = this.root.clientWidth / 2; this.place(); }

  private place(): void {
    const spot = `translate(${this.handle.map(s => `${s.value * this.half}px`)})`;
    if (spot !== this.spot) this.dot.style.transform = this.spot = spot;
  }

  step(dt: number, still: boolean): boolean {
    const all = [this.x, this.y, ...this.handle];
    if (still) all.forEach(s => s.settle());
    const moving = all.map(s => s.step(dt)).some(Boolean);
    this.place();
    return moving;
  }
}
