#!/usr/bin/env node
// Bakes the antique brass governor cipher escutcheon plate for Uncle Sok's 1928 HMV gramophone
// (`gramophone_cipher_plate_{bc,n,orm}.webp`). Uses the house's real photographed antique brass
// and the game's display serif/numeral typography so the close-up and world prop share one lock.
//
// Run: `node tools/bake-gramophone-lock.mjs`
import { join } from "node:path";
import { OUT, bakeInChrome, dataUrl } from "./bake-in-chrome.mjs";

const BAKE = String.raw`async function bake(photoUrl) {
  const photo = new Image();
  await new Promise((resolve, reject) => {
    const keep = setInterval(() => {}, 25);
    photo.onload = () => {
      clearInterval(keep);
      resolve();
    };
    photo.onerror = (err) => {
      clearInterval(keep);
      reject(err);
    };
    photo.src = photoUrl;
  });
  await document.fonts.load("700 80px Numerals", "IV0123456789");

  const pen = (w, h) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
    return canvas.getContext("2d", { willReadFrequently: true });
  };

  // Same physical graver pipeline as bake-barrel-lock.mjs so the plate and brass wheels match as one piece.
  const engrave = (w, h, draw, depth, fill) => {
    const cut = pen(w, h);
    cut.fillStyle = "#000";
    cut.fillRect(0, 0, w, h);
    cut.fillStyle = cut.strokeStyle = "#fff";
    draw(cut);
    const blurred = (px) => {
      const g = pen(w, h);
      g.filter = "blur(" + px + "px)";
      g.drawImage(cut.canvas, 0, 0);
      return g.getImageData(0, 0, w, h).data;
    };
    const line = blurred(1.5);
    const grime = blurred(8.5);
    const colour = pen(w, h);
    colour.fillStyle = colour.createPattern(photo, "repeat");
    colour.fillRect(0, 0, w, h);
    const bc = colour.getImageData(0, 0, w, h);
    const p = bc.data;
    const orm = colour.createImageData(w, h);
    const n = colour.createImageData(w, h);
    const height = (x, y) => {
      const i = (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) * 4;
      return -line[i] * depth + p[i + 1] * 0.06;
    };
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const nx = (height(x - 1, y) - height(x + 1, y)) / 58;
        const ny = (height(x, y + 1) - height(x, y - 1)) / 58;
        const l = Math.hypot(nx, ny, 1);
        n.data[i] = (nx / l) * 127 + 128;
        n.data[i + 1] = (ny / l) * 127 + 128;
        n.data[i + 2] = (1 / l) * 127 + 128;
        n.data[i + 3] = 255;
      }
    for (let i = 0; i < p.length; i += 4) {
      const inside = line[i] / 255;
      const near = Math.min(1, grime[i] / 145) * (1 - inside);
      const worn = (p[i] + p[i + 1]) / 300;
      const keep = (1 - inside * fill) * (1 - near * 0.48) * (0.72 + worn * 0.28);
      p[i] = (72 + p[i] * 1.05) * keep;
      p[i + 1] = (54 + p[i + 1] * 0.88) * keep;
      p[i + 2] = (23 + p[i + 2] * 0.72) * keep;
      orm.data[i] = 255 * (1 - near * 0.35);
      orm.data[i + 1] = 255 * (0.48 - worn * 0.2 + near * 0.22 + inside * 0.36);
      orm.data[i + 2] = 255 * (1 - inside * fill);
      orm.data[i + 3] = 255;
    }
    return Object.fromEntries(
      Object.entries({ bc, n, orm }).map(([key, pixels]) => {
        const g = pen(w, h);
        g.putImageData(pixels, 0, 0);
        return [key, g.canvas.toDataURL("image/png").split(",")[1]];
      }),
    );
  };

  // Exact proportions matching GramophoneLock.ts: PLATE_W = 5.20, PLATE_H = 2.70, PLATE_CX = 0.14
  // Wheel centers at x = -1.47, -0.49, +0.49, +1.47 -> u = (x + 2.46) / 5.20
  const plate = (g) => {
    const { width: w, height: h } = g.canvas;
    const uX = (x) => ((x + 2.46) / 5.2) * w;
    const vY = (y) => ((1.35 - y) / 2.7) * h;

    // Double engraved perimeter border with corner filigree notches
    g.lineWidth = 7;
    g.strokeRect(24, 24, w - 48, h - 48);
    g.lineWidth = 3.5;
    g.strokeRect(42, 42, w - 84, h - 84);

    // Decorative corner rosettes around the four brass screw bosses
    const screws = [
      [84, 84],
      [w - 84, 84],
      [84, h - 84],
      [w - 84, h - 84],
    ];
    for (const [sx, sy] of screws) {
      g.lineWidth = 4;
      g.beginPath();
      g.arc(sx, sy, 22, 0, Math.PI * 2);
      g.stroke();
    }

    // Recessed window outline framing the 4 wheels (x in [-1.96, +1.96], y in [-0.74, +0.74])
    const winL = uX(-1.98);
    const winR = uX(1.98);
    const winT = vY(0.75);
    const winB = vY(-0.75);
    g.lineWidth = 8;
    g.strokeRect(winL, winT, winR - winL, winB - winT);
    g.lineWidth = 3.5;
    g.strokeRect(winL - 14, winT - 14, winR - winL + 28, winB - winT + 28);

    // Dark recessed fill inside wheel bay so gaps around wheels fall cleanly into shadow
    g.fillStyle = "#fff";
    g.fillRect(winL + 8, winT + 8, winR - winL - 16, winB - winT - 16);

    // Engraved maker inscription along the top margin centered over the four wheels
    const midWheels = (winL + winR) / 2;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.font = "600 30px Georgia, serif";
    g.fillText("HIS MASTER\u2019S VOICE  \u00B7  1928", midWheels, vY(1.11));

    // Hairline decorative flank ticks around the maker title
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(winL + 20, vY(1.11));
    g.lineTo(midWheels - 255, vY(1.11));
    g.moveTo(midWheels + 255, vY(1.11));
    g.lineTo(winR - 20, vY(1.11));
    g.stroke();

    // Engraved Roman numerals I, II, III, IV aligned precisely over each of the 4 wheel centers
    const romans = ["I", "II", "III", "IV"];
    const wheelXs = [-1.47, -0.49, 0.49, 1.47];
    g.font = "700 54px Numerals";
    for (let i = 0; i < 4; i++) {
      const cx = uX(wheelXs[i]);
      g.fillText(romans[i], cx, vY(0.92));
      // Small engraved alignment triangle pointing down to the wheel
      g.beginPath();
      g.moveTo(cx - 9, vY(0.8));
      g.lineTo(cx + 9, vY(0.8));
      g.lineTo(cx, vY(0.76));
      g.closePath();
      g.fill();
    }

    // Engraved reading-line index ticks on left margin beside wheel I
    const leftX = uX(-2.22);
    g.font = "700 26px Numerals";
    g.fillText("CODE", leftX, vY(0.24));
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(uX(-2.31), vY(0));
    g.lineTo(uX(-2.06), vY(0));
    g.stroke();

    // Engraved bottom plaque legend centered under the four wheels
    g.font = "600 30px Georgia, serif";
    g.fillText("GOVERNOR  CIPHER  LOCK  \u00B7  78 R.P.M.", midWheels, vY(-1.04));
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(winL + 36, vY(-0.88));
    g.lineTo(winR - 36, vY(-0.88));
    g.stroke();

    // Engraved release lever gate on the right cheek (x = +2.32)
    const levX = uX(2.32);
    const slotW = 30;
    const slotT = vY(0.56);
    const slotB = vY(-0.56);
    g.lineWidth = 5;
    g.strokeRect(levX - slotW / 2 - 8, slotT - 8, slotW + 16, slotB - slotT + 16);
    g.fillRect(levX - slotW / 2, slotT, slotW, slotB - slotT);
    // Fine brass graduation ticks flanking the lever gate
    g.lineWidth = 3.5;
    for (let k = 0; k <= 6; k++) {
      const ty = slotT + ((slotB - slotT) * k) / 6;
      const tickLen = k === 0 || k === 6 ? 22 : 13;
      g.beginPath();
      g.moveTo(levX - slotW / 2 - 14 - tickLen, ty);
      g.lineTo(levX - slotW / 2 - 14, ty);
      g.moveTo(levX + slotW / 2 + 14, ty);
      g.lineTo(levX + slotW / 2 + 14 + tickLen, ty);
      g.stroke();
    }
    g.font = "700 32px Numerals";
    g.fillText("LOCK", levX, vY(0.76));
    g.fillText("PLAY", levX, vY(-0.76));
  };

  return {
    gramophone_cipher_plate: engrave(1600, 832, plate, 1.45, 0.88),
  };
}`;

const face = dataUrl("public/fonts/BigShouldersDisplay-VF.woff2", "font/woff2");
await bakeInChrome({
  css: `@font-face{font-family:Numerals;src:url(${face});font-weight:100 900}`,
  script: BAKE,
  args: [dataUrl(join(OUT, "prop_antique_brass_bc.webp"), "image/webp")],
  widths: { gramophone_cipher_plate: 1600 },
});
