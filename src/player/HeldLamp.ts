import { Constants } from "@babylonjs/core/Engines/constants";
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";

/** The glow the flame gives its glass chimney, brass cage, and kerosene oil, at full flame. */
const GLASS_GLOW = new Color3(1.0, 0.56, 0.22).scale(0.68);
const BRASS_GLOW = new Color3(1.0, 0.58, 0.22).scale(0.11);
const OIL_GLOW = new Color3(0.95, 0.5, 0.14).scale(0.2);

/** Where the lamp sits in Sora's two-handed carry, and where she lifts it to read the gauge (camera space, m). */
// Framed cleanly on the lower-left so the glowing globe and both hands read clearly while leaving the centre open.
const LOWERED = new Vector3(-0.17, -0.24, 0.56);
const RAISED = new Vector3(-0.09, -0.15, 0.46);

/**
 * The hurricane lamp in Sora's left hand (Controls and Interface, section 6):
 * the lantern with its flame and the glass gauge on the tank
 * (`assets/shared/shared_lamp.glb`, tools/areas/shared_lamp.py). Drawn after the
 * world with its own depth, like the sketchbook, so it never sinks into a wall.
 */
export class HeldLamp {
  readonly root: TransformNode;
  /** Where the lamp's light belongs: at the wick. */
  readonly flamePoint: TransformNode;
  private readonly flame: AbstractMesh | null;
  private readonly halo: Mesh | null = null;
  private readonly oil: TransformNode | null;
  /** The flame's scale as loaded (quantised meshes carry one), which its size multiplies. */
  private readonly flameScale = new Vector3(1, 1, 1);
  private readonly oilLevel: BottomScaler | null;
  private readonly glass: PBRMaterial[] = [];
  private readonly brass: PBRMaterial[] = [];
  private readonly oilMat: PBRMaterial[] = [];
  private raise = 0;
  private time = 0;
  private constructor(
    scene: Scene,
    camera: Camera,
    private readonly container: AssetContainer,
  ) {
    this.root = new TransformNode("held_lamp", scene);
    this.root.parent = camera;
    this.root.position.copyFrom(LOWERED);
    container.addAllToScene();
    for (const node of container.rootNodes) node.parent = this.root;
    for (const mesh of container.meshes) {
      mesh.renderingGroupId = 1;
      mesh.isPickable = false;
    }
    const find = (name: string) => container.transformNodes.find((n) => n.name === name) ?? null;
    this.flame = container.meshes.find((m) => m.name.startsWith("lamp_flame")) ?? null;
    this.oil =
      find("lamp_oil") ?? container.meshes.find((m) => m.name.startsWith("lamp_oil")) ?? null;
    this.flamePoint = find("marker_flame") ?? this.root;
    this.oilLevel = this.oil ? new BottomScaler(this.oil as AbstractMesh) : null;
    if (this.flame) this.flameScale.copyFrom(this.flame.scaling);
    for (const material of container.materials) {
      if (!(material instanceof PBRMaterial)) continue;
      material.enableSpecularAntiAliasing = true;
      // The library lantern's glass is glTF transmission: refraction re-renders the
      // whole scene every frame, and blended at full opacity it hid the flame.
      material.subSurface.isRefractionEnabled = false;
      if (/glass/i.test(material.name) && material.name !== "M_gauge_glass") {
        material.alpha = 0.22;
        material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
        material.metallic = 0;
        material.roughness = 0.12;
        material.clearCoat.isEnabled = true;
        material.clearCoat.intensity = 0.85;
        material.clearCoat.roughness = 0.06;
        material.albedoColor.set(0.92, 0.86, 0.74);
        this.glass.push(material);
      } else if (material.name === "M_gauge_glass") {
        material.clearCoat.isEnabled = true;
        material.clearCoat.intensity = 0.9;
        material.clearCoat.roughness = 0.05;
      } else if (/brass/i.test(material.name) || material.name === "M_gauge_rim") {
        // Burnished antique brass with soft clearcoat sheen so it gleams richly under its own wick.
        material.metallic = 0.68;
        material.roughness = Math.min(material.roughness ?? 0.42, 0.38);
        material.clearCoat.isEnabled = true;
        material.clearCoat.intensity = 0.24;
        material.clearCoat.roughness = 0.32;
        material.environmentIntensity = 0.68;
        this.brass.push(material);
      } else if (material.name === "M_gauge_oil") {
        material.roughness = 0.14;
        material.clearCoat.isEnabled = true;
        material.clearCoat.intensity = 0.7;
        this.oilMat.push(material);
      }
    }
    // Drawn after the flame & soft inner halo, so the flame radiates cleanly through the glass.
    for (const mesh of container.meshes) if (/glass/i.test(mesh.name)) mesh.alphaIndex = 1;
    if (typeof document !== "undefined") {
      this.halo = this.createFlameHalo(scene);
    }
  }

