// Encodes the welcome screen's art from its sources in art-source/ui/welcome/ (kept out of Git):
//   room.png, dim.png    the studio plates (tools/ui/render-welcome-studio.py `room` and `dim`)
//   sweep/sweep_*.png    the passing headlights, light only (`sweep`, 72 frames at 24 fps)
//   logo-raw.png         the logo rendered from art-source/ui/welcome/logo.html (see its header)
//   logo-km-raw.png      the Khmer logo rendered from art-source/ui/welcome/logo-km.html
//   icon-raw.png         the icons rendered from art-source/ui/welcome/icon.html
// and writes the plates, the sweep video, the logos and the icons. Run from the repository root:
//   node tools/ui/encode-welcome.mjs          everything
//   node tools/ui/encode-welcome.mjs logos    only the two logos
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import sharp from "sharp";

const SRC = "art-source/ui/welcome";
const UI = "public/assets/ui";
const LOGO_WIDTH = 1100;

/** Trims a logo render to its ink and writes it at the width the screens show it. */
async function encodeLogo(raw, out) {
  if (!existsSync(`${SRC}/${raw}`)) return console.log(`${out}: no ${raw}, kept as it is`);
  const logo = await sharp(`${SRC}/${raw}`).trim({ threshold: 1 }).png().toBuffer();
  await sharp(logo)
    .resize({ width: LOGO_WIDTH })
    .webp({ quality: 85, alphaQuality: 90, effort: 6 })
    .toFile(`${UI}/${out}`);
  const meta = await sharp(`${UI}/${out}`).metadata();
  console.log(`${out} ${meta.width}x${meta.height}`);
}

await encodeLogo("logo-raw.png", "welcome-title.webp");
await encodeLogo("logo-km-raw.png", "welcome-title-km.webp");
if (process.argv[2] === "logos") process.exit(0);

for (const name of ["room", "dim"]) {
  await sharp(`${SRC}/${name}.png`)
    .removeAlpha()
    .webp({ quality: 86, effort: 6 })
    .toFile(`${UI}/welcome-${name}.webp`);
}

// H.264 at CRF 18 is indistinguishable from the frames under the screen's grade, at a tenth
// of their size; tagged BT.709 so every browser converts it back to the same colours.
const ffmpeg = spawnSync(
  "ffmpeg",
  [
    "-hide_banner",
    "-loglevel",
    "error",
    "-y",
    "-framerate",
    "24",
    "-i",
    `${SRC}/sweep/sweep_%04d.png`,
    "-vf",
    "scale=out_color_matrix=bt709:out_range=tv,format=yuv420p",
    "-c:v",
    "libx264",
    "-preset",
    "veryslow",
    "-tune",
    "film",
    "-crf",
    "18",
    "-profile:v",
    "high",
    "-colorspace",
    "bt709",
    "-color_primaries",
    "bt709",
    "-color_trc",
    "bt709",
    "-color_range",
    "tv",
    "-movflags",
    "+faststart",
    "-an",
    `${UI}/welcome-sweep.mp4`,
  ],
  { stdio: "inherit" },
);
if (ffmpeg.status !== 0) throw new Error("ffmpeg could not encode the sweep");

// The icons (art-source/ui/welcome/icon.html, two 360 px tiles): GHOST over DEBT in the
// browser tab, where Latin letters hold at 32 px; the Khmer title on the home screen.
for (const [out, tile, size] of [
  ["public/favicon.png", 0, 32],
  ["public/apple-touch-icon.png", 1, 180],
]) {
  await sharp(`${SRC}/icon-raw.png`)
    .extract({ left: tile * 360, top: 0, width: 360, height: 360 })
    .flatten({ background: { r: 11, g: 10, b: 9 } })
    .resize(size, size, { kernel: "lanczos3" })
    .png({ compressionLevel: 9 })
    .toFile(out);
}

const sizes = await Promise.all(
  ["room", "dim"].map(async (name) => {
    const meta = await sharp(`${UI}/welcome-${name}.webp`).metadata();
    return `welcome-${name}.webp ${meta.width}x${meta.height}`;
  }),
);
console.log(sizes.join("\n"));
