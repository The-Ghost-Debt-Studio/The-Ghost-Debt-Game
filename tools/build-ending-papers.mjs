#!/usr/bin/env node
/**
 * The two papers Sora holds at dawn, built on the photographed sheets in
 * `art-source/textures/ep1/chanthou-papers` and written to `village-brands/`:
 *
 *   sok_seal_map_{bc,n,r}.webp   1931 survey map with Sok's red-ink route (also on the 3D prop)
 *   sok_seal_map_mask.webp       its worn, torn outline, for the full-screen view
 *   sok_seal_map_blood.webp      the blood that soaks into the village pagoda
 *   sok_names_note_{en,km}.webp  Sok's four names, the last one scraped and written over
 *
 * Usage: node tools/build-ending-papers.mjs        (ONLY=map or ONLY=note for one)
 */
import { rmSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import {
  PAPERS,
  LINEN,
  SCRATCH,
  HAND,
  PRINT,
  clamp01,
  byte,
  mix,
  smooth,
  bump,
  random,
  noise2,
  fbm,
  draw,
  rgb,
  blurred,
  alphaOf,
  luminance,
  fibres,
  over,
  soak,
  lit,
  normalMap,
  save,
} from "./lib/paper.mjs";

// ---------------------------------------------------------------- the map

/** Everything on the map is placed in these units; the blood in ResolutionView uses them too. */
const MAP_W = 1536;
const MAP_H = 1152;
const FOLDS_X = [384, 768, 1152];
const FOLD_Y = 576;
const NEAT = 58;

/** Samples cubic Béziers into points with a natural wander (widths run along them). */
function channel(d, widthFrom, widthTo, wander, seed) {
  const n = noise2(seed);
  const v = d.match(/-?\d+(\.\d+)?/g).map(Number);
  const points = [];
  const beziers = (v.length - 2) / 6;
  const bends = beziers * 6; // how often it changes its mind
  for (let b = 0; b < beziers; b++) {
    const [x0, y0, x1, y1, x2, y2, x3, y3] = v.slice(b * 6, b * 6 + 8);
    const steps = 110;
    for (let s = b ? 1 : 0; s <= steps; s++) {
      const t = s / steps;
      const q = 1 - t;
      const along = (b + t) / beziers;
      const k = [q * q * q, 3 * q * q * t, 3 * q * t * t, t * t * t];
      points.push({
        x:
          k[0] * x0 +
          k[1] * x1 +
          k[2] * x2 +
          k[3] * x3 +
          (fbm(n, along * bends, 1, 2) - 0.5) * wander,
        y:
          k[0] * y0 +
          k[1] * y1 +
          k[2] * y2 +
          k[3] * y3 +
          (fbm(n, along * bends, 9, 2) - 0.5) * wander,
        r: mix(widthFrom, widthTo, along) * (0.75 + n(along * 34, 5) * 0.5),
      });
    }
  }
  return points;
}

/** Signed distance to the water's edge (negative in the water), in map units, at half size. */
function waterField(channels) {
  const w = MAP_W / 2;
  const h = MAP_H / 2;
  const field = new Float32Array(w * h).fill(1e6);
  for (const points of channels)
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1];
      const b = points[i];
      const vx = b.x - a.x;
      const vy = b.y - a.y;
      const len2 = vx * vx + vy * vy || 1;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const px = x * 2 - a.x;
          const py = y * 2 - a.y;
          const t = clamp01((px * vx + py * vy) / len2);
          const d = Math.hypot(px - vx * t, py - vy * t) - mix(a.r, b.r, t);
          const p = y * w + x;
          if (d < field[p]) field[p] = d;
        }
    }
  return (x, y) => {
    const fx = Math.min(w - 1.001, Math.max(0, x / 2));
    const fy = Math.min(h - 1.001, Math.max(0, y / 2));
    const x0 = Math.floor(fx);
    const y0 = Math.floor(fy);
    const p = y0 * w + x0;
    return mix(
      mix(field[p], field[p + 1], fx - x0),
      mix(field[p + w], field[p + w + 1], fx - x0),
      fy - y0,
    );
  };
}

const SEALS = [
  {
    x: 278,
    y: 824,
    r: 38,
    roman: "I",
    en: "House of the family",
    km: "ផ្ទះគ្រួសារ",
    at: [300, 902],
  },
  {
    x: 544,
    y: 584,
    r: 56,
    roman: "II",
    en: "Village pagoda",
    km: "វត្តភូមិ",
    at: [548, 474],
    big: 1,
  },
  { x: 886, y: 676, r: 32, roman: "III", en: "River clinic", km: "គ្លីនិកទឹក", at: [868, 752] },
  { x: 1118, y: 476, r: 31, roman: "IV", en: "Old crossing", km: "កំពង់ចម្លង", at: [1062, 392] },
  {
    x: 1332,
    y: 308,
    r: 33,
    roman: "V",
    en: "Forest shrine",
    km: "ខ្ទមអ្នកតាក្នុងព្រៃ",
    at: [1316, 216],
  },
];

const RED = "#7a120c";
const BROWN = "#2a1a0e";

/** A ring drawn twice round by an unsteady hand. */
function penRing(x, y, r, rand, width) {
  let out = "";
  for (let loop = 0; loop < 2; loop++) {
    const start = rand() * 6.28;
    const points = [];
    for (let i = 0; i <= 15; i++) {
      const a = start + (i / 14) * Math.PI * 2;
      const rr = r * (0.95 + rand() * 0.09) + i * 0.16;
      points.push([x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.97]);
    }
    let d = `M${points[0].map((v) => v.toFixed(1)).join(" ")}`;
    for (let i = 1; i < points.length - 1; i++) {
      const mx = (points[i][0] + points[i + 1][0]) / 2;
      const my = (points[i][1] + points[i + 1][1]) / 2;
      d += `Q${points[i].map((v) => v.toFixed(1)).join(" ")} ${mx.toFixed(1)} ${my.toFixed(1)}`;
    }
    out += `<path d="${d}" stroke-width="${(width * (loop ? 0.6 : 1)).toFixed(1)}" stroke-opacity="${loop ? 0.75 : 0.95}"/>`;
  }
  return `<g fill="none" stroke="${RED}" stroke-linecap="round">${out}</g>`;
}

