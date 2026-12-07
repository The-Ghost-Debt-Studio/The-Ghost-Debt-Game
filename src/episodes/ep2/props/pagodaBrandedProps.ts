import type { Scene } from "@babylonjs/core/scene";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Ray } from "@babylonjs/core/Culling/ray";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import "@babylonjs/core/Culling/ray";
import {
  Ep1BrandLibrary,
  addBrandedBottleProp,
  addBrandedBoxProp,
  addFlatPrintedProp,
  type PropBuilderContext,
} from "@/episodes/ep1/village/VillageBrandLibrary";

/**
 * The height of the first solid surface under (x, z), searched down from `fromY`, or null
 * if nothing is there (then the prop is not placed at all, rather than left floating).
 * Colliders, the props added here and hidden meshes are ignored.
 */
export function surfaceBelow(
  scene: Scene,
  x: number,
  z: number,
  fromY: number,
  ignore: ReadonlySet<Mesh>,
  reach = 2.5,
): number | null {
  const ray = new Ray(new Vector3(x, fromY, z), new Vector3(0, -1, 0), reach);
  const hit = scene.pickWithRay(
    ray,
    (mesh) =>
      mesh.isEnabled() &&
      mesh.isVisible &&
      mesh.getTotalVertices() > 0 &&
      !mesh.name.startsWith("col_") &&
      !ignore.has(mesh as Mesh) &&
      (mesh.material?.alpha ?? 1) > 0.5,
  );
  return hit?.hit && hit.pickedPoint ? hit.pickedPoint.y : null;
}

export type Placement =
  | {
      kind: "box";
      name: string;
      brand: Parameters<typeof addBrandedBoxProp>[1]["brand"];
      bodyHex: string;
      size: [number, number, number];
      at: [number, number];
      rotY?: number;
      topBrand?: Parameters<typeof addBrandedBoxProp>[1]["brand"];
    }
  | {
      kind: "flat";
      name: string;
      brand: Parameters<typeof addFlatPrintedProp>[1]["brand"];
      edgeHex: string;
      size: [number, number, number];
      at: [number, number];
      rotY?: number;
    }
  | {
      kind: "bottle";
      name: string;
      brand: Parameters<typeof addBrandedBottleProp>[1]["brand"];
      bodyHex: string;
      capHex: string;
      radius: number;
      height: number;
      neck?: number;
      metal?: number;
      alpha?: number;
      lid?: Parameters<typeof addBrandedBottleProp>[1]["brand"];
      at: [number, number];
      rotY?: number;
    };

/**
 * Sophal's kuti as a monk of the 1990s actually kept it: the everyday things the village
 * brings him, all real brands sold in Cambodian markets then: a Caltex kerosene tin and a
 * Khmer box of matches by the lamp, Tiger Balm, Panadol and Nin Jiom for an old man's chest,
 * a Milo tin reused for sugar, Jasmine tea, a mosquito-coil box, Colgate and Lux soap by the
 * water jar, and the Rasmei Kampuchea newspaper the achar leaves for him.
 * (Runtime X east / Z south; the kuti is centred at x −18, z 12.)
 */
