import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import type { Material } from "@babylonjs/core/Materials/material";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";
import type { Area } from "@/core/areaLoader";
import { COFFIN } from "../data/funeral";
import {
  FLIES,
  FUNERAL_PLACES,
  MONKS_VASES,
  WREATH,
  WREATH_BOW,
  WREATH_LEAN,
  type FuneralPlace,
  type FuneralRest,
} from "../data/funeralProps";
import { FuneralFlies, type Perch } from "./FuneralFlies";
import { boxUvs } from "./FuneralTextures";
import { dropPieces, LevelParts, pieces } from "./LevelParts";
import { villageBrandTextureUrl, type VillageBrandId } from "./VillageBrandLibrary";

/** tools/areas/build-funeral-flowers.py and build-funeral-offerings.py. */
const FILES = ["funeral_flowers", "funeral_food", "funeral_things"] as const;

/**
 * The level's own funeral pieces that the new ones take the place of. The hair that hung out of
 * the coffin goes for good (the user, December 2026), and with it the gilt frill round the bier.
 */
const OLD: readonly RegExp[] = [
  /^coffin_lid_hair/,
  /^coffin_garland_/,
  /^coffin_stand_fu_coffin_gilt$/,
  /^fu_wreath_(flowers|bow_l)$/,
  /^fu_monks_(flowers_[-.\d]+|things_fu_(lacquer_vase|red_glass)|things_phra_phum_beeswax)$/,
  /^fu_monks_things_offering_char$/,
  /^fu_table_(fruit_(\d+|top)|bananas)$/,
  /^fu_table_things_(fu_(gilt_tray|red_glass)|phra_phum_(beeswax|incense_sand|offering_clay))$/,
  /^fu_lotus_candles_(offering_dry|shrine_folded)_banana_leaf$/,
  /^fu_incense_candles_phra_phum_incense_sand$/,
];

/** What each kind of place rests on, by the level's mesh names. */
const SURFACES: Readonly<Record<FuneralRest, RegExp>> = {
  table: /^(fu_table_top|fu_table_cloth|vreal_fu_table_(cloth|silk_runner))$/,
  monks: /^fu_monks_table$/,
  floor: /^fu_mat_\d+$/,
};

/** One prop as its file has it, standing at the origin. */
interface Source {
  data: VertexData;
  material: Material;
  side: Mesh["sideOrientation"];
}

/** What the level tells before its old pieces go. */
export interface FuneralStage {
  /** The foot of each little leaf cup round the coffin, under its candle. */
  cups: Vector3[];
  /** How high each of FUNERAL_PLACES rests. */
  rests: number[];
  /** Height of the reed mats/ground under the portrait easel. */
  easelFloor: number;
}

/**
 * The highest point of `meshes` straight above or below (x, z), or null where there is none.
 * Reads the triangles: the level is not being drawn yet.
 */
export function heightOver(meshes: readonly Mesh[], x: number, z: number): number | null {
  let best: number | null = null;
  for (const mesh of meshes) {
    const world = mesh.computeWorldMatrix(true);
    const box = mesh.getBoundingInfo().boundingBox;
    const { minimumWorld: lo, maximumWorld: hi } = box;
    if (x < lo.x || x > hi.x || z < lo.z || z > hi.z || (best !== null && hi.y <= best)) continue;
    const points = mesh.getVerticesData(VertexBuffer.PositionKind);
    const indices = mesh.getIndices();
    if (!points || !indices) continue;
    const at = (i: number): Vector3 =>
      Vector3.TransformCoordinatesFromFloatsToRef(
        points[i * 3],
        points[i * 3 + 1],
        points[i * 3 + 2],
        world,
        new Vector3(),
      );
    for (let i = 0; i < indices.length; i += 3) {
      const a = at(indices[i]);
      const b = at(indices[i + 1]);
      const c = at(indices[i + 2]);
      const area = (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z);
      if (Math.abs(area) < 1e-9) continue;
      const u = ((x - a.x) * (c.z - a.z) - (c.x - a.x) * (z - a.z)) / area;
      const v = ((b.x - a.x) * (z - a.z) - (x - a.x) * (b.z - a.z)) / area;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const y = a.y + u * (b.y - a.y) + v * (c.y - a.y);
      if (best === null || y > best) best = y;
    }
  }
  return best;
}

