import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import { ClusteredLightContainer } from "@babylonjs/core/Lights/Clustered/clusteredLightContainer";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Game } from "@/core/Game";
import type { Area } from "@/core/areaLoader";
import { FLAME_COLOR, limitLightToRange } from "@/render/renderSetup";
import { softFalloff, useSoftFalloff } from "@/render/softLampFalloff";
import { applyRainWetness } from "@/render/surfaceDetail";
import { applyFoliageWind, type FoliageWind } from "@/render/FoliageWind";
import { DAWN_LOOK } from "@/render/nightLook";
import { NIGHT_GRADE } from "@/render/nightGrade";
import { LowGroundMist } from "@/render/LowGroundMist";
import type { MistPocket } from "@/render/mist";
import { VILLAGE_NIGHT } from "@/episodes/ep1/data/villageLook";
import { PAGODA_FOG, PAGODA_GRADE, PAGODA_LOOK, PAGODA_MIST } from "./pagodaLook";
import { PagodaSky } from "./PagodaSky";

export interface PagodaLightsOptions {
  /** `"village"` uses Episode 1's exact night-vision sky, moon, wet sheen, and clustered shop practicals. */
  look?: "pagoda" | "village";
}

const FOG_FLAMES = 4;

/**
 * Episode 1's calibrated lamp and surfaces, in either the pagoda's misty night (`pagodaLook.ts`)
 * or Episode 1's exact indigo-blue night vision (`VILLAGE_NIGHT`) for Scene I's hamlet road.
 */
export class PagodaLights {
  readonly lamp: PointLight;
  readonly flames: PointLight[] = [];
  readonly sky: HemisphericLight;
  readonly moon: DirectionalLight;
  private readonly wind: FoliageWind[] = [];
  private readonly practicals: ClusteredLightContainer | null = null;
  private readonly villageLook: boolean;
  /** 0–1 while an apparition is close: the lamp gutters. */
  scare = 0;
  /** 0–1 while Sora stands inside a roofed shop or house (lowers moon/sky fill indoors in village mode). */
  indoors = 0;
  private mist: LowGroundMist | null = null;
  private readonly heavens: PagodaSky;
  private time = 0;
  private shade = 1;
  private daytime = false;
  private fogLights: PointLight[] | null = null;
  private fogPickTimer = 0;
  private readonly fogPick: PointLight[] = [];
  private readonly fogScore: number[] = [];