const SEAL_ICONS = [
  `<path d="M0-21-23-4M0-21 23-4M-27-3H27M-17-3V10H17V-3M-13 10V23M0 10V23M13 10V23M-4-3V10M5-3V10"/>`,
  `<path d="M-4-38V-28M-4-28C-11-19-21-13-33-12M-4-28C3-19 13-13 25-12M-4-19C-12-9-22-3-36-2M-4-19C4-9 14-3 28-2M-26-2V22M18-2V22M-18-2V22M10-2V22M-9 22V5H2V22M-36 23H42M-31 28H38M34 22V4C30 0 32-8 34-26 36-8 38 0 34 4"/><path d="M-10-12H3M-12-2-4-12 4-2" stroke-width="1.4"/>`,
  `<path d="M-15 4 0-10 15 4M-11 4V12H11V4M-19 17Q-12 13-6 17T7 17 19 17"/>`,
  `<path d="M-17 4Q0 15 17 4L11-2H-11ZM0-2V-15M0-15 9-5"/>`,
  `<path d="M0-17-17-3H17ZM-10-3V12H10V-3M-14 13H14M0-3V5"/>`,
];

/** Halo text: where it falls, the printed map is left out so Sok's words stay readable. */
function sealLabels(halo) {
  const paint = halo
    ? `fill="#000" stroke="#000" stroke-width="13" stroke-linejoin="round"`
    : `fill="${RED}"`;
  return SEALS.map(({ roman, en, km, at: [x, y], big }) => {
    const size = big ? 44 : 34;
    return `<g ${paint} text-anchor="middle" font-family='${HAND}' transform="rotate(-1.6 ${x} ${y})">
      <text x="${x}" y="${y}" font-size="${size}" ${halo ? "" : `stroke="${RED}" stroke-width="0.7"`}>${roman}. ${en}</text>
      <text x="${x}" y="${y + size * 0.86}" font-size="${size * 0.74}">${km}</text></g>`;
  }).join("");
}

const PEN = `<filter id="pen" x="-5%" y="-5%" width="110%" height="110%">
  <feTurbulence type="fractalNoise" baseFrequency="0.09" numOctaves="3" seed="38"/>
  <feDisplacementMap in="SourceGraphic" scale="2.4" xChannelSelector="R" yChannelSelector="G"/></filter>
  <filter id="press" x="-2%" y="-2%" width="104%" height="104%">
  <feTurbulence type="fractalNoise" baseFrequency="0.35" numOctaves="2" seed="5"/>
  <feDisplacementMap in="SourceGraphic" scale="0.9" xChannelSelector="R" yChannelSelector="G"/></filter>`;

const ROAD =
  "M 58 1034 C 250 1010 430 900 660 896 C 900 892 1010 800 1180 738 C 1290 700 1390 650 1478 588";

