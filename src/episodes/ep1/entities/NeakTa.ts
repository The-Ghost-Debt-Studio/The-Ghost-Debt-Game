import { Constants } from "@babylonjs/core/Engines/constants";
import type { Scene } from "@babylonjs/core/scene";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { loadCachedGlb, realiseInstances } from "@/core/areaLoader";
import { MocapFigure } from "@/shared/entities/MocapFigure";
import {
  GHOST_SHADOW_CHARCOAL,
  ghostDissolveCurves,
  ghostShadowMistTexture,
} from "./whiteGhostLook";

/** His skin and cloths under this game's lamps: darker than the sculpt, as a figure half seen. */
const IN_THE_DARK = new Color3(0.62, 0.58, 0.55);
const FIRE = new Color3(1, 0.52, 0.2);
const STORM = new Color3(0.66, 0.78, 1);
/** How slowly he breathes, against the motion capture's own time. */
const SLOW = 0.62;

const NEAKTA_MIST_PLANES = [
  { y: 0.55, w: 1.55, h: 1.35, zOff: -0.07, roll: 0.06 },
  { y: 1.18, w: 1.42, h: 1.45, zOff: 0.06, roll: -0.08 },
  { y: 1.72, w: 1.18, h: 1.18, zOff: -0.04, roll: 0.05 },
] as const;

const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * The Neak Ta, the guardian of the land (the user's model; tools/characters/
 * build-neakta-standing.py). A man of 2 m who stands, breathing, walks, and turns his head. Where
 * and when he is seen is data/neakTa.ts; nothing he does is sudden. One figure serves every scene:
 * by his shrine (NeakTaShout), at the end of the last chase (LastStandoff), and the outline of his
 * shadow at the ritual (RitualShadow).
 */
export class NeakTa {
  readonly figure: MocapFigure;
  private readonly scene: Scene;
  /** Low candlelight from the side, and cold light on his shoulders from behind: his alone. */
  private readonly ember: PointLight;
  private readonly rim: PointLight;
  private readonly trackedMaterials: PBRMaterial[] = [];
  private readonly mistMat: PBRMaterial;
  private readonly mistPlanes: Mesh[];
  private time = 0;
  private look = 0;
  private watching = false;
  /** The share of the walk in his pose, and how far into it he is (Gait). */
  private walking = 0;
  private stride = 0;
  private shadeAmount = 1;
  private fadeAmount = 1;
  private excludedFromPrePass = false;
  private readonly lookAt = new Vector3();
  private readonly toward = new Vector3();

  static async load(scene: Scene): Promise<AssetContainer> {
    const url = `${import.meta.env.BASE_URL}assets/ep1/neakta_standing.glb`;
    const asset = await loadCachedGlb(url, scene, "ep1_neakta");
    realiseInstances(asset);
    asset.removeAllFromScene();
    for (const material of asset.materials)
      if (material instanceof PBRMaterial) {
        material.maxSimultaneousLights = 8;
        material.albedoColor = IN_THE_DARK.clone();
        // Dry old skin: the sculpt's own sheen reads as oil this near a lamp.
        material.metallic = 0;
        material.metallicF0Factor = 0.4;
        material.environmentIntensity = 0.3;
        // Pre-configured upfront for zero-recompile silky C2 dissolves: automatic hardware blend
        // at visibility < 1 with constant depth pre-pass and zero glassy highlights when fading.
        material.transparencyMode = null;
        material.needDepthPrePass = true;
        material.useRadianceOverAlpha = false;
        material.useSpecularOverAlpha = false;
      }
    scene.onDisposeObservable.addOnce(() => asset.dispose());
    return asset;
  }

