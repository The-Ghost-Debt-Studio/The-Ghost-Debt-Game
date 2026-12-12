#!/usr/bin/env node
/**
 * The clues to the white-dress ghost (docs: Episode 1, section 4.1), into
 * `public/assets/ep1/village-brands/`:
 *
 * - `doorway_photo_bc.webp` (768 x 1024): the print on Sok's desk. A real photograph, not
 *   retouched: Léon Busy's 1921 autochrome A36130 (Archives de la Planète, CC0), cropped to
 *   the mother. Somebody stands in the doorway behind her, too dark and blurred to have a
 *   face; that is in the original. Sok has ringed the figure in red pencil and written one
 *   letter beside it. No real person's face is drawn on, scratched or changed.
 * - `comb_wood_bc.webp`, `comb_wood_n.webp` (1536 x 1024): the wooden comb from the servants'
 *   hut (tools/areas/build-comb.py is its shape): a teak scan (Poly Haven teak_veneer and
 *   wood_table_worn, CC0), dark with hair oil and handling, with the same letter scratched
 *   into it by a knife point the ones after it rubbed away.
 *
 *     node tools/build-chanthou-clues.mjs
 */
import path from "node:path";
import sharp from "sharp";

const OUT = path.join(process.cwd(), "public/assets/ep1/village-brands");
const FAMILY = "art-source/library/archive/Un_fonctionnaire_cambodgien_et_sa_famille_A36130.jpg";

function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A closed pencil ring, gone round nearly twice by an unsteady hand. */
function ring(cx, cy, rx, ry, rand, turns, drift) {
  const points = [];
  const from = -1.9 + rand() * 0.4;
  for (let i = 0; i <= 90; i++) {
    const t = i / 90;
    const a = from + t * Math.PI * 2 * turns;
    const k = 1 + drift * t + 0.018 * Math.sin(a * 3 + drift * 40);
    points.push(
      `${(cx + Math.cos(a) * rx * k).toFixed(1)} ${(cy + Math.sin(a) * ry * k).toFixed(1)}`,
    );
  }
  return `M ${points.join(" L ")}`;
}

async function doorwayPhoto() {
  const [W, H, M] = [768, 1024, 40];
  const [iw, ih] = [W - 2 * M, H - 2 * M];
  const rand = random(1921);
  // Pixels in the 2560 x 1898 original: the mother, and the doorway behind her.
  const box = { left: 1112, top: 560, width: 420, height: Math.round((420 * ih) / iw) };
  const grey = await sharp(FAMILY)
    .extract(box)
    .median(3)
    .resize(iw, ih, { fit: "fill", kernel: "lanczos3" })
    .blur(0.8)
    .greyscale()
    .normalise({ lower: 1, upper: 99 })
    .linear(0.88, 12)
    .png()
    .toBuffer();
  const print = await sharp(await sharp(grey).toColourspace("srgb").png().toBuffer())
    .recomb([
      [0.36, 0.36, 0.36],
      [0.305, 0.305, 0.305],
      [0.232, 0.232, 0.232],
    ])
    .png()
    .toBuffer();

  const stock = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const edge = Math.min(x, W - x, y, H - y);
      const worn = Math.max(0, 1 - edge / (26 + 10 * Math.sin(x * 0.021 + y * 0.013)));
      const tone = 1 - worn * 0.42 + (rand() - 0.5) * 0.05 + 0.03 * Math.sin(x * 0.008 + y * 0.005);
      const i = (y * W + x) * 3;
      stock[i] = 200 * tone;
      stock[i + 1] = 186 * tone;
      stock[i + 2] = 156 * tone;
    }

  // The figure in the doorway, in the print.
  const at = { x: ((1449 - box.left) / box.width) * iw, y: ((812 - box.top) / box.height) * ih };
  const marks = `<svg xmlns="http://www.w3.org/2000/svg" width="${iw}" height="${ih}">
    <defs>
      <radialGradient id="fade" cx="52%" cy="42%" r="74%">
        <stop offset="52%" stop-color="#20160c" stop-opacity="0"/>
        <stop offset="100%" stop-color="#20160c" stop-opacity="0.62"/>
      </radialGradient>
      <filter id="wax" x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.55" numOctaves="2" seed="7" result="n"/>
        <feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 -5 3.5" result="m"/>
        <feComposite in="SourceGraphic" in2="m" operator="in"/>
      </filter>
    </defs>
    <rect width="${iw}" height="${ih}" fill="url(#fade)"/>
    <g stroke="#efe2c4" fill="none">
      <path d="M 0 ${ih * 0.71} L ${iw * 0.4} ${ih * 0.7} L ${iw} ${ih * 0.722}" stroke-width="2" opacity="0.4"/>
      <path d="M ${iw * 0.08} 0 l -8 ${ih * 0.4}" stroke-width="1.2" opacity="0.35"/>
    </g>
    <g fill="#4b3218" opacity="0.42">
      ${Array.from({ length: 16 }, () => `<circle cx="${rand() * iw}" cy="${rand() * ih}" r="${1.5 + rand() * 3.6}"/>`).join("")}
    </g>
    <g filter="url(#wax)" stroke="#a3281c" fill="none" stroke-linecap="round" stroke-linejoin="round">
      <path d="${ring(at.x, at.y, 74, 226, rand, 1.85, 0.13)}" stroke-width="5.5"/>
    </g>
    <text x="${at.x + 8}" y="${at.y + 372}" font-family="Khmer Sangam MN, Khmer MN, Noto Sans Khmer" font-size="118" fill="#a3281c"
      stroke="#a3281c" stroke-width="2" filter="url(#wax)" text-anchor="middle" transform="rotate(-7 ${at.x} ${at.y + 340})">ច</text>
    <rect x="1" y="1" width="${iw - 2}" height="${ih - 2}" fill="none" stroke="#2c2016" stroke-width="2" opacity="0.6"/>
  </svg>`;
  await sharp(stock, { raw: { width: W, height: H, channels: 3 } })
    .composite([
      { input: print, left: M, top: M },
      { input: Buffer.from(marks), left: M, top: M },
    ])
    .webp({ quality: 90 })
    .toFile(path.join(OUT, "doorway_photo_bc.webp"));
  console.log("Wrote doorway_photo_bc.webp");
}

