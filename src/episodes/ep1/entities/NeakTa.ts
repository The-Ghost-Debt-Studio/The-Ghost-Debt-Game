import type { Scene } from "@babylonjs/core/scene";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { loadCachedGlb, realiseInstances } from "@/core/areaLoader";
import { MocapFigure } from "@/shared/entities/MocapFigure";

/** His skin and cloths under this game's lamps: darker than the sculpt, as a figure half seen. */
const IN_THE_DARK = new Color3(0.62, 0.58, 0.55);
const FIRE = new Color3(1, 0.52, 0.2);
const STORM = new Color3(0.66, 0.78, 1);
/** How slowly he breathes, against the motion capture's own time. */
const SLOW = 0.62;

/**
 * The Neak Ta, the guardian of the land (the user's model; tools/characters/
 * build-neakta-standing.py). A man of 2 m who stands, breathing, walks, and turns his head. Where
 * and when he is seen is data/neakTa.ts; nothing he does is sudden. One figure serves every scene:
 * by his shrine (NeakTaShout), at the end of the last chase (LastStandoff), and the outline of his
 * shadow at the ritual (RitualShadow).
 */
export class NeakTa {
  readonly figure: MocapFigure;
  /** Low candlelight from the side, and cold light on his shoulders from behind: his alone. */
  private readonly ember: PointLight;
  private readonly rim: PointLight;
  private time = 0;
  private look = 0;
  private watching = false;
  /** The share of the walk in his pose, and how far into it he is (Gait). */
  private walking = 0;
  private stride = 0;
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
        // Half gone, his highlights must go with him (fade).
        material.useRadianceOverAlpha = false;
        material.useSpecularOverAlpha = false;
      }
    scene.onDisposeObservable.addOnce(() => asset.dispose());
    return asset;
  }

  constructor(asset: AssetContainer, name = "neak_ta") {
    this.figure = new MocapFigure(asset, name);
    this.figure.pose("stand", 0);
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
   * How much of him is there, 0-1: he comes out of the dark and goes back into it. His skin is
   * opaque, so anything under 1 is drawn blended (his own depth first, or his bones' far side
   * would show through).
   */
  fade(amount: number): void {
    const solid = amount >= 1;
    for (const mesh of this.figure.meshes) {
      mesh.visibility = amount;
      const skin = mesh.material;
      if (!(skin instanceof PBRMaterial)) continue;
      skin.transparencyMode = solid
        ? PBRMaterial.PBRMATERIAL_OPAQUE
        : PBRMaterial.PBRMATERIAL_ALPHABLEND;
      skin.needDepthPrePass = !solid;
    }
  }

  /** How much light his skin and cloths give back: 1 as he is, near 0 only his outline. */
  shade(amount: number): void {
    for (const mesh of this.figure.meshes) {
      const skin = mesh.material;
      if (!(skin instanceof PBRMaterial)) continue;
      IN_THE_DARK.scaleToRef(amount, skin.albedoColor);
      skin.environmentIntensity = 0.3 * amount;
      skin.specularIntensity = amount;
    }
  }

  setEnabled(on: boolean): void {
    this.figure.setEnabled(on);
    if (on) return;
    this.ember.intensity = 0;
    this.rim.intensity = 0;
  }

  /** Shows him while the scene warms its shaders, so the first sight of him never hitches. */
  prepareWarm(at: Vector3, towards: { x: number; z: number }): () => void {
    this.place(at, towards);
    this.setEnabled(true);
    // Solid and half gone are two shaders: both are wanted warm (fade).
    const scene = this.figure.root.getScene();
    let frame = 0;
    const flip = scene.onBeforeRenderObservable.add(() =>
      this.fade(Math.floor(frame++ / 4) % 2 ? 1 : 0.5),
    );
    return () => {
      scene.onBeforeRenderObservable.remove(flip);
      this.fade(1);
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
    this.ember.dispose();
    this.rim.dispose();
    this.figure.dispose();
  }
}
