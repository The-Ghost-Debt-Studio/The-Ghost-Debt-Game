import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Material } from "@babylonjs/core/Materials/material";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Node } from "@babylonjs/core/node";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";
import { farTreeCardMaterial } from "@/render/farTreeCards";
import {
  capturePlant,
  plantCopies,
  type PlantCopy,
  type PlantTemplate,
} from "@/render/plantCopies";
import { footOf } from "@/render/plantHeights";
import {
  TAXI_FOREST_START,
  TAXI_GROUND_DROP,
  TAXI_PADDY_END,
  TAXI_PADDY_WATER,
  taxiRoadHeading,
  taxiRoadPoint,
  taxiRoadX,
} from "./taxiMotion";

export type TaxiPlantKind =
  | "tree"
  | "treeFar"
  | "banyan"
  | "palm"
  | "palmFar"
  | "banana"
  | "bananaFar"
  | "fernA"
  | "fernB"
  | "fernC"
  | "fernD"
  | "anthurium"
  | "calathea"
  | "grass";

/**
 * The village forest's own plants, by their nodes in the village file: the scans its border is
 * grown from (act1/ForestBorder.ts), near and lighter far versions, and the undergrowth of its
 * road. `flex` is how readily each bends, as the village has it.
 */
const PLANTS: Record<TaxiPlantKind, { node: string; flex: number }> = {
  tree: { node: "tpl_forest_tree_gn_lod1", flex: 0.85 },
  treeFar: { node: "tpl_forest_tree_gn_lod2", flex: 0.85 },
  banyan: { node: "tpl_forest_banyan_lod2", flex: 0.7 },
  palm: { node: "tpl_sugar_palm_lod1", flex: 0.75 },
  palmFar: { node: "tpl_sugar_palm_lod2", flex: 0.75 },
  banana: { node: "tpl_banana_clump_lod1", flex: 1.1 },
  bananaFar: { node: "tpl_banana_clump_lod2", flex: 1.1 },
  fernA: { node: "vroad_fern_02_a_n", flex: 1.5 },
  fernB: { node: "vroad_fern_02_b_n", flex: 1.5 },
  fernC: { node: "vroad_fern_02_c_n", flex: 1.5 },
  fernD: { node: "vroad_fern_02_d_n", flex: 1.5 },
  anthurium: { node: "anthurium_botany_01_c_n.006", flex: 1.4 },
  calathea: { node: "calathea_orbifolia_01_c_n.007", flex: 1.5 },
  grass: { node: "tpl_grass_clump", flex: 1 },
};
const FAR_CARDS = "tpl_far_cards";
/** The village's rice field, taken for its materials: ripe rice, dried mud and banks (taxiPaddies.ts). */
const PADDY_NODES = ["paddy_rice_ripe_1_-1.001", "paddy_floor_31", "paddy_bund_0"];
/** One of the scarecrows of its fields (taxiScarecrows.ts). */
const SCARECROW = "tingmong_5";
const PLANT_NODES = new Set([
  FAR_CARDS,
  SCARECROW,
  ...PADDY_NODES,
  ...Object.values(PLANTS).map((p) => p.node),
]);
export const isVillagePlantNode = (name: string): boolean => PLANT_NODES.has(name);

const UNDERGROWTH: ReadonlySet<TaxiPlantKind> = new Set<TaxiPlantKind>([
  "fernA",
  "fernB",
  "fernC",
  "fernD",
  "anthurium",
  "calathea",
  "grass",
]);

/** A plant in the route's frame. */
export interface TaxiPlant {
  kind: TaxiPlantKind;
  /** Metres right of the road's centre line, and along it. */
  lateral: number;
  along: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  scale: number;
}

/** Something already standing by the road: nothing is planted within `r` of it. */
export interface TaxiObstacle {
  x: number;
  z: number;
  r: number;
}

/** The old stupas' field lies open to the road on both sides: [side, from, to, depth]. */
const STUPA_FIELD: readonly [number, number, number, number][] = [
  [1, 254, 366, 18],
  [-1, 274, 356, 15],
];
/** Nothing grows nearer the centre line than this: the ruts, the verge and who stands on it. */
export const TAXI_ROAD_CLEAR = 4.2;
/** The last of the forest, past what is seen from where the ride ends. */
const FOREST_END = 545;
const FOREST_GROUND = -0.22 + TAXI_GROUND_DROP;

