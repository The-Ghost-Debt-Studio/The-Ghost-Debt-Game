import type { Scene } from "@babylonjs/core/scene";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { cloudDeck, cloudScud, type CloudMap } from "./stormClouds";

/**
 * How bright the cloud deck is by itself, and with a lightning flash inside it, at
 * the base exposure. Very little: a monsoon night under rain cloud, the moon only
 * a faint lightening somewhere behind it.
 */
const GLOW = 0.075;
const FLASH = 1.5;
/** A little flat fill from a flash: the whole sky goes pale for an instant. */
const FLASH_FILL = new Color3(0.05, 0.055, 0.07);
/** Exposure the sky is painted for: as Sora's eyes adapt, the sky stays night. */
const BASE_EXPOSURE = 1.45;
/** Drift round the dome, in turns per second: the deck crawls, the scud runs under it. */
const DECK_DRIFT = 0.0008;
const SCUD_DRIFT = 0.0032;

/**
 * The storm over the village (Art Bible 3): a heavy rain deck and torn low scud
 * on a dome centred on Sora, both drifting with the wind. Transitions cleanly to a
 * painted golden-hour Cambodian sunrise panorama (`setDawn`) when morning breaks.
 */
export class StormSky {
  readonly dome: Mesh;
  private readonly scene: Scene;
  private readonly material: StandardMaterial;
  private readonly deck: Texture;
  private readonly scud: Texture;
  private dawnTex: DynamicTexture | null = null;
  private isDawn = false;

  constructor(scene: Scene) {
    this.scene = scene;
    // Inside the camera's far plane (60 m), drawn at the same distance wherever Sora stands.
    this.dome = CreateSphere(
      "sky_dome",
      { diameter: 100, segments: 32, sideOrientation: Mesh.BACKSIDE },
      scene,
    );
    this.dome.infiniteDistance = true;
    this.dome.isPickable = false;
    this.dome.receiveShadows = false;
    const material = new StandardMaterial("M_sky_storm", scene);
    this.deck = cloudTexture(cloudDeck(), scene, "T_sky_cloud_deck");
    this.scud = cloudTexture(cloudScud(), scene, "T_sky_cloud_scud");
    // Light comes from the deck (emissive); the scud is the base colour it is multiplied by.
    material.emissiveTexture = this.deck;
    material.diffuseTexture = this.scud;
    material.emissiveColor = Color3.Black();
    material.diffuseColor = Color3.White();
    material.specularColor = Color3.Black();
    material.disableLighting = true;
    material.backFaceCulling = false;
    material.fogEnabled = false;
    this.dome.material = material;
    this.material = material;
    this.update(0, BASE_EXPOSURE, 0);
  }

  /**
   * Switches the sky dome from monsoon storm clouds to a rich atmospheric post-monsoon
   * golden-hour sunrise panorama (cool blue zenith → rose-peach horizon → glowing rising sun
   * & gilded morning cloud wisps).
   */
  setDawn(): void {
    this.isDawn = true;
    this.dome.setEnabled(true);
    if (!this.dawnTex) {
      this.dawnTex = buildDawnPanoramaTexture(this.scene);
    }
    this.material.emissiveTexture = this.dawnTex;
    this.material.diffuseTexture = null;
    this.material.diffuseColor = Color3.Black();
    this.material.emissiveColor = Color3.Black();
    this.dawnTex.level = 1.08;
  }

  /** Restores storm night sky (used if in-place retry ever restores night). */
  setNight(): void {
    this.isDawn = false;
    this.dome.setEnabled(true);
    this.material.emissiveTexture = this.deck;
    this.material.diffuseTexture = this.scud;
    this.material.diffuseColor = Color3.White();
    this.material.emissiveColor = Color3.Black();
  }

  /**
   * `flash` is the lightning's brightness, 0 to 1; `exposure` the camera's, which
   * the sky cancels out so it doesn't fade up to a dusk as her eyes adjust.
   */
  update(flash: number, exposure = BASE_EXPOSURE, dt = 0): void {
    if (this.isDawn) {
      if (this.dawnTex) {
        this.dawnTex.uOffset = (this.dawnTex.uOffset + dt * 0.00055) % 1;
      }
      return;
    }
    this.deck.uOffset = (this.deck.uOffset + dt * DECK_DRIFT) % 1;
    this.scud.uOffset = (this.scud.uOffset + dt * SCUD_DRIFT) % 1;
    const k = BASE_EXPOSURE / Math.max(BASE_EXPOSURE, exposure);
    this.deck.level = (GLOW + flash * FLASH) * k;
    FLASH_FILL.scaleToRef(flash * k, this.material.emissiveColor);
  }
}

