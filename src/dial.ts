// The two patterns on the dials. Each is one simple motif that changes the way the piece does in that direction.
import { ease, lerp } from './letters.ts';
import { depth, exponent, motif, ROUND, SQUARE } from './motif.ts';

const INK = [243, 236, 220];

/** Sizes the canvas to its place on the page. Null when it already was, and so already drawn. */
function fresh(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  const size = Math.round(canvas.clientWidth * Math.min(3, devicePixelRatio || 1));
  if (canvas.width === size && canvas.height === size) return null;
  canvas.width = canvas.height = size;
  return canvas.getContext('2d');
}

/** Letterform: nested bends, level on the left, upright on the right, massive at the top and thin at the bottom. */
export function drawForm(canvas: HTMLCanvasElement): void {
  const ctx = fresh(canvas);
  if (!ctx) return;
  const size = canvas.width, image = ctx.createImageData(size, size), { data } = image, LINES = 7, edge = 2 / size * LINES * 1.2;
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
    const v = (j + .5) / size * 2 - 1, x = (i + .5) / size * 2 - .38, y = .78 - v;
    const course = (x <= 0 ? y : y <= 0 ? x : Math.sqrt(x * x + y * y)) * LINES, ink = lerp(.95, .1, (v + 1) / 2) / 2, at = (j * size + i) * 4;
    [data[at], data[at + 1], data[at + 2]] = INK;
    data[at + 3] = 255 * Math.max(0, Math.min(1, (ink - Math.abs(course - Math.round(course))) / edge + .5));
  }
  ctx.putImageData(image, 0, 0);
}

/** Composition: a field of dots that fades towards the top and turns square towards the right. */
export function drawLook(canvas: HTMLCanvasElement): void {
  const ctx = fresh(canvas);
  if (!ctx) return;
  const N = 9, cell = canvas.width / N;
  ctx.fillStyle = `rgb(${INK})`;
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = (i + .5) / N * 2 - 1, y = (j + .5) / N * 2 - 1;
    ctx.beginPath();
    motif(ctx, (i + .5) * cell, (j + .5) * cell, cell * .46 * lerp(.04, 1, ease(y, -1.05, 1)), exponent(lerp(depth(ROUND), depth(SQUARE), ease(x, -.1, .6))));
    ctx.fill();
  }
}
