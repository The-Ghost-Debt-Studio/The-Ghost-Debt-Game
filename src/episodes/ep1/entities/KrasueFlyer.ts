import type { Scene } from "@babylonjs/core/scene";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import { loadCachedGlb, realiseInstances } from "@/core/areaLoader";
import { krasueScreamMouth } from "@/shared/entities/krasueExpression";
import { KrasueGlide, STRAND_STEP, Strand, type StrandSpec } from "./krasueMotion";
import {
  GHOST_SHADOW_CHARCOAL,
  ghostDissolveCurves,
  ghostShadowMistTexture,
} from "./whiteGhostLook";

const assets = new WeakMap<Scene, AssetContainer>();

/** Each lock of hair: wet and heavy, stiff at the scalp, looser at the tips, combed by the air. */
const HAIR: Omit<StrandSpec, "seed"> = {
  stiffness: [0, 95, 62, 42, 30, 22],
  drag: 2.4,
  gravity: 1.1,
  wind: 1.6,
  slack: [0, 0.07, 0.16, 0.26, 0.36, 0.45],
  slackRatio: 0.22,
};
/** The viscera: heavy, hanging, a pendulum that swings long after the head has stopped. */
const GUT: Omit<StrandSpec, "seed"> = {
  stiffness: [0, 16, 13, 11, 10, 9],
  drag: 1.25,
  gravity: 0,
  wind: 0.35,
  slack: [0, 0.1, 0.22, 0.34, 0.46, 0.55],
  slackRatio: 0.6,
};

interface Chain {
  nodes: TransformNode[];
  /** Each joint's rest rotation and its child's offset in the joint's own frame. */
  rest: Quaternion[];
  child: Vector3[];
  /** What carries the chain's rest shape: the head (hair) or the throat (viscera). */
  anchor: TransformNode;
  restInAnchor: Vector3[];
  targets: Vector3[];
  strand: Strand;
  gut: boolean;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Episode 1's Krasue: the user's model (tools/characters/build-krasue.py), every joint
 * moved here, with no clips. Its flight is the brain's, smoothed into something with
 * weight (KrasueGlide): it leans into a swoop, banks round a turn, bobs as it hangs in
 * the air. The head turns on the neck to find Sora and tilts as it watches; the jaw works;
 * the hair streams behind and lifts in the gusts; the viscera hang and swing under it and
 * settle late; the heart beats and the lungs fill. A pale glow travels with it and lights
 * the window frames as it comes.
 */
export class KrasueFlyer {
  readonly root: TransformNode;
  readonly meshes: AbstractMesh[];
  readonly ready = true;
  /** The bioluminescent organ light that travels with it (green when drifting, red when alerted). */
  readonly glow: PointLight;
  /** 0 = sickly emerald-green (drifting/feeding over rice paddies), 1 = deep blood-red (alerted). */
  redness = 0;
  mouthOpen = 0;
  /** Her light on what is round her, over its usual 1: more when only the light is to be seen. */
  spill = 1;
  private readonly scene: Scene;
  private readonly glowCore: Mesh;
  private readonly glowHalo: Mesh;
  private readonly glowCoreMat: StandardMaterial;
  private readonly glowHaloMat: StandardMaterial;
  private readonly mistMat: PBRMaterial;
  private readonly mistPlanes: Mesh[];
  private readonly visceraMist: ParticleSystem | null = null;
  private readonly glide = new KrasueGlide();
  private readonly chains: Chain[] = [];
  private readonly head: TransformNode;
  private readonly jaw: TransformNode;
  private readonly heart: TransformNode | null;
  private readonly lungs: TransformNode[];
  private readonly headRest: Quaternion;
  private readonly jawRest: Quaternion;
  /** Armature-space rest rotations of the head's and the jaw's parents. */
  private readonly headFrame: Quaternion;
  private readonly jawFrame: Quaternion;
  private readonly throat: TransformNode;
  private readonly materials: PBRMaterial[] = [];
  private readonly baseAlbedos: Color3[] = [];
  private readonly gutOffsets: Vector3[] = [];
  private readonly forward = new Vector3(0, 0, 1);
  private readonly up = new Vector3(0, 1, 0);
  private readonly look = Quaternion.Identity();
  private yaw = 0;
  private yawSpeed = 0;
  private lastTime = -1;
  private wasEnabled = false;
  private accumulator = 0;
  private visible = 0;
  private _presence = 0;
  private wantVisible = false;
  private excludedFromPrePass = false;
  private watch = 0;
  private mauled = 0;
  /** The wall it hovers at: its body never drifts nearer than the brain's point. */
  private readonly wall = { centre: new Vector3(), normal: new Vector3(), set: false };
  private readonly refreshCache = new Map<TransformNode, TransformNode[]>();
  private readonly simYaw = new Quaternion();

  static async prepare(scene: Scene): Promise<void> {
    if (assets.has(scene)) return;
    const container = await loadCachedGlb(
      `${import.meta.env.BASE_URL}assets/ep1/krasue.glb`,
      scene,
      "ep1_krasue",
    );
    realiseInstances(container);
    assets.set(scene, container);
    scene.onDisposeObservable.addOnce(() => container.dispose());
  }

