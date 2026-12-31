import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Constants } from "@babylonjs/core/Engines/constants";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { realiseInstances } from "@/core/areaLoader";
import { seededRandom } from "@/audio/synth";
import { useSoftFalloff } from "@/render/softLampFalloff";
import { girthRadius, trunkGirth } from "@/render/trunkGirth";
import { EXTRA, FOREARMS, VOTIVES, WATCHERS, yawTo, type WatcherKind } from "../data/oldShrine";
import { layShrineGrain } from "./shrineDetail";
import {
  COTTON_WEAVE_TILE_METRES,
  shrineCottonWeave,
  styleShrineGirlMaterial,
} from "./ShrineGirlPresence";
import { uvPerMetre } from "./ShopDetailPass";
import { buildShrineRite, type ShrineRiteModel } from "./ShrineRiteModel";
import {
  buildChamberBindings,
  cordBetween,
  defaultSeatedAnchors,
  hangTrail,
  stringShrine,
  type Hanger,
  type Limb,
  type SeatedBindingAnchors,
  type ShrineStrings,
  type ShrineWoods,
} from "./shrineStrings";

/** Past here there is nothing of it to see through the trees (m). */
const SIGHT = 34;
/** A candle's flame, wick to tip (m). */
const FLAME = { width: 0.025, height: 0.056 } as const;
/** Where the candles' light stands, from the middle of the house: low, before the doors. */
const GLOW = new Vector3(0.3, 0.84, 1.06);
/** Somebody sits on the floor in there, in the house's own frame (the model's axes). */
const SEAT = new Vector3(0.02, 0.853, -0.06);
/** Which of the twelve written strips hang over the clearing. */
const STRIPS = [0, 1, 2, 3, 5, 6, 7, 10] as const;

export interface ShrineAssets {
  readonly shrine: AssetContainer;
  readonly people: AssetContainer;
  /** The bamboo gate on the way there, and the candle altar (tools/areas/build-shrine-rite.py). */
  readonly rite: AssetContainer;
}

/** One of the straw people, or the shrine's white-dress girl. */
export interface Figure {
  readonly root: TransformNode;
  /** Moves subtly for breathing, sway and dissolve drift without overwriting `root.position`. */
  readonly body: TransformNode;
  /** Turns on the neck; 0 looks where the body does. */
  readonly head: TransformNode;
  readonly meshes: readonly Mesh[];
}

export interface OldShrineModel {
  /** +z is the way it faces; y 0 the ground. */
  readonly root: TransformNode;
  readonly meshes: Mesh[];
  readonly watchers: readonly Figure[];
  /** The small white one, in the house and in the ring; neither is there to begin with. */
  readonly seated: Figure;
  readonly standing: Figure;
  /** The same, on the trail; and one of the straw people that is not in the ring. */
  readonly passer: Figure;
  readonly follower: Figure;
  readonly rite: ShrineRiteModel;
  readonly light: PointLight;
  /** The shrine doors and bound cloth, inspectable while still tied shut. */
  readonly doors: readonly Mesh[];
  /** The thread wound through the rings and led to it from the trees, the web over the doors. */
  readonly tied: readonly Mesh[];
  readonly parted: readonly Mesh[];
  /** The red cords out over the clearing, and what hangs on them. */
  readonly strings: ShrineStrings;
  /** The cords in there that held whoever sat in the middle, once they hold nobody. */
  letGo(): void;
  /** Restores the inner cords to their tied state on checkpoint rollback. */
  holdAgain(): void;
  /** How far each leaf has come open (radians). */
  swing(left: number, right: number): void;
  /** Where the clay people look, in the world's yaw; null for the doors. */
  faceVotives(at: { x: number; z: number } | null): void;
  /** Draws the flames: how high each stands (0–1), turned to whoever looks. */
  readonly burn: Burn;
  /** The same for the nine on the altar. */
  readonly altarBurn: Burn;
  readonly candles: readonly Vector3[];
  /** Resolves once async close-up cloth/stone/bark detail maps (`layShrineGrain`) are bound. */
  readonly grainReady: Promise<void>;
  /** The light's shadows are drawn once: again, when something has moved. */
  redrawShadows(): void;
}

