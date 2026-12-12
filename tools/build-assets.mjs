#!/usr/bin/env node
// Optimises every .glb in art-export/ into public/assets/ (same sub-folders).
// Steps follow the Technical Design Document, section 8. KTX2 needs KTX-Software 4.4+ (ktx).
// Usage: npm run assets            (all files)
//        npm run assets -- ep1     (only files under art-export/ep1/)

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";

const SRC = "art-export";
const OUT = "public/assets";
const filter = process.argv[2] ?? "";

function findGlbs(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return findGlbs(path);
    return name.endsWith(".glb") ? [path] : [];
  });
}

/** Texture names of normal and ORM maps: ours (T_x_N, T_x_ORM) and Poly Haven's (x_nor_gl_1k, x_arm_1k). */
const DETAIL_MAPS = "@(*_N|*_nor_gl*|*_ORM|*_arm*)";

/** Ink on paper: Sora's drawings and the printed charts (rendered by `npm run drawings`). */
/** Episode 2's big carved stone, seen at arm's length: ETC1S blocks read as blocks on it. */
const KIT_STONE =
  "@(T_ep2_stupa_*_BC|T_ep2_image_whole_BC|T_ep2_image_worn_BC|T_ep2_image_headless_BC|T_ep2_guardian_*_BC)";

const LINE_ART =
  "@(T_*_illustration_*|T_*_print_*|T_*_study_*|T_*_journal_*|T_*_funeral_tribute_banner_*|T_*_funeral_photos_*)";

/**
 * Characters seen close and for themselves keep every bit of their textures: 2K, normal
 * maps not halved, colour in UASTC (the user, November 19: the dancer ghost "in a high
 * quality"; December 10: the white-dress woman "detail, realistic, especially hair").
 */
const SHOWCASE = new Set([
  "ep1/dancer_ghost.glb",
  "ep1/white_ghost.glb",
  "ep1/neakta_standing.glb",
]);
// Seen at arm's length (Sora's window, the mirror lunge): free of ETC1S blocks.
const SHOWCASE_COLOUR =
  "@(T_dancer_ghost_BC|T_white_ghost_body_BC|T_white_ghost_face_BC|T_white_ghost_hair_BC|T_neakta_standing_body_BC|T_ep1_krasue_BC)";

// Hero assets and player items get 2K textures; general environment stays 1K for fast loads & low VRAM.
function maxTextureSize(file) {
  return /(^|\/)(shared_|hero_)/.test(file) || SHOWCASE.has(file) ? 2048 : 1024;
}

/** Areas with a baked lightmap: their second UV set (TEXCOORD_1) is used by no glTF texture and must survive prune. */
const LIGHTMAPPED = new Set(["ep1/ep1_area_studio.glb"]);

/**
 * Baked lightmaps (tools/areas/bake_studio_lightmap.py) to KTX2: UASTC with Zstandard,
 * mipmapped, full size and half size (the Low preset). The PNG holds sRGB-encoded
 * values; the KTX2 is tagged linear so every GPU returns those values unchanged and
 * the shader decodes them (Studio.ts sets gammaSpace).
 */
const LIGHTMAPS = [
  [
    "ep1/ep1_area_studio.glb",
    "art-source/textures/ep1/T_studio_lightmap.png",
    "public/assets/ep1/studio_lightmap",
  ],
];

function ktx(...args) {
  execFileSync("ktx", args, { stdio: "inherit" });
}

function buildLightmaps() {
  for (const [area, png, out] of LIGHTMAPS) {
    if (!area.startsWith(filter)) continue;
    if (!existsSync(png)) {
      console.warn(`(no ${png}: bake it first)`);
      continue;
    }
    const common = [
      "create",
      "--format",
      "R8G8B8A8_UNORM",
      "--assign-tf",
      "linear",
      "--encode",
      "uastc",
      "--uastc-quality",
      "2",
      "--uastc-rdo",
      "--uastc-rdo-l",
      "1.5",
      "--uastc-rdo-d",
      "4096",
      "--zstd",
      "18",
      "--generate-mipmap",
    ];
    ktx(...common, png, `${out}.ktx2`);
    ktx(...common, "--scale", "0.5", png, `${out}_2k.ktx2`);
    console.log(
      `✔ ${png} → ${out}.ktx2 (${kb(statSync(`${out}.ktx2`).size)}), ${out}_2k.ktx2 (${kb(statSync(`${out}_2k.ktx2`).size)})`,
    );
  }
}