/** Where `place` rests: the highest of what lies under its middle and its four sides. */
function restOf(
  place: FuneralPlace,
  under: readonly Mesh[],
  ground: (x: number, z: number) => number,
): number {
  const r = Math.min(...place.half) * (place.scale ?? 1) * 0.6;
  let best = -Infinity;
  for (const [dx, dz] of [
    [0, 0],
    [r, 0],
    [-r, 0],
    [0, r],
    [0, -r],
  ])
    best = Math.max(best, heightOver(under, place.x + dx, place.z + dz) ?? -Infinity);
  return Number.isFinite(best) ? best : ground(place.x, place.z);
}

/**
 * Takes the level's old flowers, offerings and the hair at the coffin out, before the statics are
 * merged, and reads off where the new ones are to stand.
 */
export function clearOldFuneral(
  scene: Scene,
  container: AssetContainer,
  ground: (x: number, z: number) => number,
): FuneralStage {
  const parts = new LevelParts(scene, container);
  const named = (name: RegExp): Mesh[] => parts.live().filter((m) => name.test(m.name));

  const rests = FUNERAL_PLACES.map((place) => restOf(place, named(SURFACES[place.on]), ground));
  // Each cup is a dish of dry leaf with folded points about it, and stands under its own candle.
  const cups = named(/^fu_lotus_candles_offering_dry_banana_leaf$/).flatMap((mesh) => {
    const found: Vector3[] = [];
    for (const { centre, lo } of pieces(mesh).pieces) {
      const same = found.find((c) => Math.hypot(c.x - centre.x, c.z - centre.z) < 0.1);
      if (same) same.y = Math.min(same.y, lo.y);
      else found.push(new Vector3(centre.x, lo.y, centre.z));
    }
    return found;
  });

  // The six pots of joss sticks go; the candles' little clay saucers stay.
  for (const mesh of named(/^fu_incense_candles_phra_phum_offering_clay$/))
    if (!dropPieces(mesh, ({ lo, hi }) => hi.x - lo.x > 0.13)) parts.spent([mesh]);
  // The wicks of the candles the new cups bring with them.
  const candles = FUNERAL_PLACES.filter((place) => place.prop === "fo_candle_cup");
  for (const mesh of named(/^fu_table_things_offering_char$/))
    if (
      !dropPieces(mesh, ({ centre }) =>
        candles.some((c) => Math.hypot(c.x - centre.x, c.z - centre.z) < 0.04),
      )
    )
      parts.spent([mesh]);
  // A piece of several materials is a node over one mesh for each ("_primitive0" and on).
  const old = ({ name }: { name: string }): boolean =>
    OLD.some((pattern) => pattern.test(name.replace(/_primitive\d+$/, "")));
  const wore = new Set(container.meshes.filter(old).map((mesh) => mesh.material));
  parts.spent(parts.live().filter(old));
  for (const node of container.transformNodes.filter(old)) {
    if (node.getChildMeshes().length) continue;
    container.transformNodes.splice(container.transformNodes.indexOf(node), 1);
    node.dispose();
  }

  for (const mesh of scene.meshes) wore.delete(mesh.material);
  for (const material of wore) {
    if (!material) continue;
    for (const texture of material.getActiveTextures()) parts.surfacer.drop(texture);
    container.materials.splice(container.materials.indexOf(material), 1);
    material.dispose();
  }
  parts.surfacer.sweep(container);

  // Replace the old backwards tripod legs with our grounded Cambodian A-frame easel in load().
  const easel = named(/^fu_wreath_leg_/);
  if (easel.length) parts.spent(easel);
  const easelFloor =
    heightOver(named(SURFACES.floor), WREATH.x, WREATH.z) ?? ground(WREATH.x, WREATH.z);
  return { cups, rests, easelFloor };
}