/** The three models, off the scene: awaited with the act's others. */
export async function loadOldShrine(scene: Scene): Promise<ShrineAssets> {
  const [shrine, people, rite] = await Promise.all(
    ["old_shrine", "ting_mong", "shrine_rite"].map((name) =>
      LoadAssetContainerAsync(`${import.meta.env.BASE_URL}assets/ep1/${name}.glb`, scene),
    ),
  );
  for (const asset of [shrine, people, rite]) {
    realiseInstances(asset);
    for (const material of asset.materials) {
      if (!(material instanceof PBRMaterial)) continue;
      material.maxSimultaneousLights = 8;
      if (/_yantra$/.test(material.name)) {
        // Old cloth a hand's breadth from a candle: some of the light comes through.
        material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
        material.alphaCutOff = 0.45;
        material.backFaceCulling = false;
        material.twoSidedLighting = true;
        material.metallicF0Factor = 0.3;
        // (The altar's and the gate's are nailed over wood, which it does not come through.)
        material.subSurface.isTranslucencyEnabled = asset !== rite;
        material.subSurface.translucencyIntensity = 0.25;
        // What comes through is the colour of the cloth, and nothing where the ink is.
        material.subSurface.useAlbedoToTintTranslucency = true;
        // The lantern is held an arm's length from it: the linen must not outshine the ink.
        material.albedoColor.set(0.5, 0.46, 0.42);
      }
      if (/_offering_/.test(material.name)) {
        styleShrineGirlMaterial(material);
        continue;
      }
      // Thread that has hung here for years, near black until a light finds it.
      if (/_cord$/.test(material.name)) {
        material.albedoColor.set(0.4, 0.18, 0.17);
        // Cotton has no shine: with one, a lantern held to it turns it pink. And it is dark
        // between its strands even where the light falls straight on it.
        material.metallicF0Factor = 0;
        material.ambientTextureImpactOnAnalyticalLights = 1;
        if (material.bumpTexture) material.bumpTexture.level = 1.4;
      }
      if (/_hair$/.test(material.name)) {
        // Wet black hair: a dull line of light along it, no more.
        material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
        material.metallicF0Factor = 0.3;
        material.roughness = 0.62;
        material.backFaceCulling = false;
      }
    }
  }
  return { shrine, people, rite };
}

/** Draws a set of flames: how high each stands (0–1), turned to whoever looks. */
export type Burn = (time: number, level: (candle: number) => number, eye: Vector3) => void;

/** A flame on each of `wicks` (in `root`'s frame), all in one draw. */
export function layFlames(
  scene: Scene,
  name: string,
  root: TransformNode,
  wicks: readonly Vector3[],
  material: PBRMaterial,
): Burn {
  const inverse = root.getWorldMatrix().clone().invert();
  const flames = CreatePlane(name, { size: 1 }, scene);
  flames.parent = root;
  flames.material = material;
  flames.thinInstanceSetBuffer("matrix", new Float32Array(wicks.length * 16), 16, false);
  flames.isPickable = false;
  flames.alwaysSelectAsActiveMesh = false;
  flames.addLODLevel(SIGHT, null);
  const eyeLocal = new Vector3();
  const [size, turn, spot, matrix] = [new Vector3(), new Quaternion(), new Vector3(), new Matrix()];
  const burn: Burn = (time, level, eye) => {
    Vector3.TransformCoordinatesToRef(eye, inverse, eyeLocal);
    wicks.forEach((wick, i) => {
      const high = level(i);
      const p = i * 2.399;
      const lively =
        0.9 + 0.09 * Math.sin(time * (7.1 + (i % 5)) + p) + 0.05 * Math.sin(time * 17.3 + p * 3);
      const height = FLAME.height * high * lively;
      size.set(FLAME.width * Math.sqrt(high) * (1.08 - 0.12 * lively), height, 1);
      const yaw = Math.atan2(wick.x - eyeLocal.x, wick.z - eyeLocal.z);
      Quaternion.RotationYawPitchRollToRef(yaw, 0, 0.07 * Math.sin(time * 3.1 + p), turn);
      spot.set(wick.x, wick.y + height * 0.36, wick.z);
      Matrix.ComposeToRef(size, turn, spot, matrix);
      flames.thinInstanceSetMatrixAt(i, matrix, i === wicks.length - 1);
    });
  };
  // Its bounds are those of the flames at their full height.
  burn(0, () => 1, root.getAbsolutePosition().add(new Vector3(0, 1.6, 6)));
  flames.thinInstanceRefreshBoundingInfo(false);
  burn(0, () => 0, root.getAbsolutePosition());
  return burn;
}

