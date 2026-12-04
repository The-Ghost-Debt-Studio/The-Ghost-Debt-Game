#!/usr/bin/env node
/**
 * Image 5 (round 2): Fixes the hanging bathroom towel (`washstand_towel`) in
 * `public/assets/ep1/ep1_area_studio.glb` where `washstand_towel_rail` (y=0.798..0.815)
 * poked 5mm out of the top fold of `washstand_towel` (y=0.306..0.810).
 */
import { renameSync, statSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";

const studioPath = process.argv[2] || "public/assets/ep1/ep1_area_studio.glb";
const previousStamp = statSync(studioPath).mtimeMs;

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({
  "meshopt.decoder": MeshoptDecoder,
  "meshopt.encoder": MeshoptEncoder,
});

const doc = await io.read(studioPath);
const lifts = [
  { name: "washstand_towel", dy: 0.014 },
  { name: "bath_towel_krama", dy: 0.012 },
  { name: "bath_towel_linen", dy: 0.012 },
  { name: "hall_laundry_krama", dy: 0.016 },
  { name: "hall_laundry_sampot", dy: 0.016 },
];

let lifted = 0;
for (const { name, dy } of lifts) {
  const node = doc
    .getRoot()
    .listNodes()
    .find((n) => n.getName() === name);
  if (!node) {
    throw new Error(`Expected ${name} in studio GLB`);
  }
  const tt = node.getTranslation();
  node.setTranslation([tt[0], tt[1] + dy, tt[2]]);
  lifted++;
}

const tmpOut = studioPath + ".tmp.glb";
await io.write(tmpOut, doc);
if (statSync(studioPath).mtimeMs !== previousStamp) {
  throw new Error("Studio GLB changed concurrently; aborting overwrite.");
}
renameSync(tmpOut, studioPath);
console.log(`Studio hanging towels/cloths fixed (${lifted}/5 lifted cleanly over rails/lines).`);
