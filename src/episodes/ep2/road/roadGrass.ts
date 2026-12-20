import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { BoundingInfo } from "@babylonjs/core/Culling/boundingInfo";
import { seededRandom } from "@/audio/synth";
import { FoliageWind } from "@/render/FoliageWind";
import type { QualityPreset } from "@/render/qualityPresets";
import type { WindState } from "@/render/wind";
import { grassClumpData } from "@/episodes/ep1/act1/TallGrass";
import {
  obbDistance,
  pathDistance,
  ROAD_PAD_OBBS,
  ROAD_PATH,
  ROAD_SPIRIT,
} from "../forestUndergrowth";
import { roadCenterX, roadOffset } from "./roadCurve";
import { farGroundHeight } from "./roadFarForest";

/** Grass is batched in square cells this wide (m), each one draw call. */
const CELL = 12;

interface Clump {
  x: number;
  y: number;
  z: number;
  yaw: number;
  sx: number;
  sy: number;
  tint: readonly [number, number, number];
}

const GROUND_MAT = /^M_ep2_road_(surface|ditch|floor|pad)$/;

/**
 * Samples the authored terrain mesh vertices into a coarse 1 m height map so every grass
 * tuft roots flush on the curved ditches, wheel-rut crown, stream gully and forest mounds
 * without raycasting thousands of times.
 */
function buildGroundSampler(scene: Scene): (x: number, z: number) => number {
  const minX = -52,
    maxX = 42,
    minZ = -72,
    maxZ = 134;
  const step = 1.0;
  const nx = Math.ceil((maxX - minX) / step) + 1;
  const nz = Math.ceil((maxZ - minZ) / step) + 1;
  const sum = new Float32Array(nx * nz);
  const cnt = new Uint16Array(nx * nz);
  const tmp = new Vector3();

  for (const mesh of scene.meshes) {
    if (!(mesh instanceof Mesh) || !mesh.getTotalVertices()) continue;
    if (!GROUND_MAT.test(mesh.material?.name ?? "")) continue;
    const pos = mesh.getVerticesData(VertexBuffer.PositionKind);
    if (!pos) continue;
    const world = mesh.computeWorldMatrix(true);
    for (let i = 0; i < pos.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(pos[i], pos[i + 1], pos[i + 2], world, tmp);
      const ix = Math.round((tmp.x - minX) / step);
      const iz = Math.round((tmp.z - minZ) / step);
      if (ix < 0 || ix >= nx || iz < 0 || iz >= nz) continue;
      const idx = iz * nx + ix;
      sum[idx] += tmp.y;
      cnt[idx]++;
    }
  }

  return (x: number, z: number): number => {
    const fx = (x - minX) / step;
    const fz = (z - minZ) / step;
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    if (ix < 0 || ix + 1 >= nx || iz < 0 || iz + 1 >= nz) return farGroundHeight(x, z);
    const tx = fx - ix;
    const tz = fz - iz;
    const sample = (gx: number, gz: number): number | null => {
      const idx = gz * nx + gx;
      return cnt[idx] > 0 ? sum[idx] / cnt[idx] : null;
    };
    const h00 = sample(ix, iz);
    const h10 = sample(ix + 1, iz);
    const h01 = sample(ix, iz + 1);
    const h11 = sample(ix + 1, iz + 1);
    if (h00 !== null && h10 !== null && h01 !== null && h11 !== null) {
      const a = h00 + (h10 - h00) * tx;
      const b = h01 + (h11 - h01) * tx;
      return a + (b - a) * tz;
    }
    const near = h00 ?? h10 ?? h01 ?? h11;
    return near ?? farGroundHeight(x, z);
  };
}

/**
 * Wind-swaying, player-parting tropical roadside grass along the curving laterite road's
 * shoulders, ditches, stream banks, footpath verges, and sparse centre-crown tufts.
 * Uses Episode 1's thin-instanced blade clumps (`TallGrass.ts` + `FoliageWind`) in 12 m
 * distance-culled cells for rich ground cover at minimal draw cost.
 */
export class RoadGrass {
  readonly meshes: Mesh[] = [];
  readonly material: PBRMaterial;
  readonly count: number;
  private readonly range: number;
  private nextCull = 0;

