import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Ray } from "@babylonjs/core/Culling/ray";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { PhysicsEngine } from "@babylonjs/core/Physics/v2/physicsEngine";
import type { Scene } from "@babylonjs/core/scene";
import type { Game } from "@/core/Game";
import { seededRandom } from "@/audio/synth";
import { Notice } from "@/shared/notice";
import { gutter } from "@/shared/motion/flicker";
import { BowlRoll } from "@/shared/motion/bowlRoll";
import { approach, easeBetween } from "@/shared/motion/spring";
import { Tumble } from "@/shared/motion/tumble";
import type { VillageLights } from "../act1/VillageLights";
import type { VillageAudio } from "../audio/VillageAudio";
import { ep1AudioUrls } from "../audio/VillageAudio";
import type { VillageVoice } from "../audio/VillageVoice";
import { PREAY_CLIPS } from "../data/preayClips";
import {
  DOORWAY_TIMES,
  FLASH_TIMES,
  HOUSE_PASS,
  HUT,
  HUT_COMB,
  HUT_LAMP,
  HUT_LAMP_FLAME,
  HUT_LAMP_LIGHT,
  HUT_SPOT,
  PASS_TIMES,
  POURS,
  STRIKE_HOLD,
  WALKWAY,
  WALKWAY_TIMES,
  WELL,
  WELL_FOUND,
  WELL_LEFT,
  WELL_STOOL,
  WELL_WET,
  facing,
  flatDistance,
  hauntFlag,
  houseFlashSpot,
  type HousePassRoute,
} from "../data/villageHaunts";
import { Preay } from "../entities/Preay";
import { makeHutComb, makeShedHair } from "./hutComb";
import { wetFootprintMaterial, wetPatch } from "./wetMarks";

type Run = (t: number, dt: number) => boolean;

/** The cold light on her at its strongest, before and behind. */
const KEY = 4.2;
const RIM = 1.5;
/** How low her flame sinks before the woman of the house shows herself (VillageLights.wick). */
const LOW = 0.1;
/** Flat on the wet leaves, its letter up and the right way round from the path. */
const COMB_LIES = new Vector3(Math.PI * 0.5, Math.PI + 0.3, 0.03);
/** The comb hangs still this long before it falls, and lies this long before the lamp goes out (s). */
const HUT_LETS_GO = 0.6;
const HUT_LAMP_LASTS = 0.5;
/** The stops of its fall that are heard, and how loudly. */
const COMB_KNOCKS: readonly (readonly [number, number])[] = [
  [0, 1.3],
  [2, 1.1],
  [3, 0.8],
];
/** The curb's outer edge, from the well's middle (m). */
const CURB = 0.93;
/** How far the bowl rolls once it is down, at the least and the most (m). */
const BOWL_ROLLS = [1.2, 3.2] as const;
/** How far it may turn from straight off the curb: past the stool one way, the jar the other. */
const BOWL_TURNS = [-1.35, 0.85] as const;
/** As near to Sora's face as she comes (m). */
const REACH = 0.95;

/**
 * Village apparitions & unseen physical chores in Episode 1 Act I:
 *
 * Direct Preay sightings outdoors in Act I are intentionally kept rare and distant (one; the
 * gate's scare is the Neak Ta's, NeakTaShout) so the ghost remains uncanny and dread-inducing
 * before her Act II–III stalks and chases:
 * - `walkway`: slow lightning finds her standing on the high covered walkway; she is carried along
 *   it watching Sora below, and in at the house's west doorway.
 *
 * Unseen physical chores (ZERO ghost spawn — pure atmospheric aftermath):
 * - `well`: rhythmic water pours heard from the track; when Sora nears, the pouring stops dead
 *   and the bowl goes over the curb and rolls to Sora's feet: a soaked cloth, glossy dark wet
 *   bricks, and fresh wet bare footprints leading off the apron into the dark grass.
 * - `hut`: a lamp burns in the servants' hut's doorway and a comb goes up and down in its light,
 *   with nobody holding it; once Sora has seen it, it stops dead and tumbles down the ladder onto
 *   a tangle of wet dark hair at its foot, and the lamp goes out.
 *
 * Inside the house (`housePass`, `houseDoorway`, `houseJumpscare`) each scare is built the same
 * way: Sora's flame sinks and the night hushes, she is seen, she comes, the dark takes her, and the
 * flame comes slowly back. She follows where Sora is and looks, not where Sora was.
 */
