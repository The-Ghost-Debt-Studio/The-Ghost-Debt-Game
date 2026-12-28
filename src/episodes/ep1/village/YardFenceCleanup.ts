import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { Material } from "@babylonjs/core/Materials/material";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Node } from "@babylonjs/core/node";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";

/** One straight continuous fence run in Babylon world coordinates (m). */
export interface FenceRun {
  readonly id: string;
  /** Axis the fence runs along (`x` = east-west, `z` = north-south). */
  readonly axis: "x" | "z";
  /** Fixed coordinate along the perpendicular axis (`z` when `axis === "x"`, `x` when `axis === "z"`). */
  readonly line: number;
  /** Minimum coordinate along `axis`. */
  readonly min: number;
  /** Maximum coordinate along `axis`. */
  readonly max: number;
  /**
   * Outward normal sign away from the enclosed house yard (+1 or -1 on the perpendicular axis).
   * Used when pushing straddling foliage cleanly away from the yard side.
   */
  readonly outward: -1 | 1;
  /**
   * Exact perpendicular offset (m) where `compound._boards` nails vertical planks to the rails
   * (`0.07 + 0.0175 + thick/2 - 0.002 ≈ 0.096 m` along Blender `(-along.y, along.x)` mirrored to Babylon).
   */
  readonly boardOffset: number;
  /** Whether bare rail bays along this run should be repaired with matching vertical planks. */
  readonly repairBoards: boolean;
}

/**
 * The 9 house yard fence runs (`tools/areas/farmstead.py` YARD + YARD_GAPS, mirrored to Babylon)
 * plus the adjacent barn & kitchen yard fences so foliage poking through nearby house fences is
 * also cleared in one pass.
 */
export const HOUSE_YARD_FENCE_RUNS: readonly FenceRun[] = [
  // South yard fence (z = -3.0, yard gate opening at x ∈ [-1.9, 1.9])
  {
    id: "yard_s0",
    axis: "x",
    line: -3.0,
    min: 1.9,
    max: 12.5,
    outward: 1,
    boardOffset: -0.096,
    repairBoards: true,
  },
  {
    id: "yard_s1",
    axis: "x",
    line: -3.0,
    min: -12.5,
    max: -1.9,
    outward: 1,
    boardOffset: -0.096,
    repairBoards: true,
  },
  // East yard fence (x = -12.5, gaps at z ∈ [-13.3, -11.1] and [-39.5, -37.2])
  {
    id: "yard_e0",
    axis: "z",
    line: -12.5,
    min: -11.1,
    max: -3.0,
    outward: -1,
    boardOffset: 0.096,
    repairBoards: true,
  },
  {
    id: "yard_e1",
    axis: "z",
    line: -12.5,
    min: -37.2,
    max: -13.3,
    outward: -1,
    boardOffset: 0.096,
    repairBoards: true,
  },
  // North yard fence (z = -39.5, gap at x ∈ [-2.5, -0.1])
  {
    id: "yard_n0",
    axis: "x",
    line: -39.5,
    min: -0.1,
    max: 12.5,
    outward: -1,
    boardOffset: -0.096,
    repairBoards: true,
  },
  {
    id: "yard_n1",
    axis: "x",
    line: -39.5,
    min: -12.5,
    max: -2.5,
    outward: -1,
    boardOffset: -0.096,
    repairBoards: true,
  },
  // West yard fence (x = +12.5, gaps at z ∈ [-8.4, -6.2] and [-37.6, -35.4])
  {
    id: "yard_w0",
    axis: "z",
    line: 12.5,
    min: -6.2,
    max: -3.0,
    outward: 1,
    boardOffset: 0.096,
    repairBoards: true,
  },
  {
    id: "yard_w1",
    axis: "z",
    line: 12.5,
    min: -35.4,
    max: -8.4,
    outward: 1,
    boardOffset: 0.096,
    repairBoards: true,
  },
  {
    id: "yard_w2",
    axis: "z",
    line: 12.5,
    min: -39.5,
    max: -37.6,
    outward: 1,
    boardOffset: 0.096,
    repairBoards: true,
  },
  // Adjacent barn & kitchen enclosure fences (clear foliage intrusion only; boards already dense)
  {
    id: "barn_w",
    axis: "z",
    line: -16.5,
    min: -36.0,
    max: -9.0,
    outward: -1,
    boardOffset: 0.096,
    repairBoards: false,
  },
  {
    id: "barn_n",
    axis: "x",
    line: -36.0,
    min: -35.0,
    max: -16.5,
    outward: -1,
    boardOffset: -0.096,
    repairBoards: false,
  },
  {
    id: "barn_s",
    axis: "x",
    line: -9.0,
    min: -35.0,
    max: -16.5,
    outward: 1,
    boardOffset: -0.096,
    repairBoards: false,
  },
  {
    id: "kitchen_w",
    axis: "z",
    line: 33.5,
    min: -33.0,
    max: -6.0,
    outward: 1,
    boardOffset: 0.096,
    repairBoards: false,
  },
];