  constructor(asset: AssetContainer, name = "neak_ta") {
    this.figure = new MocapFigure(asset, name);
    this.scene = this.figure.root.getScene();
    this.figure.pose("stand", 0);

    const seen = new Set<PBRMaterial>();
    for (const mesh of this.figure.meshes) {
      mesh.alphaIndex = 12;
      if (mesh.material instanceof PBRMaterial && !seen.has(mesh.material)) {
        seen.add(mesh.material);
        mesh.material.transparencyMode = null;
        mesh.material.needDepthPrePass = true;
        mesh.material.useRadianceOverAlpha = false;
        mesh.material.useSpecularOverAlpha = false;
        this.trackedMaterials.push(mesh.material);
      }
    }

    const light = (id: string, colour: Color3, range: number): PointLight => {
      const made = new PointLight(`${name}_${id}`, Vector3.Zero(), asset.scene);
      made.diffuse = colour;
      made.specular = colour.scale(0.35);
      made.range = range;
      made.intensity = 0;
      made.renderPriority = 10;
      made.includedOnlyMeshes = [...this.figure.meshes];
      return made;
    };
    this.ember = light("ember", FIRE.clone(), 7);
    this.rim = light("rim", new Color3(0.42, 0.54, 0.74), 7);
    // Wet skin throws the light above him back as one hard spot; only its shape should show.
    this.rim.specular.scaleInPlace(0.2);

    // Towering dark forest shadow-mist wisps enabled ONLY while condensing or dissolving
    const mistTex = ghostShadowMistTexture(this.scene);
    this.mistMat = new PBRMaterial(`M_${name}_shadow_mist`, this.scene);
    this.mistMat.unlit = true;
    this.mistMat.albedoColor = Color3.Black();
    this.mistMat.emissiveTexture = mistTex;
    this.mistMat.opacityTexture = mistTex;
    this.mistMat.emissiveColor = new Color3(0.04, 0.048, 0.06);
    this.mistMat.alpha = 0;
    this.mistMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.mistMat.alphaMode = Constants.ALPHA_COMBINE;
    this.mistMat.disableDepthWrite = true;
    this.mistMat.backFaceCulling = false;

    this.mistPlanes = NEAKTA_MIST_PLANES.map((s, idx) => {
      const plane = CreatePlane(
        `${name}_shadow_mist_${idx}`,
        { width: s.w, height: s.h },
        this.scene,
      );
      plane.parent = this.figure.root;
      plane.position.set(0, s.y, s.zOff);
      plane.rotation.z = s.roll;
      plane.material = this.mistMat;
      plane.alphaIndex = 20;
      plane.isPickable = false;
      plane.receiveShadows = false;
      plane.setEnabled(false);
      return plane;
    });

    this.scene.onDisposeObservable.addOnce(() => this.syncPrePass(false));
    this.setEnabled(false);
  }

  get meshes(): readonly AbstractMesh[] {
    return this.figure.meshes;
  }

  get position(): Vector3 {
    return this.figure.root.position;
  }

  get shown(): boolean {
    return this.figure.root.isEnabled();
  }

  /** Stands him at `at` facing `towards`, his head forward; `scale` 1 is a man of 2 m. */
  place(at: Vector3, towards: { x: number; z: number }, scale = 1): void {
    const root = this.figure.root;
    root.position.copyFrom(at);
    root.scaling.setAll(scale);
    root.rotationQuaternion = null;
    root.rotation.set(0, Math.atan2(towards.x - at.x, towards.z - at.z), 0);
    this.look = 0;
    this.watching = false;
    this.walking = 0;
    this.shadeAmount = 1;
    this.fade(1);
    this.update(0);
  }

  /** His head turns to a point and stays on it; `now` to have it there already. */
  watch(point: Vector3, now = false): void {
    this.lookAt.copyFrom(point);
    this.watching = true;
    if (now) this.look = 1;
  }

  /** His head goes slowly back to facing the way he does. */
  unwatch(): void {
    this.watching = false;
  }

  /** The walk in his pose, 0-1, and how many seconds into its cycle. */
  walk(weight: number, stride: number): void {
    this.walking = weight;
    this.stride = stride;
  }

  /**
   * Lights him for someone at `eye`: the ember low and to one side, so his brow keeps his face
   * in shadow, and the rim behind him. `storm` for lightning in place of fire.
   */
  light(ember: number, rim: number, eye: Vector3, storm = false): void {
    const at = this.position;
    const s = this.figure.root.scaling.y;
    this.ember.diffuse.copyFrom(storm ? STORM : FIRE);
    const d = this.toward.set(eye.x - at.x, 0, eye.z - at.z);
    if (d.lengthSquared() < 1e-4) d.set(0, 0, 1);
    else d.normalize();
    const front = 0.75 * s;
    const side = 0.95 * s;
    this.ember.position.set(
      at.x + d.x * front + d.z * side,
      at.y + 0.7 * s,
      at.z + d.z * front - d.x * side,
    );
    this.rim.position.set(
      at.x - d.x * 0.9 * s - d.z * 0.7 * s,
      at.y + 2.2 * s,
      at.z - d.z * 0.9 * s + d.x * 0.7 * s,
    );
    this.ember.intensity = ember;
    this.rim.intensity = rim;
  }

  /**
   * Silky zero-recompile C2 dissolve between vanished (`0`) and solid (`1`):
   * updates only GPU uniforms (`visibility`, `albedoColor`), dark forest shadow-mist veil,
   * and `PrePassRenderer` fog exclusions. Never mutates `transparencyMode` or `needDepthPrePass`.
   */
  fade(amount: number, mistOverride?: number): void {
    const curves = ghostDissolveCurves(amount);
    this.fadeAmount = curves.alpha;
    const mist = mistOverride !== undefined ? Math.max(0, Math.min(1, mistOverride)) : curves.mist;
    const visible = curves.alpha > 0.002;
    const solid = curves.alpha >= 1 - 1e-4;

    this.syncPrePass(visible && !solid);
    for (const mesh of this.figure.meshes) {
      mesh.isVisible = visible;
      mesh.visibility = solid ? 1 : curves.alpha;
    }
    this.applySurfaceTone(curves.tone);
    this.applyMist(mist);
  }

