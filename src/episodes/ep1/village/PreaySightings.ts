import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Ray } from "@babylonjs/core/Culling/ray";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { Game } from "@/core/Game";
import { seededRandom } from "@/audio/synth";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import type { VillageLights } from "../act1/VillageLights";
import type { VillageAudio } from "../audio/VillageAudio";
import { ep1AudioUrls } from "../audio/VillageAudio";
import { PREAY_CLIPS } from "../data/preayClips";
import {
  HOUSE_PASS,
  HUT,
  HUT_SPOT,
  POURS,
  WALKWAY,
  WELL_FOUND,
  WELL_STOOL,
  WELL_WET,
  facing,
  flatDistance,
  type HousePassRoute,
} from "../data/villageHaunts";
import { Preay } from "../entities/Preay";
import { villageBrandTextureUrl } from "./VillageBrandLibrary";

type Run = (t: number, dt: number) => boolean;

/**
 * Village apparitions & unseen physical chores in Episode 1 Act I:
 *
 * Direct Preay sightings in Act I are intentionally kept rare and distant (2 total) so the
 * ghost remains uncanny and dread-inducing before her Act II–III stalks and chases:
 * - `field`: lightning catches her motionless far out in the rice paddies, then she floats
 *   sideways across the stalks watching Sora before vanishing in a dark cut.
 * - `walkway`: floats fast across the high upper covered walkway watching Sora below, vanishing
 *   into the house's west doorway.
 *
 * Unseen physical chores (ZERO ghost spawn — pure atmospheric aftermath):
 * - `well`: rhythmic water pours heard from the track; when Sora nears, the pouring stops dead
 *   leaving the brass bowl still rocking, a soaked cloth, glossy dark wet bricks, and fresh wet
 *   bare footprints leading off the apron into the dark grass.
 * - `hut`: slow hair-combing heard from the dark upper porch of the servants' hut; when Sora's
 *   lamp hits the ladder, the combing stops and a horn comb tumbles down the wooden rungs onto
 *   a tangle of wet dark hair at the foot of the ladder.
 *
 * `housePass` & `houseDoorway` remain available for QA staging; in live Act I play they are
 * replaced by unseen `HousePoltergeist` scares (door knocks, fallen photo & brass bowl, ceiling
 * footsteps).
 */
export class PreaySightings {
  readonly preay: Preay;
  private run: Run | null = null;
  private time = 0;
  private readonly eye = new Vector3();
  private readonly forward = new Vector3();
  private readonly rand = seededRandom(1933_04);
  private pours: StaticSound[] = [];
  private comb: StaticSound | null = null;
  private readonly combProp: TransformNode;
  private readonly hutHairTangle: TransformNode;
  private readonly wet: Mesh;
  private readonly wetMaterial: PBRMaterial;
  private readonly wellFootprints: TransformNode;
  private bowl: AbstractMesh | null = null;
  private bowlRest: Vector3 | null = null;
  private bowlRock = 0;
  private bowlTime = 0;
  private wellCloth: AbstractMesh | null = null;
  private soakedClothMat: PBRMaterial | null = null;
  private readonly toEyeScratch = new Vector3();
  /** Dedicated cold moonlight horror lights sculpting only the ghost during flickers (zero shader toggles). */
  private readonly ghostKey: PointLight;
  private readonly ghostRim: PointLight;
  /** Fired once the field sighting has shown her (the dogs fall quiet). */
  onSeenInField: (() => void) | null = null;

  constructor(
    private readonly game: Game,
    private readonly lights: VillageLights,
    private readonly villageAudio: VillageAudio | null,
    preayAsset: AssetContainer,
    private readonly groundAt: (x: number, z: number) => number,
  ) {
    const scene = game.scene;
    this.preay = new Preay(preayAsset, "village_white_ghost", 0.9);
    this.preay.ground = groundAt;
    this.preay.setEnabled(false);

    // Cold storm-blue key & rim lights matching StudioScares/TaxiVisuals (kept enabled at 0 when dormant).
    this.ghostKey = new PointLight("village_ghost_key", Vector3.Zero(), scene);
    this.ghostKey.diffuse.set(0.68, 0.78, 0.94);
    this.ghostKey.specular.set(0.06, 0.08, 0.1);
    this.ghostKey.range = 8.5;
    this.ghostKey.intensity = 0;
    this.ghostKey.renderPriority = 10;
    this.ghostKey.includedOnlyMeshes = [...this.preay.figure.meshes];

    this.ghostRim = new PointLight("village_ghost_rim", Vector3.Zero(), scene);
    this.ghostRim.diffuse.set(0.42, 0.56, 0.78);
    this.ghostRim.specular.set(0.1, 0.14, 0.2);
    this.ghostRim.range = 6.5;
    this.ghostRim.intensity = 0;
    this.ghostRim.renderPriority = 10;
    this.ghostRim.includedOnlyMeshes = [...this.preay.figure.meshes];

    this.combProp = this.makeComb();
    const hutDone = game.flags.get("ep1.haunt.hut", false);
    this.combProp.setEnabled(hutDone);
    this.hutHairTangle = this.makeHutHairTangle(scene);
    this.hutHairTangle.setEnabled(hutDone);
    if (hutDone) {
      const at = new Vector3(HUT_SPOT.x, groundAt(HUT_SPOT.x, HUT_SPOT.z), HUT_SPOT.z);
      this.seatHutAftermath(at);
    }

    // The wet bricks round the stool: dark, glossy, soaking in at the edges.
    this.wetMaterial = new PBRMaterial("M_well_wet_bricks", scene);
    this.wetMaterial.albedoColor = new Color3(0.012, 0.011, 0.009);
    this.wetMaterial.roughness = 0.06;
    this.wetMaterial.metallic = 0;
    this.wetMaterial.environmentIntensity = 1.6;
    if (typeof document !== "undefined") {
      this.wetMaterial.opacityTexture = wetPatch(scene);
    }
    this.wetMaterial.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.wetMaterial.alpha = 0.82;
    this.wetMaterial.maxSimultaneousLights = 8;
    this.wet = CreateGround("well_wet_bricks", { width: 1.5, height: 1.1, subdivisions: 1 }, scene);
    this.wet.material = this.wetMaterial;
    this.wet.isPickable = false;
    this.wet.position.set(WELL_WET.x, groundAt(WELL_WET.x, WELL_WET.z) + 0.006, WELL_WET.z);
    this.wet.rotation.y = 0.5;
    const wellDone = game.flags.get("ep1.haunt.well", false);
    this.wet.setEnabled(wellDone);
    this.wellFootprints = this.makeWellFootprints(scene, groundAt);
    this.wellFootprints.setEnabled(wellDone);
  }