export class PreaySightings {
  readonly preay: Preay;
  private run: Run | null = null;
  /** The sighting playing now has been seen: broken off before that, it may come again. */
  private shown = false;
  private swept = false;
  /** Is this point in Sora's view, with nothing in front of it? (VillageHorrorDirector.) */
  sees: (point: Vector3) => boolean = () => true;
  private time = 0;
  private readonly eye = new Vector3();
  private readonly forward = new Vector3();
  private readonly rand = seededRandom(1933_04);
  private pours: StaticSound[] = [];
  private comb: StaticSound | null = null;
  private readonly combProp: TransformNode;
  private combAtRest = false;
  private readonly hutHairTangle: TransformNode;
  private readonly wet: Mesh;
  private readonly wetMaterial: PBRMaterial;
  private readonly wellFootprints: TransformNode;
  private printMaterial!: PBRMaterial;
  private bowl: AbstractMesh | null = null;
  /** It still stands on the curb. */
  private bowlStands = true;
  private rolling: { roll: BowlRoll; at: number; struck: number } | null = null;
  private hutFlame: AbstractMesh | null = null;
  private hutLampGoal = 0;
  private hutLampLevel = 0;
  /** 0–1: how much of the bricks is wet, and how plainly her prints show. */
  private wetness = 0;
  private wetGoal = 0;
  private printed = 0;
  private printAlpha = 1;
  private wellCloth: AbstractMesh | null = null;
  private soakedClothMat: PBRMaterial | null = null;
  private readonly toEyeScratch = new Vector3();
  /** Dedicated cold moonlight horror lights sculpting only the ghost during flickers (zero shader toggles). */
  private readonly ghostKey: PointLight;
  private readonly ghostRim: PointLight;

  constructor(
    private readonly game: Game,
    private readonly lights: VillageLights,
    private readonly villageAudio: VillageAudio | null,
    preayAsset: AssetContainer,
    combAsset: AssetContainer,
    private readonly groundAt: (x: number, z: number) => number,
    private readonly voice: VillageVoice | null = null,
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

    this.lights.practicalLevels.set(HUT_LAMP_LIGHT, 0);
    const hutLight = lights.flames.find((light) => light.name === HUT_LAMP_LIGHT);
    if (hutLight) hutLight.intensity = 0;
    this.combProp = makeHutComb(combAsset, this.rand);
    const hutDone = game.flags.get("ep1.haunt.hut", false);
    this.combProp.setEnabled(hutDone);
    this.hutHairTangle = makeShedHair(scene, this.rand);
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
    this.wetness = this.wetGoal = this.printed = 1;
  }

