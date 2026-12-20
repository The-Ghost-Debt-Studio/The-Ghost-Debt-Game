import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { DirectionalLight } from "@babylonjs/core/Lights/directionalLight";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { ClusteredLightContainer } from "@babylonjs/core/Lights/Clustered/clusteredLightContainer";
import type { Draught } from "../data/draught";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Area } from "@/core/areaLoader";
import { FLAME_COLOR, limitLightToRange } from "@/render/renderSetup";
import { softFalloff, useSoftFalloff } from "@/render/softLampFalloff";
import { applyRainWetness } from "@/render/surfaceDetail";
import { FARM_STORM_GAP, Lightning } from "@/render/weather/Lightning";
import { DAWN_LOOK } from "@/render/nightLook";
import { gutter } from "@/shared/motion/flicker";
import { VILLAGE_NIGHT } from "../data/villageLook";

/**
 * The village at night (Art Bible, section 3): a dark, rain-heavy sky; the
 * funeral tent glowing from its hanging oil lamps and altar candles; lightning;
 * and Sora's hurricane lamp, the hero light, carried at her side.
 */
/** Working light calibrated at 4 m, with a soft core to protect nearby skin and paper. */
const PHYSICAL_INTENSITY = 26;
const LAMP_RANGE = 14.5;
/**
 * With the soft falloff (render/softLampFalloff.ts), the same light at Sora's
 * working distance, 4 m. The extended pool exposes the trail ahead while the
 * soft core and inspection shade protect what she holds up close.
 */
const LAMP_INTENSITY = PHYSICAL_INTENSITY / (16 * softFalloff(4, LAMP_RANGE));
/**
 * Close to what she looks at, Sora's lamp is shaded down a little more, as she
 * would lower it: full beyond this distance (m), and never below the floor. The
 * soft falloff already keeps what she holds from burning out; this keeps an object
 * she inspects at 1 m as bright as it was, and one at 0.5 m from glaring.
 */
const SHADE_FROM = 1.2;
const SHADE_FLOOR = 0.62;

/**
 * The game's light intensity for one watt of a preview's Cycles point light, calibrated
 * by eye adaptation against the approved funeral_wide preview (Nov 22, 2026): at this
 * strength its candle pools, mats and ceiling measure within a few levels of the
 * preview's. Sora's lamp is the game's own hero light and stays as tuned.
 */
export const WATT = 0.4;
/** The funeral's lights: the old tent's and altar's, and those under the house (fu_). */
export const FUNERAL_LIGHT = /^(tent|altar|coffin|fu_)/;
/**
 * The level hangs the fire pot's light a hand's breadth over its rim, where it bleaches the clay
 * and the ash white and no log looks burnt. It belongs over the flames, this much higher (m).
 */
const FIRE_LIFT = 0.8;
/** Of a practical light's strength, the share the rain mist scatters back as its halo. */
export const FOG_SCATTER = 0.3;
/** Flames given a halo in the fog besides Sora's lamp (VolumetricFog's five lights). */
const FOG_FLAMES = 4;
/** Lights of a kind (candle by candle) are merged no further apart than this (m): never through a wall. */
const MERGE_REACH = 2.0;
/** Props' small lights: after the practicals (2), so they never take a village light's slot. */
const LOCAL_LIGHT_PRIORITY = 1.5;

function flameColour(extra: unknown): Color3 {
  if (Array.isArray(extra) && extra.length === 3 && extra.every((c) => Number.isFinite(Number(c))))
    return new Color3(Number(extra[0]), Number(extra[1]), Number(extra[2]));
  return FLAME_COLOR.clone();
}

/**
 * Merges the nearest lights of a kind (fu_candle_012 into fu_candle_013, never a candle
 * into the bulb) until `budget` remain or none of a kind stand within MERGE_REACH: the
 * merged light sits at their strength-weighted middle with their summed strength.
 */
