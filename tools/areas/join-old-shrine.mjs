#!/usr/bin/env node
// Join the old shrine's pieces (tools/areas/build-old-shrine.py, build-shrine-bindings.py,
// build-shrine-rite.py and build-ting-mong.py) into the three models the village loads, then
// pack them:
//   node tools/areas/join-old-shrine.mjs [old_shrine|shrine_rite|ting_mong]
//   node tools/optimize-assets.mjs ep1/old_shrine.glb ep1/shrine_rite.glb ep1/ting_mong.glb
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Document, NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { dedup, mergeDocuments, prune, unpartition } from "@gltf-transform/functions";
import sharp from "sharp";

const PARTS = "art-source/blender/old-shrine";
const MODELS = {
  old_shrine: ["front", "face", "house", "roots", "doors", "small", "bindings"],
  shrine_rite: ["rite_gate", "rite_stand", "rite_tin"],
  ting_mong: ["ting_mong_man", "ting_mong_hat", "ting_mong_woman", "ting_mong_offering"],
};
/** Largest side of the maps that need less than the rest: [colour, normal, occlusion/roughness]. */
const SIZES = [
  [/^M_old_shrine_wax$/, [2048, 1024, 1024]],
  [/^M_old_shrine_cord$/, [1024, 1024, 512]],
  [/^M_old_shrine_yantra$/, [2048, 1024, 1024]],
  [/^M_old_shrine_face$/, [2048, 2048, 1024]],
  [/^M_old_shrine_effigy_/, [1024, 512, 256]],
  [/^M_shrine_rite_knot_/, [512, 512, 256]],
  [/^M_shrine_rite_(tin|page|candles)$/, [1024, 1024, 512]],
  [/^M_shrine_rite_yantra$/, [2048, 1024, 1024]],
  [/^M_ting_mong_offering_(sitting|standing)_body$/, [1024, 1024, 512]],
  [/^M_ting_mong_offering_\w+_head$/, [1024, 1024, 512]],
  [/^M_ting_mong_\w+_head$/, [2048, 2048, 1024]],
  [/^M_ting_mong_twine$/, [512, 512, 256]],
  [/^M_ting_mong_/, [2048, 1024, 1024]],
  [/./, [2048, 2048, 1024]],
];

/** Rained on and smoked over for years, and lit by flames a step away: how dark each one is. */
const TONES = [
  [/^M_old_shrine_(walls|door_left|door_right)$/, 0.5],
  [/^M_old_shrine_front$/, 0.66],
  [/^M_old_shrine_roots$/, 0.42],
  [/^M_old_shrine_wax$/, 0.46],
  [/^M_old_shrine_platform$/, 0.62],
  [/^M_old_shrine_(tied|parted_\w+)$/, 0.7],
];

const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);

async function shrink(texture, side) {
  const size = texture?.getSize();
  if (!size || Math.max(...size) <= side) return;
  const scale = side / Math.max(...size);
  const image = await sharp(texture.getImage())
    .resize(Math.round(size[0] * scale), Math.round(size[1] * scale), { kernel: "lanczos3" })
    .png()
    .toBuffer();
  texture.setImage(new Uint8Array(image)).setMimeType("image/png");
}

/** Every figure calls its own maps the same: named after the mesh that wears them instead. */
function nameMaterials(document) {
  for (const node of document.getRoot().listNodes())
    for (const primitive of node.getMesh()?.listPrimitives() ?? []) {
      const material = primitive.getMaterial();
      // (The candles all wear one: it keeps its own name.)
      if (!material || /_(straw|twine|hair|cord|yantra|candles)$/.test(material.getName()))
        continue;
      material.setName(`M_${node.getName()}`);
      for (const [kind, texture] of [
        ["BC", material.getBaseColorTexture()],
        ["N", material.getNormalTexture()],
        ["ORM", material.getMetallicRoughnessTexture()],
      ])
        texture?.setName(`T_${node.getName()}_${kind}`);
    }
}

/** The red cord wears the newest picture of itself (tools/build-cord-textures.mjs). */
function dressCord(material) {
  const file = (kind) =>
    new Uint8Array(readFileSync(`art-source/textures/shrineYantra/T_shrine_cord_${kind}.png`));
  material.getBaseColorTexture().setImage(file("BC")).setMimeType("image/png");
  material.getNormalTexture().setImage(file("N")).setMimeType("image/png");
  material.getMetallicRoughnessTexture().setImage(file("ORM")).setMimeType("image/png");
}

const only = process.argv[2];
/**
 * Packing moves a mesh's node to the middle of its vertices. What turns (the doors, the heads)
 * turns on the node as it was built: that one stays, and carries the mesh on a child.
 */
function keepPivots(document) {
  for (const node of document.getRoot().listNodes()) {
    const mesh = node.getMesh();
    if (!mesh) continue;
    node.setMesh(null);
    node.addChild(document.createNode(`${node.getName()}_shape`).setMesh(mesh));
  }
}

for (const [model, parts] of Object.entries(MODELS)) {
  if (only && model !== only) continue;
  const whole = new Document();
  whole.createBuffer();
  const scene = whole.createScene(model);
  whole.getRoot().setDefaultScene(scene);
  for (const part of parts) {
    const piece = await io.read(join(PARTS, `${part}.glb`));
    nameMaterials(piece);
    mergeDocuments(whole, piece);
  }
  for (const other of whole.getRoot().listScenes()) {
    if (other === scene) continue;
    for (const child of other.listChildren()) scene.addChild(child);
    other.dispose();
  }
  for (const material of whole.getRoot().listMaterials()) {
    const name = material.getName();
    if (name === "M_old_shrine_cord") dressCord(material);
    const [colour, normal, orm] = SIZES.find(([pattern]) => pattern.test(name))[1];
    await shrink(material.getBaseColorTexture(), colour);
    await shrink(material.getNormalTexture(), normal);
    await shrink(material.getMetallicRoughnessTexture(), orm);
    const tone = TONES.find(([pattern]) => pattern.test(name))?.[1];
    if (tone) material.setBaseColorFactor([tone, tone, tone, 1]);
    // Locks of hair are cut out of their cards.
    if (/_hair$/.test(name)) material.setAlphaMode("MASK").setAlphaCutoff(0.42);
    // Cloth and paper have edges that have come undone, and two sides.
    if (/_yantra$/.test(name))
      material.setAlphaMode("MASK").setAlphaCutoff(0.45).setDoubleSided(true);
    // The contact shading is in the same picture as the roughness.
    if (!material.getOcclusionTexture() && material.getMetallicRoughnessTexture())
      material.setOcclusionTexture(material.getMetallicRoughnessTexture()).setOcclusionStrength(1);
  }
  keepPivots(whole);
  await whole.transform(dedup(), prune({ keepLeaves: true }), unpartition());
  const out = `public/assets/ep1/${model}.glb`;
  await io.write(out, whole);
  const root = whole.getRoot();
  console.log(out, root.listNodes().length, "nodes,", root.listMaterials().length, "materials");
}