/** The matrix that sets a prop, standing at its own origin, in its place. */
function setting(place: FuneralPlace, y: number): Matrix {
  const s = place.scale ?? 1;
  return Matrix.Compose(
    new Vector3(s, s, s),
    Quaternion.RotationAxis(Vector3.UpReadOnly, place.turn ?? 0),
    new Vector3(place.x, y + (place.lift ?? 0), place.z),
  );
}

/**
 * The funeral's flowers and offerings. Every prop is one node of a model file; here each is set
 * in its place, and what stands together and shares a picture is drawn as one mesh. The pieces
 * that the vigil moves (the wreath, the monks' jars) and the garland on the coffin's lid keep
 * the names the level gave the old ones.
 */
export class FuneralProps {
  private constructor(
    private readonly flies: FuneralFlies,
    /** The clay pot the paper money is burnt in, standing at the origin (FuneralFirePot). */
    readonly firePot: Mesh,
  ) {}

  static async load(scene: Scene, area: Area, stage: FuneralStage): Promise<FuneralProps> {
    const assets = await Promise.all(
      FILES.map((file) =>
        LoadAssetContainerAsync(`${import.meta.env.BASE_URL}assets/ep1/${file}.glb`, scene),
      ),
    );
    const sources = new Map<string, Source>();
    for (const asset of assets) {
      asset.addAllToScene();
      for (const mesh of asset.meshes) {
        if (!(mesh instanceof Mesh) || !mesh.getTotalVertices() || !mesh.material) continue;
        const data = VertexData.ExtractFromMesh(mesh, true, true);
        data.transform(mesh.computeWorldMatrix(true));
        if (data.normals) unitLength(data.normals, 3);
        if (data.tangents) unitLength(data.tangents, 4);
        sources.set(mesh.name, { data, material: mesh.material, side: mesh.sideOrientation });
      }
      for (const texture of asset.textures)
        if (texture instanceof Texture) texture.anisotropicFilteringLevel = 8;
      // Preserve crisp RGBA alpha cutouts on Episode 2 photo-flower atlas (`M_funeral_flowers`)
      for (const mat of asset.materials) {
        if (mat instanceof PBRMaterial && mat.name === "M_funeral_flowers") {
          mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
          mat.alphaCutOff = 0.38;
          mat.useAlphaFromAlbedoTexture = true;
          mat.backFaceCulling = false;
          mat.twoSidedLighting = true;
        }
      }
      for (const node of asset.rootNodes) node.dispose(false, false);
      area.container.materials.push(...asset.materials);
      area.container.textures.push(...asset.textures);
    }
    const source = (prop: string): Source => {
      const found = sources.get(prop);
      if (!found) throw new Error(`The funeral's models have no "${prop}"`);
      return found;
    };
    /** One mesh of several props, each where its matrix sets it. They share one material. */
    const build = (name: string, set: readonly { prop: string; at: Matrix }[]): Mesh => {
      const [first, ...rest] = set.map(({ prop, at }) => source(prop).data.clone().transform(at));
      const mesh = new Mesh(name, scene);
      (rest.length ? first.merge(rest, true) : first).applyToMesh(mesh);
      mesh.material = source(set[0].prop).material;
      // Wound as the file winds it: otherwise the lamp lights the far side of every petal.
      mesh.sideOrientation = source(set[0].prop).side;
      mesh.receiveShadows = true;
      mesh.isPickable = false;
      return mesh;
    };
    const here = Matrix.Identity();
    const add = (mesh: Mesh): Mesh => {
      area.container.meshes.push(mesh);
      return mesh;
    };

    // The wreath and its ribbon sit flush on the easel plane (`WREATH_LEAN`) and swing with Sok's portrait.
    const wreath = add(build("fu_wreath_flowers", [{ prop: "fu_wreath_flowers", at: here }]));
    wreath.position.set(WREATH.x, WREATH.y, WREATH.z);
    wreath.rotation.x = WREATH_LEAN;
    const bow = add(build("fu_wreath_bow_l", [{ prop: "fu_wreath_bow_l", at: here }]));
    bow.position.set(WREATH_BOW.x, WREATH_BOW.y, WREATH_BOW.z);
    bow.rotation.x = WREATH_LEAN;

    // Grounded Cambodian wooden/bamboo A-frame funeral portrait easel cradling frame, wreath, and bow.
    buildFuneralEasel(scene, area, stage.easelFloor);

    // The monks' jars, and the flowers in them.
    const table = stage.rests[FUNERAL_PLACES.findIndex((place) => place.on === "monks")];
    add(
      build(
        "fu_monks_things_fu_lacquer_vase",
        MONKS_VASES.x.map((x, k) => ({
          prop: "fo_vase",
          at: Matrix.RotationY(1.3 + k * 2.4).multiply(Matrix.Translation(x, table, MONKS_VASES.z)),
        })),
      ),
    );
    for (const x of MONKS_VASES.x) {
      const name = `fu_monks_flowers_${x - 1.5 > 0 ? "-0.25" : "0.25"}`;
      const flowers = add(build(name, [{ prop: name, at: here }]));
      flowers.position.set(x, table + MONKS_VASES.mouth, MONKS_VASES.z);
    }

    // The garland goes up with the lid (CorpseModels takes it by its name).
    const garland = add(
      build("coffin_garland_flowers", [{ prop: "coffin_garland_flowers", at: here }]),
    );
    garland.position.set(COFFIN.x, 0, COFFIN.z);

    add(
      build(
        "fu_leaf_cups",
        stage.cups.map((foot, k) => ({
          prop: `fu_leaf_cup_${k % 3}`,
          at: Matrix.RotationY(k * 2.1).multiply(Matrix.Translation(foot.x, foot.y, foot.z)),
        })),
      ),
    );

    // All the rest, by what it rests on and which picture it wears.
    const groups = new Map<string, { prop: string; at: Matrix }[]>();
    FUNERAL_PLACES.forEach((place, i) => {
      const key = `fu_offerings_${place.on}${place.x < -3 ? "_fire" : ""}_${source(place.prop).material.name}`;
      const list = groups.get(key) ?? [];
      list.push({ prop: place.prop, at: setting(place, stage.rests[i]) });
      groups.set(key, list);
    });
    for (const [name, set] of groups) add(build(name, set));

    // The monks' full cup (VigilWrongness sets it in its place, and slides it).
    add(build("monks_cup", [{ prop: "fo_monks_cup", at: here }]));
    const firePot = build("fu_firepot_model", [{ prop: "fo_fire_pot", at: here }]);
    const flies = new FuneralFlies(scene, perches(source, stage));
    area.container.meshes.push(flies.mesh);
    return new FuneralProps(flies, firePot);
  }