/** The shops' places beside the paddies: [side, along]. */
const SHOPS: readonly [number, number][] = [
  [-1, 13.5],
  [1, 25.3],
  [-1, 44.4],
  [1, 64.3],
  [-1, 81.6],
  [1, 100.8],
  [-1, 117.6],
  [1, 136.3],
];
/**
 * Sugar palms placed by hand on the fields' dikes, in the gaps between the shops: (lateral, along,
 * scale). The near ones are young, so that their heads are seen from the car and not only trunks.
 */
const FIELD_PALMS: readonly (readonly [number, number, number])[] = [
  // Sora's side: before the first shop, then between each pair.
  [10.6, 4.5, 0.33],
  [19.4, 8, 0.52],
  [20.1, 14.5, 0.46],
  [12.4, 46, 0.36],
  [19.8, 36, 0.56],
  [19.3, 43.5, 0.95],
  [19.5, 52.5, 0.48],
  [13.2, 73.4, 0.38],
  [19.7, 78, 0.6],
  [20.2, 86.5, 0.5],
  [19.4, 90.5, 1.02],
  [11.8, 106.8, 0.34],
  [19.9, 112, 0.55],
  [19.5, 121, 0.47],
  [19.6, 126, 0.9],
  // The driver's side.
  [-11.2, 19.9, 0.35],
  [-16.5, 25, 0.5],
  [-16.1, 34, 0.42],
  [-11.6, 53.8, 0.34],
  [-16.4, 59, 0.52],
  [-16.2, 70.5, 0.94],
  [-12.8, 89.2, 0.37],
  [-16.5, 95, 0.46],
  [-16, 107, 0.56],
  [-12.5, 124.2, 0.35],
  [-16.4, 130, 0.5],
];
/** The farmhouses out in the fields: their yards' middles, and the yards' reach. */
export const TAXI_HOUSES: readonly [number, number][] = [
  [-27.1, 89.9],
  [61.9, 36.8],
  [-78.1, 124.7],
];
export const TAXI_HOUSE_YARD = 12.5;

/** Is this spot in the open ground round the stupas? */
export function inStupaField(lateral: number, along: number): boolean {
  return STUPA_FIELD.some(
    ([side, from, to, depth]) =>
      Math.sign(lateral) === side && along > from && along < to && Math.abs(lateral) < depth,
  );
}

/**
 * The ride's plants, set out along the road as they grow: sugar palms and bananas about the
 * flooded fields and behind the shops; then the forest, whose ranks of old trees stand closer
 * than their crowns are wide, with banyans, palms and bananas among them and a floor of ferns
 * and grass thickest at the verge. `density` thins only the floor. Far cards
 * (taxiForestDepth.ts) carry it on from where the last rank ends.
 */
