import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import type { Node } from "@babylonjs/core/node";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { BoundingInfo } from "@babylonjs/core/Culling/boundingInfo";
import { seededRandom } from "@/audio/synth";
import { FoliageWind } from "@/render/FoliageWind";
import type { QualityPreset } from "@/render/qualityPresets";
import type { WindState } from "@/render/wind";
import type { Part } from "@/episodes/ep1/act1/ForestBorder";
import { grassClumpData, scannedClumpData } from "@/episodes/ep1/act1/TallGrass";
import {
  obbDistance,
  pathDistance,
  ROAD_PAD_OBBS,
  ROAD_PATH,
  ROAD_SPIRIT,
} from "../forestUndergrowth";
import { roadCenterX, roadOffset } from "./roadCurve";
import { farGroundHeight } from "./roadFarForest";

/** Grass is batched in square cells this wide (m), each one draw call per layer. */
const CELL = 12;
/** Within this of Sora (m, to a cell's middle) the 2K photogrammetry clumps render; past it, light blades. */
const NEAR = 13;

export interface RoadGrassTemplates {
  tall: Part | null;
  low: Part | null;
}

interface Clump {
  x: number;
  y: number;
  z: number;
  yaw: number;
  sx: number;
  sy: number;
  tint: readonly [number, number, number];
  farTint: readonly [number, number, number];
}

const GROUND_MAT = /^M_ep2_road_(ground_blend|surface|road|ditch|floor|yard|pad)$/;

function bakeGrassPart(mesh: Mesh): Part | null {
  if (!mesh.material || !mesh.getTotalVertices()) return null;
  const world = mesh.computeWorldMatrix(true);
  const normalMatrix = world.clone().invert().transpose();
  const positions = Float32Array.from(mesh.getVerticesData("position") ?? []);
  const normals = Float32Array.from(
    mesh.getVerticesData("normal") ?? new Float32Array(positions.length),
  );
  const uv = mesh.getVerticesData("uv");
  const indices = Uint32Array.from(mesh.getIndices() ?? []);
  if (!positions.length || !indices.length) return null;

  const p = new Vector3();
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    Vector3.TransformCoordinatesFromFloatsToRef(
      positions[i],
      positions[i + 1],
      positions[i + 2],
      world,
      p,
    );
    positions[i] = p.x;
    positions[i + 1] = p.y;
    positions[i + 2] = p.z;
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.z < minZ) minZ = p.z;
    if (p.z > maxZ) maxZ = p.z;

    Vector3.TransformNormalFromFloatsToRef(
      normals[i],
      normals[i + 1],
      normals[i + 2],
      normalMatrix,
      p,
    );
    p.normalize();
    normals[i] = p.x;
    normals[i + 1] = p.y;
    normals[i + 2] = p.z;
  }

  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] -= cx;
    positions[i + 1] -= minY;
    positions[i + 2] -= cz;
  }

  if (world.determinant() < 0) {
    for (let i = 0; i < indices.length; i += 3) {
      const t = indices[i + 1];
      indices[i + 1] = indices[i + 2];
      indices[i + 2] = t;
    }
  }

  return {
    material: mesh.material,
    positions,
    normals,
    uvs: uv ? Float32Array.from(uv) : null,
    indices,
    receiveShadows: true,
  };
}

function isGrassTemplate(node: Node): boolean {
  for (let n: Node | null = node; n; n = n.parent) {
    if (/^tpl_ep2_grass_/.test(n.name)) return true;
  }
  return false;
}

/**
 * Extracts Episode 2's 2K photogrammetry grass clump templates (`tpl_ep2_grass_tall` &
 * `tpl_ep2_grass_low`) out of the loaded area container before static batching, then
 * disposes the hidden template nodes so they never render underground.
 */