  update(dt: number, eye: Vector3): void {
    this.flies.update(dt, eye);
  }
}

function unitLength(data: { length: number; [i: number]: number }, step: number): void {
  for (let i = 0; i < data.length; i += step) {
    const n = Math.hypot(data[i], data[i + 1], data[i + 2]) || 1;
    for (let k = 0; k < 3; k++) data[i + k] /= n;
  }
}

/**
 * Multi-part grounded Cambodian bamboo & dark-teak A-frame funeral portrait easel
 * (`fu_funeral_easel`). Embedded 1 cm into `floorY` so there is zero hovering gap.
 */
function buildFuneralEasel(scene: Scene, area: Area, floorY: number): void {
  const root = new TransformNode("fu_funeral_easel", scene);
  area.container.transformNodes.push(root);

  const loadTex = (id: VillageBrandId, uScale: number, vScale: number, level?: number): Texture => {
    const tex = new Texture(
      villageBrandTextureUrl(id),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    tex.uScale = uScale;
    tex.vScale = vScale;
    tex.anisotropicFilteringLevel = 4;
    if (level !== undefined) tex.level = level;
    area.container.textures.push(tex);
    return tex;
  };

  const makeMat = (
    name: string,
    bc: VillageBrandId,
    n: VillageBrandId,
    hex: string,
    roughness: number,
    scale: [number, number],
    bumpLevel: number,
  ): PBRMaterial => {
    const m = new PBRMaterial(name, scene);
    m.albedoTexture = loadTex(bc, scale[0], scale[1]);
    m.bumpTexture = loadTex(n, scale[0], scale[1], bumpLevel);
    m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
    m.roughness = roughness;
    m.metallic = 0.02;
    m.maxSimultaneousLights = 8;
    area.container.materials.push(m);
    return m;
  };

  const bamboo = makeMat(
    "M_fu_easel_bamboo",
    "bamboo_culm_bc",
    "bamboo_culm_n",
    "#8e7654",
    0.76,
    [1.4, 3.0],
    1.1,
  );
  const teak = makeMat(
    "M_fu_easel_teak",
    "prop_teak_aged_bc",
    "prop_teak_aged_n",
    "#6b513d",
    0.66,
    [1.8, 1.8],
    1.15,
  );
  const rope = makeMat(
    "M_fu_easel_rope",
    "hemp_rope_bc",
    "hemp_rope_n",
    "#8f7a58",
    0.94,
    [2.0, 2.0],
    1.25,
  );

  const register = (mesh: Mesh, mat: PBRMaterial): Mesh => {
    mesh.material = mat;
    mesh.parent = root;
    mesh.receiveShadows = true;
    mesh.isPickable = false;
    area.container.meshes.push(mesh);
    return mesh;
  };

  const pole = (name: string, a: Vector3, b: Vector3, radius: number, mat: PBRMaterial): Mesh => {
    const m = CreateTube(
      name,
      { path: [a, b], radius, tessellation: 12, cap: Mesh.CAP_ALL },
      scene,
    );
    return register(m, mat);
  };

  const box = (
    name: string,
    size: [number, number, number],
    pos: [number, number, number],
    mat: PBRMaterial,
    rotX = 0,
  ): Mesh => {
    const m = CreateBox(name, { width: size[0], height: size[1], depth: size[2] }, scene);
    m.position.set(pos[0], pos[1], pos[2]);
    if (rotX) m.rotation.x = rotX;
    boxUvs(m, 0.35);
    return register(m, mat);
  };

  const lashCollar = (name: string, at: Vector3, radius: number, rotX = 0, rotZ = 0): void => {
    for (let k = -1; k <= 1; k++) {
      const ring = CreateTorus(
        `${name}_${k + 1}`,
        { diameter: radius * 2.2, thickness: 0.009, tessellation: 16 },
        scene,
      );
      ring.position.set(at.x, at.y + k * 0.01, at.z);
      ring.rotation.set(rotX, 0, rotZ);
      register(ring, rope);
    }
  };

  const cx = WREATH.x;
  const footY = floorY - 0.01;
  const topY = 1.88;
  const apexFront = new Vector3(cx, topY, -16.162);

  // Two sturdy front bamboo A-frame legs sloping at WREATH_LEAN (-0.08 rad)
  const leftFoot = new Vector3(cx - 0.32, footY, -16.012);
  const rightFoot = new Vector3(cx + 0.32, footY, -16.012);
  pole("fu_easel_leg_l", leftFoot, apexFront, 0.018, bamboo);
  pole("fu_easel_leg_r", rightFoot, apexFront, 0.018, bamboo);

  // Dark-teak foot caps grounded solidly onto the reed mats
  for (const [side, fx, fz] of [
    ["l", leftFoot.x, leftFoot.z],
    ["r", rightFoot.x, rightFoot.z],
    ["back", cx, -16.58],
  ] as const) {
    const cap = CreateCylinder(
      `fu_easel_foot_${side}`,
      { diameterTop: 0.044, diameterBottom: 0.052, height: 0.045, tessellation: 12 },
      scene,
    );
    cap.position.set(fx, floorY + 0.012, fz);
    register(cap, teak);
  }

  // Rear kickstand leg (clear of protective thread at z = -16.80) + taut hemp spreader cord
  const rearFoot = new Vector3(cx, footY, -16.58);
  const apexRear = new Vector3(cx, 1.86, -16.165);
  pole("fu_easel_leg_rear", rearFoot, apexRear, 0.017, bamboo);
  pole(
    "fu_easel_spreader_cord",
    new Vector3(cx, 0.56, -16.058),
    new Vector3(cx, 0.56, -16.458),
    0.0045,
    rope,
  );

  // Lower horizontal stretcher bar & upper wreath support crossbar
  pole(
    "fu_easel_lower_bar",
    new Vector3(cx - 0.245, 0.56, -16.058),
    new Vector3(cx + 0.245, 0.56, -16.058),
    0.015,
    bamboo,
  );
  pole(
    "fu_easel_upper_bar",
    new Vector3(cx - 0.18, 1.56, -16.136),
    new Vector3(cx + 0.18, 1.56, -16.136),
    0.013,
    bamboo,
  );

  // Vertical center spine batten behind the portrait up to a turned top finial
  pole(
    "fu_easel_spine",
    new Vector3(cx, 0.56, -16.068),
    new Vector3(cx, 1.94, -16.176),
    0.014,
    teak,
  );
  const finial = CreateCylinder(
    "fu_easel_finial",
    { diameterTop: 0.012, diameterBottom: 0.03, height: 0.06, tessellation: 12 },
    scene,
  );
  finial.position.set(cx, 1.955, -16.177);
  finial.rotation.x = WREATH_LEAN;
  register(finial, teak);

  // Carved wooden top retaining cleat gripping the top of the portrait & wreath
  box("fu_easel_top_cleat", [0.055, 0.032, 0.048], [cx, 1.696, -16.112], teak, WREATH_LEAN);

  // Carved dark-teak portrait ledge / shelf cradling the bottom of Uncle Sok's portrait frame
  box("fu_easel_shelf", [0.48, 0.024, 0.088], [cx, 1.163, -16.078], teak, WREATH_LEAN);
  box("fu_easel_shelf_lip", [0.48, 0.016, 0.014], [cx, 1.182, -16.04], teak, WREATH_LEAN);

  // Two angled wooden corbel brackets beneath the shelf connecting solidly into the front legs
  for (const [side, bx] of [
    ["l", cx - 0.122],
    ["r", cx + 0.122],
  ] as const) {
    box(`fu_easel_corbel_${side}`, [0.024, 0.052, 0.068], [bx, 1.132, -16.09], teak, 0.35);
  }

  // Braided hemp lashing collars at crown apex, lower stretcher joints & shelf-leg joints
  lashCollar("fu_easel_lash_apex", new Vector3(cx, 1.855, -16.163), 0.032, 0.15, 0);
  lashCollar("fu_easel_lash_low_l", new Vector3(cx - 0.225, 0.56, -16.058), 0.021, 0, 0.17);
  lashCollar("fu_easel_lash_low_r", new Vector3(cx + 0.225, 0.56, -16.058), 0.021, 0, -0.17);
  lashCollar("fu_easel_lash_shelf_l", new Vector3(cx - 0.124, 1.15, -16.104), 0.021, 0, 0.17);
  lashCollar("fu_easel_lash_shelf_r", new Vector3(cx + 0.124, 1.15, -16.104), 0.021, 0, -0.17);
}

/** Places on the spoiled food that face up, for the flies. */
function perches(source: (prop: string) => Source, stage: FuneralStage): Perch[] {
  const random = seededRandom(77);
  const found: Perch[] = [];
  FUNERAL_PLACES.forEach((place, i) => {
    const count = FLIES.on[place.prop];
    if (!count) return;
    const { positions, normals } = source(place.prop).data;
    if (!positions || !normals) return;
    const at = setting(place, stage.rests[i]);
    const tall = Math.max(...Array.from(positions).filter((_, k) => k % 3 === 1));
    for (let tries = 0, made = 0; made < count && tries < 4000; tries++) {
      const k = Math.floor(random() * (positions.length / 3)) * 3;
      // On the food, not on the rim of the dish nor down its side.
      if (normals[k + 1] < 0.6 || positions[k + 1] < tall * 0.45) continue;
      if (Math.hypot(positions[k], positions[k + 2]) > place.half[0] * 0.85) continue;
      found.push({
        at: Vector3.TransformCoordinates(Vector3.FromArray(positions, k), at),
        up: Vector3.TransformNormal(Vector3.FromArray(normals, k), at).normalize(),
      });
      made++;
    }
  });
  return found;
}