function printedMap(water) {
  const rand = random(1931);
  const serif = `font-family='${PRINT}'`;
  let frame = "";
  const inner = NEAT;
  const outer = NEAT - 12;
  for (let i = 0; i * 48 < MAP_W - 2 * inner; i++)
    if (i % 2 === 0)
      for (const y of [outer + 2, MAP_H - inner + 2])
        frame += `<rect x="${inner + i * 48}" y="${y}" width="${Math.min(48, MAP_W - 2 * inner - i * 48)}" height="8"/>`;
  for (let i = 0; i * 48 < MAP_H - 2 * inner; i++)
    if (i % 2 === 0)
      for (const x of [outer + 2, MAP_W - inner + 2])
        frame += `<rect x="${x}" y="${inner + i * 48}" width="8" height="${Math.min(48, MAP_H - 2 * inner - i * 48)}"/>`;

  // What the surveyor put on the ground: never in the water, the cartouche or the key.
  const free = (x, y) =>
    x > NEAT + 12 &&
    x < MAP_W - NEAT - 12 &&
    y > NEAT + 12 &&
    y < MAP_H - NEAT - 12 &&
    !(x < 640 && y < 250) &&
    !(x > 1030 && y > 970) &&
    Math.hypot(x - 1010, y - 172) > 96 &&
    water(x, y) > 10;
  let ground = "";
  // Paddy: little tufts in broken rows on the low land by the water.
  for (let i = 0; i < 1500; i++) {
    const x = rand() * MAP_W;
    const y = Math.round((rand() * MAP_H) / 13) * 13;
    const d = water(x, y);
    if (!free(x, y) || d > 130 || rand() < d / 150) continue;
    ground += `<path d="M${x.toFixed(1)} ${y}h9M${(x + 2).toFixed(1)} ${y}l-1-4M${(x + 4.5).toFixed(1)} ${y}v-5M${(x + 7).toFixed(1)} ${y}l1-4"/>`;
  }
  // Forest: small round crowns with a shadow side, thick on the hills.
  const wood = noise2(77);
  for (let i = 0; i < 2600; i++) {
    const x = rand() * MAP_W;
    const y = rand() * MAP_H;
    if (!free(x, y) || water(x, y) < 70 || fbm(wood, x / 170, y / 170, 3) < 0.56) continue;
    const r = 2.6 + rand() * 2.4;
    ground += `<path d="M${(x - r).toFixed(1)} ${y.toFixed(1)}a${r.toFixed(1)} ${r.toFixed(1)} 0 1 1 ${(r * 2).toFixed(1)} 0a${r.toFixed(1)} ${(r * 0.8).toFixed(1)} 0 0 1-${(r * 2).toFixed(1)} 0M${(x + r * 0.4).toFixed(1)} ${(y + r * 0.5).toFixed(1)}l${(r * 0.9).toFixed(1)} ${(r * 0.5).toFixed(1)}"/>`;
  }
  // Sugar palms.
  for (let i = 0; i < 46; i++) {
    const x = rand() * MAP_W;
    const y = rand() * MAP_H;
    if (!free(x, y)) continue;
    ground += `<path stroke-width="1" d="M${x.toFixed(1)} ${y.toFixed(1)}v-13m0 0q-6-5-9-1m9 1q-4-8-8-7m8 7q0-8 2-9m-2 9q5-8 9-5m-9 5q6-3 9 2"/>`;
  }

  /** Houses: small black blocks strewn along a lane. */
  const hamlet = (x, y, count, spread, label, dx, dy, anchor = "start", size = 15) => {
    let blocks = "";
    for (let i = 0; i < count; i++) {
      const bx = x + (rand() - 0.5) * spread;
      const by = y + (rand() - 0.5) * spread * 0.55;
      blocks += `<rect x="${bx.toFixed(1)}" y="${by.toFixed(1)}" width="${(3.5 + rand() * 4).toFixed(1)}" height="${(3 + rand() * 2.5).toFixed(1)}" transform="rotate(${(rand() * 50 - 25).toFixed(0)} ${bx.toFixed(1)} ${by.toFixed(1)})"/>`;
    }
    return `${blocks}<text x="${x + dx}" y="${y + dy}" text-anchor="${anchor}" font-size="${size}" font-style="italic" ${serif}>${label}</text>`;
  };

  let rose = "";
  for (let i = 0; i < 16; i++) {
    const long = i % 4 === 0 ? 62 : i % 2 === 0 ? 44 : 28;
    const w = i % 4 === 0 ? 9 : i % 2 === 0 ? 7 : 4;
    rose += `<g transform="rotate(${i * 22.5})"><path d="M0-${long}L${w}-${w + 2}L0 0Z" fill="${BROWN}"/><path d="M0-${long}L-${w}-${w + 2}L0 0Z" fill="none" stroke-width="1"/></g>`;
  }
  let degrees = "";
  for (let i = 0; i < 72; i++)
    degrees += `<path d="M0-70V-${i % 6 === 0 ? 78 : 74}" transform="rotate(${i * 5})"/>`;

  return `<defs>${PEN}<clipPath id="sheet"><rect x="${NEAT}" y="${NEAT}" width="${MAP_W - 2 * NEAT}" height="${MAP_H - 2 * NEAT}"/></clipPath></defs>
  <g filter="url(#press)" stroke="none" fill="${BROWN}">
    <g fill="none" stroke="${BROWN}">
      <rect x="${outer}" y="${outer}" width="${MAP_W - 2 * outer}" height="${MAP_H - 2 * outer}" stroke-width="3"/>
      <rect x="${inner}" y="${inner}" width="${MAP_W - 2 * inner}" height="${MAP_H - 2 * inner}" stroke-width="1.4"/>
    </g>
    <g fill-opacity="0.85">${frame}</g>
    <g clip-path="url(#sheet)">
      <g fill="none" stroke="${BROWN}" stroke-width="0.9" stroke-opacity="0.3">
        ${[384, 768, 1152].map((x) => `<path d="M${x + 22} 0V${MAP_H}"/>`).join("")}${[300, 640, 980].map((y) => `<path d="M0 ${y}H${MAP_W}"/>`).join("")}
      </g>
      <g fill="none" stroke="#33301c" stroke-width="0.85" stroke-opacity="0.62">${ground}</g>
      <path d="${ROAD}" fill="none" stroke="${BROWN}" stroke-width="6.5"/>
      <path d="${ROAD}" fill="none" stroke="#e9cf9a" stroke-width="4"/>
      <path d="M 660 896 C 640 1000 700 1060 690 1120M 1180 738 C 1260 820 1330 820 1480 850M 300 985 C 260 900 290 870 282 838" fill="none" stroke="${BROWN}" stroke-width="1.3" stroke-dasharray="7 4"/>
      ${hamlet(690, 890, 34, 92, "", 0, 0)}
      ${hamlet(1300, 690, 12, 60, "Khum Prey Kmeng", -12, 42, "middle")}
      ${hamlet(420, 985, 11, 60, "Phum Trapeang Chhouk", 4, 40, "middle")}
      ${hamlet(700, 400, 9, 50, "Srok Basedth", -34, 4, "end")}
      ${hamlet(160, 560, 7, 42, "Phum Thmei", 0, 34, "middle")}
      ${hamlet(305, 800, 6, 70, "", 0, 0)}${hamlet(620, 570, 8, 70, "", 0, 0)}
    </g>
    <g ${serif}>
      <text x="722" y="948" text-anchor="middle" font-size="27" font-weight="700" letter-spacing="4">KAMPONG SPEU</text>
      <text x="722" y="978" text-anchor="middle" font-size="22" font-family='"Khmer MN","Chenla"'>កំពង់ស្ពឺ</text>
      <path id="roadName" d="M 900 862 C 1008 820 1072 758 1172 718 C 1284 680 1384 630 1472 570" fill="none"/>
      <text font-size="13" letter-spacing="2.4"><textPath href="#roadName" startOffset="30">ROUTE COLONIALE N° 4</textPath></text>
      <path id="riverName" d="M 372 826 C 436 744 492 694 572 686 C 660 684 720 740 800 768" fill="none"/>
      <text font-size="22" font-style="italic" letter-spacing="3" fill="#21404a"><textPath href="#riverName" startOffset="12">Prêk Thnot · ព្រែកត្នោត</textPath></text>
      <text x="150" y="330" font-size="16" font-style="italic" letter-spacing="5">Phnom Sruoch</text>
      <text x="${MAP_W / 2}" y="35" text-anchor="middle" font-size="13" letter-spacing="3">INDOCHINE FRANÇAISE  ·  CAMBODGE</text>
      <text x="${NEAT}" y="${MAP_H - 24}" font-size="12" font-style="italic">Dressé, héliogravé et publié par le Service Géographique, Hanoï</text>
      <text x="${MAP_W - NEAT}" y="${MAP_H - 24}" text-anchor="end" font-size="12" font-style="italic">Tirage de 1931</text>
    </g>
    <g ${serif} text-anchor="middle">
      <rect x="78" y="78" width="540" height="152" fill="none" stroke="${BROWN}" stroke-width="3"/>
      <rect x="85" y="85" width="526" height="138" fill="none" stroke="${BROWN}" stroke-width="1"/>
      <text x="348" y="113" font-size="17" font-weight="700" letter-spacing="1.8">SERVICE GÉOGRAPHIQUE DE L’INDOCHINE</text>
      <path d="M180 126H320M376 126H516" stroke="${BROWN}" stroke-width="1"/><path d="M348 119l7 7-7 7-7-7z"/>
      <text x="348" y="168" font-size="38" font-weight="700" letter-spacing="5">KAMPONG SPEU</text>
      <text x="348" y="193" font-size="22" font-family='"Khmer MN","Chenla"'>ខេត្តកំពង់ស្ពឺ</text>
      <text x="348" y="213" font-size="14.5" font-style="italic" letter-spacing="0.8">Échelle 1 : 50 000  ·  Feuille N° 14  ·  1931</text>
    </g>
    <g transform="translate(1010 172)" fill="none" stroke="${BROWN}" stroke-width="1.1">
      <circle r="70" stroke-width="1.8"/><circle r="66"/><circle r="22"/>${degrees}${rose}
      <text y="-84" text-anchor="middle" font-size="22" font-weight="700" ${serif} fill="${BROWN}" stroke="none">N</text>
    </g>
    <g transform="translate(1072 1030)" ${serif}>
      <text x="180" y="-14" text-anchor="middle" font-size="14" letter-spacing="2.4">ÉCHELLE KILOMÉTRIQUE</text>
      <rect width="360" height="9" fill="none" stroke="${BROWN}" stroke-width="1.3"/>
      ${[0, 2, 4].map((i) => `<rect x="${i * 72}" width="72" height="4.5"/><rect x="${(i + 1) * 72}" y="4.5" width="${i === 4 ? 0 : 72}" height="4.5"/>`).join("")}
      ${[0, 1, 2, 3, 4, 5].map((i) => `<text x="${i * 72}" y="27" text-anchor="middle" font-size="13">${i}${i === 5 ? " km" : ""}</text>`).join("")}
    </g>
  </g>`;
}

