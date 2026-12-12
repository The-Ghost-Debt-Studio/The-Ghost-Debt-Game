import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { TurnedWork } from "@/shared/TurnedWork";
import { boxUvs, Surfacer, type Surface } from "./FuneralTextures";

/** The box's outside: a hand's span high, a little wider than deep (m). */
const W = 0.38;
const D = 0.36;
const H = 0.21;
const PLINTH = 0.022;
const LID = 0.032;

/**
 * Mak Yey's sewing box (`interact_sewing_box`): Khmer red lacquer over black with a gilt line
 * round every panel, on a teak plinth, its corners bound in brass, a keyhole plate and hasp at
 * the front and two hinges behind. On the lid, set well apart so that each reads on its own:
 * three wooden spools of thread (one fallen on its side), a pair of tailor's shears lying half
 * open, a brass thimble and a velvet pincushion in a brass cup, stuck with pins.
 *
 * Built round `root`'s origin (the plinth's foot in its middle, the lid's front toward +z) and
 * parented to it; every mesh is pickable, for the interaction.
 */
export function buildSewingBox(scene: Scene, root: TransformNode, maxLights: number): Mesh[] {
  const surfacer = new Surfacer(scene);
  const made: PBRMaterial[] = [];
  const own = (name: string, surface: Surface, coat = 0): PBRMaterial => {
    const m = new PBRMaterial(name, scene);
    surfacer.dress(m, surface);
    m.maxSimultaneousLights = maxLights;
    if (coat > 0) {
      m.clearCoat.isEnabled = true;
      m.clearCoat.intensity = coat;
      m.clearCoat.roughness = 0.3;
    }
    made.push(m);
    return m;
  };
  const lacquer = own(
    "M_sew_vp_lacquer",
    { map: "vp_lacquer", worn: true, metres: 0, tint: "#f2e9e2", roughness: 1, relief: 0.7 },
    0.32,
  );
  const teak = own("M_sew_teak", {
    map: "al_teak",
    worn: true,
    metres: 0,
    tint: "#8a7462",
    roughness: 1,
    relief: 0.9,
  });
  const brass = own("M_sew_brass", {
    map: "al_brass",
    worn: true,
    metres: 0,
    tint: "#e2cfa4",
    roughness: 1,
    metallic: 0.9,
    relief: 0.8,
  });
  const steel = own("M_sew_steel", {
    map: "brushed_steel",
    metres: 0,
    tint: "#b9b8b4",
    roughness: 0.34,
    metallic: 0.92,
    relief: 0.5,
  });
  const velvet = own("M_sew_velvet", {
    map: "vp_velvet",
    metres: 0,
    tint: "#d8c2c0",
    roughness: 0.96,
    relief: 0.8,
    sheen: "#c46a62",
  });
  const thread = (name: string, tint: string) =>
    own(`M_sew_thread_${name}`, {
      map: "vp_thread",
      worn: true,
      metres: 0,
      tint,
      roughness: 1,
      relief: 1,
      sheen: tint,
    });
  const threads = [
    thread("red", "#a8302a"),
    thread("indigo", "#2c3d66"),
    thread("cream", "#e0d6bf"),
  ];

  const meshes: Mesh[] = [];
  const box = (
    name: string,
    size: [number, number, number],
    at: [number, number, number],
    material: PBRMaterial,
    tile = 0,
  ): Mesh => {
    const mesh = CreateBox(
      `vreal_sew_${name}`,
      { width: size[0], height: size[1], depth: size[2] },
      scene,
    );
    mesh.parent = root;
    mesh.position.set(at[0], at[1], at[2]);
    mesh.material = material;
    mesh.isPickable = true;
    // Wood and brass are cut from a larger piece; lacquer panels each show their whole map.
    if (tile > 0) boxUvs(mesh, tile);
    meshes.push(mesh);
    return mesh;
  };

  // The chest: plinth, body, lid.
  box("plinth", [W + 0.018, PLINTH, D + 0.018], [0, PLINTH / 2, 0], teak, 0.3);
  const bodyH = H - PLINTH - LID;
  box("body", [W, bodyH, D], [0, PLINTH + bodyH / 2, 0], lacquer);
  box("lid_lip", [W + 0.012, 0.008, D + 0.012], [0, PLINTH + bodyH + 0.004, 0], teak, 0.3);
  box("lid", [W + 0.006, LID - 0.008, D + 0.006], [0, H - (LID - 0.008) / 2, 0], lacquer);

  // Brass at the corners: an angle plate on each face of every corner, top and bottom.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      for (const [y, h] of [
        [PLINTH + 0.019, 0.034],
        [H - 0.02, 0.036],
      ] as const) {
        box(
          `corner_x_${sx}${sz}${y}`,
          [0.0016, h, 0.04],
          [sx * (W / 2 + 0.004), y, sz * (D / 2 - 0.018)],
          brass,
          0.12,
        );
        box(
          `corner_z_${sx}${sz}${y}`,
          [0.04, h, 0.0016],
          [sx * (W / 2 - 0.018), y, sz * (D / 2 + 0.004)],
          brass,
          0.12,
        );
      }

  // Hardware turned and bent: escutcheon, hasp, hinge knuckles, nail heads, and the things on top.
  const metal = new TurnedWork(true);
  const iron = new TurnedWork(true);
  const wood = new TurnedWork(true);
  const plush = new TurnedWork(true);
  const wound = threads.map(() => new TurnedWork(true));
  const place = (piece: TurnedWork, at: Vector3, turn: Quaternion, into: TurnedWork): void => {
    piece.reshape(
      (p) => p.applyRotationQuaternion(turn).addInPlace(at),
      (n) => n.applyRotationQuaternion(turn),
    );
    into.append(piece);
  };
  const front = D / 2 + 0.003;
  const facing = Quaternion.RotationAxis(Vector3.Right(), Math.PI / 2);
  // A round keyhole plate on the body's front, and the hasp coming down over it from the lid.
  place(
    new TurnedWork(true).lathe(
      [
        [0, 0.003, 0],
        [0.019, 0.003, 0.3],
        [0.022, 0.0015, 0.6],
        [0.022, 0, 1],
      ],
      Vector3.Zero(),
      { segments: 28, repeats: 1 },
    ),
    new Vector3(0, H - LID - 0.03, front - 0.001),
    facing,
    metal,
  );
  metal.bar(
    [new Vector3(0, H - 0.004, front + 0.002), new Vector3(0, H - LID - 0.022, front + 0.004)],
    (a) => 0.018 - a * 0.006,
    0.0025,
    new Vector3(0, 0, 1),
    0.1,
  );
  // The keyhole: a dark slot through the plate, under the hasp's tongue.
  iron.bar(
    [
      new Vector3(0, H - LID - 0.036, front + 0.0022),
      new Vector3(0, H - LID - 0.046, front + 0.0022),
    ],
    0.004,
    0.0008,
    new Vector3(0, 0, 1),
    0.1,
  );
  for (const hx of [-0.11, 0.11]) {
    metal.rod(
      [
        new Vector3(hx - 0.02, H - LID + 0.001, -front - 0.003),
        new Vector3(hx + 0.02, H - LID + 0.001, -front - 0.003),
      ],
      0.0045,
      0.05,
      10,
    );
    for (const dy of [0.012, -0.012])
      metal.bar(
        [
          new Vector3(hx - 0.018, H - LID + dy, -front - 0.001),
          new Vector3(hx + 0.018, H - LID + dy, -front - 0.001),
        ],
        0.02,
        0.0015,
        new Vector3(0, 0, -1),
        0.1,
      );
  }
  // Nail heads in the corner plates.
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      for (const y of [PLINTH + 0.019, H - 0.02]) {
        metal.ball(
          new Vector3(sx * (W / 2 + 0.005), y, sz * (D / 2 - 0.022)),
          new Vector3(0.0022, 0.0022, 0.0022),
          Vector3.Right(),
          5,
          8,
        );
        metal.ball(
          new Vector3(sx * (W / 2 - 0.022), y, sz * (D / 2 + 0.005)),
          new Vector3(0.0022, 0.0022, 0.0022),
          Vector3.Forward(),
          5,
          8,
        );
      }

  const top = H;
  const upright = Quaternion.Identity();
  // Spools: a turned wooden bobbin, its thread wound between the flanges.
  const spool = (at: Vector3, turn: Quaternion, colour: number, full: number): void => {
    const f = 0.0165;
    place(
      new TurnedWork(true).lathe(
        [
          [0, 0, 0],
          [f - 0.001, 0, 0.1],
          [f, 0.0015, 0.2],
          [f, 0.0045, 0.3],
          [0.0072, 0.006, 0.35],
          [0.0072, 0.04, 0.65],
          [f, 0.0415, 0.7],
          [f, 0.0445, 0.8],
          [f - 0.001, 0.046, 0.9],
          [0.0032, 0.046, 0.95],
          [0.0032, 0.044, 1],
        ],
        Vector3.Zero(),
        { segments: 22, repeats: 1 },
      ),
      at,
      turn,
      wood,
    );
    const r = 0.0072 + (f - 0.0085) * full;
    place(
      new TurnedWork(true).lathe(
        [
          [0.0072, 0.006, 0],
          [r - 0.0006, 0.0062, 0.02],
          [r, 0.008, 0.06],
          [r + 0.0002, 0.023, 0.5],
          [r, 0.038, 0.94],
          [r - 0.0006, 0.0398, 0.98],
          [0.0072, 0.04, 1],
        ],
        Vector3.Zero(),
        { segments: 26, repeats: 2 },
      ),
      at,
      turn,
      wound[colour],
    );
  };
  spool(new Vector3(-0.13, top, 0.1), upright, 0, 0.95);
  spool(new Vector3(-0.055, top, 0.115), Quaternion.RotationAxis(Vector3.Up(), 0.4), 2, 0.7);
  // The indigo one has fallen over and lies on its flanges.
  spool(
    new Vector3(-0.15, top + 0.0165, -0.005),
    Quaternion.RotationYawPitchRoll(1.1, 0, Math.PI / 2),
    1,
    0.85,
  );
  // A tail of the red thread, run off its spool across the lid.
  wound[0].rod(
    [
      new Vector3(-0.122, top + 0.03, 0.111),
      new Vector3(-0.112, top + 0.012, 0.13),
      new Vector3(-0.09, top + 0.0012, 0.142),
      new Vector3(-0.06, top + 0.0012, 0.158),
      new Vector3(-0.035, top + 0.0012, 0.15),
    ],
    0.0006,
    0.02,
    4,
  );

  // Shears: two blades lying one over the other, a little open, their bows toward the front.
  const shears = (open: number, lift: number, flip: number): void => {
    const turn = Quaternion.RotationAxis(Vector3.Up(), 0.55 + open);
    const at = new Vector3(0.03, top + 0.0012 + lift, -0.08);
    const blade = new TurnedWork(true);
    blade.bar(
      [
        new Vector3(0, 0, 0),
        new Vector3(0.004 * flip, 0, -0.06),
        new Vector3(0.006 * flip, 0, -0.118),
      ],
      (a) => 0.013 * (1 - a) + 0.002,
      0.0022,
      Vector3.Up(),
      0.15,
    );
    // The shank back to the bow, and the bow itself: a flattened loop.
    blade.rod(
      [
        new Vector3(0, 0.0004, 0),
        new Vector3(0.007 * flip, 0.0008, 0.028),
        new Vector3(0.012 * flip, 0.001, 0.042),
      ],
      0.0026,
      0.05,
      8,
    );
    const ring: Vector3[] = [];
    for (let k = 0; k <= 18; k++) {
      const a = (k / 18) * Math.PI * 2;
      ring.push(
        new Vector3(0.012 * flip + Math.sin(a) * 0.012, 0.001, 0.058 + -Math.cos(a) * 0.016),
      );
    }
    blade.rod(ring, 0.0024, 0.05, 8);
    place(blade, at, turn, iron);
  };
  shears(0, 0, 1);
  shears(0.28, 0.0024, -1);
  // The pivot screw.
  metal.ball(
    new Vector3(0.03, top + 0.006, -0.08),
    new Vector3(0.0035, 0.0018, 0.0035),
    Vector3.Up(),
    6,
    12,
  );

  // A thimble, its crown pitted.
  place(
    new TurnedWork(true).lathe(
      [
        [0, 0.022, 0],
        [0.0045, 0.0218, 0.1],
        [0.0075, 0.0205, 0.2],
        [0.0088, 0.018, 0.3],
        [0.0094, 0.008, 0.65],
        [0.0101, 0.0018, 0.9],
        [0.0103, 0, 0.95],
        [0.0088, 0, 1],
      ],
      Vector3.Zero(),
      {
        segments: 30,
        repeats: 1,
        swell: (round, y) =>
          y > 0.004
            ? -0.00035 * Math.max(0, Math.sin(round * Math.PI * 28) * Math.sin(y * 900))
            : 0,
      },
    ),
    new Vector3(0.115, top, 0.05),
    upright,
    metal,
  );

  // The pincushion: a turned brass cup, a velvet dome pulled down into it, and pins.
  const cushion = new Vector3(0.1, top, 0.115);
  metal.lathe(
    [
      [0, 0, 0],
      [0.018, 0, 0.1],
      [0.02, 0.003, 0.2],
      [0.0225, 0.012, 0.5],
      [0.0255, 0.019, 0.8],
      [0.0262, 0.021, 0.9],
      [0.0238, 0.0205, 1],
    ],
    cushion,
    { segments: 36, repeats: 1 },
  );
  plush.lathe(
    [
      [0.0238, 0.0185, 1],
      [0.0255, 0.026, 0.8],
      [0.0225, 0.036, 0.55],
      [0.015, 0.0435, 0.3],
      [0.006, 0.0465, 0.1],
      [0, 0.047, 0],
    ],
    cushion,
    {
      segments: 36,
      repeats: 1,
      // Gathered into segments by the stitched seams.
      swell: (round, y) => (y > 0.022 ? -0.0012 * Math.abs(Math.cos(round * Math.PI * 6)) : 0),
    },
  );
  for (const [a, d, lean] of [
    [0.3, 0.008, 0.35],
    [2.1, 0.012, 0.5],
    [3.6, 0.005, 0.25],
    [4.8, 0.014, 0.6],
    [5.6, 0.01, 0.4],
  ] as const) {
    const foot = cushion.add(new Vector3(Math.cos(a) * d, 0.044 - d * 0.5, Math.sin(a) * d));
    const tip = foot.add(new Vector3(Math.cos(a) * lean * 0.02, 0.019, Math.sin(a) * lean * 0.02));
    iron.rod([foot.add(new Vector3(0, -0.008, 0)), tip], 0.0005, 0.02, 4);
    metal.ball(tip, new Vector3(0.0022, 0.0022, 0.0022), Vector3.Up(), 6, 8);
  }
  // A needle laid by the cushion, a thread through its eye.
  iron.rod(
    [new Vector3(0.05, top + 0.0007, 0.135), new Vector3(0.072, top + 0.0007, 0.162)],
    0.0005,
    0.02,
    4,
  );

  const build = (work: TurnedWork, name: string, material: PBRMaterial): void => {
    const mesh = work.build(`vreal_sew_${name}`, scene);
    mesh.parent = root;
    mesh.material = material;
    mesh.isPickable = true;
    meshes.push(mesh);
  };
  build(metal, "brass_turned", brass);
  build(iron, "steel", steel);
  build(wood, "spools", teak);
  build(plush, "cushion", velvet);
  wound.forEach((work, k) => build(work, `thread_${k}`, threads[k]));
  return meshes;
}