  private createFlameHalo(scene: Scene): Mesh {
    const tex = new DynamicTexture("T_held_lamp_flame_halo", 128, scene, true);
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    const g = c.createRadialGradient(64, 68, 2, 64, 64, 60);
    g.addColorStop(0, "rgba(255, 244, 200, 0.95)");
    g.addColorStop(0.28, "rgba(255, 178, 72, 0.56)");
    g.addColorStop(0.65, "rgba(235, 108, 28, 0.16)");
    g.addColorStop(1, "rgba(200, 70, 10, 0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
    tex.hasAlpha = true;
    tex.update();
    const mat = new PBRMaterial("M_held_lamp_flame_halo", scene);
    mat.albedoTexture = tex;
    mat.opacityTexture = tex;
    mat.emissiveTexture = tex;
    mat.emissiveColor = new Color3(1.15, 0.92, 0.72);
    mat.disableLighting = true;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    mat.alphaMode = Constants.ALPHA_ADD;
    mat.disableDepthWrite = true;
    const halo = CreatePlane("held_lamp_flame_halo", { size: 0.115 }, scene);
    halo.parent = this.flamePoint;
    halo.billboardMode = Mesh.BILLBOARDMODE_ALL;
    halo.material = mat;
    halo.renderingGroupId = 1;
    halo.alphaIndex = 0;
    halo.isPickable = false;
    halo.isVisible = false;
    return halo;
  }

  static async load(scene: Scene, camera: Camera): Promise<HeldLamp> {
    const url = `${import.meta.env.BASE_URL}assets/shared/shared_lamp.glb`;
    const container = await LoadAssetContainerAsync(url, scene);
    return new HeldLamp(scene, camera, container);
  }

  /** Every mesh of the lamp, for lights to include or exclude. */
  get meshes(): AbstractMesh[] {
    return this.container.meshes;
  }

  /**
   * `flame` 0..1 sizes the flame card, `oil` 0..1 fills the gauge, `raised`
   * lifts the lamp towards the eye, `walking` (m/s) swings it.
   */
  update(dt: number, flame: number, oil: number, raised: boolean, walking: number): void {
    this.time += dt;
    const t = this.time;
    this.raise += ((raised ? 1 : 0) - this.raise) * Math.min(1, dt * 6);
    Vector3.LerpToRef(LOWERED, RAISED, this.raise, this.root.position);
    const swing = Math.min(1, walking / 2) * (1 - this.raise);
    this.root.position.y += Math.sin(t * 6.2) * 0.012 * swing + Math.sin(t * 1.3) * 0.003;
    this.root.rotation.set(
      0.05 * Math.sin(t * 3.1) * swing - this.raise * 0.25,
      // Turned so the gauge on the tank faces Sora.
      Math.PI + this.raise * 0.3,
      0.06 * Math.sin(t * 6.2 + 0.4) * swing,
    );
    if (this.flame) {
      this.flame.isVisible = flame > 0.01;
      const s = Math.max(0.05, flame) * (0.9 + 0.1 * Math.sin(t * 17) * Math.sin(t * 5.3));
      this.flameScale.scaleToRef(s, this.flame.scaling);
    }
    if (this.halo) {
      this.halo.isVisible = flame > 0.02;
      const pulse = 0.88 + 0.14 * Math.sin(t * 14.3) + 0.06 * Math.sin(t * 27.1);
      this.halo.scaling.setAll(Math.max(0.15, flame) * pulse);
      this.halo.visibility = Math.min(1, flame * 0.92);
    }
    this.oilLevel?.set(Math.max(0.001, oil));
    // The chimney, brass cage, and kerosene meniscus glow warmly with the flame inside.
    const glow = Math.max(0, flame) * (0.92 + 0.08 * Math.sin(t * 17));
    for (const m of this.glass) GLASS_GLOW.scaleToRef(glow, m.emissiveColor);
    for (const m of this.brass) BRASS_GLOW.scaleToRef(glow, m.emissiveColor);
    for (const m of this.oilMat) OIL_GLOW.scaleToRef(glow, m.emissiveColor);
  }

  dispose(): void {
    this.halo?.material?.dispose();
    this.halo?.dispose();
    this.container.dispose();
    this.root.dispose();
  }
}

/**
 * Scales a mesh's height from its base, so it grows or shrinks upwards. Works
 * with compressed (quantised) meshes, whose node carries a scale and an offset.
 */
export class BottomScaler {
  private readonly y: number;
  private readonly scale: number;
  private readonly base: number;

  constructor(private readonly mesh: AbstractMesh) {
    this.y = mesh.position.y;
    this.scale = mesh.scaling.y;
    this.base = mesh.getBoundingInfo().boundingBox.minimum.y;
  }

  /** `k` is the height as a fraction of the original. */
  set(k: number): void {
    this.mesh.scaling.y = this.scale * k;
    this.mesh.position.y = this.y + this.scale * this.base * (1 - k);
  }
}
