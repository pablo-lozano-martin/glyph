// Shared contracts. Units: the block is 1 wide and `height` tall, x right, y down.

/** Letterform parameters. Every value is continuous. Owned by style.ts. */
export type Style = Record<string, number>;

/** Composition parameters, all continuous. Owned by layout.ts, placed on the map by look.ts. */
export interface Compose {
  /** 0 a single row, 1 as many rows as the text can take. */
  rows: number;
  /** 0 none, 1 a giant opening letter spanning several rows. */
  lead: number;
  /** -1 first row dominates, 0 natural, 1 last row dominates. */
  tilt: number;
  /** 0 even letter widths, 1 extreme differences: one stretched, others narrow. */
  swing: number;
  /** 0 letters side by side, 1 letters nest over L and under T. */
  nest: number;
  /** 0 every letter takes the whole height of its row, 1 neighbours that suit it stand one on top of the other. */
  stack: number;
  /** Width / height of the whole block, about 1.5 to 3. */
  aspect: number;
  /** 1 when an O may turn into a full disc. */
  sun: number;
}

/** One typed character. `presence` eases 0..1 as it is typed and back as it is deleted. */
export interface Letter {
  id: number;
  /** Uppercase, may carry a diacritic (Ñ, Á). A space is ' '. */
  ch: string;
  presence: number;
}

export interface Rect { x: number; y: number; w: number; h: number }

export interface Cell extends Rect {
  /** Letter it belongs to. A letter flowing between two rows has two cells for a while. */
  id: number;
  ch: string;
  /** Space reserved for the letter nested in an L or T. The host draws around it. */
  hole?: Rect;
  /** Share of the thickness of its stems and of its bars that it keeps, to match the letters as tall as itself. */
  fit?: readonly [stem: number, bar: number];
  /** 0 a letter, 1 a full disc in its place. */
  sun?: number;
}

/** A motif outside the letters. `t` is its place in the grid along the longer way of the colours, 0..1. */
export interface Mark { x: number; y: number; r: number; t: number }

/** `height` counts letters and marks: together they fill the block. */
export interface Scene {
  height: number; gap: number; cells: Cell[]; marks: Mark[];
  /** The letters whose arms may fade. */
  fading?: ReadonlySet<number>;
}

/** A plain grid of motifs along one side of the block: a column, a row, a field, or a single giant one. */
export interface Aside {
  side: 'left' | 'right' | 'top' | 'bottom';
  /** Not always whole: a motif comes in while the others make room. */
  cols: number;
  rows: number;
  /** 0 not there, 1 at its full size. */
  amount: number;
}

/** What the right dial decides besides colour. Owned by look.ts. */
export interface Look {
  compose: Compose;
  /** Curve of motifs and corners: 2 round, 24 square. */
  corner: number;
  aside: Aside;
  /** 0 the hollows of the letters stay empty, 1 motifs fill them. */
  discs: number;
  /** 0 solid, 1 the free ends of the strokes fade into nothing. */
  fade: number;
}

/** Letters only: the ground is always black on screen and transparent in the exported file. */
export interface Palette {
  ink: string; accent: string;
  /** Colours for a grid of motifs, from its first one to its last. */
  row: string[];
  /** 0 flat inks, 1 soft gradient across the block. */
  flow: number;
  /** Gradient stops for the block, bottom left to top right. */
  stops: [number, string][];
}
