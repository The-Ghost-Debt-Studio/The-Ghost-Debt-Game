import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TurnedWork, type Turn } from "@/shared/TurnedWork";
import type { Surface } from "./FuneralTextures";
import { keepFaces, type LevelParts } from "./LevelParts";

/**
 * The road's one lit pole, with the village transformer on it, built again in place of the
 * level's: a creosoted pole leaning a little, with climbing steps; a hardwood crossarm with
 * steel braces and three brown-glazed pin insulators where the line already runs; the tank
 * hung on two steel brackets, its cooling fins, lid, HV bushings and leads up through two
 * fuse cutouts to the line; black cables down to a junction box; a copper earth wire stapled
 * down the pole; and the street lamp on a bent pipe arm, its enamel shade over the old bulb.
 */

const V = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** The pole's axis at its foot and at its top. */
const FOOT = V(4.55, -0.8, 46.43);
const TOP = V(4.46, 6.95, 46.42);
/** Where the axis is at a height. */
const axis = (y: number): Vector3 => Vector3.Lerp(FOOT, TOP, (y - FOOT.y) / (TOP.y - FOOT.y));
/** The pole's radius at a height. */
const girth = (y: number): number => 0.165 - ((y - FOOT.y) / (TOP.y - FOOT.y)) * 0.055;

/** The line runs over the insulators at x 4.3, at these depths, its wires at about y 6.64. */
const LINE_X = 4.3;
const WIRES = [45.58, 46.38, 47.18];
const ARM_Y = 6.42;
const INSULATOR_TOP = 6.635;

/** The tank hangs on the pole's −z side. */
const TANK = V(4.5, 4.05, 45.94);
const TANK_R = 0.24;
const TANK_TALL = 0.68;

/** The lamp's bulb (the level's, kept) hangs here. */
const BULB = V(4.29, 4.35, 47.74);