export function shrineFlameMaterial(scene: Scene): PBRMaterial {
  const texture = new DynamicTexture("T_old_shrine_flame", { width: 64, height: 128 }, scene, true);
  const c = texture.getContext() as unknown as CanvasRenderingContext2D;
  c.clearRect(0, 0, 64, 128);
  const tongue = (width: number, top: number, fill: CanvasGradient) => {
    c.fillStyle = fill;
    c.beginPath();
    c.moveTo(32, top);
    c.bezierCurveTo(32 + width * 0.5, top + 34, 32 + width, 82, 32 + width * 0.72, 104);
    c.bezierCurveTo(32 + width * 0.4, 117, 32 - width * 0.4, 117, 32 - width * 0.72, 104);
    c.bezierCurveTo(32 - width, 82, 32 - width * 0.5, top + 34, 32, top);
    c.fill();
  };
  const body = c.createRadialGradient(32, 84, 3, 32, 72, 52);
  body.addColorStop(0, "rgba(255, 226, 150, 0.95)");
  body.addColorStop(0.4, "rgba(255, 158, 52, 0.82)");
  body.addColorStop(0.8, "rgba(226, 84, 16, 0.3)");
  body.addColorStop(1, "rgba(190, 46, 4, 0)");
  tongue(19, 6, body);
  const core = c.createRadialGradient(32, 84, 1, 32, 78, 30);
  core.addColorStop(0, "rgba(255, 253, 238, 1)");
  core.addColorStop(0.6, "rgba(255, 234, 176, 0.75)");
  core.addColorStop(1, "rgba(255, 180, 80, 0)");
  tongue(11, 34, core);
  // Dark round the wick, with the blue of it at the foot.
  const foot = c.createRadialGradient(32, 106, 1, 32, 106, 11);
  foot.addColorStop(0, "rgba(74, 110, 220, 0.55)");
  foot.addColorStop(1, "rgba(40, 70, 200, 0)");
  c.fillStyle = foot;
  c.fillRect(16, 92, 32, 28);
  texture.hasAlpha = true;
  texture.update();
  const material = new PBRMaterial("M_old_shrine_flame", scene);
  material.unlit = true;
  material.albedoColor = Color3.Black();
  material.opacityTexture = texture;
  material.emissiveTexture = texture;
  material.emissiveColor = new Color3(2.5, 2.05, 1.5);
  material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  material.alphaMode = Constants.ALPHA_ADD;
  material.disableDepthWrite = true;
  material.backFaceCulling = false;
  return material;
}

/**
 * A straw person's forearms where threads are tied on, in the frame `toLocal` leads to. The
 * thread lies on the sleeve as it hangs there: measured from the cloth, cut across the arm.
 */
function limbsOf(kind: WatcherKind, worn: readonly Mesh[], toLocal: Matrix): Limb[] {
  const body = worn.find((mesh) => /_body/.test(mesh.name)) ?? worn[0];
  const own = (body.parent as TransformNode).computeWorldMatrix(true).multiply(toLocal);
  const cloth = body.computeWorldMatrix(true).multiply(toLocal);
  const positions = body.getVerticesData("position") ?? [];
  const indices = body.getIndices() ?? [];
  const { arms, tied } = FOREARMS[kind];
  return arms.map(([elbow, wrist]) => {
    const [from, to] = [elbow, wrist].map((p) =>
      Vector3.TransformCoordinates(Vector3.FromArray(p), own),
    );
    const at = Vector3.Lerp(from, to, tied);
    const y = to.subtract(from).normalize();
    const x = Vector3.Cross(y, Vector3.Forward()).normalize();
    const z = Vector3.Cross(x, y);
    const p = new Vector3();
    const near: number[] = [];
    for (let i = 0; i + 2 < indices.length; i += 3) {
      const one: number[] = [];
      for (let k = 0; k < 3; k++) {
        const v = indices[i + k] * 3;
        Vector3.TransformCoordinatesFromFloatsToRef(
          positions[v],
          positions[v + 1],
          positions[v + 2],
          cloth,
          p,
        );
        p.subtractInPlace(at);
        one.push(Vector3.Dot(p, x), Vector3.Dot(p, y), Vector3.Dot(p, z));
      }
      if (Math.hypot(one[0], one[1], one[2]) < 0.2) near.push(...one);
    }
    const girth = trunkGirth(near, { from: -0.02, to: 0.02, rings: 5 }, { x: 0, z: 0 }, 0.08);
    return {
      round: (turn, along, off) => {
        const r = (girth ? girthRadius(girth, turn, along) : 0.045) + off;
        return at
          .add(x.scale((girth?.x ?? 0) + Math.cos(turn) * r))
          .addInPlace(z.scale((girth?.z ?? 0) + Math.sin(turn) * r))
          .addInPlace(y.scale(along));
      },
    };
  });
}

/** A node under `parent` whose children keep the glTF's own axes, as the loader's root does. */
export function modelSpace(
  name: string,
  parent: TransformNode | null,
  scene: Scene,
): TransformNode {
  const node = new TransformNode(name, scene);
  node.parent = parent;
  node.rotationQuaternion = new Quaternion(0, 1, 0, 0);
  node.scaling.set(1, 1, -1);
  return node;
}

/**
 * Measures the seated white girl's actual wrist-cord coil and folded Sampot waistband envelope in
 * `seat` space directly from her live mesh vertices, falling back to measured glTF bounds.
 */