export interface UncoveredSpan {
  readonly start: number;
  readonly end: number;
}

/**
 * Given a sorted or unsorted list of along-run positions where vertical fence boards already exist,
 * finds every bare bay or wide gap (`>= minGapWidth`) inside `[runMin + edgeMargin, runMax - edgeMargin]`.
 */
export function findUncoveredFenceSpans(
  runMin: number,
  runMax: number,
  coveredAlong: readonly number[],
  options: { binSize?: number; minGapWidth?: number; edgeMargin?: number } = {},
): UncoveredSpan[] {
  const binSize = options.binSize ?? 0.1;
  const minGapWidth = options.minGapWidth ?? 0.24;
  const edgeMargin = options.edgeMargin ?? 0.08;
  const lo = runMin + edgeMargin;
  const hi = runMax - edgeMargin;
  if (hi - lo < minGapWidth) return [];

  const count = Math.max(1, Math.ceil((hi - lo) / binSize));
  const covered = new Uint8Array(count);
  for (const pos of coveredAlong) {
    const idx = Math.floor((pos - lo) / binSize);
    if (idx >= 0 && idx < count) covered[idx] = 1;
    // Mark immediate neighbor bin for board edges straddling a bin boundary (board width ~12-20cm)
    if (idx - 1 >= 0 && idx - 1 < count && pos - lo - idx * binSize < 0.03) covered[idx - 1] = 1;
    if (idx + 1 >= 0 && idx + 1 < count && (idx + 1) * binSize - (pos - lo) < 0.03)
      covered[idx + 1] = 1;
  }

  const spans: UncoveredSpan[] = [];
  let gapStart = -1;
  for (let i = 0; i <= count; i++) {
    const empty = i < count && covered[i] === 0;
    if (empty && gapStart < 0) {
      gapStart = i;
    } else if (!empty && gapStart >= 0) {
      const start = lo + gapStart * binSize;
      const end = Math.min(hi, lo + i * binSize);
      if (end - start >= minGapWidth) {
        spans.push({ start, end });
      }
      gapStart = -1;
    }
  }
  return spans;
}

export interface LowFootprint {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  centerX: number;
  centerZ: number;
}

/**
 * Computes the minimal XZ displacement `(dx, dz)` required to clear a plant's low-height foliage
 * footprint (`y <= ground + 2.35 m`) from every intersecting fence run with `clearance` metres
 * to spare. Runs two passes so corner plants touching perpendicular fence runs resolve cleanly.
 */
export function computeFoliageClearanceShift(
  footprint: LowFootprint,
  runs: readonly FenceRun[],
  clearance = 0.36,
  maxShift = 3.6,
): { dx: number; dz: number } {
  let dx = 0;
  let dz = 0;
  const fenceHalfThick = 0.12;

  for (let pass = 0; pass < 2; pass++) {
    for (const run of runs) {
      const minX = footprint.minX + dx;
      const maxX = footprint.maxX + dx;
      const minZ = footprint.minZ + dz;
      const maxZ = footprint.maxZ + dz;
      const cx = footprint.centerX + dx;
      const cz = footprint.centerZ + dz;

      const alongMin = run.axis === "x" ? minX : minZ;
      const alongMax = run.axis === "x" ? maxX : maxZ;
      const perpMin = run.axis === "x" ? minZ : minX;
      const perpMax = run.axis === "x" ? maxZ : maxX;
      const perpCenter = run.axis === "x" ? cz : cx;

      // Must overlap along the fence segment itself (with small end margin for corner fronds)
      if (alongMax < run.min - 0.12 || alongMin > run.max + 0.12) continue;

      const planeMin = run.line - fenceHalfThick;
      const planeMax = run.line + fenceHalfThick;
      // Only move plants whose low foliage actually reaches into or crosses the fence plane
      if (perpMax <= planeMin || perpMin >= planeMax) continue;

      // Choose which side to push to: stay on the plant's side if clearly away from the fence,
      // otherwise push outward away from the enclosed house yard so fronds never enter the yard.
      const distFromLine = perpCenter - run.line;
      const dir: -1 | 1 =
        Math.abs(distFromLine) >= 0.65 ? (distFromLine >= 0 ? 1 : -1) : run.outward;

      const targetGap = fenceHalfThick + clearance;
      const delta = dir > 0 ? run.line + targetGap - perpMin : run.line - targetGap - perpMax;

      if (dir > 0 && delta > 0) {
        if (run.axis === "x") dz += delta;
        else dx += delta;
      } else if (dir < 0 && delta < 0) {
        if (run.axis === "x") dz += delta;
        else dx += delta;
      }
    }
  }

  const mag = Math.hypot(dx, dz);
  if (mag > maxShift) {
    const k = maxShift / mag;
    dx *= k;
    dz *= k;
  }
  return { dx, dz };
}