export function mergeLights(lights: readonly PointLight[], budget: number): PointLight[] {
  const live = [...lights];
  const kind = (light: PointLight) => light.name.replace(/_\d+$/, "");
  const strength = (light: PointLight) => (light.metadata as { base: number }).base;
  while (live.length > budget) {
    let bi = -1,
      bj = -1,
      best = MERGE_REACH;
    for (let i = 0; i < live.length; i++)
      for (let j = i + 1; j < live.length; j++) {
        if (kind(live[i]) !== kind(live[j])) continue;
        const d = Vector3.Distance(live[i].position, live[j].position);
        if (d < best) [bi, bj, best] = [i, j, d];
      }
    if (bi < 0) break;
    const a = live[bi],
      b = live[bj];
    const wa = strength(a),
      wb = strength(b),
      w = wa + wb;
    a.position = a.position.scale(wa / w).addInPlace(b.position.scale(wb / w));
    a.diffuse = a.diffuse.scale(wa / w).add(b.diffuse.scale(wb / w));
    a.range = Math.min(12, Math.max(a.range, b.range) + best / 2);
    a.intensity = w;
    a.metadata = { ...(a.metadata as object), base: w };
    b.dispose();
    live.splice(bj, 1);
  }
  return live;
}

export class VillageLights {
  /** A2-01 snuffs the hanging lamps independently of incense dimming. */
  hangingLevel = 1;
  /** Story-authored practical lamp levels, independent of wick flicker and incense. */
  readonly practicalLevels = new Map<string, number>();
  readonly flames: PointLight[] = [];
  readonly lamp: PointLight;
  readonly storm = new Lightning(Math.random, FARM_STORM_GAP);
  /** Sora's lamp flame, 0 (out) to 1 (full), from the vigil's Lamp. */
  lampFlame = 0;
  /** The pavilion's lamps and candles, dimmed as the incense dies (A1-10). */
  tentLevel = 1;
  /** Distance to what Sora is looking at (m), for shading the lamp up close. */
  lookingAt = Infinity;
  private shade = 1;
  private readonly sky: HemisphericLight;
  private readonly moon: DirectionalLight;
  private readonly flash: DirectionalLight;
  private time = 0;
  private readonly phases: number[] = [];

  /** The previews' practical lights, merged to the preset's budget, in one clustered container. */
  readonly clustered: PointLight[] = [];
  readonly maxSimultaneousLights: number;
  private readonly flameMeta: {
    base: number;
    funeral: boolean;
    isFire: boolean;
    isBulb: boolean;
  }[] = [];
  private readonly practicals: ClusteredLightContainer | null;
  /** The volumetric fog's light list, refilled each frame with the lamp and the flames that matter most to Sora. */
  fogLights: PointLight[] | null = null;
  private readonly camera: Camera;