  constructor(
    private readonly game: Game,
    area: Area,
    /** Ground mist pockets for this scene (at most eight); the pagoda's by default. */
    private readonly mistPockets: MistPocket[] = PAGODA_MIST,
    options: PagodaLightsOptions = {},
  ) {
    this.villageLook = options.look === "village";
    const scene = game.scene;
    const baseLook = this.villageLook ? VILLAGE_NIGHT : PAGODA_LOOK;
    scene.clearColor = new Color4(...baseLook.clearColor, 1);
    this.sky = new HemisphericLight("pagoda_sky", new Vector3(0.2, 1, -0.3), scene);
    if (this.villageLook) {
      this.sky.diffuse = new Color3(0.52, 0.62, 0.8);
      this.sky.groundColor = new Color3(0.2, 0.25, 0.31);
      this.sky.specular = new Color3(0.07, 0.0875, 0.12);
    } else {
      this.sky.diffuse = new Color3(0.48, 0.56, 0.72);
      this.sky.groundColor = new Color3(0.13, 0.16, 0.2);
      this.sky.specular = new Color3(0.03, 0.04, 0.06);
    }
    this.sky.intensity = baseLook.skyIntensity;
    this.moon = new DirectionalLight("pagoda_moon", new Vector3(-0.3, -0.7, 0.5), scene);
    this.moon.diffuse = Color3.FromHexString(this.villageLook ? "#8EB2EC" : "#7F9FD6");
    if (this.villageLook) this.moon.specular = new Color3(0.18, 0.22, 0.3);
    this.moon.intensity = baseLook.moonIntensity;
    this.lamp = new PointLight("player_lamp", new Vector3(-0.06, -0.14, 0.1), scene);
    this.lamp.parent = game.camera;
    this.lamp.diffuse = Color3.FromHexString("#FFD4A0");
    this.lamp.range = this.villageLook ? 14.5 : 14;
    useSoftFalloff(this.lamp);
    this.lamp.intensity = 0;
    for (const mesh of scene.meshes) mesh.computeWorldMatrix(true);
    for (const [id, marker] of area.level.flames) {
      const light = new PointLight("pagoda_" + id, marker.position.clone(), scene);
      const rawIntensity = Number(marker.extras.intensity) || 2.2;
      const rawRange = Number(marker.extras.radius) || 5.4;
      if (this.villageLook) {
        if (/^shop_\d+_\w+_(main|back)$/.test(id)) {
          light.diffuse = Color3.FromHexString("#FFC880");
          light.intensity = Math.max(8.5, rawIntensity * 4.4);
          light.range = Math.max(9.5, rawRange * 1.38);
        } else if (/^shop_\d+_\w+_(veranda|annex)$/.test(id)) {
          light.diffuse = Color3.FromHexString("#FFD292");
          light.intensity = Math.max(5.8, rawIntensity * 3.8);
          light.range = Math.max(8.5, rawRange * 1.35);
        } else if (/^vroad_desk_lamp_/.test(id)) {
          light.diffuse = Color3.FromHexString("#FFD088");
          light.intensity = Math.max(5.5, rawIntensity * 2.8);
          light.range = 6.0;
        } else if (/^temple_/.test(id)) {
          light.diffuse = Color3.FromHexString(id.includes("altar") ? "#FFB25E" : "#FFA654");
          light.intensity = id.includes("altar") ? 9.5 : id.includes("porch") ? 7.6 : 6.4;
          light.range = id.includes("altar") ? 10.5 : 9.2;
        } else if (/^(candle_|stupa_field_)/.test(id)) {
          light.diffuse = Color3.FromHexString("#FFB652");
          light.intensity = Math.max(1.8, rawIntensity * 2.2);
          light.range = Math.max(4.4, rawRange * 0.9);
        } else {
          light.diffuse = FLAME_COLOR.clone();
          light.intensity = rawIntensity * 1.8;
          light.range = Math.max(6.2, rawRange * 1.15);
        }
      } else {
        light.diffuse = FLAME_COLOR.clone();
        light.range = rawRange;
        light.intensity = rawIntensity;
      }
      light.metadata = { base: light.intensity, fogScatter: this.villageLook ? 0.25 : 1 };
      if (!this.villageLook) limitLightToRange(light, scene.meshes);
      this.flames.push(light);
    }
    // Warm gooseneck sign lights shining onto every Episode 1-style shop fascia banner!
    if (this.villageLook) {
      for (const mesh of scene.meshes) {
        if (!(mesh instanceof Mesh)) continue;
        if (!/^ep2_brand_banner_/.test(mesh.name)) continue;
        mesh.computeWorldMatrix(true);
        const center = mesh.getBoundingInfo().boundingBox.centerWorld.clone();
        const out = Vector3.TransformNormal(Vector3.Right(), mesh.getWorldMatrix());
        out.y = 0;
        if (out.lengthSquared() < 1e-6) out.set(1, 0, 0);
        else out.normalize();
        const pos = center.add(out.scale(0.62)).add(new Vector3(0, 0.22, 0));
        const lamp = new PointLight(`pagoda_gooseneck_${mesh.name}`, pos, scene);
        lamp.diffuse = Color3.FromHexString("#FFD8A0");
        lamp.intensity = 6.2;
        lamp.range = 6.5;
        lamp.metadata = { base: lamp.intensity, fogScatter: 0.1 };
        this.flames.push(lamp);
      }
    }
    if (this.villageLook && this.flames.length > 0) {
      this.practicals = new ClusteredLightContainer("road_shop_practicals", this.flames, scene);
      this.practicals.maxRange = 14;
      this.practicals.renderPriority = 2;
      this.practicals.shadowEnabled = false;
    }
    this.lamp.renderPriority = 10;
    this.moon.renderPriority = 4;
    this.sky.renderPriority = 3;
    scene.requireLightSorting = !this.practicals;
    for (const light of [this.lamp, this.moon, this.sky, ...this.flames])
      light.shadowEnabled = false;
    const moonDisc = CreateSphere("pagoda_moon_disc", { diameter: 2.4, segments: 20 }, scene);
    moonDisc.position.set(-24, 38, -40);
    moonDisc.isPickable = false;
    moonDisc.applyFog = false;
    const moonSurface = new StandardMaterial("pagoda_moon_surface", scene);
    moonSurface.disableLighting = true;
    moonSurface.emissiveColor.set(0.5, 0.56, 0.64);
    moonDisc.material = moonSurface;
    this.heavens = new PagodaSky(scene, moonDisc.position);
    if (game.preset.name !== "low") {
      this.moon.position.set(15, 32, -20);
      this.moon.orthoLeft = -42;
      this.moon.orthoRight = 42;
      this.moon.orthoTop = 44;
      this.moon.orthoBottom = -44;
      this.moon.shadowMinZ = 1;
      this.moon.shadowMaxZ = 110;
      this.moon.shadowEnabled = true;
      const shadows = new ShadowGenerator(game.preset.name === "medium" ? 1024 : 2048, this.moon);
      shadows.usePercentageCloserFiltering = true;
      shadows.bias = 0.0005;
      shadows.normalBias = 0.025;
      const casters: Mesh[] = [];
      for (const mesh of area.container.meshes) {
        mesh.receiveShadows = true;
        if (
          mesh instanceof Mesh &&
          /M_ep2_(stone|moss|teak|boards|plaster|chalk|soot|ochre|red|carved|column|tiles|bark|gate_|wall|roof|timber|brick|temple_)|M_phra_phum_|M_vroad_shop_(wall|roof|post|deck|plaster|tin|clay)|M_forest_leaf|M_flora_(forest_tree|forest_banyan|sugar_palm|bamboo_clump|banana_clump)/.test(
            mesh.material?.name ?? "",
          )
        ) {
          shadows.addShadowCaster(mesh);
          casters.push(mesh);
        }
      }
      let readyFrames = 0;
      const freeze = scene.onAfterRenderObservable.add(() => {
        if (!casters.every((mesh) => mesh.isDisposed() || mesh.isReady(true))) return;
        if (++readyFrames < 3) return;
        const map = shadows.getShadowMap();
        if (map) {
          map.refreshRate = 0;
          map.resetRefreshCounter();
        }
        freeze.remove();
      });
      scene.onDisposeObservable.addOnce(() => shadows.dispose());
    }
    const mats = this.villageLook ? scene.materials : area.container.materials;
    for (const mat of mats) {
      if (mat instanceof PBRMaterial) {
        mat.maxSimultaneousLights = 8;
        if (this.villageLook) applyRainWetness(mat);
      }
    }
    // Foliage bends to the game's shared wind, as in Episode 1's forest.
    this.wind.push(...applyFoliageWind(area.container.materials, game.wind));
  }

