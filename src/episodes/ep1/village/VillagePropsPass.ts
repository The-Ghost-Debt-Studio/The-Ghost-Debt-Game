import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Ray } from "@babylonjs/core/Culling/ray";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { TurnedWork, type Turn } from "@/shared/TurnedWork";
import { dropPieces, keepFaces, LevelParts, pieces } from "./LevelParts";
import { HUT_LAMP, HUT_LAMP_FLAME } from "../data/villageHaunts";
import { applyShopPropsPass } from "./ShopPropsPass";
import { buildYardGate } from "./YardGate";
import { replaceVintageOilLampsInContainer } from "../shared/KeroseneTableLamp";
import { upgradeFuneralHangingBulb, upgradeHangingFishTrap } from "./UnderHouseUpgrades";

/**
 * The village's props pass, run on the level before its statics are merged (after the detail
 * pass, before the incense is lit and the hall altar is refined):
 * - the two dresses on Kanha's peg rail come down, and two hand towels hang there instead;
 * - Sok's bedside stool goes, and his oil lamp is put up on a cast-iron wall bracket like the
 *   one in the corridor (its light moves with it);
 * - every water bowl is the same handleless beaten-metal bowl (ផ្តិល): the dipper in the
 *   servants' hut jar is gone, the wooden bowls jammed in the mouths of two jars float on the
 *   water inside them, the back shower's dipper is a bowl set on the jars' lid, and so are the
 *   bathroom's dipper, the store room's coconut shells and the wooden bowl at the well;
 * - the hall's little offering table is a size bigger, and what is on it stands apart;
 * - no hurricane lantern hangs from nothing or sits in a wall: Vuthy's is hung on a proper
 *   wall hook, and any other that neither hangs from something nor stands on something is
 *   given a chain up to the beam above it;
 * - an oil lamp stands in the servants' hut's doorway.
 */
export function applyVillagePropsPass(
  scene: Scene,
  container: AssetContainer,
): Map<string, Vector3> {
  // Replace every vintage_oil_lamp in the village with the new antique brass & fluted-glass lamp
  // before Kit indexes container.meshes, so mountSokLamp and lampInHutDoorway inherit the new style.
  replaceVintageOilLampsInContainer(scene, container, 8);
  const parts = new LevelParts(scene, container);
  const kit = new Kit(scene, container, parts);
  hangKanhaTowels(kit);
  mountSokLamp(kit);
  removeServantsFirewood(kit);
  upgradeHangingFishTrap(scene, container, parts);
  upgradeFuneralHangingBulb(scene, container, parts);
  redoWaterBowls(kit);
  spreadOfferingTable(kit);
  hangLanterns(kit);
  lampInHutDoorway(kit);
  buildYardGate(scene, container, parts);
  remakeShopProps(kit);
  parts.surfacer.sweep(container);
  return kit.movedFlames;
}

function remakeShopProps(kit: Kit): void {
  // The floor under a point, looking past the shops' merged goods.
  const goods = new Set<AbstractMesh>(kit.meshes(/^vroad_goods_/));
  applyShopPropsPass(kit.parts, (x, z, top) => {
    const hit = kit.cast(new Vector3(x, top, z), Vector3.Down(), top + 2, goods);
    return hit ? hit.point.y : null;
  });
}

/** The road shops' share of this pass, for the taxi ride's shops, which are these same shops. */
export function applyRoadShopProps(
  scene: Scene,
  container: AssetContainer,
  parts: LevelParts,
): void {
  const kit = new Kit(scene, container, parts);
  const metal = waterBowlMetal(parts);
  const work = new TurnedWork(true);
  coverRainJars(kit, bowlSetter(work));
  parts.add(work, "vp_water_bowls", metal);
  remakeShopProps(kit);
}

/** Removes the dry kindling branches clipping out of the servants' hut hearth frame. */
function removeServantsFirewood(kit: Kit): void {
  const kindling = kit.meshes(/^r6_servants_kindling_/);
  if (kindling.length) kit.parts.spent(kindling);
}

/** The oil lamp in the servants' hut's doorway: lit only while she combs her hair (PreaySightings). */
function lampInHutDoorway(kit: Kit): void {
  const body = kit.mesh("vintage_oil_lamp.003");
  if (!body) return;
  const b = kit.box(body);
  const move = HUT_LAMP.subtract(new Vector3(b.centre.x, b.lo.y, b.centre.z));
  for (const [part, name] of [
    ["vintage_oil_lamp.003", "hut_lamp_body"],
    ["vintage_oil_lamp_glass.003", "hut_lamp_glass"],
    ["vintage_oil_lamp_flame.003", HUT_LAMP_FLAME],
  ]) {
    const mesh = kit.mesh(part);
    if (mesh) kit.carry(mesh, name, Matrix.Translation(move.x, move.y, move.z));
  }
}