  /** `budget`: how many clustered lights the quality preset allows (QualityPreset.clusteredLights). */
  constructor(scene: Scene, area: Area, camera: Camera, budget = 32, maxSimultaneousLights = 8) {
    this.camera = camera;
    this.maxSimultaneousLights = maxSimultaneousLights;
    // Rain-heavy sky with the moon somewhere behind the clouds: near black, the
    // storm dome and fog just light enough that roofs, palms and the flag read as
    // silhouettes (Art Bible 1, 3).
    scene.clearColor = new Color4(...VILLAGE_NIGHT.clearColor, 1);
    this.sky = new HemisphericLight("night_sky", new Vector3(0.2, 1, -0.3), scene);
    this.sky.diffuse = new Color3(0.52, 0.62, 0.8);
    // Cool moonlit ground bounce keeps under-stilt spaces, mud paths, and shadowed props readable.
    this.sky.groundColor = new Color3(0.2, 0.25, 0.31);
    this.sky.specular = new Color3(0.07, 0.0875, 0.12);
    // Soft cloud bounce exposes leaf veins and bark between pools of lamplight.
    this.sky.intensity = VILLAGE_NIGHT.skyIntensity;
    // The moon hides low in the south, over the flooded fields: their water catches it.
    this.moon = new DirectionalLight("moonlight", new Vector3(-0.25, -0.45, -0.85), scene);
    // Crisp silver-blue monsoon moonlight rim so roofs, palms, stupas and tracks read cleanly.
    this.moon.diffuse = Color3.FromHexString("#8EB2EC");
    this.moon.specular = new Color3(0.18, 0.22, 0.3);
    this.moon.intensity = VILLAGE_NIGHT.moonIntensity;

    this.flash = new DirectionalLight("lightning", new Vector3(0.4, -1, 0.5), scene);
    this.flash.diffuse = new Color3(0.75, 0.82, 1);
    this.flash.intensity = 0;

    // Include authored runtime props at their actual world positions.
    for (const mesh of scene.meshes) mesh.computeWorldMatrix(true);
    // The approved previews' lights (Nov 22, 2026) carry their Cycles strength in watts
    // (tools/areas/rebuild-farmstead.py): they all go into one clustered container, which
    // takes a single light slot in every material however many candles burn. The older
    // markers keep their own intensity and a light of their own.
    const practicals: PointLight[] = [];
    for (const [id, marker] of area.level.flames) {
      const watts = Number(marker.extras.watts) || 0;
      const light = new PointLight(id, marker.position.clone(), scene);
      if (id === "fu_fire") light.position.y += FIRE_LIFT;
      light.diffuse = flameColour(marker.extras.color);
      light.range = Number(marker.extras.radius) || 4;
      light.intensity = watts > 0 ? watts * WATT : Number(marker.extras.intensity) || 2;
      light.metadata = { base: light.intensity, fogScatter: watts > 0 ? FOG_SCATTER : 1 };
      if (watts > 0) {
        practicals.push(light);
        continue;
      }
      // Each flame lights only what it reaches, so a mesh's light slots go to the
      // flames near it rather than the first ones in the list.
      limitLightToRange(light, scene.meshes);
      this.flames.push(light);
    }
    this.clustered.push(...mergeLights(practicals, Math.max(4, budget)));
    this.flames.push(...this.clustered);
    for (let i = 0; i < this.flames.length; i++) {
      const light = this.flames[i];
      this.phases.push(Math.random() * 10);
      this.flameMeta.push({
        base: (light.metadata as { base: number }).base,
        funeral: FUNERAL_LIGHT.test(light.name),
        isFire: light.name === "fu_fire",
        isBulb: light.name === "fu_bulb",
      });
    }
    this.practicals = this.clustered.length
      ? new ClusteredLightContainer("village_practicals", this.clustered, scene)
      : null;
    if (this.practicals) {
      this.practicals.maxRange = 12;
      // After the lamp, the lightning, the moon and the sky: always given a slot.
      this.practicals.renderPriority = 2;
      this.practicals.shadowEnabled = false;
    }

    // Sora's hurricane lamp; the vigil places it just below her eyes. It casts no
    // shadows: from (nearly) the eye, what she can see the lamp lights, and a shadow
    // map turning with her head only made shadows swim over bark and leaves.
    this.lamp = new PointLight("hurricane_lamp", new Vector3(-0.06, -0.14, 0.1), scene);
    this.lamp.range = LAMP_RANGE;
    useSoftFalloff(this.lamp);
    this.lamp.parent = camera;
    // The glass globe is warm white. Saturated orange lost the green channel
    // needed to see living foliage, especially after the episode's warm grade.
    this.lamp.diffuse = Color3.FromHexString("#FFD4A0");
    this.lamp.intensity = 6;

    // A mesh's light slots go by priority: Sora's lamp first, then night sight (6,
    // Atmosphere), the lightning, the moon, the sky and the practicals (2). Anything
    // ranked below them (the props' small lights) must not be counted on (ActOne's cap).
    this.lamp.renderPriority = 10;
    this.flash.renderPriority = 5;
    this.moon.renderPriority = 4;
    this.sky.renderPriority = 3;
    // Babylon sorts lights that may cast shadows ahead of the others whatever their
    // priority; none of these has a shadow map, so none claims to.
    for (const light of [this.lamp, this.flash, this.moon, this.sky, ...this.flames])
      light.shadowEnabled = false;
    // Only sort lights per mesh when unclustered standalone flames exceed the slot budget
    scene.requireLightSorting = this.flames.length > this.clustered.length;
    for (const material of scene.materials)
      if (material instanceof PBRMaterial) {
        material.maxSimultaneousLights = this.maxSimultaneousLights;
        applyRainWetness(material);
      }
  }