export function buildTransformerPole(parts: LevelParts, container: AssetContainer): void {
  const { own, add, spent, stuff } = parts;
  const named = (name: RegExp): Mesh[] =>
    container.meshes.filter(
      (m): m is Mesh => m instanceof Mesh && m.getTotalVertices() > 0 && name.test(m.name),
    );
  if (!named(/^vroad_transformer$/).length) return;

  // What goes: this pole's own pieces out of the road's shared meshes, the tank, the shade.
  const here = (c: Vector3) => c.x > 3.7 && c.x < 5.0 && c.z > 44.8 && c.z < 48.3;
  for (const mesh of named(/^vroad_(poles|pole_iron|pole_insulators)(\.\d+)?$/))
    if (!keepFaces(mesh, (c) => !here(c))) spent([mesh]);
  spent(named(/^vroad_(transformer|pole_lamp_shade)(\.\d+)?$/));

  const works = {
    pole: new TurnedWork(true),
    arm: new TurnedWork(true),
    iron: new TurnedWork(true),
    glaze: new TurnedWork(true),
    tank: new TurnedWork(true),
    lead: new TurnedWork(true),
    cable: new TurnedWork(true),
    copper: new TurnedWork(true),
    enamel: new TurnedWork(true),
    inside: new TurnedWork(true),
    box: new TurnedWork(true),
  };

  /* ----------------------------------------------------------------------------- the pole */

  // A lathe stands upright; the pole leans, so it is turned upright and its rings sheared over.
  {
    const rings: Turn[] = [];
    for (let k = 0; k <= 24; k++) {
      const y = FOOT.y + ((TOP.y - FOOT.y) * k) / 24;
      rings.push([girth(y), y - FOOT.y, k / 24]);
    }
    rings.push([girth(TOP.y) * 0.7, TOP.y - FOOT.y + 0.03, 1], [0, TOP.y - FOOT.y + 0.04, 1]);
    const work = new TurnedWork(true);
    work.lathe(rings, V(0, 0, 0), {
      segments: 22,
      repeats: 1,
      swell: (t, y) => 0.004 * Math.sin(t * Math.PI * 6 + y * 1.3) + 0.002 * Math.sin(t * 40),
    });
    works.pole.append(lean(work));
  }
  // Climbing steps, either side by turns, from above head height to under the tank.
  for (let k = 0; k < 6; k++) {
    const y = 2.35 + k * 0.38;
    const side = k % 2 ? 1 : -1;
    const at = axis(y);
    const out = V(side, 0, 0.35).normalize();
    const root = at.add(out.scale(girth(y) - 0.02));
    const tip = at.add(out.scale(girth(y) + 0.15));
    works.iron.rod([root, tip, tip.add(V(0, 0.05, 0))], 0.009, 0.2, 7);
  }

  /* ----------------------------------------------------------------- crossarm and line */

  const armFace = V(1, 0, 0);
  works.arm.bar(
    [V(LINE_X, ARM_Y, WIRES[0] - 0.22), V(LINE_X, ARM_Y, WIRES[2] + 0.22)],
    0.09,
    0.09,
    V(0, 1, 0),
    1,
    0.3,
  );
  // The through-bolt and two flat steel braces down to a band on the pole.
  const band = axis(ARM_Y - 0.55);
  ring(works.iron, band, girth(ARM_Y - 0.55) + 0.006, 0.04);
  for (const z of [WIRES[0] + 0.25, WIRES[2] - 0.25])
    works.iron.bar(
      [
        band.add(V(-girth(ARM_Y - 0.55), 0, Math.sign(z - band.z) * 0.04)),
        V(LINE_X, ARM_Y - 0.05, z),
      ],
      0.035,
      0.006,
      armFace,
      0.3,
    );
  works.iron.rod(
    [
      V(LINE_X - 0.08, ARM_Y, axis(ARM_Y).z),
      V(axis(ARM_Y).x + girth(ARM_Y) + 0.04, ARM_Y, axis(ARM_Y).z),
    ],
    0.009,
    0.2,
    8,
  );
  for (const z of WIRES) {
    const foot = V(LINE_X, ARM_Y + 0.045, z);
    works.iron.lathe(
      [
        [0.022, 0],
        [0.022, 0.012],
        [0.011, 0.016],
        [0.011, 0.06],
      ],
      foot,
      { segments: 12, metres: 0.1 },
    );
    pinInsulator(works.glaze, foot.add(V(0, 0.05, 0)), INSULATOR_TOP - ARM_Y - 0.095);
    // The line tied down into the insulator's top groove.
    works.lead.rod(
      [
        V(LINE_X - 0.05, INSULATOR_TOP + 0.004, z - 0.045),
        V(LINE_X + 0.05, INSULATOR_TOP + 0.004, z + 0.045),
      ],
      0.0045,
      0.1,
      6,
    );
  }

  /* -------------------------------------------------------------------------- the tank */

  // The tank: a steel can on a dished foot, a lid with a lip, painted grey-green.
  works.tank.lathe(
    [
      [0, -0.02, 0],
      [TANK_R * 0.8, 0, 0.02],
      [TANK_R, 0.03, 0.05],
      [TANK_R, TANK_TALL - 0.04, 0.9],
      [TANK_R + 0.018, TANK_TALL - 0.035, 0.92],
      [TANK_R + 0.018, TANK_TALL, 0.94],
      [TANK_R * 0.9, TANK_TALL + 0.04, 0.97],
      [0, TANK_TALL + 0.07, 1],
    ],
    TANK,
    { segments: 40, repeats: 2 },
  );
  // Cooling fins round its back and sides, away from the pole's lamp.
  for (let k = 0; k < 13; k++) {
    const a = Math.PI * (0.15 + (k / 12) * 0.7);
    const out = V(Math.cos(a), 0, -Math.sin(a));
    const root = TANK.add(out.scale(TANK_R - 0.005));
    works.tank.bar(
      [root.add(V(0, 0.12, 0)), root.add(V(0, TANK_TALL - 0.12, 0))],
      0.07,
      0.006,
      Vector3.Cross(out, Vector3.Up()),
      0.6,
      k * 0.07,
    );
  }
  // The brackets: steel channel from a band round the pole to a band round the tank.
  for (const y of [TANK.y + 0.14, TANK.y + TANK_TALL - 0.14]) {
    const at = axis(y);
    ring(works.iron, at, girth(y) + 0.006, 0.05);
    ring(works.iron, V(TANK.x, y, TANK.z), TANK_R + 0.006, 0.04);
    works.iron.bar(
      [V(at.x, y, at.z - girth(y)), V(TANK.x, y, TANK.z + TANK_R)],
      0.06,
      0.035,
      V(0, 1, 0),
      0.4,
    );
  }
  // A rating plate on its road side.
  works.box.bar(
    [
      V(TANK.x - TANK_R - 0.004, TANK.y + 0.36, TANK.z - 0.05),
      V(TANK.x - TANK_R - 0.004, TANK.y + 0.36, TANK.z + 0.05),
    ],
    0.07,
    0.004,
    V(-1, 0, 0),
    0.2,
  );
  // Two HV bushings on the lid, leads from them up through fuse cutouts to the line.
  const lid = TANK.y + TANK_TALL + 0.02;
  const cutoutY = 5.72;
  const pairs: [number, number][] = [
    [-0.1, WIRES[0]],
    [0.1, WIRES[1]],
  ];
  for (const [dx, wireZ] of pairs) {
    const foot = V(TANK.x + dx * 0.6, lid, TANK.z + dx * 0.4);
    pinInsulator(works.glaze, foot, 0.2, 3);
    const stud = foot.add(V(0, 0.22, 0));
    // The cutout: a porcelain body on a bracket off the pole, a brown fuse tube tipped out.
    const cut = V(LINE_X - 0.12, cutoutY, wireZ + (wireZ < 46 ? 0.12 : -0.12));
    const post = axis(cutoutY).add(V(-girth(cutoutY), 0, 0));
    works.iron.bar([post, cut.add(V(0.06, 0, 0))], 0.04, 0.008, V(0, 1, 0), 0.3);
    const tilt = V(-0.25, 1, 0).normalize();
    const body = new TurnedWork(true);
    pinInsulator(body, V(0, 0, 0), 0.16, 3);
    works.glaze.append(turned(body, cut.add(V(0.02, -0.08, 0)), tilt));
    works.cable.rod([cut.add(V(-0.03, -0.1, 0)), cut.add(V(-0.07, 0.1, 0))], 0.012, 0.2, 8);
    works.lead.rod(
      [stud, stud.add(V(0, 0.25, 0)), cut.add(V(-0.03, -0.25, 0)), cut.add(V(-0.03, -0.11, 0))],
      0.004,
      0.1,
      6,
    );
    works.lead.rod(
      [
        cut.add(V(-0.07, 0.11, 0)),
        cut.add(V(-0.08, 0.35, 0)),
        V(LINE_X, INSULATOR_TOP - 0.02, wireZ + (wireZ < 46 ? 0.06 : -0.06)),
      ],
      0.004,
      0.1,
      6,
    );
  }

  /* ------------------------------------------------------------- cables and the earth */

  // Black cables from the tank's low-voltage side down the pole to a junction box.
  const boxY = 2.55;
  const boxAt = axis(boxY).add(V(-girth(boxY) - 0.06, 0, 0));
  works.box.bar([boxAt, boxAt.add(V(0, 0.31, 0))], 0.2, 0.11, V(-1, 0, 0), 0.4);
  works.box.bar(
    [boxAt.add(V(-0.01, 0.3, 0)), boxAt.add(V(-0.01, 0.34, 0))],
    0.22,
    0.13,
    V(-1, 0, 0),
    0.4,
    0.5,
  );
  for (const [k, z] of [
    [0, -0.04],
    [1, 0.04],
  ] as const) {
    const start = V(TANK.x - TANK_R - 0.01, TANK.y + TANK_TALL - 0.08, TANK.z + 0.1 + z);
    const run: Vector3[] = [start, start.add(V(-0.06, -0.12, 0.06))];
    for (let y = TANK.y - 0.1; y > boxY + 0.32; y -= 0.45)
      run.push(axis(y).add(V(-girth(y) - 0.018 - k * 0.022, 0, z * 0.5)));
    run.push(boxAt.add(V(0.0, 0.31, z)));
    works.cable.rod(run, 0.011, 0.3, 7);
  }
  // From the box down into a conduit to the ground, and the lamp's feed back up.
  works.cable.rod(
    [boxAt.add(V(0, 0, 0)), boxAt.add(V(0.02, -0.6, 0.01)), V(boxAt.x + 0.03, -0.2, boxAt.z)],
    0.014,
    0.3,
    7,
  );
  works.iron.rod(
    [V(boxAt.x + 0.03, 1.2, boxAt.z), V(boxAt.x + 0.03, -0.15, boxAt.z)],
    0.024,
    0.4,
    10,
  );
  // The earth: bare copper from the tank's foot, stapled down the far face.
  {
    const run: Vector3[] = [TANK.add(V(0.12, 0.02, 0.17))];
    for (let y = TANK.y - 0.2; y > -0.1; y -= 0.5)
      run.push(axis(y).add(V(girth(y) + 0.006, 0, 0.0)));
    run.push(axis(-0.12).add(V(girth(-0.12) + 0.006, 0, 0)));
    works.copper.rod(run, 0.004, 0.1, 6);
    for (let y = 0.4; y < TANK.y - 0.2; y += 0.5) {
      const at = axis(y).add(V(girth(y) + 0.006, 0, 0));
      works.iron.bar(
        [at.add(V(0, 0, -0.012)), at.add(V(0, 0, 0.012))],
        0.006,
        0.012,
        V(1, 0, 0),
        0.1,
      );
    }
  }

  /* -------------------------------------------------------------------------- the lamp */

  // A bent pipe arm off a band on the pole, out over the ditch, down to the shade.
  const armRoot = axis(5.05).add(V(0, 0, girth(5.05)));
  ring(works.iron, axis(5.05), girth(5.05) + 0.006, 0.06);
  ring(works.iron, axis(4.8), girth(4.8) + 0.006, 0.05);
  const shadeTop = BULB.add(V(0, 0.2, 0));
  works.iron.rod(
    [
      armRoot,
      armRoot.add(V(-0.03, 0.12, 0.35)),
      V(4.33, 5.16, 47.3),
      V(4.3, 5.02, 47.66),
      shadeTop.add(V(0, 0.09, 0)),
      shadeTop,
    ],
    0.019,
    0.3,
    10,
  );
  works.iron.rod([axis(4.8).add(V(0, 0, girth(4.8))), V(4.38, 5.05, 47.05)], 0.011, 0.3, 8);
  works.cable.rod(
    [armRoot.add(V(0, -0.02, 0.01)), V(4.37, 5.1, 47.0), V(4.31, 5.06, 47.55)],
    0.006,
    0.2,
    6,
  );
  // The shade: green enamel over, white under, a socket at its crown.
  const shade: Turn[] = [
    [0.03, 0.22, 0],
    [0.05, 0.2, 0.1],
    [0.07, 0.16, 0.3],
    [0.16, 0.06, 0.7],
    [0.205, 0.015, 0.95],
    [0.21, 0.0, 1],
  ];
  // Drawn rim to crown the lathe's normals face out; crown to rim, in.
  works.enamel.lathe([...shade].reverse(), BULB.add(V(0, 0.005, 0)), { segments: 36, repeats: 2 });
  works.inside.lathe(
    shade.map(([r, y, v]): Turn => [Math.max(0, r - 0.004), y - 0.004, v]),
    BULB.add(V(0, 0.005, 0)),
    { segments: 36, repeats: 2 },
  );
  works.iron.lathe(
    [
      [0, 0.06],
      [0.022, 0.06],
      [0.024, 0.15],
      [0, 0.16],
    ],
    BULB,
    { segments: 14, metres: 0.1 },
  );

  /* ------------------------------------------------------------------------ the materials */

  const dressed = (name: string, surface: Surface) => own(name, surface);
  const base = { worn: true, metres: 0, roughness: 1 };
  const pole = dressed("M_tp_pole", { ...base, map: "vd_pole", tint: "#d6cdc2", relief: 1 });
  const arm = dressed("M_tp_crossarm", { ...base, map: "vd_beam", tint: "#7c6c5c", relief: 0.9 });
  const iron = dressed("M_tp_iron", {
    ...base,
    map: "vd_hardware",
    tint: "#c4b8ac",
    metallic: 0.4,
    relief: 0.8,
  });
  const glaze = dressed("M_tp_glaze", {
    ...base,
    map: "vd_glaze",
    tint: "#ead8c4",
    roughness: 0.55,
  });
  const tank = dressed("M_tp_tank", { ...base, map: "vd_tank", tint: "#e2e6dc", metallic: 0.25 });
  const cable = dressed("M_tp_cable", {
    ...base,
    map: "vd_plastic",
    tint: "#2c2a28",
    roughness: 0.7,
  });
  const copper = dressed("M_tp_copper", {
    ...base,
    map: "vd_tin",
    tint: "#9a6446",
    metallic: 0.6,
    roughness: 0.6,
  });
  const enamel = dressed("M_tp_enamel", {
    ...base,
    map: "vd_enamel",
    tint: "#ffffff",
    roughness: 0.6,
  });
  const inside = dressed("M_tp_enamel_white", {
    ...base,
    map: "vd_whitewash",
    tint: "#f4f0e6",
    roughness: 0.5,
    thin: true,
  });
  const box = dressed("M_tp_box", { ...base, map: "vd_tank", tint: "#b8b4aa", metallic: 0.2 });
  const wire = stuff("M_vroad_shop_wire") ?? cable;

  add(works.pole, "vroad_tpole_pole", pole);
  add(works.arm, "vroad_tpole_crossarm", arm);
  add(works.iron, "vroad_tpole_iron", iron);
  add(works.glaze, "vroad_tpole_insulators", glaze);
  add(works.tank, "vroad_tpole_tank", tank);
  add(works.lead, "vroad_tpole_leads", wire);
  add(works.cable, "vroad_tpole_cables", cable);
  add(works.copper, "vroad_tpole_earth", copper);
  add(works.enamel, "vroad_tpole_shade", enamel);
  add(works.inside, "vroad_tpole_shade_inside", inside);
  add(works.box, "vroad_tpole_boxes", box);
}

