import { BUILDINGS, FARM, FARM_PATHS } from "@/episodes/ep1/data/farmLayout";
import { HOUSE_FLOOR, HOUSE_WALLS } from "@/episodes/ep1/data/houseWalls";
import { OLD_SHRINE } from "@/episodes/ep1/data/oldForest";
import { CLEARING, FENCE_GAP, TRAIL_POINTS, trailAt } from "@/episodes/ep1/data/oldForestPath";
import { GATE_ALONG } from "@/episodes/ep1/data/shrineRite";
import { SAVE_SHRINE_POSITION } from "@/episodes/ep1/data/saveShrine";
import { PUZZLE_SPOTS } from "@/episodes/ep1/data/villagePuzzles";
import { CHANTHOU_SPOTS } from "@/episodes/ep1/data/chanthouPuzzle";
import { WALKWAY } from "@/episodes/ep1/data/villageHaunts";
import type { MapShape, NotebookMap } from "./NotebookMap";

type Spot = { x: number; y: number; z: number };
type Role = Extract<MapShape, { kind: "rect" }>["role"];

/**
 * Episode 1's village, north up, drawn from the same layout data the game is built from.
 * The world's +x is west, so a plan's x is the world's -x and its y the world's z.
 */
class Plan {
  readonly shapes: MapShape[] = [];

  rect(minX: number, maxX: number, minZ: number, maxZ: number, role: Role, walls = false): void {
    this.shapes.push({
      kind: "rect",
      x: -maxX,
      y: minZ,
      w: maxX - minX,
      h: maxZ - minZ,
      walls,
      role,
    });
  }

  path(
    points: readonly (readonly [number, number])[],
    style: Extract<MapShape, { kind: "path" }>["style"],
  ): void {
    this.shapes.push({ kind: "path", points: points.map(([x, z]) => [-x || 0, z]), style });
  }

  label(
    x: number,
    z: number,
    text: string,
    emphasis: "major" | "room" | "minor" = "room",
    align: "center" | "left" | "right" = "center",
  ): void {
    this.shapes.push({ kind: "label", x: -x || 0, y: z, text, emphasis, align });
  }

  shrine(x: number, z: number, r: number): void {
    this.shapes.push({ kind: "shrine", x: -x, y: z, r });
  }

  tree(x: number, z: number, r: number, variant: "palm" | "canopy"): void {
    this.shapes.push({ kind: "tree", x: -x, y: z, r, variant });
  }

  you(at: Spot, r: number): void {
    this.shapes.push({ kind: "you", x: -at.x || 0, y: at.z, r });
  }
}

/** On the upper floor of the house, its walkway or the kitchen house. */
const upstairs = (at: Spot): boolean =>
  at.y > HOUSE_FLOOR - 0.6 && at.x > -10 && at.x < 29 && at.z > -35.5 && at.z < -8.5;

export function villageMap(at: Spot, sokOpen: boolean): NotebookMap {
  if (upstairs(at)) return housePlan(at, sokOpen);
  if (at.x < FENCE_GAP.x + 1 && at.z < -44) return forestPlan(at);
  return at.z > FARM.maxZ ? roadPlan(at) : farmPlan(at);
}