const KUTI: Placement[] = [
  // The supply table (x −16, z 14), beside the tray of thread and oil.
  {
    kind: "bottle",
    name: "kuti_caltex_tin",
    brand: "caltex_kerosene",
    bodyHex: "#9c2a1e",
    capHex: "#c8b88a",
    radius: 0.058,
    height: 0.17,
    neck: 0.02,
    metal: 0.72,
    at: [-15.72, 14.17],
    rotY: 2.6,
  },
  {
    kind: "box",
    name: "kuti_matchbox_spare",
    brand: "matchbox_label",
    bodyHex: "#d8c7a0",
    size: [0.052, 0.016, 0.036],
    at: [-16.3, 13.8],
    rotY: 0.4,
    topBrand: "matchbox_label",
  },
  {
    kind: "box",
    name: "kuti_mosquito_coils",
    brand: "mosquito_coil_box",
    bodyHex: "#2f6a3a",
    size: [0.14, 0.035, 0.14],
    at: [-15.68, 13.78],
    rotY: -0.25,
    topBrand: "mosquito_coil_box",
  },
  // The lore table (x −20, z 14): an old man's medicines beside the letter.
  {
    kind: "bottle",
    name: "kuti_tiger_balm",
    brand: "tiger_balm_label",
    bodyHex: "#cfa64a",
    capHex: "#c7a24a",
    radius: 0.021,
    height: 0.018,
    metal: 0.6,
    lid: "tiger_balm_label",
    at: [-20.3, 13.76],
  },
  {
    kind: "box",
    name: "kuti_panadol",
    brand: "panadol_box",
    bodyHex: "#e8e6e2",
    size: [0.095, 0.022, 0.05],
    at: [-19.72, 13.74],
    rotY: 1.2,
    topBrand: "panadol_box",
  },
  {
    kind: "bottle",
    name: "kuti_nin_jiom",
    brand: "nin_jiom_bottle",
    bodyHex: "#3a1c10",
    capHex: "#d8d2c4",
    radius: 0.028,
    height: 0.1,
    neck: 0.028,
    alpha: 0.86,
    at: [-20.33, 14.3],
    rotY: 0.8,
  },
  // By the sleeping mat (x −20.5, z 10.5): the evening's tea things and the newspaper.
  {
    kind: "bottle",
    name: "kuti_milo_sugar_tin",
    brand: "milo_tin_label",
    bodyHex: "#1f6b34",
    capHex: "#b9b7b0",
    radius: 0.052,
    height: 0.14,
    metal: 0.8,
    at: [-19.55, 9.35],
    rotY: 1.9,
  },
  {
    kind: "bottle",
    name: "kuti_jasmine_tea",
    brand: "jasmine_tea_tin",
    bodyHex: "#a5352a",
    capHex: "#c9a541",
    radius: 0.04,
    height: 0.11,
    metal: 0.75,
    at: [-19.38, 9.55],
    rotY: -0.6,
  },
  {
    kind: "flat",
    name: "kuti_rasmei_newspaper",
    brand: "rasmei_newspaper",
    edgeHex: "#d9d3c3",
    size: [0.3, 0.006, 0.42],
    at: [-19.9, 10.9],
    rotY: 0.3,
  },
  // At the water jar: soap and toothpaste for the morning.
  {
    kind: "box",
    name: "kuti_lux_soap",
    brand: "lux_soap",
    bodyHex: "#e7c9d4",
    size: [0.09, 0.03, 0.058],
    at: [-15.55, 9.6],
    rotY: 0.2,
    topBrand: "lux_soap",
  },
  {
    kind: "box",
    name: "kuti_colgate",
    brand: "colgate_tube",
    bodyHex: "#c8272b",
    size: [0.16, 0.035, 0.035],
    at: [-15.38, 9.74],
    rotY: -0.5,
    topBrand: "colgate_tube",
  },
];

export interface BrandedPropsResult {
  placed: number;
  skipped: string[];
  dispose(): void;
}

/** Sets down each branded prop on whatever surface is under it; anything unsupported is skipped. */
export function placeBrandedProps(
  scene: Scene,
  prefix: string,
  placements: readonly Placement[],
  fromY: number,
): BrandedPropsResult {
  const lib = new Ep1BrandLibrary(scene, prefix);
  const root = new TransformNode(prefix + "_root", scene);
  const meshes: Mesh[] = [];
  const ctx: PropBuilderContext = { scene, lib, parent: root, meshes };
  const ignore = new Set<Mesh>();
  const skipped: string[] = [];
  for (const mesh of scene.meshes) mesh.computeWorldMatrix(true);
  let placed = 0;
  for (const p of placements) {
    const [x, z] = p.at;
    const y = surfaceBelow(scene, x, z, fromY, ignore);
    if (y === null) {
      skipped.push(p.name);
      continue;
    }
    const before = meshes.length;
    if (p.kind === "box")
      addBrandedBoxProp(ctx, {
        name: p.name,
        brand: p.brand,
        bodyHex: p.bodyHex,
        width: p.size[0],
        height: p.size[1],
        depth: p.size[2],
        x,
        y,
        z,
        rotY: p.rotY,
        topBrand: p.topBrand,
        sides: "allVertical",
      });
    else if (p.kind === "flat")
      addFlatPrintedProp(ctx, {
        name: p.name,
        brand: p.brand,
        edgeHex: p.edgeHex,
        width: p.size[0],
        thickness: p.size[1],
        depth: p.size[2],
        x,
        y,
        z,
        rotY: p.rotY,
      });
    else
      addBrandedBottleProp(ctx, {
        name: p.name,
        brand: p.brand,
        bodyHex: p.bodyHex,
        capHex: p.capHex,
        radius: p.radius,
        bodyHeight: p.height,
        neckHeight: p.neck,
        x,
        y,
        z,
        rotY: p.rotY,
        bodyMetallic: p.metal,
        bodyAlpha: p.alpha,
        capMetallic: p.metal ? 0.7 : undefined,
        lidBrand: p.lid,
      });
    for (let i = before; i < meshes.length; i++) ignore.add(meshes[i]);
    placed++;
  }
  for (const mesh of meshes) mesh.freezeWorldMatrix();
  if (skipped.length) console.info(`[${prefix}] no surface under: ${skipped.join(", ")}`);
  return {
    placed,
    skipped,
    dispose: () => {
      root.dispose(false, false);
      lib.dispose();
    },
  };
}

export function addPagodaBrandedProps(scene: Scene): BrandedPropsResult {
  // From below the kuti's roof, so the ray lands on tables, shelves and the floor.
  return placeBrandedProps(scene, "ep2_kuti_brand", KUTI, 1.5);
}