  /** How much light his skin and cloths give back: 1 as he is, near 0 only his outline. */
  shade(amount: number): void {
    this.shadeAmount = Math.max(0, Math.min(1, amount));
    this.applySurfaceTone(ghostDissolveCurves(this.fadeAmount).tone);
  }

  private applySurfaceTone(dissolveTone: number): void {
    const shade = this.shadeAmount;
    for (const skin of this.trackedMaterials) {
      Color3.LerpToRef(GHOST_SHADOW_CHARCOAL, IN_THE_DARK, dissolveTone, skin.albedoColor);
      skin.albedoColor.scaleInPlace(shade);
      skin.environmentIntensity = 0.3 * shade * dissolveTone;
      skin.specularIntensity = shade * dissolveTone;
    }
  }

  private applyMist(mist: number): void {
    const show = mist > 0.002 && this.figure.root.isEnabled();
    this.mistMat.alpha = show ? mist * 0.34 : 0;
    const camPos = this.scene.activeCamera?.globalPosition ?? null;
    const rootPos = this.figure.root.getAbsolutePosition();
    const rootYaw = this.figure.root.rotation.y;
    const billboardYaw = camPos
      ? wrapAngle(Math.atan2(camPos.x - rootPos.x, camPos.z - rootPos.z) - rootYaw)
      : 0;
    for (let i = 0; i < this.mistPlanes.length; i++) {
      const plane = this.mistPlanes[i];
      if (plane.isEnabled() !== show) plane.setEnabled(show);
      if (!show) continue;
      const s = NEAKTA_MIST_PLANES[i];
      const grow = 0.96 + 0.34 * (1 - mist * 0.4) + 0.03 * Math.sin(this.time * 1.1 + i * 2.1);
      plane.scaling.set(grow, grow, 1);
      plane.position.set(
        Math.sin(this.time * 0.6 + i * 2.2) * 0.08,
        s.y + (1 - mist) * 0.16,
        s.zOff,
      );
      plane.rotation.y = billboardYaw + (i - 1) * 0.18;
      plane.rotation.z = s.roll + Math.sin(this.time * 0.42 + i * 1.7) * 0.12;
    }
  }

  private syncPrePass(fading: boolean): void {
    if (fading === this.excludedFromPrePass) return;
    const prePass = this.scene.prePassRenderer;
    if (!prePass) return;
    this.excludedFromPrePass = fading;
    const excluded = prePass.excludedMaterials;
    for (const mat of this.trackedMaterials) {
      const idx = excluded.indexOf(mat);
      if (fading) {
        if (idx === -1) excluded.push(mat);
      } else if (idx !== -1) {
        excluded.splice(idx, 1);
      }
    }
  }

  setEnabled(on: boolean): void {
    this.figure.setEnabled(on);
    if (on) return;
    this.syncPrePass(false);
    this.applyMist(0);
    this.ember.intensity = 0;
    this.rim.intensity = 0;
  }

  /** Shows him while the scene warms its shaders, so the first sight of him never hitches. */
  prepareWarm(at: Vector3, towards: { x: number; z: number }): () => void {
    this.place(at, towards);
    this.setEnabled(true);
    // Warm both solid and fading + mist pipelines deterministically behind the loading screen.
    let frame = 0;
    const flip = this.scene.onBeforeRenderObservable.add(() =>
      this.fade(Math.floor(frame++ / 4) % 2 ? 1 : 0.5),
    );
    return () => {
      this.scene.onBeforeRenderObservable.remove(flip);
      this.fade(1, 0);
      this.setEnabled(false);
    };
  }

  update(dt: number): void {
    this.time += dt;
    this.figure.blend("stand", this.time * SLOW, "walk", this.stride, this.walking);
    if (this.watching) this.look += (1 - this.look) * (1 - Math.exp(-dt * 2.2));
    else this.look *= Math.exp(-dt * 1.6);
    if (this.look > 0.004) this.figure.lookAt(this.lookAt, this.look, 1.15);
  }

  dispose(): void {
    this.syncPrePass(false);
    this.ember.dispose();
    this.rim.dispose();
    for (const plane of this.mistPlanes) plane.dispose();
    this.mistMat.dispose();
    this.figure.dispose();
  }
}
