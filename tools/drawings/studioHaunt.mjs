// The woman in Sora's drawing (Episode 1 studio haunting, November 28, 2026). The Wat
// Phnom illustration on the drafting table is inked on the left and only pencilled on
// the right; a woman Sora never drew comes into that pencilled half, a little nearer
// each time Sora looks. Three overlays, each the whole sheet (2000 x 1400 design units,
// stretched to 2048 x 2048 like the illustration itself), transparent except for her:
//
//   1. far off between the pencilled trees, small and faint: a few light strokes that
//      could be a sapling until you look again;
//   2. nearer, on the path: clearly a woman, long hair down past her shoulders, arms
//      hanging, the face left blank;
//   3. after the telephone call: right at the front of the picture, as tall as the
//      trees, the hair down over the face and the pencil pressed hard, the face
//      scribbled over as if someone tried to rub her out and could not.
//
// Graphite only, through the same pencil filter as the illustration (pen.mjs), so she
// sits in the paper's tooth like Sora's own lines. The game lays each one over the
// sheet (src/episodes/ep1/prologue/StudioSketchFigure.ts).

import { random, spline } from "./pen.mjs";

const W = 2000;
const H = 1400;

/** One graphite line: `o` its darkness (0–1), `w` its width in design units. */
function line(out, r, pts, { o = 0.5, w = 1.1, smooth = true, tremor = 0.6 } = {}) {
  if (pts.length < 2) return;
  const path = smooth && pts.length > 2 ? spline(pts, 2) : pts;
  // A hand's tremor: a slow wander and a little grit.
  const a = r(0, 6.3);
  const b = r(0, 6.3);
  let s = 0;
  const shaken = path.map((p, i) => {
    if (i) s += Math.hypot(p[0] - path[i - 1][0], p[1] - path[i - 1][1]);
    const q = path[Math.min(i + 1, path.length - 1)];
    const z = path[Math.max(i - 1, 0)];
    const tx = q[0] - z[0];
    const ty = q[1] - z[1];
    const len = Math.hypot(tx, ty) || 1;
    const off = tremor * (0.7 * Math.sin(s / 23 + a) + 0.3 * Math.sin(s / 7 + b));
    return [p[0] - (ty / len) * off, p[1] + (tx / len) * off];
  });
  const d = "M" + shaken.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L");
  out.push(
    `<path d="${d}" stroke-opacity="${Math.min(1, o).toFixed(2)}" stroke-width="${w.toFixed(2)}"/>`,
  );
}

/** Strokes laid side by side down a band: the way a pencil shades hair or a shadow. */
function shade(out, r, edgeL, edgeR, { gap = 3, o = 0.4, w = 0.9, slant = 0.25 } = {}) {
  // edgeL / edgeR: functions of t (0 top, 1 bottom) giving [x, y].
  const n = Math.max(2, Math.round(1 / (gap / 100)));
  for (let k = 0; k <= n; k++) {
    const t = k / n;
    const [x0, y0] = edgeL(t);
    const [x1, y1] = edgeR(t);
    const lift = (x1 - x0) * slant;
    const cut = r(0.02, 0.12);
    line(
      out,
      r,
      [
        [x0 + (x1 - x0) * cut, y0 + lift * cut],
        [x1 - (x1 - x0) * cut, y1 - lift * (1 - cut)],
      ],
      { o: o * r(0.7, 1.1), w: w * r(0.8, 1.2), smooth: false, tremor: 0.25 },
    );
  }
}

/**
 * A woman standing, facing out of the picture, in a long sampot and a fitted blouse,
 * her hair loose and long. `cx` her middle, `feet` the ground under her, `h` her
 * height, all in design units. `detail` 0 (a few light marks), 1 (drawn), 2 (pressed
 * hard, hair over the face, the face scribbled out).
 */