  /**
   * The props' own small lights (the yard lamp, the barber's radio, the ward altars, the
   * shrine's candles) light only what they reach and rank just below the practicals.
   * Left everywhere at priority 0, they came after the village's seven in every mesh's
   * slots and lit nothing at all (December 2026). Call once every prop is built and
   * batched, before any shader compiles. Returns how many lights it limited.
   */
  scopeLocalLights(scene: Scene): number {
    for (const mesh of scene.meshes) mesh.computeWorldMatrix(true);
    let limited = 0;
    for (const light of scene.lights) {
      if (!(light instanceof PointLight) || light.renderPriority !== 0) continue;
      if (!light.includedOnlyMeshes.length) {
        limitLightToRange(light, scene.meshes);
        limited++;
      }
      light.renderPriority = LOCAL_LIGHT_PRIORITY;
    }
    // A mesh keeps its lights in the order they were when it last gathered them: gather
    // again now the priorities have changed.
    for (const mesh of scene.meshes) mesh._resyncLightSources();
    return limited;
  }

  /** Keeps camera-space viewmodel meshes (hands, held lamp) out of world clustered practicals. */
  excludeFromPracticals(meshes: readonly AbstractMesh[]): void {
    this.practicals?.excludedMeshes.push(...meshes);
  }

  /**
   * 0-1: how far Sora is inside the funeral room. The sky's and the moon's cool fill
   * reach in through no roof in this light model; indoors they fall back and the
   * candles carry the room (ActOne.candlelitSight, Nov 20, 2026).
   */
  indoors = 0;
  private atDawn = false;

  dawn(): void {
    this.atDawn = true;
    this.standoffDarkness = 0;
    this.wick = 1;
    // Cool serene post-monsoon morning zenith balanced with warm damp ochre ground bounce
    this.sky.intensity = DAWN_LOOK.skyIntensity;
    this.sky.diffuse.set(0.68, 0.8, 0.96);
    this.sky.groundColor.set(0.42, 0.32, 0.24);
    this.sky.specular.set(0.24, 0.28, 0.34);
    // Low golden-hour Cambodian morning sun raking warmly across stilts, roofs & palms
    this.moon.direction.set(-0.72, -0.34, -0.6).normalize();
    this.moon.intensity = DAWN_LOOK.moonIntensity;
    this.moon.diffuse.set(1.0, 0.82, 0.56);
    this.moon.specular.set(1.0, 0.9, 0.72);
    this.flash.intensity = 0;
    // Soften night practicals slightly so natural morning daylight owns the yard
    this.hangingLevel = 0.45;
  }

  get flashing(): boolean {
    return this.storm.flashing;
  }

