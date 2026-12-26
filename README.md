# glyph

Type anything. It becomes a poster: **[glyph.pablozano.com](https://glyph.pablozano.com)**

[![The word glyph drawn as a poster](public/og.png)](https://glyph.pablozano.com)

Two round controls shape it. The left one changes the letters: style, weight and contrast. The right one changes the colours, the composition and what stands beside the letters. Everything flows from one style to the next.

- Click the piece, or just type, to edit the text (up to 40 characters).
- Drag the dots, or focus a control and use the arrow keys.
- Throw the die for something else.
- Save the piece as a transparent PNG with the arrow, or Cmd/Ctrl+S.
- The address holds the whole piece, so a link brings it back.
- Moving it makes soft bubbling sounds, and so do the letters as the page opens, if the browser allows it. The tiny speaker in the corner turns them off.

## Run

```sh
npm install
npm run dev
```

`npm test` checks the drawing, the composition and the palettes. `npm run build` writes a static site to `dist`, and `npx wrangler deploy` publishes it to Cloudflare.

There are no runtime dependencies: every letter is drawn on a canvas from a few strokes. [How it works](docs/design.md).

## Credits

Inspired by the typographic art of **Kenichi Minami**: [X](https://x.com/by_typography), [Instagram](https://www.instagram.com/noydesign_minami), [everything else](https://linktr.ee/noydesign_minami). Go and see the originals. I found them through a post by [@DuaneKing](https://x.com/DuaneKing) on X.

glyph is an independent project, not affiliated with either of them. The letterforms and the code are original.

Created in [T3 Code](https://t3.codes).
