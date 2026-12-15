import "@babylonjs/core/Culling/ray";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { Constants } from "@babylonjs/core/Engines/constants";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { ImageProcessingConfiguration } from "@babylonjs/core/Materials/imageProcessingConfiguration";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ImageProcessingPostProcess } from "@babylonjs/core/PostProcesses/imageProcessingPostProcess";
import { Scene } from "@babylonjs/core/scene";
import { createLampReflection, softenReflection } from "./lampReflection";
import { villageBrandTextureUrl, type VillageBrandId } from "./VillageBrandLibrary";

const LAMP_POWER = 1000;
export const CLOSE_UP_FOV = 0.5;

export interface PlankWall {
  tint: string;
  /** Boards standing up, as in the house; the gate's lie across. */
  upright?: boolean;
  /** The depth of the boards' face. */
  face: number;
}

/**
 * A small scene of its own for something held close, drawn in place of the world (Game.closeUp):
 * one lamp low on the left, a little moonlight, boards behind, and what old metal mirrors.
 */
export class CloseUpStage {
  readonly scene: Scene;
  readonly camera: FreeCamera;
  readonly reflection: RawCubeTexture;
  private readonly lamp: SpotLight;
  private readonly shadows: ShadowGenerator;

  constructor(
    readonly engine: AbstractEngine,
    private readonly name: string,
    /** Where the lamp points. */
    aimY = 0.02,
  ) {
    // Virtual: never the engine's "last created scene", which is the world's.
    const scene = (this.scene = new Scene(engine, { virtual: true }));
    scene.clearColor = new Color4(0.004, 0.004, 0.006, 1);
    scene.skipPointerMovePicking = true;
    this.camera = new FreeCamera(`${name}_eye`, new Vector3(0, 0, -11), scene);
    this.camera.inputs.clear();
    this.camera.fov = CLOSE_UP_FOV;
    this.camera.minZ = 0.1;
    this.reflection = createLampReflection(scene);

    const from = new Vector3(-4.6, aimY + 0.88, -6.5);
    this.lamp = new SpotLight(
      `${name}_lamp`,
      from,
      new Vector3(0, aimY + 0.13, 0.9).subtract(from).normalize(),
      1.15,
      5,
      scene,
    );
    this.lamp.diffuse = new Color3(1, 0.66, 0.34);
    this.lamp.intensity = LAMP_POWER;
    this.lamp.shadowMinZ = 2;
    this.lamp.shadowMaxZ = 18;
    const moon = new DirectionalLight(`${name}_moon`, new Vector3(-0.6, -1, 0.55), scene);
    moon.diffuse = new Color3(0.45, 0.6, 0.9);
    moon.intensity = 0.32;
    this.shadows = new ShadowGenerator(1024, this.lamp);
    this.shadows.usePercentageCloserFiltering = true;
    this.shadows.bias = 0.0006;
    this.shadows.normalBias = 0.012;

    const finish = scene.imageProcessingConfiguration;
    finish.toneMappingEnabled = true;
    finish.toneMappingType = ImageProcessingConfiguration.TONEMAPPING_ACES;
    finish.exposure = 1.35;
    finish.contrast = 1.15;
    // The game's canvas has no multisampling of its own, and fine metal needs it.
    const pass = new ImageProcessingPostProcess(
      `${name}_finish`,
      1,
      this.camera,
      Texture.BILINEAR_SAMPLINGMODE,
      engine,
      false,
      Constants.TEXTURETYPE_HALF_FLOAT,
    );
    pass.samples = 4;
  }

  /** Resolves when every texture and shader is in, once the scene has been built. */
  whenReady(): Promise<void> {
    return Promise.all([
      this.scene.whenReadyAsync(),
      softenReflection(this.scene, this.reflection),
    ]).then(() => undefined);
  }

  castShadows(...meshes: AbstractMesh[]): void {
    for (const mesh of meshes) this.shadows.addShadowCaster(mesh);
  }

  /** The lamp breathes a little; `on` is 0 for reduced motion. */
  flicker(time: number, on: number, level = 1): void {
    this.lamp.intensity =
      LAMP_POWER *
      level *
      (1 + on * (0.025 * Math.sin(time * 7.3) + 0.02 * Math.sin(time * 11.9 + 2)));
  }