  /** The air Sora stirs (data/draught.ts): a candle she sweeps past gutters and dims. */
  draught: Draught | null = null;
  /** 0–1: how near the Preay is; Sora's flame gutters a little (never changes colour). */
  coldAura = 0;
  /**
   * How high the flames near Sora stand, her lantern's too (Vigil), 0-1: a scene lowers it and
   * raises it again smoothly, where `blackout` cuts.
   */
  wick = 1;
  /**
   * 0–1: crushes ambient night sky, moonlight, fog bounce and lightning wash during the dark
   * Last Standoff so Neak Ta and the Ghost loom out of pitch darkness rather than a bright yard.
   */
  standoffDarkness = 0;
  private blackoutRemaining = 0;
  private flickerBurstRemaining = 0;
  /** 0–1: how far the flames near Sora are out, and how badly they gutter. */
  private snuffed = 0;
  private guttering = 0;
  private fogPickTimer = 0;
  private readonly gusts: number[] = [];
  private readonly warmLamp = Color3.FromHexString("#FFD4A0");

  /**
   * Puts out Sora's flame and those near her for `seconds`; then they catch again, guttering,
   * over the better part of a second.
   */
  blackout(seconds = 0.44): void {
    this.blackoutRemaining = Math.max(this.blackoutRemaining, seconds, 0.2);
    this.flickerBurstRemaining = Math.max(this.flickerBurstRemaining, this.blackoutRemaining + 0.7);
  }

  /** How brightly one of the village's own lamps burns, 0-1, near or far. */
  setPractical(name: string, level: number): void {
    this.practicalLevels.set(name, level);
  }