  async load(): Promise<void> {
    const scene = this.game.scene;
    this.bowl = scene.getMeshByName("well_bowl");
    this.bowlRest = this.bowl ? this.bowl.rotation.clone() : null;
    this.wellCloth = scene.getMeshByName("well_cloth");
    if (this.wellCloth && this.wellCloth.material instanceof PBRMaterial) {
      const wet = this.wellCloth.material.clone(`${this.wellCloth.material.name}_soaked`);
      wet.albedoColor = wet.albedoColor.scale(0.55);
      wet.roughness = Math.min(wet.roughness ?? 0.8, 0.28);
      this.soakedClothMat = wet;
    }
    const apron = scene.getMeshByName("well_apron");
    if (apron) {
      apron.computeWorldMatrix(true);
      const top = apron.getBoundingInfo().boundingBox.maximumWorld.y;
      if (top < this.wet.position.y + 0.4) {
        this.wet.position.y = Math.max(this.wet.position.y, top + 0.004);
      }
      for (const child of this.wellFootprints.getChildMeshes()) {
        if (child.position.z > 33.1 && top < child.position.y + 0.4) {
          child.position.y = Math.max(child.position.y, top + 0.007);
        }
      }
    }
    if (this.game.flags.get("ep1.haunt.well", false)) this.soakCloth();

    const audio = this.game.audio;
    if (!audio) return;
    const pours = await Promise.all(
      [1, 2, 3].map((k) => audio.load(ep1AudioUrls(`sfx_ep1_village_pour_${k}`))),
    );
    for (const [k, buffer] of pours.entries())
      if (buffer)
        this.pours.push(
          await audio.spatialSound(`well_pour_${k}`, buffer, "sfx", WELL_STOOL, {
            minDistance: 2.5,
            maxDistance: 34,
            volume: 0.8,
          }),
        );
    const comb = await audio.load(ep1AudioUrls("sfx_ep1_village_comb_loop"));
    if (comb)
      this.comb = await audio.spatialSound("hut_comb", comb, "sfx", HUT_SPOT, {
        loop: true,
        minDistance: 1.2,
        maxDistance: 16,
        volume: 0,
      });
  }

  /** True while an apparition or fast float-by is playing. */
  get active(): boolean {
    return this.run !== null;
  }

  /** 0-1: how near she is, for the kerosene lamp's cold flicker aura. */
  get chill(): number {
    return this.preay.isEnabled() ? this.preay.proximityChill(this.game.camera.globalPosition) : 0;
  }

  update(dt: number): void {
    this.time += dt;
    const g = this.game;
    this.eye.copyFrom(g.camera.globalPosition);
    g.camera.getDirectionToRef(Vector3.Forward(), this.forward);
    this.updateBowl(dt);
    if (this.run && this.run(this.time, dt)) {
      this.run = null;
      this.unlightGhost();
      this.game.atmosphere.dim = 1;
    }
  }

  /** Stops whatever is playing immediately and restores scene exposure cleanly. */
  cancel(): void {
    this.run = null;
    this.unlightGhost();
    this.game.atmosphere.dim = 1;
    this.preay.release();
    this.preay.setHorror({ neckTilt: 0, overShoulder: 0, hunch: 0, twitch: 0 });
    this.preay.setEnabled(false);
    this.preay.ground = this.groundAt;
    if (this.comb) this.comb.volume = 0;
    this.comb?.stop();
  }

  /** Warm up ghost figure materials during loading so the first sighting never hitches. */
  prepareWarm(): () => void {
    const wasEnabled = this.preay.isEnabled();
    if (!wasEnabled) this.preay.setEnabled(true);
    return () => {
      if (!wasEnabled) this.preay.setEnabled(false);
    };
  }

