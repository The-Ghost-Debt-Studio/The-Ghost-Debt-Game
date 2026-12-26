#!/usr/bin/env node
// Production asset optimizer for public/assets/**/*.glb and baked KTX2 lightmaps.
// Optimizes embedded KTX2 textures by actual material slot (not fragile filenames),
// applies UASTC RDO + Zstd 18, downscales non-showcase normal maps to 512px and
// environment textures to 1024px, and safely simplifies ultra-dense static foliage
// and decorative geometry while preserving all gameplay/hero/test invariants.
//
// Usage: node tools/optimize-assets.mjs                (all public/assets .glb + lightmaps)
//        node tools/optimize-assets.mjs ep1/ep1_area_studio.glb

import { execFile } from "node:child_process";
import {
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { promisify } from "node:util";
import { Logger, NodeIO } from "@gltf-transform/core";
import {
  ALL_EXTENSIONS,
  EXTMeshoptCompression,
  KHRTextureBasisu,
} from "@gltf-transform/extensions";
import { dedup, meshopt, prune } from "@gltf-transform/functions";
import { read as readKtx } from "ktx-parse";
import { MeshoptDecoder, MeshoptEncoder, MeshoptSimplifier } from "meshoptimizer";
import sharp from "sharp";

const execFileAsync = promisify(execFile);

const ROOT = "public/assets";
const filters = process.argv.slice(2);
const matchesFilter = (p) => filters.length === 0 || filters.some((f) => p.includes(f));
const CONCURRENCY = 6;

/** Hero character assets keep higher texture fidelity (up to 1024px normals, 2048px color). */
const SHOWCASE_FILES = new Set([
  "ep1/white_ghost.glb",
  "ep1/neakta_standing.glb",
  "ep1/krasue.glb",
  "ep1/sok_shrouded.glb",
  "ep1/ep1_taxi_cabin.glb",
  "shared/krasue/krasue-creature.glb",
  "ep1/old_coffin.glb",
  "ep1/wardrobe_sok.glb",
  "ep1/wardrobe_kanha.glb",
  "ep1/wardrobe_sora.glb",
  "ep1/moto_cub.glb",
  "ep1/funeral_flowers.glb",
  "ep1/funeral_food.glb",
  "ep1/funeral_things.glb",
  "ep1/old_shrine.glb",
  "ep1/shrine_rite.glb",
  "ep1/ting_mong.glb",
]);

/** Carving, hair and weave seen at arm's length: how large their normal maps stay. */
const FINE_NORMALS = new Map([
  ["ep1/white_ghost.glb", 2048],
  ["ep1/neakta_standing.glb", 2048],
  // Two sets, one for the lid.
  ["ep1/old_coffin.glb", 2048],
  // One picture each for the whole table of props.
  ["ep1/funeral_flowers.glb", 1024],
  ["ep1/funeral_food.glb", 2048],
  ["ep1/funeral_things.glb", 2048],
  ["ep1/wardrobe_sok.glb", 1536],
  ["ep1/wardrobe_kanha.glb", 1536],
  ["ep1/moto_cub.glb", 2048],
  // The old shrine's boards, stone and roots, looked at from a hand's breadth.
  ["ep1/old_shrine.glb", 1536],
  ["ep1/shrine_rite.glb", 2048],
  ["ep1/ting_mong.glb", 2048],
]);

/**
 * Atlases cut into many small islands (generated scans; props that share one picture): halved, or packed as
 * ETC1S, each island smears into its neighbours. Their colour stays at full size in UASTC, and
 * their roughness/metal (remade by their build script) at 2048 in UASTC.
 */
const SCANNED_ATLAS = new Map([
  // tools/build-moto-model.mjs
  ["ep1/moto_cub.glb", { color: 4096, orm: 2048 }],
  // tools/areas/build-funeral-flowers.py, build-funeral-offerings.py
  ["ep1/funeral_flowers.glb", { color: 2048, orm: 1024 }],
  ["ep1/funeral_food.glb", { color: 2048, orm: 1024 }],
  ["ep1/funeral_things.glb", { color: 2048, orm: 1024 }],
]);

/**
 * Furniture baked by Blender with JPEG maps. A JPEG downloads smaller than its KTX2, but the
 * card then holds it uncompressed (21 MB a 2K map, not 5) and it is decoded while she walks:
 * these are always converted.
 */
const BAKED_FURNITURE = new Set([
  "ep1/old_coffin.glb",
  "ep1/wardrobe_sok.glb",
  "ep1/wardrobe_kanha.glb",
  "ep1/wardrobe_sora.glb",
  "ep1/funeral_flowers.glb",
  "ep1/funeral_food.glb",
  "ep1/funeral_things.glb",
  // tools/areas/join-old-shrine.mjs
  "ep1/old_shrine.glb",
  "ep1/shrine_rite.glb",
  "ep1/ting_mong.glb",
]);

/** Furniture seen closer than the rest: Sora kneels by the coffin, so its grain stays at 3K. */
const FINE_COLOUR = new Map([["ep1/old_coffin.glb", 3072]]);

/** Assets whose unit tests read raw uncompressed glTF vertex buffers directly. */
const SKIP_MESHOPT_FILES = new Set(["shared/krasue/krasue-creature.glb"]);

/** Area files eligible for safe decorative/foliage geometry simplification. */
const SIMPLIFY_FILES = new Set([
  "ep1/ep1_area_village.glb",
  "ep2/ep2_area_pagoda.glb",
  "ep3/ep3_area_village.glb",
]);

/** Close-up hero artwork that stays 2K UASTC (with RDO). */
const HERO_LINE_ART = /^T_studio_(illustration|journal)_BC$/i;

/** Printed line art, carved stone kits, and showcase characters stay UASTC (no ETC1S block artifacts). */
const UASTC_COLOR_PATTERN =
  /^(T_.*_(illustration|print|study|journal|funeral_tribute_banner|funeral_photos).*|T_ep2_(stupa|image|guardian)_.*_BC|T_(dancer|white)_ghost(_body|_face|_hair)?_BC|T_ting_mong_offering_(face|skin|hair|hair_base|eyes|lashes|brows)_BC)$/i;

/** Nodes/meshes that must never be geometrically simplified. */
const PROTECTED_GEO =
  /(^|_)(col|ladder|interact|spawn|patrol|marker|trigger|hide|door|coffin|jar|portrait|sampan|boat|lok|sora|taxi|krasue|ghost|preay|shrine|phra_phum|neakta|spirit|stupa|guardian|buddha|monk|document|letter|book|lamp|lantern|clock|phone|eye|body|head|face|hand|pich|crowbar|table|desk|stool|altar|ground|vroad_road|sugar_palm)/i;

/** Decorative foliage/natural clutter that tolerates stronger triangle reduction. */
const FOLIAGE_GEO =
  /(tree|understory|fig|banyan|wreath|grass|fern|leaf|leaves|palm|reed|litter|bush|shrub|bamboo|hedge|paddy|branch|canopy|vine|moss)/i;

function findGlbs(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return findGlbs(p);
    return name.endsWith(".glb") ? [p] : [];
  });
}