/** Movable ground/mid-story foliage nodes around the yard fences (excludes giant canopy trees). */
const MOVABLE_FLORA_NAME =
  /^(banana_|fs_banana_|fs_grove_banana_|prop_pachira_|pachira_|fern_|shrub_|grass_|anthurium_|calathea_|nettle_|periwinkle_|vroad_banana_)/i;

const MOVABLE_FLORA_MAT =
  /banana|pachira|fern|shrub|anthurium|calathea|nettle|periwinkle|flora_banana/i;

const CANOPY_GIANT =
  /^(tree_|banyan|fs_grove_forest_tree|palm_|coco_|vroad_sugar_palm|vroad_jungle_palm|fs_field_palm|fs_grove_sugar_palm)/i;

function placedRoot(node: Node): Node {
  let n = node;
  while (n.parent && n.parent.name !== "__root__") n = n.parent;
  return n;
}

function isMovableFloraGroup(rootName: string, meshes: readonly AbstractMesh[]): boolean {
  if (CANOPY_GIANT.test(rootName)) return false;
  if (MOVABLE_FLORA_NAME.test(rootName)) return true;
  if (meshes.some((m) => CANOPY_GIANT.test(m.name))) return false;
  let maxTop = -Infinity;
  let minBot = Infinity;
  let anyFloraMat = false;
  for (const m of meshes) {
    if (MOVABLE_FLORA_NAME.test(m.name)) return true;
    const matName = m.material?.name ?? "";
    if (MOVABLE_FLORA_MAT.test(matName)) anyFloraMat = true;
    const bb = m.getBoundingInfo().boundingBox;
    minBot = Math.min(minBot, bb.minimumWorld.y);
    maxTop = Math.max(maxTop, bb.maximumWorld.y);
  }
  return anyFloraMat && maxTop - minBot < 6.8;
}

export interface YardFenceCleanupStats {
  readonly filledSpans: number;
  readonly addedBoards: number;
  readonly movedPlants: number;
}

/**
 * Runtime cleanup around the main house's yard fence (runs inside ActOne's `beforeBatch` BEFORE
 * static batching, collider capture, and plant height baking):
 * 1. Scans every `fs_yard_fence` run and fills every bare rail bay / wide missing-board gap with
 *    matching weathered hand-sawn vertical boards nailed flush to the rails.
 * 2. Scans every movable plant/banana/pachira/shrub/fern whose low-height foliage (`y <= ground + 2.35 m`)
 *    clips through any house yard (or adjacent barn/kitchen) fence and cleanly shifts the entire
 *    plant root away from the fence plane, re-grounded on the terrain.
 */
