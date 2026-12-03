#!/usr/bin/env node
/**
 * Surgically merges `/tmp/taxi_dash_patch_opt.glb` into `public/assets/ep1/ep1_taxi_cabin.glb`
 * WITHOUT touching or recompressing any unrelated meshes or textures.
 */
import { renameSync, statSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { copyToDocument, prune, unpartition } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

const [cabinPath, patchPath] = process.argv.slice(2);
if (!cabinPath || !patchPath) {
  throw new Error("Usage: node tools/travel/apply-taxi-dash-patch.mjs <cabin.glb> <patch.glb>");
}

const previousStamp = statSync(cabinPath).mtimeMs;
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.decoder": MeshoptDecoder,
  "meshopt.encoder": MeshoptEncoder,
});

const [target, source] = await Promise.all([io.read(cabinPath), io.read(patchPath)]);
const canonical = (name) => name.replace(/\.\d+$/, "");
const materials = new Map(
  target
    .getRoot()
    .listMaterials()
    .map((m) => [canonical(m.getName()), m]),
);

const patchNodeNames = new Set(
  source
    .getRoot()
    .listNodes()
    .map((n) => n.getName()),
);

let removedCount = 0;
for (const node of [...target.getRoot().listNodes()]) {
  if (patchNodeNames.has(node.getName())) {
    node.dispose();
    removedCount++;
  }
}

for (const ext of source.getRoot().listExtensionsUsed()) {
  if (
    !target
      .getRoot()
      .listExtensionsUsed()
      .some((e) => e.extensionName === ext.extensionName)
  ) {
    target.createExtension(ext.constructor).setRequired(ext.isRequired());
  }
}

const sourceNodes = source.getRoot().listNodes();
const copied = copyToDocument(target, source, sourceNodes);

let rebound = 0;
let missing = [];
for (const original of source.getRoot().listMeshes()) {
  const mesh = copied.get(original);
  if (!mesh) continue;
  for (const prim of mesh.listPrimitives()) {
    const imp = prim.getMaterial();
    if (!imp) continue;
    const existing = materials.get(canonical(imp.getName()));
    if (existing) {
      prim.setMaterial(existing);
      rebound++;
    } else {
      missing.push(imp.getName());
    }
  }
}
if (missing.length) console.warn("Unmatched cabin materials:", [...new Set(missing)]);

const scene = target.getRoot().getDefaultScene() ?? target.getRoot().listScenes()[0];
for (const srcScene of source.getRoot().listScenes()) {
  for (const child of srcScene.listChildren()) {
    scene.addChild(copied.get(child));
  }
}

await target.transform(prune({ keepLeaves: true }), unpartition());

const tmpOut = cabinPath + ".tmp.glb";
await io.write(tmpOut, target);
if (statSync(cabinPath).mtimeMs !== previousStamp) {
  throw new Error("Cabin GLB changed concurrently; aborting overwrite.");
}
renameSync(tmpOut, cabinPath);
console.log(
  `Taxi dash patch applied cleanly: replaced ${removedCount} nodes, inserted ${sourceNodes.length} nodes (${rebound} primitives bound to existing cabin materials).`,
);
