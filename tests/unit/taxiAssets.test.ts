import { beforeAll, describe, expect, it } from "vitest";
import { statSync } from "node:fs";
import { NodeIO, type Document } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { getBounds } from "@gltf-transform/functions";
import { MeshoptDecoder } from "meshoptimizer";
import { Ray } from "@babylonjs/core/Culling/ray";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
let cabin: Document, road: Document, ghost: Document;
beforeAll(async () => {
  await MeshoptDecoder.ready;
  const io = new NodeIO()
    .registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  [cabin, road, ghost] = await Promise.all([
    io.read("public/assets/ep1/ep1_taxi_cabin.glb"),
    io.read("public/assets/ep1/ep1_taxi_roadside.glb"),
    io.read("public/assets/ep1/white_ghost.glb"),
  ]);
});
describe("authored taxi assets", () => {
  it("ships shaped trim, textured upholstery and a sculpted seated driver instead of primitive stand-ins", () => {
    const mats = cabin.getRoot().listMaterials();
    // The scanned Rosalie's own interior and door linings, the walnut fascia and the driver.
    for (const name of ["M_internal", "M_door", "M_taxi_dashboard_walnut", "M_taxi_driver_cloth"]) {
      const material = mats.find((m) => m.getName() === name)!;
      expect(material, name).toBeDefined();
      expect(material.getNormalTexture(), name).toBeTruthy();
      expect(material.getBaseColorTexture(), name).toBeTruthy();
    }
    // The whole driver is the studio's one sculpted mesh.
    let vertices = 0;
    for (const part of ["taxi_driver_body_scan"]) {
      const mesh = cabin
        .getRoot()
        .listNodes()
        .find((n) => n.getName() === part)
        ?.getMesh();
      expect(mesh, part).toBeDefined();
      vertices += mesh!
        .listPrimitives()
        .reduce((sum, p) => sum + p.getAttribute("POSITION")!.getCount(), 0);
    }
    expect(vertices).toBeGreaterThan(40_000);
    expect(cabin.getRoot().listSkins()).toHaveLength(0);
    const bounds = getBounds(cabin.getRoot().listScenes()[0]);
    // A 1933 Rosalie's roof, about 1.3 m above its floorboards.
    expect(bounds.max[1]).toBeGreaterThan(1.2);
    expect(bounds.max[1]).toBeLessThan(1.5);
  });
  it("reuses the village’s actual foliage, bark and mud materials", () => {
    const mats = road.getRoot().listMaterials();
    expect(
      mats.some(
        (m) => m.getName() === "M_wet_mud" && m.getBaseColorTexture() && m.getNormalTexture(),
      ),
    ).toBe(true);
    expect(mats.some((m) => m.getName() === "M_wet_bark" && m.getBaseColorTexture())).toBe(true);
    expect(
      mats.some((m) => /forest_leaf|tree_leaves/.test(m.getName()) && m.getBaseColorTexture()),
    ).toBe(true);
  });
  it("keeps the driver's head facing outward, with his glances, speech and steering", () => {
    const node = cabin
      .getRoot()
      .listNodes()
      .find((n) => n.getName() === "taxi_driver_body_scan")!;
    expect(node).toBeDefined();
    const w = node.getWorldMatrix(),
      samples: { p: number[]; n: number[] }[] = [];
    for (const primitive of node.getMesh()!.listPrimitives()) {
      if (primitive.getMaterial()!.getName() !== "M_taxi_driver_skin") continue;
      const positions = primitive.getAttribute("POSITION")!,
        normals = primitive.getAttribute("NORMAL")!;
      for (let i = 0; i < positions.getCount(); i += 3) {
        const v = positions.getElement(i, []),
          n = normals.getElement(i, []);
        const p = [
          v[0] * w[0] + v[1] * w[4] + v[2] * w[8] + w[12],
          v[0] * w[1] + v[1] * w[5] + v[2] * w[9] + w[13],
          v[0] * w[2] + v[1] * w[6] + v[2] * w[10] + w[14],
        ];
        // His face and head, above the collar (his hands are skin too, far lower).
        if (p[1] < 1.0) continue;
        const normal = [
          n[0] * w[0] + n[1] * w[4] + n[2] * w[8],
          n[0] * w[1] + n[1] * w[5] + n[2] * w[9],
          n[0] * w[2] + n[1] * w[6] + n[2] * w[10],
        ];
        const length = Math.hypot(...normal);
        samples.push({ p, n: normal.map((x) => x / length) });
      }
    }
    expect(samples.length).toBeGreaterThan(500);
    const centre = [0, 1, 2].map(
      (j) => samples.reduce((sum, s) => sum + s.p[j], 0) / samples.length,
    );
    const outward =
      samples.reduce(
        (sum, s) => sum + s.n.reduce((dot, n, j) => dot + n * (s.p[j] - centre[j]), 0),
        0,
      ) / samples.length;
    expect(outward).toBeGreaterThan(0.015);
    // Skin, cloth and leather, each with its own colour, relief and gloss baked from the sculpt.
    for (const name of ["M_taxi_driver_skin", "M_taxi_driver_cloth", "M_taxi_driver_leather"]) {
      const material = cabin
        .getRoot()
        .listMaterials()
        .find((m) => m.getName() === name)!;
      expect(material, name).toBeDefined();
      expect(material.getBaseColorTexture(), name).toBeTruthy();
      expect(material.getNormalTexture(), name).toBeTruthy();
      expect(material.getMetallicRoughnessTexture(), name).toBeTruthy();
      expect(material.getMetallicFactor(), name).toBe(0);
    }
    // Shapes the runtime plays: the hands turn the wheel and clench, he breathes and leans,
    // glances at the road and at Sora, nods and talks.
    expect((node.getMesh()!.getExtras() as { targetNames?: string[] }).targetNames).toEqual([
      "steer_left",
      "steer_right",
      "grip_tense",
      "breathe",
      "lean_peer",
      "look_road",
      "look_sora",
      "nod",
      "talk",
    ]);
  });
  it("keeps the road and standing-water normals facing the headlights", () => {
    const surfaces = road
      .getRoot()
      .listMeshes()
      .filter((m) => /muddy_track|road_ground|rut_water/.test(m.getName()));
    expect(surfaces.length).toBeGreaterThan(2);
    for (const mesh of surfaces)
      for (const p of mesh.listPrimitives()) {
        const n = p.getAttribute("NORMAL")!;
        for (let i = 0; i < n.getCount(); i++) expect(n.getElement(i, [])[1]).toBeGreaterThan(0.85);
      }
  });
  it("blocks downward sight lines through the floorboards with an opaque cabin", () => {
    const triangles: Vector3[][] = [];
    for (const node of cabin.getRoot().listNodes()) {
      const mesh = node.getMesh();
      // Everything solid of the car (its glass, the people and the charm excepted).
      if (!mesh || /glass|taxi_(driver|sora)|charm/i.test(node.getName())) continue;
      const w = node.getWorldMatrix();
      for (const primitive of mesh.listPrimitives()) {
        if (primitive.getMaterial()?.getAlphaMode() === "BLEND") continue;
        const positions = primitive.getAttribute("POSITION")!,
          indices = primitive.getIndices();
        if (!indices) continue;
        const point = (i: number) => {
          const v = positions.getElement(i, []);
          return new Vector3(
            v[0] * w[0] + v[1] * w[4] + v[2] * w[8] + w[12],
            v[0] * w[1] + v[1] * w[5] + v[2] * w[9] + w[13],
            v[0] * w[2] + v[1] * w[6] + v[2] * w[10] + w[14],
          );
        };
        for (let i = 0; i < indices.getCount(); i += 3)
          triangles.push([
            point(indices.getScalar(i)),
            point(indices.getScalar(i + 1)),
            point(indices.getScalar(i + 2)),
          ]);
      }
    }
    // From Sora's eyes (file coordinates mirror X), down past the floor anywhere in the cabin.
    const eye = new Vector3(-0.27, 1.065, -0.06);
    for (const x of [-0.45, -0.2, 0.2, 0.45])
      for (const z of [-0.6, 0, 0.45]) {
        const target = new Vector3(x, -0.25, z);
        const ray = new Ray(eye, target.subtract(eye).normalize(), Vector3.Distance(eye, target));
        expect(
          triangles.some(([a, b, c]) => {
            const hit = ray.intersectsTriangle(a, b, c);
            return hit && hit.distance <= ray.length;
          }),
          `unsealed view towards ${target.toString()}`,
        ).toBe(true);
      }
  });
  it("lines the dashboard with walnut and marks its dials for the runtime", () => {
    const nodes = cabin.getRoot().listNodes();
    expect(nodes.some((n) => n.getName() === "taxi_anchor_dials")).toBe(true);
    expect(
      nodes.some((n) =>
        n
          .getMesh()
          ?.listPrimitives()
          .some((p) => p.getMaterial()?.getName() === "M_taxi_dashboard_walnut"),
      ),
    ).toBe(true);
  });
  // Bounding the whole decoded road walks every vertex: over 5 s on a busy CI runner.
  it(
    "covers the entire ride and visible horizon without recycled sectors",
    { timeout: 30_000 },
    () => {
      const bounds = getBounds(road.getRoot().listScenes()[0]);
      expect(bounds.min[2]).toBeLessThan(-25);
      expect(bounds.max[2]).toBeGreaterThan(505);
    },
  );
  it("keeps low vegetation outside the widened road and exposes standing water above its crown", () => {
    const lateral = (x: number, z: number) => {
      let t = z;
      for (let i = 0; i < 5; i++) {
        const centre = 3.8 * Math.sin(t * 0.018) + 2.2 * Math.sin(t * 0.037),
          slope = 3.8 * 0.018 * Math.cos(t * 0.018) + 2.2 * 0.037 * Math.cos(t * 0.037);
        t += ((x - centre) * slope + z - t) / (1 + slope * slope);
      }
      const angle = Math.atan(
        3.8 * 0.018 * Math.cos(t * 0.018) + 2.2 * 0.037 * Math.cos(t * 0.037),
      );
      return (
        (x - 3.8 * Math.sin(t * 0.018) - 2.2 * Math.sin(t * 0.037)) * Math.cos(angle) -
        (z - t) * Math.sin(angle)
      );
    };
    let plants = 0,
      clearance = Infinity,
      halfWidth = 0,
      water = 0;
    for (const node of road.getRoot().listNodes()) {
      const name = node.getName(),
        plant = /^taxi_road_(?:(?:far_)?tree_|palm_|coco_|banana_|bamboo_|forest_grass_)/.test(
          name,
        ),
        track = name === "taxi_muddy_track",
        pool = name.startsWith("taxi_rut_water");
      if (!plant && !track && !pool) continue;
      if (plant) plants++;
      if (pool) water++;
      const matrix = node.getWorldMatrix();
      for (const primitive of node.getMesh()!.listPrimitives()) {
        const positions = primitive.getAttribute("POSITION")!,
          v: number[] = [];
        for (let i = 0; i < positions.getCount(); i++) {
          positions.getElement(i, v);
          const x = -(v[0] * matrix[0] + v[1] * matrix[4] + v[2] * matrix[8] + matrix[12]),
            y = v[0] * matrix[1] + v[1] * matrix[5] + v[2] * matrix[9] + matrix[13],
            z = v[0] * matrix[2] + v[1] * matrix[6] + v[2] * matrix[10] + matrix[14];
          if (plant && y < 2.8) clearance = Math.min(clearance, Math.abs(lateral(x, z)));
          if (track) halfWidth = Math.max(halfWidth, Math.abs(lateral(x, z)));
          // The road sits 0.27 m lower (taxiMotion's TAXI_GROUND_DROP); pools just above its crown.
          if (pool) {
            expect(y).toBeGreaterThan(-0.27 - 0.062);
            expect(y).toBeLessThan(-0.27 - 0.054);
          }
        }
      }
    }
    expect(plants).toBeGreaterThan(600);
    expect(clearance).toBeGreaterThan(3.2);
    expect(halfWidth).toBeGreaterThan(2.75);
    expect(halfWidth).toBeLessThan(2.85);
    expect(water).toBeGreaterThanOrEqual(218);
  });
  it("seats Sora's full photoscanned body, arms, hands and shoes inside the passenger seat", () => {
    const nodes = cabin.getRoot().listNodes();
    const legs = nodes.find((n) => n.getName() === "taxi_sora_legs_scan")!;
    expect(legs).toBeDefined();
    const bounds = getBounds(legs);
    expect(bounds.max[0] - bounds.min[0]).toBeLessThan(0.62);
    // Her shoes rest on the floorboards and her seated blouse torso/shoulders reach ~0.85-0.96 m
    // while staying cleanly below Sora's eye camera at 1.065 m.
    expect(bounds.min[1]).toBeGreaterThan(-0.03);
    expect(bounds.max[1]).toBeGreaterThan(0.72);
    expect(bounds.max[1]).toBeLessThan(0.99);
    const materials = legs
      .getMesh()!
      .listPrimitives()
      .map((p) => p.getMaterial()!.getName());
    for (const name of [
      "M_taxi_sora_trousers_scan",
      "M_taxi_sora_skin_scan",
      "M_taxi_sora_shoes_scan",
      "M_taxi_sora_blouse_scan",
    ])
      expect(materials).toContain(name);
    // The old flat cloth over her lap is gone: her own blouse closes the scan cleanly.
    expect(nodes.some((n) => n.getName() === "taxi_sora_lap_fold")).toBe(false);
    // Rich coachbuilt front footwell, console, and rear cabin craftsmanship are present.
    const names = nodes.map((n) => n.getName());
    for (const detailPart of [
      "taxi_trans_tunnel",
      "taxi_handbrake_lever",
      "taxi_firewall_bulkhead",
      "taxi_underdash_shelf",
      "taxi_underdash_brass_torch",
      "taxi_door_sill_plates",
      "taxi_sora_watch_case",
      "taxi_rear_bench_tufted",
      "taxi_rear_door_cards",
      "taxi_cabin_dome_glass",
      "taxi_rear_leather_suitcase",
      "taxi_rear_bamboo_basket",
      "taxi_rear_lotus_bud",
    ])
      expect(names).toContain(detailPart);
  });
  it("leaves both shoes visible from Sora's eyes", () => {
    const node = cabin
      .getRoot()
      .listNodes()
      .find((n) => n.getName() === "taxi_sora_legs_scan")!;
    const w = node.getWorldMatrix();
    const world = (v: number[]) =>
      new Vector3(
        v[0] * w[0] + v[1] * w[4] + v[2] * w[8] + w[12],
        v[0] * w[1] + v[1] * w[5] + v[2] * w[9] + w[13],
        v[0] * w[2] + v[1] * w[6] + v[2] * w[10] + w[14],
      );
    const triangles: { shoe: boolean; t: Vector3[] }[] = [],
      shoePoints: Vector3[] = [];
    for (const primitive of node.getMesh()!.listPrimitives()) {
      const shoe = primitive.getMaterial()!.getName() === "M_taxi_sora_shoes_scan";
      const p = primitive.getAttribute("POSITION")!,
        ix = primitive.getIndices()!;
      for (let i = 0; i < ix.getCount(); i += 3) {
        const t = [0, 1, 2].map((k) => world(p.getElement(ix.getScalar(i + k), [])));
        triangles.push({ shoe, t });
        if (shoe) shoePoints.push(t[0]);
      }
    }
    // Her feet sit apart: one shoe each side of her centre line.
    const middle = shoePoints.reduce((sum, v) => sum + v.x, 0) / shoePoints.length;
    for (const side of [-1, 1]) {
      const own = shoePoints.filter((v) => (v.x - middle) * side > 0.03);
      expect(own.length).toBeGreaterThan(20);
      const toe = own.reduce((best, v) => (v.z > best.z ? v : best), own[0]);
      const origin = new Vector3(-0.27, 1.065, -0.06),
        target = toe.add(new Vector3(0, 0.01, -0.01));
      const ray = new Ray(
        origin,
        target.subtract(origin).normalize(),
        Vector3.Distance(origin, target) + 0.01,
      );
      const hits = triangles
        .map(({ shoe, t }) => ({ shoe, hit: ray.intersectsTriangle(t[0], t[1], t[2]) }))
        .filter((h) => h.hit && h.hit.distance <= ray.length)
        .sort((a, b) => a.hit!.distance - b.hit!.distance);
      expect(hits[0]?.shoe).toBe(true);
    }
  });
  it("adds tactile driver details and a dense wall of trees along the route", () => {
    const names = cabin
      .getRoot()
      .listNodes()
      .map((n) => n.getName());
    // The driver is one sculpted mesh.
    expect(names).toContain("taxi_driver_body_scan");
    // The cabin is furnished like a working taxi, not a box.
    for (const piece of [
      /headliner/,
      /^taxi_meter_case/,
      /^taxi_rear_lotus_bud/,
      /^taxi_mirror_charm_pivot/,
      /^taxi_anchor_wiper_[lr]/,
      /^taxi_anchor_headlamp_[lr]/,
      /^taxi_anchor_mirror/,
      /^taxi_anchor_sora_eye/,
    ])
      expect(names.some((n) => piece.test(n))).toBe(true);
    expect(
      cabin
        .getRoot()
        .listMaterials()
        .find((m) => m.getName() === "M_taxi_driver_cloth")
        ?.getNormalTexture(),
    ).toBeTruthy();
    const trees = road
      .getRoot()
      .listNodes()
      .filter((n) => /taxi_road_(far_)?tree_/.test(n.getName()));
    expect(trees.length).toBeGreaterThanOrEqual(450);
    expect(
      road
        .getRoot()
        .listNodes()
        .filter((n) => n.getName().startsWith("taxi_road_")).length,
    ).toBeGreaterThan(1000);
  });
  it("dresses the road and the cabin for the dread pass, with no rite by the road", () => {
    const roadNames = road
      .getRoot()
      .listNodes()
      .map((n) => n.getName());
    const count = (pattern: RegExp, names: string[]) => names.filter((n) => pattern.test(n)).length;
    // Gravel, centre grass and flooded ditches along the track.
    expect(count(/^taxi_road_pebble/, roadNames)).toBeGreaterThan(500);
    expect(count(/^taxi_ditch_water/, roadNames)).toBeGreaterThan(20);
    expect(roadNames).toContain("taxi_median_grass");
    // The roadside rite & old Neak Ta were taken out: nothing of them is left along the road.
    expect(count(/(^|_)rite(_|$)|ritual/i, roadNames)).toBe(0);
    expect(count(/neakta/i, roadNames)).toBe(0);
    // Old growth, not bamboo: tall broadleaf giants far outnumber the odd clump.
    const giants = count(/^taxi_road_(far_)?tree_/, roadNames),
      bamboo = count(/^taxi_road_bamboo/, roadNames);
    // (The first 140 m are open paddies; the forest closes in after them.)
    expect(giants).toBeGreaterThan(500);
    expect(bamboo).toBeLessThan(giants / 60);
    const cabinNames = cabin
      .getRoot()
      .listNodes()
      .map((n) => n.getName());
    // The mirror charm (carved rosewood prayer beads + rolled bronze Takrut) hangs from one pivot the runtime swings.
    const pivot = cabin
      .getRoot()
      .listNodes()
      .find((n) => n.getName() === "taxi_mirror_charm_pivot")!;
    const charmChildren = pivot.listChildren().map((c) => c.getName());
    expect(charmChildren.length).toBeGreaterThanOrEqual(8);
    expect(charmChildren).toContain("taxi_charm_rosewood_beads");
    expect(charmChildren).toContain("taxi_charm_takrut");
    expect(cabinNames).toContain("taxi_steering_wheel_pivot");
    // The driver wears no krama now; a folded one still lies on the back seat.
    expect(cabinNames).not.toContain("taxi_driver_krama");
    expect(cabinNames).toContain("taxi_rear_folded_krama");
    for (const name of ["taxi_meter_case", "taxi_rear_lotus_bud"])
      expect(cabinNames).toContain(name);
  });
  it("keeps the road's forest as clean as the village's: only trees, grass and the road", () => {
    const names = road
      .getRoot()
      .listNodes()
      .filter((n) => n.getMesh())
      .map((n) => n.getName());
    const clutter =
      /telegraph|stilt|scarecrow|culvert|corduroy|milestone|omen|guardian|tingmong|termite|litter|understory|fern_|shrub_|verge_flora|house_lamp/;
    expect(names.filter((n) => clutter.test(n))).toEqual([]);
    const allowed =
      /^taxi_road_(tree|far_tree|ep1_tree|ep1_palm|sugar_palm|palm|banana|ep1_banana|dead|ep1_dead|house_coconut|forest_grass|forest_edge_sedge|ep1_rice|ground|mud_rut|pebble|cobble|house_plot|shop|poster_board|khmer_posters|stupa)|^taxi_(paddy_rice|paddy_dike|paddy_water|median_grass|muddy_track|laterite_track|rut_water|ditch_water)/;
    expect(names.filter((n) => !allowed.test(n))).toEqual([]);
    // The eight shops stay, with their poster boards.
    expect(
      new Set(names.filter((n) => /^taxi_road_shop_\d/.test(n)).map((n) => n.split("_")[3])).size,
    ).toBe(8);
    expect(names).toContain("taxi_road_khmer_posters");
  });
  it("stands the family stupas well back from the road, none by the shops", () => {
    const road_x = (z: number) => 3.8 * Math.sin(z * 0.018) + 2.2 * Math.sin(z * 0.037);
    const stupas = road
      .getRoot()
      .listNodes()
      .filter((n) => /^taxi_road_stupa_[pfhg]\d+_\d+$/.test(n.getName()));
    expect(stupas.length).toBeGreaterThanOrEqual(15);
    // The old wat's stupa garden in the forest: many of them, ranked among the trunks.
    expect(stupas.filter((n) => /^taxi_road_stupa_g/.test(n.getName())).length).toBeGreaterThan(35);
    for (const node of stupas) {
      const [x, , z] = node.getWorldTranslation();
      // glTF x is the route's -x; z is along the route.
      const lateral = Math.abs(-x - road_x(z));
      expect(lateral, node.getName()).toBeGreaterThan(7);
    }
  });
  it("seats the sculpted driver with both fists closed round the cabin's own rim", () => {
    const nodes = cabin.getRoot().listNodes();
    // The old scanned parts are gone: one mesh is the whole man.
    for (const old of [
      "taxi_driver_head_scan",
      "taxi_driver_cap",
      "taxi_driver_hand_l",
      "taxi_driver_hand_r",
      "taxi_driver_krama",
      "taxi_driver_sleeves_scan",
    ])
      expect(
        nodes.some((n) => n.getName() === old),
        old,
      ).toBe(false);
    const node = nodes.find((n) => n.getName() === "taxi_driver_body_scan")!;
    const w = node.getWorldMatrix();
    // The Rosalie's wheel in glTF space (y-up): its centre, its column axis and rim radius.
    const centre = new Vector3(0.2641, 0.7636, 0.2722),
      axis = new Vector3(0, 0.641, -0.7676).normalize(),
      rimRadius = 0.1974;
    let gripping = 0,
      inside = 0;
    for (const primitive of node.getMesh()!.listPrimitives()) {
      if (primitive.getMaterial()!.getName() !== "M_taxi_driver_skin") continue;
      const positions = primitive.getAttribute("POSITION")!;
      for (let i = 0; i < positions.getCount(); i++) {
        const v = positions.getElement(i, []);
        const p = new Vector3(
          v[0] * w[0] + v[1] * w[4] + v[2] * w[8] + w[12],
          v[0] * w[1] + v[1] * w[5] + v[2] * w[9] + w[13],
          v[0] * w[2] + v[1] * w[6] + v[2] * w[10] + w[14],
        ).subtract(centre);
        const h = Vector3.Dot(p, axis);
        const radial = p.subtract(axis.scale(h)).length();
        const tube = Math.hypot(h, radial - rimRadius);
        if (tube < 0.03) gripping++;
        if (tube < 0.0105) inside++;
      }
    }
    // Both hands wrap the rim, and no finger sinks into the 12.7 mm bakelite tube.
    expect(gripping).toBeGreaterThan(400);
    expect(inside / gripping).toBeLessThan(0.02);
  });
  it("turns the driver's clothes outward (the game culls back faces)", () => {
    // Once the whole body shell came out inside-out: in game his shoulders read hollow.
    const node = cabin
      .getRoot()
      .listNodes()
      .find((n) => n.getName() === "taxi_driver_body_scan")!;
    const w = node.getWorldMatrix();
    const world = (v: number[]) =>
      new Vector3(
        v[0] * w[0] + v[1] * w[4] + v[2] * w[8] + w[12],
        v[0] * w[1] + v[1] * w[5] + v[2] * w[9] + w[13],
        v[0] * w[2] + v[1] * w[6] + v[2] * w[10] + w[14],
      );
    let outward = 0,
      total = 0;
    for (const primitive of node.getMesh()!.listPrimitives()) {
      if (primitive.getMaterial()!.getName() !== "M_taxi_driver_cloth") continue;
      const p = primitive.getAttribute("POSITION")!,
        ix = primitive.getIndices()!;
      for (let i = 0; i < ix.getCount(); i += 3) {
        const [a, b, c] = [0, 1, 2].map((k) => world(p.getElement(ix.getScalar(i + k), [])));
        const centre = a
          .add(b)
          .add(c)
          .scale(1 / 3);
        // His torso, between the belt and the collar (glTF is y-up; he sits round x 0.27, z -0.105).
        // (Only his trunk: his forearms reach far out in front of it.)
        if (centre.y < 0.6 || centre.y > 0.9 || Math.abs(centre.x - 0.27) > 0.15) continue;
        if (Math.abs(centre.z + 0.105) > 0.16) continue;
        const n = Vector3.Cross(b.subtract(a), c.subtract(a));
        const area = n.length() / 2;
        const away = new Vector3(centre.x - 0.27, 0, centre.z + 0.105);
        total += area;
        if (Vector3.Dot(n, away) > 0) outward += area;
      }
    }
    expect(total).toBeGreaterThan(0);
    expect(outward / total).toBeGreaterThan(0.8);
  });
  it("ships the studio's white-dress woman rigged for the ride and village, standing and grieving", () => {
    const root = ghost.getRoot();
    // Her body and her hair hang on one and the same skeleton.
    const skeletons = root.listSkins().map((skin) => skin.listJoints().map((j) => j.getName()));
    expect(new Set(skeletons.map(String)).size).toBe(1);
    // She never walks or runs: the game carries her, still.
    expect(
      root
        .listAnimations()
        .map((a) => a.getName())
        .sort(),
    ).toEqual(["grieve", "stand"]);
    const joints = root
      .listSkins()[0]
      .listJoints()
      .map((j) => j.getName());
    // The bones MocapFigure turns for her head, hunch and hanging arms, skirt and loose hair.
    for (const bone of [
      "upperleg01.L",
      "foot.R",
      "locks01",
      "root",
      "spine01",
      "neck01",
      "neck03",
      "head",
      "clavicle.L",
      "upperarm01.R",
      "wrist.L",
    ])
      expect(joints).toContain(bone);
    const tris = root
      .listMeshes()
      .flatMap((m) => m.listPrimitives())
      .reduce((n, p) => n + (p.getIndices()?.getCount() ?? 0) / 3, 0);
    // Her sculpt thinned to 150k (a quarter of it her face), and the loose strands over it:
    // one person, seen close.
    expect(tris).toBeGreaterThan(170_000);
    expect(tris).toBeLessThan(215_000);
    const materials = root.listMaterials().map((m) => m.getName());
    // Each takes the light its own way (whiteGhostLook.ts): the packing must not merge them.
    for (const part of ["hair", "face", "dress", "locks"])
      expect(materials).toContain(`M_white_ghost_${part}`);
    // Her face has a 2K sheet of its own: a hand's breadth, not a corner of the body's.
    const face = root.listMaterials().find((m) => m.getName() === "M_white_ghost_face")!;
    expect(face.getBaseColorTexture()!.getSize()).toEqual([2048, 2048]);
    expect(face.getNormalTexture()!.getSize()).toEqual([2048, 2048]);
    expect(statSync("public/assets/ep1/white_ghost.glb").size).toBeLessThan(26 * 1024 * 1024);
  });
  it("keeps download and geometry costs bounded for the transition scene", () => {
    // The photoscanned people keep 2K colour and relief (the face in UASTC): about half the cabin.
    expect(statSync("public/assets/ep1/ep1_taxi_cabin.glb").size).toBeLessThan(26 * 1024 * 1024);
    // Paddies, palms, scanned ruts, the shops and the stupas as well as the forest.
    expect(statSync("public/assets/ep1/ep1_taxi_roadside.glb").size).toBeLessThan(17 * 1024 * 1024);
    for (const asset of [cabin, road])
      expect(
        asset
          .getRoot()
          .listMeshes()
          .reduce(
            (sum, m) =>
              sum +
              m.listPrimitives().reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0),
            0,
          ),
      ).toBeLessThan(800_000);
  });
});
