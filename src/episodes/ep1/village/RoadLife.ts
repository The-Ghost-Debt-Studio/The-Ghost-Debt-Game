import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import type { Scene } from "@babylonjs/core/scene";
import type { Game } from "@/core/Game";
import { wisp } from "../act1/FuneralRoom";
import { ep1AudioUrls } from "../audio/VillageAudio";
import type { VillageVoice } from "../audio/VillageVoice";
import { SHOPS } from "../data/shopHaunts";
import { MOTO_ENGINE, NOODLE } from "../data/villageHaunts";
import type { VillageLineId } from "../data/villageDialogue";

const SHOP_REMARKS: readonly (readonly [number, VillageLineId, string])[] = [
  [0, "E1-S0-NOODLE", "ep1.remark.shop0"],
  [1, "E1-S1-COFFEE", "ep1.remark.shop1"],
  [2, "E1-S2-MOTO", "ep1.remark.shop2"],
  [3, "E1-S3-GROCERY", "ep1.remark.shop3"],
  [4, "E1-S4-OUTPOST", "ep1.remark.shop4"],
  [6, "E1-S6-DENTIST", "ep1.remark.shop6"],
];

/**
 * Beat 1: the road. Every shop open and lit and nobody in any of them, everything left
 * as it was: the noodle stall's pot steaming on its stove, a cigarette burning down in a
 * tin ashtray on the table by the lamp, an engine on the moto shop's bench ticking as it
 * cools.
 */
export class RoadLife {
  private time = 0;
  private engine: StaticSound | null = null;
  private engineHeard = false;
  private readonly ember: StandardMaterial;
  private readonly steam: ParticleSystem;
  private readonly smoke: ParticleSystem;

  constructor(
    private readonly game: Game,
    private readonly voice: VillageVoice | null = null,
  ) {
    const scene = game.scene;
    const texture = wisp(scene);
    this.steam = this.vapour(scene, "road_noodle_steam", texture, NOODLE.pot, false);
    // The cigarette on the ashtray's rim, the ember at its tip, the smoke a thin thread.
    this.ember = new StandardMaterial("M_road_cigarette_ember", scene);
    this.ember.disableLighting = true;
    this.ember.emissiveColor = new Color3(1, 0.32, 0.08);
    const tip = this.cigarette(scene, this.ember);
    this.smoke = this.vapour(scene, "road_cigarette_smoke", texture, tip, true);
  }

  async load(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    const engine = await audio.load(ep1AudioUrls("sfx_ep1_village_engine_tick"));
    if (engine)
      this.engine = await audio.spatialSound("road_engine_tick", engine, "sfx", MOTO_ENGINE, {
        minDistance: 1.2,
        maxDistance: 16,
        volume: 0.55,
      });
  }

  update(dt: number): void {
    this.time += dt;
    const feet = this.game.player.feet;
    const near = feet.z > 34;
    this.steam.emitRate = near ? 11 : 0;
    this.smoke.emitRate = near ? 7 : 0;
    for (const ps of [this.steam, this.smoke]) {
      if (!near && ps.isStarted() && ps.getActiveCount() === 0) ps.stop();
      else if (near && !ps.isStarted()) ps.start();
    }
    // The ember breathes as a cigarette does left alone: a slow glow, now and then brighter.
    const breath = 0.72 + 0.18 * Math.sin(this.time * 1.7) + 0.1 * Math.sin(this.time * 4.3);
    this.ember.emissiveColor.set(breath, 0.24 * breath, 0.05 * breath);

    if (!this.engineHeard && Vector3.Distance(feet, MOTO_ENGINE) < 13) {
      this.engineHeard = true;
      this.engine?.play();
    }

    if (this.voice && near && !this.game.cutscene && !this.game.threatActive) {
      for (const [shopIdx, lineId, flag] of SHOP_REMARKS) {
        if (this.game.flags.get(flag, false)) continue;
        const s = SHOPS[shopIdx];
        if (!s) continue;
        if (Math.hypot(feet.x - s.x, feet.z - s.z) < 6.8) {
          this.game.flags.set(flag, true);
          void this.voice.say(lineId);
          break;
        }
      }
    }
  }