/**
 * The level's flame markers were read before this pass moved any lamp: puts each moved one
 * where its lamp now burns.
 */
export function placeMovedFlames(
  flames: Iterable<{ node: TransformNode; position: Vector3 }>,
  moved: ReadonlyMap<string, Vector3>,
): void {
  for (const flame of flames) {
    const at = moved.get(flame.node.name);
    if (at) flame.position.copyFrom(at);
  }
}

/* ------------------------------------------------------------------------------ the kit */

class Kit {
  private readonly meshByName = new Map<string, Mesh>();
  /** Where the flames this pass moved now burn, by node name. */
  readonly movedFlames = new Map<string, Vector3>();

  constructor(
    readonly scene: Scene,
    readonly container: AssetContainer,
    readonly parts: LevelParts,
  ) {
    for (const m of container.meshes) if (m instanceof Mesh) this.meshByName.set(m.name, m);
  }

  mesh(name: string): Mesh | null {
    const m = this.meshByName.get(name);
    return m && !m.isDisposed() && m.isEnabled() ? m : null;
  }

  meshes(pattern: RegExp): Mesh[] {
    return this.parts.live().filter((m) => pattern.test(m.name));
  }

  node(name: string): TransformNode | null {
    return this.container.transformNodes.find((n) => n.name === name) ?? null;
  }

  box(mesh: AbstractMesh): { lo: Vector3; hi: Vector3; centre: Vector3 } {
    mesh.computeWorldMatrix(true);
    const b = mesh.getBoundingInfo().boundingBox;
    return {
      lo: b.minimumWorld.clone(),
      hi: b.maximumWorld.clone(),
      centre: b.centerWorld.clone(),
    };
  }

  /** The bounds of several meshes together. */
  span(meshes: readonly AbstractMesh[]): { lo: Vector3; hi: Vector3; centre: Vector3 } | null {
    if (!meshes.length) return null;
    const lo = new Vector3(Infinity, Infinity, Infinity);
    const hi = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const m of meshes) {
      const b = this.box(m);
      lo.minimizeInPlace(b.lo);
      hi.maximizeInPlace(b.hi);
    }
    return { lo, hi, centre: lo.add(hi).scaleInPlace(0.5) };
  }

  /** Moves meshes (or nodes) by `delta` in the world. */
  shift(things: readonly (AbstractMesh | TransformNode)[], delta: Vector3): void {
    for (const t of things) {
      t.computeWorldMatrix(true);
      t.setAbsolutePosition(t.getAbsolutePosition().add(delta));
      t.computeWorldMatrix(true);
      if (t.name.startsWith("light_flame_"))
        this.movedFlames.set(t.name, t.getAbsolutePosition().clone());
      for (const m of t.getChildMeshes(false)) m.computeWorldMatrix(true);
    }
  }

  /** The flames of the level within `reach` of `at` (their lights follow the nodes). */
  flamesNear(at: Vector3, reach: number): TransformNode[] {
    return this.container.transformNodes.filter((n) => {
      if (!n.name.startsWith("light_flame_")) return false;
      const p = n.getAbsolutePosition();
      return Math.hypot(p.x - at.x, p.z - at.z) < reach && Math.abs(p.y - at.y) < 0.6;
    });
  }

  /** The nearest solid surface along `dir` from `from`, within `length`. */
  cast(
    from: Vector3,
    dir: Vector3,
    length: number,
    skip: ReadonlySet<AbstractMesh> = new Set(),
  ): { distance: number; point: Vector3; mesh: AbstractMesh } | null {
    const ray = new Ray(from, dir.normalizeToNew(), length);
    let best: { distance: number; point: Vector3; mesh: AbstractMesh } | null = null;
    for (const m of this.container.meshes) {
      if (skip.has(m) || !m.isEnabled() || !m.isVisible || m.getTotalVertices() === 0) continue;
      const mat = m.material;
      if (mat && (mat.alpha < 0.5 || SEE_THROUGH.test(mat.name))) continue;
      if (SEE_THROUGH.test(m.name)) continue;
      m.computeWorldMatrix(true);
      // The box's world corners: the ray is in the world, the box's own corners are not.
      const b = m.getBoundingInfo().boundingBox;
      if (!ray.intersectsBoxMinMax(b.minimumWorld, b.maximumWorld)) continue;
      const hit = ray.intersectsMesh(m, false);
      if (hit.hit && hit.pickedPoint && (!best || hit.distance < best.distance))
        best = { distance: hit.distance, point: hit.pickedPoint.clone(), mesh: m };
    }
    return best;
  }

  /**
   * A copy of `source` with its geometry carried by `move` (applied after its own world
   * transform), standing alone in the level.
   */
  carry(source: Mesh, name: string, move: Matrix): Mesh {
    source.computeWorldMatrix(true);
    const world = source.getWorldMatrix().clone();
    const copy = source.clone(name, null, true);
    copy.makeGeometryUnique();
    copy.parent = null;
    copy.position.setAll(0);
    copy.rotationQuaternion = null;
    copy.rotation.setAll(0);
    copy.scaling.setAll(1);
    copy.bakeTransformIntoVertices(world.multiply(move));
    copy.refreshBoundingInfo();
    copy.computeWorldMatrix(true);
    this.container.meshes.push(copy);
    return copy;
  }

  add(work: TurnedWork, name: string, material: PBRMaterial): Mesh {
    return this.parts.add(work, name, material);
  }
}