function mb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function round4(n) {
  return Math.max(4, Math.round(n / 4) * 4);
}

function clampDims(w, h, maxDim) {
  const largest = Math.max(w, h);
  if (largest <= maxDim) return [w, h];
  const scale = maxDim / largest;
  return [round4(w * scale), round4(h * scale)];
}

async function runPool(items, concurrency, fn) {
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
}

/** Classifies every texture in a glTF document by the material slots that use it. */
function collectTextureSlots(doc) {
  const slots = new Map();
  const mark = (tex, slot) => {
    if (!tex) return;
    let set = slots.get(tex);
    if (!set) {
      set = new Set();
      slots.set(tex, set);
    }
    set.add(slot);
  };
  for (const mat of doc.getRoot().listMaterials()) {
    mark(mat.getBaseColorTexture(), "baseColor");
    mark(mat.getNormalTexture(), "normal");
    mark(mat.getMetallicRoughnessTexture(), "metallicRoughness");
    mark(mat.getOcclusionTexture(), "occlusion");
    mark(mat.getEmissiveTexture(), "emissive");
  }
  return slots;
}

/** Picks target encoding settings for a texture based on its slot and asset role. */
function texturePolicy(tex, slotSet, relPath) {
  const name = tex.getName() || "";
  const isShowcase = SHOWCASE_FILES.has(relPath);
  const isNormal = slotSet.has("normal");
  const isColor = slotSet.has("baseColor") || slotSet.has("emissive");
  const isOrm = slotSet.has("metallicRoughness") || slotSet.has("occlusion");

  if (isNormal) {
    return {
      codec: "uastc",
      maxDim: FINE_NORMALS.get(relPath) ?? (isShowcase ? 1024 : 512),
      srgb: false,
      rdoLambda: BAKED_FURNITURE.has(relPath) ? 3 : 1.5,
      kind: "normal",
      always: BAKED_FURNITURE.has(relPath),
    };
  }
  const scanned = SCANNED_ATLAS.get(relPath);
  if (scanned && (isColor || isOrm)) {
    return {
      codec: "uastc",
      maxDim: isColor ? scanned.color : scanned.orm,
      srgb: isColor,
      rdoLambda: isColor ? 3 : 1.5,
      kind: "scanned-atlas",
      always: true,
    };
  }
  if (isColor) {
    if (UASTC_COLOR_PATTERN.test(name)) {
      return {
        codec: "uastc",
        maxDim: isShowcase ? 2048 : 1024,
        srgb: true,
        rdoLambda: 2.5,
        kind: "uastc-color",
        always: BAKED_FURNITURE.has(relPath),
      };
    }
    if (BAKED_FURNITURE.has(relPath)) {
      return {
        codec: "etc1s",
        maxDim: FINE_COLOUR.get(relPath) ?? 2048,
        srgb: true,
        qlevel: 255,
        kind: "furniture",
        always: true,
      };
    }
    if (HERO_LINE_ART.test(name)) {
      return {
        codec: "uastc",
        maxDim: 2048,
        srgb: true,
        rdoLambda: 2.5,
        kind: "hero-art",
      };
    }
    if (isShowcase) {
      return {
        codec: "uastc",
        maxDim: 2048,
        srgb: true,
        rdoLambda: 2.5,
        kind: "uastc-color",
      };
    }
    return {
      codec: "etc1s",
      maxDim: 1024,
      srgb: true,
      qlevel: 160,
      kind: "env-color",
    };
  }
  if (isOrm) {
    return {
      codec: "etc1s",
      maxDim: isShowcase ? 1024 : 512,
      srgb: false,
      qlevel: 160,
      kind: "orm",
    };
  }
  // Fallback for any custom/extension texture slot
  return {
    codec: "etc1s",
    maxDim: 1024,
    srgb: false,
    qlevel: 160,
    kind: "other",
  };
}

