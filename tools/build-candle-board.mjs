#!/usr/bin/env node
/**
 * What is cut into the candle board at the old forest shrine (tools/areas/build-shrine-rite.py):
 * nine squares with their numerals, and counting strokes along the edge nearest the reader.
 *   node tools/build-candle-board.mjs
 * Red: how deep the wood is cut. Green: the lime still lying in the cut. The numerals are the
 * magic square written on the strips along the trail (tools/build-shrine-yantra.mjs).
 */
import { mkdir } from "node:fs/promises";
import sharp from "sharp";

const OUT = "art-source/textures/candleBoard";
const [W, H] = [2240, 1840];
/** The square as the strips have it, and how much is left of each numeral. */
const SQUARE = ["២", "៩", "៤", "៧", "៥", "៣", "៦", "១", "៨"];
const LEFT = { "៤": 1, "៥": 0.95, "៦": 0.9 };
const [X0, Y0, CELL_W, CELL_H] = [130, 110, 660, 480];

let seed = 1932;
const random = () => {
  seed = (seed * 1664525 + 1013904223) >>> 0;
  return seed / 2 ** 32;
};
/** A line as a knife leaves it: pressed in, wandering, let go. */
const stroke = (x0, y0, x1, y1, wide, tone) => {
  const mid = [(x0 + x1) / 2 + (random() - 0.5) * 7, (y0 + y1) / 2 + (random() - 0.5) * 7];
  return `<path d="M${x0} ${y0}Q${mid[0]} ${mid[1]} ${x1} ${y1}" fill="none" stroke="${tone}" stroke-width="${wide}" stroke-linecap="round"/>`;
};

const cut = [];
const lime = [];
SQUARE.forEach((numeral, i) => {
  const [x, y] = [X0 + (i % 3) * CELL_W, Y0 + Math.floor(i / 3) * CELL_H];
  const left = LEFT[numeral] ?? 0;
  const grey = Math.round(255 * (left ? 1 : 0.3));
  const text = (tone) =>
    `<text x="${x + CELL_W * 0.67}" y="${y + CELL_H - 128}" font-family="Khmer MN" font-size="320" font-weight="700" text-anchor="middle" fill="${tone}">${numeral}</text>`;
  cut.push(text(`rgb(${grey},${grey},${grey})`));
  if (left) lime.push(text(`rgba(255,255,255,${left})`));
  for (const inset of [14, 34]) {
    const [a, b, c, d] = [x + inset, y + inset, x + CELL_W - inset, y + CELL_H - inset];
    const wide = inset === 14 ? 9 : 4;
    for (const [p, q, r, s] of [
      [a, b, c, b],
      [c, b, c, d],
      [c, d, a, d],
      [a, d, a, b],
    ])
      cut.push(stroke(p, q, r, s, wide, "rgb(205,205,205)"));
  }
});
// One stroke, two strokes, three: up to nine, by somebody who had to be sure of the order.
let x = X0 + 20;
for (let n = 1; n <= 9; n++) {
  for (let k = 0; k < n; k++, x += 27)
    cut.push(
      stroke(
        x,
        H - 226 + random() * 18,
        x + (random() - 0.5) * 12,
        H - 118 - random() * 20,
        7,
        "rgb(235,235,235)",
      ),
    );
  x += 86;
}

const layer = (parts) =>
  sharp(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><rect width="100%" height="100%"/>${parts.join("")}</svg>`,
    ),
  )
    .greyscale()
    .blur(1.6)
    .toColourspace("b-w")
    .raw()
    .toBuffer();
const [red, green] = await Promise.all([layer(cut), layer(lime)]);
const pixels = Buffer.alloc(W * H * 3);
for (let i = 0; i < W * H; i++) {
  pixels[i * 3] = red[i];
  pixels[i * 3 + 1] = green[i];
}
await mkdir(OUT, { recursive: true });
await sharp(pixels, { raw: { width: W, height: H, channels: 3 } })
  .png({ compressionLevel: 9 })
  .toFile(`${OUT}/cuts.png`);
console.log(`${OUT}/cuts.png`, `${W}x${H}`, "strokes end at", Math.round(x));