  constructor(scene: Scene, preset: QualityPreset, wind: WindState) {
    const low = preset.name === "low";
    const step = low ? 0.98 : preset.name === "medium" ? 0.78 : 0.66;
    this.range = low ? 20 : preset.name === "medium" ? 28 : 34;
    const rand = seededRandom(624801);
    const groundAt = buildGroundSampler(scene);

    const clumps: Clump[] = [];
    const clearPad = (x: number, z: number, margin: number): boolean =>
      ROAD_PAD_OBBS.every((pad) => obbDistance(x, z, pad) >= margin) &&
      Math.hypot(x - ROAD_SPIRIT.x, z - ROAD_SPIRIT.z) >= 1.15 &&
      !(Math.abs(z + 36.2) < 0.7 && x < -4);

    const pushClump = (x: number, z: number, sx: number, sy: number, dryBias = 0) => {
      const y = groundAt(x, z) - 0.035;
      // Keep out of deep stream water under the bridge.
      if (y < -0.55) return;
      const shade = 0.72 + rand() * 0.42;
      const dry = rand() < 0.16 + dryBias;
      const tint: readonly [number, number, number] = dry
        ? [shade * 1.12, shade * 1.02, shade * 0.84]
        : [shade * 0.86, shade * 1.0, shade * 0.82];
      clumps.push({ x, y, z, yaw: rand() * Math.PI * 2, sx, sy, tint });
    };

    // 1. Curving road shoulders, ditch banks, forest verges, and sparse crown grass.
    for (let z = -42; z <= 114; z += step) {
      const cx = roadCenterX(z);
      const onBridge = z > 37.3 && z < 43.0;

      // Sparse low grass along the middle crown between twin wheel ruts (away from bridge).
      if (!onBridge && z > -35 && z < 106 && rand() < (low ? 0.24 : 0.4)) {
        const lat = (rand() - 0.5) * 0.52;
        const x = cx + lat;
        const gz = z + (rand() - 0.5) * step;
        const patch = Math.sin(gz * 0.31 + 1.2) * Math.cos(gz * 0.13 - 0.4);
        if (patch > -0.15) pushClump(x, gz, 0.34 + rand() * 0.22, 0.16 + rand() * 0.15, 0.25);
      }

      // Both shoulders & outer jungle rim (|roadOffset| 3.15..8.8 m)
      for (const side of [-1, 1] as const) {
        const samples = low ? 2 : 3;
        for (let k = 0; k < samples; k++) {
          const lat = side * (3.1 + rand() * 5.8);
          const x = cx + lat;
          const gz = z + (rand() - 0.5) * step;
          const d = Math.abs(roadOffset(x, gz));
          if (d < 3.05) continue;
          if (onBridge && d < 4.9) continue;
          // Keep shop footbridges clear along the hamlet frontage.
          const padMargin = d < 5.0 ? 0.25 : 0.65;
          if (!clearPad(x, gz, padMargin)) continue;
          if (pathDistance(x, gz, ROAD_PATH) < 0.95) continue;
          // Taller lush tropical grass along the outer ditch bank and forest edge; shorter on gravel verge.
          const vergeFactor = Math.min(1, Math.max(0, (d - 3.1) / 2.2));
          const sy = (0.34 + vergeFactor * 0.68) * (0.72 + rand() * 0.56);
          const sx = (0.58 + vergeFactor * 0.48) * (0.8 + rand() * 0.45);
          pushClump(x, gz, sx, sy, vergeFactor < 0.35 ? 0.15 : 0);
        }
      }
    }

    // 2. Dense tall grass framing the dark forest footpath to the pagoda's back gate.
    for (let z = -35.5; z <= -5.0; z += step * 0.95) {
      for (let x = -27.5; x <= -8.5; x += step * 0.95) {
        const px = x + (rand() - 0.5) * step * 0.85;
        const pz = z + (rand() - 0.5) * step * 0.85;
        const pd = pathDistance(px, pz, ROAD_PATH);
        if (pd < 0.95 || pd > 4.2) continue;
        if (Math.abs(roadOffset(px, pz)) < 4.5 || !clearPad(px, pz, 0.7)) continue;
        if (rand() > 0.62) continue;
        pushClump(px, pz, 0.75 + rand() * 0.45, 0.55 + rand() * 0.55);
      }
    }

    // 3. Stream banks either side of the bridge (reeds / tall marsh grass).
    for (let x = -18; x <= 18; x += step * 0.9) {
      if (Math.abs(x) < 4.4) continue;
      for (const sz of [-1, 1] as const) {
        const px = x + (rand() - 0.5) * step;
        const pz = 40.2 + sz * (1.8 + rand() * 2.8);
        if (rand() > 0.75) continue;
        pushClump(px, pz, 0.8 + rand() * 0.5, 0.68 + rand() * 0.65);
      }
    }

    this.count = clumps.length;

    const material = new PBRMaterial("M_ep2_road_grass", scene);
    material.metallic = 0;
    material.roughness = 0.58;
    material.backFaceCulling = false;
    material.twoSidedLighting = true;
    material.maxSimultaneousLights = 8;
    material.environmentIntensity = 0.55;
    material.directIntensity = 1.0;
    new FoliageWind(material, wind, "grass", true);
    this.material = material;

    const shape = grassClumpData(seededRandom(624802), low ? 8 : 10, 3);
    const cells = new Map<string, Clump[]>();
    for (const c of clumps) {
      const key = `${Math.floor(c.x / CELL)},${Math.floor(c.z / CELL)}`;
      let list = cells.get(key);
      if (!list) cells.set(key, (list = []));
      list.push(c);
    }

    const m = new Matrix(),
      q = new Quaternion(),
      s = new Vector3(),
      p = new Vector3();

    for (const [key, list] of cells) {
      const mesh = new Mesh(`ep2_road_grass_${key}`, scene);
      shape.applyToMesh(mesh, false);
      mesh.material = material;
      mesh.isPickable = false;
      mesh.receiveShadows = false;
      const matrices = new Float32Array(list.length * 16);
      const colors = new Float32Array(list.length * 4);
      let minX = Infinity,
        minY = Infinity,
        minZ = Infinity;
      let maxX = -Infinity,
        maxY = -Infinity,
        maxZ = -Infinity;
      for (let i = 0; i < list.length; i++) {
        const c = list[i];
        Quaternion.RotationYawPitchRollToRef(c.yaw, 0, 0, q);
        s.set(c.sx, c.sy, c.sx);
        p.set(c.x, c.y, c.z);
        Matrix.ComposeToRef(s, q, p, m);
        m.copyToArray(matrices, i * 16);
        colors[i * 4] = c.tint[0];
        colors[i * 4 + 1] = c.tint[1];
        colors[i * 4 + 2] = c.tint[2];
        colors[i * 4 + 3] = 1;
        if (c.x - 0.5 < minX) minX = c.x - 0.5;
        if (c.x + 0.5 > maxX) maxX = c.x + 0.5;
        if (c.y < minY) minY = c.y;
        if (c.y + c.sy > maxY) maxY = c.y + c.sy;
        if (c.z - 0.5 < minZ) minZ = c.z - 0.5;
        if (c.z + 0.5 > maxZ) maxZ = c.z + 0.5;
      }
      mesh.thinInstanceSetBuffer("matrix", matrices, 16, true);
      mesh.thinInstanceSetBuffer("color", colors, 4, true);
      mesh.setBoundingInfo(
        new BoundingInfo(new Vector3(minX, minY, minZ), new Vector3(maxX, maxY, maxZ)),
      );
      mesh.doNotSyncBoundingInfo = true;
      mesh.freezeWorldMatrix();
      this.meshes.push(mesh);
    }

    if (import.meta.env.DEV)
      console.info(`[RoadGrass] ${this.count} clumps in ${this.meshes.length} cells`);
  }

  update(dt: number, x: number, z: number): void {
    this.nextCull -= dt;
    if (this.nextCull > 0) return;
    this.nextCull = 0.2;
    const r2 = this.range * this.range;
    for (const mesh of this.meshes) {
      const c = mesh.getBoundingInfo().boundingBox.centerWorld;
      const dx = c.x - x,
        dz = c.z - z;
      mesh.setEnabled(dx * dx + dz * dz <= r2);
    }
  }

  dispose(): void {
    for (const mesh of this.meshes) mesh.dispose();
    this.material.dispose();
  }
}