async function optimizeTexture(tex, policy, scratchDir, id) {
  const origBytes = tex.getImage();
  if (!origBytes || origBytes.byteLength < 16_384) return { saved: 0, skipped: true };

  const mime = tex.getMimeType();
  let origW;
  let origH;
  let origCodec = "raw";
  let origSrgb = policy.srgb;

  if (mime === "image/ktx2") {
    try {
      const parsed = readKtx(origBytes);
      origW = parsed.pixelWidth;
      origH = parsed.pixelHeight;
      origCodec = parsed.supercompressionScheme === 1 ? "etc1s" : "uastc";
      const tf = parsed.dataFormatDescriptor?.[0]?.transferFunction;
      if (tf === 2) origSrgb = true;
      else if (tf === 1) origSrgb = false;
    } catch {
      return { saved: 0, skipped: true };
    }
  } else {
    try {
      const meta = await sharp(origBytes).metadata();
      origW = meta.width || 0;
      origH = meta.height || 0;
    } catch {
      return { saved: 0, skipped: true };
    }
  }

  if (!origW || !origH) return { saved: 0, skipped: true };
  const [targetW, targetH] = clampDims(origW, origH, policy.maxDim);
  const needsResize = targetW !== origW || targetH !== origH;
  const needsCodecChange = origCodec !== policy.codec;

  // Skip already-optimal ETC1S textures (avoids unnecessary generation loss & work).
  if (origCodec === "etc1s" && policy.codec === "etc1s" && !needsResize) {
    return { saved: 0, skipped: true };
  }
  // Skip tiny already-sized UASTC textures (RDO savings would be negligible).
  if (
    origCodec === "uastc" &&
    policy.codec === "uastc" &&
    !needsResize &&
    origBytes.byteLength < 250_000
  ) {
    return { saved: 0, skipped: true };
  }

  const prefix = join(scratchDir, `tex_${id}`);
  const srcPng = `${prefix}_src.png`;
  const workPng = `${prefix}_work.png`;
  const outKtx = `${prefix}_out.ktx2`;

  try {
    if (mime === "image/ktx2") {
      const inKtx = `${prefix}_in.ktx2`;
      writeFileSync(inKtx, origBytes);
      await execFileAsync("ktx", ["extract", "--level", "0", inKtx, srcPng]);
    } else {
      await sharp(origBytes).png().toFile(srcPng);
    }

    if (needsResize) {
      await sharp(srcPng)
        .resize(targetW, targetH, { kernel: "lanczos3", fit: "fill" })
        .png()
        .toFile(workPng);
    } else {
      // Ensure 4-byte-aligned dimensions even if not resizing down
      const [aw, ah] = [round4(origW), round4(origH)];
      if (aw !== origW || ah !== origH) {
        await sharp(srcPng)
          .resize(aw, ah, { kernel: "lanczos3", fit: "fill" })
          .png()
          .toFile(workPng);
      } else {
        writeFileSync(workPng, readFileSync(srcPng));
      }
    }

    const srgb = policy.kind === "normal" || policy.kind === "orm" ? false : origSrgb;
    const format = srgb ? "R8G8B8A8_SRGB" : "R8G8B8A8_UNORM";
    const tfArg = srgb ? "srgb" : "linear";

    const ktxArgs = [
      "create",
      "--format",
      format,
      "--assign-tf",
      tfArg,
      "--generate-mipmap",
      "--threads",
      "2",
    ];
    if (policy.codec === "uastc") {
      ktxArgs.push(
        "--encode",
        "uastc",
        "--uastc-quality",
        "2",
        "--uastc-rdo",
        "--uastc-rdo-l",
        String(policy.rdoLambda ?? 2.0),
        "--uastc-rdo-d",
        "4096",
        "--zstd",
        "18",
      );
    } else {
      ktxArgs.push(
        "--encode",
        "basis-lz",
        "--qlevel",
        String(policy.qlevel ?? 160),
        "--clevel",
        "2",
      );
    }
    ktxArgs.push(workPng, outKtx);

    await execFileAsync("ktx", ktxArgs);
    const newBytes = readFileSync(outKtx);
    if (newBytes.byteLength < origBytes.byteLength || needsCodecChange || needsResize) {
      if (newBytes.byteLength < origBytes.byteLength || (policy.always && origCodec === "raw")) {
        tex.setImage(new Uint8Array(newBytes));
        tex.setMimeType("image/ktx2");
        return { saved: origBytes.byteLength - newBytes.byteLength, skipped: false };
      }
    }
    return { saved: 0, skipped: true };
  } catch (err) {
    console.warn(`  [warn] texture ${tex.getName() || id}: ${err.message}`);
    return { saved: 0, skipped: true };
  }
}