  private lightGhost(peakKey: number, peakRim: number, elapsed: number, intense = false): void {
    const pos = this.preay.position;
    const toEye = this.toEyeScratch.set(this.eye.x - pos.x, 0, this.eye.z - pos.z);
    if (toEye.lengthSquared() < 1e-4) toEye.set(0, 0, 1);
    else toEye.normalize();
    this.ghostKey.position.set(pos.x + toEye.x * 1.35, pos.y + 1.55, pos.z + toEye.z * 1.35);
    this.ghostRim.position.set(pos.x - toEye.x * 1.05, pos.y + 1.7, pos.z - toEye.z * 1.05);
    const strobe = intense
      ? 0.62 + 0.38 * Math.sin(elapsed * 64)
      : 0.56 + 0.36 * Math.sin(elapsed * 42) * Math.cos(elapsed * 17);
    const pulse = Math.max(0.18, strobe);
    this.ghostKey.intensity = peakKey * pulse;
    this.ghostRim.intensity = peakRim * pulse;
  }

  private unlightGhost(): void {
    this.ghostKey.intensity = 0;
    this.ghostRim.intensity = 0;
  }

  // ------------------------------------------------------------------ 1. paddies: stand -> fast float -> vanish
  field(spot: { x: number; z: number }): void {
    const at = new Vector3(spot.x, this.groundAt(spot.x, spot.z), spot.z);
    const feet = this.game.player.feet;
    this.preay.ground = this.groundAt;
    this.preay.place(at, Math.atan2(feet.x - at.x, feet.z - at.z));
    this.preay.setHorror({ neckTilt: -0.18, overShoulder: 0, hunch: 0.06, twitch: 0 });
    this.preay.watch(this.eye);
    this.preay.setEnabled(true);

    // Sideways fast-float destination perpendicular to the sightline (Driving crossing style)
    const toPlayer = new Vector3(feet.x - at.x, 0, feet.z - at.z);
    if (toPlayer.lengthSquared() < 1e-4) toPlayer.set(0, 0, 1);
    toPlayer.normalize();
    const sideDir = new Vector3(toPlayer.z, 0, -toPlayer.x);
    const glideEnd = at.add(sideDir.scale(spot.x >= 0 ? 9.5 : -9.5));
    glideEnd.y = this.groundAt(glideEnd.x, glideEnd.z);

    const start = this.time;
    let phase: "wait" | "hold" | "glide" | "cut" = "wait";
    let phaseAt = start;
    this.lights.storm.strike({ pulses: [0, 0.14], decay: 0.09 });
    this.villageAudio?.playScare("apparition", at, this.eye, this.forward);
    this.onSeenInField?.();
    phase = "hold";
    phaseAt = start;

    this.run = (t, dt) => {
      const elapsed = t - phaseAt;
      if (phase === "hold") {
        this.preay.watch(this.eye);
        this.preay.standStill(dt);
        this.lightGhost(2.1, 0.72, elapsed, false);
        if (elapsed >= 1.35) {
          phase = "glide";
          phaseAt = t;
          this.lights.storm.strike({ pulses: [0, 0.12, 0.28], decay: 0.08 });
          this.villageAudio?.playScare("flyby", this.preay.position, this.eye, this.forward, 1);
          this.game.atmosphere.scare();
        }
        return false;
      }
      if (phase === "glide") {
        const done = this.preay.glideTowards(dt, glideEnd, 9.6, this.eye);
        this.lightGhost(2.5, 0.9, elapsed, true);
        if (done || elapsed >= 1.15) {
          phase = "cut";
          phaseAt = t;
          this.preay.setEnabled(false);
          this.unlightGhost();
          this.game.atmosphere.dim = 0.08;
        }
        return false;
      }
      if (phase === "cut") {
        this.game.atmosphere.dim = 0.08;
        if (elapsed >= 0.09) {
          this.game.atmosphere.dim = 1;
          return true;
        }
      }
      return false;
    };
  }

  // ------------------------------------------------------------------ 2. the well: 100% unseen water pours + wet bare footprints
  well(): void {
    const start = this.time;
    let next = 0;
    let playing: StaticSound | null = null;
    this.wet.setEnabled(true);
    this.wet.scaling.setAll(0.45);
    this.soakCloth();

    this.run = (t) => {
      const since = t - start;
      const d = flatDistance(this.game.player.feet, WELL_STOOL);
      if (d < WELL_FOUND) {
        if (playing) playing.setVolume(0, { duration: 0.08 });
        // Whoever was bathing slipped away unseen: bowl still rocking, fresh wet bare footprints leading off!
        this.wet.scaling.setAll(1);
        this.wellFootprints.setEnabled(true);
        this.rockBowl(1.25);
        this.villageAudio?.play("wellSplash", WELL_STOOL, 0.72);
        return true;
      }

      while (next < POURS.length && since >= POURS[next]) {
        playing = this.pours.length ? this.pours[next % this.pours.length] : null;
        if (playing) {
          playing.volume = 0.82 * (0.85 + this.rand() * 0.15);
          playing.playbackRate = 0.95 + this.rand() * 0.08;
          playing.play();
        }
        next++;
        this.wet.scaling.setAll(0.45 + 0.55 * (next / POURS.length));
      }
      if (next >= POURS.length && since > POURS[POURS.length - 1] + 2.6) {
        this.wellFootprints.setEnabled(true);
        this.rockBowl(0.95);
        return true;
      }
      return false;
    };
  }

