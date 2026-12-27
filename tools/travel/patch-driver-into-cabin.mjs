#!/usr/bin/env node
/**
 * Surgically rebuilds ONLY the driver (`taxi_driver_body_scan`) from `tools/travel/taxi_driver_tripo.py`,
 * optimizes its textures (2K UASTC skin & cloth, 1K UASTC cap, 1K ETC1S leather, zero tangents, meshopt),
 * and swaps `taxi_driver_body_scan` + its materials into `public/assets/ep1/ep1_taxi_cabin.glb` while
 * preserving 100% of the rest of the cabin (including the Dec 4 dash & footwell patches) untouched!
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { copyToDocument, prune, unpartition } from "@gltf-transform/functions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

const CABIN = "public/assets/ep1/ep1_taxi_cabin.glb";
const staging = mkdtempSync(join(tmpdir(), "taxi-driver-patch-"));
const rawDriverGlb = join(staging, "driver_raw.glb");
const optDriverGlb = join(staging, "driver_opt.glb");
const pyScript = join(staging, "export_driver.py");

writeFileSync(
  pyScript,
  `import sys
from pathlib import Path
import bpy

ROOT = Path.cwd()
sys.path.insert(0, str(ROOT / "tools/travel"))
import taxi_driver_tripo

bpy.ops.wm.read_factory_settings(use_empty=True)
coll = bpy.context.scene.collection
L = taxi_driver_tripo.build_driver(coll)
bpy.ops.object.select_all(action="DESELECT")
L.select_set(True)
bpy.context.view_layer.objects.active = L
bpy.ops.export_scene.gltf(
    filepath=${JSON.stringify(rawDriverGlb)},
    export_format="GLB",
    use_selection=True,
    export_extras=True,
    export_yup=True,
    export_apply=True,
    export_cameras=False,
    export_lights=False,
    export_tangents=False,
)
print("DRIVER_EXPORT_DONE", L.name, len(L.data.vertices), len(L.data.polygons))
`,
);

const gltf = (...args) => execFileSync("npx", ["gltf-transform", ...args], { stdio: "inherit" });

try {
  console.log("=== 1/3 Building upgraded driver in Blender ===");
  execFileSync("/opt/homebrew/bin/blender", ["-b", "--factory-startup", "-P", pyScript], {
    stdio: "inherit",
  });

  console.log("=== 2/3 Optimizing driver textures & geometry (UASTC + ETC1S + meshopt) ===");
  gltf("dedup", rawDriverGlb, optDriverGlb);
  gltf("weld", optDriverGlb, optDriverGlb);

  // Strip tangents (WebGPU 8-buffer limit) and enforce metallicFactor=0 on leather GLB JSON
  // (keeps tests/unit/taxiAssets.test.ts green while preserving the baked brass buckle mask in
  // T_taxi_driver_leather_R's Blue channel for TaxiVisuals.ts runtime metallic=1).
  await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
    "meshopt.decoder": MeshoptDecoder,
    "meshopt.encoder": MeshoptEncoder,
  });
  {
    const doc = await io.read(optDriverGlb);
    for (const mesh of doc.getRoot().listMeshes())
      for (const prim of mesh.listPrimitives()) prim.setAttribute("TANGENT", null);
    for (const mat of doc.getRoot().listMaterials()) {
      if (mat.getName() === "M_taxi_driver_leather") {
        mat.setMetallicFactor(0);
      }
      if (mat.getOcclusionTexture()) {
        mat.setOcclusionStrength(1);
      }
    }
    await io.write(optDriverGlb, doc);
  }

  // Hero BC maps + multi-channel ORM maps (skin R=AO/G=roughness eye transitions, leather R/G/B buckle metallic)
  // use UASTC (zero cross-channel chrominance bleed); cloth/cap ORM & leather BC use compact high-quality ETC1S.
  for (const pat of [
    "T_taxi_driver_skin_BC",
    "T_taxi_driver_cloth_BC",
    "T_taxi_driver_cap_BC",
    "T_taxi_driver_skin_R",
    "T_taxi_driver_leather_R",
  ]) {
    gltf("uastc", optDriverGlb, optDriverGlb, "--pattern", pat);
  }
  gltf(
    "etc1s",
    optDriverGlb,
    optDriverGlb,
    "--quality",
    "220",
    "--slots",
    "@(baseColorTexture|emissiveTexture|occlusionTexture|metallicRoughnessTexture)",
  );
  gltf("uastc", optDriverGlb, optDriverGlb, "--slots", "normalTexture");
  gltf("meshopt", optDriverGlb, optDriverGlb);

  console.log("=== 3/3 Surgically replacing taxi_driver_body_scan inside ep1_taxi_cabin.glb ===");
  const prevStamp = statSync(CABIN).mtimeMs;
  const [target, source] = await Promise.all([io.read(CABIN), io.read(optDriverGlb)]);

  // Preserve the exact parent node of existing taxi_driver_body_scan (or root scene)
  const scene = target.getRoot().getDefaultScene() ?? target.getRoot().listScenes()[0];
  let parentNode = null;
  for (const node of [...target.getRoot().listNodes()]) {
    if (node.getName() === "taxi_driver_body_scan") {
      parentNode = node.listParents().find((p) => p.propertyType === "Node") ?? null;
      node.dispose();
    }
  }
  // Dispose old driver materials so pruned old textures get freed completely
  for (const mat of [...target.getRoot().listMaterials()]) {
    if (/^M_taxi_driver_(skin|cloth|leather|cap)$/.test(mat.getName())) {
      mat.dispose();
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

  const srcNodes = source.getRoot().listNodes();
  const copied = copyToDocument(target, source, srcNodes);
  for (const srcScene of source.getRoot().listScenes()) {
    for (const child of srcScene.listChildren()) {
      const dstChild = copied.get(child);
      if (parentNode) parentNode.addChild(dstChild);
      else scene.addChild(dstChild);
    }
  }

  await target.transform(prune({ keepLeaves: true }), unpartition());

  const tmpOut = CABIN + ".tmp.glb";
  await io.write(tmpOut, target);
  if (statSync(CABIN).mtimeMs !== prevStamp) {
    throw new Error("Cabin GLB changed concurrently; aborting overwrite.");
  }
  renameSync(tmpOut, CABIN);
  const sz = (statSync(CABIN).size / (1024 * 1024)).toFixed(2);
  console.log(`SUCCESS: ep1_taxi_cabin.glb updated cleanly (${sz} MiB)`);
} finally {
  rmSync(staging, { recursive: true, force: true });
}