/** Reindexes a primitive's vertex attributes to keep only vertices referenced by newIndices. */
function compactPrimitive(doc, primitive, newIndices) {
  const posAttr = primitive.getAttribute("POSITION");
  if (!posAttr) return;
  const origVertCount = posAttr.getCount();
  const oldToNew = new Int32Array(origVertCount).fill(-1);
  const newToOld = [];
  const remapped = new Uint32Array(newIndices.length);

  for (let i = 0; i < newIndices.length; i++) {
    const oldIdx = newIndices[i];
    let mapped = oldToNew[oldIdx];
    if (mapped === -1) {
      mapped = newToOld.length;
      oldToNew[oldIdx] = mapped;
      newToOld.push(oldIdx);
    }
    remapped[i] = mapped;
  }

  const usedCount = newToOld.length;
  for (const semantic of primitive.listSemantics()) {
    const attr = primitive.getAttribute(semantic);
    if (!attr) continue;
    const raw = attr.getArray();
    if (!raw) continue;
    const elemSize = attr.getElementSize();
    const compact = new raw.constructor(usedCount * elemSize);
    for (let ni = 0; ni < usedCount; ni++) {
      const srcOff = newToOld[ni] * elemSize;
      const dstOff = ni * elemSize;
      for (let k = 0; k < elemSize; k++) compact[dstOff + k] = raw[srcOff + k];
    }
    const target = attr.listParents().length > 1 ? attr.clone() : attr;
    target.setArray(compact);
    if (target !== attr) primitive.setAttribute(semantic, target);
  }

  const finalIndices = usedCount <= 65535 ? new Uint16Array(remapped) : remapped;
  const idxAcc = doc.createAccessor().setType("SCALAR").setArray(finalIndices);
  primitive.setIndices(idxAcc);
}