/** Glass, flames, smoke, water, nets and cloth: nothing a lamp could hang from or stand on. */
const SEE_THROUGH = /glass|flame|smoke|water|sky|net|cobweb|web_|rain|fog|soot|shadow|_hit$/i;

/* ----------------------------------------------------------------- Kanha's peg rail */

/** The rail's two pegs, where the dresses hung from (world, m). */
const KANHA_PEGS = [-5.626, -6.082];

function hangKanhaTowels(kit: Kit): void {
  const dresses = kit.meshes(/^dress_kanha_pegs_dress_\d/);
  const rail = kit.mesh("dress_kanha_pegs_hp_peg_wood");
  if (!dresses.length || !rail) return;
  const railBox = kit.box(rail);
  kit.parts.spent(dresses);
  // The wall behind the rail, and the pegs' tips standing out from it.
  const wall = railBox.lo.z;
  const pegTip = railBox.hi.z;
  const pegY = (railBox.lo.y + railBox.hi.y) / 2;
  const krama = kit.parts.own("M_vp_krama", {
    map: "vp_krama",
    worn: true,
    metres: 0,
    tint: "#e4dcd2",
    roughness: 1,
    relief: 0.8,
    thin: true,
  });
  const towel = kit.parts.own("M_vp_towel", {
    map: "vp_towel",
    worn: true,
    metres: 0,
    tint: "#c9d3d6",
    roughness: 1,
    relief: 0.9,
    thin: true,
  });
  const cloths = [
    { x: KANHA_PEGS[0], width: 0.3, drop: 0.5, back: 0.36, material: towel, seed: 1.3 },
    { x: KANHA_PEGS[1], width: 0.34, drop: 0.58, back: 0.44, material: krama, seed: 4.1 },
  ];
  for (const c of cloths) {
    const work = new TurnedWork(true);
    // Folded over the peg: the longer half hangs in front, the shorter behind it.
    for (const [layer, length] of [
      [0, c.drop],
      [1, c.back],
    ] as const) {
      work.sheet(
        14,
        22,
        (u, v) => {
          const across = u - 0.5;
          // Gathered round the peg, opening out to its full width a hand's length down.
          const open = Math.min(1, v / 0.32);
          const width = 0.07 + (c.width - 0.07) * (1 - (1 - open) ** 2);
          const folds =
            0.011 * Math.sin(u * Math.PI * 5 + c.seed) * open +
            0.006 * Math.sin(u * Math.PI * 11 + c.seed * 2) * open;
          // Over the peg, then down, its foot falling back toward the wall.
          const out = layer === 0 ? 0.012 : -0.012;
          const z = pegTip - 0.03 + out * (1 - v) - 0.035 * v + folds;
          return new Vector3(
            c.x + across * width + 0.01 * Math.sin(v * 3 + c.seed) * v,
            pegY + 0.006 - v * length - (layer === 0 ? 0 : 0.004),
            Math.max(wall + 0.006, z),
          );
        },
        // The front half shows the band at its foot; the back half the other end's.
        (u, v) => [u, layer === 0 ? 0.5 + v * 0.5 : 0.5 - v * 0.5],
        () => new Vector3(0, 0, 1),
      );
    }
    kit.add(work, `kanha_towel_${c.seed}`, c.material);
  }
}

/* ------------------------------------------------------------------- Sok's oil lamp */

