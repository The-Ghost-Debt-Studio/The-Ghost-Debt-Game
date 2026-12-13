#!/usr/bin/env node
// Bakes the compound gate's barrel lock (the user's approved design, Dec 13, 2026): the number
// wheels and the lotus guard, engraved into the house's photographed antique brass. The gate and
// the close-up share these files, so the two locks are one lock. Headless Chrome does the drawing,
// because the numerals are set in the game's own display face.
//
// Run: `node tools/bake-barrel-lock.mjs` (set CHROME if Chrome is not in the usual place)
import { join } from "node:path";
import { OUT, bakeInChrome, dataUrl } from "./bake-in-chrome.mjs";

/** Runs in the page, as text. Each drawing is white where the graver cut. */
const BAKE = String.raw`async function bake(photoUrl) {
  const photo = new Image();
  photo.src = photoUrl;
  await photo.decode();
  await document.fonts.load("800 200px Numerals", "0123456789");

  const pen = (w, h) => {
    const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h });
    return canvas.getContext("2d", { willReadFrequently: true });
  };

  // Colour, normals and occlusion/roughness/metal from one drawing.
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
    const line = blurred(1.6);
    const grime = blurred(9);
    const colour = pen(w, h);
    colour.fillStyle = colour.createPattern(photo, "repeat");
    colour.fillRect(0, 0, w, h);
    const bc = colour.getImageData(0, 0, w, h);
    const p = bc.data;
    const orm = colour.createImageData(w, h);
    const n = colour.createImageData(w, h);
    const height = (x, y) => {
      const i = (((y + h) % h) * w + Math.min(w - 1, Math.max(0, x))) * 4;
      return -line[i] * depth + p[i + 1] * 0.06;
    };
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const nx = (height(x - 1, y) - height(x + 1, y)) / 60;
        const ny = (height(x, y + 1) - height(x, y - 1)) / 60;
        const l = Math.hypot(nx, ny, 1);
        n.data[i] = (nx / l) * 127 + 128;
        n.data[i + 1] = (ny / l) * 127 + 128;
        n.data[i + 2] = (1 / l) * 127 + 128;
        n.data[i + 3] = 255;
      }
    for (let i = 0; i < p.length; i += 4) {
      const inside = line[i] / 255;
      const near = Math.min(1, grime[i] / 150) * (1 - inside);
      const worn = (p[i] + p[i + 1]) / 300;
      const keep = (1 - inside * fill) * (1 - near * 0.5) * (0.72 + worn * 0.28);
      p[i] = (70 + p[i] * 1.05) * keep;
      p[i + 1] = (52 + p[i + 1] * 0.88) * keep;
      p[i + 2] = (22 + p[i + 2] * 0.72) * keep;
      orm.data[i] = 255 * (1 - near * 0.35);
      orm.data[i + 1] = 255 * (0.5 - worn * 0.22 + near * 0.22 + inside * 0.35);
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

  // Ten numbers up the rim, each with its ticks and the groove dividing it from the next.
  const wheel = (g) => {
    const { width: w, height: h } = g.canvas;
    g.textAlign = "center";
    g.font = "800 250px Numerals";
    for (let k = 0; k <= 10; k++) {
      const y = (k * h) / 10;
      const m = g.measureText(String(k % 10));
      const middle = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
      g.fillText(String(k % 10), w / 2, y + middle);
      for (const x of [172, w - 172]) g.fillRect(x - 17, y - 5, 34, 10);
      g.fillRect(186, y + h / 20 - 3, w - 372, 6);
    }
    g.fillRect(132, 0, 7, h);
    g.fillRect(w - 139, 0, 7, h);
  };

  // A lotus over two rows of ripples, inside a double border.
  const lotus = (g) => {
    const { width: w, height: h } = g.canvas;
    g.lineWidth = 8;
    g.strokeRect(60, 150, w - 120, h - 300);
    g.lineWidth = 4;
    g.strokeRect(86, 176, w - 172, h - 352);
    g.translate(w / 2, h * 0.5 + 170);
    g.lineJoin = "round";
    const petal = (degrees, length, half) => {
      g.save();
      g.rotate((degrees * Math.PI) / 180);
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(-half * 1.25, -length * 0.3, -half * 1.05, -length * 0.72, 0, -length);
      g.bezierCurveTo(half * 1.05, -length * 0.72, half * 1.25, -length * 0.3, 0, 0);
      g.fillStyle = "#000";
      g.fill();
      g.lineWidth = 11;
      g.stroke();
      g.lineWidth = 5;
      for (const q of [-0.32, 0, 0.32]) {
        g.beginPath();
        g.moveTo(q * half * 0.7, -length * 0.3);
        g.quadraticCurveTo(q * half * 1.5, -length * 0.5, q * half * 0.5, -length * 0.76);
        g.stroke();
      }
      g.restore();
    };
    for (const side of [-1, 1]) {
      petal(side * 80, 400, 78);
      petal(side * 56, 430, 92);
      petal(side * 29, 455, 100);
    }
    petal(0, 480, 112);
    g.lineWidth = 8;
    for (let row = 0; row < 2; row++)
      for (let k = -3 + row * 0.5; k <= 3 - row * 0.5; k++) {
        g.beginPath();
        g.arc(k * 104, 96 + row * 40, 50, Math.PI * 1.06, Math.PI * 1.94);
        g.stroke();
      }
  };

  return {
    barrel_lock_wheel: engrave(640, 3200, wheel, 1.5, 0.94),
    barrel_lock_guard: engrave(1600, 1900, lotus, 1.3, 0.75),
  };
}`;

const face = dataUrl("public/fonts/BigShouldersDisplay-VF.woff2", "font/woff2");
await bakeInChrome({
  css: `@font-face{font-family:Numerals;src:url(${face});font-weight:100 900}`,
  script: BAKE,
  args: [dataUrl(join(OUT, "prop_antique_brass_bc.webp"), "image/webp")],
  // The wheels fill the close-up; the guard is only seen turned round.
  widths: { barrel_lock_wheel: 640, barrel_lock_guard: 1024 },
});