function measureSeatedAnchors(seated: Figure, seat: TransformNode): SeatedBindingAnchors {
  const fallback = defaultSeatedAnchors();
  seat.computeWorldMatrix(true);
  seated.root.computeWorldMatrix(true);
  const invSeat = seat.getWorldMatrix().clone().invert();
  const p = new Vector3();

  let minCordX = Infinity;
  let maxCordX = -Infinity;
  let cordYMinX = fallback.wristRight.y;
  let cordZMinX = fallback.wristRight.z;
  let cordYMaxX = fallback.wristLeft.y;
  let cordZMaxX = fallback.wristLeft.z;
  let maxCordZ = -Infinity;
  const frontKnot = fallback.wristFront.clone();
  let cordHits = 0;

  const waistPts: { x: number; z: number }[] = [];

  for (const mesh of seated.meshes) {
    const matName = mesh.material?.name ?? "";
    const isCord = /_cord$/.test(matName);
    const isDress = /_(body|skirt)$/.test(matName);
    if (!isCord && !isDress) continue;
    const positions = mesh.getVerticesData("position");
    if (!positions || positions.length < 9) continue;
    const toSeat = mesh.computeWorldMatrix(true).multiply(invSeat);
    for (let i = 0; i < positions.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(
        positions[i],
        positions[i + 1],
        positions[i + 2],
        toSeat,
        p,
      );
      if (isCord && p.y >= 0.48 && p.y <= 0.59) {
        cordHits++;
        if (p.x < minCordX) {
          minCordX = p.x;
          cordYMinX = p.y;
          cordZMinX = p.z;
        }
        if (p.x > maxCordX) {
          maxCordX = p.x;
          cordYMaxX = p.y;
          cordZMaxX = p.z;
        }
        if (p.z > maxCordZ) {
          maxCordZ = p.z;
          frontKnot.copyFrom(p);
        }
      } else if (isDress && p.y >= 0.345 && p.y <= 0.39) {
        waistPts.push({ x: p.x, z: p.z });
      }
    }
  }

  const wristFront = cordHits >= 12 ? frontKnot : fallback.wristFront;
  const wristLeft =
    cordHits >= 12
      ? new Vector3(maxCordX, cordYMaxX, Math.max(0.355, cordZMaxX))
      : fallback.wristLeft;
  const wristRight =
    cordHits >= 12
      ? new Vector3(minCordX, cordYMinX, Math.max(0.355, cordZMinX))
      : fallback.wristRight;

  if (waistPts.length < 24) {
    return {
      wristFront,
      wristLeft,
      wristRight,
      waistCenter: fallback.waistCenter,
      waistProfile: fallback.waistProfile,
    };
  }

  let sumX = 0;
  let sumZ = 0;
  for (const pt of waistPts) {
    sumX += pt.x;
    sumZ += pt.z;
  }
  const cx = sumX / waistPts.length;
  const cz = sumZ / waistPts.length;
  const bins = 32;
  const raw = new Array<number>(bins).fill(0);
  for (const pt of waistPts) {
    const dx = pt.x - cx;
    const dz = pt.z - cz;
    const r = Math.hypot(dx, dz);
    const a = ((Math.atan2(dz, dx) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const bin = Math.floor((a / (Math.PI * 2)) * bins) % bins;
    if (r > raw[bin]) raw[bin] = r;
  }
  // Fill any sparse angular bin from neighbors and pull convex-taut like real rope under tension.
  const filled = raw.map((v, i) => {
    if (v > 0.05) return v;
    for (let d = 1; d < bins / 2; d++) {
      const a = raw[(i - d + bins) % bins];
      const b = raw[(i + d) % bins];
      if (a > 0.05 && b > 0.05) return (a + b) * 0.5;
      if (a > 0.05) return a;
      if (b > 0.05) return b;
    }
    return fallback.waistProfile[i] ?? 0.16;
  });
  const taut = filled.map((v, i) => {
    let best = v;
    for (let k = 1; k <= 4; k++) {
      const c = Math.cos((k / bins) * Math.PI * 2) * 0.995;
      best = Math.max(best, filled[(i - k + bins) % bins] * c, filled[(i + k) % bins] * c);
    }
    return best;
  });
  const waistProfile = taut.map(
    (v, i) => 0.25 * taut[(i - 1 + bins) % bins] + 0.5 * v + 0.25 * taut[(i + 1) % bins],
  );

  return {
    wristFront,
    wristLeft,
    wristRight,
    waistCenter: new Vector3(cx, 0.365, cz),
    waistProfile,
  };
}

/**
 * The abandoned shrine: a leaning spirit house the size of a person, the fig's roots closed
 * over it like a hand, a face carved in its gable with the doorway for a mouth, candles melted
 * down its steps and little clay people in rows before it (tools/areas/build-old-shrine.py);
 * the red cord and yantra cloth it was shut with (build-shrine-bindings.py); and the straw
 * people that stand round it (build-ting-mong.py). Its own frame: +z is the way it faces.
 */
export function buildOldShrine(
  scene: Scene,
  assets: ShrineAssets,
  place: {
    at: Vector3;
    yaw: number;
    threadFrom: Vector3 | null;
    woods: ShrineWoods;
    groundAt: (x: number, z: number) => number;
    shadowMap: number;
    /** The clearing's floor, for the light to fall on and the figures' shadows with it. */
    floor: Mesh | null;
  },
): OldShrineModel {
  const root = new TransformNode("old_shrine", scene);
  root.position.copyFrom(place.at);
  root.rotation.y = place.yaw;
  root.computeWorldMatrix(true);
  const meshes: Mesh[] = [];
  const keep = (mesh: Mesh): Mesh => {
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    mesh.addLODLevel(SIGHT, null);
    meshes.push(mesh);
    return mesh;
  };

  // ------------------------------------------------------------- the house
  assets.shrine.addAllToScene();
  for (const node of assets.shrine.rootNodes) if (node.name === "__root__") node.parent = root;
  const find = (name: string): TransformNode => {
    const node = assets.shrine.getNodes().find((n) => n.name === name);
    if (!(node instanceof TransformNode)) throw new Error(`The old shrine has no ${name}`);
    return node;
  };
  const meshesOf = (node: TransformNode): Mesh[] =>
    node
      .getChildMeshes(false)
      .filter((mesh): mesh is Mesh => mesh instanceof Mesh && mesh.getTotalVertices() > 0);
  const shape = (name: string): Mesh[] => meshesOf(find(name));

  for (const name of ["front", "face", "platform", "walls", "roots", "wax", "cords", "hangings"])
    shape(`old_shrine_${name}`).forEach(keep);
  // Permanently disable the legacy baked straw-doll interior cords (`old_shrine_held`/`_cut`)
  // which pierced the realistic seated girl's stomach/lap; replaced below by physically anchored
  // procedural bindings fitted directly to her seated crossed wrists & wrapped Sampot waist!
  for (const legacy of [...shape("old_shrine_held"), ...shape("old_shrine_cut")]) {
    legacy.setEnabled(false);
    legacy.isVisible = false;
    legacy.isPickable = false;
  }
  const held: Mesh[] = [];
  const loose: Mesh[] = [];
  const letGo = (): void => {
    for (const mesh of held) mesh.setEnabled(false);
    for (const mesh of loose) mesh.setEnabled(true);
  };
  const holdAgain = (): void => {
    for (const mesh of held) mesh.setEnabled(true);
    for (const mesh of loose) mesh.setEnabled(false);
  };

  const doorMeshes: Mesh[] = [];
  const leaves = (["left", "right"] as const).map((side) => {
    const door = find(`old_shrine_door_${side}`);
    const parted = find(`old_shrine_parted_${side}`);
    const cloth = find(`old_shrine_cloth_${side}`);
    const shut = (door.rotationQuaternion ?? Quaternion.Identity()).clone();
    for (const mesh of meshesOf(door)) {
      keep(mesh);
      doorMeshes.push(mesh);
    }
    for (const mesh of meshesOf(cloth)) {
      keep(mesh);
      doorMeshes.push(mesh);
    }
    return { door, parted, cloth, shut, way: side === "left" ? -1 : 1 };
  });
  const swing = (left: number, right: number): void => {
    leaves.forEach(({ door, parted, cloth, shut, way }, n) => {
      const turned = shut.multiply(
        Quaternion.RotationAxis(Vector3.UpReadOnly, way * (n ? right : left)),
      );
      door.rotationQuaternion = turned;
      parted.rotationQuaternion = turned.clone();
      cloth.rotationQuaternion = turned.clone();
    });
  };
  const tied = [...shape("old_shrine_tied"), ...shape("old_shrine_web")].map(keep);
  const parted = [
    ...leaves.flatMap((leaf) => meshesOf(leaf.parted)),
    ...shape("old_shrine_ends"),
  ].map(keep);
  for (const mesh of parted) mesh.setEnabled(false);

  // ------------------------------------------------------------- the thread led to it
  const cord = shape("old_shrine_cords")[0].material!;
  if (place.woods.thread && cord instanceof PBRMaterial) {
    // Along the trail it is followed by what a lantern finds of it, so it has kept its red.
    const followed = cord.clone("M_old_forest_thread");
    followed.albedoColor.set(0.42, 0.24, 0.2);
    place.woods.thread.material = followed;
  }
  if (place.threadFrom) {
    const local = Vector3.TransformCoordinates(
      place.threadFrom,
      root.getWorldMatrix().clone().invert(),
    );
    const post = new Vector3(0.71 * Math.sign(local.x || 1), 1.47, 0.66);
    const knot = new Vector3(0.03 * Math.sign(local.x || 1), 1.31, 0.74);
    const led = (name: string, from: Vector3, to: Vector3, sag: number): Mesh =>
      keep(cordBetween(name, scene, { from, to, sag, radius: 0.0024 }, cord, root));
    led("old_shrine_thread", local, post, 0.07);
    // This last length goes with the knot when it parts.
    tied.push(led("old_shrine_thread_tied", post, knot, 0.05));
  }

  // ------------------------------------------------------------- the clay people
  /** Something set out many times over. Packing left it its own offset and scale: kept apart. */
  const copied = (name: string): Hanger => {
    const [mesh] = shape(name);
    const built = find(name).computeWorldMatrix(true).clone().invert();
    return { mesh, own: mesh.computeWorldMatrix(true).multiply(built) };
  };
  const clay = modelSpace("old_shrine_clay", root, scene);
  const doors = { x: 0, z: 0.4 };
  const rows = [0, 1, 2].map((kind) => {
    const { mesh, own } = copied(`old_shrine_votive_${kind}`);
    mesh.parent = clay;
    mesh.position.setAll(0);
    mesh.rotationQuaternion = Quaternion.Identity();
    mesh.scaling.setAll(1);
    const sitters = VOTIVES.filter((v) => v.kind === kind);
    mesh.thinInstanceSetBuffer("matrix", new Float32Array(sitters.length * 16), 16, false);
    return { mesh: keep(mesh), own, sitters };
  });
  const faceVotives = (at: { x: number; z: number } | null): void => {
    const centre = at
      ? Vector3.TransformCoordinates(
          new Vector3(at.x, place.at.y, at.z),
          root.getWorldMatrix().clone().invert(),
        )
      : doors;
    for (const { mesh, own, sitters } of rows) {
      sitters.forEach((sitter, i) => {
        const yaw = yawTo(sitter, centre) + sitter.askew;
        // In the model's axes x, and with it every yaw, runs the other way.
        const matrix = own.multiply(
          Matrix.Compose(
            new Vector3(sitter.scale, sitter.scale, sitter.scale),
            Quaternion.RotationAxis(Vector3.UpReadOnly, -yaw),
            new Vector3(-sitter.x, sitter.y, sitter.z),
          ),
        );
        mesh.thinInstanceSetMatrixAt(i, matrix, i === sitters.length - 1);
      });
      mesh.thinInstanceRefreshBoundingInfo(false);
    }
  };
  faceVotives(null);

  // ------------------------------------------------------------- the straw people
  const people = assets.people.getNodes();
  const figure = (name: string, parts: readonly string[], heads: readonly string[]): Figure => {
    const holder = new TransformNode(`old_shrine_${name}`, scene);
    const torso = new TransformNode(`${holder.name}_torso`, scene);
    torso.parent = holder;
    const body = modelSpace(`${holder.name}_body`, torso, scene);
    const neck = new TransformNode(`${holder.name}_neck`, scene);
    neck.parent = holder;
    const head = modelSpace(`${holder.name}_head`, neck, scene);
    const worn: Mesh[] = [];
    const wear = (part: string, parent: TransformNode, turns: boolean) => {
      const source = people.find((n) => n.name === part);
      if (!(source instanceof TransformNode)) throw new Error(`No straw ${part}`);
      if (turns) neck.position.set(-source.position.x, source.position.y, source.position.z);
      const from = source.computeWorldMatrix(true).clone().invert();
      for (const mesh of meshesOf(source)) {
        const copy = mesh.clone(`${holder.name}_${part}`, parent, true);
        // Straw and the cord round it are one shape in two materials: each hangs from that
        // shape's own node, and takes its place and size along.
        copy.rotationQuaternion = new Quaternion();
        mesh
          .computeWorldMatrix(true)
          .multiply(from)
          .decompose(copy.scaling, copy.rotationQuaternion, copy.position);
        keep(copy);
        worn.push(copy);
      }
    };
    for (const part of parts) wear(part, body, false);
    for (const part of heads) wear(part, head, true);
    return { root: holder, body: torso, head: neck, meshes: worn };
  };
  const straw = (kind: WatcherKind, name: string) =>
    figure(name, [`ting_mong_${kind}_body`, `ting_mong_${kind}_straw`], [`ting_mong_${kind}_head`]);
  const clonedOfferingMaterials: PBRMaterial[] = [];
  const cottonWeaveViews: Texture[] = [];
  const white = (pose: "sitting" | "standing", name: string = pose): Figure => {
    const built = figure(
      name,
      [`ting_mong_offering_${pose}_body`, `ting_mong_offering_${pose}_straw`],
      [`ting_mong_offering_${pose}_head`, `ting_mong_offering_${pose}_hair`],
    );
    // Give each apparition (seated, standing, passer) its own cloned PBR materials (sharing textures)
    // so smooth depth-prepass dissolves never interfere across apparitions. Dress materials bind our
    // fine 1.25 mm woven cotton detailMap (calibrated via uvPerMetre) instead of coarse burlap os_cloth.
    const clones = new Map<PBRMaterial, PBRMaterial>();
    const clothMeshes = new Map<PBRMaterial, Mesh[]>();
    for (const mesh of built.meshes) {
      const src = mesh.material;
      if (!(src instanceof PBRMaterial)) continue;
      let mat = clones.get(src);
      if (!mat) {
        const suffix =
          src.name.match(
            /_(face|skin|eyes|hair_base|hair|lashes|brows|teeth|cord|buttons|trim|skirt|body)$/,
          )?.[1] ?? "part";
        const cloneName =
          suffix === "body"
            ? `M_ting_mong_offering_${name}_body`
            : `M_ting_mong_offering_${name}_${suffix}`;
        mat = src.clone(cloneName);
        styleShrineGirlMaterial(mat);
        clones.set(src, mat);
        clonedOfferingMaterials.push(mat);
      }
      mesh.material = mat;
      if (/_(body|skirt|trim)$/.test(mat.name)) {
        const list = clothMeshes.get(mat);
        if (list) list.push(mesh);
        else clothMeshes.set(mat, [mesh]);
      }
    }
    const baseWeave = shrineCottonWeave(scene);
    if (baseWeave._texture) {
      for (const [mat, targetMeshes] of clothMeshes) {
        const density = uvPerMetre(targetMeshes);
        if (!density) continue;
        const repeat = Math.max(48, Math.min(160, 1 / (density * COTTON_WEAVE_TILE_METRES)));
        const view = new Texture(null, scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
        view._texture = baseWeave._texture;
        baseWeave._texture.incrementReferences();
        view.name = `T_cotton_weave_${mat.name}`;
        view.wrapU = view.wrapV = Texture.WRAP_ADDRESSMODE;
        view.anisotropicFilteringLevel = 8;
        view.uScale = view.vScale = repeat;
        cottonWeaveViews.push(view);
        mat.detailMap.texture = view;
      }
    }
    return built;
  };
  for (const material of assets.people.materials) scene.addMaterial(material);
  for (const texture of assets.people.textures) scene.addTexture(texture);
  scene.onDisposeObservable.addOnce(() => {
    for (const view of cottonWeaveViews) view.dispose();
    for (const mat of clonedOfferingMaterials) mat.dispose(true, false);
    assets.people.dispose();
  });
  /** Sets a figure down at a place in the shrine's frame, looking along `yaw` in it. */
  const set = (made: Figure, x: number, z: number, yaw: number, sunk: number) => {
    const at = Vector3.TransformCoordinates(new Vector3(x, 0, z), root.getWorldMatrix());
    made.root.position.set(at.x, place.groundAt(at.x, at.z) - sunk, at.z);
    made.root.rotation.y = place.yaw + yaw;
  };
  const watchers = WATCHERS.map((spot, n) => {
    const made = straw(spot.kind, `watcher_${n}`);
    set(made, spot.x, spot.z, yawTo(spot, { x: 0, z: 0.5 }), spot.sunk);
    [made.root.rotation.x, made.root.rotation.z] = spot.lean;
    return made;
  });
  const standing = white("standing");
  // Turned to the one path out.
  set(standing, EXTRA.x, EXTRA.z, yawTo(EXTRA, { x: 0.1, z: 0.4 }), 0);
  const seated = white("sitting");
  const passer = white("standing", "passer");
  const follower = straw("man", "follower");
  // On the house's floor, and out of true with it.
  const walls = find("old_shrine_walls");
  const floor = new TransformNode("old_shrine_floor", scene);
  floor.parent = walls.parent;
  floor.position.copyFrom(walls.position);
  floor.rotationQuaternion = walls.rotationQuaternion?.clone() ?? Quaternion.Identity();
  const seat = modelSpace("old_shrine_seat", floor, scene);
  seat.position.copyFrom(SEAT);
  seated.root.parent = seat;

  // Measure the seated girl's live crossed-wrist cord & Sampot waistband in `seat` space so the
  // interior red ritual bindings tie cleanly to her actual wrist coil and wrap outside her waist
  // with zero body/lap/stomach penetration (automatically tracking future 2K sculpt updates!).
  const seatedAnchors = measureSeatedAnchors(seated, seat);
  const chamberBindings = buildChamberBindings(scene, seat, cord, seatedAnchors);
  held.push(keep(chamberBindings.held));
  loose.push(keep(chamberBindings.cut));

  for (const one of [standing, seated, passer]) one.root.setEnabled(false);

  // ------------------------------------------------------------- red cord, out to the trees
  const strips = STRIPS.map((k) => copied(`old_shrine_strip_${k}`));
  const toLocal = root.getWorldMatrix().clone().invert();
  const trail = hangTrail(
    scene,
    place.woods.led,
    strips,
    modelSpace("old_shrine_trail", null, scene),
  );
  for (const mesh of trail) mesh.addLODLevel(SIGHT, null);
  const strings = stringShrine(scene, {
    root,
    holder: modelSpace("old_shrine_strung", root, scene),
    tie: (name) => {
      const node = find(`old_shrine_tie_${name}`);
      node.computeWorldMatrix(true);
      return Vector3.TransformCoordinates(node.getAbsolutePosition(), toLocal);
    },
    posts: place.woods.posts,
    limbs: watchers.flatMap(({ meshes: worn }, n) => limbsOf(WATCHERS[n].kind, worn, toLocal)),
    strips,
    dolls: [0, 1].map((k) => copied(`old_shrine_effigy_${k}`)),
    cord,
  });
  strings.meshes.forEach(keep);

  // ------------------------------------------------------------- the gate and the candle altar
  const rite = buildShrineRite(scene, assets.rite, { root, groundAt: place.groundAt, keep });

  // ------------------------------------------------------------- candlelight
  const inverse = root.getWorldMatrix().clone().invert();
  const candles = assets.shrine
    .getNodes()
    .filter((n): n is TransformNode => /^old_shrine_wick_\d+$/.test(n.name))
    .map((n) => {
      n.computeWorldMatrix(true);
      return Vector3.TransformCoordinates(n.getAbsolutePosition(), inverse);
    });
  const flame = shrineFlameMaterial(scene);
  const burn = layFlames(scene, "old_shrine_flame", root, candles, flame);

  const light = new PointLight("old_shrine_candlelight", GLOW.clone(), scene);
  light.parent = root;
  light.diffuse.set(1, 0.47, 0.15);
  light.specular.set(0.5, 0.25, 0.09);
  light.range = 11;
  // Forty flames along two metres of step, not one point: they do not burn out what is near.
  useSoftFalloff(light);
  // The trail gate passer stands ~40 m away and never enters shrine candlelight range.
  const passerSet = new Set<Mesh>(passer.meshes);
  const shrineLit = meshes.filter((mesh) => !passerSet.has(mesh));
  light.includedOnlyMeshes = place.floor ? [...shrineLit, place.floor] : shrineLit;
  light.shadowMinZ = 0.12;
  light.shadowMaxZ = 11;
  const shadows = place.shadowMap > 0 ? new ShadowGenerator(place.shadowMap, light) : null;
  light.shadowEnabled = shadows !== null;
  const apparitionSet = new Set<Mesh>([
    ...seated.meshes,
    ...standing.meshes,
    ...passer.meshes,
    ...held,
    ...loose,
  ]);
  if (shadows) {
    if (place.floor) place.floor.receiveShadows = true;
    shadows.usePoissonSampling = true;
    shadows.bias = 0.002;
    shadows.normalBias = 0.006;
    shadows.darkness = 0.04;
    const map = shadows.getShadowMap()!;
    // Not the wax (light stands in among it) nor the transient apparitions/bindings.
    map.renderList = shrineLit.filter(
      (mesh) => !apparitionSet.has(mesh) && !/wax|thread|strung|gate|hurdle|knot/.test(mesh.name),
    );
    map.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
  }
  // Exclude the shrine girl's tailored cotton attire from coarse burlap `os_cloth` (`hessian_230`);
  // her dress uses our synchronous fine 1.25 mm Cambodian woven cotton detailMap instead!
  const grainTargets = meshes.filter((mesh) => !apparitionSet.has(mesh));
  const grainReady = layShrineGrain(scene, grainTargets).catch((error: unknown) =>
    console.warn("[OldShrine]", error),
  );
  const random = seededRandom(86121);
  for (const { root: holder } of watchers) holder.rotation.y += (random() - 0.5) * 0.12;

  return {
    root,
    meshes,
    watchers,
    seated,
    standing,
    passer,
    follower,
    rite,
    light,
    doors: doorMeshes,
    tied,
    parted,
    strings,
    letGo,
    holdAgain,
    swing,
    faceVotives,
    burn,
    candles,
    altarBurn: layFlames(scene, "old_shrine_altar_flame", rite.altar, rite.wicks, flame),
    grainReady,
    redrawShadows: () => shadows?.getShadowMap()?.resetRefreshCounter(),
  };
}