/** Safely simplifies dense decorative/foliage meshes in large area GLBs. */
function simplifyDecorativeMeshes(doc) {
  const meshNodes = new Map();
  for (const node of doc.getRoot().listNodes()) {
    const m = node.getMesh();
    if (!m) continue;
    let list = meshNodes.get(m);
    if (!list) {
      list = [];
      meshNodes.set(m, list);
    }
    list.push(node);
  }

  let trisBefore = 0;
  let trisAfter = 0;
  let simplifiedCount = 0;

  for (const mesh of doc.getRoot().listMeshes()) {
    const nodes = meshNodes.get(mesh) || [];
    const names = [mesh.getName() || "", ...nodes.map((n) => n.getName() || "")];

    // Never touch skinned, protected, or test-pinned nodes.
    const isProtected =
      nodes.some((n) => {
        if (n.getSkin()) return true;
        const ex = n.getExtras() || {};
        return (
          ex.ep3_support_height !== undefined ||
          ex.ep3_supports_document !== undefined ||
          ex.ep3_anatomy_version !== undefined ||
          ex.ep3_forest_tree !== undefined
        );
      }) || names.some((name) => PROTECTED_GEO.test(name));
    if (isProtected) continue;

    const isFoliage = names.some((name) => FOLIAGE_GEO.test(name));

    for (const primitive of mesh.listPrimitives()) {
      if (primitive.listTargets().length > 0) continue;
      if (primitive.getMode() !== 4) continue; // TRIANGLES only
      const idx = primitive.getIndices();
      const pos = primitive.getAttribute("POSITION");
      if (!idx || !pos) continue;

      const tris = Math.floor(idx.getCount() / 3);
      const threshold = isFoliage ? 1200 : 6000;
      if (tris < threshold) continue;

      const ratio = isFoliage ? 0.25 : 0.35;
      const maxError = isFoliage ? 0.015 : 0.006;
      const targetIndices = Math.max(isFoliage ? 300 : 1500, Math.floor(tris * ratio)) * 3;

      const indices = new Uint32Array(idx.getArray());
      const positions = new Float32Array(pos.getCount() * 3);
      const v = [0, 0, 0];
      for (let i = 0; i < pos.getCount(); i++) {
        pos.getElement(i, v);
        positions[i * 3] = v[0];
        positions[i * 3 + 1] = v[1];
        positions[i * 3 + 2] = v[2];
      }

      const [dst] = MeshoptSimplifier.simplify(indices, positions, 3, targetIndices, maxError);
      if (dst.length >= 9 && dst.length < indices.length * 0.9) {
        trisBefore += tris;
        trisAfter += Math.floor(dst.length / 3);
        compactPrimitive(doc, primitive, dst);
        simplifiedCount++;
      }
    }
  }

  return { simplifiedCount, trisBefore, trisAfter };
}