/** The corridor's lamp bracket: the oil lamp's foot sits here, its wall behind it (world). */
const CORRIDOR_LAMP_FOOT = new Vector3(2.1, 4.0, -23.2);
/**
 * Sok's bedroom wall (the study's) faces the room at this z. The lamp goes up on the bare boards
 * between the chest of drawers (to x 3.36) and the study door's frame (from x 4.03).
 */
const SOK_WALL_Z = -27.43;
const SOK_LAMP_FOOT = new Vector3(3.7, 3.75, SOK_WALL_Z - 0.17);

function mountSokLamp(kit: Kit): void {
  const lamp = kit.node("dress_bedroom_lamp");
  const stool = kit.node("dress_bedroom_stool");
  // Mount only the clean wrought-iron wall shelf bracket (skip the corridor's oversized
  // floating reflector disc and high soot blotch that belonged to a much taller lantern).
  const bracket = kit.meshes(/^corridor_lamp_bracket_hr_cast_iron$/);
  if (!lamp || !stool || !bracket.length) return;
  kit.parts.spent(stool.getChildMeshes(false).filter((m): m is Mesh => m instanceof Mesh));
  // The corridor's bracket faces +z off its wall; this wall faces -z: turned half round.
  const move = Matrix.Translation(
    -CORRIDOR_LAMP_FOOT.x,
    -CORRIDOR_LAMP_FOOT.y,
    -CORRIDOR_LAMP_FOOT.z,
  )
    .multiply(Matrix.RotationY(Math.PI))
    .multiply(Matrix.Translation(SOK_LAMP_FOOT.x, SOK_LAMP_FOOT.y, SOK_LAMP_FOOT.z));
  for (const part of bracket) kit.carry(part, `sok_${part.name}`, move);
  const body = kit.span(lamp.getChildMeshes(false));
  if (!body) return;
  const foot = new Vector3(body.centre.x, body.lo.y, body.centre.z);
  const flames = kit.flamesNear(body.centre, 0.3);
  kit.shift([lamp, ...flames], SOK_LAMP_FOOT.subtract(foot));
}

/* --------------------------------------------------------------------- the water bowls */

/**
 * A beaten silver-aluminium water bowl, no handle: a low foot ring, a round belly, the frieze
 * under a rolled lip, and the inside. `r` is the rim's radius. The map's v runs from the rim
 * (0) to the foot (1).
 */
function waterBowl(r: number): Turn[] {
  const s = r / 0.09;
  const t = (a: number, b: number, v: number): Turn => [a * s, b * s, v];
  return [
    t(0, 0.0, 1),
    t(0.034, 0.0, 0.98),
    t(0.037, 0.003, 0.96),
    t(0.035, 0.008, 0.93),
    t(0.045, 0.011, 0.86),
    t(0.064, 0.02, 0.7),
    t(0.079, 0.034, 0.5),
    t(0.087, 0.049, 0.32),
    t(0.0895, 0.061, 0.14),
    t(0.0905, 0.067, 0.05),
    t(0.0935, 0.0705, 0.0),
    t(0.091, 0.0735, 0.0),
    t(0.0875, 0.0705, 0.02),
    t(0.0855, 0.061, 0.1),
    t(0.0785, 0.04, 0.3),
    t(0.061, 0.023, 0.6),
    t(0.03, 0.0135, 0.85),
    t(0, 0.0115, 1),
  ];
}

const BOWL_HEIGHT = 0.0735;

const waterBowlMetal = (parts: LevelParts): PBRMaterial =>
  parts.own("M_vp_water_bowl", {
    map: "vp_bowl",
    worn: true,
    metres: 0,
    tint: "#cdc7bb",
    roughness: 1,
    metallic: 0.85,
    relief: 0.9,
  });

type SetBowl = (at: Vector3, r: number, upside?: boolean, tilt?: number) => void;

/** Sets beaten bowls into `work`: foot at `at`, rim radius `r`. */
function bowlSetter(work: TurnedWork): SetBowl {
  return (at, r, upside = false, tilt = 0) => {
    const piece = new TurnedWork(true).lathe(waterBowl(r), Vector3.Zero(), {
      segments: 64,
      repeats: 1,
      // Beaten by hand: never quite round.
      swell: (round, y) =>
        r * 0.012 * Math.sin(round * Math.PI * 6 + r * 40) * (y / (BOWL_HEIGHT * (r / 0.09))),
    });
    const turn = Quaternion.RotationYawPitchRoll(r * 13, upside ? Math.PI + tilt : tilt, 0);
    const lift = upside ? BOWL_HEIGHT * (r / 0.09) : 0;
    piece.reshape(
      (p) => p.applyRotationQuaternion(turn).addInPlaceFromFloats(at.x, at.y + lift, at.z),
      (n) => n.applyRotationQuaternion(turn),
    );
    work.append(piece);
  };
}