function woman(out, r, cx, feet, h, detail) {
  const u = h / 100;
  const P = (x, y) => [cx + x * u, feet - y * u];
  const tilt = 0.09; // her head lolls a little to her right (the picture's left)
  const head = { x: -0.8, y: 92.5, rx: 5.4, ry: 6.8 };
  const dark = [0.26, 0.5, 0.78][detail];
  const lightO = [0.16, 0.3, 0.45][detail];
  const w = [0.9, 1.05, 1.5][detail] * Math.max(1, u / 2.2);

  // Construction first, as anyone draws a figure: a light centre line and the ground.
  if (detail >= 1) {
    line(out, r, [P(0.2, 101), P(-0.6, 0)], { o: lightO * 0.5, w: w * 0.6, smooth: false });
    line(out, r, [P(-15, 0.5), P(16, -0.5)], { o: lightO * 0.8, w: w * 0.7, smooth: false });
  }

  // Head: an oval, gone over more than once.
  const headPts = (k) =>
    Array.from({ length: 26 }, (_, i) => {
      const a = (i / 25) * Math.PI * 2 + k * 0.4;
      const x = head.x + Math.cos(a) * head.rx * (1 + k * 0.03);
      const y = head.y + Math.sin(a) * head.ry * (1 - k * 0.02);
      // Turned with the tilt about the chin.
      const dx = x - head.x;
      const dy = y - (head.y - head.ry);
      return P(
        head.x + dx * Math.cos(tilt) - dy * Math.sin(tilt),
        head.y - head.ry + dx * Math.sin(tilt) + dy * Math.cos(tilt),
      );
    });
  for (let k = 0; k < [1, 2, 3][detail]; k++)
    line(out, r, headPts(k), { o: (k ? lightO : dark) * r(0.8, 1), w });

  // Neck, shoulders (a little hunched, the right one lower), the blouse to the waist.
  const neckL = P(-2.6, 84.5);
  const neckR = P(1.8, 84.8);
  line(out, r, [P(-2.2, 86.5), neckL, P(-7, 82.5), P(-11.5, 80.2), P(-13, 78)], { o: dark, w });
  line(out, r, [P(1.6, 86.6), neckR, P(6.5, 82.2), P(10.6, 79.4), P(12, 76.8)], { o: dark, w });
  line(out, r, [P(-12.4, 77), P(-11, 68), P(-9.4, 60), P(-8.6, 55.5)], { o: dark * 0.9, w });
  line(out, r, [P(11.5, 76), P(10.4, 67.5), P(9, 60), P(8.2, 55.5)], { o: dark * 0.9, w });

  // Arms hang straight, a hand's width from her sides; long fingers, slightly curled.
  const arm = (side) => {
    const sx = side * 13.2;
    line(
      out,
      r,
      [P(sx, 78), P(sx + side * 1.6, 66), P(sx + side * 1.8, 56), P(sx + side * 1.2, 46.5)],
      { o: dark * 0.85, w },
    );
    line(
      out,
      r,
      [
        P(sx - side * 2.6, 75),
        P(sx - side * 1.6, 66),
        P(sx - side * 1.0, 56),
        P(sx - side * 1.2, 47),
      ],
      { o: dark * 0.6, w: w * 0.9 },
    );
    if (detail >= 1)
      for (let f = 0; f < 4; f++) {
        const fx = sx + side * (1.2 - f * 0.9);
        line(
          out,
          r,
          [P(fx, 46.8), P(fx + side * 0.3, 43.4 - f * 0.3), P(fx - side * 0.2, 40.6 - f * 0.5)],
          {
            o: dark * 0.7,
            w: w * 0.75,
          },
        );
      }
  };
  arm(-1);
  arm(1);

  // The sampot: a sash at the waist, then down to the ankles, a little wider at the hem,
  // with the long folds of a wrapped skirt.
  line(out, r, [P(-9, 55.5), P(-0.5, 54.6), P(8.6, 55.6)], { o: dark, w });
  line(out, r, [P(-9.2, 52.4), P(-0.4, 51.4), P(8.8, 52.6)], { o: dark * 0.7, w: w * 0.9 });
  line(out, r, [P(-9.4, 52), P(-10.6, 30), P(-11.2, 12), P(-11.6, 3.5)], { o: dark, w });
  line(out, r, [P(8.9, 52), P(10, 30), P(10.6, 12), P(11, 3.4)], { o: dark, w });
  line(out, r, [P(-11.6, 3.5), P(-4, 2.6), P(3, 2.8), P(11, 3.4)], { o: dark * 0.8, w });
  if (detail >= 1) {
    for (const [x0, x1, lo] of [
      [-3.5, -4.6, 6],
      [1.2, 1.8, 4.5],
      [5.2, 6.8, 8],
      [-6.6, -8.4, 14],
    ])
      line(out, r, [P(x0, 50.5), P((x0 + x1) / 2, 30), P(x1, lo)], {
        o: lightO * 1.1,
        w: w * 0.8,
      });
  }

  // Bare feet, close together, toes a little in.
  if (detail >= 1) {
    line(out, r, [P(-5.6, 3), P(-6.4, 0.6), P(-2.6, -0.2), P(-1.6, 1.4)], { o: dark * 0.8, w });
    line(out, r, [P(1.4, 3), P(1.2, 0.4), P(4.8, -0.4), P(5.2, 1.6)], { o: dark * 0.8, w });
  }

  // Hair: loose, black, long; a curtain from the crown down past the breast on both
  // sides, falling over the shoulders. In the last stage it hangs over the face too.
  const crown = P(head.x - 0.6, head.y + head.ry + 0.4);
  const strands = [9, 22, 40][detail];
  for (let k = 0; k < strands; k++) {
    const t = k / Math.max(1, strands - 1);
    const side = t < 0.5 ? -1 : 1;
    const spread = (Math.abs(t - 0.5) * 2) ** 0.8;
    const overFace = detail === 2 || spread > 0.62;
    if (!overFace) continue;
    const x0 = head.x + (t - 0.5) * head.rx * 2.1;
    const len = (detail === 2 ? 34 : 26) + r(-3, 5) + spread * 6;
    const xEnd = head.x + side * (3 + spread * 12) + r(-1.6, 1.6);
    const sway = r(-1.4, 1.4);
    line(
      out,
      r,
      [
        crown,
        P(x0, head.y + head.ry * 0.7),
        P(x0 + side * spread * 4 + sway, head.y - head.ry * 0.3),
        P((x0 + xEnd) / 2 + side * spread * 3, head.y - len * 0.55),
        P(xEnd, head.y - len),
      ],
      { o: dark * r(0.7, 1.05), w: w * r(0.7, 1.05) },
    );
  }
  // The dark mass of the hair, shaded down its length (one side lighter, as if a lamp
  // were off to her left).
  if (detail >= 1) {
    const top = head.y + head.ry * 0.9;
    const bottom = head.y - (detail === 2 ? 34 : 26);
    for (const side of [-1, 1]) {
      shade(
        out,
        r,
        (t) => P(head.x + side * (head.rx * (0.9 - 0.1 * t)), top - (top - bottom) * t),
        (t) => P(head.x + side * (head.rx * 0.9 + 3 + 9 * t), top - (top - bottom) * t - 1),
        {
          gap: detail === 2 ? 1.4 : 2.4,
          o: (side < 0 ? 0.8 : 0.55) * dark,
          w: w * 0.85,
          slant: -0.6,
        },
      );
    }
  }
  if (detail === 2) {
    // Hair hanging straight down over the face, close strands, so nothing of it shows.
    for (let k = 0; k < 34; k++) {
      const t = k / 33;
      const x = head.x + (t - 0.5) * head.rx * 1.9 + r(-0.3, 0.3);
      const fall = head.y - head.ry - r(4, 12);
      line(
        out,
        r,
        [
          P(head.x + (t - 0.5) * head.rx * 1.2, head.y + head.ry * 0.95),
          P(x, head.y + head.ry * 0.2),
          P(x + r(-0.5, 0.5), head.y - head.ry * 0.6),
          P(x + r(-1.2, 1.2), fall),
        ],
        { o: r(0.55, 0.85), w: w * r(0.7, 1), tremor: 0.35 },
      );
    }
    // Then scribbled over, hard, round and round: someone tried to rub her out.
    const scrub = [];
    for (let k = 0; k < 40; k++) {
      const a = k * 2.3 + r(-0.5, 0.5);
      const rr = r(0.3, 1) * head.rx * 1.1;
      scrub.push(P(head.x + Math.cos(a) * rr, head.y - 1 + Math.sin(a) * rr * 1.2));
    }
    line(out, r, scrub, { o: 0.8, w: w * 1.15, tremor: 0.9 });
    // The blouse in shadow down her left side (the picture's right), close hatching.
    shade(
      out,
      r,
      (t) => P(4 + t * 0.5, 78 - t * 23),
      (t) => P(10.8 - t * 2.2, 77 - t * 22),
      { gap: 1.5, o: 0.36, w: w * 0.75, slant: 0.35 },
    );
  }
  if (detail >= 1)
    shade(
      out,
      r,
      (t) => P(-14 + t * 26, 0.8),
      (t) => P(-11 + t * 26, -1.6),
      { gap: detail === 2 ? 2 : 4, o: lightO, w: w * 0.8, slant: 0.1 },
    );
}