function gltf(...args) {
  execFileSync("npx", ["gltf-transform", ...args], { stdio: "inherit" });
}

// gltf-transform 4 calls KTX-Software's `ktx create` (the older `toktx` is not used).
try {
  execFileSync("ktx", ["--version"], { stdio: "ignore" });
} catch {
  console.error(
    "ktx not found. Install KTX-Software 4.4+: https://github.com/KhronosGroup/KTX-Software/releases",
  );
  process.exit(1);
}

const kb = (bytes) => `${(bytes / 1024).toFixed(0)} KB`;
let totalIn = 0;
let totalOut = 0;

buildLightmaps();

const files = findGlbs(SRC).filter((f) => relative(SRC, f).startsWith(filter));
if (files.length === 0) {
  console.log(`No .glb files found in ${SRC}/${filter}`);
  process.exit(0);
}

for (const input of files) {
  const output = join(OUT, relative(SRC, input));
  const size = String(maxTextureSize(relative(SRC, input)));
  mkdirSync(dirname(output), { recursive: true });
  console.log(`\n▶ ${input} → ${output} (max ${size}px)`);

  gltf("dedup", input, output);
  // Keep empty leaf nodes: spawn_ and patrol_ markers are empties (TDD section 7.1).
  gltf(
    "prune",
    output,
    output,
    "--keep-leaves",
    "true",
    ...(LIGHTMAPPED.has(relative(SRC, input)) ? ["--keep-attributes", "true"] : []),
  );
  gltf("weld", output, output);
  // Preserve the authored facial contours within 0.1% mesh-radius error while
  // keeping the shared ancestral apparition inside its 60K triangle budget.
  if (relative(SRC, input) === "ep1/neakta_shadow.glb")
    gltf("simplify", output, output, "--ratio", "0.4", "--error", "0.001");
  gltf("resize", output, output, "--width", size, "--height", size);
  // Normal and packed occlusion-roughness-metal maps at 512px for environment assets
  // (biggest share of download size & VRAM; showcase characters keep higher detail).
  if (!SHOWCASE.has(relative(SRC, input)))
    gltf("resize", output, output, "--width", "512", "--height", "512", "--pattern", DETAIL_MAPS);
  // Slot globs use @(a|b): the CLI's argument parser splits {a,b} into separate arguments.
  // UASTC + RDO + Zstd for line art & carved stone first (no ETC1S block smearing),
  // then ETC1S for general colour/ORM, and UASTC + RDO for normals.
  const uastcRdo = [
    "--rdo",
    "--rdo-lambda",
    "2.5",
    "--rdo-dictionary-size",
    "4096",
    "--zstd",
    "18",
  ];
  gltf("uastc", output, output, "--pattern", LINE_ART, "--slots", "baseColorTexture", ...uastcRdo);
  gltf("uastc", output, output, "--pattern", KIT_STONE, "--slots", "baseColorTexture", ...uastcRdo);
  gltf(
    "uastc",
    output,
    output,
    "--pattern",
    SHOWCASE_COLOUR,
    "--slots",
    "baseColorTexture",
    ...uastcRdo,
  );
  gltf(
    "etc1s",
    output,
    output,
    "--quality",
    "160",
    "--slots",
    "@(baseColorTexture|emissiveTexture|occlusionTexture|metallicRoughnessTexture)",
  );
  gltf(
    "uastc",
    output,
    output,
    "--slots",
    "normalTexture",
    "--rdo",
    "--rdo-lambda",
    "1.5",
    "--rdo-dictionary-size",
    "4096",
    "--zstd",
    "18",
  );
  gltf("meshopt", output, output);

  const before = statSync(input).size;
  const after = statSync(output).size;
  totalIn += before;
  totalOut += after;
  console.log(`✔ ${kb(before)} → ${kb(after)} (${((after / before) * 100).toFixed(0)}%)`);
}

console.log(`\nDone: ${files.length} file(s), ${kb(totalIn)} → ${kb(totalOut)}.`);
