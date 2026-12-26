// Motifs outside the letters: a plain grid along one side of the block, as tall or as wide as the letters are. The black between motifs is
// the black between letters.
import type { Aside, Mark, Rect, Scene } from './types.ts';

const upright = (a: Aside) => a.side === 'left' || a.side === 'right';
/** Motifs across over motifs along the letters. */
const share = (a: Aside) => a.amount * (upright(a) ? a.cols / a.rows : a.rows / a.cols);

/** Width over height left for the letters, so that the whole keeps the proportion it was asked for. */
export const inner = (aspect: number, a: Aside): number =>
  upright(a) ? Math.max(Math.min(aspect, 1), aspect - share(a)) : 1 / Math.max(1 / Math.max(aspect, 3.4), 1 / aspect - share(a));

/** Makes room for the grid beside the letters, or under or over them. */
export function beside(scene: Scene, a: Aside): Scene {
  if (a.amount <= 0 || !scene.cells.length) return scene;
  const { side, amount } = a, level = upright(a), g = scene.gap, long = level ? scene.height : 1, [across, along] = level ? [a.cols, a.rows] : [a.rows, a.cols];
  // In the measures of the letters: the grid opens across, along them every motif is in its place from the start.
  const step = (long + g) / along, d = Math.max(0, step - g), room = across * step * amount, first = side === 'left' || side === 'top';
  const s = level ? 1 / (1 + room) : 1, height = level ? scene.height * s : scene.height + room;
  const marks: Mark[] = [];
  for (let j = 0; j < across; j++) for (let i = 0; i < along; i++) {
    // The last ones may be on their way in.
    const r = Math.min(d, Math.max(0, long - i * step), Math.max(0, (across - j) * step - g)) / 2, x = (first ? 0 : (level ? 1 : scene.height) + g * amount) + (j * step + d / 2) * amount, y = i * step + r;
    marks.push({ x: (level ? x : y) * s, y: (level ? y : x) * s, r: r * amount * s, t: along > 1 ? Math.min(1, i / (along - 1)) : 0 });
  }
  const dx = side === 'left' ? room : 0, dy = side === 'top' ? room : 0, move = (r: Rect) => ({ x: (dx + r.x) * s, y: (dy + r.y) * s, w: r.w * s, h: r.h * s });
  return { height, gap: g * s, marks, cells: scene.cells.map(c => ({ ...c, ...move(c), ...c.hole && { hole: move(c.hole) } })) };
}