  /** The flames near her gutter for a while, without going out (shared/motion/flicker.ts). */
  flickerBurst(seconds = 0.9): void {
    this.flickerBurstRemaining = Math.max(this.flickerBurstRemaining, seconds);
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    const draught = this.draught;
    if (this.blackoutRemaining > 0)
      this.blackoutRemaining = Math.max(0, this.blackoutRemaining - dt);
    if (this.flickerBurstRemaining > 0)
      this.flickerBurstRemaining = Math.max(0, this.flickerBurstRemaining - dt);
    const out = this.blackoutRemaining > 0;
    this.snuffed += ((out ? 1 : 0) - this.snuffed) * (1 - Math.exp(-dt * (out ? 26 : 5)));
    const unsteady = this.flickerBurstRemaining > 0;
    this.guttering +=
      ((unsteady ? 1 : 0) - this.guttering) * (1 - Math.exp(-dt * (unsteady ? 14 : 4)));
    const troubled = this.snuffed > 0.004 || this.guttering > 0.004;
    const eyePos = this.camera.globalPosition;
    // Flames are never steady (Art Bible); each one out of step with the others. The
    // funeral's (under the house now: fu_) dim as the corner incense burns down and go
    // out in A2-01's gust, but for the fire pot, which sinks to its embers. The bulb
    // holds steady but for a stutter in the wire.
    for (let i = 0; i < this.flames.length; i++) {
      const light = this.flames[i];
      const meta = this.flameMeta[i];
      const d2 = Vector3.DistanceSquared(eyePos, light.position);
      // Skip per-frame flicker trig on distant flames deep in the fog (> 36 m away)
      if (d2 > 1296 && !meta.funeral) {
        const level = this.practicalLevels.get(light.name);
        if (level !== undefined) light.intensity = meta.base * level * 0.9;
        continue;
      }
      const p = this.phases[i];
      const hanging = !meta.funeral
        ? 1
        : meta.isFire
          ? 0.3 + 0.7 * this.hangingLevel
          : this.hangingLevel;
      let flicker = meta.isBulb
        ? 0.97 + 0.03 * Math.sin(t * 50 + p) * (Math.sin(t * 0.7 + p) > 0.97 ? 8 : 0)
        : 0.88 + 0.07 * Math.sin(t * 8.3 + p) + 0.05 * Math.sin(t * 15.1 + p * 2);
      if (draught && !meta.isBulb && !meta.isFire && d2 < 256) {
        const at = light.position;
        const target = draught.at(at.x, at.y, at.z);
        const g0 = this.gusts[i] ?? 0;
        const g = g0 + (target - g0) * Math.min(1, dt * (target > g0 ? 9 : 1.6));
        this.gusts[i] = g;
        flicker *= 1 - g * (0.4 + 0.2 * Math.sin(t * 31 + p * 3));
      }
      if (this.wick < 1 && d2 < 225) flicker *= this.wick;
      if (troubled && d2 < 225)
        flicker *= (1 - 0.97 * this.snuffed) * (1 - this.guttering * (1 - gutter(t, p)));
      light.intensity =
        meta.base *
        (this.practicalLevels.get(light.name) ?? 1) *
        (meta.funeral ? this.tentLevel : 1) *
        hanging *
        Math.max(0, flicker);
    }
    this.fogPickTimer -= dt;
    if (this.fogPickTimer <= 0) {
      this.fogPickTimer = 0.15;
      this.chooseFogLights();
    }
    // Strong enough for a warm pool round Sora that the dark eats a few metres out.
    // With her near, the flame gutters a little in the still air, as in a draught; its
    // colour stays a kerosene flame's.
    const shade = Math.max(SHADE_FLOOR, Math.min(1, (this.lookingAt / SHADE_FROM) ** 2));
    this.shade += (shade - this.shade) * Math.min(1, dt * 5);
    const chill = Math.max(0, Math.min(1, this.coldAura));
    this.lamp.diffuse.copyFrom(this.warmLamp);
    let sputter =
      chill > 0.05 ? 1 - chill * (0.1 + 0.14 * Math.abs(Math.sin(t * 9.3) * Math.cos(t * 4.7))) : 1;
    if (troubled)
      sputter *= (1 - 0.98 * this.snuffed) * (1 - 0.8 * this.guttering * (1 - gutter(t)));
    this.lamp.intensity =
      LAMP_INTENSITY *
      this.lampFlame *
      this.shade *
      sputter *
      (0.9 + 0.06 * Math.sin(t * 7.3) + 0.04 * Math.sin(t * 13.1));
    const darkMul = 1 - 0.94 * Math.max(0, Math.min(1, this.standoffDarkness));
    this.flash.intensity = this.storm.update(dt) * (this.standoffDarkness > 0.1 ? 0.95 : 3);
    if (!this.atDawn) {
      // Keep gentle moonlight shutter/eave bounce indoors so unlit corners and stairs stay navigable.
      const lampOff = Math.max(0, 1 - this.lampFlame * 4);
      const skyDrop = 0.48 - 0.26 * lampOff;
      const moonDrop = 0.54 - 0.26 * lampOff;
      this.sky.intensity = VILLAGE_NIGHT.skyIntensity * (1 - skyDrop * this.indoors) * darkMul;
      this.moon.intensity = VILLAGE_NIGHT.moonIntensity * (1 - moonDrop * this.indoors) * darkMul;
    }
  }

  private readonly fogPick: PointLight[] = [];
  private readonly fogScore: number[] = [];

  /**
   * The volumetric fog lights five lights' halos: Sora's lamp and the four flames that
   * reach her eye most strongly (a strong light far off beats a candle near by), so the
   * funeral's glow hangs in the rain between the stilts from the yard.
   */
  private chooseFogLights(): void {
    const fog = this.fogLights;
    if (!fog) return;
    const eye = this.camera.globalPosition;
    const pick = this.fogPick,
      score = this.fogScore;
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

  /** Light reaching Sora's eyes, for eye adaptation (1 = her lamp at arm's length). */
  lightAtEye(eye: Vector3): number {
    // Calibrated when the lamp was 6: the eye's response to it stays the same. The
    // flame, not the shaded light: shading the lamp must not open the eyes wider.
    let light = this.lampFlame * (6 / 14);
    for (let i = 0; i < this.flames.length; i++) {
      const l = this.flames[i];
      const d2 = Math.max(0.25, Vector3.DistanceSquared(eye, l.position));
      light += l.intensity / d2 / 14;
    }
    return light + this.storm.level * 0.3;
  }
}