/**
 * Every shop's rain jar: the coconut-shell dipper and its bamboo handle go, the plank lid and
 * its cleat stay, and a bowl sits on the lid where the dipper lay.
 */
function coverRainJars(kit: Kit, bowl: SetBowl): void {
  for (let shop = 0; shop < 8; shop++) {
    const lid = kit.mesh(`r6_shop_${shop}_rain_lid_M_r7_aged_planks`);
    const handle = kit.mesh(`r6_shop_${shop}_rain_lid_M_r7_bamboo`);
    const teak = kit.mesh(`r6_shop_${shop}_rain_lid_M_r7_dark_teak`);
    const collar = kit.mesh(`r6_shop_${shop}_rain_lid_M_r7_forged_iron`);
    if (!lid || !handle) continue;
    const board = kit.box(lid);
    const way = kit.box(handle).centre.subtract(board.centre);
    way.y = 0;
    way.normalize();
    kit.parts.spent([handle, ...(collar ? [collar] : [])]);
    // The teak is the cleat across the lid and the cup: only the cleat lies flat.
    if (teak && !dropPieces(teak, ({ lo, hi }) => hi.y - lo.y > 0.03)) kit.parts.spent([teak]);
    // (The cast looks past anything named for rain, the lid among them: set it on the planks.)
    const at = board.centre.add(way.scale(0.06));
    bowl(new Vector3(at.x, board.hi.y + 0.001, at.z), 0.068, false, 0.02);
  }
}