  // ------------------------------------------------------------------ 3. servants' hut: 100% unseen porch combing -> falling horn comb
  hut(): void {
    const at = new Vector3(HUT_SPOT.x, this.groundAt(HUT_SPOT.x, HUT_SPOT.z), HUT_SPOT.z);
    const comb = PREAY_CLIPS.comb;
    const porchSource = at.add(new Vector3(0.08, 2.25, -0.52));
    if (this.comb) {
      this.comb.spatial.position = porchSource.clone();
      this.comb.volume = 0;
      this.comb.play();
    }
    const start = this.time;
    let clip = 0;
    let dropAt = -1;
    let rung1 = false;
    let rung2 = false;
    let landed = false;

    const dropStart = new Vector3(at.x + 0.1, at.y + 2.05, at.z - 0.12);
    const dropEnd = new Vector3(at.x + 0.14, at.y + 0.028, at.z + 0.42);

    this.run = (t, dt) => {
      const feet = this.game.player.feet;
      const d = flatDistance(feet, at);
      if (dropAt < 0) {
        clip += dt;
        const phase = (clip % comb.stroke) / comb.stroke;
        const down = phase < comb.down ? Math.sin((Math.PI * phase) / comb.down) : 0;
        if (this.comb) this.comb.volume = 0.52 * down ** 0.7;

        const lamp = this.lights.lampFlame > 0.2;
        const lit = lamp && d < HUT.stopAt + 1.8 && facing(this.forward, this.eye, at) > 0.78;
        if (lit || d < HUT.near + 1.2) {
          dropAt = t;
          this.comb?.stop();
          this.combProp.position.copyFrom(dropStart);
          this.combProp.rotation.set(0.4, 0.3, 0.2);
          this.combProp.setEnabled(true);
          this.villageAudio?.play("woodCreak", porchSource, 0.65);
        } else if (t - start > HUT.giveUp && facing(this.forward, this.eye, at) < 0.3) {
          this.comb?.stop();
          this.seatHutAftermath(at);
          return true;
        }
        return false;
      }

      const elapsed = t - dropAt;
      if (elapsed < 0.32) return false;
      const fallT = elapsed - 0.32;
      const fallDur = 0.68;
      if (fallT < fallDur) {
        const u = fallT / fallDur;
        const bounce = Math.abs(Math.sin(u * Math.PI * 2.5)) * 0.14 * (1 - u);
        this.combProp.position.set(
          dropStart.x + (dropEnd.x - dropStart.x) * u,
          dropStart.y - (dropStart.y - dropEnd.y) * u * u + bounce,
          dropStart.z + (dropEnd.z - dropStart.z) * u + bounce * 0.6,
        );
        this.combProp.rotation.set(0.4 + u * 4.2, 0.3 + u * 2.1, 0.2 + u * 5.0);
        if (!rung1 && u > 0.32) {
          rung1 = true;
          this.villageAudio?.play("panelTap", this.combProp.position, 0.78);
        }
        if (!rung2 && u > 0.68) {
          rung2 = true;
          this.villageAudio?.play("panelTap", this.combProp.position, 0.64);
        }
        return false;
      }
      if (!landed) {
        landed = true;
        this.villageAudio?.play("panelTap", dropEnd, 0.56);
        this.seatHutAftermath(at);
      }
      return true;
    };
  }

  /** QA helper: immediately reveals the unseen aftermath props at the well or servants' hut. */
  stageAftermath(which: "well" | "hut"): void {
    if (which === "well") {
      this.wet.setEnabled(true);
      this.wet.scaling.setAll(1);
      this.soakCloth();
      this.wellFootprints.setEnabled(true);
      this.rockBowl(1.1);
    } else {
      const at = new Vector3(HUT_SPOT.x, this.groundAt(HUT_SPOT.x, HUT_SPOT.z), HUT_SPOT.z);
      this.seatHutAftermath(at);
    }
  }

  private seatHutAftermath(at: Vector3): void {
    this.comb?.stop();
    const cx = at.x + 0.14;
    const cz = at.z + 0.42;
    const hit = this.game.scene.pickWithRay(
      new Ray(new Vector3(cx, at.y + 1.2, cz), Vector3.Down(), 2.2),
      (m) => m.isEnabled() && m.isVisible && !/hut_comb|hut_wet_hair|preay/i.test(m.name),
    );
    const groundY = Math.max(this.groundAt(cx, cz), hit?.pickedPoint?.y ?? -Infinity);
    this.combProp.position.set(cx, groundY + 0.022, cz);
    // Lay the carved buffalo-horn crescent comb cleanly flat on top of the wet leaves
    this.combProp.rotation.set(Math.PI * 0.5, 0.52, 0.06);
    this.combProp.setEnabled(true);
    this.hutHairTangle.position.set(cx - 0.06, groundY + 0.01, cz + 0.04);
    this.hutHairTangle.setEnabled(true);
  }

  // ------------------------------------------------------------------ 4. covered walkway: fast supernatural float across bridge
  walkway(): void {
    const from = WALKWAY.from.clone();
    this.preay.ground = () => WALKWAY.to.y;
    this.preay.place(from, Math.atan2(WALKWAY.to.x - from.x, WALKWAY.to.z - from.z));
    this.preay.setHorror({ neckTilt: -0.15, overShoulder: 0, hunch: 0.05, twitch: 0 });
    this.preay.watch(this.eye);
    this.preay.setEnabled(true);

    const start = this.time;
    this.lights.storm.strike({ pulses: [0, 0.14], decay: 0.08 });
    this.villageAudio?.playScare("flyby", from, this.eye, this.forward, -1);
    this.game.atmosphere.scare();

    let leg = 0;
    let cutAt = -1;
    const legs = [WALKWAY.to, WALKWAY.inside];
    this.run = (t, dt) => {
      if (cutAt >= 0) {
        this.game.atmosphere.dim = 0.08;
        if (t - cutAt >= 0.08) {
          this.game.atmosphere.dim = 1;
          return true;
        }
        return false;
      }
      // Floats very fast (~8.8 m/s) across the upper walkway while watching Sora below!
      const there = this.preay.glideTowards(dt, legs[leg], 8.8, this.eye);
      this.lightGhost(2.35, 0.84, t - start, true);
      if (there) leg++;
      if (leg >= legs.length || this.preay.position.x < WALKWAY.inside.x + 0.6 || t - start > 2.4) {
        cutAt = t;
        this.preay.setEnabled(false);
        this.preay.ground = this.groundAt;
        this.unlightGhost();
        this.game.atmosphere.dim = 0.08;
      }
      return false;
    };
  }