  /** What is under a point, given as shares of the screen's width and height. */
  pick(u: number, v: number): AbstractMesh | null {
    return this.scene.pick(...this.pixel(u, v)).pickedMesh;
  }

  /** World picking ray through a point given as shares of the screen's width and height. */
  ray(u: number, v: number) {
    return this.scene.createPickingRay(...this.pixel(u, v), null, this.camera);
  }

  /** Where the line of sight through a point meets the plane at depth `z`. */
  onPlane(u: number, v: number, z: number): [x: number, y: number] {
    const ray = this.scene.createPickingRay(...this.pixel(u, v), null, this.camera);
    const reach = (z - ray.origin.z) / ray.direction.z;
    return [ray.origin.x + ray.direction.x * reach, ray.origin.y + ray.direction.y * reach];
  }

  private pixel(u: number, v: number): [number, number] {
    const scale = this.engine.getHardwareScalingLevel();
    return [u * this.engine.getRenderWidth() * scale, v * this.engine.getRenderHeight() * scale];
  }

  /** Old teak boards standing behind whatever hangs there. */
  buildWall({ tint, upright = false, face }: PlankWall): Mesh[] {
    const { scene, name } = this;
    const wood = new PBRMaterial(`M_${name}_planks`, scene);
    const load = (id: VillageBrandId) => {
      const texture = new Texture(villageBrandTextureUrl(id), scene);
      texture.anisotropicFilteringLevel = 8;
      return texture;
    };
    wood.albedoTexture = load("al_teak_bc");
    const bump = load("al_teak_n");
    bump.level = 1.3;
    wood.bumpTexture = bump;
    wood.albedoColor = Color3.FromHexString(tint).toLinearSpace();
    wood.metallic = 0;
    wood.roughness = 0.78;
    wood.reflectionTexture = this.reflection;
    wood.maxSimultaneousLights = 2;
    const boards = upright ? [-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5] : [-2, -1, 0, 1, 2];
    return boards.map((k) => {
      const plank = CreateBox(`${name}_plank`, { width: 22, height: 1.94, depth: 0.4 }, scene);
      const across = k * 2.02 + (upright ? 0.6 : 0.35);
      plank.position.set(upright ? across : k * 0.7, upright ? k * 0.7 : across, face + 0.2);
      plank.position.z += (k % 2) * 0.05;
      if (upright) plank.rotation.z = Math.PI / 2;
      plank.material = wood;
      plank.receiveShadows = true;
      plank.isPickable = false;
      const uv = plank.getVerticesData(VertexBuffer.UVKind)!;
      for (let i = 0; i < uv.length; i += 2) {
        uv[i] = uv[i] * 3.6 + k * 0.37;
        uv[i + 1] = uv[i + 1] * 0.34 + k * 0.29;
      }
      plank.setVerticesData(VertexBuffer.UVKind, uv);
      return plank;
    });
  }

  /** The very wall the thing hangs on, borrowing its textures from the world. */
  hangWall(source: PBRMaterial, { face, tile }: { face: number; tile: number }): void {
    const { scene, name } = this;
    const size = 24;
    const wall = CreatePlane(`${name}_wall`, { size }, scene);
    wall.position.z = face;
    wall.receiveShadows = true;
    wall.isPickable = false;
    // The boards lie along the picture and stand up on the wall.
    const uv = wall.getVerticesData(VertexBuffer.UVKind)!.map((n) => (n * size) / tile);
    for (let i = 0; i < uv.length; i += 2) [uv[i], uv[i + 1]] = [uv[i + 1], -uv[i]];
    wall.setVerticesData(VertexBuffer.UVKind, uv);
    const paint = new PBRMaterial(`M_${name}_wall`, scene);
    paint.albedoTexture = source.albedoTexture;
    paint.bumpTexture = source.bumpTexture;
    paint.albedoColor = source.albedoColor.scale(0.55);
    paint.metallic = 0;
    paint.roughness = source.roughness;
    paint.invertNormalMapX = source.invertNormalMapX;
    paint.invertNormalMapY = source.invertNormalMapY;
    paint.reflectionTexture = this.reflection;
    paint.maxSimultaneousLights = 2;
    wall.material = paint;
  }

  dispose(): void {
    this.scene.dispose();
  }
}