  /** Keeps camera-space viewmodel meshes (hands, held lamp) out of clustered world practicals. */
  excludeFromPracticals(meshes: readonly AbstractMesh[]): void {
    this.practicals?.excludedMeshes.push(...meshes);
  }

  begin(): void {
    const g = this.game;
    g.addFlameLights(this.lamp, ...this.flames.slice(0, FOG_FLAMES));
    this.fogLights = g.pipeline.fog?.lights ?? null;
    // A close night under the canopy: the crowns move all the time, and gusts roll through.
    g.wind.base = 0.45;
    g.wind.calm = 0;
    const look = this.villageLook ? VILLAGE_NIGHT : PAGODA_LOOK;
    g.atmosphere.baseExposure = look.baseExposure;
    g.atmosphere.maxExposure = look.maxExposure;
    g.atmosphere.nightSightIntensity = look.nightSightIntensity;
    g.atmosphere.nightSight.range = look.nightSightRange;
    g.atmosphere.setGrade(this.villageLook ? NIGHT_GRADE : PAGODA_GRADE);
    if (g.pipeline.fog) {
      g.pipeline.fog.density = this.villageLook ? 0.026 : PAGODA_LOOK.fogDensity;
      g.pipeline.fog.heightFalloff = PAGODA_FOG.heightFalloff;
      g.pipeline.fog.maxDistance = PAGODA_FOG.maxDistance;
      g.pipeline.fog.ambient.set(...look.fogAmbient);
      g.pipeline.fog.setMistPockets(this.mistPockets);
    } else {
      g.scene.fogDensity = this.villageLook ? 0.026 : PAGODA_LOOK.fogDensity;
      g.scene.fogColor.set(...look.fogAmbient);
    }
    // Wisps drifting low over the mist, on every preset: one draw.
    this.mist = new LowGroundMist(g.scene, this.mistPockets);
  }