  // ------------------------------------------------------------------ 5. inside the house: fast float right past Sora!
  housePass(route: HousePassRoute): void {
    const floorY = route.from.y;
    this.preay.ground = () => floorY;
    this.preay.place(route.from, Math.atan2(route.to.x - route.from.x, route.to.z - route.from.z));
    this.preay.setHorror({ neckTilt: route.side * 0.2, overShoulder: 0, hunch: 0.06, twitch: 0 });
    this.preay.watch(this.eye);
    this.preay.setEnabled(false);

    const start = this.time;
    let phase: "flicker" | "rush" | "cut" = "flicker";
    let phaseAt = start;
    let passedSora = false;
    let gasped = false;

    // Brief eerie pre-scare bulb flicker + ambient vacuum
    this.lights.flickerBurst(0.65);
    this.villageAudio?.triggerVacuum(1.65, 0.05);
    this.villageAudio?.play("bulbFlicker", route.from.add(new Vector3(0, 2.2, 0)), 1.0);

    this.run = (t, dt) => {
      const elapsed = t - phaseAt;
      if (phase === "flicker") {
        this.game.atmosphere.dim = 0.72 + 0.24 * Math.sin(elapsed * 58);
        if (elapsed >= 0.22) {
          phase = "rush";
          phaseAt = t;
          this.preay.setEnabled(true);
          this.villageAudio?.playScare(
            "flyby",
            this.preay.position,
            this.eye,
            this.forward,
            route.side,
          );
          this.game.atmosphere.scare();
        }
        return false;
      }
      if (phase === "rush") {
        // Streak at blistering supernatural speed (~10.5 m/s) right past Sora's shoulder!
        const done = this.preay.glideTowards(dt, route.to, HOUSE_PASS.speed, this.eye);
        this.lightGhost(4.2, 1.4, elapsed, true);
        this.game.atmosphere.dim = 0.84 + 0.14 * Math.sin(elapsed * 68);
        const dist = flatDistance(this.preay.position, this.game.player.feet);
        if (!passedSora && dist < 3.4) {
          passedSora = true;
          this.villageAudio?.play("bulbFlicker", this.eye, 1.0);
        }
        if (passedSora && !gasped && elapsed > 0.55) {
          gasped = true;
          this.villageAudio?.play("soraGasp", this.eye, 0.9);
        }
        if (done || elapsed >= 1.45) {
          phase = "cut";
          phaseAt = t;
          this.preay.setEnabled(false);
          this.preay.ground = this.groundAt;
          this.unlightGhost();
          this.lights.blackout(0.2);
          this.game.atmosphere.dim = 0.06;
        }
        return false;
      }
      this.game.atmosphere.dim = 0.06;
      if (elapsed >= 0.09) {
        this.game.atmosphere.dim = 1;
        return true;
      }
      return false;
    };
  }

  // ------------------------------------------------------------------ 6. inside the house: haunted doorway lunge jumpscare
  houseDoorway(spot: Vector3): void {
    const floorY = spot.y;
    const feet = this.game.player.feet;
    this.preay.ground = () => floorY;
    this.preay.place(spot, Math.atan2(feet.x - spot.x, feet.z - spot.z));
    this.preay.setHorror({ neckTilt: -0.32, overShoulder: 0, hunch: 0.12, twitch: 0.72 });
    this.preay.watch(this.eye);
    this.preay.setEnabled(true);

    const start = this.time;
    let lunged = false;
    let cutAt = -1;
    const toward = new Vector3(feet.x - spot.x, 0, feet.z - spot.z);
    const dist = toward.length();
    const lungeGoal =
      dist > 1.4 ? spot.add(toward.scale(Math.min(2.1, dist - 1.15) / dist)) : spot.clone();
    lungeGoal.y = floorY;

    this.lights.flickerBurst(0.7);
    this.villageAudio?.play("bulbFlicker", spot.add(new Vector3(0, 2.2, 0)), 1.0);
    this.villageAudio?.playScare("apparition", spot, this.eye, this.forward);
    this.game.atmosphere.scare();

    this.run = (t, dt) => {
      if (cutAt >= 0) {
        this.game.atmosphere.dim = 0.05;
        if (t - cutAt >= 0.12) {
          this.game.atmosphere.dim = 1;
          return true;
        }
        return false;
      }
      const elapsed = t - start;
      this.preay.watch(this.eye);
      if (elapsed < 0.28) {
        this.preay.standStill(dt);
        this.lightGhost(3.8, 1.35, elapsed, false);
        this.game.atmosphere.dim = 0.84 + 0.14 * Math.sin(elapsed * 64);
        return false;
      }
      if (!lunged) {
        lunged = true;
        this.villageAudio?.playScare("jumpscare", this.preay.position, this.eye, this.forward);
        this.villageAudio?.play("preayNeck", this.preay.position, 1.0);
        this.game.atmosphere.scare();
      }
      const arrived = this.preay.glideTowards(dt, lungeGoal, 8.2, this.eye);
      this.lightGhost(5.0, 1.8, elapsed, true);
      this.game.atmosphere.dim = 0.78 + 0.2 * Math.sin(elapsed * 82);
      if (arrived || elapsed >= 0.92) {
        cutAt = t;
        this.preay.setEnabled(false);
        this.preay.ground = this.groundAt;
        this.unlightGhost();
        this.lights.blackout(0.24);
        this.villageAudio?.play("doorSlam", spot, 0.95);
        this.villageAudio?.play("soraGasp", this.eye, 0.92);
        this.game.atmosphere.dim = 0.05;
      }
      return false;
    };
  }