function roadPlan(at: Spot): NotebookMap {
  const plan = new Plan();
  const road = FARM_PATHS[FARM_PATHS.length - 1].points;
  for (const [x, z, r, variant] of [
    [30, 40, 1.6, "palm"],
    [-12, 43, 1.8, "canopy"],
    [-15, 52, 1.5, "palm"],
    [-12, 63, 1.8, "canopy"],
    [23, 53, 1.6, "canopy"],
  ] as const)
    plan.tree(x, z, r, variant);
  plan.path([[0, 68], ...road.filter(([, z]) => z > 34)], "path");
  plan.path(
    [
      [29, FARM.maxZ],
      [1.8, FARM.maxZ],
    ],
    "fence",
  );
  plan.path(
    [
      [-1.8, FARM.maxZ],
      [-18, FARM.maxZ],
    ],
    "fence",
  );
  const [noodle, barber, moto] = [
    PUZZLE_SPOTS.noodleClue,
    PUZZLE_SPOTS.barberRadio,
    PUZZLE_SPOTS.motoLedger,
  ];
  const [tailorX, , tailorZ] = CHANTHOU_SPOTS.tailorSlip;
  plan.rect(noodle[0] - 5, noodle[0] + 0.4, noodle[1] - 2.5, noodle[1] + 2.5, "house", true);
  plan.rect(barber[0] - 4.5, barber[0] + 2, barber[1] - 4.5, barber[1] + 1.5, "house", true);
  plan.rect(tailorX - 3.1, tailorX + 2.4, tailorZ - 2.2, tailorZ + 2.8, "house", true);
  plan.rect(moto[0] - 3.5, moto[0] + 3, moto[1] - 2.5, moto[1] + 2.5, "house", true);
  plan.label(-2.4, 38, "Chained farm gate", "major", "left");
  plan.label(noodle[0] - 2.4, noodle[1] + 4.4, "Noodle stall");
  plan.label(barber[0] - 1.2, barber[1] + 3.4, "Barber shop");
  plan.label(tailorX - 0.3, tailorZ + 4.5, "Tailor shop");
  plan.label(moto[0] - 0.2, moto[1] + 4.4, "Moto shop");
  plan.label(0, 69.6, "Road to the taxi", "minor");
  plan.you(at, 0.6);
  return {
    title: "Approach · The farm gate",
    bounds: [-32, 34, 51, 37.5],
    labelSize: 1.15,
    bindingOffset: 0,
    shapes: plan.shapes,
    description:
      "North is up. The family farm is behind the chained gate. Four shops sit along the road: the barber and the empty tailor shop on the west side, the noodle stall across the road, and the moto shop south of it. The red dot is you.",
    northAngle: 0,
    spreadMode: "panoramic",
    legend: ["you", "path"],
    locationNote: "Flooded road · Night arrival",
  };
}

function farmPlan(at: Spot): NotebookMap {
  const plan = new Plan();
  const [, kitchen, hut, barn, shed, byre] = BUILDINGS;
  const { minX, maxX, minZ, maxZ } = FARM;
  // The fence, open at the south gate and at the broken north-east gap to the old forest.
  plan.path(
    [
      [1.8, maxZ],
      [maxX, maxZ],
      [maxX, minZ],
      [minX, minZ],
      [minX, FENCE_GAP.minZ],
    ],
    "fence",
  );
  plan.path(
    [
      [minX, FENCE_GAP.maxZ],
      [minX, maxZ],
      [-1.8, maxZ],
    ],
    "fence",
  );
  plan.path(
    [
      [-34, -42],
      [-40, -50],
      [FENCE_GAP.x, -52.78],
      [FENCE_GAP.x - 2, -52.78],
    ],
    "path",
  );
  for (const { points } of FARM_PATHS) plan.path(points, "path");
  for (const [x, z, r, variant] of [
    [41, 4, 2, "palm"],
    [41, -50, 2.2, "canopy"],
    [-39, -52, 2.2, "canopy"],
    [-40, 4, 2, "palm"],
    [-6, -53, 1.8, "canopy"],
  ] as const)
    plan.tree(x, z, r, variant);

  // The first walled rect is the house: the book's plan is checked against it.
  plan.rect(-8, 8, -34, -11.5, "house", true);
  plan.path(
    [
      [WALKWAY.from.x, WALKWAY.from.z],
      [WALKWAY.to.x, WALKWAY.to.z],
    ],
    "stairs",
  );
  for (const b of [kitchen, hut, barn, shed, byre])
    plan.rect(b.minX, b.maxX, b.minZ, b.maxZ, "house", true);
  plan.rect(-2.6, -0.4, -19, -15.8, "coffin");
  const [wellX, wellZ] = PUZZLE_SPOTS.well;
  plan.rect(wellX - 1.1, wellX + 1.1, wellZ - 1.1, wellZ + 1.1, "water");
  plan.rect(1.6, 3.6, 34, 35.8, "altar");
  for (const x of [23.2, 25, 26.8]) plan.rect(x - 0.6, x + 0.6, -47.6, -46.4, "altar");
  plan.rect(4, 9.2, -48, -43.6, "furniture");
  plan.shrine(SAVE_SHRINE_POSITION.x, SAVE_SHRINE_POSITION.z, 1.7);

  plan.label(0, -8.2, "HOUSE", "major");
  plan.label(-0.2, -24, "Coffin below", "minor");
  plan.label(24, -12.2, "Kitchen house");
  plan.label(36, -31.6, "Servants’ hut");
  plan.label(25, -42.4, "Stupas");
  plan.label(6.6, -50.6, "Old burnt stove");
  plan.label(-25, -15.8, "Rice barn");
  plan.label(-29, 1.6, "Cow shed");
  plan.label(-33.5, -33.8, "Tool shed");
  plan.label(-35.5, -55.2, "Forest trail", "minor");
  plan.label(-12, 37.6, "Well");
  plan.label(11.5, 37.6, "Neak Ta shrine");
  plan.label(SAVE_SHRINE_POSITION.x, SAVE_SHRINE_POSITION.z + 5, "Spirit house");
  plan.label(0, 44.2, "GATE", "major");
  plan.you(at, 1.2);
  return {
    title: "Village · The farm",
    bounds: [-48, -60, 94, 106],
    labelSize: 3.5,
    bindingOffset: 0,
    shapes: plan.shapes,
    description:
      "North is up. The gate and road are south. The coffin is under the house, with the water jars behind it. West: the kitchen house, and the servants’ hut past the fence gap. East: the cow shed, the rice barn behind its gate, and the broken back fence past the tool shed leading into the old forest. The stupas and old burnt stove are north, behind the house. A star marks the spirit house, where you can save. The red dot is you.",
    northAngle: 0,
    spreadMode: "leftPanel",
    legend: ["you", "shrine", "path"],
    locationNote: "Kampong Speu · Night 3 of 7",
  };
}