  private chooseFogLights(): void {
    const fog = this.fogLights;
    if (!fog) return;
    const eye = this.game.camera.globalPosition;
    const pick = this.fogPick;
    const score = this.fogScore;
    pick.length = 0;
    score.length = 0;
    for (const light of this.flames) {
      if (light.intensity < 0.02) continue;
      const s = light.intensity / Math.max(4, Vector3.DistanceSquared(eye, light.position));
      let at = pick.length;
      while (at > 0 && score[at - 1] < s) at--;
      if (at >= FOG_FLAMES) continue;
      pick.splice(at, 0, light);
      score.splice(at, 0, s);
      if (pick.length > FOG_FLAMES) {
        pick.length = FOG_FLAMES;
        score.length = FOG_FLAMES;
      }
    }
    fog.length = 0;
    fog.push(this.lamp, ...pick);
  }

  /** Light reaching Sora's eyes in Episode 1 units (1 = her lamp at arm's length). */
  private lightAtEye(flame: number): number {
    let light = flame * (6 / 14);
    const eye = this.game.camera.globalPosition;
    for (let i = 0; i < this.flames.length; i++) {
      const l = this.flames[i];
      const d2 = Math.max(0.25, Vector3.DistanceSquared(eye, l.position));
      light += l.intensity / d2 / 14;
    }
    return light;
  }

  update(dt: number, flame: number): void {
    this.time += dt;
    const shade = Math.max(0.5, Math.min(1, (this.game.interaction.distance / 1.3) ** 2));
    this.shade += (shade - this.shade) * Math.min(1, dt * 5);
    // An apparition makes the flame gutter and nearly die.
    const gutter = this.scare > 0 ? 1 - this.scare * (0.55 + 0.45 * Math.random()) : 1;
    const range = this.lamp.range;
    const physical = this.villageLook ? 26 : 27;
    this.lamp.intensity =
      (physical / (16 * softFalloff(4, range))) *
      flame *
      gutter *
      this.shade *
      (0.9 + 0.06 * Math.sin(this.time * 7.3) + 0.04 * Math.sin(this.time * 13.1));
    for (const [i, l] of this.flames.entries())
      l.intensity =
        (l.metadata as { base: number }).base *
        (0.9 + 0.07 * Math.sin(this.time * 8.3 + i) + 0.03 * Math.sin(this.time * 15.1 + i * 2));
    if (this.villageLook && !this.daytime) {
      const lampOff = Math.max(0, 1 - flame * 4);
      const skyDrop = 0.48 - 0.26 * lampOff;
      const moonDrop = 0.54 - 0.26 * lampOff;
      this.sky.intensity = VILLAGE_NIGHT.skyIntensity * (1 - skyDrop * this.indoors);
      this.moon.intensity = VILLAGE_NIGHT.moonIntensity * (1 - moonDrop * this.indoors);
      this.fogPickTimer -= dt;
      if (this.fogPickTimer <= 0) {
        this.fogPickTimer = 0.25;
        this.chooseFogLights();
      }
      this.game.atmosphere.update(dt, this.lightAtEye(flame));
    } else {
      this.game.atmosphere.update(dt, this.daytime ? 1 : flame * (6 / 14) + 0.05);
    }
    this.heavens.update(this.game.pipeline.main.imageProcessing.exposure);
  }
  dawn(): void {
    this.daytime = true;
    this.sky.intensity = DAWN_LOOK.skyIntensity;
    this.sky.diffuse.set(0.78, 0.77, 0.69);
    this.moon.intensity = 0.35;
    this.moon.diffuse.set(1, 0.8, 0.58);
    const g = this.game;
    g.scene.clearColor.set(...DAWN_LOOK.clearColor, 1);
    g.atmosphere.baseExposure = DAWN_LOOK.baseExposure;
    g.atmosphere.maxExposure = DAWN_LOOK.maxExposure;
    g.atmosphere.nightSightIntensity = 0;
    g.atmosphere.setGrade(NIGHT_GRADE);
    this.heavens.hide();
    if (g.pipeline.fog) {
      g.pipeline.fog.density = 0.01;
      g.pipeline.fog.heightFalloff = 0.35;
      g.pipeline.fog.maxDistance = 40;
      g.pipeline.fog.ambient.set(...DAWN_LOOK.fogAmbient);
      g.pipeline.fog.mistStrength = 0.3;
    } else {
      g.scene.fogDensity = 0.01;
      g.scene.fogColor.set(...DAWN_LOOK.fogAmbient);
    }
    this.mist?.stop();
  }
}