export function cleanupYardFence(
  scene: Scene,
  container: AssetContainer,
  terrainAt: (x: number, z: number) => number,
): YardFenceCleanupStats {
  const stats = { filledSpans: 0, addedBoards: 0, movedPlants: 0 };

  // ------------------------------------------------------------------ 1. Fill bare yard fence bays
  const fenceBoardMeshes: AbstractMesh[] = [];
  let boardMatPlanks: Material | null = null;
  let boardMatBoards: Material | null = null;

  for (const mesh of container.meshes) {
    if (!(mesh instanceof AbstractMesh) || mesh.getTotalVertices() === 0) continue;
    const matName = mesh.material?.name ?? "";
    if (!mesh.name.startsWith("fs_yard_fence")) continue;
    // Exclude structural posts (`rk_hewn` / `rk_bark`) so only plank/board meshes are scanned
    if (/rk_(hewn|bark)/.test(mesh.name) || /rk_(hewn|bark)/.test(matName)) continue;
    mesh.computeWorldMatrix(true);
    fenceBoardMeshes.push(mesh);
    if (
      !boardMatPlanks &&
      (/planks|fence_wood/.test(matName) || /planks|fence_wood/.test(mesh.name))
    ) {
      boardMatPlanks = mesh.material;
    }
    if (!boardMatBoards && (/boards/.test(matName) || /boards/.test(mesh.name))) {
      boardMatBoards = mesh.material;
    }
  }

  const fillMaterial = boardMatPlanks ?? boardMatBoards ?? fenceBoardMeshes[0]?.material ?? null;

  if (fillMaterial && fenceBoardMeshes.length > 0) {
    const coverageByRun = new Map<string, number[]>();
    for (const run of HOUSE_YARD_FENCE_RUNS) {
      if (run.repairBoards) coverageByRun.set(run.id, []);
    }

    const wp = new Vector3();
    for (const mesh of fenceBoardMeshes) {
      const pos = mesh.getVerticesData("position");
      if (!pos) continue;
      const world = mesh.getWorldMatrix();
      for (let i = 0; i < pos.length; i += 3) {
        Vector3.TransformCoordinatesFromFloatsToRef(pos[i], pos[i + 1], pos[i + 2], world, wp);
        const gy = terrainAt(wp.x, wp.z);
        // Horizontal rails live below relY = 1.06 m; vertical board tops sit in relY >= 1.08 m.
        if (wp.y - gy < 1.08) continue;
        for (const run of HOUSE_YARD_FENCE_RUNS) {
          if (!run.repairBoards) continue;
          const along = run.axis === "x" ? wp.x : wp.z;
          const perp = run.axis === "x" ? wp.z : wp.x;
          if (along < run.min - 0.08 || along > run.max + 0.08) continue;
          if (Math.abs(perp - (run.line + run.boardOffset)) > 0.08) continue;
          coverageByRun.get(run.id)!.push(along);
        }
      }
    }

    const rng = seededRandom(330719);
    const createdPlanks: Mesh[] = [];
    const fenceHeight = 1.35;

    for (const run of HOUSE_YARD_FENCE_RUNS) {
      if (!run.repairBoards) continue;
      const spans = findUncoveredFenceSpans(run.min, run.max, coverageByRun.get(run.id) ?? [], {
        binSize: 0.1,
        minGapWidth: 0.24,
        edgeMargin: 0.06,
      });
      for (const span of spans) {
        stats.filledSpans++;
        let t = span.start;
        while (t < span.end - 0.04) {
          const remaining = span.end - t;
          const w = Math.min(remaining, 0.125 + rng() * 0.065);
          if (w < 0.06) break;
          const mid = t + w * 0.5;
          t += w + 0.008 + rng() * 0.018;

          const thick = 0.02 + rng() * 0.006;
          const bx = run.axis === "x" ? mid : run.line + run.boardOffset;
          const bz = run.axis === "x" ? run.line + run.boardOffset : mid;
          const gy = terrainAt(bx, bz);
          const bottom = gy - 0.05;
          const h = 0.05 + fenceHeight * (0.87 + rng() * 0.11);

          const plank = CreateBox(
            `fs_yard_fence_fill_${stats.addedBoards}`,
            {
              width: run.axis === "x" ? w : thick,
              height: h,
              depth: run.axis === "x" ? thick : w,
            },
            scene,
          );
          plank.position.set(bx, bottom + h * 0.5, bz);
          // Slight natural hand-nailed lean & twist matching compound._boards
          const tiltAlong = (rng() - 0.5) * 0.04;
          const tiltPerp = (rng() - 0.5) * 0.024;
          if (run.axis === "x") {
            plank.rotation.set(tiltPerp, (rng() - 0.5) * 0.03, tiltAlong);
          } else {
            plank.rotation.set(tiltAlong, (rng() - 0.5) * 0.03, tiltPerp);
          }
          plank.material = fillMaterial;
          plank.receiveShadows = true;
          plank.isPickable = false;
          plank.computeWorldMatrix(true);
          createdPlanks.push(plank);
          stats.addedBoards++;
        }
      }
    }

    if (createdPlanks.length > 0) {
      const merged = Mesh.MergeMeshes(createdPlanks, true, true, undefined, false, false);
      if (merged) {
        merged.name = "fs_yard_fence_repaired_boards";
        merged.material = fillMaterial;
        merged.receiveShadows = true;
        merged.isPickable = false;
        container.meshes.push(merged);
      }
    }
  }

  // ------------------------------------------------------------------ 2. Push clipping foliage away
  const groups = new Map<Node, AbstractMesh[]>();
  for (const mesh of container.meshes) {
    if (!(mesh instanceof AbstractMesh) || mesh.getTotalVertices() === 0) continue;
    if (mesh.name.startsWith("col_") || mesh.name.startsWith("fs_yard_fence")) continue;
    mesh.computeWorldMatrix(true);
    const root = placedRoot(mesh);
    let list = groups.get(root);
    if (!list) groups.set(root, (list = []));
    list.push(mesh);
  }

  const v = new Vector3();
  for (const [root, meshes] of groups) {
    if (!isMovableFloraGroup(root.name, meshes)) continue;

    // Quick coarse AABB rejection against yard/barn/kitchen fence neighborhood
    let coarseMinX = Infinity,
      coarseMaxX = -Infinity,
      coarseMinZ = Infinity,
      coarseMaxZ = -Infinity;
    for (const m of meshes) {
      const bb = m.getBoundingInfo().boundingBox;
      coarseMinX = Math.min(coarseMinX, bb.minimumWorld.x);
      coarseMaxX = Math.max(coarseMaxX, bb.maximumWorld.x);
      coarseMinZ = Math.min(coarseMinZ, bb.minimumWorld.z);
      coarseMaxZ = Math.max(coarseMaxZ, bb.maximumWorld.z);
    }
    const nearAnyRun = HOUSE_YARD_FENCE_RUNS.some((run) => {
      const alongMin = run.axis === "x" ? coarseMinX : coarseMinZ;
      const alongMax = run.axis === "x" ? coarseMaxX : coarseMaxZ;
      const perpMin = run.axis === "x" ? coarseMinZ : coarseMinX;
      const perpMax = run.axis === "x" ? coarseMaxZ : coarseMaxX;
      return (
        alongMax >= run.min - 0.2 &&
        alongMin <= run.max + 0.2 &&
        perpMax >= run.line - 0.25 &&
        perpMin <= run.line + 0.25
      );
    });
    if (!nearAnyRun) continue;

    // Measure exact low-height foliage vertices (`y <= ground + 2.35 m`) so tall overhanging crowns
    // well above the 1.35 m fence don't trigger unnecessary shifts.
    const cx = (coarseMinX + coarseMaxX) * 0.5;
    const cz = (coarseMinZ + coarseMaxZ) * 0.5;
    const groundY = terrainAt(cx, cz);
    const maxFenceCheckY = groundY + 2.35;

    let minX = Infinity,
      maxX = -Infinity,
      minZ = Infinity,
      maxZ = -Infinity;
    for (const m of meshes) {
      const pos = m.getVerticesData("position");
      if (!pos) continue;
      const world = m.getWorldMatrix();
      for (let i = 0; i < pos.length; i += 3) {
        Vector3.TransformCoordinatesFromFloatsToRef(pos[i], pos[i + 1], pos[i + 2], world, v);
        if (v.y > maxFenceCheckY) continue;
        if (v.x < minX) minX = v.x;
        if (v.x > maxX) maxX = v.x;
        if (v.z < minZ) minZ = v.z;
        if (v.z > maxZ) maxZ = v.z;
      }
    }
    if (!Number.isFinite(minX)) continue;

    const shift = computeFoliageClearanceShift(
      { minX, maxX, minZ, maxZ, centerX: cx, centerZ: cz },
      HOUSE_YARD_FENCE_RUNS,
      0.38,
    );
    if (Math.abs(shift.dx) < 1e-3 && Math.abs(shift.dz) < 1e-3) continue;

    const dy = terrainAt(cx + shift.dx, cz + shift.dz) - groundY;
    const delta = new Vector3(shift.dx, dy, shift.dz);

    if ("getAbsolutePosition" in root && "setAbsolutePosition" in root) {
      const tn = root as AbstractMesh;
      const abs = tn.getAbsolutePosition().clone();
      tn.setAbsolutePosition(abs.add(delta));
      tn.computeWorldMatrix(true);
    } else {
      const mDelta = Matrix.Translation(delta.x, delta.y, delta.z);
      for (const m of meshes) {
        m.setAbsolutePosition(m.getAbsolutePosition().add(delta));
        void mDelta;
      }
    }
    for (const m of meshes) {
      m.computeWorldMatrix(true);
      m.refreshBoundingInfo({});
    }
    stats.movedPlants++;
  }

  if (stats.addedBoards > 0 || stats.movedPlants > 0) {
    console.info(
      `[YardFenceCleanup] filled ${stats.filledSpans} bare fence spans (${stats.addedBoards} boards) and cleared ${stats.movedPlants} clipping plants`,
    );
  }
  return stats;
}