export function layoutTaxiForest(
  obstacles: readonly TaxiObstacle[],
  density = 1,
  seed = 6241218,
): TaxiPlant[] {
  const random = seededRandom(seed);
  const plants: TaxiPlant[] = [];
  const between = (a: number, b: number) => a + (b - a) * random();
  const plant = (
    kind: TaxiPlantKind,
    lateral: number,
    along: number,
    y: number,
    scale: number,
    room: number,
  ): boolean => {
    const { x, z } = taxiRoadPoint(lateral, along);
    if (Math.abs(lateral) < TAXI_ROAD_CLEAR) return false;
    if (obstacles.some((o) => (o.x - x) ** 2 + (o.z - z) ** 2 < (o.r + room) ** 2)) return false;
    plants.push({ kind, lateral, along, x, y, z, yaw: random() * Math.PI * 2, scale });
    return true;
  };
  const paddy = TAXI_PADDY_WATER - 0.03;

  // The fields.
  for (const [lateral, along, scale] of FIELD_PALMS)
    plant(Math.abs(lateral) < 13 ? "palm" : "palmFar", lateral, along, paddy, scale, 0.5);
  // Further out, where a grown palm's head is under the top of the window, they stand in loose
  // companies along the banks, as far as the fields go.
  for (const side of [-1, 1])
    for (let along = -70; along < TAXI_PADDY_END + 4; along += between(8, 15)) {
      const middle = side * (44 + random() * 56);
      const company = 1 + Math.floor(random() * 3);
      for (let i = 0; i < company; i++)
        plant(
          "palmFar",
          middle + between(-5, 5),
          along + between(-6, 6),
          paddy,
          between(0.66, 1.08),
          0.8,
        );
    }
  for (const [side, along] of SHOPS)
    for (const [dz, lateral, scale] of [
      [-5.6, 9.4, 0.7],
      [5.8, 9.2, 0.66],
      [0.9, 12.9, 0.84],
    ])
      plant("banana", side * lateral, along + dz, paddy, scale * between(0.92, 1.08), 0);
  for (const [lateral, along] of TAXI_HOUSES)
    for (const turn of [0.6, 2.4, 4.3]) {
      const out = TAXI_HOUSE_YARD + 1;
      const [dl, dz] = [Math.cos(turn) * out, Math.sin(turn) * out];
      plant("palmFar", lateral + dl, along + dz, paddy, between(0.9, 1.15), 0);
      plant("bananaFar", lateral + dl * 0.98 + 2.4, along + dz + 1.5, paddy, 0.75, 0);
    }

  // The forest's ranks: [kind, nearest, furthest, step, smallest, largest].
  const ranks: readonly [TaxiPlantKind, number, number, number, number, number][] = [
    ["tree", 5.6, 8.6, 5.6, 0.6, 0.95],
    ["treeFar", 10, 14.5, 5.4, 0.75, 1.1],
    ["treeFar", 17, 22.5, 6, 0.85, 1.2],
    ["treeFar", 26, 33, 8.6, 0.9, 1.25],
  ];
  for (const side of [-1, 1]) {
    ranks.forEach(([kind, near, far, step, small, large], rank) => {
      let n = 0;
      for (
        let along = TAXI_FOREST_START - 3 + rank * 1.7 + (side > 0 ? step / 2 : 0);
        along < FOREST_END;
        along += step * between(0.82, 1.18)
      ) {
        const lateral = side * between(near, far);
        if (inStupaField(lateral, along)) continue;
        const fig = rank === 1 && ++n % 12 === 5;
        const y = FOREST_GROUND - 0.06;
        plant(
          fig ? "banyan" : kind,
          lateral,
          along,
          y,
          fig ? between(0.75, 0.95) : between(small, large),
          1.1,
        );
      }
    });
    for (let along = TAXI_FOREST_START - 1; along < FOREST_END; along += between(22, 34)) {
      const lateral = side * between(9.5, 20);
      if (!inStupaField(lateral, along))
        plant("palm", lateral, along, FOREST_GROUND - 0.04, between(0.9, 1.25), 0.8);
    }
    for (let along = TAXI_FOREST_START - 4; along < FOREST_END; along += between(7.5, 11.8)) {
      const lateral = side * between(6.8, 12.5);
      if (!inStupaField(lateral, along))
        plant("banana", lateral, along, FOREST_GROUND - 0.04, between(0.6, 0.95), 1.2);
    }
    // The floor: one plant every metre or so of road a side, crowding to the verge.
    for (let along = TAXI_FOREST_START - 5; along < FOREST_END; along += 0.62 / density) {
      const lateral = side * (TAXI_ROAD_CLEAR + 0.2 + random() ** 1.7 * 12);
      const at = along + between(-0.4, 0.4);
      const roll = random();
      const open = inStupaField(lateral, at);
      const y = FOREST_GROUND - 0.03;
      if (open) {
        if (roll < 0.3) plant("grass", lateral, at, y, between(0.22, 0.34), 0.5);
      } else if (roll < 0.36) plant("grass", lateral, at, y, between(0.3, 0.52), 0.3);
      else if (roll < 0.5) plant("fernA", lateral, at, y, between(1.5, 2.3), 0.3);
      else if (roll < 0.66) plant("fernB", lateral, at, y, between(1.2, 1.9), 0.3);
      else if (roll < 0.82) plant("fernC", lateral, at, y, between(1.2, 1.9), 0.3);
      else if (roll < 0.91) plant("fernD", lateral, at, y, between(1.3, 2.1), 0.3);
      else if (roll < 0.96) plant("anthurium", lateral, at, y, between(1.15, 1.75), 0.3);
      else plant("calathea", lateral, at, y, between(1.2, 1.85), 0.3);
    }
  }
  return plants;
}