export function captureRoadGrassTemplates(container: AssetContainer): RoadGrassTemplates {
  let tall: Part | null = null;
  let low: Part | null = null;
  for (const mesh of container.meshes) {
    if (!(mesh instanceof Mesh) || !mesh.getTotalVertices()) continue;
    const owner =
      mesh.parent && /^tpl_ep2_grass_/.test(mesh.parent.name) ? mesh.parent.name : mesh.name;
    if (owner === "tpl_ep2_grass_tall" && !tall) tall = bakeGrassPart(mesh);
    else if (owner === "tpl_ep2_grass_low" && !low) low = bakeGrassPart(mesh);
  }
  for (const mesh of container.meshes.filter(isGrassTemplate)) mesh.dispose(false, false);
  container.meshes = container.meshes.filter((mesh) => !isGrassTemplate(mesh));
  for (const node of container.transformNodes.filter(isGrassTemplate)) node.dispose(false, false);
  container.transformNodes = container.transformNodes.filter((node) => !isGrassTemplate(node));
  return { tall, low };
}

/**
 * Samples the authored blended terrain mesh vertices into a 1 m height map so every grass
 * tuft roots flush on the curved road verges, grassy ditch slopes, stream gully and jungle edge.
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

function makeScannedGrassMaterial(
  scene: Scene,
  name: string,
  wind: WindState,
  part: Part | null,
): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  mat.metallic = 0;
  mat.roughness = 0.56;
  mat.backFaceCulling = false;
  mat.twoSidedLighting = true;
  mat.maxSimultaneousLights = 8;
  mat.environmentIntensity = 0.55;
  mat.directIntensity = 1.35;
  const scan = part?.material instanceof PBRMaterial ? part.material : null;
  if (scan?.albedoTexture) {
    const tex = scan.albedoTexture.clone();
    if (tex) tex.level = 1.12;
    mat.albedoTexture = tex ?? scan.albedoTexture;
    mat.bumpTexture = scan.bumpTexture;
    mat.useAlphaFromAlbedoTexture = true;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
    mat.alphaCutOff = 0.36;
    mat.albedoColor.set(0.76, 0.84, 0.7);
    mat.roughness = 0.56;
  }
  new FoliageWind(mat, wind, "grass", true);
  return mat;
}

/**
 * Thick, wind-swaying, player-parting 2K photogrammetry tropical grass carpeting both
 * shoulders, grassy ditch slopes, stream banks, and forest footpath verges along Scene I's
 * curving laterite road. Uses two real 2K scanned Poly Haven clump layers (`tall` + `low`)
 * within `NEAR` metres of Sora, swapping smoothly to drawn multi-blade strips in the mist.
 */
export class RoadGrass {
  readonly meshes: Mesh[] = [];
  private readonly farMeshes = new Map<Mesh, Mesh>();
  readonly materials: PBRMaterial[] = [];
  readonly count: number;
  private readonly range: number;
  private nextCull = 0;