/** ច in one line, as a knife point draws it (a box of 100 x 128). */
const CHA =
  "M 4 26 L 28 4 L 52 20 L 72 3 L 96 18 L 90 27 L 20 31 L 20 86 Q 22 122 52 124 Q 86 122 88 84 L 88 42 Q 80 34 70 40 Q 58 54 70 62 Q 80 64 87 54";

/** One channel (0-1) of an SVG or an image, `W` x `H`. */
async function field(input, W, H, blur = 0) {
  let image = sharp(input)
    .resize(W, H, { fit: "fill" })
    .flatten({ background: "#000" })
    .greyscale();
  if (blur) image = image.blur(blur);
  const { data, info } = await image.raw().toBuffer({ resolveWithObject: true });
  const out = new Float32Array(W * H);
  for (let i = 0; i < out.length; i++) out[i] = data[i * info.channels] / 255;
  return out;
}

async function combWood() {
  const [W, H] = [1536, 1024];
  const rand = random(1908);
  const lib = "art-source/library/materials";
  // The grain runs down the teeth, or they would snap.
  const crop = { left: 0, top: 0, width: 0, height: 0 };
  const veneer = sharp(`${lib}/teak_veneer/teak_veneer_BC.jpg`);
  const size = (await veneer.metadata()).width;
  Object.assign(crop, {
    left: Math.round(size * 0.05),
    top: Math.round(size * 0.24),
    width: Math.round(size * 0.3),
    height: Math.round(size * 0.36),
  });
  const turned = await veneer.extract(crop).rotate(90).png().toBuffer();
  const wood = await sharp(turned).resize(W, H, { fit: "fill" }).removeAlpha().raw().toBuffer();
  const grain = await field(turned, W, H);
  const soft = await field(turned, W, H, 14);
  const stains = await field(
    await sharp(`${lib}/wood_table_worn/wood_table_worn_BC.jpg`)
      .extract({ left: 0, top: 0, width: Math.round(size * 0.5), height: Math.round(size * 0.36) })
      .png()
      .toBuffer(),
    W,
    H,
    2,
  );

  // The knife went over every stroke several times.
  const jitter = (k) => (rand() - 0.5) * k;
  const passes = Array.from({ length: 5 }, (_, i) => {
    const w = [6, 4.4, 3.2, 2.4, 1.6][i];
    return `<path d="${CHA}" transform="translate(${535 + jitter(5)} ${140 + jitter(5)}) rotate(${-3 + jitter(1.4)}) scale(${2.5 + jitter(0.05)} ${2.3 + jitter(0.05)})" stroke-width="${w}" stroke-opacity="${i ? 0.7 : 1}"/>`;
  }).join("");
  const svg = (body) =>
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><filter id="slip" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="3" seed="11"/><feDisplacementMap in="SourceGraphic" scale="5"/></filter><rect width="100%" height="100%"/><g filter="url(#slip)" stroke="#fff" fill="none" stroke-linecap="round" stroke-linejoin="round">${body}</g></svg>`,
    );
  const cut = await field(svg(passes), W, H, 0.7);
  const lip = await field(svg(passes), W, H, 4);
  // Years of handling: fine scratches, every way but mostly along the comb.
  const scratches = await field(
    svg(
      Array.from({ length: 190 }, () => {
        const a = jitter(1.1) + (rand() < 0.3 ? 1.4 : 0);
        const l = 20 + rand() ** 3 * 260;
        return `<path d="M ${rand() * W} ${rand() * H} l ${Math.cos(a) * l} ${Math.sin(a) * l}" stroke-width="${0.6 + rand() * 0.9}" stroke-opacity="${0.08 + rand() * 0.25}"/>`;
      }).join(""),
    ),
    W,
    H,
    0.4,
  );
  const blotch = await field(
    Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><filter id="n" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.005 0.007" numOctaves="4" seed="5"/><feColorMatrix type="matrix" values="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 0 0 1"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>`,
    ),
    W,
    H,
  );

  const colour = Buffer.alloc(W * H * 3);
  const height = new Float32Array(W * H);
  const clamp = (v) => Math.max(0, Math.min(1, v));
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const [u, v] = [x / W, y / H];
      // Hair oil and dust sit where the teeth begin, and darken the wood above them.
      const roots = Math.exp(-(((v - 0.53) / 0.06) ** 2));
      const oil = clamp(0.35 + 0.55 * roots + (blotch[i] - 0.5) * 1.5 + (0.5 - stains[i]) * 0.5);
      const thumb = Math.exp(-(((u - 0.6) / 0.15) ** 2) - ((v - 0.26) / 0.14) ** 2) * 0.35;
      let tone =
        (0.78 - 0.36 * oil + thumb * 0.3) * (0.82 + (grain[i] - soft[i]) * 3.2 + 0.18 * grain[i]);
      tone *= 1 + scratches[i] * 0.35;
      // Dirt lies in the cut; the wood it broke is paler along the edges.
      const edge = clamp(lip[i] * 2.1 - cut[i] * 0.6);
      tone = tone * (1 + edge * 0.85);
      tone *= 1 - cut[i] * 0.74;
      const warm = [1.02, 0.8, 0.56];
      for (let c = 0; c < 3; c++) {
        const own = wood[i * 3 + c] / 255 / [0.72, 0.56, 0.38][c];
        colour[i * 3 + c] = 255 * clamp(tone * warm[c] * (0.55 + 0.45 * own));
      }
      height[i] =
        (grain[i] - soft[i]) * 1.4 - cut[i] * 4 + edge * 0.9 - scratches[i] * 0.5 + blotch[i] * 1.2;
    }
  const normal = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      const at = (dx, dy) =>
        height[Math.max(0, Math.min(H - 1, y + dy)) * W + Math.max(0, Math.min(W - 1, x + dx))];
      const nx = (at(-1, 0) - at(1, 0)) * 0.8;
      const ny = (at(0, 1) - at(0, -1)) * 0.8;
      const l = Math.hypot(nx, ny, 1);
      const i = (y * W + x) * 3;
      normal[i] = 127.5 + (127.5 * nx) / l;
      normal[i + 1] = 127.5 + (127.5 * ny) / l;
      normal[i + 2] = 127.5 + 127.5 / l;
    }
  const raw = { raw: { width: W, height: H, channels: 3 } };
  await sharp(colour, raw).webp({ quality: 90 }).toFile(path.join(OUT, "comb_wood_bc.webp"));
  await sharp(normal, raw).webp({ quality: 92 }).toFile(path.join(OUT, "comb_wood_n.webp"));
  console.log("Wrote comb_wood_bc.webp and comb_wood_n.webp");
}

await doorwayPhoto();
await combWood();