/** Limbs keep this far from the centre line below this height: the car, its lamps, Sora's view. */
const OPEN_ROAD = { half: 2.5, height: 2.6 };

/**
 * Turns a tree until none of its low limbs hangs in the road, and steps it back from the road
 * when no turn will do. `low` is the plant's points (x, y, z from its foot) that could reach.
 */
export function keepRoadOpen(plant: TaxiPlant, low: ArrayLike<number>): TaxiPlant {
  const hangs = (p: TaxiPlant): boolean => {
    const c = Math.cos(p.yaw) * p.scale,
      s = Math.sin(p.yaw) * p.scale;
    for (let i = 0; i < low.length; i += 3) {
      if (p.y + low[i + 1] * p.scale > OPEN_ROAD.height) continue;
      // As Matrix.RotationY turns it.
      const x = p.x + low[i] * c + low[i + 2] * s;
      const z = p.z - low[i] * s + low[i + 2] * c;
      if (Math.abs(x - taxiRoadX(z)) * Math.cos(taxiRoadHeading(z)) < OPEN_ROAD.half) return true;
    }
    return false;
  };
  const side = Math.sign(plant.lateral);
  for (let back = 0; back <= 8; back += 1) {
    const lateral = plant.lateral + side * back;
    const moved = { ...plant, lateral, ...taxiRoadPoint(lateral, plant.along) };
    for (let turn = 0; turn < 12; turn++) {
      const turned = { ...moved, yaw: plant.yaw + (turn * Math.PI) / 6 };
      if (!hangs(turned)) return turned;
    }
  }
  return { ...plant, scale: plant.scale * 0.5 };
}

/** The village's plants and scarecrow copied out of its file, and the atlas of its far trees. */
export interface TaxiForestSource {
  templates: ReadonlyMap<TaxiPlantKind, PlantTemplate>;
  farAtlas: Texture | null;
  scarecrow: PlantTemplate | null;
}

/** The object a mesh belongs to: its ancestor just below the file's root. */
function placed(node: Node): Node {
  let n = node;
  while (n.parent && n.parent.name !== "__root__") n = n.parent;
  return n;
}

/**
 * Shortens and tidies long hanging tree climber / vine strands (`Vines*`, `liana`, `moss`) on a
 * captured tree template so vines hug cleanly inside the upper canopy rather than dangling all the
 * way down to the road and headlamps.
 */
export function trimTreeClimbers(template: PlantTemplate, keepRatio = 0.58): PlantTemplate {
  const VINE_MAT = /vine|liana|climber|moss/i;
  const parts = template.parts.map((part) => {
    if (!VINE_MAT.test(part.material.name)) return part;
    const pos = Float32Array.from(part.positions);
    const idx = part.indices;
    if (pos.length < 9 || idx.length < 3) return part;

    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 1; i < pos.length; i += 3) {
      const y = pos[i];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    const span = maxY - minY;
    if (span <= 0.1) return part;

    // Keep only climbers in the upper canopy (above ~58% of tree height / 60% of vine span)
    const cutY = Math.max(template.height * keepRatio, minY + span * 0.6);
    const kept: number[] = [];
    for (let i = 0; i < idx.length; i += 3) {
      const a = idx[i],
        b = idx[i + 1],
        c = idx[i + 2];
      const ya = pos[a * 3 + 1];
      const yb = pos[b * 3 + 1];
      const yc = pos[c * 3 + 1];
      // Drop any hanging vine triangle that drops below the canopy underside cutoff.
      if (Math.min(ya, yb, yc) < cutY) continue;
      kept.push(a, b, c);
    }

    // Gently lift the remaining upper tendrils higher toward the branches so climbers stay short & neat.
    const upperSpan = Math.max(1e-4, maxY - cutY);
    const tuckedMin = cutY + upperSpan * 0.25;
    for (let i = 1; i < pos.length; i += 3) {
      if (pos[i] >= cutY) {
        const t = Math.max(0, Math.min(1, (pos[i] - cutY) / upperSpan));
        pos[i] = tuckedMin + t * (maxY - tuckedMin);
      }
    }

    return {
      ...part,
      positions: pos,
      indices: Uint32Array.from(kept),
    };
  });
  return { ...template, parts: parts.filter((p) => p.indices.length > 0) };
}

