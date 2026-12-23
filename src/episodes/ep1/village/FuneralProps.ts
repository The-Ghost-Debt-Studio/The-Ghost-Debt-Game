import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import type { Material } from "@babylonjs/core/Materials/material";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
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
  type FuneralPlace,
  type FuneralRest,
} from "../data/funeralProps";
import { FuneralFlies, type Perch } from "./FuneralFlies";
import { boxUvs } from "./FuneralTextures";
import { dropPieces, LevelParts, pieces } from "./LevelParts";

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

  // The wreath leans on bamboo, not on gilt.
  const easel = named(/^fu_wreath_leg_/);
  if (easel.length) {
    const bamboo = parts.own("M_fu_easel_bamboo", {
      map: "bamboo_culm",
      metres: 0.3,
      tint: "#8f7a5a",
      roughness: 0.74,
    });
    for (const mesh of easel) {
      boxUvs(mesh, 0.3);
      mesh.material = bamboo;
    }
  }
  return { cups, rests };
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

    // The wreath and its ribbon swing when Sok's picture does: each keeps its own place.
    const wreath = add(build("fu_wreath_flowers", [{ prop: "fu_wreath_flowers", at: here }]));
    wreath.position.set(WREATH.x, WREATH.y, WREATH.z);
    const bow = add(build("fu_wreath_bow_l", [{ prop: "fu_wreath_bow_l", at: here }]));
    bow.position.set(WREATH_BOW.x, WREATH_BOW.y, WREATH_BOW.z);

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