async function optimizeGlb(filePath, io) {
  const rel = relative(ROOT, filePath);
  const before = statSync(filePath).size;
  const started = performance.now();
  console.log(`\n▶ ${rel} (${mb(before)})`);

  const doc = await io.read(filePath);
  doc.setLogger(new Logger(Logger.Verbosity.ERROR));
  doc.createExtension(KHRTextureBasisu).setRequired(true);

  const slotMap = collectTextureSlots(doc);
  const textures = doc.getRoot().listTextures();
  const scratchDir = mkdtempSync(join(tmpdir(), "ghost-opt-"));
  let texSaved = 0;
  let texOptimized = 0;

  try {
    await runPool(textures, CONCURRENCY, async (tex, idx) => {
      const slots = slotMap.get(tex) || new Set();
      const policy = texturePolicy(tex, slots, rel);
      const res = await optimizeTexture(tex, policy, scratchDir, idx);
      if (!res.skipped) {
        texSaved += res.saved;
        texOptimized++;
      }
    });
  } finally {
    rmSync(scratchDir, { recursive: true, force: true });
  }

  let geoNote = "";
  if (SIMPLIFY_FILES.has(rel)) {
    const geo = simplifyDecorativeMeshes(doc);
    if (geo.simplifiedCount > 0) {
      geoNote = `, geo ${geo.simplifiedCount} prims ${(geo.trisBefore / 1e6).toFixed(2)}M→${(geo.trisAfter / 1e6).toFixed(2)}M tris`;
    }
  }

  // Prune orphaned accessors/buffers from compaction; keep empty marker leaves, TEXCOORD_1, and micro-textures.
  await doc.transform(
    prune({ keepLeaves: true, keepAttributes: true, keepSolidTextures: true }),
    dedup(),
  );

  if (!SKIP_MESHOPT_FILES.has(rel)) {
    doc.createExtension(EXTMeshoptCompression).setRequired(true);
    await doc.transform(meshopt({ encoder: MeshoptEncoder, level: "medium" }));
  }

  const outBytes = await io.writeBinary(doc);
  const after = outBytes.byteLength;

  // `texSaved` below 0: furniture whose maps grew by being made ready for the graphics card.
  if (after < before || texSaved < 0) {
    writeFileSync(filePath, outBytes);
    const elapsed = ((performance.now() - started) / 1000).toFixed(1);
    console.log(
      `✔ ${rel}: ${mb(before)} → ${mb(after)} (-${(((before - after) / before) * 100).toFixed(0)}%, ${texOptimized}/${textures.length} tex -${mb(texSaved)}${geoNote}) [${elapsed}s]`,
    );
    return { before, after };
  } else {
    console.log(`= ${rel}: kept original (${mb(before)})`);
    return { before, after: before };
  }
}

async function optimizeLightmaps() {
  const lightmaps = [
    ["public/assets/ep1/studio_lightmap.ktx2", 1.5],
    ["public/assets/ep1/studio_lightmap_2k.ktx2", 1.5],
  ];
  let totalBefore = 0;
  let totalAfter = 0;
  const scratchDir = mkdtempSync(join(tmpdir(), "ghost-lm-"));
  try {
    for (const [lmPath, lambda] of lightmaps) {
      if (!matchesFilter(lmPath)) continue;
      if (!existsSync(lmPath)) continue;
      const before = statSync(lmPath).size;
      totalBefore += before;
      const png = join(scratchDir, "lm.png");
      const out = join(scratchDir, "lm.ktx2");
      await execFileAsync("ktx", ["extract", "--level", "0", lmPath, png]);
      await execFileAsync("ktx", [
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
        String(lambda),
        "--uastc-rdo-d",
        "4096",
        "--zstd",
        "18",
        "--generate-mipmap",
        png,
        out,
      ]);
      const after = statSync(out).size;
      if (after < before) {
        writeFileSync(lmPath, readFileSync(out));
        console.log(
          `✔ ${lmPath}: ${mb(before)} → ${mb(after)} (-${(((before - after) / before) * 100).toFixed(0)}%)`,
        );
        totalAfter += after;
      } else {
        console.log(`= ${lmPath}: kept original (${mb(before)})`);
        totalAfter += before;
      }
    }
  } finally {
    rmSync(scratchDir, { recursive: true, force: true });
  }
  return { before: totalBefore, after: totalAfter };
}

await MeshoptDecoder.ready;
await MeshoptEncoder.ready;
await MeshoptSimplifier.ready;

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.decoder": MeshoptDecoder,
  "meshopt.encoder": MeshoptEncoder,
});

const files = findGlbs(ROOT)
  .filter((f) => matchesFilter(relative(ROOT, f)))
  .sort((a, b) => statSync(b).size - statSync(a).size);

let totalBefore = 0;
let totalAfter = 0;

for (const file of files) {
  const { before, after } = await optimizeGlb(file, io);
  totalBefore += before;
  totalAfter += after;
}

const lm = await optimizeLightmaps();
totalBefore += lm.before;
totalAfter += lm.after;

console.log(
  `\nDone: ${mb(totalBefore)} → ${mb(totalAfter)} (saved ${mb(totalBefore - totalAfter)}, -${(((totalBefore - totalAfter) / Math.max(1, totalBefore)) * 100).toFixed(1)}%)`,
);