/** The pencil filter of pen.mjs (Sheet.svg), over a transparent sheet. */
function overlay(paths, seed) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" width="100%" height="100%">
<defs><filter id="pencil" filterUnits="userSpaceOnUse" x="0" y="0" width="${W}" height="${H}"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="${seed}" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 2.2 0 0 0 -0.5" result="m"/><feComposite in="SourceGraphic" in2="m" operator="in"/></filter></defs>
<g filter="url(#pencil)" fill="none" stroke="#57534e" stroke-linecap="round" stroke-linejoin="round">${paths.join("")}</g>
</svg>`;
}

/** Where she stands in each stage: [middle x, ground y, height] in design units. */
export const FIGURE_STAGES = [
  [1492, 962, 92],
  [1404, 1012, 168],
  [1572, 1146, 520],
];

function stage(k) {
  return () => {
    const r = random(1932 + k * 17);
    const out = [];
    const [cx, feet, h] = FIGURE_STAGES[k];
    woman(out, r, cx, feet, h, k);
    return overlay(out, 3 + k);
  };
}

export const studioHauntTextures = FIGURE_STAGES.map((_, k) => ({
  name: `illustration_figure_${k + 1}`,
  file: `T_studio_illustration_figure_${k + 1}`,
  size: [2048, 2048],
  alpha: true,
  draw: stage(k),
}));