async function buildMap() {
  console.log("Map");
  const W = 2048;
  const H = 1536;
  const unit = MAP_W / W;
  const water = waterField([
    channel(
      "20 985 C 170 925 250 872 293 775 C 350 660 420 628 510 612 C 674 562 728 746 894 702 C 1072 654 1142 446 1304 342 C 1384 290 1440 248 1540 150",
      11,
      15,
      26,
      3,
    ),
    channel("830 712 C 800 600 860 520 800 420 C 760 330 850 260 830 40", 6, 1.2, 64, 8),
    channel("955 678 C 1010 800 940 900 1000 960 C 1030 1010 960 1060 980 1130", 5.5, 1.4, 60, 12),
    channel("296 772 C 210 700 250 610 160 500 C 130 440 90 420 40 400", 4, 1, 56, 21),
  ]);

  const paper = await rgb(
    sharp(path.join(PAPERS, "blank_tailor_slip.jpg"))
      .extract({ left: 14, top: 14, width: 996, height: 996 })
      .flop()
      .resize(W, H, { fit: "fill", kernel: "lanczos3" }),
  );
  const linen = luminance(await rgb(sharp(LINEN).resize(W, H, { fit: "cover" })));
  const paperL = luminance(paper);
  const paperSoft = await blurred(paperL, W, H, 7);

  const rand = random(404);
  const [printed, sok, halo, loose] = await Promise.all([
    draw("map-print", W, H, `0 0 ${MAP_W} ${MAP_H}`, printedMap(water)),
    draw(
      "map-sok",
      W,
      H,
      `0 0 ${MAP_W} ${MAP_H}`,
      `<defs>${PEN}</defs><g filter="url(#pen)">
        <path d="M 306 798 Q 408 690 500 622M 596 606 Q 726 666 852 676M 912 658 Q 1010 590 1094 498M 1140 456 Q 1230 398 1306 328" fill="none" stroke="${RED}" stroke-width="4.6" stroke-linecap="round" stroke-dasharray="17 13"/>
        ${SEALS.map(
          (s, i) =>
            `${penRing(s.x, s.y, s.r, rand, s.big ? 5.4 : 4)}<g transform="translate(${s.x} ${s.y}) scale(${s.big ? 1 : 0.95})" fill="none" stroke="${BROWN}" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">${SEAL_ICONS[i]}</g>`,
        ).join("")}
        <path d="M 246 786 C 262 806 292 840 314 862M 313 788 C 296 810 266 838 243 860" fill="none" stroke="${RED}" stroke-width="5.6" stroke-linecap="round"/>
        ${sealLabels(false)}
      </g>`,
    ),
    draw(
      "map-halo",
      W,
      H,
      `0 0 ${MAP_W} ${MAP_H}`,
      sealLabels(true) +
        SEALS.map(
          (s) => `<circle cx="${s.x}" cy="${s.y}" r="${s.r - 3}" fill="#000" fill-opacity="0.5"/>`,
        ).join("") +
        `<rect x="74" y="74" width="548" height="160"/><circle cx="1010" cy="172" r="80"/><rect x="1050" y="996" width="404" height="70"/><rect x="590" y="918" width="264" height="64"/>`,
    ),
    draw("map-fibres", W, H, `0 0 ${W} ${H}`, fibres(W, H, 5200, 9)),
  ]);
  const haloSoft = await blurred(alphaOf(halo), W, H, 2.5);

  const bc = new Float32Array(W * H * 3);
  const height = new Float32Array(W * H);
  const tooth = new Float32Array(W * H);
  const wear = new Float32Array(W * H);
  const mask = Buffer.alloc(W * H);
  const n = noise2(1);
  const grain = noise2(2);
  const land = noise2(42);

  const hills = [
    [215, 345, 150, 9],
    [1265, 905, 170, 8],
    [690, 190, 120, 4.5],
    [1390, 480, 95, 4],
    [120, 700, 90, 3.5],
    [560, 1060, 110, 3.6],
  ];
  const elevation = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const mx = x * unit;
      const my = y * unit;
      const bank = Math.max(0, water(mx, my));
      let e =
        fbm(land, mx / 210, my / 210, 4) * 7 * smooth(0, 190, bank) +
        3 * (1 - Math.exp(-bank / 160));
      for (const [hx, hy, hr, top] of hills)
        e += top * bump(Math.hypot(mx - hx, (my - hy) * 1.25), hr) * smooth(0, 110, bank);
      elevation[y * W + x] = e;
    }

  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const mx = x * unit;
      const my = y * unit;
      const jig = (fbm(n, mx / 60, my / 60, 3) - 0.5) * 7;
      const fine = grain(x * 0.75, y * 0.75) * 0.6 + grain(x * 0.31 + 50, y * 0.31) * 0.4;

      // The folds: a sharp ridge, rubbed to bare fibre where the sheet was opened most.
      let ridge = 0;
      let slope = 0;
      let rub = 0;
      const dy = my - FOLD_Y + jig * 0.45;
      const folds = FOLDS_X.map((fx) => mx - fx + jig * 0.45);
      for (const [d, lie] of [...folds.map((d, i) => [d, i % 2 ? -1 : 1]), [dy, 1]]) {
        const ad = Math.abs(d);
        if (ad > 120) continue;
        ridge += lie * bump(d, 2.6);
        slope += lie * Math.sign(d) * Math.exp(-ad / 34) * 0.07;
        rub = Math.max(rub, bump(d, 2.1) * smooth(0.36, 0.72, fbm(n, mx / 9, my / 9, 3)));
        rub = Math.max(rub, bump(d, 7) * 0.5 * smooth(0.6, 0.8, fbm(n, mx / 14 + 30, my / 14, 3)));
      }
      const corner = Math.hypot(Math.min(...folds.map(Math.abs)), dy);
      rub = Math.max(rub, smooth(17, 3, corner + (fine - 0.5) * 12) * 0.95);
      const hole = smooth(4.6, 3.4, corner + (fbm(n, mx / 3, my / 3, 2) - 0.5) * 6);

      // The edge: nibbled all round, split a little where each fold runs out.
      const edge = Math.min(mx, MAP_W - mx, my, MAP_H - my);
      let bite = 5 + fbm(n, mx / 46 + 9, my / 46, 4) * 13 + (fine - 0.5) * 3;
      bite +=
        26 * bump(Math.min(...folds.map(Math.abs)), 5) * smooth(60, 0, Math.min(my, MAP_H - my));
      bite += 20 * bump(dy, 5) * smooth(60, 0, Math.min(mx, MAP_W - mx));
      const cornerCut = Math.hypot(
        Math.max(0, 44 - Math.min(mx, MAP_W - mx)),
        Math.max(0, 44 - Math.min(my, MAP_H - my)),
      );
      const inside = Math.min(edge - bite, 44 - cornerCut);
      mask[p] = byte(255 * smooth(-0.9, 0.9, inside) * (1 - hole));
      rub = Math.max(rub, smooth(5, 0, inside) * 0.9);

      // Paper.
      const cloud = fbm(n, mx / 220 + 3, my / 220 + 7, 4);
      const weave = linen[p] / 255 - 0.5;
      const shade =
        (1 + (fine - 0.5) * 0.075 + weave * 0.07) *
        mix(0.93, 1.05, cloud) *
        (1 - 0.2 * smooth(90, 0, inside)) *
        (1 + slope);
      for (let c = 0; c < 3; c++) bc[p * 3 + c] = paper[p * 3 + c] * shade * [0.95, 0.9, 0.8][c];

      // Hand-laid colour washes, each with the darker line a brush leaves where it dries.
      const bank = water(mx, my);
      const within = mx > NEAT && mx < MAP_W - NEAT && my > NEAT && my < MAP_H - NEAT ? 1 : 0;
      const wash = (amount, colour) => {
        for (let c = 0; c < 3; c++)
          bc[p * 3 + c] *= mix(1, colour[c], Math.min(0.95, amount * within));
      };
      const e = elevation[p];
      const spread = fbm(n, mx / 28, my / 28, 3) - 0.5;
      const forest = e - 6.4 + spread * 1.6;
      wash(smooth(-0.05, 0.12, forest) * 0.42 + bump(forest - 0.1, 0.13) * 0.16, [0.78, 0.86, 0.6]);
      const paddy = 46 + spread * 50 - bank;
      wash(smooth(-2, 3, paddy) * smooth(0, 3, bank) * 0.3, [0.86, 0.94, 0.72]);
      wash(smooth(1.2, -1.2, bank) * (0.62 + spread * 0.5), [0.5, 0.72, 0.76]);
      wash(bump(bank + 2.4, 1.7) * 0.4, [0.5, 0.68, 0.74]);

      // Engraving: contours that keep their width on any slope, then the river banks.
      const free = within * (1 - haloSoft[p] / 255);
      const cut = (amount, colour) => {
        const a = amount * free * (1 - rub) * (0.7 + 0.3 * smooth(0.2, 0.6, fine));
        for (let c = 0; c < 3; c++) bc[p * 3 + c] *= mix(1, colour[c] / 255, a);
      };
      if (bank > 1.5 && x > 0 && y > 0 && x < W - 1 && y < H - 1) {
        const gx = (elevation[p + 1] - elevation[p - 1]) / 2;
        const gy = (elevation[p + W] - elevation[p - W]) / 2;
        const grade = Math.hypot(gx, gy) + 1e-6;
        const level = e / 0.8;
        const near = Math.round(level);
        const px = Math.abs((level - near) * 0.8) / grade;
        const main = near % 5 === 0;
        if (near > 0)
          cut(
            smooth(main ? 1.75 : 1.15, main ? 0.7 : 0.25, px) * (main ? 0.72 : 0.5),
            [120, 66, 34],
          );
      }
      cut(smooth(1.15, 0.35, Math.abs(bank)) * 0.92, [34, 56, 64]);
      for (const [line, weight] of [
        [-3.1, 0.5],
        [-6, 0.34],
        [-8.8, 0.22],
      ])
        cut(smooth(0.85, 0.2, Math.abs(bank - line)) * weight, [34, 62, 72]);

      const hp = (paperL[p] - paperSoft[p]) / 255;
      tooth[p] = clamp01(0.45 + hp * 3.4 + (fine - 0.5) * 0.85 + weave * 0.3);
      wear[p] = rub;
      height[p] = hp * 1.3 + fine * 0.05 + weave * 0.05 + ridge * 0.3 - rub * 0.06;
    }

  // The halo leaves printed lettering alone except where Sok wrote over it.
  for (let p = 0; p < W * H; p++) {
    const x = (p % W) * unit;
    const y = Math.floor(p / W) * unit;
    const key =
      (x < 640 && y < 250) ||
      (x > 1040 && y > 980) ||
      Math.hypot(x - 1010, y - 172) < 104 ||
      (x > 586 && x < 858 && y > 914 && y < 984);
    if (!key) printed[p * 4 + 3] *= 1 - haloSoft[p] / 255;
  }

  over(bc, loose);
  await soak(bc, printed, W, H, { tooth, wear, gap: 0.42, feather: 0.8, bleed: 0.18 });
  await soak(bc, sok, W, H, {
    tooth,
    wear: wear.map((v) => v * 0.7),
    gap: 0.3,
    feather: 2.6,
    bleed: 0.34,
  });

  // Bare fibre where it is rubbed, then rust, damp rings and lamp light across the relief.
  const light = lit(height, W, H, 0.95);
  const specks = Array.from({ length: 130 }, () => [
    rand() * MAP_W,
    rand() * MAP_H,
    0.8 + rand() * rand() * 5,
    rand(),
  ]);
  const rings = [
    [1290, 1010, 120],
    [1345, 960, 84],
    [196, 1000, 104],
  ];
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const mx = x * unit;
      const my = y * unit;
      const bare = wear[p] * 0.75;
      let r = mix(bc[p * 3], 226, bare);
      let g = mix(bc[p * 3 + 1], 208, bare);
      let b = mix(bc[p * 3 + 2], 172, bare);
      let stain = 0;
      const wob = (fbm(n, mx / 30 + 70, my / 30, 4) - 0.5) * 60;
      for (const [cx, cy, cr] of rings) {
        const d = Math.hypot(mx - cx, my - cy) + wob - cr;
        stain += smooth(6, -40, d) * 0.1 + bump(d, 2.6) * 0.3 + bump(d + 9, 9) * 0.08;
      }
      r *= 1 - stain * 0.45;
      g *= 1 - stain * 0.66;
      b *= 1 - stain * 0.9;
      const l = light[p];
      bc[p * 3] = r * l;
      bc[p * 3 + 1] = g * l;
      bc[p * 3 + 2] = b * l;
    }
  for (const [sx, sy, sr, tone] of specks) {
    const R = sr * 3;
    for (let y = Math.max(0, Math.floor((sy - R) / unit)); y < Math.min(H, (sy + R) / unit); y++)
      for (
        let x = Math.max(0, Math.floor((sx - R) / unit));
        x < Math.min(W, (sx + R) / unit);
        x++
      ) {
        const d = Math.hypot(x * unit - sx, y * unit - sy) + (grain(x / 3, y / 3) - 0.5) * sr;
        const a = smooth(sr * 1.6, 0, d) * (0.16 + tone * 0.3);
        const p = (y * W + x) * 3;
        bc[p] *= 1 - a * 0.35;
        bc[p + 1] *= 1 - a * 0.62;
        bc[p + 2] *= 1 - a * 0.86;
      }
  }

  const rough = Buffer.alloc(W * H * 3);
  for (let p = 0; p < W * H; p++)
    rough.fill(byte(226 + wear[p] * 18 - tooth[p] * 10), p * 3, p * 3 + 3);
  const half = (image) =>
    image
      .resize(W / 2, H / 2)
      .raw()
      .toBuffer();
  await Promise.all([
    save("sok_seal_map_bc", Uint8ClampedArray.from(bc), W, H, 3, 88),
    half(sharp(normalMap(height, W, H, 3.2), { raw: { width: W, height: H, channels: 3 } })).then(
      (d) => save("sok_seal_map_n", d, W / 2, H / 2, 3, 84),
    ),
    half(sharp(rough, { raw: { width: W, height: H, channels: 3 } })).then((d) =>
      save("sok_seal_map_r", d, W / 2, H / 2, 3, 80),
    ),
    saveMask("sok_seal_map_mask", mask, W, H),
    buildBlood(),
  ]);
}

/** A black image whose transparency is the sheet's outline (for CSS `mask`). */
async function saveMask(name, mask, W, H) {
  const out = Buffer.alloc(W * H * 4);
  for (let p = 0; p < W * H; p++) out[p * 4 + 3] = mask[p];
  const small = await sharp(out, { raw: { width: W, height: H, channels: 4 } })
    .resize(W / 2, H / 2)
    .raw()
    .toBuffer();
  await save(name, small, W / 2, H / 2, 4, 60);
}

/**
 * Blood drawn up into paper: it creeps along the fibres and runs furthest down the
 * fold, dries darkest at its rim, and leaves a paler, thinner stain inside.
 */
async function buildBlood() {
  const S = 900; // covers 480 map units, centred on the pagoda
  const scale = 480 / S;
  const n = noise2(66);
  const out = Buffer.alloc(S * S * 4);
  const reach = new Float32Array(S * S);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const dx = (x - S / 2) * scale;
      const dy = (y - S / 2) * scale;
      // The fold passes 8 units above the pagoda's centre.
      const fold = bump(dy + 8, 11) * 44 * smooth(225, 60, Math.abs(dx));
      const rough =
        (fbm(n, dx / 46 + 20, dy / 46 + 20, 5) - 0.5) * 92 +
        (fbm(n, dx / 7 + 60, dy / 5 + 60, 3) - 0.5) * 15;
      let d = Math.hypot(dx * 0.94, dy * 1.06) - 94 - fold + rough;
      for (const [sx, sy, sr] of [
        [-132, 78, 9],
        [-150, 96, 4],
        [118, -96, 6],
        [139, 108, 11],
        [152, 126, 3.5],
      ])
        d = Math.min(d, Math.hypot(dx - sx, dy - sy) - sr + rough * 0.06);
      reach[y * S + x] = d;
    }
  for (let p = 0; p < S * S; p++) {
    const d = reach[p];
    const x = p % S;
    const y = Math.floor(p / S);
    const fibre = fbm(n, x / 3.1, y / 3.1, 2);
    const body = smooth(1.4, -2.2, d) * (0.3 + fbm(n, x / 70 + 5, y / 70, 4) * 0.34);
    const rim = bump(d + 4, 4.2) * 0.34 + bump(d + 20, 11) * 0.12;
    const halo = smooth(15, 0, d) * 0.15;
    const a = clamp01(Math.max(body + rim, halo)) * mix(0.82, 1.06, fibre);
    const deep = clamp01(rim * 1.9 + smooth(0, -70, d) * 0.4);
    out[p * 4] = mix(126, 62, deep);
    out[p * 4 + 1] = mix(20, 6, deep);
    out[p * 4 + 2] = mix(14, 5, deep);
    out[p * 4 + 3] = byte(a * 238);
  }
  await save("sok_seal_map_blood", out, S, S, 4, 82);
}

// ---------------------------------------------------------------- the note

const NAMES = {
  en: ["1. Chea · 1910", "2. Chhun · 1911", "3. Kanha · 1920", "4. Sora"],
  km: [
    "១. ជា (Chea) · ១៩១០",
    "២. ឈុន (Chhun) · ១៩១១",
    "៣. កញ្ញា (Kanha) · ១៩២០",
    "៤. សូរ៉ា (Sora)",
  ],
};

async function buildNote() {
  console.log("Note");
  const W = 1400;
  const H = 1160;
  const paper = await rgb(
    sharp(path.join(PAPERS, "blank_trunk_note.jpg"))
      .extract({ left: 60, top: 128, width: 940, height: 779 })
      .rotate(180)
      .resize(W, H, { fit: "fill", kernel: "lanczos3" }),
  );
  const paperL = luminance(paper);
  const paperSoft = await blurred(paperL, W, H, 6);
  const rows = [250, 440, 630, 905];
  const SCRAPE = { x: 700, y: 868, rx: 430, ry: 112 };
  const WAX = { x: 1190, y: 1058, r: 78 };

  const n = noise2(5);
  const grain = noise2(6);
  const base = new Float32Array(W * H * 3);
  const height = new Float32Array(W * H);
  const tooth = new Float32Array(W * H);
  const scraped = new Float32Array(W * H);
  const alpha = Buffer.alloc(W * H);
  const cos = Math.cos(-0.16);
  const sin = Math.sin(-0.16);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const p = y * W + x;
      const fine = grain(x * 0.7, y * 0.7) * 0.6 + grain(x * 0.28 + 40, y * 0.28) * 0.4;
      // Torn from a larger sheet along the bottom; cut, then frayed, on the rest.
      const side = Math.min(x, W - x, y) - 10 - fbm(n, x / 60, y / 60, 4) * 26;
      const tear = H - y - 18 - fbm(n, x / 120 + 4, 3, 4) * 62 - fbm(n, x / 13, 8, 3) * 12;
      const inside = Math.min(side, tear) + (fine - 0.5) * 5;
      alpha[p] = byte(255 * smooth(-1, 1, inside));
      const core = smooth(11, 2, tear + (fine - 0.5) * 8) * 0.85 + smooth(5, 0, side) * 0.4;

      // Where the blade went back and forth: the skin of the paper is gone.
      const ex = (x - SCRAPE.x) / SCRAPE.rx;
      const ey = (y - SCRAPE.y) / SCRAPE.ry;
      const shape = Math.pow(ex ** 4 + ey ** 4, 0.25) + (fbm(n, x / 70 + 8, y / 30, 4) - 0.5) * 0.5;
      const s = smooth(1.06, 0.84, shape);
      const u = x * cos - y * sin;
      const v = x * sin + y * cos;
      const strokes = fbm(grain, u / 95, v / 3.4, 3);
      const cross = fbm(grain, (x * 0.94 + y * 0.34) / 60 + 90, (y * 0.94 - x * 0.34) / 4.2, 2);
      const nap = strokes * 0.65 + cross * 0.35 - 0.5;
      const stray = smooth(1.34, 1.0, shape) * (1 - s) * smooth(0.64, 0.74, strokes);

      const hp = (paperL[p] - paperSoft[p]) / 255;
      const edgeDirt = smooth(120, 0, inside) * (0.6 + fbm(n, x / 90, y / 90 + 5, 3) * 0.7);
      for (let c = 0; c < 3; c++) {
        let value = paper[p * 3 + c] * (1 + (fine - 0.5) * 0.09);
        value *= 1 - edgeDirt * [0.2, 0.26, 0.34][c];
        const pulp = [224, 201, 163][c] * (1 + nap * 0.62 + (fine - 0.5) * 0.16);
        // Keep a share of the creases' own light, so the patch stays part of the sheet.
        const bare = mix(pulp, (pulp * paperSoft[p]) / 190, 0.75);
        value = mix(value, bare, Math.max(s * 0.84, stray * 0.65));
        value = mix(value, [238, 226, 198][c], core * 0.8);
        base[p * 3 + c] = value;
      }
      scraped[p] = s;
      tooth[p] = clamp01(0.42 + hp * 3 + (fine - 0.5) * 0.8 + s * nap * 1.5);
      height[p] = hp * 0.7 + fine * 0.05 + (s + stray) * nap * 0.62 - s * 0.35 - core * 0.1;
    }

  const rand = random(88);
  const loose = await draw(
    "note-fibres",
    W,
    H,
    `0 0 ${W} ${H}`,
    fibres(W, H, 1500, 31) +
      // Torn nap standing up out of the scraped patch.
      `<g transform="translate(${SCRAPE.x - SCRAPE.rx} ${SCRAPE.y - SCRAPE.ry})">${fibres(SCRAPE.rx * 2, SCRAPE.ry * 2, 420, 12, "#8d6f47", "#fffaf0")}</g>`,
  );

  // What the blade could not lift: dents and specks of a name nobody can read.
  let ghost = "";
  for (let i = 0; i < 9; i++) {
    const x = 430 + i * 62 + rand() * 20;
    const y = 850 + rand() * 22;
    ghost += `<path d="M${x} ${y}q${14 + rand() * 20} ${-40 + rand() * 80} ${30 + rand() * 18} ${rand() * 26 - 10}t${14 + rand() * 12} ${rand() * 30 - 14}"/>`;
  }
  const ghostLayer = await draw(
    "note-ghost",
    W,
    H,
    `0 0 ${W} ${H}`,
    `<g fill="none" stroke="#3b2513" stroke-opacity="0.75" stroke-width="8" stroke-linecap="round">${ghost}</g>`,
  );
  for (let p = 0; p < W * H; p++)
    ghostLayer[p * 4 + 3] *= smooth(0.5, 0.72, fbm(n, (p % W) / 17, p / W / 12, 3)) * 0.95;

  for (const [language, names] of Object.entries(NAMES)) {
    const bc = base.slice();
    over(bc, loose);
    await soak(bc, ghostLayer, W, H, { tooth, gap: 0.7, feather: 3, bleed: 0.2 });

    const size = language === "km" ? 92 : 116;
    const hand = random(17);
    const line = (text, y, fontSize, colour) => {
      // Each Latin letter sits where the wrist left it; Khmer syllables stay whole.
      const wobble =
        language === "km"
          ? ""
          : `rotate="${[...text].map(() => (hand() * 7 - 3.5).toFixed(1)).join(" ")}" dy="${[...text].map((_, i) => (i % 2 ? -1 : 1) * 2.4).join(" ")}"`;
      return `<text x="${W / 2}" y="${y}" ${wobble} text-anchor="middle" font-size="${fontSize}" fill="${colour}" stroke="${colour}" stroke-width="${fontSize * 0.004}" transform="rotate(${(hand() * 1.6 - 1.2).toFixed(2)} ${W / 2} ${y}) skewX(-5) translate(${(y * 0.0875).toFixed(0)} 0)">${text}</text>`;
    };
    const strike = (y) => {
      const a = 258 + hand() * 50;
      const b = 1130 + hand() * 50;
      const h = y - size * 0.26;
      return `<path d="M${a} ${h + 12} C ${a + 260} ${h - 10 + hand() * 12} ${b - 300} ${h + 12 - hand() * 20} ${b} ${h - 10} C ${b - 290} ${h + 25 - hand() * 8} ${a + 250} ${h + 12} ${a} ${h + 14}Z"/>`;
    };
    const ink = await draw(
      `note-${language}`,
      W,
      H,
      `0 0 ${W} ${H}`,
      `<defs><filter id="nib" x="-5%" y="-20%" width="110%" height="140%">
         <feTurbulence type="fractalNoise" baseFrequency="0.055" numOctaves="3" seed="4"/>
         <feDisplacementMap in="SourceGraphic" scale="5" xChannelSelector="R" yChannelSelector="G"/></filter></defs>
       <g filter="url(#nib)" font-family='${HAND}'>
         ${names
           .slice(0, 3)
           .map((text, i) => line(text, rows[i], size, "#2c1b10"))
           .join("")}
         <g fill="#6d120c" fill-opacity="0.94">${rows.slice(0, 3).map(strike).join("")}</g>
       </g>`,
    );
    const hers = await draw(
      `note-${language}-sora`,
      W,
      H,
      `0 0 ${W} ${H}`,
      `<defs><filter id="nib" x="-10%" y="-30%" width="120%" height="160%">
         <feTurbulence type="fractalNoise" baseFrequency="0.07" numOctaves="4" seed="9"/>
         <feDisplacementMap in="SourceGraphic" scale="8" xChannelSelector="R" yChannelSelector="G"/></filter></defs>
       <g filter="url(#nib)" font-family='${HAND}'>${line(names[3], rows[3], size * 1.34, "#680c08")}
         <circle cx="1010" cy="955" r="6" fill="#680c08"/><circle cx="1026" cy="968" r="2.6" fill="#680c08"/></g>`,
    );
    await soak(bc, ink, W, H, { tooth, gap: 0.34, feather: 1.8, bleed: 0.26 });
    // On scraped paper there is no size left to hold the ink: it runs into the nap.
    await soak(bc, hers, W, H, { tooth, gap: 0.3, feather: 5.5, bleed: 0.5 });

    const light = lit(height, W, H, 1.15);
    for (let p = 0; p < W * H; p++) for (let c = 0; c < 3; c++) bc[p * 3 + c] *= light[p];
    const sheetAlpha = Buffer.from(alpha);
    sealWax(bc, sheetAlpha, W, H, WAX);

    const out = Buffer.alloc(W * H * 4);
    for (let p = 0; p < W * H; p++) {
      for (let c = 0; c < 3; c++) out[p * 4 + c] = byte(bc[p * 3 + c]);
      out[p * 4 + 3] = sheetAlpha[p];
    }
    await save(`sok_names_note_${language}`, out, W, H, 4, 88);
  }
}

/** Half of the crimson wax seal, still stuck where Sora broke it open. */
function sealWax(bc, alpha, W, H, { x: cx, y: cy, r }) {
  const n = noise2(13);
  const size = Math.ceil(r * 1.5);
  const span = size * 2;
  const h = new Float32Array(span * span);
  const cover = new Float32Array(span * span);
  for (let y = 0; y < span; y++)
    for (let x = 0; x < span; x++) {
      const dx = x - size;
      const dy = y - size;
      const angle = Math.atan2(dy, dx);
      const d = Math.hypot(dx, dy);
      const lip =
        r * (0.92 + (fbm(n, Math.cos(angle) * 1.6 + 5, Math.sin(angle) * 1.6 + 5, 3) - 0.5) * 0.5);
      // The break: a jagged line from top to bottom, its right half gone.
      const crack = r * 0.3 + (fbm(n, dy / 19, 2, 4) - 0.5) * r * 0.75 - dx + dy * 0.25;
      const p = y * span + x;
      cover[p] = smooth(0, 2, Math.min(lip - d, crack));
      const dome = smooth(0, r * 0.24, Math.min(lip - d, crack * 1.5));
      const well = smooth(r * 0.66, r * 0.6, d); // pressed flat by the stamp
      const petals = well * (0.5 + 0.5 * Math.cos(angle * 8)) * bump(d - r * 0.36, r * 0.17);
      h[p] =
        dome * 9 -
        well * 3.6 +
        petals * 3 +
        well * bump(d, r * 0.1) * 3.4 +
        fbm(n, x / 16, y / 16, 3) * 2.2;
    }
  for (let y = 1; y < span - 1; y++)
    for (let x = 1; x < span - 1; x++) {
      const p = y * span + x;
      const X = cx - size + x;
      const Y = cy - size + y;
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      const q = Y * W + X;
      // Shadow the wax drops on the paper, down and to the right.
      const sx = Math.max(0, x - 6);
      const sy = Math.max(0, y - 7);
      const shadow = cover[sy * span + sx] * (1 - cover[p]) * 0.42;
      for (let c = 0; c < 3; c++) bc[q * 3 + c] *= 1 - shadow;
      if (cover[p] <= 0) continue;
      const nx = -(h[p + 1] - h[p - 1]) / 2;
      const ny = -(h[p + span] - h[p - span]) / 2;
      const len = Math.hypot(nx, ny, 1);
      const facing = Math.max(0, (-nx * 0.5 - ny * 0.6 + 0.62) / len);
      const shine = Math.pow(Math.max(0, (-nx * 0.36 - ny * 0.42 + 0.83) / len), 26);
      const mottled = 0.85 + fbm(n, X / 9, Y / 9, 3) * 0.3;
      const colour = [104, 15, 12].map(
        (v, c) => v * (0.28 + facing * 0.95) * mottled + shine * [104, 70, 60][c],
      );
      for (let c = 0; c < 3; c++) bc[q * 3 + c] = mix(bc[q * 3 + c], colour[c], cover[p]);
      alpha[q] = Math.max(alpha[q], byte(cover[p] * 255));
    }
}

try {
  const only = process.env.ONLY;
  await Promise.all([
    !only || only === "map" ? buildMap() : null,
    !only || only === "note" ? buildNote() : null,
  ]);
} finally {
  rmSync(SCRATCH, { recursive: true, force: true });
}
