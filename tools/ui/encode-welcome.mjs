// Encodes the welcome screen's art from its sources in art-source/ui/welcome/ (kept out of Git):
//   room.png, dim.png    the studio plates (tools/ui/render-welcome-studio.py `room` and `dim`)
//   sweep/sweep_*.png    the passing headlights, light only (`sweep`, 72 frames at 24 fps)
//   logo-raw.png         the logo rendered from art-source/ui/welcome/logo.html (see its header)
//   icon-raw.png         the icons rendered from art-source/ui/welcome/icon.html
// and writes the plates, the sweep video, the logo and the icons. Run from the repository root: node tools/ui/encode-welcome.mjs
import { spawnSync } from "node:child_process";
import sharp from "sharp";

const SRC = "art-source/ui/welcome";
const UI = "public/assets/ui";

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

const logo = await sharp(`${SRC}/logo-raw.png`).trim({ threshold: 1 }).png().toBuffer();
const LOGO_WIDTH = 1100;
await sharp(logo)
  .resize({ width: LOGO_WIDTH })
  .webp({ quality: 85, alphaQuality: 90, effort: 6 })
  .toFile(`${UI}/welcome-title.webp`);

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
  ["room", "dim", "title"].map(async (name) => {
    const meta = await sharp(`${UI}/welcome-${name}.webp`).metadata();
    return `welcome-${name}.webp ${meta.width}x${meta.height}`;
  }),
);
console.log(sizes.join("\n"));