  /** A tin ashtray on the stall's table, a cigarette laid across its rim, burning down. */
  private cigarette(scene: Scene, ember: StandardMaterial): Vector3 {
    const at = NOODLE.ashtray;
    const tin = new PBRMaterial("M_road_ashtray_tin", scene);
    tin.albedoColor = new Color3(0.34, 0.33, 0.3);
    tin.metallic = 0.85;
    tin.roughness = 0.42;
    tin.maxSimultaneousLights = 8;
    const tray = CreateCylinder(
      "road_ashtray",
      { height: 0.018, diameterTop: 0.11, diameterBottom: 0.09, tessellation: 28 },
      scene,
    );
    tray.position.set(at.x, at.y + 0.009, at.z);
    tray.material = tin;
    const ashMaterial = new PBRMaterial("M_road_ash", scene);
    ashMaterial.albedoColor = new Color3(0.42, 0.4, 0.37);
    ashMaterial.roughness = 1;
    ashMaterial.maxSimultaneousLights = 8;
    const ash = CreateCylinder(
      "road_ashtray_ash",
      { height: 0.004, diameter: 0.07, tessellation: 20 },
      scene,
    );
    ash.position.set(at.x, at.y + 0.016, at.z);
    ash.material = ashMaterial;
    const paper = new PBRMaterial("M_road_cigarette_paper", scene);
    paper.albedoColor = new Color3(0.86, 0.84, 0.78);
    paper.roughness = 0.8;
    paper.maxSimultaneousLights = 8;
    const stick = CreateCylinder(
      "road_cigarette",
      { height: 0.062, diameter: 0.0078, tessellation: 12 },
      scene,
    );
    stick.material = paper;
    // Across the rim, the lit end out over the table, tipped down a little.
    stick.rotation.set(0, 0.6, Math.PI / 2 - 0.12);
    stick.position.set(at.x + 0.05, at.y + 0.022, at.z + 0.02);
    const tipAt = new Vector3(at.x + 0.081, at.y + 0.026, at.z + 0.039);
    const glow = CreateSphere("road_cigarette_ember", { diameter: 0.0082, segments: 8 }, scene);
    glow.position.copyFrom(tipAt);
    glow.scaling.set(1, 1, 0.6);
    glow.material = ember;
    for (const m of [tray, ash, stick, glow]) m.isPickable = false;
    return tipAt.add(new Vector3(0, 0.006, 0));
  }

  /** Steam off the pot, or a cigarette's thread of smoke. */
  private vapour(
    scene: Scene,
    name: string,
    texture: ParticleSystem["particleTexture"],
    at: Vector3,
    thin: boolean,
  ): ParticleSystem {
    const ps = new ParticleSystem(name, thin ? 70 : 90, scene);
    ps.particleTexture = texture;
    ps.emitter = at.clone();
    const r = thin ? 0.002 : 0.09;
    ps.minEmitBox.set(-r, 0, -r);
    ps.maxEmitBox.set(r, 0.01, r);
    ps.direction1 = new Vector3(-0.05, 1, -0.05);
    ps.direction2 = new Vector3(0.05, 1, 0.05);
    ps.minEmitPower = thin ? 0.05 : 0.12;
    ps.maxEmitPower = thin ? 0.09 : 0.22;
    ps.minLifeTime = thin ? 3.5 : 2.2;
    ps.maxLifeTime = thin ? 5.5 : 3.6;
    ps.addSizeGradient(0, thin ? 0.006 : 0.08);
    ps.addSizeGradient(0.4, thin ? 0.035 : 0.22);
    ps.addSizeGradient(1, thin ? 0.16 : 0.5);
    ps.minAngularSpeed = -0.6;
    ps.maxAngularSpeed = 0.6;
    ps.maxInitialRotation = Math.PI * 2;
    const c = thin ? [0.62, 0.62, 0.64] : [0.8, 0.8, 0.8];
    ps.addColorGradient(0, new Color4(c[0], c[1], c[2], 0));
    ps.addColorGradient(0.12, new Color4(c[0], c[1], c[2], thin ? 0.16 : 0.1));
    ps.addColorGradient(0.6, new Color4(c[0], c[1], c[2], thin ? 0.07 : 0.05));
    ps.addColorGradient(1, new Color4(c[0], c[1], c[2], 0));
    ps.addVelocityGradient(0, 1);
    ps.addVelocityGradient(0.5, 0.5);
    ps.addVelocityGradient(1, 0.2);
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.emitRate = 0;
    return ps;
  }
}