/** Copies the plants out of the village's file and takes the originals away. */
export function takeTaxiForest(container: AssetContainer): TaxiForestSource {
  const byName = new Map<string, Node>();
  for (const node of [...container.transformNodes, ...container.meshes])
    if (isVillagePlantNode(node.name)) byName.set(node.name, node);
  const templates = new Map<TaxiPlantKind, PlantTemplate>();
  const climberKinds: ReadonlySet<TaxiPlantKind> = new Set(["tree", "treeFar", "banyan"]);
  for (const [kind, { node: name }] of Object.entries(PLANTS) as [
    TaxiPlantKind,
    { node: string },
  ][]) {
    const node = byName.get(name);
    let template = node && capturePlant(node, footOf(node) ?? undefined);
    if (template && climberKinds.has(kind)) template = trimTreeClimbers(template);
    if (template) templates.set(kind, template);
    else console.warn(`[TaxiForest] the village file has no ${name}`);
  }
  const doll = byName.get(SCARECROW);
  const scarecrow = doll ? capturePlant(doll) : null;
  const cards = byName.get(FAR_CARDS);
  const card = container.meshes.find((m) => m.material && placed(m) === cards)?.material;
  const atlas = card instanceof PBRMaterial ? card.albedoTexture : null;
  const spent = (node: Node) => isVillagePlantNode(placed(node).name);
  for (const mesh of container.meshes.filter(spent)) mesh.dispose(true, false);
  container.meshes = container.meshes.filter((mesh) => !mesh.isDisposed());
  for (const node of container.transformNodes.filter(spent)) node.dispose(true, false);
  container.transformNodes = container.transformNodes.filter((node) => !node.isDisposed());
  return { templates, farAtlas: atlas instanceof Texture ? atlas : null, scarecrow };
}

/** Route cell (m) the plants are merged in: a draw call per material per cell. */
const CELL = 40;

/** Plants the ride's forest from the village's plants, under the moving `route`. */
export function buildTaxiForest(
  scene: Scene,
  source: TaxiForestSource,
  obstacles: readonly TaxiObstacle[],
  route: TransformNode,
  density: number,
): Mesh[] {
  // Made before anything asks for it by name, so that the far belt wears the village's atlas.
  if (source.farAtlas) farTreeCardMaterial(scene, undefined, source.farAtlas);
  const low = new Map<PlantTemplate, number[]>();
  const lowPoints = (template: PlantTemplate): number[] => {
    let points = low.get(template);
    if (!points) {
      low.set(template, (points = []));
      for (const { positions } of template.parts)
        for (let i = 0; i < positions.length; i += 3)
          if (positions[i + 1] > 0 && positions[i + 1] < 7)
            points.push(positions[i], positions[i + 1], positions[i + 2]);
    }
    return points;
  };
  const tall: PlantCopy[] = [],
    floor: PlantCopy[] = [];
  for (let plant of layoutTaxiForest(obstacles, density)) {
    const template = source.templates.get(plant.kind);
    if (!template) continue;
    const under = UNDERGROWTH.has(plant.kind);
    if (!under && Math.abs(plant.lateral) < 17) plant = keepRoadOpen(plant, lowPoints(template));
    const { x, y, z, yaw, scale } = plant;
    (under ? floor : tall).push({
      template,
      x,
      y,
      z,
      yaw,
      scale,
      flex: PLANTS[plant.kind].flex,
    });
  }
  const trees = plantCopies(scene, "taxi_forest", tall, CELL, null);
  const undergrowth = plantCopies(scene, "taxi_undergrowth", floor, CELL / 2, null);
  for (const mesh of undergrowth) mesh.metadata = { roadsideReach: "undergrowth" };
  const meshes = [...trees, ...undergrowth];
  for (const mesh of meshes) {
    // The route moves every frame: the copies go with it, and their bounds with them.
    mesh.unfreezeWorldMatrix();
    mesh.doNotSyncBoundingInfo = false;
    mesh.parent = route;
    mesh.receiveShadows = true;
    // glTF faces run clockwise: left at Babylon's own default, the two-sided leaves and bark
    // would turn their normals from the lamps and stand black in them.
    mesh.sideOrientation = Material.ClockWiseSideOrientation;
  }
  return meshes;
}
