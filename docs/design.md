# glyph

Type anything and it is drawn, huge, as a typographic composition. Two round controls: the left one shapes the letters, the right one
the colours, the composition and what stands beside the letters. A die throws both.
Inspired by the lettering of Kenichi Minami. Letterforms and code are original.

## What matters, in order
1. Beauty. Any point of both dials has to stand as a poster. A family that only works sometimes is taken out.
2. Fluidity. Form, composition, colour and typing all move in time. Nothing pops, jumps or reorders.
3. Variety. Styles across the map must look like different posters, not one font with sliders.
4. Restraint. The screen holds the piece, two circles, a die, a save mark and a signature. No labels, menus or captions.

Legibility sits in the middle: readable most of the time, more art than text at the extremes.

## Taste, for every point of the map
- Letters have body. The black is a narrow channel of one width all over the piece, or a clear void. Never wire, never large emptiness.
- A light piece keeps one weight: nothing in it grows massive.
- One ink rules the piece. Other colours belong to the motifs.
- Motifs are few, large and plain: a disc or a square. Nothing inside them, and never one inside a closed counter: that is a target.
- One grid for the whole piece: rows end where motifs end, and two seams that nearly meet do meet.
- An effect only comes out where the text suits it, one at a time. There is always something plain ready for when it does not.
- Resources come from the reference sheets and are simple: a column, a row or a field of motifs, a giant one, a fade, square corners.

## How
- `style.ts` places the letter families on the left disc: solid at the top, massive stems on the right, light at the bottom, massive bars
  on the left. Weights come whole from one family, so contrast is never averaged away. Letters cross to the next one at their own
  pace, but at rest they are all of the same: stems and bars match.
- `look.ts` places the looks on the right disc: composition, motifs beside the letters, corners and fade. `aside.ts` makes room for the motifs.
- `motif.ts` holds the one curve that turns discs into squares and round corners into square ones.
- `layout.ts` turns letters and composition into cells that tile the block exactly. Words are units. Text is a ribbon and row breaks are
  positions along it, so a letter changes row by narrowing at the end of one while widening at the start of the next. `plan` decides
  in whole letters and `Flow` moves towards it with springs, so nothing jumps and nothing rests half way.
- `grid.ts` takes the piece at rest and puts it on one grid: the width of the black (as wide as the smallest letter can take inside), how many
  motifs there are so that rows and motifs share their ends, rows as tall as each other or clearly not, words that read the same both ways,
  twins as wide as each other, and an L or a T as thick as its style asks around the letters it holds.
  Letters as tall as each other share one stem and one bar, as thick as the narrowest of them can take, or are clearly apart. An I is as wide as that stem.
  It gives each letter a distance to move, eased like everything else.
- `magic.ts` holds the rules nobody sees: which letters may fade (long flat arms of the letters that lead, never a leg), and when a text has them.
  `layout.ts` says when an O may turn into a full disc: a square cell, with neighbours that keep their shape.
- `letters.ts` describes each letter as a few strokes with bends that stretch into a cell. `draw.ts` paints them on canvas.
- `palette.ts` places the palettes on the right disc: one ruling ink and one loud partner, some inks as gradients. Almost everywhere there
  is a single palette, and `Dye` crosses to the next one in OKLCH, by hue, without going grey. The ground is always black.
- `sound.ts` is heard while the piece moves: a bubble every so far along a dial, a chord when motifs open, and air that swells with the speed.
  The letters are heard as the page opens. Most browsers do not allow it, and then they come in again with the first click on the piece.
  Always low, soft and in one scale. It is made with Web Audio, without files, and the audio device sleeps when nothing sounds.
- `dial.ts` draws the pattern of each dial. It shows what every direction does.
- Saving (the mark, or Cmd/Ctrl+S) redraws the piece alone at 4096 px on a transparent PNG. So `draw.ts` never paints with black:
  every gap is a real one.
- `main.ts` holds the text, the two points and one animation loop. The handle follows the finger; the piece follows the handle with a spring.

## Rejected
- Blending distance fields or finished outlines: lumpy in-betweens. Blending parameters stays crisp.
- Averaging the weights of two styles: every place in between turns into one plain, even font.
- Resting between two palettes: mint, khaki and beige that nobody chose.
- Strokes split into bundles of lines, slots along the strokes, hairline letters, discs with a core, petals and stars.
- Colouring letters at random with a second ink: looks arbitrary.
- Choosing a layout per region and animating between them: letters overlap on the way.