  constructor(
    scene: Scene,
    preset: QualityPreset,
    wind: WindState,
    templates: RoadGrassTemplates = { tall: null, low: null },
  ) {
    const low = preset.name === "low";
    const step = low ? 0.64 : preset.name === "medium" ? 0.5 : 0.42;
    this.range = low ? 26 : preset.name === "medium" ? 34 : 40;
    const rand = seededRandom(624801);
    const groundAt = buildGroundSampler(scene);

    const tallClumps: Clump[] = [];
    const lowClumps: Clump[] = [];
    const shrineX = roadCenterX(57.5) + 9.5;

    const clearPad = (x: number, z: number, margin: number): boolean =>
      ROAD_PAD_OBBS.every((pad) => obbDistance(x, z, pad) >= margin) &&
      Math.hypot(x - ROAD_SPIRIT.x, z - ROAD_SPIRIT.z) >= 1.25 &&
      Math.hypot(x - shrineX, z - 57.5) >= 0.85 &&
      !(Math.abs(z + 36.2) < 0.7 && x < -4);

    const pushClump = (
      bucket: Clump[],
      x: number,
      z: number,
      sx: number,
      sy: number,
      dryBias = 0,
    ) => {
      const y = groundAt(x, z) - 0.025;
      if (y < -0.55) return;
      const shade = 0.86 + rand() * 0.32;
      const dry = rand() < 0.14 + dryBias;
      const tint: readonly [number, number, number] = dry
        ? [shade * 1.24, shade * 1.12, shade * 0.8]
        : [shade * 0.94, shade * 1.08, shade * 0.88];
      const farTint: readonly [number, number, number] = dry
        ? [shade * 1.38, shade * 1.22, shade * 0.88]
        : [shade * 0.88, shade * 1.1, shade * 0.82];
      bucket.push({ x, y, z, yaw: rand() * Math.PI * 2, sx, sy, tint, farTint });
    };

    // 1. Lush, dense 2K grass carpet along both curving shoulders, grassy ditch slopes & jungle rim
    for (let z = -42; z <= 118; z += step) {
      const cx = roadCenterX(z);
      const onBridge = z > 37.0 && z < 43.3;

      // Occasional natural low creeping grass tufts along the untrodden road crown between wheel ruts
      if (!onBridge && z > -35 && z < 108 && rand() < (low ? 0.2 : 0.32)) {
        const x = cx + (rand() - 0.5) * 0.5;
        const gz = z + (rand() - 0.5) * step;
        const patch = Math.sin(gz * 0.29 + 1.1) * Math.cos(gz * 0.14 - 0.3);
        if (patch > -0.05) {
          pushClump(lowClumps, x, gz, 0.82 + rand() * 0.32, 0.52 + rand() * 0.26, 0.2);
        }
      }

      for (const side of [-1, 1] as const) {
        // Dense ankle-height creeping turf carpeting the red laterite shoulder (d = 2.72..4.35 m; ~14..22 cm tall)
        const innerCount = low ? 2 : 3;
        for (let k = 0; k < innerCount; k++) {
          const lat = side * (2.72 + rand() * 1.65);
          const x = cx + lat;
          const gz = z + (rand() - 0.5) * step;
          const d = Math.abs(roadOffset(x, gz));
          if (d < 2.7 || (onBridge && d < 4.9)) continue;
          if (!clearPad(x, gz, 0.42) || pathDistance(x, gz, ROAD_PATH) < 0.9) continue;
          const edge = Math.min(1, Math.max(0, (d - 2.7) / 1.55));
          pushClump(
            lowClumps,
            x,
            gz,
            (1.12 + edge * 0.36) * (0.88 + rand() * 0.26),
            (0.74 + edge * 0.32) * (0.84 + rand() * 0.28),
            0.1,
          );
        }

        // Lush natural rural roadside meadow carpeting ditches, banks & forest rim (d = 3.45..10.4 m; ~18..34 cm tall)
        const outerCount = low ? 2 : 4;
        for (let k = 0; k < outerCount; k++) {
          const lat = side * (3.45 + rand() * 6.95);
          const x = cx + lat;
          const gz = z + (rand() - 0.5) * step;
          const d = Math.abs(roadOffset(x, gz));
          if (d < 3.4 || (onBridge && d < 5.0)) continue;
          const padMargin = d < 5.5 ? 0.5 : 0.72;
          if (!clearPad(x, gz, padMargin) || pathDistance(x, gz, ROAD_PATH) < 0.95) continue;
          const bank = Math.min(1, Math.max(0, (d - 3.4) / 2.6));
          const useLow = rand() < 0.52;
          if (useLow) {
            pushClump(
              lowClumps,
              x,
              gz,
              (1.22 + bank * 0.38) * (0.86 + rand() * 0.28),
              (0.84 + bank * 0.3) * (0.84 + rand() * 0.3),
              0.08,
            );
          } else {
            pushClump(
              tallClumps,
              x,
              gz,
              (1.15 + bank * 0.36) * (0.86 + rand() * 0.28),
              (0.74 + bank * 0.34) * (0.84 + rand() * 0.3),
              0,
            );
          }
        }
      }
    }

    // 4. Open hamlet yards, stilt-house edges, shrine clearing & verges between shops (strictly outside interiors!)
    const yardStep = low ? 1.25 : 0.92;
    for (let z = 44; z <= 104; z += yardStep) {
      const cx = roadCenterX(z);
      for (const side of [-1, 1] as const) {
        for (let lat = 4.6; lat <= 16.5; lat += yardStep) {
          const x = cx + side * (lat + (rand() - 0.5) * yardStep * 0.85);
          const gz = z + (rand() - 0.5) * yardStep * 0.85;
          if (!clearPad(x, gz, 0.36)) continue;
          if (rand() > (low ? 0.48 : 0.72)) continue;
          const useLow = rand() < 0.65;
          pushClump(
            useLow ? lowClumps : tallClumps,
            x,
            gz,
            1.15 + rand() * 0.42,
            useLow ? 0.76 + rand() * 0.32 : 0.68 + rand() * 0.34,
            0.08,
          );
        }
      }
    }

    // 2. Natural wild meadow grass framing the dark forest footpath to the pagoda's back gate
    for (let z = -35.5; z <= -4.5; z += step * 0.85) {
      for (let x = -28.0; x <= -8.0; x += step * 0.85) {
        const px = x + (rand() - 0.5) * step * 0.85;
        const pz = z + (rand() - 0.5) * step * 0.85;
        const pd = pathDistance(px, pz, ROAD_PATH);
        if (pd < 0.95 || pd > 4.4) continue;
        if (Math.abs(roadOffset(px, pz)) < 4.5 || !clearPad(px, pz, 0.9)) continue;
        if (rand() > 0.72) continue;
        const bucket = rand() < 0.5 ? lowClumps : tallClumps;
        pushClump(bucket, px, pz, 0.62 + rand() * 0.28, 0.58 + rand() * 0.36);
      }
    }

    // 3. Natural marsh grass / low sedge along the stream gully banks either side of the bridge
    for (let x = -18; x <= 18; x += step * 0.8) {
      if (Math.abs(x) < 4.5) continue;
      for (const sz of [-1, 1] as const) {
        const px = x + (rand() - 0.5) * step;
        const pz = 40.2 + sz * (1.7 + rand() * 3.0);
        if (rand() > 0.82) continue;
        pushClump(tallClumps, px, pz, 0.68 + rand() * 0.28, 0.74 + rand() * 0.42);
      }
    }

    this.count = tallClumps.length + lowClumps.length;

    const farMat = new PBRMaterial("M_ep2_road_grass_far", scene);
    farMat.metallic = 0;
    farMat.roughness = 0.58;
    farMat.albedoColor.set(0.14, 0.2, 0.12);
    farMat.backFaceCulling = false;
    farMat.twoSidedLighting = true;
    farMat.maxSimultaneousLights = 8;
    farMat.environmentIntensity = 0.42;
    farMat.directIntensity = 1.05;
    new FoliageWind(farMat, wind, "grass", true);
    this.materials.push(farMat);

    const scaleVertexData = (vd: ReturnType<typeof grassClumpData>, sx: number, sy: number) => {
      if (vd.positions) {
        for (let i = 0; i < vd.positions.length; i += 3) {
          vd.positions[i] *= sx;
          vd.positions[i + 1] *= sy;
          vd.positions[i + 2] *= sx;
        }
      }
      return vd;
    };
    const farTallShape = scaleVertexData(
      grassClumpData(seededRandom(624802), low ? 10 : 14, 3),
      0.58,
      0.4,
    );
    const farLowShape = scaleVertexData(
      grassClumpData(seededRandom(624803), low ? 8 : 12, 3),
      0.52,
      0.22,
    );

    const buildLayer = (
      tag: string,
      list: Clump[],
      part: Part | null,
      farShape: ReturnType<typeof grassClumpData>,
    ) => {
      if (!list.length) return;
      const hasScan = !!(part?.material instanceof PBRMaterial && part.material.albedoTexture);
      const nearMat = hasScan
        ? makeScannedGrassMaterial(scene, `M_ep2_road_grass_${tag}`, wind, part)
        : farMat;
      if (hasScan) this.materials.push(nearMat);
      const nearShape = hasScan && part ? scannedClumpData(part) : farShape;

      const cells = new Map<string, Clump[]>();
      for (const c of list) {
        const key = `${Math.floor(c.x / CELL)},${Math.floor(c.z / CELL)}`;
        let cell = cells.get(key);
        if (!cell) cells.set(key, (cell = []));
        cell.push(c);
      }

      const m = new Matrix(),
        q = new Quaternion(),
        s = new Vector3(),
        p = new Vector3();

      for (const [key, group] of cells) {
        const matrices = new Float32Array(group.length * 16);
        const colors = new Float32Array(group.length * 4);
        const farColors = new Float32Array(group.length * 4);
        let minX = Infinity,
          minY = Infinity,
          minZ = Infinity;
        let maxX = -Infinity,
          maxY = -Infinity,
          maxZ = -Infinity;

        for (let i = 0; i < group.length; i++) {
          const c = group[i];
          Quaternion.RotationYawPitchRollToRef(c.yaw, 0, 0, q);
          s.set(c.sx, c.sy, c.sx);
          p.set(c.x, c.y, c.z);
          Matrix.ComposeToRef(s, q, p, m);
          m.copyToArray(matrices, i * 16);
          colors[i * 4] = hasScan ? c.tint[0] : c.farTint[0];
          colors[i * 4 + 1] = hasScan ? c.tint[1] : c.farTint[1];
          colors[i * 4 + 2] = hasScan ? c.tint[2] : c.farTint[2];
          colors[i * 4 + 3] = 1;
          farColors[i * 4] = c.farTint[0];
          farColors[i * 4 + 1] = c.farTint[1];
          farColors[i * 4 + 2] = c.farTint[2];
          farColors[i * 4 + 3] = 1;
          if (c.x - 0.6 < minX) minX = c.x - 0.6;
          if (c.x + 0.6 > maxX) maxX = c.x + 0.6;
          if (c.y < minY) minY = c.y;
          if (c.y + c.sy * 1.1 > maxY) maxY = c.y + c.sy * 1.1;
          if (c.z - 0.6 < minZ) minZ = c.z - 0.6;
          if (c.z + 0.6 > maxZ) maxZ = c.z + 0.6;
        }

        const bounds = new BoundingInfo(
          new Vector3(minX, minY, minZ),
          new Vector3(maxX, maxY, maxZ),
        );
        const mesh = new Mesh(`ep2_road_grass_${tag}_${key}`, scene);
        nearShape.applyToMesh(mesh, false);
        mesh.material = nearMat;
        mesh.isPickable = false;
        mesh.receiveShadows = true;
        mesh.thinInstanceSetBuffer("matrix", matrices, 16, true);
        mesh.thinInstanceSetBuffer("color", colors, 4, true);
        mesh.setBoundingInfo(bounds);
        mesh.doNotSyncBoundingInfo = true;
        mesh.freezeWorldMatrix();
        this.meshes.push(mesh);

        if (hasScan) {
          const lod = new Mesh(`ep2_road_grass_${tag}_far_${key}`, scene);
          farShape.applyToMesh(lod, false);
          lod.material = farMat;
          lod.isPickable = false;
          lod.receiveShadows = false;
          lod.thinInstanceSetBuffer("matrix", matrices, 16, true);
          lod.thinInstanceSetBuffer("color", farColors, 4, true);
          lod.setBoundingInfo(
            new BoundingInfo(new Vector3(minX, minY, minZ), new Vector3(maxX, maxY, maxZ)),
          );
          lod.doNotSyncBoundingInfo = true;
          lod.freezeWorldMatrix();
          lod.setEnabled(false);
          this.farMeshes.set(mesh, lod);
        }
      }
    };

    buildLayer("tall", tallClumps, templates.tall, farTallShape);
    buildLayer("low", lowClumps, templates.low ?? templates.tall, farLowShape);

    if (import.meta.env.DEV)
      console.info(
        `[RoadGrass] ${this.count} clumps (${tallClumps.length} tall + ${lowClumps.length} low, 2K scan: ${!!templates.tall}/${!!templates.low}) in ${this.meshes.length} cells`,
      );
  }

  update(dt: number, x: number, z: number): void {
    this.nextCull -= dt;
    if (this.nextCull > 0) return;
    this.nextCull = 0.2;
    const farDist = this.range + CELL * 0.7;
    const nearDist = NEAR + CELL * 0.7;
    for (const mesh of this.meshes) {
      const c = mesh.getBoundingInfo().boundingBox.centerWorld;
      const d = Math.hypot(c.x - x, c.z - z);
      const lod = this.farMeshes.get(mesh);
      const shown = d <= farDist;
      const scanned = shown && (!lod || d <= nearDist);
      if (scanned !== mesh.isEnabled()) mesh.setEnabled(scanned);
      const blades = shown && !scanned;
      if (lod && blades !== lod.isEnabled()) lod.setEnabled(blades);
    }
  }

  dispose(): void {
    for (const mesh of this.meshes) mesh.dispose();
    for (const lod of this.farMeshes.values()) lod.dispose();
    for (const mat of this.materials) mat.dispose();
  }
}