  // ------------------------------------------------------------------ 7. inside the house: close-up flash-lunge jumpscare
  houseJumpscare(spot: Vector3): void {
    const floorY = spot.y;
    const feet = this.game.player.feet;
    this.preay.ground = () => floorY;
    this.preay.place(spot, Math.atan2(feet.x - spot.x, feet.z - spot.z));
    this.preay.setHorror({ neckTilt: 0.34, overShoulder: 0, hunch: 0.14, twitch: 0.85 });
    this.preay.watch(this.eye);
    this.preay.setEnabled(false);

    const start = this.time;
    let phase: "tease" | "lunge" | "cut" = "tease";
    let phaseAt = start;
    const toward = new Vector3(feet.x - spot.x, 0, feet.z - spot.z);
    const dist = toward.length();
    const lungeTo = dist > 1.25 ? spot.add(toward.scale((dist - 1.05) / dist)) : spot.clone();
    lungeTo.y = floorY;

    // Split-second eerie cold whisper right behind Sora's ear + bulb stutter right before Preay lunges
    this.lights.flickerBurst(0.6);
    this.villageAudio?.triggerVacuum(1.7, 0.04);
    this.villageAudio?.playNearEar("ghostWhisper", this.eye, this.forward, 1, 0.6, 0.98, 0.96);
    this.villageAudio?.play("bulbFlicker", this.eye, 1.0);

    this.run = (t, dt) => {
      const elapsed = t - phaseAt;
      if (phase === "tease") {
        this.game.atmosphere.dim = 0.68 + 0.28 * Math.sin(elapsed * 72);
        if (elapsed >= 0.18) {
          phase = "lunge";
          phaseAt = t;
          this.preay.setEnabled(true);
          this.villageAudio?.playScare("jumpscare", this.preay.position, this.eye, this.forward);
          this.villageAudio?.play("preayNeck", this.preay.position, 1.05);
          this.villageAudio?.playNearEar("preayBreath", this.eye, this.forward, -1, 0.55, 1.05);
          this.game.atmosphere.scare();
        }
        return false;
      }
      if (phase === "lunge") {
        const arrived = this.preay.glideTowards(dt, lungeTo, 6.8, this.eye);
        this.lightGhost(5.4, 1.95, elapsed, true);
        this.game.atmosphere.dim = 0.8 + 0.18 * Math.sin(elapsed * 88);
        if (arrived || elapsed >= 0.54) {
          phase = "cut";
          phaseAt = t;
          this.preay.setEnabled(false);
          this.preay.ground = this.groundAt;
          this.unlightGhost();
          this.lights.blackout(0.28);
          this.villageAudio?.play("doorSlam", spot, 1.0);
          this.villageAudio?.play("soraGasp", this.eye, 0.96);
          this.game.atmosphere.dim = 0.04;
        }
        return false;
      }
      this.game.atmosphere.dim = 0.04;
      if (elapsed >= 0.14) {
        this.game.atmosphere.dim = 1;
        return true;
      }
      return false;
    };
  }

  // ------------------------------------------------------------------ props
  private rockBowl(strength: number): void {
    this.bowlRock = Math.max(this.bowlRock, strength);
    this.bowlTime = 0;
  }

  private updateBowl(dt: number): void {
    if (!this.bowl || !this.bowlRest || this.bowlRock <= 0.001) return;
    this.bowlTime += dt;
    const decay = Math.exp(-this.bowlTime / 2.4);
    const swing = this.bowlRock * decay * 0.11 * Math.sin(this.bowlTime * 7.2);
    this.bowl.rotation.set(this.bowlRest.x + swing, this.bowlRest.y, this.bowlRest.z + swing * 0.6);
    if (decay < 0.01) {
      this.bowl.rotation.copyFrom(this.bowlRest);
      this.bowlRock = 0;
    }
  }

  private soakCloth(): void {
    const cloth = this.wellCloth;
    if (!cloth || !(cloth.material instanceof PBRMaterial)) return;
    if (cloth.material.name.endsWith("_soaked")) return;
    if (this.soakedClothMat) {
      cloth.material = this.soakedClothMat;
      return;
    }
    const wet = cloth.material.clone(`${cloth.material.name}_soaked`);
    wet.albedoColor = wet.albedoColor.scale(0.55);
    wet.roughness = Math.min(wet.roughness ?? 0.8, 0.28);
    this.soakedClothMat = wet;
    cloth.material = wet;
  }