function buildDawnPanoramaTexture(scene: Scene): DynamicTexture {
  const W = 1024;
  const H = 512;
  const tex = new DynamicTexture("T_sky_dawn_panorama", { width: W, height: H }, scene, false);
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  if (typeof document === "undefined") return tex;

  const ctx = tex.getContext() as CanvasRenderingContext2D;
  // Equirectangular sphere V=0 at zenith (top), V=0.5 at horizon (y=256), V=1 at nadir (bottom)
  const skyGrad = ctx.createLinearGradient(0, 0, 0, H);
  skyGrad.addColorStop(0.0, "#243b68"); // serene early morning indigo-blue zenith
  skyGrad.addColorStop(0.22, "#466898"); // clear morning azure
  skyGrad.addColorStop(0.36, "#8698b6"); // soft misty lavender-periwinkle
  skyGrad.addColorStop(0.45, "#dda582"); // warm rose-apricot cloud belt
  skyGrad.addColorStop(0.5, "#f7c988"); // luminous Cambodian golden sunrise horizon
  skyGrad.addColorStop(0.55, "#b78d6c"); // misty sunlit valley treeline bounce
  skyGrad.addColorStop(0.7, "#584a3c"); // damp morning earth haze
  skyGrad.addColorStop(1.0, "#2f2922");
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, W, H);

  // Glowing rising sun bloom in the east-southeast horizon (matches VillageLights dawn sun direction)
  const sunX = W * 0.22;
  const sunY = H * 0.465;
  const halo = ctx.createRadialGradient(sunX, sunY, 4, sunX, sunY, 260);
  halo.addColorStop(0.0, "rgba(255, 250, 224, 0.96)");
  halo.addColorStop(0.1, "rgba(255, 228, 162, 0.85)");
  halo.addColorStop(0.32, "rgba(255, 178, 108, 0.44)");
  halo.addColorStop(0.68, "rgba(232, 134, 96, 0.14)");
  halo.addColorStop(1.0, "rgba(220, 120, 88, 0)");
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, W, H);

  // Soft layered post-monsoon morning stratus & rose-gold lit cloud wisps wrapping seamlessly
  const drawCloudBand = (
    cx: number,
    cy: number,
    rx: number,
    ry: number,
    topColor: string,
    botColor: string,
  ) => {
    for (const shift of [-W, 0, W]) {
      const x = cx + shift;
      if (x + rx < 0 || x - rx > W) continue;
      ctx.save();
      ctx.filter = "blur(10px)";
      const g = ctx.createLinearGradient(x, cy - ry, x, cy + ry);
      g.addColorStop(0, topColor);
      g.addColorStop(0.55, botColor);
      g.addColorStop(1, "rgba(255, 214, 152, 0)");
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  // High cool-lavender & rose-bellied morning clouds
  const clouds: readonly [number, number, number, number, string, string][] = [
    [160, 170, 155, 24, "rgba(182, 180, 206, 0.44)", "rgba(255, 206, 152, 0.56)"],
    [320, 198, 175, 26, "rgba(196, 178, 188, 0.38)", "rgba(255, 212, 148, 0.62)"],
    [540, 155, 190, 28, "rgba(136, 154, 188, 0.42)", "rgba(226, 172, 148, 0.38)"],
    [780, 182, 165, 24, "rgba(128, 148, 182, 0.42)", "rgba(218, 166, 146, 0.34)"],
    [940, 205, 145, 22, "rgba(176, 168, 186, 0.4)", "rgba(248, 194, 142, 0.52)"],
    [220, 228, 130, 16, "rgba(255, 222, 168, 0.55)", "rgba(255, 240, 196, 0.65)"],
    [660, 224, 180, 18, "rgba(186, 164, 172, 0.34)", "rgba(244, 188, 146, 0.42)"],
    [88, 132, 130, 20, "rgba(130, 154, 190, 0.36)", "rgba(232, 184, 150, 0.35)"],
    [435, 118, 148, 18, "rgba(116, 142, 180, 0.34)", "rgba(206, 164, 152, 0.28)"],
  ];
  for (const [cx, cy, rx, ry, cTop, cBot] of clouds) {
    drawCloudBand(cx, cy, rx, ry, cTop, cBot);
  }

  // Luminous golden mist veil right along the horizon line so distant forest fades naturally
  const horizonGlow = ctx.createLinearGradient(0, H * 0.44, 0, H * 0.56);
  horizonGlow.addColorStop(0, "rgba(255, 214, 158, 0)");
  horizonGlow.addColorStop(0.5, "rgba(255, 214, 158, 0.36)");
  horizonGlow.addColorStop(1, "rgba(216, 168, 128, 0)");
  ctx.fillStyle = horizonGlow;
  ctx.fillRect(0, H * 0.44, W, H * 0.12);

  // Sphere V runs top (zenith) to bottom (nadir), matching canvas Y: upload without vertical flip.
  tex.update(false);
  scene.onDisposeObservable.addOnce(() => tex.dispose());
  return tex;
}

function cloudTexture(map: CloudMap, scene: Scene, name: string): Texture {
  // Rows run zenith to nadir, as the sphere's V does: uploaded as they are.
  const texture = RawTexture.CreateRGBATexture(
    map.data,
    map.width,
    map.height,
    scene,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  texture.name = name;
  texture.wrapU = Texture.WRAP_ADDRESSMODE;
  texture.wrapV = Texture.CLAMP_ADDRESSMODE;
  return texture;
}
