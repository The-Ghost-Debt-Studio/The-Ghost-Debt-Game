import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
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
  HUT_YAW,
  POURS,
  WALKWAY,
  WELL,
  WELL_FOUND,
  WELL_STOOL,
  WELL_WET,
  facing,
  flatDistance,
  type HousePassRoute,
} from "../data/villageHaunts";
import { Preay } from "../entities/Preay";

type Run = (t: number, dt: number) => boolean;

/**
 * Village apparitions & supernatural float-bys using the unified White-Dress Ghost
 * (`white_ghost.glb`, identical to Studio & Driving):
 *
 * - `field`: lightning catches her motionless in the rice paddies, then she floats very fast
 *   sideways across the stalks watching Sora before vanishing in a dark cut.
 * - `well`: unseen water pours heard from the track; when Sora nears with her lamp, the ghost
 *   flashes briefly beside the brick well under a cold flicker + horror sting, then vanishes
 *   leaving only the rocking bowl and wet bricks.
 * - `hut`: motionless at the servants' hut ladder with her back turned; when the lamp hits her,
 *   her head turns naturally over her shoulder to meet Sora's eyes before vanishing in a strobe.
 * - `walkway`: floats very fast across the upper covered walkway watching Sora below, vanishing
 *   into the house's west doorway.
 * - `housePass`: floats very fast (~10.5 m/s) straight down the dark upstairs corridor right
 *   past Sora's shoulder with cold strobe, rushing HRTF breath & layered horror SFX, then snaps
 *   gone in a dark blink.
 * - `houseDoorway`: Studio-style motionless apparition in the dark corridor doorway that holds
 *   under a sputtering cold strobe with horror audio, then snaps away on a blackout cut.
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
  private readonly wet: Mesh;
  private readonly wetMaterial: PBRMaterial;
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
    this.combProp.setEnabled(game.flags.get("ep1.haunt.hut", false));

    // The wet bricks round the stool: dark, glossy, soaking in at the edges.
    this.wetMaterial = new PBRMaterial("M_well_wet_bricks", scene);
    this.wetMaterial.albedoColor = new Color3(0.012, 0.011, 0.009);
    this.wetMaterial.roughness = 0.06;
    this.wetMaterial.metallic = 0;
    this.wetMaterial.environmentIntensity = 1.6;
    this.wetMaterial.opacityTexture = wetPatch(scene);
    this.wetMaterial.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.wetMaterial.alpha = 0.82;
    this.wetMaterial.maxSimultaneousLights = 8;
    this.wet = CreateGround("well_wet_bricks", { width: 1.5, height: 1.1, subdivisions: 1 }, scene);
    this.wet.material = this.wetMaterial;
    this.wet.isPickable = false;
    this.wet.position.set(WELL_WET.x, groundAt(WELL_WET.x, WELL_WET.z) + 0.006, WELL_WET.z);
    this.wet.rotation.y = 0.5;
    this.wet.setEnabled(game.flags.get("ep1.haunt.well", false));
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
      if (top < this.wet.position.y + 0.4)
        this.wet.position.y = Math.max(this.wet.position.y, top + 0.004);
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
        this.lightGhost(2.6, 0.9, elapsed, false);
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
        this.lightGhost(3.2, 1.15, elapsed, true);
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

  // ------------------------------------------------------------------ 2. the well: water pours + sudden flash apparition
  well(): void {
    const start = this.time;
    let next = 0;
    let playing: StaticSound | null = null;
    let flashAt = -1;
    let cutAt = -1;
    this.wet.setEnabled(true);
    this.wet.scaling.setAll(0.4);
    this.soakCloth();
    const wellGhostSpot = new Vector3(
      WELL.x + 1.15,
      this.groundAt(WELL.x + 1.15, WELL.z + 0.55),
      WELL.z + 0.55,
    );

    this.run = (t, dt) => {
      const since = t - start;
      if (cutAt >= 0) {
        this.game.atmosphere.dim = 0.07;
        if (t - cutAt >= 0.09) {
          this.game.atmosphere.dim = 1;
          return true;
        }
        return false;
      }
      if (flashAt >= 0) {
        const elapsed = t - flashAt;
        this.preay.watch(this.eye);
        this.preay.standStill(dt);
        this.lightGhost(2.8, 0.95, elapsed, false);
        this.game.atmosphere.dim = 0.9;
        if (elapsed >= 0.82) {
          cutAt = t;
          this.preay.setEnabled(false);
          this.unlightGhost();
          this.rockBowl(1.1);
          this.game.atmosphere.dim = 0.07;
        }
        return false;
      }

      const d = flatDistance(this.game.player.feet, WELL_STOOL);
      if (d < WELL_FOUND) {
        if (playing) playing.setVolume(0, { duration: 0.08 });
        // Sudden Studio-style motionless apparition beside the wet well, then snaps gone!
        flashAt = t;
        const feet = this.game.player.feet;
        this.preay.ground = this.groundAt;
        this.preay.place(
          wellGhostSpot,
          Math.atan2(feet.x - wellGhostSpot.x, feet.z - wellGhostSpot.z),
        );
        this.preay.setHorror({ neckTilt: 0.2, overShoulder: 0, hunch: 0.08, twitch: 0 });
        this.preay.watch(this.eye);
        this.preay.setEnabled(true);
        this.lights.storm.strike({ pulses: [0, 0.16], decay: 0.08 });
        this.villageAudio?.playScare("apparition", wellGhostSpot, this.eye, this.forward);
        this.game.atmosphere.scare();
        return false;
      }

      while (next < POURS.length && since >= POURS[next]) {
        playing = this.pours.length ? this.pours[next % this.pours.length] : null;
        if (playing) {
          playing.volume = 0.8 * (0.85 + this.rand() * 0.15);
          playing.playbackRate = 0.95 + this.rand() * 0.08;
          playing.play();
        }
        next++;
        this.wet.scaling.setAll(0.4 + 0.6 * (next / POURS.length));
      }
      if (next >= POURS.length && since > POURS[POURS.length - 1] + 2.6) {
        this.rockBowl(0.8);
        return true;
      }
      return false;
    };
  }

  // ------------------------------------------------------------------ 3. servants' hut: back turned -> slow human head turn -> vanish
  hut(): void {
    const at = new Vector3(HUT_SPOT.x, this.groundAt(HUT_SPOT.x, HUT_SPOT.z), HUT_SPOT.z);
    this.preay.ground = this.groundAt;
    this.preay.place(at, HUT_YAW);
    this.preay.setHorror({ neckTilt: 0, overShoulder: 0, hunch: 0.1, twitch: 0 });
    this.preay.watch(null);
    this.preay.perform("grieve", 0.5, true);
    this.preay.setEnabled(true);

    const comb = PREAY_CLIPS.comb;
    const head = at.add(new Vector3(0, 1.5, 0));
    if (this.comb) {
      this.comb.spatial.position = head.clone();
      this.comb.volume = 0;
      this.comb.play();
    }
    const start = this.time;
    let clip = 0;
    let turnedAt = -1;
    let cutAt = -1;

    this.run = (t, dt) => {
      if (cutAt >= 0) {
        this.game.atmosphere.dim = 0.07;
        if (t - cutAt >= 0.09) {
          this.game.atmosphere.dim = 1;
          return true;
        }
        return false;
      }
      const feet = this.game.player.feet;
      const d = flatDistance(feet, at);
      if (turnedAt < 0) {
        clip += dt;
        const phase = (clip % comb.stroke) / comb.stroke;
        const down = phase < comb.down ? Math.sin((Math.PI * phase) / comb.down) : 0;
        if (this.comb) this.comb.volume = 0.48 * down ** 0.7;
        this.preay.perform("grieve", clip % PREAY_CLIPS.grieve.seconds, true);
        this.preay.standStill(dt);
        this.lightGhost(0.75, 0.4, clip, false);

        const lamp = this.lights.lampFlame > 0.2;
        const lit = lamp && d < HUT.stopAt + 1.4 && facing(this.forward, this.eye, at) > 0.8;
        if (lit || d < HUT.near + 0.8) {
          turnedAt = t;
          this.comb?.stop();
          // Natural chilling human over-shoulder turn straight into Sora's eyes + horror sting!
          this.preay.release();
          this.preay.watch(this.eye);
          this.preay.setHorror({ neckTilt: 0.22, overShoulder: 1.05, hunch: 0.04, twitch: 0.25 });
          this.villageAudio?.playScare("apparition", head, this.eye, this.forward);
          this.lights.storm.strike({ pulses: [0, 0.14, 0.34], decay: 0.08 });
          this.game.atmosphere.scare();
        } else if (t - start > HUT.giveUp && facing(this.forward, this.eye, at) < 0.3) {
          this.vanishAtHut(at);
          return true;
        }
        return false;
      }

      const elapsed = t - turnedAt;
      this.preay.watch(this.eye);
      this.preay.standStill(dt);
      this.lightGhost(3.2, 1.15, elapsed, true);
      if (elapsed >= 1.05) {
        cutAt = t;
        this.vanishAtHut(at);
        this.unlightGhost();
        this.game.atmosphere.dim = 0.07;
      }
      return false;
    };
  }

  private vanishAtHut(at: Vector3): void {
    this.preay.release();
    this.preay.setHorror({ neckTilt: 0, overShoulder: 0, hunch: 0, twitch: 0 });
    this.preay.setEnabled(false);
    this.comb?.stop();
    this.combProp.position.set(at.x + 0.36, this.groundAt(at.x, at.z) + 0.34, at.z - 0.5);
    this.combProp.setEnabled(true);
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
      this.lightGhost(3.0, 1.05, t - start, true);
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

  // ------------------------------------------------------------------ 6. inside the house: Studio-style doorway apparition
  houseDoorway(spot: Vector3): void {
    const floorY = spot.y;
    const feet = this.game.player.feet;
    this.preay.ground = () => floorY;
    this.preay.place(spot, Math.atan2(feet.x - spot.x, feet.z - spot.z));
    this.preay.setHorror({ neckTilt: -0.22, overShoulder: 0, hunch: 0.05, twitch: 0 });
    this.preay.watch(this.eye);
    this.preay.setEnabled(true);

    const start = this.time;
    let cutAt = -1;
    this.villageAudio?.play("bulbFlicker", spot.add(new Vector3(0, 2.2, 0)), 1.0);
    this.villageAudio?.playScare("apparition", spot, this.eye, this.forward);
    this.game.atmosphere.scare();

    this.run = (t, dt) => {
      if (cutAt >= 0) {
        this.game.atmosphere.dim = 0.06;
        if (t - cutAt >= 0.09) {
          this.game.atmosphere.dim = 1;
          return true;
        }
        return false;
      }
      const elapsed = t - start;
      this.preay.watch(this.eye);
      this.preay.standStill(dt);
      this.lightGhost(3.6, 1.2, elapsed, false);
      this.game.atmosphere.dim = 0.88;
      if (elapsed >= 0.84) {
        cutAt = t;
        this.preay.setEnabled(false);
        this.preay.ground = this.groundAt;
        this.unlightGhost();
        this.game.atmosphere.dim = 0.06;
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

  /** A horn comb, long black hairs caught in its teeth and trailing from it. */
  private makeComb(): TransformNode {
    const scene = this.game.scene;
    const root = new TransformNode("hut_comb", scene);
    const horn = new PBRMaterial("M_hut_comb_horn", scene);
    horn.albedoColor = new Color3(0.09, 0.06, 0.04);
    horn.roughness = 0.35;
    horn.maxSimultaneousLights = 8;
    const spine = CreateBox("hut_comb_spine", { width: 0.13, height: 0.018, depth: 0.006 }, scene);
    spine.material = horn;
    spine.parent = root;
    for (let i = 0; i < 22; i++) {
      const tooth = CreateBox(
        `hut_comb_tooth_${i}`,
        { width: 0.0028, height: 0.03, depth: 0.004 },
        scene,
      );
      tooth.parent = root;
      tooth.material = horn;
      tooth.position.set(-0.058 + i * 0.0055, -0.024, 0);
    }
    const hair = new PBRMaterial("M_hut_comb_hair", scene);
    hair.albedoColor = new Color3(0.012, 0.01, 0.009);
    hair.roughness = 0.32;
    hair.maxSimultaneousLights = 8;
    const strands: Mesh[] = [];
    for (let i = 0; i < 26; i++) {
      const x0 = -0.05 + this.rand() * 0.1;
      const path: Vector3[] = [];
      const len = 0.22 + this.rand() * 0.42;
      for (let k = 0; k <= 10; k++) {
        const s = k / 10;
        path.push(
          new Vector3(
            x0 + Math.sin(s * 3 + i) * 0.03 * s,
            -0.03 - s * len * 0.75,
            (this.rand() - 0.5) * 0.02 + s * len * 0.4,
          ),
        );
      }
      strands.push(
        CreateTube(`hut_comb_hair_${i}`, { path, radius: 0.00045, tessellation: 3 }, scene),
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