function forestPlan(at: Spot): NotebookMap {
  const plan = new Plan();
  const { minX, minZ } = FARM;
  const shed = BUILDINGS[4];
  // North-east farm fence corner, open at the broken gap where the red thread leads out.
  plan.path(
    [
      [minX + 14, minZ],
      [minX, minZ],
      [minX, FENCE_GAP.minZ],
    ],
    "fence",
  );
  plan.path(
    [
      [minX, FENCE_GAP.maxZ],
      [minX, -36],
    ],
    "fence",
  );
  plan.rect(shed.minX, shed.maxX, shed.minZ, shed.maxZ, "house", true);
  plan.path(TRAIL_POINTS, "path");
  const gate = trailAt(GATE_ALONG);
  plan.path(
    [
      [gate.x - gate.dz * 2.2, gate.z + gate.dx * 2.2],
      [gate.x + gate.dz * 2.2, gate.z - gate.dx * 2.2],
    ],
    "fence",
  );
  for (const [x, z, r, variant] of [
    [-51, -48, 2.2, "canopy"],
    [-58, -56, 2.4, "canopy"],
    [-68, -55, 2.5, "canopy"],
    [-75, -66, 2.4, "canopy"],
    [-88, -68, 2.6, "canopy"],
    [-76, -79, 2.3, "canopy"],
    [-91, -84, 2.8, "canopy"],
    [-82, -91, 2.6, "canopy"],
  ] as const)
    plan.tree(x, z, r, variant);

  plan.shrine(OLD_SHRINE.x, OLD_SHRINE.z, 1.9);
  plan.label(shed.minX + 2, shed.maxZ + 3, "Tool shed", "minor");
  plan.label(FENCE_GAP.x + 2, -49.2, "Broken fence", "minor", "right");
  plan.label(gate.x, gate.z + 3.8, "Bamboo gate", "room");
  plan.label(CLEARING.x, CLEARING.z - 8.2, "OLD FOREST SHRINE", "major");
  plan.you(at, 1.1);
  return {
    title: "Old Forest · Red-thread trail",
    bounds: [28, -96, 68, 64],
    labelSize: 2.3,
    bindingOffset: 0,
    shapes: plan.shapes,
    description:
      "North is up. Past the broken fence behind the tool shed, Uncle Sok’s red thread winds north-east through the old forest, past the tied bamboo gate, into a clearing with an abandoned spirit house, bronze fire bowl, and nine-candle altar. The red dot is you.",
    northAngle: 0,
    spreadMode: "panoramic",
    legend: ["you", "shrine", "path"],
    locationNote: "Old forest · Beyond the north-east fence",
  };
}