  async load(): Promise<void> {
    const scene = this.game.scene;
    this.bowl = scene.getMeshByName("well_bowl");
    this.wellCloth = scene.getMeshByName("well_cloth");
    this.hutFlame = scene.getMeshByName(HUT_LAMP_FLAME);
    this.hutFlame?.setEnabled(false);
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
    if (this.game.flags.get("ep1.haunt.well", false)) {
      this.soakCloth();
      const roll = this.bowlRoll(null);
      if (this.bowl && roll) roll.pose(roll.seconds, this.bowl);
      this.bowlStands = false;
    }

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

  /** The one that is playing (or has just ended) showed itself. */
  get seen(): boolean {
    return this.shown;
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
    this.updateBowl();
    this.updateHutLamp(dt);
    this.updateWet(dt);
    if (this.run && this.run(this.time, dt)) this.end();
  }

  private end(): void {
    this.run = null;
    this.hutLampGoal = 0;
    if (!this.combAtRest) this.combProp.setEnabled(false);
    this.unlightGhost();
    this.game.atmosphere.dim = 1;
    this.lights.wick = 1;
    this.lights.storm.hold = null;
  }

  /** Stops whatever is playing immediately and restores scene exposure cleanly. */
  cancel(): void {
    if (this.run) this.end();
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

  /**
   * Cold light on her alone, `level` 0–1 of its strength: it swells and ebbs with the scene, and
   * wavers as a flame does. She is never strobed.
   */
  private lightGhost(level: number, strength = 1): void {
    const pos = this.preay.position;
    const toEye = this.toEyeScratch.set(this.eye.x - pos.x, 0, this.eye.z - pos.z);
    if (toEye.lengthSquared() < 1e-4) toEye.set(0, 0, 1);
    else toEye.normalize();
    this.ghostKey.position.set(pos.x + toEye.x * 1.35, pos.y + 1.55, pos.z + toEye.z * 1.35);
    this.ghostRim.position.set(pos.x - toEye.x * 1.05, pos.y + 1.7, pos.z - toEye.z * 1.05);
    const waver = 0.82 + 0.18 * gutter(this.time, 3);
    this.ghostKey.intensity = KEY * strength * level * waver;
    this.ghostRim.intensity = RIM * strength * level * waver;
  }

  /** Puts her at `at`, facing Sora, unseen until `appear`. */
  private setGhost(at: Vector3, floorY: number, neckTilt: number, hunch: number): void {
    this.preay.ground = () => floorY;
    this.preay.place(at, Math.atan2(this.eye.x - at.x, this.eye.z - at.z));
    this.preay.setHorror({ neckTilt, overShoulder: 0, hunch, twitch: 0 });
    this.preay.watch(this.eye);
    this.preay.setEnabled(false);
  }

  private appear(): void {
    this.shown = true;
    this.preay.setEnabled(true);
  }

  private vanish(): void {
    this.preay.setEnabled(false);
    this.preay.ground = this.groundAt;
    this.unlightGhost();
  }

  /** The dark takes her: every flame out at once, the last of her gone in it. */
  private takenByDark(seconds: number): void {
    this.vanish();
    this.lights.blackout(seconds);
    this.game.atmosphere.dim = 0.04;
  }

  private unlightGhost(): void {
    this.ghostKey.intensity = 0;
    this.ghostRim.intensity = 0;
  }

  // ------------------------------------------------------------------ 2. the well: 100% unseen water pours + wet bare footprints
  well(): void {
    const start = this.time;
    const pours = [...POURS, ...POURS.map((at) => at + POURS[POURS.length - 1] + 4)];
    let next = 0;
    let playing: StaticSound | null = null;
    this.wetness = this.wetGoal = 0.45;
    this.printed = 0;
    this.wet.setEnabled(true);
    this.soakCloth();
    this.shown = false;

    this.run = (t) => {
      const since = t - start;
      const d = flatDistance(this.game.player.feet, WELL_STOOL);
      // Found only when Sora is looking: the bowl goes over the edge as her lamp comes on it.
      const bowl = this.bowl?.position ?? WELL_STOOL;
      if (
        d < WELL_FOUND &&
        (d < 2 || this.sees(this.toEyeScratch.set(bowl.x, bowl.y + 0.1, bowl.z)))
      ) {
        this.shown = true;
        if (playing) playing.setVolume(0, { duration: 0.08 });
        // Whoever was bathing is gone: her bowl rolls to Sora's feet, and wet bare prints lead off.
        this.wetGoal = 1;
        this.wellFootprints.setEnabled(true);
        this.rollBowl();
        this.villageAudio?.play("wellSplash", WELL_STOOL, 1.3);
        void this.voice?.say("E1-G01-WELL");
        return true;
      }

      if (d > WELL_LEFT) {
        // Out of hearing: not heard, and it may be another time.
        if (playing) playing.setVolume(0, { duration: 0.3 });
        this.game.flags.set(hauntFlag("well"), false);
        return true;
      }

      // Scoop after scoop, twice over: time enough to wonder, and to go and look.
      while (next < pours.length && since >= pours[next]) {
        playing = this.pours.length ? this.pours[next % this.pours.length] : null;
        if (playing) {
          playing.volume = 1.15 * (0.85 + this.rand() * 0.15);
          playing.playbackRate = 0.95 + this.rand() * 0.08;
          playing.play();
        }
        next++;
        this.wetGoal = 0.45 + 0.55 * Math.min(1, next / POURS.length);
      }
      if (next >= pours.length && since > pours[pours.length - 1] + 2.6) {
        return true;
      }
      return false;
    };
  }

  // ------------------------------------------------------------------ 3. servants' hut: a comb at work in the lamplight, and nobody
  hut(): void {
    this.shown = false;
    const at = new Vector3(HUT_SPOT.x, this.groundAt(HUT_SPOT.x, HUT_SPOT.z), HUT_SPOT.z);
    const { stroke, down } = PREAY_CLIPS.comb;
    const { x, z, top, bottom } = HUT_COMB;
    const held = new Vector3(x, (top + bottom) / 2, z);
    if (this.comb) {
      this.comb.spatial.position = held.clone();
      this.comb.volume = 0;
      this.comb.play();
    }
    this.hutLampGoal = 1;
    this.combProp.setEnabled(true);
    this.combProp.rotationQuaternion ??= new Quaternion();
    const start = this.time;
    const notice = new Notice(HUT.seen, Infinity);
    let clip = 0;
    let dropAt = -1;
    let landed = 0;
    let fall: Tumble | null = null;
    const floorY = HUT_LAMP.y;
    const rest = this.hutRest(at);

    this.run = (t, dt) => {
      const d = flatDistance(this.game.player.feet, at);
      if (dropAt < 0 || !fall) {
        clip += dt;
        // Drawn down through hair that is not there, then out and up again for the next stroke.
        const phase = (clip % stroke) / stroke;
        const drawn = phase < down ? easeBetween(0, down, phase) : 1 - easeBetween(down, 1, phase);
        const lifted = phase < down ? 0 : Math.sin((Math.PI * (phase - down)) / (1 - down));
        this.combProp.position.set(
          x - 0.05 * lifted,
          top + (bottom - top) * drawn,
          z + 0.09 * lifted,
        );
        Quaternion.RotationYawPitchRollToRef(
          Math.PI - 0.25,
          0.12 - 0.3 * lifted,
          0.5 - 0.35 * drawn,
          this.combProp.rotationQuaternion!,
        );
        if (this.comb)
          this.comb.volume = phase < down ? 1.1 * Math.sin((Math.PI * phase) / down) ** 0.7 : 0;

        const seen = notice.step(dt, d < HUT.watch && this.hutLampLevel > 0.8 && this.sees(held));
        if (seen || d < HUT.near) {
          // Whoever it was has seen her. The comb stops dead, and is let go.
          dropAt = t;
          this.shown = true;
          this.comb?.stop();
          fall = this.combFall(floorY, rest);
        } else if (d > HUT.left) {
          // She went another way: it has not happened, and may when she comes back.
          this.comb?.stop();
          this.game.flags.set(hauntFlag("hut"), false);
          return true;
        } else if (t - start > HUT.giveUp && facing(this.forward, this.eye, at) < 0.3) {
          this.shown = true;
          this.hutLampGoal = 0;
          this.seatHutAftermath(at);
          return true;
        }
        return false;
      }

      const falling = t - dropAt - HUT_LETS_GO;
      if (falling < 0) return false;
      fall.pose(falling, this.combProp);
      while (landed < COMB_KNOCKS.length && falling >= fall.lands(COMB_KNOCKS[landed][0])) {
        this.villageAudio?.play("panelTap", this.combProp.position, COMB_KNOCKS[landed][1]);
        landed++;
      }
      if (falling < fall.seconds + HUT_LAMP_LASTS) return false;
      // Its fall is seen by the lamp's light; then, with a breath, that goes out too.
      this.villageAudio?.play("ghostWhisper", held, 1.1);
      this.seatHutAftermath(at);
      void this.voice?.say("E1-G02-HUT");
      return true;
    };
  }

  /** From where it was let go: to the boards, over the sill, down the ladder and into the leaves. */
  private combFall(floorY: number, rest: Vector3): Tumble {
    const { x } = HUT_COMB;
    const prop = this.combProp;
    const turn = prop.rotationQuaternion?.clone() ?? Quaternion.Identity();
    const step = (angle: number) =>
      turn.multiply(Quaternion.FromEulerAngles(angle, angle * 0.35, angle * 0.6));
    const sill = new Vector3(x - 0.02, floorY + 0.03, HUT_LAMP.z + 0.32);
    return new Tumble(prop.position.clone(), turn, [
      { at: new Vector3(x - 0.01, floorY + 0.05, HUT_LAMP.z + 0.02), turn: step(1.1) },
      { at: sill, turn: step(1.5), roll: 0.42 },
      { at: Vector3.Lerp(sill, rest, 0.45), turn: step(3.4), hop: 0.02 },
      {
        at: rest.add(new Vector3(-0.03, 0.02, -0.12)),
        turn: step(5.2),
        hop: 0.05,
      },
      {
        at: rest,
        turn: Quaternion.FromEulerAngles(COMB_LIES.x, COMB_LIES.y, COMB_LIES.z),
        hop: 0.03,
      },
    ]);
  }

  /** The hut's lamp burns up, and is put out, as a wick does: never from one frame to the next. */
  private updateHutLamp(dt: number): void {
    const { hutLampGoal: goal } = this;
    if (this.hutLampLevel === goal) return;
    this.hutLampLevel += (goal - this.hutLampLevel) * approach(goal ? 2.2 : 11, dt);
    if (Math.abs(goal - this.hutLampLevel) < 0.01) this.hutLampLevel = goal;
    this.lights.practicalLevels.set(HUT_LAMP_LIGHT, this.hutLampLevel);
    this.hutFlame?.setEnabled(this.hutLampLevel > 0.25);
  }

  /** QA helper: immediately reveals the unseen aftermath props at the well or servants' hut. */
  /** The comb, once it lies at the foot of the hut's ladder. */
  get restingComb(): TransformNode | null {
    return this.combAtRest ? this.combProp : null;
  }

  stageAftermath(which: "well" | "hut"): void {
    if (which === "well") {
      this.wet.setEnabled(true);
      this.wetness = this.wetGoal = this.printed = 1;
      this.soakCloth();
      this.wellFootprints.setEnabled(true);
      this.rollBowl();
    } else {
      const at = new Vector3(HUT_SPOT.x, this.groundAt(HUT_SPOT.x, HUT_SPOT.z), HUT_SPOT.z);
      this.seatHutAftermath(at);
    }
  }

  /** Where the comb comes to lie at the ladder's foot. */
  private hutRest(at: Vector3): Vector3 {
    const cx = at.x + 0.14;
    const cz = at.z + 0.42;
    const hit = this.game.scene.pickWithRay(
      new Ray(new Vector3(cx, at.y + 1.2, cz), Vector3.Down(), 2.2),
      (m) => m.isEnabled() && m.isVisible && !/hut_comb|hut_wet_hair|preay/i.test(m.name),
    );
    const groundY = Math.max(this.groundAt(cx, cz), hit?.pickedPoint?.y ?? -Infinity);
    return new Vector3(cx, groundY + 0.011, cz);
  }

  private seatHutAftermath(at: Vector3): void {
    this.comb?.stop();
    const rest = this.hutRest(at);
    this.combProp.position.copyFrom(rest);
    this.combProp.rotationQuaternion = null;
    this.combProp.rotation.copyFrom(COMB_LIES);
    this.combProp.setEnabled(true);
    this.combAtRest = true;
    this.hutHairTangle.position.set(rest.x, rest.y - 0.007, rest.z + 0.1);
    this.hutHairTangle.setEnabled(true);
  }

  // ------------------------------------------------------------------ 4. covered walkway
  /**
   * Slow lightning finds her standing on the walkway, at `stand`, looking down at Sora.
   * She waits to be seen. When she has been, she is carried along it, never looking away, and in at the house's door.
   */
  walkway(stand: Vector3 = WALKWAY.from): void {
    const { seen, waits, stays, speed, floats } = WALKWAY_TIMES;
    const deck = stand.y + floats;
    this.shown = this.swept = false;
    const from = new Vector3(stand.x, deck, stand.z);
    this.setGhost(from, deck, -0.15, 0.05);
    this.preay.setEnabled(true);
    const start = this.time;
    const { storm } = this.lights;
    storm.hold = 0;
    const chest = from.add(new Vector3(0, 1.4, 0));
    const notice = new Notice(seen, waits);
    this.villageAudio?.triggerVacuum(3, 0.12);
    this.villageAudio?.play("woodCreak", from, 1.35);
    this.villageAudio?.play("ghostWhisper", from, 1.2);

    let called = 2.2;
    let leaves = -1;
    const legs = [WALKWAY.to, WALKWAY.inside].map((at) => new Vector3(at.x, deck, at.z));
    this.run = (t, dt) => {
      const since = t - start;
      this.preay.watch(this.eye);
      const p = this.preay.position;
      // The house takes the light off her as she goes in under its eaves.
      const open = easeBetween(WALKWAY.inside.x + 0.4, WALKWAY.to.x, p.x);
      const missing = notice.missed ? easeBetween(waits + 0.6, waits, since) : 1;
      // The sky stays lit behind her, sinking and rising, for as long as she stands there.
      const sky = 0.55 + 0.2 * Math.cos(since * 2.1);
      storm.hold = sky * easeBetween(0, 0.35, since) * open * missing;
      this.lightGhost(easeBetween(0, 0.35, since) * open * missing, 3);
      if (leaves < 0) {
        this.preay.standStill(dt);
        if (notice.step(dt, this.sees(chest))) {
          this.shown = true;
          leaves = t + stays;
          this.villageAudio?.playScare("apparition", p, this.eye, this.forward);
        } else if (notice.missed) {
          if (missing > 0.01) return false;
          this.vanish();
          return true;
        } else if (since > called) {
          called += 2.2;
          this.villageAudio?.play("woodCreak", from, 1.35);
        }
        return false;
      }
      if (t < leaves) {
        this.preay.standStill(dt);
        return false;
      }
      if (!this.swept) {
        this.swept = true;
        this.villageAudio?.playScare("flyby", p, this.eye, this.forward, -1);
        this.game.atmosphere.scare();
        void this.voice?.say("E1-G03-WALKWAY");
      }
      if (this.preay.glideTowards(dt, legs[0], speed, this.eye, true)) legs.shift();
      if (legs.length && p.x > WALKWAY.inside.x + 0.6 && t - leaves < 5) return false;
      this.vanish();
      return true;
    };
  }

  // ------------------------------------------------------------------ 5. inside the house: past Sora's shoulder
  /** Sora's flame sinks; out of the dark ahead she comes, past her shoulder, and is gone behind her. */
  housePass(route: HousePassRoute): void {
    const { sinks, returns } = PASS_TIMES;
    this.setGhost(route.from, route.from.y, route.side * 0.2, 0.06);
    const start = this.time;
    const along = route.to.subtract(route.from).normalize();
    let passed = false;
    let gone = -1;
    let gasped = false;

    this.villageAudio?.triggerVacuum(1.65, 0.05);
    this.villageAudio?.play("bulbFlicker", route.from.add(new Vector3(0, 2.2, 0)), 1.0);

    this.run = (t, dt) => {
      const since = t - start;
      if (since < sinks) {
        this.lights.wick = 1 + (0.25 - 1) * easeBetween(0, sinks, since);
        return false;
      }
      if (!this.preay.isEnabled() && gone < 0) {
        this.appear();
        this.villageAudio?.playScare(
          "flyby",
          this.preay.position,
          this.eye,
          this.forward,
          route.side,
        );
        this.game.atmosphere.scare();
        void this.voice?.say("E1-G04-PASS");
      }
      if (gone < 0) {
        const done = this.preay.glideTowards(dt, route.to, HOUSE_PASS.speed, this.eye, true);
        const rushing = since - sinks;
        this.lightGhost(easeBetween(0, 0.16, rushing));
        const p = this.preay.position;
        const feet = this.game.player.feet;
        // By her shoulder: the wind of it takes the flame, and the dark takes the woman.
        const beyond = (p.x - feet.x) * along.x + (p.z - feet.z) * along.z;
        if (!passed && beyond > -0.4) {
          passed = true;
          this.villageAudio?.play("bulbFlicker", this.eye, 1.0);
          this.game.player.jolt?.(0.3, route.side);
        }
        if (!done && rushing < 1.45 && beyond < 1.6) return false;
        gone = t;
        this.takenByDark(0.25);
        return false;
      }
      const after = t - gone;
      if (after > 0.12) this.game.atmosphere.dim = 1;
      if (!gasped && after > 0.35) {
        gasped = true;
        this.villageAudio?.play("soraGasp", this.eye, 0.9);
      }
      this.lights.wick = 0.25 + 0.75 * easeBetween(0.15, returns, after);
      return after >= returns;
    };
  }

  // ------------------------------------------------------------------ 6. inside the house: at the corridor's end
  /**
   * The flame sinks, and when it comes up a woman stands at the corridor's end with her head bowed.
   * She raises it. Looked away from, she is simply gone; approached or stared at, she comes.
   */
  houseDoorway(spot: Vector3): void {
    const { sinks, shows, lifts, strikes } = DOORWAY_TIMES;
    this.setGhost(spot, spot.y, 0.1, 0.5);
    const start = this.time;
    let lifted = false;
    let unseen = 0;

    this.villageAudio?.triggerVacuum(strikes, 0.06);
    this.villageAudio?.play("bulbFlicker", spot.add(new Vector3(0, 2.2, 0)), 1.0);

    this.run = (t, dt) => {
      const since = t - start;
      this.lights.wick =
        1 -
        (1 - LOW) * easeBetween(0, sinks, since) +
        (0.55 - LOW) * easeBetween(sinks, shows, since);
      if (since < sinks) return false;
      if (!this.preay.isEnabled()) {
        this.appear();
        this.villageAudio?.playScare("apparition", spot, this.eye, this.forward);
        void this.voice?.say("E1-G05-DOORWAY");
      }
      this.preay.watch(this.eye);
      this.preay.standStill(dt);
      this.lightGhost(easeBetween(sinks, shows, since), 0.85);
      if (!lifted && since >= lifts) {
        lifted = true;
        this.preay.setHorror({ neckTilt: -0.32, hunch: 0.04 });
        this.villageAudio?.play("preayNeck", spot, 1.0);
      }
      const feet = this.game.player.feet;
      unseen = facing(this.forward, feet, spot) < 0.35 ? unseen + dt : 0;
      if (since > shows && unseen > 0.35) {
        this.vanish();
        this.run = this.relight(this.lights.wick, 1.1);
        return false;
      }
      if (since < strikes && flatDistance(feet, spot) > 3) return false;
      this.strike(9);
      return false;
    };
  }

  // ------------------------------------------------------------------ 7. inside the house: face to face
  /** A breath at Sora's ear, her flame sinks almost out, and the woman is in front of her. */
  houseJumpscare(spot: Vector3): void {
    const { sinks, waits, strikes } = FLASH_TIMES;
    const start = this.time;
    this.setGhost(spot, spot.y, 0.34, 0.14);
    this.villageAudio?.triggerVacuum(1.9, 0.04);
    this.villageAudio?.playNearEar("ghostWhisper", this.eye, this.forward, 1, 0.6, 0.98, 0.96);
    this.villageAudio?.play("bulbFlicker", this.eye, 1.0);

    let stoodAt = -1;
    this.run = (t, dt) => {
      const since = t - start;
      if (stoodAt < 0) {
        this.lights.wick = 1 - (1 - LOW) * easeBetween(0, sinks, since);
        this.game.atmosphere.dim = 1 - 0.45 * easeBetween(0, sinks, since);
        if (since < sinks) return false;
        // Where Sora is looking now; she has had time to turn round or walk on.
        const at = houseFlashSpot(this.game.player.feet, this.forward);
        if (!at) {
          if (since < waits) return false;
          this.run = this.relight(LOW, 1.1);
          return false;
        }
        stoodAt = t;
        this.setGhost(at, at.y, 0.34, 0.14);
        this.appear();
      }
      // A shape in the dark, for just long enough to be made out.
      const there = t - stoodAt;
      this.preay.watch(this.eye);
      this.preay.standStill(dt);
      this.lightGhost(easeBetween(0, strikes, there), 0.35);
      if (there < strikes) return false;
      this.villageAudio?.playNearEar("preayBreath", this.eye, this.forward, -1, 0.55, 1.05);
      this.strike(7.5);
      void this.voice?.say("E1-G06-FLASH");
      return false;
    };
  }

  /** She comes at Sora, wherever Sora has got to; at her face, every flame goes out. */
  private strike(speed: number): void {
    const start = this.time;
    const wick = this.lights.wick;
    const from = this.preay.position.clone();
    const lit = this.ghostKey.intensity / KEY;
    const goal = new Vector3();
    let reached = -1;
    this.preay.setHorror({ neckTilt: -0.26, hunch: 0.1, twitch: 0.8 });
    this.villageAudio?.playScare("jumpscare", from, this.eye, this.forward);
    this.game.atmosphere.scare();

    this.run = (t, dt) => {
      const since = t - start;
      const feet = this.game.player.feet;
      const p = this.preay.position;
      const dx = p.x - feet.x;
      const dz = p.z - feet.z;
      const away = Math.max(0.01, Math.hypot(dx, dz));
      goal.set(feet.x + (dx / away) * REACH, from.y, feet.z + (dz / away) * REACH);
      if (reached < 0 && (away < REACH + 0.15 || since > 1.3)) {
        reached = t;
        this.game.player.jolt?.(0.6);
      }
      if (reached < 0) this.preay.glideTowards(dt, goal, speed, this.eye, true);
      else this.preay.standStill(dt);
      this.lightGhost(lit + (1.25 - lit) * easeBetween(0, 0.14, since));
      this.lights.wick = Math.max(LOW, wick * (1 - easeBetween(0, 0.3, since)));
      if (reached < 0 || t - reached < STRIKE_HOLD) return false;
      this.takenByDark(0.4);
      this.villageAudio?.play("doorSlam", from, 1.0);
      this.run = this.relight(LOW, 1.5, true);
      return false;
    };
  }

  /** Her flame comes back from `wick` over `seconds`; the place is as it was. */
  private relight(wick: number, seconds: number, gasps = false): Run {
    const start = this.time;
    const dark = gasps ? 0.28 : 0;
    let gasped = !gasps;
    return (t) => {
      const since = t - start;
      if (since >= dark) this.game.atmosphere.dim = 1;
      if (!gasped && since >= 0.4) {
        gasped = true;
        this.villageAudio?.play("soraGasp", this.eye, 0.94);
      }
      this.lights.wick = wick + (1 - wick) * easeBetween(dark, seconds, since);
      return since >= seconds;
    };
  }

  // ------------------------------------------------------------------ props
  /** The bowl's way off the curb: towards Sora, but never back across the well. */
  private bowlRoll(towards: Vector3 | null): BowlRoll | null {
    if (!this.bowl) return null;
    const from = this.bowl.position.clone();
    const out = Math.atan2(from.x - WELL.x, from.z - WELL.z);
    let turn = towards ? Math.atan2(towards.x - from.x, towards.z - from.z) - out : 0;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    const yaw = out + Math.max(BOWL_TURNS[0], Math.min(BOWL_TURNS[1], turn));
    const heading = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
    const ox = from.x - WELL.x;
    const oz = from.z - WELL.z;
    const along = ox * heading.x + oz * heading.z;
    const slide = -along + Math.sqrt(Math.max(0, along ** 2 - ox * ox - oz * oz + CURB ** 2));
    const physics = this.game.scene.getPhysicsEngine() as PhysicsEngine | null;
    const high = new Vector3();
    const low = new Vector3();
    const reach = towards ? Math.hypot(towards.x - from.x, towards.z - from.z) - slide - 0.8 : 0;
    return new BowlRoll({
      from,
      heading,
      radius: 0.083,
      height: 0.065,
      slide: Math.max(0.12, slide),
      roll: Math.max(BOWL_ROLLS[0], Math.min(BOWL_ROLLS[1], reach)),
      ground: (x, z) => {
        const floor = this.groundAt(x, z);
        const hit = physics?.raycast(high.set(x, floor + 0.5, z), low.set(x, floor - 0.2, z));
        return Math.max(floor, hit?.hasHit ? hit.hitPointWorld.y : -Infinity);
      },
    });
  }

  private rollBowl(): void {
    // Into her lamplight, before her feet and a little to the right, clear of the lantern she holds.
    const { x, z } = this.forward;
    const flat = Math.hypot(x, z) || 1;
    const ahead = new Vector3(x / flat, 0, z / flat);
    const before = this.game.player.feet
      .add(ahead.scale(2))
      .addInPlaceFromFloats(ahead.z * 0.35, 0, -ahead.x * 0.35);
    const roll = this.bowlRoll(before);
    if (roll && this.bowlStands) this.rolling = { roll, at: this.time, struck: 0 };
    this.bowlStands = false;
  }

  /** The water runs out over the bricks and her prints glisten up; neither is suddenly there. */
  private updateWet(dt: number): void {
    if (this.wetness !== this.wetGoal) {
      this.wetness += (this.wetGoal - this.wetness) * approach(1.8, dt);
      if (Math.abs(this.wetGoal - this.wetness) < 0.002) this.wetness = this.wetGoal;
      this.wet.scaling.setAll(this.wetness);
    }
    if (this.printed < 1 && this.wellFootprints.isEnabled()) {
      this.printed = Math.min(1, this.printed + dt / 1.6);
      this.printMaterial.alpha = this.printAlpha * easeBetween(0, 1, this.printed);
    }
  }

  private updateBowl(): void {
    const run = this.rolling;
    if (!run || !this.bowl) return;
    const since = this.time - run.at;
    run.roll.pose(since, this.bowl);
    while (run.struck < 3 && since >= run.roll.strikes[run.struck]) {
      const volume = [1.35, 1, 0.7][run.struck];
      this.villageAudio?.play("shrinePlace", this.bowl.position, volume, 1.25 + run.struck * 0.1);
      run.struck++;
    }
    if (since >= run.roll.seconds) this.rolling = null;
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

  /** Glossy wet bare footprints leading off the brick well apron into the dark grass. */
  private makeWellFootprints(
    scene: Scene,
    groundAt: (x: number, z: number) => number,
  ): TransformNode {
    const root = new TransformNode("well_wet_footprints", scene);
    const mat = (this.printMaterial = wetFootprintMaterial(scene, "M_well_wet_footprint"));
    this.printAlpha = mat.alpha;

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
}
