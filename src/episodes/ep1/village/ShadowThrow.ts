import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Matrix, Vector2 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { BlurPostProcess } from "@babylonjs/core/PostProcesses/blurPostProcess";
import type { Scene } from "@babylonjs/core/scene";

/** Only a lamp sees what is on this layer: never Sora (her camera's mask is 0x0FFFFFFF). */
export const LAMP_ONLY = 0x10000000;

/** Flat black, both sides: how anything looks from behind its own shadow. */
export function inkOf(scene: Scene): StandardMaterial {
  const ready = scene.getMaterialByName("M_shadow_ink");
  if (ready instanceof StandardMaterial) return ready;
  const ink = new StandardMaterial("M_shadow_ink", scene);
  ink.disableLighting = true;
  ink.emissiveColor = Color3.Black();
  ink.diffuseColor = Color3.Black();
  ink.specularColor = Color3.Black();
  ink.backFaceCulling = false;
  ink.fogEnabled = false;
  return ink;
}

interface View {
  at: Vector3;
  towards: Vector3;
  /** The whole angle it takes in (radians). */
  angle: number;
}

export interface ThrowOptions {
  /** The lamp whose light falls on the wall. */
  lamp: View & { range: number; colour: Color3 };
  /** Where the shadow is drawn from: the lamp itself, unless the light comes through from behind. */
  eye?: View;
  /** What the light falls on. */
  onto: readonly AbstractMesh[];
  /** What stands in it. */
  casts: readonly AbstractMesh[];
  nearest: number;
  farthest: number;
  /** How soft its edges are, in texels. */
  soft: number;
  /** Through a blind: seen from the other side, left is right. */
  mirrored?: boolean;
}

const SIZE = 2048;
const FLIPPED = false;

/**
 * A real lamp's real shadow, of things that are there and of someone who is not. What the lamp
 * sees is drawn in black on white, and thrown on the wall through a spotlight (`projectionTexture`)
 * from the same place: it falls, grows and slants as the light would have it. The game's lamps
 * cast no shadows of their own, and no shadow map could hold a hair.
 */
export class ShadowThrow {
  readonly light: SpotLight;
  private readonly picture: RenderTargetTexture;
  private readonly camera: FreeCamera;
  private readonly baseLightAt: Vector3;
  private readonly baseEyeAt: Vector3;
  private readonly baseTarget: Vector3;
  private moving = false;

  constructor(
    private readonly scene: Scene,
    name: string,
    options: ThrowOptions,
  ) {
    const { lamp, eye = lamp } = options;
    this.baseLightAt = lamp.at.clone();
    this.baseEyeAt = eye.at.clone();
    this.baseTarget = eye.towards.clone();
    const active = scene.activeCamera;
    this.camera = new FreeCamera(`${name}_eye`, eye.at.clone(), scene, false);
    scene.activeCamera = active;
    this.camera.setTarget(eye.towards.clone());
    this.camera.fov = eye.angle;
    this.camera.minZ = options.nearest;
    this.camera.maxZ = options.farthest;
    this.camera.layerMask = 0xffffffff;
    // The spotlight reads its picture from the bottom up; and from behind, left is right.
    const turned = Matrix.Scaling(options.mirrored ? -1 : 1, FLIPPED ? -1 : 1, 1);
    this.camera.freezeProjectionMatrix(
      Matrix.PerspectiveFovLH(
        eye.angle,
        1,
        options.nearest,
        options.farthest,
        scene.getEngine().isNDCHalfZRange,
      ).multiply(turned),
    );

    const picture = new RenderTargetTexture(`T_${name}`, SIZE, scene, { samples: 4 });
    picture.activeCamera = this.camera;
    // Only black on white: not the occlusion and motion buffers the main view fills.
    picture.noPrePassRenderer = true;
    picture.renderParticles = false;
    picture.clearColor = new Color4(1, 1, 1, 1);
    picture.wrapU = picture.wrapV = Texture.CLAMP_ADDRESSMODE;
    picture.renderList = [...options.casts];
    picture.setMaterialForRendering([...options.casts], inkOf(scene));
    if (options.soft > 0) {
      const engine = scene.getEngine();
      for (const [axis, x, y] of [
        ["x", 1, 0],
        ["y", 0, 1],
      ] as const)
        picture.addPostProcess(
          new BlurPostProcess(
            `${name}_soft_${axis}`,
            new Vector2(x, y),
            options.soft,
            1,
            null,
            Texture.BILINEAR_SAMPLINGMODE,
            engine,
          ),
        );
    }
    this.picture = picture;
    scene.customRenderTargets.push(picture);

    const light = new SpotLight(
      name,
      lamp.at.clone(),
      lamp.towards.subtract(lamp.at).normalize(),
      lamp.angle,
      0,
      scene,
    );
    light.diffuse = lamp.colour.clone();
    light.specular = lamp.colour.scale(0.3);
    light.range = lamp.range;
    light.intensity = 0;
    light.shadowEnabled = false;
    // After the village's own lamps (2) and before what is merely near (VillageLights).
    light.renderPriority = 1.6;
    light.projectionTexture = picture;
    light.projectionTextureLightNear = 0.1;
    light.projectionTextureLightFar = lamp.range;
    light.includedOnlyMeshes = [...options.onto];
    this.light = light;
    this.still();
  }

  /** Moves the lamp and shadow camera slightly (e.g. a real kerosene flame trembling in a draft). */
  sway(offset: Vector3): void {
    this.baseLightAt.addToRef(offset, this.light.position);
    this.baseEyeAt.addToRef(offset, this.camera.position);
    this.camera.setTarget(this.baseTarget);
    this.baseTarget.subtractToRef(this.light.position, this.light.direction);
    this.light.direction.normalize();
  }

  /** Someone moves in the light: it is drawn anew every frame. */
  move(): void {
    if (this.moving) return;
    this.moving = true;
    this.picture.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONEVERYFRAME;
  }

  /** Nobody does: drawn once more as it stands, and kept. */
  still(): void {
    this.moving = false;
    this.picture.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
    this.picture.resetRefreshCounter();
  }

  /** Adds someone to what stands in the light. */
  admit(mesh: AbstractMesh): void {
    this.picture.renderList?.push(mesh);
    this.picture.setMaterialForRendering(mesh, inkOf(this.scene));
  }

  dispose(): void {
    const i = this.scene.customRenderTargets.indexOf(this.picture);
    if (i >= 0) this.scene.customRenderTargets.splice(i, 1);
    this.light.dispose();
    this.picture.dispose();
    this.camera.dispose();
  }
}