function housePlan(at: Spot, sokOpen: boolean): NotebookMap {
  const plan = new Plan();
  const [, kitchen] = BUILDINGS;
  // Back block and front block; the walls between the rooms follow from the house's data.
  plan.rect(-8, 8, -34, -22, "house", true);
  plan.rect(-6, 6, -22, -11.5, "house", true);
  plan.rect(kitchen.minX, kitchen.maxX, kitchen.minZ, kitchen.maxZ, "house", true);
  for (const wall of HOUSE_WALLS) {
    const ends = [...wall.gaps].sort((a, b) => a[0] - b[0]);
    let from = wall.from;
    const run = (a: number, b: number, style: "wall" | "door") => {
      if (b - a < 0.05) return;
      plan.path(
        wall.along === "x"
          ? [
              [a, wall.at],
              [b, wall.at],
            ]
          : [
              [wall.at, a],
              [wall.at, b],
            ],
        style,
      );
    };
    for (const [a, b] of ends) {
      run(from, a, "wall");
      run(a, b, "door");
      from = b;
    }
    run(from, wall.to, "wall");
  }
  // The veranda and the galleries beside the front block, under the eaves.
  plan.path(
    [
      [8, -22],
      [8, -9.6],
      [-6.2, -9.6],
      [-6.2, -11.5],
    ],
    "eave",
  );
  plan.path(
    [
      [-8, -22],
      [-8, -12.2],
    ],
    "eave",
  );
  for (const z of [WALKWAY.from.z - 0.7, WALKWAY.from.z + 0.7])
    plan.path(
      [
        [8, z],
        [20, z],
      ],
      "detail",
    );
  // Front stairs, down to the east from the veranda; rear stairs; the trapdoor's ladder.
  for (let x = -6.5; x >= -8.6; x -= 0.35)
    plan.path(
      [
        [x, -11.2],
        [x, -9.9],
      ],
      "stairs",
    );
  for (let z = -33.2; z <= -30.9; z += 0.35)
    plan.path(
      [
        [-3.3, z],
        [-2.2, z],
      ],
      "stairs",
    );
  for (let z = -12.8; z <= -11.9; z += 0.3)
    plan.path(
      [
        [1.9, z],
        [2.8, z],
      ],
      "stairs",
    );
  plan.rect(-0.95, 0.95, -17.4, -16.7, "altar");
  plan.rect(3.54, 4.5, -24.3, -23.5, "furniture");
  plan.rect(-7.85, -7.25, -26.9, -25.5, "furniture");

  plan.label(0, -8.2, "PORCH", "major");
  plan.label(0, -14, "Hall");
  plan.label(0, -16, "Altar", "minor");
  plan.label(-4.5, -13.4, "Front room");
  plan.label(-4.5, -18.8, "Vuthy’s\nroom");
  plan.label(4.5, -13.4, "Yay Mey’s\nroom");
  plan.label(4.5, -18.8, "Loom\nroom");
  plan.label(5.2, -21.2, "Attic stairs", "minor");
  plan.label(0, -19.8, "Washing\nroom");
  plan.label(4.3, -25.2, sokOpen ? "Sok’s study" : "Locked room");
  plan.label(4.3, -28.8, "Sok’s bedroom");
  plan.label(-4.3, -25.2, "Kanha’s room");
  plan.label(-4.3, -28.8, "Store");
  plan.label(-9.2, -8.6, "Front stairs", "minor");
  plan.label(-4.2, -35, "Rear stairs", "minor");
  plan.label(14, -17.2, "Walkway", "minor");
  plan.label(24, -14.4, "KITCHEN HOUSE", "major");
  plan.you(at, 0.36);
  return {
    title: "Village · The house",
    bounds: [-29.5, -36.4, 41, 29.6],
    labelSize: 0.92,
    bindingOffset: 0,
    shapes: plan.shapes,
    description:
      "North is up. This is the upstairs floor. The hall and altar are in the middle, and the long hallway to the back rooms starts behind the altar. Narrow stairs at the back of the loom room go up to the attic. The kitchen house is west, across the walkway. Wardrobes stand in Sok’s study and Kanha’s room. The coffin and water jars are downstairs under the house: use the front stairs, back stairs, or the hall trapdoor. The red dot is you.",
    northAngle: 0,
    spreadMode: "panoramic",
    legend: ["you", "stairs"],
    locationNote: "Kampong Speu · Night 3 of 7",
  };
}
