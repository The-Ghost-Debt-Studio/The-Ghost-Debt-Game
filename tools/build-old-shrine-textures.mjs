#!/usr/bin/env node
/**
 * The close grain laid over the old shrine's own baked maps (src/episodes/ep1/village/
 * shrineDetail.ts): a whole figure or a root as thick as a leg shares one picture, so from a
 * hand's breadth the bark and the weave have to come from somewhere finer. Each is a CC0 Poly
 * Haven scan from art-source/library/materials, with its broad light and dark taken out so the
 * repeat does not show: red the colour about mid grey, green and blue the scan's own normal
 * (x, and y up), lossless so the three never bleed into one another.
 *
 * - os_bark:  the fig's roots.
 * - os_cloth: the straw people's shirts, skirts and the white dress.
 * - os_stone: the platform's laterite and the clay people.
 *
 * Run: node tools/build-old-shrine-textures.mjs [set…]
 */
import sharp from "sharp";
import { MAT, OUT, clamp, wanted } from "./texture-loom.mjs";

const S = 512;

/** `soft`: how broad a patch counts as tone rather than grain (pixels); `gain`: the contrast kept. */
async function detail(name, scan, { soft, gain, relief }) {
  if (wanted.length && !wanted.includes(name)) return;
  const from = `${MAT}/${scan}/${scan}`;
  const grey = await sharp(`${from}_BC.jpg`).resize(S, S).greyscale().raw().toBuffer();
  // Blurred over a tiled copy, so the edges still meet.
  const broad = await sharp(
    await sharp(grey, { raw: { width: S, height: S, channels: 1 } })
      .extend({ top: S / 2, bottom: S / 2, left: S / 2, right: S / 2, extendWith: "repeat" })
      .extractChannel(0)
      .raw()
      .toBuffer(),
    { raw: { width: S * 2, height: S * 2, channels: 1 } },
  )
    .blur(soft)
    .extractChannel(0)
    .raw()
    .toBuffer();
  const normal = await sharp(`${from}_N.jpg`).resize(S, S).removeAlpha().raw().toBuffer();
  const out = Buffer.alloc(S * S * 3);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const i = y * S + x;
      const around = Math.max(8, broad[(y + S / 2) * S * 2 + x + S / 2]);
      out[i * 3] = clamp(0.5 + (grey[i] / around - 1) * gain) * 255;
      for (const k of [0, 1])
        out[i * 3 + 1 + k] = clamp(0.5 + (normal[i * 3 + k] / 255 - 0.5) * relief) * 255;
    }
  await sharp(out, { raw: { width: S, height: S, channels: 3 } })
    .webp({ lossless: true })
    .toFile(`${OUT}/${name}.webp`);
  console.log("wrote", name);
}

await Promise.all([
  detail("os_bark", "bark_brown_02", { soft: 34, gain: 0.62, relief: 1 }),
  detail("os_cloth", "hessian_230", { soft: 22, gain: 0.55, relief: 1 }),
  detail("os_stone", "rock_face_03", { soft: 30, gain: 0.6, relief: 1 }),
]);