/** A pin insulator: skirts of glazed porcelain, a groove at the top for the line. */
function pinInsulator(work: TurnedWork, foot: Vector3, tall: number, skirts = 2): void {
  const profile: Turn[] = [[0.012, 0]];
  for (let k = 0; k < skirts; k++) {
    const y = (k / skirts) * tall * 0.75;
    const r = 0.05 - k * 0.008;
    profile.push([r, y + 0.004], [r + 0.002, y + 0.014], [0.026, y + 0.03]);
  }
  profile.push(
    [0.028, tall - 0.03],
    [0.022, tall - 0.018],
    [0.026, tall - 0.008],
    [0.02, tall],
    [0, tall + 0.002],
  );
  work.lathe(profile, foot, { segments: 20, metres: 0.08 });
}

/** A band of iron round something upright: `radius` out, `tall` high, centred at `at`. */
function ring(work: TurnedWork, at: Vector3, radius: number, tall: number): void {
  work.lathe(
    [
      [radius, -tall / 2],
      [radius + 0.004, -tall / 2 + 0.003],
      [radius + 0.004, tall / 2 - 0.003],
      [radius, tall / 2],
    ],
    at,
    { segments: 28, metres: 0.15 },
  );
}

/** A piece made upright about the origin, stood at `at` and tipped to point along `up`. */
function turned(work: TurnedWork, at: Vector3, up: Vector3): TurnedWork {
  const y = up.normalizeToNew();
  const x = Vector3.Cross(y, V(0, 0, 1)).normalize();
  const z = Vector3.Cross(x, y);
  const turn = (p: Vector3) => x.scale(p.x).addInPlace(y.scale(p.y)).addInPlace(z.scale(p.z));
  return work.reshape((p) => turn(p).addInPlace(at), turn);
}

/** The pole, turned upright at the origin, sheared over to lean from FOOT to TOP. */
function lean(work: TurnedWork): TurnedWork {
  return work.reshape((p) => axis(p.y + FOOT.y).add(V(p.x, 0, p.z)));
}