  constructor(scene: Scene) {
    const asset = assets.get(scene);
    if (!asset) throw new Error("Prepare the Krasue GLB before constructing its encounter");
    this.scene = scene;
    this.root = new TransformNode("krasue", scene);
    this.root.rotationQuaternion = Quaternion.Identity();
    asset.addAllToScene();
    // The model faces glTF +Z, which the loader's root keeps as +Z here.
    for (const node of [...asset.transformNodes, ...asset.meshes])
      if (!node.parent) node.parent = this.root;
    this.meshes = asset.meshes.filter((m) => m.getTotalVertices() > 0);
    for (const mesh of this.meshes) {
      mesh.isPickable = false;
      // A skinned mesh keeps its bind-pose bounds: never cull the streaming hair.
      mesh.alwaysSelectAsActiveMesh = true;
      mesh.alphaIndex = 12;
    }
    for (const material of asset.materials) {
      if (!(material instanceof PBRMaterial)) continue;
      // As many as WebGPU allows. In flight nine lights reach it; the faint rim, switched
      // on last, is the one left out (Babylon appends a light enabled later to the list).
      material.maxSimultaneousLights = 8;
      material.useAlphaFromAlbedoTexture = false;
      // Pre-configured upfront for zero-recompile C2 dissolve when materializing/vanishing in dark mist.
      material.transparencyMode = null;
      material.needDepthPrePass = true;
      material.useRadianceOverAlpha = false;
      material.useSpecularOverAlpha = false;
      material.enableSpecularAntiAliasing = true;
      material.emissiveIntensity = 0.3;
      // Wet rain-slicked sheen on hanging viscera and damp hair in monsoon night air
      material.clearCoat.isEnabled = true;
      material.clearCoat.intensity = 0.62;
      material.clearCoat.roughness = 0.14;
      this.materials.push(material);
      this.baseAlbedos.push(material.albedoColor.clone());
    }
    const byName = new Map(asset.transformNodes.map((n) => [n.name, n]));
    const node = (name: string) => {
      const found = byName.get(name);
      if (!found) throw new Error(`The Krasue GLB has no joint ${name}`);
      if (!found.rotationQuaternion)
        found.rotationQuaternion = Quaternion.FromEulerVector(found.rotation);
      return found;
    };
    this.head = node("krasue_head");
    this.jaw = node("krasue_jaw");
    this.throat = node("krasue_root");
    this.heart = byName.get("krasue_heart") ?? null;
    this.lungs = ["krasue_lung_L", "krasue_lung_R"].flatMap((n) => byName.get(n) ?? []);
    this.headRest = this.head.rotationQuaternion!.clone();
    this.jawRest = this.jaw.rotationQuaternion!.clone();
    this.headFrame = armatureRotation(this.head.parent as TransformNode);
    this.jawFrame = armatureRotation(this.head);
    this.refresh(this.root);

    const chain = (names: string[], anchor: TransformNode, gut: boolean, seed: number) => {
      const nodes = names.map(node);
      const spec = { ...(gut ? GUT : HAIR), seed };
      const restInAnchor = nodes.map((n) =>
        Vector3.TransformCoordinates(
          n.getAbsolutePosition(),
          Matrix.Invert(anchor.getWorldMatrix()),
        ),
      );
      this.chains.push({
        nodes,
        rest: nodes.map((n) => n.rotationQuaternion!.clone()),
        child: nodes.map((_, i) => (nodes[i + 1] ? nodes[i + 1].position.clone() : Vector3.Zero())),
        anchor,
        restInAnchor,
        targets: nodes.map(() => new Vector3()),
        strand: new Strand(nodes.length, spec),
        gut,
      });
    };
    // Strands by their bearing round the head (short hair by the face has none).
    for (const k of [...byName.keys()]
      .map((n) => /^krasue_hair_(\d+)_0$/.exec(n)?.[1])
      .filter((k): k is string => k !== undefined)
      .sort((a, b) => Number(a) - Number(b))) {
      const names: string[] = [];
      for (let j = 0; byName.has(`krasue_hair_${k}_${j}`); j++) names.push(`krasue_hair_${k}_${j}`);
      names.push(`krasue_hair_${k}_end`);
      chain(names, this.head, false, Number(k) * 1.37);
    }
    const gut: string[] = [];
    for (let j = 0; byName.has(`krasue_gut_${j}`); j++) gut.push(`krasue_gut_${j}`);
    gut.push("krasue_gut_end");
    chain(gut, this.throat, true, 7.1);
    // The viscera hang from the throat whatever the head does: their rest places are
    // kept relative to it, turned only with the heading.
    const top = this.throat.getAbsolutePosition();
    for (const n of gut.map(node)) this.gutOffsets.push(n.getAbsolutePosition().subtract(top));

    // Moonlight caught on the face from the side, and a cold rim behind it: its own.
    const key = new PointLight("krasue_moonlit_face", new Vector3(-0.45, 0.5, 0.95), scene);
    key.parent = this.root;
    key.diffuse.set(0.55, 0.65, 0.61);
    key.specular.set(0.12, 0.14, 0.13);
    key.intensity = 1.0;
    key.range = 3.4;
    key.renderPriority = 10;
    key.includedOnlyMeshes = this.meshes;
    const rim = new PointLight("krasue_moon_rim", new Vector3(0.5, -0.3, -0.8), scene);
    rim.parent = this.root;
    rim.diffuse.set(0.33, 0.43, 0.46);
    rim.specular.set(0.28, 0.34, 0.36);
    rim.intensity = 0.75;
    rim.range = 3.2;
    rim.renderPriority = 10;
    rim.includedOnlyMeshes = this.meshes;
    // The bioluminescent organ light that travels with it: casts eerie emerald-green across
    // her wet organs and the flooded paddies when calm, shifting to blood-red when attacking.
    // Never disabled (only dimmed to 0 when away so shaders never recompile).
    // It lights her own body only (and what `lightAround` adds): lit everywhere, this
    // light, dark nearly all night, took a slot from every mesh in the village and the
    // sky and the candles lost theirs (December 2026).
    this.glow = new PointLight("krasue_glow", Vector3.Zero(), scene);
    this.glow.diffuse.set(0.16, 0.96, 0.42);
    this.glow.specular.set(0.14, 0.72, 0.32);
    this.glow.intensity = 0;
    this.glow.range = 18;
    this.glow.renderPriority = 8;
    this.glow.includedOnlyMeshes = [...this.meshes];
    this.glow.shadowEnabled = false;

    // Subtle internal organ core tucked inside the heart cluster (no artificial floating ball)
    // + soft atmospheric radial halo so her sculpted face, black hair, and wet crimson viscera stay crisp.
    const coreMat = new StandardMaterial("M_krasue_organ_core", scene);
    coreMat.disableLighting = true;
    coreMat.diffuseColor = Color3.Black();
    coreMat.emissiveColor = new Color3(0.2, 0.96, 0.42);
    coreMat.alpha = 0.24;
    this.glowCoreMat = coreMat;
    this.glowCore = CreateSphere("krasue_organ_core", { diameter: 0.08, segments: 10 }, scene);
    this.glowCore.parent = this.root;
    this.glowCore.position.set(0, -0.43, -0.02);
    this.glowCore.material = coreMat;
    this.glowCore.isPickable = false;

    const haloTex = new DynamicTexture("T_krasue_halo_soft", 128, scene, true);
    const hctx = haloTex.getContext();
    const grad = hctx.createRadialGradient(64, 64, 2, 64, 64, 62);
    grad.addColorStop(0, "rgba(255,255,255,0.85)");
    grad.addColorStop(0.24, "rgba(255,255,255,0.34)");
    grad.addColorStop(0.56, "rgba(255,255,255,0.08)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    hctx.fillStyle = grad;
    hctx.fillRect(0, 0, 128, 128);
    haloTex.hasAlpha = true;
    haloTex.update();

    const haloMat = new StandardMaterial("M_krasue_organ_halo", scene);
    haloMat.disableLighting = true;
    haloMat.diffuseColor = Color3.Black();
    haloMat.opacityTexture = haloTex;
    // No emissive texture: it is added to the colour, not multiplied, and turned the halo grey.
    haloMat.emissiveColor = new Color3(0.14, 0.96, 0.4);
    haloMat.alpha = 0.24;
    haloMat.alphaMode = Constants.ALPHA_ADD;
    haloMat.disableDepthWrite = true;
    haloMat.backFaceCulling = false;
    this.glowHaloMat = haloMat;
    this.glowHalo = CreatePlane("krasue_organ_halo", { size: 1.55 }, scene);
    this.glowHalo.billboardMode = Mesh.BILLBOARDMODE_ALL;
    this.glowHalo.parent = this.root;
    this.glowHalo.position.set(0, -0.43, -0.04);
    this.glowHalo.material = haloMat;
    this.glowHalo.isPickable = false;

    // Subtle bioluminescent mist & wet droplets trailing downward from her hanging viscera
    if (typeof document !== "undefined") {
      const drip = new ParticleSystem("krasue_viscera_drip", 45, scene);
      drip.particleTexture = haloTex;
      drip.emitter = this.glowCore;
      drip.minEmitBox.set(-0.14, -0.25, -0.14);
      drip.maxEmitBox.set(0.14, 0.05, 0.14);
      drip.direction1 = new Vector3(-0.12, -0.7, -0.12);
      drip.direction2 = new Vector3(0.12, -1.25, 0.12);
      drip.gravity = new Vector3(0, -1.8, 0);
      drip.minEmitPower = 0.15;
      drip.maxEmitPower = 0.42;
      drip.minLifeTime = 0.45;
      drip.maxLifeTime = 1.05;
      drip.minSize = 0.035;
      drip.maxSize = 0.11;
      drip.color1 = new Color4(0.14, 0.96, 0.42, 0.32);
      drip.color2 = new Color4(0.08, 0.65, 0.25, 0.2);
      drip.colorDead = new Color4(0.02, 0.15, 0.06, 0);
      drip.blendMode = ParticleSystem.BLENDMODE_ADD;
      drip.emitRate = 0;
      drip.start();
      this.visceraMist = drip;
    }

    // Subtle dark monsoon shadow-mist veil wisps shrouding her neck & viscera while materializing/vanishing
    const mistTex = ghostShadowMistTexture(scene);
    this.mistMat = new PBRMaterial("M_krasue_shadow_mist", scene);
    this.mistMat.unlit = true;
    this.mistMat.albedoColor = Color3.Black();
    this.mistMat.emissiveTexture = mistTex;
    this.mistMat.opacityTexture = mistTex;
    this.mistMat.emissiveColor = new Color3(0.04, 0.055, 0.045);
    this.mistMat.alpha = 0;
    this.mistMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.mistMat.alphaMode = Constants.ALPHA_COMBINE;
    this.mistMat.disableDepthWrite = true;
    this.mistMat.backFaceCulling = false;

    this.mistPlanes = [
      { y: -0.18, size: 1.05 },
      { y: -0.52, size: 0.92 },
    ].map((spec, idx) => {
      const plane = CreatePlane(`krasue_shadow_mist_${idx}`, { size: spec.size }, scene);
      plane.billboardMode = Mesh.BILLBOARDMODE_ALL;
      plane.parent = this.root;
      plane.position.set(0, spec.y, -0.02);
      plane.material = this.mistMat;
      plane.alphaIndex = 20;
      plane.isPickable = false;
      plane.receiveShadows = false;
      plane.setEnabled(false);
      return plane;
    });

    scene.onBeforeRenderObservable.add(() => {
      if (!this.root.isEnabled()) {
        this.glow.intensity = 0;
        if (this.visceraMist) this.visceraMist.emitRate = 0;
      }
    });
    scene.onDisposeObservable.addOnce(() => this.syncPrePass(false));
    this.hideInstant();
  }

  /** Current C2 apparition presence (`0` dissolved .. `1` solid). */
  get presence(): number {
    return this._presence;
  }

  /**
   * Smoothly transitions the Krasue in (`0 -> 1`) or out (`1 -> 0`) through dark monsoon mist
   * with zero runtime shader recompiles. During a dissolve, her pale face melts into darkness
   * slightly before her bioluminescent heart & hanging viscera light extinguishes.
   */
  setTargetVisible(want: boolean, dt: number, fast = false): void {
    this.wantVisible = want;
    const step = Math.max(0, Math.min(0.1, dt));
    const rate = want ? (fast ? 3.2 : 1.35) : fast ? 2.4 : 1.05;
    const goal = want ? 1 : 0;
    const delta = goal - this._presence;
    if (Math.abs(delta) <= rate * step) this._presence = goal;
    else this._presence += Math.sign(delta) * rate * step;
    this.applyPresence(this._presence);
  }

  /** Instantly hides the Krasue (used on checkpoint resets, episode dawn, or post-catch blackout). */
  hideInstant(): void {
    this.wantVisible = false;
    this._presence = 0;
    this.visible = 0;
    this.applyPresence(0, 0);
  }

  /** Applies exact C2 dissolve curves (`0..1`), shadow-mist wisps, and PrePass exclusions. */
  applyPresence(value: number, mistOverride?: number): void {
    const curves = ghostDissolveCurves(value);
    this._presence = curves.alpha;
    const mist = mistOverride !== undefined ? Math.max(0, Math.min(1, mistOverride)) : curves.mist;
    const showBody = curves.alpha > 0.002;
    const showMist = mist > 0.002;
    const shouldEnable = showBody || showMist;
    const solid = curves.alpha >= 1 - 1e-4;

    this.syncPrePass(showBody && !solid);
    for (const mesh of this.meshes) {
      mesh.isVisible = showBody;
      mesh.visibility = solid ? 1 : curves.alpha;
    }
    this.glowCore.isVisible = showBody;
    this.glowHalo.isVisible = showBody;

    for (let i = 0; i < this.materials.length; i++) {
      const mat = this.materials[i];
      Color3.LerpToRef(GHOST_SHADOW_CHARCOAL, this.baseAlbedos[i], curves.tone, mat.albedoColor);
      mat.clearCoat.intensity = 0.62 * curves.coatScale;
    }

    this.mistMat.alpha = showMist ? mist * 0.34 : 0;
    const r = Math.max(0, Math.min(1, this.redness));
    this.mistMat.emissiveColor.set(0.035 + 0.055 * r, 0.065 - 0.04 * r, 0.045 - 0.02 * r);
    for (let i = 0; i < this.mistPlanes.length; i++) {
      const plane = this.mistPlanes[i];
      if (plane.isEnabled() !== showMist) plane.setEnabled(showMist);
      if (!showMist) continue;
      const grow = 0.92 + 0.38 * (1 - mist * 0.4);
      plane.scaling.set(grow, grow, 1);
    }

    if (this.root.isEnabled() !== shouldEnable) this.root.setEnabled(shouldEnable);
    if (!shouldEnable) {
      this.glow.intensity = 0;
      if (this.visceraMist) this.visceraMist.emitRate = 0;
    }
  }

  private syncPrePass(fading: boolean): void {
    if (fading === this.excludedFromPrePass) return;
    const prePass = this.scene.prePassRenderer;
    if (!prePass) return;
    this.excludedFromPrePass = fading;
    const excluded = prePass.excludedMaterials;
    for (const mat of this.materials) {
      const idx = excluded.indexOf(mat);
      if (fading) {
        if (idx === -1) excluded.push(mat);
      } else if (idx !== -1) {
        excluded.splice(idx, 1);
      }
    }
  }

  /**
   * The window it comes to. Braking from its swoop, the smoothed body would sail on
   * toward the glass; it may drift sideways and back, but never nearer the wall than
   * the brain's own point (less a hand's breadth).
   */
  keepOutside(centre: Vector3, normal: Vector3): void {
    this.wall.centre.copyFrom(centre);
    this.wall.normal.copyFrom(normal);
    this.wall.set = true;
  }

  private keepOff(brain: Vector3): void {
    if (!this.wall.set) return;
    const { centre, normal } = this.wall;
    const g = this.glide;
    const least = Vector3.Dot(brain.subtract(centre), normal) - 0.1;
    const depth = Vector3.Dot(g.position.subtract(centre), normal);
    if (depth >= least) return;
    g.position.addInPlace(normal.scale(least - depth));
    const toward = Vector3.Dot(g.velocity, normal);
    if (toward < 0) g.velocity.subtractInPlace(normal.scale(toward));
  }

  /** The glow lights these too (the walls and frames round the windows). */
  lightAround(meshes: readonly AbstractMesh[]): void {
    this.glow.includedOnlyMeshes = [...this.meshes, ...meshes];
  }

  /**
   * Face-to-face lethal strike pose: locks the blood-red Krasue inches in front of Sora's
   * eyes with jaws gaping wide and intense crimson organ glow for the catch jumpscare.
   */
  confront(eye: Vector3, forward: Vector3, distance = 0.62): void {
    const flat = new Vector3(forward.x, 0, forward.z);
    if (flat.lengthSquared() < 1e-4) flat.set(0, 0, 1);
    else flat.normalize();
    const at = new Vector3(eye.x + flat.x * distance, eye.y + 0.08, eye.z + flat.z * distance);
    const back = flat.scale(-1);
    this.redness = 1;
    this.mauled = 0;
    this.wantVisible = true;
    this.applyPresence(1, 0);
    this.wasEnabled = false;
    this.glide.reset(at);
    this.visible = 1;
    this.pose(at, eye, Math.max(0.2, this.lastTime + 0.05), true, back, true, 0.28);
    this.visible = 1;
    this.glow.intensity = 6.5;
  }

  /**
   * The catch, `t` seconds in: her face comes out of the dark in front of Sora's, strains there
   * with its jaw wide, and at the very end closes over everything. Frame by frame after `confront`.
   */
  maul(eye: Vector3, forward: Vector3, t: number, steady: boolean): void {
    const flat = new Vector3(forward.x, 0, forward.z);
    if (flat.lengthSquared() < 1e-4) flat.set(0, 0, 1);
    else flat.normalize();
    const come = smoothstep(0, 0.14, t);
    const over = smoothstep(0.6, 0.8, t);
    const distance = 2.3 + (0.6 - 2.3) * come - 0.26 * over;
    const shake = steady ? 0 : come * 0.016;
    const at = new Vector3(
      eye.x + flat.x * distance + flat.z * shake * Math.sin(t * 91),
      eye.y + 0.02 + shake * Math.sin(t * 73 + 1),
      eye.z + flat.z * distance - flat.x * shake * Math.sin(t * 91),
    );
    this.glide.reset(at);
    this.pose(
      at,
      eye,
      this.lastTime + Math.max(1e-3, t - this.mauled),
      true,
      flat.scale(-1),
      true,
      0.2 + t,
    );
    this.mauled = t;
    this.visible = 1;
  }

  /** Flight heading reveals cheeks and profile; an alerted head turns toward Sora. */
  pose(
    position: Vector3,
    target: Vector3,
    time: number,
    attack: boolean,
    flight?: Vector3,
    watching = false,
    screamAge = -1,
  ): void {
    const gap = this.lastTime < 0 || time < this.lastTime ? 1 : time - this.lastTime;
    const dt = Math.min(0.1, gap);
    this.lastTime = time;
    // Away over the fields it is neither drawn nor moved; it starts afresh when it comes.
    if (!this.root.isEnabled()) {
      this.wasEnabled = false;
      this.glow.intensity = 0;
      return;
    }
    // If an external warmup or QA harness enabled `root` directly without `setTargetVisible`,
    // bring her to full solid presence so she never renders invisible.
    if (this._presence <= 0.002 && !this.wantVisible) {
      this.wantVisible = true;
      this.applyPresence(1, 0);
    }
    const fresh = !this.wasEnabled || gap > 0.5;
    this.wasEnabled = true;
    if (fresh) {
      this.glide.reset(position);
      this.visible = 0;
    } else {
      this.glide.update(dt, position, attack ? 13 : 7);
      this.keepOff(position);
    }
    this.mouthOpen = krasueScreamMouth(screamAge);
    this.watch += ((watching || attack ? 1 : 0) - this.watch) * (1 - Math.exp(-dt * 4));

    this.flight(fresh ? 0 : dt, time, target, attack, watching, flight);
    this.refresh(this.root);
    this.lookAt(dt, time, target, attack);
    this.workJaw(time);
    this.refresh(this.head);
    this.simulate(dt, time, fresh);
    this.breathe(time, attack);

    // Bioluminescent organ glow synced to its heartbeat AND smooth apparition presence:
    // - redness = 0: eerie emerald-green (calm drift over rice paddies, no attack)
    // - redness = 1: deep pulsing blood-red (alerted / attacking)
    // While dissolving, the glowing heart lingers slightly longer as her pale face fades first.
    const fadeFactor = this.wantVisible
      ? ghostDissolveCurves(this._presence).fadeEase
      : Math.pow(Math.max(0, this._presence), 0.72);
    this.visible = fadeFactor;
    const r = Math.max(0, Math.min(1, this.redness));
    const rs = r * r * (3 - 2 * r);
    const beatRate = 1.15 + 0.85 * rs + (attack ? 0.45 : 0);
    const phase = (time * beatRate) % 1;
    const heartbeat =
      Math.exp(-(((phase - 0.08) / 0.055) ** 2)) +
      0.55 * Math.exp(-(((phase - 0.28) / 0.065) ** 2));
    const flicker =
      0.86 + 0.08 * Math.sin(time * 2.7) + 0.04 * Math.sin(time * 6.3 + 1.1) + 0.22 * heartbeat;

    // Smooth blend: emerald-green (0.14, 0.98, 0.42) -> deep blood-red (1.0, 0.11, 0.07)
    const cr = 0.14 + (1.0 - 0.14) * rs;
    const cg = 0.98 + (0.11 - 0.98) * rs;
    const cb = 0.42 + (0.07 - 0.42) * rs;

    this.glow.diffuse.set(cr, cg, cb);
    this.glow.specular.set(cr * 0.55, cg * 0.55, cb * 0.55);
    this.glow.intensity =
      this.visible * (3.2 + 2.8 * rs + (attack ? 1.0 : 0)) * flicker * this.spill;

    this.glowCoreMat.emissiveColor.set(cr * flicker, cg * flicker, cb * flicker);
    this.glowCoreMat.alpha = this.visible * (0.28 + 0.16 * rs);

    this.glowHaloMat.emissiveColor.set(
      cr * 0.84 * flicker,
      cg * 0.84 * flicker,
      cb * 0.84 * flicker,
    );
    this.glowHaloMat.alpha = this.visible * (0.22 + 0.16 * rs) * Math.min(1.18, flicker);
    this.glowHalo.scaling.setAll((1.05 + 0.28 * rs + 0.12 * heartbeat) * Math.sqrt(this.spill));
    this.glowCore.scaling.setAll(0.88 + 0.18 * rs + 0.12 * heartbeat);

    Vector3.TransformCoordinatesFromFloatsToRef(
      0,
      -0.43,
      0.08,
      this.root.getWorldMatrix(),
      this.glow.position,
    );
    // Internal organ bioluminescence via T_ep1_krasue_E mask (face & hair stay pure PBR)
    for (const material of this.materials) {
      material.emissiveColor.set(cr, cg, cb);
      material.emissiveIntensity = this.visible * (0.62 + 0.68 * rs) * flicker;
    }
    if (this.visceraMist) {
      this.visceraMist.emitRate = this.visible > 0.1 ? 14 + rs * 22 : 0;
      this.visceraMist.color1.set(cr, cg, cb, 0.28 + rs * 0.22);
      this.visceraMist.color2.set(cr * 0.65, cg * 0.55, cb * 0.45, 0.16 + rs * 0.16);
    }
  }

  /** Where it is and how it holds itself in the air. */
  private flight(
    dt: number,
    time: number,
    target: Vector3,
    attack: boolean,
    watching: boolean,
    flight?: Vector3,
  ): void {
    const g = this.glide;
    const speed = Math.hypot(g.velocity.x, g.velocity.z);
    // It hangs in the air the way nothing that flies can: a slow, uneven bob, strongest
    // when it is all but still.
    const hover = 1 - smoothstep(0.6, 3.5, speed);
    this.root.position.copyFrom(g.position);
    this.root.position.y +=
      hover * (0.045 * Math.sin(time * 1.55) + 0.018 * Math.sin(time * 2.71 + 1.1));
    this.root.position.x += hover * 0.02 * Math.sin(time * 0.93 + 0.4);
    // Facing: down its flight when it travels fast, at the house (or at Sora) as it hangs
    // there, so its drifting side to side never spins it round.
    const toTarget = target.subtract(g.position);
    toTarget.y = 0;
    const along =
      speed > 0.3
        ? new Vector3(g.velocity.x, 0, g.velocity.z)
        : flight
          ? new Vector3(flight.x, 0, flight.z)
          : toTarget.clone();
    const face = attack || watching ? 1 : 1 - smoothstep(1.2, 5, speed);
    const want = along
      .normalizeToNew()
      .scaleInPlace(1 - face)
      .addInPlace(toTarget.normalizeToNew().scaleInPlace(face));
    if (want.lengthSquared() > 1e-6) {
      const desired = Math.atan2(want.x, want.z);
      if (dt === 0) {
        // A first sight: already on its heading, level, its head forward.
        this.yaw = desired;
        this.yawSpeed = 0;
        this.up.set(0, 1, 0);
        this.look.set(0, 0, 0, 1);
      }
      const w = attack ? 9 : 3.2;
      const error = Math.atan2(Math.sin(desired - this.yaw), Math.cos(desired - this.yaw));
      this.yawSpeed += (w * w * error - 2 * w * this.yawSpeed) * dt;
      this.yaw += this.yawSpeed * dt;
    }
    this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    // Lean into the acceleration, as a body hung from nothing would: forward into a
    // swoop, back as it brakes, into the turn as it banks. At most about 28 degrees.
    const lean = g.acceleration.scale(0.5);
    lean.y = Math.max(-4, Math.min(4, lean.y)) + 9.81;
    const tilt = lean.normalize();
    const cos = Vector3.Dot(tilt, Vector3.UpReadOnly);
    if (cos < 0.88) {
      const side = new Vector3(tilt.x, 0, tilt.z).normalize().scaleInPlace(0.475);
      tilt.copyFrom(side).addInPlaceFromFloats(0, 0.88, 0).normalize();
    }
    // A living thing never quite holds still.
    tilt.x += 0.025 * Math.sin(time * 0.71 + 0.3);
    tilt.z += 0.02 * Math.sin(time * 0.53 + 2.1);
    this.up.addInPlace(
      tilt
        .normalize()
        .subtractInPlace(this.up)
        .scaleInPlace(1 - Math.exp(-dt * 5)),
    );
    this.up.normalize();
    const f = this.forward.subtract(this.up.scale(Vector3.Dot(this.forward, this.up))).normalize();
    Quaternion.FromLookDirectionLHToRef(f, this.up, this.root.rotationQuaternion!);
  }

  /** The head on its neck: finds Sora when it has seen her, tilts, shudders as it shrieks. */
  private lookAt(dt: number, time: number, target: Vector3, attack: boolean): void {
    const neck = this.head.parent as TransformNode;
    const local = Vector3.TransformCoordinates(target, Matrix.Invert(neck.getWorldMatrix()))
      .subtractInPlace(this.head.position)
      .rotateByQuaternionToRef(this.headFrame, new Vector3());
    // In the model's own frame: +Z is her face, +Y up, +X her left.
    let yaw = Math.atan2(local.x, local.z),
      pitch = Math.atan2(local.y, Math.hypot(local.x, local.z));
    const reach = 0.35 + 0.35 * this.watch;
    yaw = Math.max(-reach, Math.min(reach, yaw * (0.4 + 0.6 * this.watch)));
    pitch = Math.max(-0.58, Math.min(0.35, pitch * (0.4 + 0.6 * this.watch)));
    // Idle, it looks about; watching, it holds still and cocks its head.
    yaw += (1 - this.watch) * 0.12 * Math.sin(time * 0.37 + 0.8);
    pitch += (1 - this.watch) * 0.05 * Math.sin(time * 0.29);
    let roll = 0.06 * Math.sin(time * 0.43) + this.watch * (0.24 + 0.05 * Math.sin(time * 0.31));
    const shake = this.mouthOpen * 0.05 * Math.sin(time * 57);
    yaw += shake;
    pitch -= this.mouthOpen * 0.14;
    roll -= this.mouthOpen * 0.1;
    const want = Quaternion.RotationAxis(Vector3.UpReadOnly, yaw)
      .multiplyInPlace(Quaternion.RotationAxis(Vector3.RightReadOnly, -pitch))
      .multiplyInPlace(Quaternion.RotationAxis(Vector3.Forward(false), roll));
    Quaternion.SlerpToRef(this.look, want, 1 - Math.exp(-dt * (attack ? 14 : 5)), this.look);
    inFrame(this.headFrame, this.look, this.headRest, this.head.rotationQuaternion!);
  }

  private workJaw(time: number): void {
    // Calm emerald-green patrol: eerie barely-parted quiet mouth (human & unsettling).
    // Alert / blood-red hunt / shriek: jaw trembles violently and gapes wide!
    const r = Math.max(0, Math.min(1, this.redness));
    const calmBreath = 0.012 * (0.5 + 0.5 * Math.sin(time * 1.7));
    const redSnarl = r * (0.095 + 0.032 * Math.sin(time * 21));
    const watchTremble =
      this.watch * r * 0.025 * Math.sin(time * 26) * (0.6 + 0.4 * Math.sin(time * 3.1));
    const open = calmBreath + redSnarl + watchTremble + this.mouthOpen * 0.22;
    inFrame(
      this.jawFrame,
      Quaternion.RotationAxis(Vector3.RightReadOnly, open),
      this.jawRest,
      this.jaw.rotationQuaternion!,
    );
  }

  private simulate(dt: number, time: number, fresh: boolean): void {
    Quaternion.RotationAxisToRef(Vector3.UpReadOnly, this.yaw, this.simYaw);
    const top = this.throat.getAbsolutePosition();
    for (const c of this.chains) {
      if (c.gut) gutTargets(c, this.gutOffsets, top, this.simYaw);
      else
        for (let i = 0; i < c.nodes.length; i++)
          Vector3.TransformCoordinatesToRef(
            c.restInAnchor[i],
            c.anchor.getWorldMatrix(),
            c.targets[i],
          );
      // The root of each chain is where its joint is now.
      c.targets[0].copyFrom(c.nodes[0].getAbsolutePosition());
      if (fresh) c.strand.reset(c.targets);
    }
    if (fresh) this.accumulator = 0;
    else {
      this.accumulator = Math.min(this.accumulator + dt, STRAND_STEP * 10);
      while (this.accumulator >= STRAND_STEP) {
        this.accumulator -= STRAND_STEP;
        for (const c of this.chains) c.strand.advance(STRAND_STEP, time, c.targets);
      }
    }
    for (const c of this.chains) aim(c);
  }

  private breathe(time: number, attack: boolean): void {
    // Lub-dub: a double beat, quicker once it has seen her.
    const rate = 1.15 + 0.9 * this.watch + (attack ? 0.4 : 0);
    const phase = (time * rate) % 1;
    const beat =
      Math.exp(-(((phase - 0.08) / 0.045) ** 2)) + 0.6 * Math.exp(-(((phase - 0.28) / 0.05) ** 2));
    this.heart?.scaling.setAll(1 + 0.075 * beat);
    const breath = 1 + 0.045 * Math.sin(time * 1.7) * (1 - this.mouthOpen) - 0.05 * this.mouthOpen;
    for (const lung of this.lungs) lung.scaling.setAll(breath);
  }

  /** World matrices from `node` down (the glTF bones read their nodes'). */
  private refresh(node: TransformNode): void {
    let list = this.refreshCache.get(node);
    if (!list) {
      list = [node];
      const collect = (n: TransformNode) => {
        for (const child of n.getChildTransformNodes(true)) {
          list!.push(child);
          collect(child);
        }
      };
      collect(node);
      this.refreshCache.set(node, list);
    }
    for (let i = 0; i < list.length; i++) list[i].computeWorldMatrix(true);
  }
}

/** Rest places of the viscera: hung from the throat, turned only with the heading. */
function gutTargets(c: Chain, offsets: readonly Vector3[], top: Vector3, yaw: Quaternion): void {
  for (let i = 0; i < c.targets.length; i++)
    offsets[i].rotateByQuaternionToRef(yaw, c.targets[i]).addInPlace(top);
}

const MAX_SWING = (22 * Math.PI) / 180;
const AIM_TO_CHILD = new Vector3();
const AIM_REST_DIR = new Vector3();
const AIM_HEAD = new Vector3();
const AIM_DELTA = new Vector3();
const AIM_INV = new Matrix();
const AIM_SWING = new Quaternion();
const AIM_IDENTITY = Quaternion.Identity();

/** Turns each joint of a chain so it points at the next simulated point. */
function aim(c: Chain): void {
  const pts = c.strand.points;
  for (let i = 0; i < c.nodes.length - 1; i++) {
    const n = c.nodes[i];
    const parent = n.parent as TransformNode;
    const parentWorld = parent.getWorldMatrix();
    parentWorld.invertToRef(AIM_INV);
    Vector3.TransformCoordinatesToRef(n.position, parentWorld, AIM_HEAD);
    pts[i + 1].subtractToRef(AIM_HEAD, AIM_DELTA);
    Vector3.TransformNormalToRef(AIM_DELTA, AIM_INV, AIM_TO_CHILD);
    c.child[i].rotateByQuaternionToRef(c.rest[i], AIM_REST_DIR);
    if (AIM_TO_CHILD.lengthSquared() < 1e-10 || AIM_REST_DIR.lengthSquared() < 1e-10) continue;
    Quaternion.FromUnitVectorsToRef(AIM_REST_DIR.normalize(), AIM_TO_CHILD.normalize(), AIM_SWING);
    // However hard the air pulls, a joint turns at most MAX_SWING from its rest.
    const angle = 2 * Math.acos(Math.min(1, Math.abs(AIM_SWING.w)));
    if (angle > MAX_SWING)
      Quaternion.SlerpToRef(AIM_IDENTITY, AIM_SWING, MAX_SWING / angle, AIM_SWING);
    AIM_SWING.multiplyToRef(c.rest[i], n.rotationQuaternion!);
    n.computeWorldMatrix(true);
  }
  const last = c.nodes[c.nodes.length - 1];
  last.computeWorldMatrix(true);
}

/** A rotation `q` given in a parent's rest frame `frame`, applied to a joint at `rest`. */
function inFrame(frame: Quaternion, q: Quaternion, rest: Quaternion, out: Quaternion): void {
  Quaternion.InverseToRef(frame, out);
  out.multiplyInPlace(q).multiplyInPlace(frame).multiplyInPlace(rest);
}

/** A node's rotation in the model's own (glTF) frame: its rotations up to the loader's root. */
function armatureRotation(node: TransformNode): Quaternion {
  const q = Quaternion.Identity();
  for (
    let n: TransformNode | null = node;
    n && n.name !== "__root__";
    n = n.parent as TransformNode | null
  )
    q.copyFrom((n.rotationQuaternion ?? Quaternion.FromEulerVector(n.rotation)).multiply(q));
  return q;
}
