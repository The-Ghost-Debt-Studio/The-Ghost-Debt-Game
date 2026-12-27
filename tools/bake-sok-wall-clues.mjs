#!/usr/bin/env node
// Bakes Uncle Sok's four study wall password clues (`I · 4`, `II · 7`, `III · 1`, `IV · 5`)
// as hyper-realistic hand-scratched & dry-chalk-on-wood PBR decal maps (`_bc`, `_n`, `_orm`).
// Uses real photographed teak wood grain (rotated vertically to match the study's tongue-and-groove
// boards) so every chalk stroke breaks naturally over wood fibers, knots, and vertical plank seams,
// with zero artificial sticker border or dark vignette halo.
//
// Run: `node tools/bake-sok-wall-clues.mjs`
import { join } from "node:path";
import { OUT, bakeInChrome, dataUrl } from "./bake-in-chrome.mjs";

const BAKE = String.raw`async function bake(woodUrl, idx) {
  const woodPhoto = new Image();
  await new Promise((resolve, reject) => {
    const keep = setInterval(() => {}, 25);
    woodPhoto.onload = () => {
      clearInterval(keep);
      resolve();
    };
    woodPhoto.onerror = (err) => {
      clearInterval(keep);
      reject(err);
    };
    woodPhoto.src = woodUrl;
  });

  const S = 1024;
  const TAU = Math.PI * 2;

  const makeCanvas = (w, h) => {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c.getContext("2d", { willReadFrequently: true });
  };
  const png = (g) => g.canvas.toDataURL("image/png").split(",")[1];

  // Build a crisp vertical wood-grain + micro-fiber heightfield from the real teak photograph.
  const buildWoodField = (seedOffset) => {
    const g = makeCanvas(S, S);
    g.save();
    g.translate(S / 2, S / 2);
    g.rotate(Math.PI / 2);
    const pat = g.createPattern(woodPhoto, "repeat");
    g.fillStyle = pat;
    g.translate((seedOffset * 197) % 512, (seedOffset * 283) % 512);
    g.scale(1.15, 1.35);
    g.fillRect(-S, -S, S * 2, S * 2);
    g.restore();

    const img = g.getImageData(0, 0, S, S).data;
    const grain = new Float32Array(S * S);
    const seam = new Float32Array(S);
    // Keep vertical plank seams natural and off-center so they break chalk organically
    // without slicing straight down the core stem of the central password numeral.
    const joints = [
      Math.round(S * (0.28 + ((seedOffset * 7) % 5) * 0.012)),
      Math.round(S * (0.69 + ((seedOffset * 11) % 5) * 0.012)),
    ];
    for (let x = 0; x < S; x++) {
      let dMin = 999;
      for (const jx of joints) dMin = Math.min(dMin, Math.abs(x - jx));
      seam[x] = dMin < 3.5 ? -(1 - dMin / 3.5) * 0.85 : dMin < 8 ? 0.14 * (1 - (dMin - 3.5) / 4.5) : 0;
    }

    // Extract multi-scale real teak grain (local high-pass + absolute tone) from the actual photograph,
    // avoiding periodic corduroy striping so chalk breaks organically across real wood pores & fibers.
    const lumArr = new Float32Array(S * S);
    for (let i = 0; i < S * S; i++) {
      const p = i * 4;
      lumArr[i] = (img[p] * 0.299 + img[p + 1] * 0.587 + img[p + 2] * 0.114) / 255;
    }
    // 1D horizontal box blur (radius 10) for local wood-fiber high-pass detail
    const blurX = new Float32Array(S * S);
    for (let y = 0; y < S; y++) {
      const row = y * S;
      let sum = 0;
      const r = 10;
      for (let x = -r; x <= r; x++) sum += lumArr[row + Math.max(0, Math.min(S - 1, x))];
      for (let x = 0; x < S; x++) {
        blurX[row + x] = sum / (r * 2 + 1);
        const add = lumArr[row + Math.min(S - 1, x + r + 1)];
        const rem = lumArr[row + Math.max(0, x - r)];
        sum += add - rem;
      }
    }

    const hash2 = (x, y) => {
      let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seedOffset, 1442695041)) >>> 0;
      h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
      return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    };

    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const idx = y * S + x;
        const lum = lumArr[idx];
        const hp = (lum - blurX[idx]) * 4.2; // crisp real vertical wood-fiber ridges & dark pores
        // Aperiodic stretched micro-grain (vertically elongated 1:7) + chalk-dust tooth
        const microWood = (hash2(x >> 1, y >> 4) - 0.5) * 0.24 + (hash2(x, y >> 2) - 0.5) * 0.16;
        const fineTooth = (hash2(x, y) - 0.5) * 0.14;
        const h = Math.max(0, Math.min(1, 0.52 + (lum - 0.34) * 1.45 + hp + microWood + fineTooth + seam[x]));
        grain[idx] = h;
      }
    }
    return { grain, seam, joints };
  };

  const makeRng = (seed0) => {
    let s = seed0 >>> 0;
    return () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
  };

  // Multi-medium realistic hand-chalk + carved wood scratch drawer
  const makeDrawer = (seed) => {
    const rand = makeRng(seed);
    const chalkCtx = makeCanvas(S, S);
    const scratchCtx = makeCanvas(S, S);
    const dustCtx = makeCanvas(S, S);

    // Dry chalk stick + knife scratch along an organic polyline
    const strokePath = (pts, opts = {}) => {
      const {
        width = 20,
        pressure = 0.96,
        scratch = 0.5,
        passes = 5,
        jitter = 2.4,
        dust = 0.45,
        taperEnds = true,
      } = opts;
      if (pts.length < 2) return;

      const dense = [];
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, y0] = pts[i];
        const [x1, y1] = pts[i + 1];
        const len = Math.hypot(x1 - x0, y1 - y0);
        const steps = Math.max(3, Math.ceil(len / 3.5));
        for (let k = 0; k < steps; k++) {
          const t = k / steps;
          dense.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t]);
        }
      }
      dense.push(pts[pts.length - 1]);

      // 1. Sharp knife / nail wood scratch along the core & slight secondary score
      if (scratch > 0) {
        for (let sPass = 0; sPass < 2; sPass++) {
          scratchCtx.save();
          scratchCtx.lineCap = "round";
          scratchCtx.lineJoin = "round";
          scratchCtx.strokeStyle = "rgba(255,255,255," + Math.min(1, scratch * (sPass === 0 ? 1 : 0.45)) + ")";
          scratchCtx.lineWidth = Math.max(2.0, width * (sPass === 0 ? 0.22 : 0.12));
          scratchCtx.beginPath();
          const sox = sPass === 0 ? 0 : (rand() - 0.5) * width * 0.35;
          for (let i = 0; i < dense.length; i++) {
            const jx = (rand() - 0.5) * jitter * 0.65 + sox;
            const jy = (rand() - 0.5) * jitter * 0.65;
            if (i === 0) scratchCtx.moveTo(dense[i][0] + jx, dense[i][1] + jy);
            else scratchCtx.lineTo(dense[i][0] + jx, dense[i][1] + jy);
          }
          scratchCtx.stroke();
          scratchCtx.restore();
        }
      }

      // 2. Broad dry-chalk core pass with uneven stick pressure + edge crumbling
      for (let p = 0; p < passes; p++) {
        const offNorm = (p / Math.max(1, passes - 1) - 0.5) * width * 0.58;
        const pBias = 1 - Math.abs(p / Math.max(1, passes - 1) - 0.5) * 0.55;
        for (let i = 1; i < dense.length; i++) {
          const u = i / (dense.length - 1);
          const taper = taperEnds
            ? Math.sin(Math.min(1, u * 7) * (Math.PI / 2)) *
              Math.sin(Math.min(1, (1 - u) * 7) * (Math.PI / 2))
            : 1;
          const dx = dense[i][0] - dense[i - 1][0];
          const dy = dense[i][1] - dense[i - 1][1];
          const l = Math.hypot(dx, dy) || 1;
          const nx = -dy / l;
          const ny = dx / l;

          const x = dense[i][0] + nx * offNorm + (rand() - 0.5) * jitter;
          const y = dense[i][1] + ny * offNorm + (rand() - 0.5) * jitter;
          const press = (0.45 + 0.55 * taper) * pressure * pBias * (0.68 + 0.45 * rand());
          const rx = Math.max(1.5, width * (0.16 + 0.16 * rand()) * (0.55 + 0.45 * taper));
          const ry = Math.max(1.8, width * (0.22 + 0.2 * rand()) * (0.55 + 0.45 * taper));

          chalkCtx.fillStyle = "rgba(255,255,255," + Math.min(0.95, press * 0.62) + ")";
          chalkCtx.beginPath();
          chalkCtx.ellipse(x, y, rx, ry, (rand() - 0.5) * 0.45, 0, TAU);
          chalkCtx.fill();

          // Crumbly dry chalk flecks & gravity dust trail
          if (dust > 0 && rand() < dust * 0.6) {
            const fx = x + (rand() - 0.5) * width * 1.5;
            const fy = y + (rand() - 0.18) * width * 1.85;
            const fr = 0.9 + rand() * 2.6;
            dustCtx.fillStyle = "rgba(255,255,255," + (0.12 + rand() * 0.34) + ")";
            dustCtx.beginPath();
            dustCtx.arc(fx, fy, fr, 0, TAU);
            dustCtx.fill();
          }
        }
      }

      // 3. Soft rubbed chalk smear immediately hugging the stroke (like a real finger/chalk edge)
      if (dust > 0) {
        dustCtx.save();
        dustCtx.lineCap = "round";
        dustCtx.lineJoin = "round";
        dustCtx.strokeStyle = "rgba(255,255,255," + (0.18 * dust) + ")";
        dustCtx.lineWidth = width * 1.65;
        dustCtx.beginPath();
        for (let i = 0; i < dense.length; i++) {
          if (i === 0) dustCtx.moveTo(dense[i][0], dense[i][1] + 2);
          else dustCtx.lineTo(dense[i][0], dense[i][1] + 2);
        }
        dustCtx.stroke();
        dustCtx.restore();
      }
    };

    const roughRing = (cx, cy, rx, ry, rot = 0, opts = {}) => {
      const steps = 54;
      const pts = [];
      const startA = -0.35 + (rand() - 0.5) * 0.6;
      const total = TAU * (opts.turns ?? 1.12);
      for (let i = 0; i <= steps; i++) {
        const a = startA + (i / steps) * total;
        const wob = 1 + Math.sin(a * 3 + seed) * 0.036 + Math.cos(a * 5 - seed) * 0.025;
        const lx = Math.cos(a) * rx * wob;
        const ly = Math.sin(a) * ry * wob;
        const x = cx + lx * Math.cos(rot) - ly * Math.sin(rot);
        const y = cy + lx * Math.sin(rot) + ly * Math.cos(rot);
        pts.push([x, y]);
      }
      strokePath(pts, opts);
    };

    // Expressive hand-written chalk/knife letterforms with authentic slanting & pressure
    const GLYPHS = {
      "I": [[[0.52, 0.04], [0.48, 0.96]], [[0.2, 0.07], [0.82, 0.04]], [[0.18, 0.95], [0.82, 0.93]]],
      "V": [[[0.12, 0.05], [0.49, 0.95], [0.88, 0.04]]],
      "F": [[[0.2, 0.05], [0.16, 0.96]], [[0.16, 0.07], [0.86, 0.03]], [[0.18, 0.49], [0.74, 0.45]]],
      "O": [[[0.52, 0.05], [0.22, 0.18], [0.14, 0.54], [0.26, 0.87], [0.54, 0.96], [0.8, 0.82], [0.86, 0.46], [0.74, 0.14], [0.46, 0.06]]],
      "U": [[[0.18, 0.06], [0.18, 0.72], [0.34, 0.93], [0.58, 0.95], [0.78, 0.85], [0.84, 0.64], [0.84, 0.05]]],
      "R": [[[0.18, 0.06], [0.16, 0.96]], [[0.18, 0.08], [0.68, 0.05], [0.82, 0.22], [0.74, 0.45], [0.54, 0.52], [0.17, 0.52]], [[0.46, 0.51], [0.86, 0.96]]],
      "L": [[[0.22, 0.06], [0.17, 0.94], [0.84, 0.92]]],
      "E": [[[0.2, 0.06], [0.16, 0.95]], [[0.18, 0.06], [0.84, 0.04]], [[0.18, 0.49], [0.72, 0.47]], [[0.17, 0.94], [0.86, 0.92]]],
      "S": [[[0.82, 0.16], [0.58, 0.05], [0.3, 0.09], [0.18, 0.26], [0.28, 0.45], [0.7, 0.54], [0.84, 0.72], [0.72, 0.91], [0.44, 0.96], [0.16, 0.86]]],
      "N": [[[0.16, 0.96], [0.2, 0.06], [0.8, 0.94], [0.84, 0.05]]],
      "T": [[[0.1, 0.09], [0.9, 0.05]], [[0.52, 0.07], [0.48, 0.96]]],
      "H": [[[0.2, 0.06], [0.16, 0.96]], [[0.84, 0.05], [0.8, 0.96]], [[0.18, 0.51], [0.82, 0.47]]],
      "G": [[[0.82, 0.18], [0.56, 0.05], [0.26, 0.15], [0.14, 0.49], [0.26, 0.85], [0.56, 0.96], [0.82, 0.83], [0.84, 0.53], [0.52, 0.54]]],
      "A": [[[0.14, 0.96], [0.52, 0.05], [0.86, 0.96]], [[0.26, 0.62], [0.74, 0.59]]],
      // Bold, unmistakable hand-written password numerals 4, 7, 1, 5
      "4": [
        [[0.68, 0.06], [0.52, 0.28], [0.3, 0.54], [0.1, 0.68], [0.94, 0.63]],
        [[0.71, 0.05], [0.68, 0.52], [0.66, 0.96]],
      ],
      "7": [
        [[0.12, 0.1], [0.52, 0.07], [0.88, 0.06], [0.68, 0.36], [0.48, 0.68], [0.34, 0.96]],
        [[0.26, 0.52], [0.76, 0.48]],
      ],
      "1": [
        [[0.22, 0.26], [0.52, 0.05], [0.51, 0.52], [0.49, 0.94]],
        [[0.2, 0.95], [0.82, 0.92]],
      ],
      "5": [
        [[0.84, 0.07], [0.24, 0.09], [0.19, 0.44], [0.44, 0.37], [0.72, 0.44], [0.86, 0.63], [0.78, 0.86], [0.52, 0.96], [0.22, 0.92], [0.13, 0.81]],
      ],
    };

    const drawText = (str, cx, cy, h, opts = {}) => {
      const { spacing = 0.72, strokeW = Math.max(9, h * 0.15), scratch = 0.5, pressure = 0.95 } = opts;
      const chars = [...str];
      const wEach = h * 0.62;
      const step = h * spacing;
      const totalW = (chars.length - 1) * step + wEach;
      let curX = cx - totalW / 2;
      for (const ch of chars) {
        const strokes = GLYPHS[ch];
        if (strokes) {
          const slant = 0.05 + (rand() - 0.5) * 0.05;
          const yOff = (rand() - 0.5) * h * 0.04;
          for (const st of strokes) {
            const pts = st.map(([gx, gy]) => [
              curX + gx * wEach + (0.5 - gy) * h * slant,
              cy - h / 2 + gy * h + yOff,
            ]);
            strokePath(pts, {
              width: strokeW,
              pressure,
              scratch,
              passes: strokeW > 20 ? 7 : 5,
              jitter: Math.max(1.5, strokeW * 0.12),
              dust: strokeW > 20 ? 0.62 : 0.38,
            });
          }
        }
        curX += ch === " " ? step * 0.6 : step;
      }
    };

    // Organic hand-brushed chalk smudges / horizontal finger wipes on the timber boards
    const addChalkSmudge = (cx, cy, rx, ry, count = 6) => {
      for (let i = 0; i < count; i++) {
        const sx = cx + (rand() - 0.5) * rx;
        const sy = cy + (rand() - 0.5) * ry;
        const rad = 36 + rand() * 88;
        const grad = dustCtx.createRadialGradient(sx, sy, 2, sx, sy, rad);
        grad.addColorStop(0, "rgba(255,255,255," + (0.14 + rand() * 0.14) + ")");
        grad.addColorStop(1, "rgba(255,255,255,0)");
        dustCtx.fillStyle = grad;
        dustCtx.fillRect(sx - rad, sy - rad, rad * 2, rad * 2);
      }
    };

    // Subtle organic splintered wood-scratches & faint fingernail/key marks on the boards
    const addStrayScratches = (count = 5) => {
      for (let i = 0; i < count; i++) {
        const sx = 210 + rand() * 604;
        const sy = 160 + rand() * 680;
        const ang = (rand() - 0.5) * 0.7;
        const len = 24 + rand() * 48;
        const mx = sx + Math.cos(ang) * len * 0.5 + (rand() - 0.5) * 9;
        const my = sy + Math.sin(ang) * len * 0.5 + (rand() - 0.5) * 9;
        strokePath(
          [[sx, sy], [mx, my], [sx + Math.cos(ang) * len, sy + Math.sin(ang) * len]],
          { width: 3.5, pressure: 0.18, scratch: 0.32, passes: 1, jitter: 2.2, dust: 0.06 },
        );
      }
    };

    return { chalkCtx, scratchCtx, dustCtx, strokePath, roughRing, drawText, addChalkSmudge, addStrayScratches, rand };
  };

  // Composite chalk + carved wood grooves + real vertical wood-grain heightfield into PBR bc (RGBA), n, orm
  const finishClue = (drawer, wood) => {
    const chalk = drawer.chalkCtx.getImageData(0, 0, S, S).data;
    const scratch = drawer.scratchCtx.getImageData(0, 0, S, S).data;
    const dust = drawer.dustCtx.getImageData(0, 0, S, S).data;
    const { grain, seam } = wood;

    const bcCtx = makeCanvas(S, S);
    const bcImg = bcCtx.createImageData(S, S);
    const ormCtx = makeCanvas(S, S);
    const ormImg = ormCtx.createImageData(S, S);
    const nCtx = makeCanvas(S, S);
    const nImg = nCtx.createImageData(S, S);
    const height = new Float32Array(S * S);

    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const idx = y * S + x;
        const p = idx * 4;
        const gH = grain[idx]; // 0..1 vertical wood-fiber ridge height
        const inJoint = seam[x] < -0.25 ? 1 : 0;

        const cRaw = chalk[p + 3] / 255;
        const sRaw = scratch[p + 3] / 255;
        const dRaw = dust[p + 3] / 255;

        // Dry chalk catches strongly on raised vertical wood fibers & flakes off recessed pores/seams!
        const fiberTooth = Math.pow(Math.max(0, Math.min(1, (gH - 0.1) * 1.38)), 0.85);
        const seamBreak = inJoint ? 0.22 : 1.0;
        const cCov = Math.min(1, cRaw * (0.34 + 0.96 * fiberTooth) * seamBreak);
        const dCov = Math.min(0.68, dRaw * (0.32 + 0.72 * fiberTooth) * seamBreak);

        // Knife/nail scratch gouges expose a narrow dark V-groove core with lighter raw-teak splintered lips
        const sCov = Math.min(1, sRaw * (inJoint ? 0.25 : 0.78));
        const bevel = sRaw > 0.12 && sRaw < 0.65 ? (1 - Math.abs(sRaw - 0.36) / 0.3) * 0.65 : 0;

        // Clean alpha: completely invisible on untouched wood, crisp powdery chalk + raw scored timber where drawn
        const alpha = Math.max(0, Math.min(1, 1 - (1 - cCov) * (1 - dCov * 0.72) * (1 - sCov * 0.58)));

        // Aged dusty chalk (#988a72) weathered with damp dark mottling so it blends into old teak instead of glowing white
        const chalkShare =
          alpha > 0.001
            ? Math.min(1, (cCov * 1.45 + dCov * 0.78) / (cCov * 1.45 + dCov * 0.78 + sCov * 0.48 + 1e-4))
            : 0;
        const weather =
          0.74 +
          0.26 *
            (0.5 +
              0.3 * Math.sin(x * 0.017 + y * 0.011 + idx * 0.0003) +
              0.2 * Math.cos(x * 0.031 - y * 0.023));
        const tone = (gH - 0.5) * 26;
        const cr = Math.max(0, Math.min(255, (152 + tone) * weather));
        const cg = Math.max(0, Math.min(255, (138 + tone * 0.9) * weather));
        const cb = Math.max(0, Math.min(255, (114 + tone * 0.78) * weather));
        const wr = (36 + gH * 24 + bevel * 82) * weather;
        const wg = (23 + gH * 16 + bevel * 58) * weather;
        const wb = (14 + gH * 10 + bevel * 34) * weather;

        bcImg.data[p] = Math.round(wr * (1 - chalkShare) + cr * chalkShare);
        bcImg.data[p + 1] = Math.round(wg * (1 - chalkShare) + cg * chalkShare);
        bcImg.data[p + 2] = Math.round(wb * (1 - chalkShare) + cb * chalkShare);
        bcImg.data[p + 3] = Math.round(alpha * 232);

        // Deeper carved groove & dry chalk relief catching raking lamplight across vertical teak ribs
        height[idx] = gH * 0.48 - sCov * 2.1 + bevel * 0.52 + cCov * 0.92 + dCov * 0.16;

        // ORM: AO darkened inside knife cuts, ultra-matte powdery chalk roughness (~0.97), non-metal
        ormImg.data[p] = Math.round(255 * (1 - sCov * 0.52));
        ormImg.data[p + 1] = Math.round(255 * Math.min(0.99, 0.9 + cCov * 0.08));
        ormImg.data[p + 2] = 0;
        ormImg.data[p + 3] = 255;
      }
    }

    const hAt = (x, y) => height[Math.min(S - 1, Math.max(0, y)) * S + Math.min(S - 1, Math.max(0, x))];
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const p = (y * S + x) * 4;
        const dx = (hAt(x - 1, y) - hAt(x + 1, y)) * 3.2;
        const dy = (hAt(x, y + 1) - hAt(x, y - 1)) * 3.2;
        const len = Math.hypot(dx, dy, 1);
        nImg.data[p] = Math.round((dx / len) * 127 + 128);
        nImg.data[p + 1] = Math.round((dy / len) * 127 + 128);
        nImg.data[p + 2] = Math.round((1 / len) * 127 + 128);
        nImg.data[p + 3] = 255;
      }
    }

    bcCtx.putImageData(bcImg, 0, 0);
    nCtx.putImageData(nImg, 0, 0);
    ormCtx.putImageData(ormImg, 0, 0);
    return { bc: png(bcCtx), n: png(nCtx), orm: png(ormCtx) };
  };

  const SPECS = [
    { id: "sok_wall_clue_1", seed: 5101, roman: "I", digit: "4", motif: "lives", caption: "FOUR LIVES" },
    { id: "sok_wall_clue_2", seed: 5207, roman: "II", digit: "7", motif: "nights", caption: "SEVENTH NIGHT" },
    { id: "sok_wall_clue_3", seed: 5301, roman: "III", digit: "1", motif: "heir", caption: "ONE HEIR LEFT" },
    { id: "sok_wall_clue_4", seed: 5405, roman: "IV", digit: "5", motif: "seals", caption: "FIVE SEALS" },
  ];

  const out = {};
  const spec = SPECS[idx];
  {
    const wood = buildWoodField(idx + 1);
    const d = makeDrawer(spec.seed);

    d.addChalkSmudge(512, 540, 480, 480, 6);
    d.addStrayScratches(7);

    // 1. Hand-scratched Roman numeral order header (I / II / III / IV) + rough double underline
    d.drawText(spec.roman, 512, 134, 110, {
      spacing: 0.72,
      strokeW: 19,
      scratch: 0.65,
      pressure: 0.98,
    });
    d.strokePath([[312, 214], [514, 206], [718, 216]], {
      width: 13,
      pressure: 0.88,
      scratch: 0.55,
      passes: 4,
      jitter: 3.2,
      dust: 0.4,
    });
    d.strokePath([[356, 232], [520, 227], [678, 234]], {
      width: 7.5,
      pressure: 0.62,
      scratch: 0.35,
      passes: 2,
      jitter: 2.5,
      dust: 0.25,
    });

    // 2. Expressive hand-sketched pact motif directly on the timber planks
    if (spec.motif === "lives") {
      // Four bold carved tally strokes — first three violently slashed through (Chea, Chhun, Kanha), 4th intact!
      for (let k = 0; k < 4; k++) {
        const x = 330 + k * 116;
        d.strokePath([[x - 12, 276], [x + 10, 444]], {
          width: 24,
          pressure: 0.98,
          scratch: 0.82,
          passes: 6,
          jitter: 2.6,
          dust: 0.5,
        });
      }
      d.strokePath([[288, 408], [452, 356], [622, 304]], {
        width: 18,
        pressure: 0.94,
        scratch: 0.88,
        passes: 5,
        jitter: 3.0,
        dust: 0.52,
      });
    } else if (spec.motif === "nights") {
      // Chalk-shaded waning crescent moon + seven trembling night circles
      for (let layer = 0; layer < 3; layer++) {
        const r = 64 - layer * 10;
        const pts = [];
        for (let k = 0; k <= 18; k++) {
          const a = 0.48 * Math.PI + (k / 18) * Math.PI * 1.04;
          pts.push([336 + layer * 8 + Math.cos(a) * r, 360 + Math.sin(a) * r]);
        }
        d.strokePath(pts, { width: 15 - layer * 2, pressure: 0.94, scratch: 0.5, passes: 4, dust: 0.4 });
      }
      const stars = [
        [446, 314], [524, 296], [606, 312], [686, 336],
        [474, 402], [560, 412], [648, 416],
      ];
      for (const [sx, sy] of stars) {
        // Rough hand-chalked night tallies / filled chalk star-dots (like hasty chalk pips on timber)
        d.strokePath([[sx - 13, sy - 9], [sx + 13, sy + 9]], { width: 12, pressure: 0.94, scratch: 0.4, passes: 3, dust: 0.3 });
        d.strokePath([[sx + 12, sy - 10], [sx - 12, sy + 10]], { width: 12, pressure: 0.94, scratch: 0.4, passes: 3, dust: 0.3 });
        d.strokePath([[sx, sy - 16], [sx, sy + 16]], { width: 10, pressure: 0.88, scratch: 0.32, passes: 2, dust: 0.25 });
      }
    } else if (spec.motif === "heir") {
      // Flickering oil-lamp wick flame with chalk rays above a broad wick dish
      d.strokePath(
        [[512, 266], [564, 326], [568, 376], [542, 418], [512, 430], [482, 418], [456, 376], [460, 326], [512, 266]],
        { width: 20, pressure: 0.96, scratch: 0.7, passes: 5, dust: 0.48 },
      );
      d.strokePath([[512, 328], [512, 414]], { width: 12, pressure: 0.92, scratch: 0.55, passes: 4, dust: 0.3 });
      d.strokePath([[404, 452], [512, 446], [620, 452]], { width: 16, pressure: 0.94, scratch: 0.65, passes: 5, dust: 0.4 });
      for (const ray of [
        [[422, 322], [364, 298]],
        [[414, 382], [352, 388]],
        [[602, 322], [660, 298]],
        [[610, 382], [672, 388]],
      ]) {
        d.strokePath(ray, { width: 11, pressure: 0.85, scratch: 0.45, passes: 3, dust: 0.3 });
      }
    } else {
      // Winding river line + five thick hand-drawn seal rings along the water
      const river = [];
      for (let k = 0; k <= 26; k++) {
        const t = k / 26;
        const rx = 204 + t * 616;
        const ry = 368 + Math.sin(t * Math.PI * 2.1 - 0.5) * 38;
        river.push([rx, ry]);
      }
      d.strokePath(river, { width: 16, pressure: 0.9, scratch: 0.6, passes: 5, dust: 0.42 });
      for (let k = 0; k < 5; k++) {
        const t = 0.08 + k * 0.21;
        const rx = 204 + t * 616;
        const ry = 368 + Math.sin(t * Math.PI * 2.1 - 0.5) * 38;
        d.roughRing(rx, ry, 34, 34, k * 0.4, { width: 13, pressure: 0.95, scratch: 0.58, passes: 4, dust: 0.35 });
      }
    }

    // 3. Huge, bold, unmistakably legible hand-chalked & wood-scratched password digit
    d.drawText(spec.digit, 512, 656, 274, {
      spacing: 0.72,
      strokeW: 36,
      scratch: 0.78,
      pressure: 1.0,
    });
    // Varied frantic hand-scrawled emphasis around each digit so the four marks feel genuinely hand-written
    if (idx === 0) {
      d.roughRing(512, 656, 162, 168, -0.08, {
        width: 15,
        pressure: 0.9,
        scratch: 0.55,
        passes: 5,
        jitter: 3.8,
        dust: 0.48,
        turns: 1.18,
      });
    } else if (idx === 1) {
      d.strokePath([[350, 818], [516, 804], [678, 814]], {
        width: 17,
        pressure: 0.94,
        scratch: 0.68,
        passes: 5,
        jitter: 3.2,
        dust: 0.45,
      });
      d.strokePath([[376, 842], [518, 832], [656, 840]], {
        width: 11,
        pressure: 0.8,
        scratch: 0.48,
        passes: 3,
        jitter: 2.6,
        dust: 0.3,
      });
    } else if (idx === 2) {
      d.roughRing(512, 656, 146, 166, 0.06, {
        width: 15,
        pressure: 0.92,
        scratch: 0.58,
        passes: 5,
        jitter: 3.6,
        dust: 0.46,
        turns: 1.14,
      });
    } else {
      // Hand-scratched corner brackets framing the 5
      d.strokePath([[340, 514], [326, 656], [344, 798]], {
        width: 15,
        pressure: 0.9,
        scratch: 0.62,
        passes: 4,
        jitter: 3.0,
        dust: 0.4,
      });
      d.strokePath([[682, 512], [696, 654], [678, 796]], {
        width: 15,
        pressure: 0.9,
        scratch: 0.62,
        passes: 4,
        jitter: 3.0,
        dust: 0.4,
      });
    }

    // 4. Bold, clear hand-chalked caption beneath
    d.drawText(spec.caption, 512, 898, 56, {
      spacing: 0.78,
      strokeW: 11.5,
      scratch: 0.48,
      pressure: 0.94,
    });

    out[spec.id] = finishClue(d, wood);
  }

  return out;
}`;

const woodData = dataUrl(join(OUT, "al_teak_bc.webp"), "image/webp");
for (let idx = 0; idx < 4; idx++) {
  const id = `sok_wall_clue_${idx + 1}`;
  await bakeInChrome({
    script: BAKE,
    args: [woodData, idx],
    widths: { [id]: 1024 },
    alpha: [`${id}_bc`],
  });
}