function redoWaterBowls(kit: Kit): void {
  const metal = waterBowlMetal(kit.parts);
  const work = new TurnedWork(true);
  const bowl = bowlSetter(work);

  // The servants' hut: the dipper stuck in the jar goes (it is part of the hut's crafts).
  const hutJar = kit.mesh("r6_servants_water_jar");
  if (hutJar) {
    const jar = kit.box(hutJar);
    const axis = jar.centre;
    for (const craft of kit.meshes(/^r6_servants_craft_M_r7_(dark_teak|bamboo|forged_iron)$/))
      keepFaces(
        craft,
        (c) =>
          !(
            c.y > jar.hi.y - 0.08 &&
            c.y < jar.hi.y + 0.45 &&
            Math.hypot(c.x - axis.x, c.z - axis.z) < 0.42
          ),
      );
  }

  // Two jars in the house had a wooden bowl jammed in their mouths: it floats inside instead.
  for (const [old, water] of [
    ["house_wooden_bowl_01_3.001", "vreal_peang_water_jar.003_4"],
    ["house_wooden_bowl_01_2", "vreal_peang_water_jar.005_5"],
  ] as const) {
    const wood = kit.node(old);
    const surface = kit.mesh(`${water}_water`);
    const body = kit.mesh(`${water}_body`);
    if (!wood) continue;
    kit.parts.spent(wood.getChildMeshes(false).filter((m): m is Mesh => m instanceof Mesh));
    if (!surface || !body) continue;
    const level = kit.box(surface);
    const jar = kit.box(body);
    // The mouth: how far out from the axis the jar's lip is, just under the top.
    const lipY = jar.hi.y - 0.015;
    let mouth = 0.2;
    for (const dir of [Vector3.Right(), Vector3.Forward(), Vector3.Left(), Vector3.Backward()]) {
      const from = new Vector3(level.centre.x, lipY, level.centre.z);
      const hit = kit.cast(from, dir, 0.6, new Set([surface]));
      if (hit && hit.mesh === body) mouth = Math.min(mouth, hit.distance);
    }
    const r = Math.max(0.06, Math.min(0.085, mouth * 0.72));
    const drift = Math.max(0, mouth - r - 0.012) * 0.6;
    // Floating light and dry inside: its foot just under the water, its floor above it.
    bowl(
      new Vector3(
        level.centre.x + drift,
        level.centre.y - 0.006 * (r / 0.09),
        level.centre.z - drift * 0.4,
      ),
      r,
      false,
      0.05,
    );
  }

  // The back shower's long-handled dipper hung in the one open jar of the row: a bowl floats
  // in that jar instead, as in the house's.
  const dipper = kit.meshes(/^back_shower_dipper_/);
  const cup = dipper.find((m) => /cup/.test(m.name));
  const jars = kit.mesh("back_shower_jars_body");
  const water = kit.mesh("back_shower_jars_water");
  if (cup && jars && water) {
    const at = kit.box(cup).centre;
    kit.parts.spent(dipper);
    const lip = kit.box(jars).hi.y - 0.02;
    const reach = (dir: Vector3): number => {
      const hit = new Ray(new Vector3(at.x, lip, at.z), dir, 0.6).intersectsMesh(jars, false);
      return hit.hit ? hit.distance : 0.6;
    };
    const [east, west, north, south] = [
      Vector3.Right(),
      Vector3.Left(),
      Vector3.Forward(),
      Vector3.Backward(),
    ].map(reach);
    const axis = new Vector3(at.x + (east - west) / 2, 0, at.z + (north - south) / 2);
    const mouth = Math.min(east + west, north + south) / 2;
    const level = new Ray(new Vector3(axis.x, lip, axis.z), Vector3.Down(), 1).intersectsMesh(
      water,
      false,
    );
    if (level.hit && level.pickedPoint && mouth < 0.5) {
      const r = Math.max(0.06, Math.min(0.085, mouth * 0.62));
      bowl(
        new Vector3(axis.x + mouth * 0.12, level.pickedPoint.y - 0.006 * (r / 0.09), axis.z),
        r,
        false,
        0.04,
      );
    }
  }

  coverRainJars(kit, bowl);

  // The kitchen's jar had the same dipper on its half lid.
  const kitchenJar = kit.mesh("r6_kitchen_water_jar");
  if (kitchenJar) {
    const jar = kit.box(kitchenJar);
    const near = (c: Vector3): boolean =>
      c.y > jar.hi.y - 0.06 &&
      c.y < jar.hi.y + 0.2 &&
      Math.hypot(c.x - jar.centre.x, c.z - jar.centre.z) < 0.36;
    for (const name of ["r6_kitchen_craft_M_r7_dark_teak", "r6_kitchen_craft_M_r7_bamboo"]) {
      const craft = kit.mesh(name);
      if (craft) keepFaces(craft, (c) => !near(c));
    }
    // The export laid the dipper at yaw 1.4 and set the half lid back from it, the other way.
    const away = new Vector3(Math.cos(1.4), 0, Math.sin(1.4));
    seatBowl(jar.centre.add(away.scale(0.035)), 0.07, jar.hi.y + 0.1);
  }

  // A coconut-shell bowl on a mat in the attic.
  const shell = kit.mesh("r5_attic_mats_M_coconut");
  if (shell) {
    const at = kit.box(shell);
    kit.parts.spent([shell]);
    bowl(new Vector3(at.centre.x, at.lo.y, at.centre.z), 0.062);
  }

  // The bathroom's big jar: the same dipper and its handle on the plank lid. (Its shell is one
  // mesh with the soap's dish on the shelf, which stays.)
  const bathShell = kit.mesh("bath_things_offering_coconut_skin");
  const bathHandle = kit.mesh("bath_things_offering_bamboo_pin");
  const bathLid = kit.mesh("bath_things_rv_lid_wood");
  if (bathShell && bathHandle && bathLid) {
    const lid = kit.box(bathLid);
    const over = (c: Vector3): boolean =>
      c.x > lid.lo.x && c.x < lid.hi.x && c.z > lid.lo.z && c.z < lid.hi.z;
    const cupPiece = pieces(bathShell).pieces.find((p) => over(p.centre));
    kit.parts.spent([bathHandle]);
    if (!dropPieces(bathShell, (p) => over(p.centre))) kit.parts.spent([bathShell]);
    if (cupPiece) seatBowl(cupPiece.centre, 0.074, lid.hi.y + 0.05);
  }

  // The store room's stack of three coconut-shell bowls.
  const stacked = kit.mesh("store_shelf_things_offering_coconut_skin");
  if (stacked) {
    const at = kit.box(stacked);
    kit.parts.spent([stacked]);
    for (let k = 0; k < 3; k++)
      bowl(new Vector3(at.centre.x, at.lo.y + k * 0.021, at.centre.z), 0.074);
  }

  // The well's wooden bowl rocks when something stirs it (PreaySightings finds it by name), so
  // its stand-in is a mesh of its own, turning about its foot.
  const well = kit.mesh("well_bowl");
  if (well) {
    const at = kit.box(well);
    kit.parts.spent([well]);
    const piece = new TurnedWork(true).lathe(waterBowl(0.08), Vector3.Zero(), {
      segments: 64,
      repeats: 1,
    });
    const stood = kit.add(piece, "well_bowl", metal);
    stood.position.set(at.centre.x, at.lo.y, at.centre.z);
    stood.computeWorldMatrix(true);
  }

  kit.add(work, "vp_water_bowls", metal);

  /** A bowl set on whatever is under `at`, dropped from `top`. */
  function seatBowl(at: Vector3, r: number, top: number): void {
    const hit = kit.cast(new Vector3(at.x, top, at.z), Vector3.Down(), 0.4);
    if (hit) bowl(new Vector3(at.x, hit.point.y + 0.001, at.z), r, false, 0.02);
  }
}

