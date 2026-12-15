#!/usr/bin/env node
// Bakes the hall's octagonal pendulum clock: its porcelain dial (with a half-round window cut
// through it), the moon-and-sun disc that turns behind the window once a day, and the gilt glass
// of the pendulum door. The wall clock and the close-up share these files.
//
// Run: `node tools/bake-hall-clock.mjs` (set CHROME if Chrome is not in the usual place)
import { join } from "node:path";
import { OUT, bakeInChrome, dataUrl } from "./bake-in-chrome.mjs";

/** Runs in the page, as text. The dial is drawn in its own units: middle (0, 0), edge 1. */
const BAKE = String.raw`async function bake(brassUrl) {
  const brassPhoto = new Image();
  brassPhoto.src = brassUrl;
  await brassPhoto.decode();
  const TAU = Math.PI * 2;
  let seed = 7;
  const random = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  const pen = (w, h) =>
    Object.assign(document.createElement("canvas"), { width: w, height: h }).getContext("2d", {
      willReadFrequently: true,
    });
  const png = (g) => g.canvas.toDataURL("image/png").split(",")[1];
  const unit = (size) => {
    const g = pen(size, size);
    g.translate(size / 2, size / 2);
    g.scale(size / 2, size / 2);
    return g;
  };
  const brassOn = (g) => {
    const pattern = g.createPattern(brassPhoto, "repeat");
    pattern.setTransform(new DOMMatrix().scale(1 / 500));
    return pattern;
  };
  /** Soft cloudiness, so no porcelain or paint is one flat colour. */
  const cloud = (g, count, colour, alpha, spread = 1.1) => {
    for (let i = 0; i < count; i++) {
      const x = (random() * 2 - 1) * spread;
      const y = (random() * 2 - 1) * spread;
      const r = 0.06 + random() * 0.3;
      const blot = g.createRadialGradient(x, y, 0, x, y, r);
      blot.addColorStop(0, "rgb(" + colour + " / " + alpha * random() + ")");
      blot.addColorStop(1, "rgb(" + colour + " / 0)");
      g.fillStyle = blot;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  };
  const normalOf = (height, size, strength) => {
    const src = height.getImageData(0, 0, size, size).data;
    const out = height.createImageData(size, size);
    const at = (x, y) =>
      src[(Math.min(size - 1, Math.max(0, y)) * size + Math.min(size - 1, Math.max(0, x))) * 4];
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        const i = (y * size + x) * 4;
        const nx = ((at(x - 1, y) - at(x + 1, y)) * strength) / 255;
        const ny = ((at(x, y + 1) - at(x, y - 1)) * strength) / 255;
        const l = Math.hypot(nx, ny, 1);
        out.data[i] = (nx / l) * 127 + 128;
        out.data[i + 1] = (ny / l) * 127 + 128;
        out.data[i + 2] = (1 / l) * 127 + 128;
        out.data[i + 3] = 255;
      }
    const g = pen(size, size);
    g.putImageData(out, 0, 0);
    return g;
  };

  // ------------------------------------------------------------------ the dial
  const S = 1600;
  const WINDOW = { y: 0.56, r: 0.265 };
  const windowPath = (g, r) => {
    g.beginPath();
    g.arc(0, WINDOW.y, r, Math.PI, 0);
    g.closePath();
  };
  const KEYS = [-0.37, 0.37];
  const ink = "#1b1510";
  const dial = unit(S);
  const glaze = dial.createRadialGradient(0, -0.1, 0.1, 0, 0, 1.05);
  glaze.addColorStop(0, "#efe6cf");
  glaze.addColorStop(0.62, "#e6dabd");
  glaze.addColorStop(0.9, "#cdb98f");
  glaze.addColorStop(1, "#a98f63");
  dial.fillStyle = glaze;
  dial.fillRect(-1, -1, 2, 2);
  cloud(dial, 90, "146 112 62", 0.16);
  cloud(dial, 50, "255 250 235", 0.2);
  const raised = unit(S);
  raised.fillStyle = "#808080";
  raised.fillRect(-1, -1, 2, 2);

  const ring = (g, r, w, colour) => {
    g.strokeStyle = colour;
    g.lineWidth = w;
    g.beginPath();
    g.arc(0, 0, r, 0, TAU);
    g.stroke();
  };
  // Printed work is drawn on the colour, and a hair proud on the height map, as fired enamel is.
  for (const [g, colour] of [
    [dial, ink],
    [raised, "#a0a0a0"],
  ]) {
    ring(g, 0.955, 0.009, colour);
    ring(g, 0.895, 0.006, colour);
    ring(g, 0.545, 0.004, g === dial ? "rgb(27 21 16 / 0.5)" : colour);
    g.fillStyle = colour;
    for (let m = 0; m < 60; m++) {
      g.save();
      g.rotate((m * TAU) / 60);
      if (m % 5) g.fillRect(-0.0035, -0.955, 0.007, 0.06);
      else {
        g.beginPath();
        g.moveTo(0, -0.985);
        g.lineTo(0.02, -0.925);
        g.lineTo(0, -0.865);
        g.lineTo(-0.02, -0.925);
        g.fill();
      }
      g.restore();
    }
    // Tall roman figures standing on the middle, IIII and all, as these dials had.
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    ["XII", "I", "II", "III", "IIII", "V", "VI", "VII", "VIII", "IX", "X", "XI"].forEach(
      (figure, k) => {
        g.save();
        g.rotate((k * TAU) / 12);
        g.translate(0, -0.635);
        g.scale(figure.length > 3 ? 0.00072 : 0.00086, 0.00125);
        g.font = "700 200px Georgia, 'Times New Roman', serif";
        g.fillText(figure, 0, 0);
        g.restore();
      },
    );
    const words = (text, y, px, spacing, font) => {
      g.save();
      g.translate(0, y);
      g.scale(0.001, 0.001);
      g.letterSpacing = spacing + "px";
      g.font = font.replace("$", px + "px");
      g.fillText(text, spacing / 2, 0);
      g.restore();
    };
    words("SEIKOSHA", -0.31, 74, 14, "700 $ Georgia, serif");
    words("TOKYO", -0.25, 34, 16, "400 $ Georgia, serif");
    words("PHNOM PENH · 1932", 0.2, 38, 5, "italic 400 $ Georgia, serif");
  }
  // Crazing: fine cracks in the glaze, dark with a century of lamp smoke.
  for (let i = 0; i < 9; i++) {
    let a = random() * TAU;
    let x = Math.cos(a) * 0.99;
    let y = Math.sin(a) * 0.99;
    let way = a + Math.PI + (random() - 0.5) * 1.4;
    const steps = 5 + random() * 12;
    for (const g of [dial, raised]) {
      g.beginPath();
      g.moveTo(x, y);
    }
    for (let k = 0; k < steps; k++) {
      way += (random() - 0.5) * 0.55;
      x += Math.cos(way) * 0.05;
      y += Math.sin(way) * 0.05;
      dial.lineTo(x, y);
      raised.lineTo(x, y);
    }
    dial.strokeStyle = "rgb(84 58 28 / 0.5)";
    dial.lineWidth = 0.0032;
    dial.stroke();
    raised.strokeStyle = "#3c3c3c";
    raised.lineWidth = 0.004;
    raised.stroke();
  }
  // Two chips at the rim, down to the black iron.
  for (const [a, r, size] of [
    [2.5, 0.985, 0.035],
    [5.4, 0.99, 0.026],
  ])
    for (const [g, colour] of [
      [dial, "#2a201a"],
      [raised, "#202020"],
    ]) {
      g.fillStyle = colour;
      g.beginPath();
      for (let k = 0; k < 9; k++)
        g.lineTo(
          Math.cos(a) * r + Math.cos((k * TAU) / 9) * size * (0.6 + ((k * 7) % 5) * 0.13),
          Math.sin(a) * r + Math.sin((k * TAU) / 9) * size * (0.6 + ((k * 3) % 5) * 0.13),
        );
      g.fill();
    }
  // Brass: the winding holes' bushes and the rim of the window.
  const metal = unit(S);
  metal.fillStyle = "#000";
  metal.fillRect(-1, -1, 2, 2);
  for (const [g, colour] of [
    [dial, brassOn(dial)],
    [metal, "#fff"],
    [raised, "#d8d8d8"],
  ]) {
    g.fillStyle = g.strokeStyle = colour;
    for (const x of KEYS) {
      g.beginPath();
      g.arc(x, 0.13, 0.062, 0, TAU);
      g.fill();
    }
    g.lineWidth = 0.036;
    g.lineJoin = "round";
    windowPath(g, WINDOW.r + 0.012);
    g.stroke();
  }
  for (const g of [dial, metal, raised]) {
    g.fillStyle = g === dial ? "#0b0806" : "#000";
    for (const x of KEYS) {
      g.beginPath();
      g.arc(x, 0.13, 0.038, 0, TAU);
      g.fill();
    }
  }
  dial.fillStyle = "#8d7440";
  for (const x of KEYS) dial.fillRect(x - 0.014, 0.116, 0.028, 0.028);

  const orm = pen(S, S);
  const m = metal.getImageData(0, 0, S, S).data;
  const c = dial.getImageData(0, 0, S, S).data;
  const packed = orm.createImageData(S, S);
  for (let i = 0; i < m.length; i += 4) {
    const isBrass = m[i] / 255;
    const dark = 1 - (c[i] + c[i + 1]) / 510;
    packed.data[i] = 255;
    packed.data[i + 1] = 255 * (isBrass * 0.36 + (1 - isBrass) * (0.26 + dark * 0.2));
    packed.data[i + 2] = 255 * isBrass;
    packed.data[i + 3] = 255;
  }
  orm.putImageData(packed, 0, 0);
  // Last of all, the window is cut right through.
  dial.globalCompositeOperation = "destination-out";
  windowPath(dial, WINDOW.r);
  dial.fill();

  // ------------------------------------------------------- the moon-and-sun disc
  const D = 1024;
  const sky = unit(D);
  const half = (from, colours) => {
    const paint = sky.createRadialGradient(0, 0, 0, 0, 0, 1);
    colours.forEach((colour, i) => paint.addColorStop(i / (colours.length - 1), colour));
    sky.fillStyle = paint;
    sky.beginPath();
    sky.arc(0, 0, 1.5, from, from + Math.PI);
    sky.fill();
  };
  half(Math.PI, ["#2b3a66", "#1b2750", "#0f1735"]);
  half(0, ["#e9d9a8", "#bcd0c8", "#7fa9b4"]);
  cloud(sky, 60, "255 240 200", 0.1);
  cloud(sky, 60, "30 20 10", 0.14);
  const gold = "#d9ab4e";
  const pale = "#f2dfa4";
  const star = (x, y, r) => {
    sky.beginPath();
    for (let k = 0; k < 10; k++)
      sky.lineTo(
        x + Math.sin((k * TAU) / 10) * (k % 2 ? r * 0.42 : r),
        y - Math.cos((k * TAU) / 10) * (k % 2 ? r * 0.42 : r),
      );
    sky.fill();
  };
  sky.fillStyle = gold;
  for (const [x, y, r] of [
    [-0.72, -0.25, 0.07],
    [-0.45, -0.6, 0.05],
    [0.42, -0.66, 0.06],
    [0.74, -0.3, 0.075],
    [-0.36, -0.26, 0.035],
    [0.38, -0.3, 0.04],
    [-0.14, -0.88, 0.035],
    [0.6, -0.1, 0.03],
  ])
    star(x, y, r);
  // The moon: a full face with a crescent lit on it.
  sky.fillStyle = gold;
  sky.beginPath();
  sky.arc(0, -0.52, 0.24, 0, TAU);
  sky.fill();
  sky.fillStyle = pale;
  sky.beginPath();
  sky.arc(0, -0.52, 0.24, -Math.PI / 2, Math.PI / 2, true);
  sky.ellipse(0, -0.52, 0.1, 0.24, 0, Math.PI / 2, -Math.PI / 2, false);
  sky.fill();
  sky.strokeStyle = "#6b4c1c";
  sky.lineWidth = 0.012;
  sky.beginPath();
  sky.arc(0, -0.52, 0.24, 0, TAU);
  sky.stroke();
  // The sun, opposite.
  sky.save();
  sky.translate(0, 0.52);
  for (let k = 0; k < 16; k++) {
    sky.rotate(TAU / 16);
    sky.fillStyle = k % 2 ? gold : "#c5652c";
    sky.beginPath();
    sky.moveTo(-0.045, -0.2);
    sky.lineTo(0, k % 2 ? -0.36 : -0.31);
    sky.lineTo(0.045, -0.2);
    sky.fill();
  }
  sky.fillStyle = pale;
  sky.beginPath();
  sky.arc(0, 0, 0.21, 0, TAU);
  sky.fill();
  sky.strokeStyle = "#8a5a22";
  sky.stroke();
  sky.restore();

  // -------------------------------------------------------- the pendulum door's glass
  const GW = 1240;
  const GH = 1000;
  const glass = pen(GW, GH);
  glass.fillStyle = "rgb(24 26 24 / 0.16)";
  glass.fillRect(0, 0, GW, GH);
  const leaf = glass.createPattern(brassPhoto, "repeat");
  glass.strokeStyle = glass.fillStyle = leaf;
  glass.lineWidth = 12;
  glass.strokeRect(44, 44, GW - 88, GH - 88);
  glass.lineWidth = 5;
  glass.strokeRect(68, 68, GW - 136, GH - 136);
  // A spray of leaves in each corner, on a curling stem.
  for (const [sx, sy] of [
    [1, 1],
    [-1, 1],
    [1, -1],
    [-1, -1],
  ]) {
    glass.save();
    glass.translate(sx > 0 ? 0 : GW, sy > 0 ? 0 : GH);
    glass.scale(sx, sy);
    for (const flip of [false, true]) {
      glass.save();
      if (flip) glass.transform(0, 1, 1, 0, 0, 0);
      glass.lineWidth = 6;
      glass.beginPath();
      glass.moveTo(96, 96);
      glass.bezierCurveTo(150, 150, 250, 150, 330, 104);
      glass.stroke();
      for (let k = 0; k < 5; k++) {
        const t = 0.16 + k * 0.2;
        const x = 96 + 234 * t;
        const y = 96 + 190 * t * (1 - t) + 8 * t;
        glass.save();
        glass.translate(x, y);
        glass.rotate(0.9 - t * 1.2);
        glass.beginPath();
        glass.moveTo(0, 0);
        glass.quadraticCurveTo(22, -20, 52 - k * 4, 0);
        glass.quadraticCurveTo(22, 20, 0, 0);
        glass.fill();
        glass.restore();
      }
      glass.restore();
    }
    glass.restore();
  }
  // Gilt wears away in flecks.
  glass.globalCompositeOperation = "destination-out";
  for (let i = 0; i < 260; i++) {
    glass.globalAlpha = random() * 0.7;
    glass.beginPath();
    glass.arc(random() * GW, random() * GH, 1 + random() * 7, 0, TAU);
    glass.fill();
  }

  return {
    hall_clock_dial: { bc: png(dial), n: png(normalOf(raised, S, 2.2)), orm: png(orm) },
    hall_clock_sky: { bc: png(sky) },
    hall_clock_glass: { bc: png(glass) },
  };
}`;

await bakeInChrome({
  script: BAKE,
  args: [dataUrl(join(OUT, "prop_antique_brass_bc.webp"), "image/webp")],
  widths: { hall_clock_dial: 1600, hall_clock_sky: 512, hall_clock_glass: 1024 },
  alpha: ["hall_clock_dial_bc", "hall_clock_glass_bc"],
});
