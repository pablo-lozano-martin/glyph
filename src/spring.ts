/** A value that follows its target like a critically damped spring: no overshoot, no jump in speed. */
export class Spring {
  value: number;
  target: number;
  private speed = 0;
  stiffness: number;

  constructor(value: number, stiffness: number) {
    this.value = this.target = value;
    this.stiffness = stiffness;
  }

  /** Advances `dt` seconds with the exact solution, so any frame rate gives the same motion. Returns whether it still moves. */
  step(dt: number): boolean {
    if (this.value === this.target && !this.speed) return false;
    const k = this.stiffness, gap = this.value - this.target, push = this.speed + k * gap, decay = Math.exp(-k * dt);
    this.value = this.target + (gap + push * dt) * decay;
    this.speed = (this.speed - k * push * dt) * decay;
    if (Math.abs(this.value - this.target) < 1e-4 && Math.abs(this.speed) < 1e-3) { this.settle(); return false; }
    return true;
  }

  settle(): void {
    this.value = this.target;
    this.speed = 0;
  }
}