/* ------------------------------------------------------------- the hall's offering table */

/** The table's new top: a metre by half a metre, its back to the wall beside the altar. */
const TABLE = { x0: 0.86, x1: 1.86, z0: -17.42, z1: -16.92 };

function spreadOfferingTable(kit: Kit): void {
  const node = kit.node("hall_offering_table");
  const top = kit.mesh("small_wooden_table_01");
  if (!node || !top) return;
  const before = kit.box(top);
  const sx = (TABLE.x1 - TABLE.x0) / (before.hi.x - before.lo.x);
  const sz = (TABLE.z1 - TABLE.z0) / (before.hi.z - before.lo.z);
  // Its own axes may be the world's either way round.
  node.scaling.x *= sx;
  node.scaling.z *= sz;
  let after = kit.box(top);
  if (Math.abs(after.hi.x - after.lo.x - (TABLE.x1 - TABLE.x0)) > 0.05) {
    node.scaling.x /= sx;
    node.scaling.z /= sz;
    node.scaling.x *= sz;
    node.scaling.z *= sx;
    after = kit.box(top);
  }
  kit.shift(
    [node],
    new Vector3(
      (TABLE.x0 + TABLE.x1) / 2 - after.centre.x,
      0,
      (TABLE.z0 + TABLE.z1) / 2 - after.centre.z,
    ),
  );

  // The charred tips are one mesh across the incense and the candle: split at the gap.
  const char = kit.mesh("hall_table_offerings_offering_char");
  let candleChar: Mesh | null = null;
  if (char) {
    candleChar = char.clone("hall_table_offerings_candle_char", char.parent, true);
    candleChar.makeGeometryUnique();
    kit.container.meshes.push(candleChar);
    const split = 1.44;
    keepFaces(char, (c) => c.x < split);
    if (!keepFaces(candleChar, (c) => c.x >= split)) {
      kit.parts.spent([candleChar]);
      candleChar = null;
    }
  }
  const group = (pattern: RegExp, extra: (Mesh | null)[] = []): Mesh[] => [
    ...kit.meshes(pattern),
    ...extra.filter((m): m is Mesh => !!m),
  ];
  const vase = group(
    /^(hall_table_vase|vreal_hall_table_lotus_|hall_table_offerings_offering_lotus_)/,
  );
  const fruit = group(/^(hall_table_fruit_|hall_table_offerings_rv_brass$)/);
  const bananas = group(/^hall_table_bananas$/);
  const candle = group(
    /^(hall_table_offerings_(phra_phum_beeswax|rv_brass_old)|house_flame_90_000)$/,
    [candleChar],
  );
  // The back row: bananas, the fruit on its footed tray, the vase of lotus; in front, the
  // incense bowl where it was and the candle on its dish beside it.
  const places: [Mesh[], number, number][] = [
    [bananas, 1.0, -17.3],
    [fruit, 1.27, -17.3],
    [vase, 1.7, -17.3],
    [candle, 1.66, -17.04],
  ];
  for (const [meshes, x, z] of places) {
    const span = kit.span(meshes);
    if (!span) continue;
    const delta = new Vector3(x - span.centre.x, 0, z - span.centre.z);
    const flames = meshes === candle ? kit.flamesNear(span.centre, 0.08) : [];
    kit.shift([...meshes, ...flames], delta);
  }
}

/* ------------------------------------------------------------------------ the lanterns */

/** Vuthy's hurricane lantern: the hook beside his door, on the wall at x -3.05. */
const VUTHY_WALL_X = -3.05;

