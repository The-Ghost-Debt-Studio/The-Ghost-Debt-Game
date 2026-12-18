#!/usr/bin/env node
// Takes out of the packed roadside GLB what the ride no longer draws: its own trees,
// undergrowth and shops, now the village's (src/episodes/ep1/travel/taxiForest.ts and
// taxiVillageShops.ts). The shops' decks stay, to say where the village's shops go.
// `optimise-taxi.mjs` runs it last. Alone: node tools/travel/strip-taxi-roadside.mjs [file.glb]
//
// It works on the packed file itself: what is kept is copied byte for byte, so nothing is
// decoded, requantized or compressed a second time.
import { readFileSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPLACED =
  /^taxi_road_((far_)?tree_|(ep1_)?(tree|dead|banana|palm|sugar_palm)(_|\.|$)|house_coconut|forest_grass_|forest_edge_sedge_|shop_\d_(?!deck$))/;

const MESHOPT = "EXT_meshopt_compression";
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;

/** Keeps the entries of `list` in `used`, in order; returns them and their new numbers. */
function compact(list, used) {
  const to = new Map();
  const kept = (list ?? []).filter((_, i) => used.has(i) && to.set(i, to.size));
  return { kept, to };
}

/** Calls `visit` with every texture reference ({ index }) of a material. */
function eachTexture(value, visit, key = "") {
  if (!value || typeof value !== "object") return;
  if (/texture$/i.test(key) && typeof value.index === "number") visit(value);
  for (const [name, child] of Object.entries(value)) eachTexture(child, visit, name);
}

const sourceOf = (texture) => texture.extensions?.KHR_texture_basisu ?? texture;

export function stripGlb(bytes, dropped) {
  const jsonLength = bytes.readUInt32LE(12);
  const gltf = JSON.parse(bytes.toString("utf8", 20, 20 + jsonLength));
  const bin = bytes.subarray(28 + jsonLength);
  if (gltf.skins || gltf.animations || gltf.cameras)
    throw new Error("Only still scenery can be stripped");

  const nodes = new Set();
  const walk = (i) => {
    if (dropped(gltf.nodes[i].name ?? "")) return;
    nodes.add(i);
    for (const child of gltf.nodes[i].children ?? []) walk(child);
  };
  for (const scene of gltf.scenes) scene.nodes.forEach(walk);

  const meshes = new Set();
  for (const i of nodes) {
    if (gltf.nodes[i].extensions) throw new Error("Node extensions are not handled");
    if (gltf.nodes[i].mesh !== undefined) meshes.add(gltf.nodes[i].mesh);
  }
  const accessors = new Set();
  const materials = new Set();
  for (const i of meshes)
    for (const primitive of gltf.meshes[i].primitives) {
      if (primitive.extensions || primitive.targets)
        throw new Error("Primitive extensions and targets are not handled");
      Object.values(primitive.attributes).forEach((a) => accessors.add(a));
      if (primitive.indices !== undefined) accessors.add(primitive.indices);
      if (primitive.material !== undefined) materials.add(primitive.material);
    }
  const textures = new Set();
  for (const i of materials) eachTexture(gltf.materials[i], (t) => textures.add(t.index));
  const images = new Set([...textures].map((i) => sourceOf(gltf.textures[i]).source));
  const views = new Set();
  for (const i of accessors) {
    if (gltf.accessors[i].sparse) throw new Error("Sparse accessors are not handled");
    views.add(gltf.accessors[i].bufferView);
  }
  for (const i of images) views.add(gltf.images[i].bufferView);

  const node = compact(gltf.nodes, nodes);
  const mesh = compact(gltf.meshes, meshes);
  const accessor = compact(gltf.accessors, accessors);
  const material = compact(gltf.materials, materials);
  const texture = compact(gltf.textures, textures);
  const image = compact(gltf.images, images);
  const view = compact(gltf.bufferViews, views);

  for (const scene of gltf.scenes)
    scene.nodes = scene.nodes.filter((i) => nodes.has(i)).map((i) => node.to.get(i));
  for (const n of node.kept) {
    if (n.mesh !== undefined) n.mesh = mesh.to.get(n.mesh);
    if (n.children) {
      n.children = n.children.filter((i) => nodes.has(i)).map((i) => node.to.get(i));
      if (!n.children.length) delete n.children;
    }
  }
  for (const m of mesh.kept)
    for (const p of m.primitives) {
      for (const name of Object.keys(p.attributes))
        p.attributes[name] = accessor.to.get(p.attributes[name]);
      if (p.indices !== undefined) p.indices = accessor.to.get(p.indices);
      if (p.material !== undefined) p.material = material.to.get(p.material);
    }
  for (const m of material.kept) eachTexture(m, (t) => (t.index = texture.to.get(t.index)));
  for (const t of texture.kept) sourceOf(t).source = image.to.get(sourceOf(t).source);
  for (const i of image.kept) i.bufferView = view.to.get(i.bufferView);
  for (const a of accessor.kept) a.bufferView = view.to.get(a.bufferView);

  // Buffer 0 is the file's own bytes; any other is meshopt's fallback, which holds none.
  const chunks = [];
  const sizes = gltf.buffers.map(() => 0);
  const place = (range) => {
    const { buffer, byteLength, byteOffset = 0 } = range;
    range.byteOffset = sizes[buffer];
    const padded = Math.ceil(byteLength / 8) * 8;
    if (buffer === 0)
      chunks.push(
        bin.subarray(byteOffset, byteOffset + byteLength),
        Buffer.alloc(padded - byteLength),
      );
    sizes[buffer] += padded;
  };
  for (const v of view.kept) {
    place(v);
    const packed = v.extensions?.[MESHOPT];
    if (packed) place(packed);
  }
  gltf.buffers.forEach((b, i) => (b.byteLength = sizes[i]));

  Object.assign(gltf, {
    nodes: node.kept,
    meshes: mesh.kept,
    accessors: accessor.kept,
    materials: material.kept,
    textures: texture.kept,
    images: image.kept,
    bufferViews: view.kept,
  });
  const used = JSON.stringify([gltf.materials, gltf.textures]);
  gltf.extensionsUsed = gltf.extensionsUsed.filter(
    (name) => !/^KHR_(materials|texture)_/.test(name) || used.includes(`"${name}"`),
  );

  const text = Buffer.from(JSON.stringify(gltf));
  const json = Buffer.concat([text, Buffer.alloc((4 - (text.length % 4)) % 4, " ")]);
  const body = Buffer.concat(chunks);
  const head = Buffer.alloc(20);
  head.write("glTF", 0);
  head.writeUInt32LE(2, 4);
  head.writeUInt32LE(28 + json.length + body.length, 8);
  head.writeUInt32LE(json.length, 12);
  head.writeUInt32LE(JSON_CHUNK, 16);
  const binHead = Buffer.alloc(8);
  binHead.writeUInt32LE(body.length, 0);
  binHead.writeUInt32LE(BIN_CHUNK, 4);
  return Buffer.concat([head, json, binHead, body]);
}

export function stripTaxiRoadside(path) {
  const before = readFileSync(path);
  const after = stripGlb(before, (name) => REPLACED.test(name));
  writeFileSync(`${path}.tmp`, after);
  renameSync(`${path}.tmp`, path);
  const mb = (b) => (b.length / 1e6).toFixed(2);
  console.log(`${path}: ${mb(before)} MB -> ${mb(after)} MB without its old trees and shops`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  stripTaxiRoadside(process.argv[2] ?? "public/assets/ep1/ep1_taxi_roadside.glb");
