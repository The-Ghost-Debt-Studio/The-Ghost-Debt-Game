import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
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
import type { VillageLights } from "../act1/VillageLights";
import type { VillageAudio } from "../audio/VillageAudio";
import { ep1AudioUrls } from "../audio/VillageAudio";
import { PREAY_CLIPS } from "../data/preayClips";
import {
  FIELD,
  HUT,
  HUT_SPOT,
  HUT_YAW,
  POURS,
  WALKWAY,
  WELL_FOUND,
  WELL_STOOL,
  WELL_WET,
  facing,
  flatDistance,
} from "../data/villageHaunts";
import { Preay } from "../entities/Preay";

type Run = (t: number, dt: number) => boolean;

/**
 * Beats 2 and 4: the Preay seen, rarely, far off, doing what a woman of the house did.
 * - field: in a lightning flash, a woman in white standing at the edge of the paddies
 *   beside the track, turned towards it, her head bowed and a hand at her breast, as a
 *   mourner keeps her distance; the next flash, an empty field.
 * - well: water poured over someone at the well, scoop after scoop, heard from the track;
 *   when Sora's lamp reaches it, nobody: the bowl still rocking where it was set down, the
 *   cloth on the post soaked, the bricks wet round the stool.
 * - hut: at the foot of the servants' hut's ladder a woman stands with her back to the
 *   path, combing her long wet hair. The comb stops when the lamp reaches her; she does not
 *   turn. The next flash, only the comb on the bottom rung, and a few long hairs.
 * - walkway: someone crossing the covered walkway from the kitchen house to the house at
 *   an ordinary pace, an unlit lamp hanging from her hand, and in at the west door.
 * She is never placed at Sora, never comes at her, and never appears in plain sight.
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
  private lamp: TransformNode | null = null;
  private readonly combProp: TransformNode;
  private readonly wet: Mesh;
  private readonly wetMaterial: PBRMaterial;
  private bowl: AbstractMesh | null = null;
  private bowlRest: Vector3 | null = null;
  private bowlRock = 0;
  private bowlTime = 0;
  private wellCloth: AbstractMesh | null = null;
  /** Fired once the field sighting's flash has shown her (the dogs fall quiet). */
  onSeenInField: (() => void) | null = null;

  constructor(
    private readonly game: Game,
    private readonly lights: VillageLights,
    private readonly villageAudio: VillageAudio | null,
    preayAsset: AssetContainer,
    private readonly groundAt: (x: number, z: number) => number,
  ) {
    const scene = game.scene;
    this.preay = new Preay(preayAsset, "village_preay", 0.9);
    this.preay.ground = groundAt;
    this.preay.onStep = (at) => this.villageAudio?.play("preayStep", at, 0.55);
    this.preay.setEnabled(false);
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
    // On the well's brick apron where it runs under the stool, not the earth beneath it.
    const apron = scene.getMeshByName("well_apron");
    if (apron) {
      apron.computeWorldMatrix(true);
      const top = apron.getBoundingInfo().boundingBox.maximumWorld.y;
      if (top < this.wet.position.y + 0.4)
        this.wet.position.y = Math.max(this.wet.position.y, top + 0.004);
    }
    if (this.game.flags.get("ep1.haunt.well", false)) this.soakCloth();
    // The lamp she carries: Sora's own model, unlit.
    try {
      const container = await LoadAssetContainerAsync(
        `${import.meta.env.BASE_URL}assets/shared/shared_lamp.glb`,
        scene,
      );
      this.lamp = this.carriedLamp(container);
    } catch (err) {
      console.warn("[PreaySightings] the carried lamp is unavailable", err);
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

  /** True while a sighting is playing. */
  get active(): boolean {
    return this.run !== null;
  }

  /** 0-1: how near she is, for the lamp's gutter (never a colour). */
  get chill(): number {
    return this.preay.isEnabled() ? this.preay.proximityChill(this.game.camera.globalPosition) : 0;
  }

  update(dt: number): void {
    this.time += dt;
    const g = this.game;
    this.eye.copyFrom(g.camera.globalPosition);
    g.camera.getDirectionToRef(Vector3.Forward(), this.forward);
    this.updateBowl(dt);
    if (this.run && this.run(this.time, dt)) this.run = null;
  }

  /** Stops whatever is playing (a cutscene, a threat): she is simply not there. */
  cancel(): void {
    this.run = null;
    this.preay.release();
    this.preay.setEnabled(false);
    if (this.comb) this.comb.volume = 0;
    this.comb?.stop();
  }

  // ------------------------------------------------------------------ the field
  field(spot: { x: number; z: number }): void {
    const at = new Vector3(spot.x, this.groundAt(spot.x, spot.z), spot.z);
    // Turned towards the track and whoever comes up it, her head bowed: the lightning
    // catches her white dress from the front.
    const feet = this.game.player.feet;
    this.preay.place(at, Math.atan2(feet.x - at.x, feet.z - at.z));
    this.preay.watch(null);
    this.preay.gaitClip = "walk";
    this.preay.setEnabled(true);
    const start = this.time;
    let flashAt = -1;
    let goneAt = -1;
    let emptyStruck = false;
    this.run = (t, dt) => {
      const since = t - start;
      if (this.preay.isEnabled()) {
        this.preay.perform("grieve", since % PREAY_CLIPS.grieve.seconds, true);
        this.preay.standStill(dt);
      }
      if (flashAt < 0) {
        if (this.lights.flashing) {
          flashAt = t;
          this.onSeenInField?.();
        } else if (since > FIELD.waitFlash) this.lights.storm.strike();
        return false;
      }
      if (goneAt < 0) {
        // Gone in the dark between flashes, once Sora is not looking straight at her.
        const looking = facing(this.forward, this.eye, at) > 0.9;
        if (!this.lights.flashing && t - flashAt > FIELD.after && (!looking || t - flashAt > 9)) {
          goneAt = t;
          this.preay.release();
          this.preay.setEnabled(false);
        }
        return false;
      }
      if (!emptyStruck && t - goneAt > FIELD.emptyFlash) {
        emptyStruck = true;
        // Only if she might be looking that way: the empty field, lit.
        if (facing(this.forward, this.eye, at) > 0.5) this.lights.storm.strike();
      }
      return emptyStruck;
    };
  }

  // ------------------------------------------------------------------ the well
  well(): void {
    const start = this.time;
    let next = 0;
    let playing: StaticSound | null = null;
    let found = false;
    this.wet.setEnabled(true);
    this.wet.scaling.setAll(0.4);
    this.soakCloth();
    this.run = (t) => {
      const since = t - start;
      const d = flatDistance(this.game.player.feet, WELL_STOOL);
      if (!found && d < WELL_FOUND) {
        // Her lamp reaches the stool: nobody. The pour stops where it was.
        found = true;
        if (playing) playing.setVolume(0, { duration: 0.12 });
        this.rockBowl(1);
        return true;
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
        // The last scoop poured and the bowl set down on the curb.
        this.rockBowl(0.8);
        return true;
      }
      return false;
    };
  }

  // ------------------------------------------------------------------ the hut
  hut(): void {
    const at = new Vector3(HUT_SPOT.x, this.groundAt(HUT_SPOT.x, HUT_SPOT.z), HUT_SPOT.z);
    this.preay.place(at, HUT_YAW);
    this.preay.watch(null);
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
    let stoppedAt = -1;
    let struck = false;
    let goneAt = -1;
    this.run = (t, dt) => {
      const feet = this.game.player.feet;
      const d = flatDistance(feet, at);
      if (stoppedAt < 0) {
        clip += dt;
        // The comb's sound with her hand: drawn down through the hair, lifted out silent.
        const phase = (clip % comb.stroke) / comb.stroke;
        const down = phase < comb.down ? Math.sin((Math.PI * phase) / comb.down) : 0;
        if (this.comb) this.comb.volume = 0.5 * down ** 0.7;
        const lamp = this.lights.lampFlame > 0.2;
        const lit = lamp && d < HUT.stopAt && facing(this.forward, this.eye, at) > 0.85;
        if (lit || d < HUT.near) {
          stoppedAt = t;
          this.comb?.stop();
        } else if (t - start > HUT.giveUp && facing(this.forward, this.eye, at) < 0.3) {
          // Sora never came: she is gone, unseen, the comb left where she stood.
          this.vanishAtHut(at);
          return true;
        }
      }
      if (this.preay.isEnabled()) {
        this.preay.perform("comb", clip % comb.seconds, true);
        this.preay.standStill(dt);
      }
      if (stoppedAt >= 0 && !struck && t - stoppedAt > HUT.flashAfter) {
        struck = true;
        this.lights.storm.strike({ pulses: [0, 0.11, 0.3], decay: 0.07 });
      }
      if (struck && goneAt < 0 && this.lights.flashing) {
        goneAt = t;
        this.vanishAtHut(at);
      }
      return goneAt >= 0 && t - goneAt > 1;
    };
  }

  private vanishAtHut(at: Vector3): void {
    this.preay.release();
    this.preay.setEnabled(false);
    this.comb?.stop();
    // The comb on the ladder's bottom rung, hairs caught in its teeth and on the rung.
    this.combProp.position.set(at.x + 0.36, this.groundAt(at.x, at.z) + 0.34, at.z - 0.5);
    this.combProp.setEnabled(true);
  }

  // ------------------------------------------------------------------ the walkway
  walkway(): void {
    const from = WALKWAY.from.clone();
    this.preay.place(from, Math.atan2(WALKWAY.to.x - from.x, WALKWAY.to.z - from.z));
    this.preay.watch(null);
    this.preay.gaitClip = this.lamp ? "carry" : "walk";
    this.preay.ground = () => WALKWAY.to.y;
    this.lamp?.setEnabled(true);
    this.preay.setEnabled(true);
    let leg = 0;
    const legs = [WALKWAY.to, WALKWAY.inside];
    this.run = (_t, dt) => {
      const there = this.preay.walkTowards(dt, legs[leg], 0.92);
      if (there) leg++;
      if (leg >= legs.length || this.preay.position.x < WALKWAY.inside.x + 0.6) {
        this.preay.setEnabled(false);
        this.lamp?.setEnabled(false);
        this.preay.gaitClip = "walk";
        this.preay.ground = this.groundAt;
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
    // A round-bottomed bowl set down hard: rocking, slowing, still.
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
    const wet = cloth.material.clone(`${cloth.material.name}_soaked`);
    wet.albedoColor = wet.albedoColor.scale(0.55);
    wet.roughness = Math.min(wet.roughness ?? 0.8, 0.28);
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
    for (const m of root.getChildMeshes()) m.isPickable = false;
    return root;
  }

  /** Sora's lamp model hung from the Preay's right hand by its bail, unlit. */
  private carriedLamp(container: AssetContainer): TransformNode | null {
    const hand = this.preay.figure.rightHand;
    if (!hand) return null;
    // Its own materials: Sora's lamp lights its shared glass and brass when lit.
    const copy = container.instantiateModelsToScene((n) => `preay_lamp_${n}`, true, {
      doNotInstantiate: true,
    });
    const root = new TransformNode("preay_carried_lamp", this.game.scene);
    for (const node of copy.rootNodes) node.parent = root;
    let top = -Infinity;
    for (const m of root.getChildMeshes(false)) {
      m.isPickable = false;
      if (/flame/i.test(m.name)) m.setEnabled(false);
      m.computeWorldMatrix(true);
      top = Math.max(top, m.getBoundingInfo().boundingBox.maximumWorld.y);
      if (m.material instanceof PBRMaterial) {
        m.material.subSurface.isRefractionEnabled = false;
        m.material.maxSimultaneousLights = 8;
        m.material.emissiveColor = Color3.Black();
        if (/glass/i.test(m.material.name)) {
          m.material.alpha = 0.2;
          m.material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
        }
      }
    }
    const fingers = new Vector3();
    let time = 0;
    // Hung by its bail from her fingers, always straight down under them, swinging a
    // little against her step; turned side-on to her as a lamp is carried.
    this.game.scene.onBeforeRenderObservable.add(() => {
      if (!root.isEnabled()) return;
      time += this.game.deltaSeconds;
      Vector3.TransformCoordinatesFromFloatsToRef(0, 0.1, 0, hand.getWorldMatrix(), fingers);
      root.position.set(fingers.x, fingers.y - top + 0.015, fingers.z);
      root.rotation.set(
        0.07 * Math.sin(time * 5.1),
        this.preay.heading + Math.PI / 2,
        0.05 * Math.sin(time * 5.1 + 1.2),
      );
    });
    root.setEnabled(false);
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