function hangLanterns(kit: Kit): void {
  const iron = kit.parts.stuff("M_hr_cast_iron") ?? kit.parts.stuff("M_iron");
  if (!iron) return;
  const hardware = new TurnedWork(true);
  const done = new Set<string>(["corridor_lamp"]);

  // Vuthy's: it hung a hand's breadth under its hook, half into the wall. A hook of bent
  // iron screwed to the wall now takes its ring, and it hangs clear of the boards.
  const vuthy = kit.node("vuthy_hurricane_lamp");
  const oldHook = kit.mesh("vuthy_lantern_hook");
  if (vuthy) {
    const body = vuthy.getChildMeshes(false).filter((m): m is Mesh => m instanceof Mesh);
    const span = kit.span(body.filter((m) => !/glass/i.test(m.name)));
    if (span) {
      done.add(vuthy.name);
      if (oldHook) kit.parts.spent([oldHook]);
      const z = span.centre.z;
      const reach = 0.11;
      const axisX = VUTHY_WALL_X - reach;
      const hookY = 4.33;
      // The ring at the top of the handle rests in the hook's crook.
      const ringTop = hookY - 0.022;
      kit.shift([vuthy], new Vector3(axisX - span.centre.x, ringTop + 0.004 - span.hi.y, 0));
      wallHook(hardware, new Vector3(VUTHY_WALL_X, hookY, z), -1, reach);
    }
  }

  // Every other lantern: hanging from something, or standing on something, or it gets a chain.
  for (const body of kit.parts
    .live()
    .filter((m) => /^Lantern_01_brass/.test(m.material?.name ?? ""))) {
    const node = body.parent as TransformNode | null;
    if (!node || done.has(node.name)) continue;
    done.add(node.name);
    const own = new Set<AbstractMesh>(node.getChildMeshes(false));
    const b = kit.box(body);
    const top = new Vector3(b.centre.x, b.hi.y, b.centre.z);
    const up = kit.cast(top.add(new Vector3(0, -0.01, 0)), Vector3.Up(), 2.2, own);
    if (up && up.distance < 0.04) continue;
    const down = kit.cast(
      new Vector3(b.centre.x, b.lo.y + 0.03, b.centre.z),
      Vector3.Down(),
      0.8,
      own,
    );
    if (down && down.distance < 0.06) continue;
    if (up && up.distance < 1.9) {
      chain(hardware, up.point, top);
    } else if (down) {
      kit.shift([node], new Vector3(0, -(down.distance - 0.03), 0));
    }
  }
  kit.add(hardware, "vp_lantern_hooks", iron);
}

/**
 * A wall hook of round iron: a square plate on the wall, the arm out `reach` (m) along
 * `side` (±1 along x), and the crook turned up at its end.
 */
function wallHook(work: TurnedWork, wall: Vector3, side: -1 | 1, reach: number): void {
  const x = (d: number) => wall.x + side * d;
  work.bar(
    [new Vector3(x(0.003), wall.y - 0.03, wall.z), new Vector3(x(0.003), wall.y + 0.03, wall.z)],
    0.034,
    0.006,
    new Vector3(side, 0, 0),
    0.1,
  );
  for (const dy of [-0.018, 0.018])
    work.ball(
      new Vector3(x(0.0075), wall.y + dy, wall.z),
      new Vector3(0.0045, 0.0045, 0.0018),
      new Vector3(side, 0, 0),
      6,
      10,
    );
  work.rod(
    [
      new Vector3(x(0.004), wall.y, wall.z),
      new Vector3(x(reach * 0.5), wall.y - 0.002, wall.z),
      new Vector3(x(reach * 0.92), wall.y - 0.01, wall.z),
      new Vector3(x(reach + 0.01), wall.y - 0.026, wall.z),
      new Vector3(x(reach + 0.004), wall.y - 0.034, wall.z),
      new Vector3(x(reach - 0.01), wall.y - 0.03, wall.z),
      new Vector3(x(reach - 0.016), wall.y - 0.016, wall.z),
    ],
    0.0042,
    0.05,
    8,
  );
}

/** A short chain of iron links from a screw eye at `from` down to a lantern's ring at `to`. */
function chain(work: TurnedWork, from: Vector3, to: Vector3): void {
  const length = Vector3.Distance(from, to);
  const way = to.subtract(from).normalize();
  const pitch = 0.032;
  const links = Math.max(2, Math.floor(length / pitch));
  work.ball(from.add(way.scale(0.006)), new Vector3(0.008, 0.008, 0.008), Vector3.Up(), 8, 12);
  for (let i = 0; i < links; i++) {
    const at = from.add(way.scale((i + 0.5) * (length / links)));
    const turn = i % 2 ? Math.PI / 2 : 0;
    const ring: Vector3[] = [];
    for (let k = 0; k <= 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      const lx = Math.cos(a) * 0.006;
      const ly = Math.sin(a) * 0.016;
      ring.push(new Vector3(at.x + lx * Math.cos(turn), at.y + ly, at.z + lx * Math.sin(turn)));
    }
    work.rod(ring, 0.0016, 0.05, 6);
  }
}