  /** Sculpted antique Cambodian carved buffalo-horn crescent comb (`ស្និតសក់`) tangled with wet black hair. */
  private makeComb(): TransformNode {
    const scene = this.game.scene;
    const root = new TransformNode("hut_comb", scene);
    const horn = new PBRMaterial("M_hut_comb_horn", scene);
    const hornBc = new Texture(
      villageBrandTextureUrl("haunt_horn_comb_bc"),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    const hornN = new Texture(
      villageBrandTextureUrl("haunt_horn_comb_n"),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    hornN.level = 1.1;
    horn.albedoTexture = hornBc;
    horn.bumpTexture = hornN;
    horn.albedoColor = Color3.FromHexString("#ccb284").toLinearSpace();
    horn.roughness = 0.24;
    horn.clearCoat.isEnabled = true;
    horn.clearCoat.intensity = 0.65;
    horn.clearCoat.roughness = 0.16;
    horn.maxSimultaneousLights = 8;

    // Gracefully arched crescent horn back spine (`CreateTube` tapered toward both ends)
    const archPts: Vector3[] = [];
    for (let k = 0; k <= 12; k++) {
      const u = k / 12 - 0.5;
      archPts.push(new Vector3(u * 0.185, 0.016 * (1 - 4 * u * u), 0));
    }
    const spine = CreateTube(
      "hut_comb_spine",
      {
        path: archPts,
        tessellation: 10,
        cap: Mesh.CAP_ALL,
        radiusFunction: (i) => {
          const u = i / 12 - 0.5;
          return 0.0082 * (1 - 1.2 * u * u);
        },
      },
      scene,
    );
    spine.scaling.z = 0.45;
    spine.material = horn;
    spine.parent = root;

    // 24 finely tapered graduated horn teeth (2 organically snapped mid-comb for lived-in authenticity)
    for (let i = 0; i < 24; i++) {
      if (i === 9 || i === 16) continue;
      const u = i / 23 - 0.5;
      const x = u * 0.166;
      const topY = 0.012 * (1 - 4 * u * u);
      const len = 0.044 * (1 - 0.45 * u * u);
      const tooth = CreateCylinder(
        `hut_comb_tooth_${i}`,
        {
          diameterTop: 0.0046,
          diameterBottom: 0.0014,
          height: len,
          tessellation: 6,
        },
        scene,
      );
      tooth.parent = root;
      tooth.material = horn;
      tooth.position.set(x, topY - len * 0.5, 0);
    }

    const hair = new PBRMaterial("M_hut_comb_hair", scene);
    hair.albedoColor = new Color3(0.012, 0.01, 0.009);
    hair.roughness = 0.18;
    hair.clearCoat.isEnabled = true;
    hair.clearCoat.intensity = 0.55;
    hair.clearCoat.roughness = 0.14;
    hair.maxSimultaneousLights = 8;
    const strands: Mesh[] = [];
    for (let i = 0; i < 36; i++) {
      const x0 = -0.07 + this.rand() * 0.14;
      const path: Vector3[] = [];
      const len = 0.24 + this.rand() * 0.46;
      for (let k = 0; k <= 10; k++) {
        const s = k / 10;
        path.push(
          new Vector3(
            x0 + Math.sin(s * 3.4 + i) * 0.036 * s,
            -0.025 - s * len * 0.72,
            (this.rand() - 0.5) * 0.022 + s * len * 0.42,
          ),
        );
      }
      strands.push(
        CreateTube(`hut_comb_hair_${i}`, { path, radius: 0.00075, tessellation: 4 }, scene),
      );
    }
    const merged = Mesh.MergeMeshes(strands, true);
    if (merged) {
      merged.name = "hut_comb_hairs";
      merged.material = hair;
      merged.parent = root;
    }
    root.rotation.set(0.2, 0.9, 1.25);
    mergeRigidHierarchy(root, { pickable: false });
    for (const m of root.getChildMeshes()) m.isPickable = false;
    return root;
  }

  /** Glossy wet bare footprints leading off the brick well apron into the dark grass. */
  private makeWellFootprints(
    scene: Scene,
    groundAt: (x: number, z: number) => number,
  ): TransformNode {
    const root = new TransformNode("well_wet_footprints", scene);
    const mat = new PBRMaterial("M_well_wet_footprint", scene);
    // Dark glistening water-soaked mud print (catches lantern specular, never pale grey!)
    mat.albedoColor = new Color3(0.013, 0.012, 0.011);
    mat.emissiveColor = new Color3(0.0025, 0.0032, 0.0038);
    mat.roughness = 0.03;
    mat.metallic = 0.14;
    mat.clearCoat.isEnabled = true;
    mat.clearCoat.intensity = 1.0;
    mat.clearCoat.roughness = 0.03;
    mat.environmentIntensity = 2.2;
    if (typeof document !== "undefined") {
      mat.opacityTexture = wetFootprintAlpha(scene);
    }
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    mat.alpha = 0.8;
    mat.maxSimultaneousLights = 8;

    // 5 alternating left/right glistening wet bare footprints stepping away from the well stool
    const steps: readonly [number, number, number, number][] = [
      [-8.2, 34.45, 0.32, 1],
      [-7.92, 34.88, 0.28, -1],
      [-7.74, 35.36, 0.35, 1],
      [-7.44, 35.78, 0.3, -1],
      [-7.26, 36.26, 0.34, 1],
    ];
    for (const [i, [x, z, yaw, mirror]] of steps.entries()) {
      const fp = CreateGround(
        `well_wet_footprint_${i}`,
        { width: 0.16, height: 0.3, subdivisions: 1 },
        scene,
      );
      fp.parent = root;
      fp.material = mat;
      fp.isPickable = false;
      fp.position.set(x, groundAt(x, z) + 0.012, z);
      fp.rotation.y = yaw;
      fp.scaling.x = mirror;
    }
    return root;
  }

  /** Dark damp clump of long shed black hair pooled at the foot of the servants' hut ladder. */
  private makeHutHairTangle(scene: Scene): TransformNode {
    const root = new TransformNode("hut_wet_hair_tangle", scene);
    const hair = new PBRMaterial("M_hut_wet_hair_tangle", scene);
    hair.albedoColor = new Color3(0.01, 0.009, 0.009);
    hair.roughness = 0.16;
    hair.clearCoat.isEnabled = true;
    hair.clearCoat.intensity = 0.55;
    hair.clearCoat.roughness = 0.14;
    hair.maxSimultaneousLights = 8;
    const strands: Mesh[] = [];
    for (let i = 0; i < 22; i++) {
      const ang = (i / 22) * Math.PI * 2 + this.rand() * 0.4;
      const len = 0.18 + this.rand() * 0.32;
      const path: Vector3[] = [];
      for (let k = 0; k <= 8; k++) {
        const s = k / 8;
        const sway = Math.sin(s * 5.2 + i * 1.1) * 0.035 * s;
        path.push(
          new Vector3(
            Math.cos(ang) * len * s + sway,
            0.005 + Math.sin(s * Math.PI) * 0.008,
            Math.sin(ang) * len * s - sway * 0.6,
          ),
        );
      }
      strands.push(
        CreateTube(`hut_tangle_strand_${i}`, { path, radius: 0.0014, tessellation: 4 }, scene),
      );
    }
    const merged = Mesh.MergeMeshes(strands, true);
    if (merged) {
      merged.name = "hut_wet_hair_mesh";
      merged.material = hair;
      merged.parent = root;
      merged.isPickable = false;
    }
    return root;
  }
}

/** Anatomically sculpted wet bare human footprint alpha mask (plantar Bézier curve, toes & wet droplets). */
function wetFootprintAlpha(scene: Scene): DynamicTexture {
  const w = 128;
  const h = 256;
  const tex = new DynamicTexture("T_well_wet_footprint", { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, w, h);

  // Soft wet halo edge for natural water soak into brick/earth
  ctx.save();
  ctx.shadowColor = "rgba(255,255,255,0.55)";
  ctx.shadowBlur = 7;
  ctx.fillStyle = "rgba(255,255,255,0.92)";

  // Continuous anatomical sole silhouette: heel -> hollow medial arch -> flared ball of foot
  ctx.beginPath();
  ctx.moveTo(64, 232);
  ctx.bezierCurveTo(44, 232, 42, 206, 48, 186); // medial heel
  ctx.bezierCurveTo(54, 166, 62, 152, 54, 128); // concave inner arch
  ctx.bezierCurveTo(46, 108, 30, 96, 36, 76); // big-toe ball
  ctx.bezierCurveTo(44, 62, 74, 66, 94, 86); // outer ball sweep
  ctx.bezierCurveTo(100, 108, 92, 146, 86, 178); // lateral outer edge
  ctx.bezierCurveTo(84, 204, 84, 232, 64, 232); // lateral heel
  ctx.closePath();
  ctx.fill();

  // Five anatomically proportioned & naturally splayed toes
  const toes: readonly [number, number, number, number, number][] = [
    [39, 44, 11.5, 15.5, 0.12],
    [59, 42, 7.2, 11.5, 0.08],
    [74, 48, 6.2, 10.0, 0.14],
    [87, 57, 5.4, 8.6, 0.22],
    [97, 70, 4.6, 7.2, 0.3],
  ];
  for (const [tx, ty, rx, ry, rot] of toes) {
    ctx.beginPath();
    ctx.ellipse(tx, ty, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Tiny scattered water droplets splashed around the stepping edge
  const rand = seededRandom(4409);
  for (let i = 0; i < 18; i++) {
    const dx = 22 + rand() * 84;
    const dy = 24 + rand() * 212;
    const dr = 1.6 + rand() * 3.2;
    ctx.fillStyle = `rgba(255,255,255,${0.25 + rand() * 0.45})`;
    ctx.beginPath();
    ctx.arc(dx, dy, dr, 0, Math.PI * 2);
    ctx.fill();
  }
  tex.hasAlpha = true;
  tex.getAlphaFromRGB = true;
  tex.update();
  return tex;
}

/** The ragged edge of water soaked into brick and laterite: dark in, broken at the edge. */
function wetPatch(scene: Scene): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture("T_well_wet_patch", { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, size, size);
  const rand = seededRandom(19331);
  for (let i = 0; i < 70; i++) {
    const r = size * (0.05 + rand() * 0.14);
    const a = rand() * Math.PI * 2;
    const dist = rand() ** 0.7 * size * 0.32;
    const x = size / 2 + Math.cos(a) * dist * 1.2;
    const y = size / 2 + Math.sin(a) * dist * 0.85;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${0.35 + rand() * 0.4})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  tex.hasAlpha = true;
  tex.getAlphaFromRGB = true;
  tex.update();
  return tex;
}
