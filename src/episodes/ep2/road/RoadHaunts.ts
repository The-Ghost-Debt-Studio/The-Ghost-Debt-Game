import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { Game } from "@/core/Game";
import type { Area } from "@/core/areaLoader";
import { GhostRig } from "../GhostRig";
import type { PagodaLights } from "../PagodaLights";
import type { PagodaSoundscape } from "../PagodaSoundscape";
import { soundUrls } from "../audio/recordings";
import { ROAD } from "../data/scenes";
import { roadCenterX, roadPoint } from "./roadCurve";

export type RoadHauntId =
  | "lit_window"
  | "coffin_knock"
  | "abandoned_watcher"
  | "bridge_steps"
  | "bridge_lookback"
  | "corridor_stalk"
  | "tamarind_cross"
  | "key_pound"
  | "gate_watcher";

export interface HauntAnchors {
  open_coffin: Vector3;
  coffin_doorway: Vector3;
  incense_shop: Vector3;
  offering_shop: Vector3;
  lit_window: Vector3;
  dark_doorway: Vector3;
  under_house: Vector3;
  neakta_banyan: Vector3;
  minefield: Vector3;
  under_bridge: Vector3;
  road_south: Vector3;
  road_north: Vector3;
}

/** Horizontal dot product between player look direction and direction toward `target` (-1..1). */
export function lookingDot(
  feet: { x: number; z: number },
  yaw: number,
  target: { x: number; z: number },
): number {
  const dx = target.x - feet.x;
  const dz = target.z - feet.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-4) return 1;
  return (Math.sin(yaw) * dx + Math.cos(yaw) * dz) / d;
}

/** Heading (radians) turning a `+Z`-facing GhostRig at `from` to face `to`. */
function faceYaw(from: { x: number; z: number }, to: { x: number; z: number }): number {
  return Math.atan2(to.x - from.x, to.z - from.z);
}

/** Sound keys loaded from existing Ep1/Ep2 recorded horror SFX. */
const HAUNT_SFX = {
  knock: ["sfx_ep2_knock_1", "sfx_ep2_knock_2", "sfx_ep2_knock_3", "sfx_ep2_knock_4"],
  houseKnock: [
    "assets/ep1/audio/sfx_ep1_house_knock_1",
    "assets/ep1/audio/sfx_ep1_house_knock_2",
    "assets/ep1/audio/sfx_ep1_house_knock_3",
  ],
  scratch: ["sfx_ep2_scratch_1", "sfx_ep2_scratch_2", "sfx_ep2_scratch_3"],
  scuttle: ["sfx_ep2_scuttle_1"],
  splinter: ["sfx_ep2_splinter_1", "sfx_ep2_splinter_2", "sfx_ep2_splinter_3"],
  powerCut: ["assets/ep1/audio/sfx_ep1_power_cut_1", "assets/ep1/audio/sfx_ep1_power_cut_2"],
  mudStep: [
    "assets/ep1/audio/sfx_ep1_ghost_step_mud_1",
    "assets/ep1/audio/sfx_ep1_ghost_step_mud_2",
    "assets/ep1/audio/sfx_ep1_ghost_step_mud_3",
  ],
  underSteps: ["assets/ep1/audio/sfx_ep1_ghost_steps_under"],
  breath: ["assets/ep1/audio/sfx_ep1_preay_breath_1", "assets/ep1/audio/sfx_ep1_preay_breath_2"],
  rattle: ["assets/ep1/audio/sfx_ep1_preay_rattle"],
  pound: ["assets/ep1/audio/sfx_ep1_door_pound_1", "assets/ep1/audio/sfx_ep1_door_pound_2"],
  glide: ["assets/ep1/audio/sfx_ep1_ghost_glide"],
} as const;

type SfxKind = keyof typeof HAUNT_SFX;

interface FigureShow {
  from: Vector3;
  to: Vector3;
  t: number;
  duration: number;
  clip: "listen" | "walk" | "lurch";
  lookAtPlayer: boolean;
  neckTwitchAt: number;
  neckTwitched: boolean;
  fadeStart: number;
}

/**
 * Scene I's atmospheric Khmer horror director: brings the hamlet, Sok Heng's coffin shop,
 * the abandoned colonial house, the concrete bridge, the overhanging forest tunnel, Ta Saing's
 * shophouse, and the dark footpath to life with paced, non-spammy one-time scares.
 */
export class RoadHaunts {
  readonly done = new Set<RoadHauntId>();
  private readonly anchors: HauntAnchors;
  private readonly sfx = new Map<SfxKind, StaticSound[]>();
  private rig: GhostRig | null = null;
  private keyLight: PointLight | null = null;
  private rimLight: PointLight | null = null;
  private activeShow: FigureShow | null = null;
  private neckRoll = 0;

  /** Dynamic horror outputs read each frame by TempleRoad. */
  fear = 0;
  scare = 0;

  // Sub-state timers for multi-beat scares
  private windowKnocked = false;
  private coffinKnocked = false;
  private coffinScratchTimer = -1;
  private bridgeCrossedAt = -1;
  private stalkWalkTime = 0;
  private stalkStepCooldown = 0;
  private stalkFinished = false;
  private time = 0;

  constructor(
    private readonly game: Game,
    private readonly area: Area,
    private readonly lights: PagodaLights,
    private readonly sounds: PagodaSoundscape,
  ) {
    this.anchors = this.resolveAnchors();
  }

  private resolveAnchors(): HauntAnchors {
    const scene = this.game.scene;
    const find = (key: keyof typeof ROAD.haunts): Vector3 => {
      const node =
        scene.getTransformNodeByName(`haunt_${key}`) ?? scene.getMeshByName(`haunt_${key}`);
      if (node) {
        node.computeWorldMatrix(true);
        return node.getAbsolutePosition().clone();
      }
      const fb = ROAD.haunts[key];
      return new Vector3(fb.x, fb.y, fb.z);
    };
    return {
      open_coffin: find("open_coffin"),
      coffin_doorway: find("coffin_doorway"),
      incense_shop: find("incense_shop"),
      offering_shop: find("offering_shop"),
      lit_window: find("lit_window"),
      dark_doorway: find("dark_doorway"),
      under_house: find("under_house"),
      neakta_banyan: find("neakta_banyan"),
      minefield: find("minefield"),
      under_bridge: find("under_bridge"),
      road_south: find("road_south"),
      road_north: find("road_north"),
    };
  }

  async load(): Promise<void> {
    const scene = this.game.scene;
    // Load the shrouded dead rig (ep2_kmaoch.glb) darkened slightly so it melts into night fog.
    try {
      const asset = await GhostRig.load(scene, "ep2_kmaoch", {
        M_kmaoch_shroud: new Color3(0.55, 0.56, 0.52),
        M_kmaoch_skin: new Color3(0.45, 0.44, 0.4),
      });
      this.rig = new GhostRig(asset, "road_haunt_kmaoch");
      this.rig.root.setEnabled(false);

      // Dedicated cold moonlight rim/key lights restricted ONLY to the rig meshes (zero recompile cost).
      this.keyLight = new PointLight("road_haunt_key", Vector3.Zero(), scene);
      this.keyLight.diffuse = new Color3(0.62, 0.76, 0.96);
      this.keyLight.intensity = 0;
      this.keyLight.range = 6;
      this.keyLight.includedOnlyMeshes = [...this.rig.meshes];

      this.rimLight = new PointLight("road_haunt_rim", Vector3.Zero(), scene);
      this.rimLight.diffuse = new Color3(0.42, 0.58, 0.88);
      this.rimLight.intensity = 0;
      this.rimLight.range = 5;
      this.rimLight.includedOnlyMeshes = [...this.rig.meshes];

      scene.onAfterAnimationsObservable.add(() => {
        if (!this.rig?.root.isEnabled() || Math.abs(this.neckRoll) < 0.01) return;
        this.rig.turn("head", "forward", this.neckRoll);
      });
    } catch (err) {
      if (import.meta.env.DEV) console.warn("[RoadHaunts] failed to load ep2_kmaoch:", err);
    }

    const audio = this.game.audio;
    if (!audio) return;
    await Promise.all(
      (Object.keys(HAUNT_SFX) as SfxKind[]).map(async (kind) => {
        const list: StaticSound[] = [];
        for (const stem of HAUNT_SFX[kind]) {
          const buf = await audio.load(soundUrls(stem));
          if (!buf) continue;
          const sound = await audio.spatialSound(
            `road_haunt_${kind}_${list.length}`,
            buf,
            kind === "breath" || kind === "rattle" || kind === "glide" ? "threat" : "sfx",
            Vector3.Zero(),
            { minDistance: 2.2, maxDistance: 36 },
          );
          list.push(sound);
        }
        this.sfx.set(kind, list);
      }),
    );
  }

  /** Briefly enables the apparition off-camera during scene warmup to precompile its skinning shader. */
  prepareWarm(on: boolean): void {
    if (!this.rig) return;
    if (on) {
      this.rig.root.position.set(0, -12, 0);
      this.rig.root.setEnabled(true);
      this.rig.start("listen", 1, true);
    } else if (!this.activeShow) {
      this.rig.root.setEnabled(false);
    }
  }

  private play(kind: SfxKind, at: Vector3, volume = 0.72, waitTime = 0, rate = 1): void {
    const list = this.sfx.get(kind);
    if (!list?.length) return;
    const sound = list[Math.floor(Math.random() * list.length)];
    sound.spatial.position = at.clone();
    sound.volume = volume;
    sound.playbackRate = rate * (0.94 + Math.random() * 0.12);
    sound.play(waitTime > 0 ? { waitTime } : undefined);
  }

  private showFigure(opts: Omit<FigureShow, "t" | "neckTwitched">): void {
    if (!this.rig) return;
    this.activeShow = { ...opts, t: 0, neckTwitched: false };
    this.neckRoll = 0;
    this.rig.root.position.copyFrom(opts.from);
    this.rig.root.setEnabled(true);
    this.rig.start(opts.clip, opts.clip === "walk" ? 1.15 : 1.0, true);
  }

  private hideFigure(): void {
    this.activeShow = null;
    this.neckRoll = 0;
    if (this.rig) this.rig.root.setEnabled(false);
    if (this.keyLight) this.keyLight.intensity = 0;
    if (this.rimLight) this.rimLight.intensity = 0;
  }

  /** Kills the warm light inside the west colonial stilt house's upstairs shuttered window. */
  private killUpstairsWindowLight(): void {
    const w = this.anchors.lit_window;
    for (const light of this.lights.flames) {
      if (Vector3.Distance(light.position, w) < 4.5) {
        (light.metadata as { base: number }).base = 0;
        light.intensity = 0;
      }
    }
    for (const mat of this.area.container.materials) {
      if (mat instanceof PBRMaterial && /window_glow|lit_window|homew.*glow/i.test(mat.name)) {
        mat.emissiveColor.set(0, 0, 0);
        mat.emissiveIntensity = 0;
      }
    }
  }

  /** Called by TempleRoad the instant Sora takes Ta Saing's back-gate key upstairs. */
  onKeyTaken(): void {
    if (this.done.has("key_pound")) return;
    this.done.add("key_pound");
    const doorBelow = new Vector3(-7.4, 1.5, -0.4);
    this.play("pound", doorBelow, 0.88, 0.18, 0.96);
    this.play("knock", doorBelow, 0.76, 1.05, 0.88);
    this.play("splinter", new Vector3(-11.2, 2.5, -2.0), 0.55, 1.85, 0.9);
    this.sounds.unease();
    this.scare = Math.max(this.scare, 0.88);
    this.fear = Math.max(this.fear, 0.72);
  }

  update(dt: number, feet: Vector3, yaw: number, speed: number): void {
    this.time += dt;
    this.scare = Math.max(0, this.scare - dt * 0.65);
    this.fear = Math.max(0, this.fear - dt * 0.24);

    // Update active apparition appearance
    if (this.activeShow && this.rig) {
      const s = this.activeShow;
      s.t += dt;
      const u = Math.min(1, s.t / s.duration);
      // Smooth glide between `from` and `to`
      const smoothU = u * u * (3 - 2 * u);
      Vector3.LerpToRef(s.from, s.to, smoothU, this.rig.root.position);
      this.rig.root.rotationQuaternion = null;
      this.rig.root.rotation.y = s.lookAtPlayer
        ? faceYaw(this.rig.root.position, feet)
        : faceYaw(s.from, s.to);

      if (!s.neckTwitched && s.neckTwitchAt > 0 && s.t >= s.neckTwitchAt) {
        s.neckTwitched = true;
        this.sounds.crack(this.rig.root.position.add(new Vector3(0, 1.5, 0)));
      }
      if (s.neckTwitched) {
        const nt = s.t - s.neckTwitchAt;
        this.neckRoll = 0.68 * Math.min(1, nt / 0.14);
      }

      // Fade moonlight rim down at the tail before vanishing
      const fade =
        s.t > s.fadeStart ? Math.max(0, 1 - (s.t - s.fadeStart) / (s.duration - s.fadeStart)) : 1;
      const p = this.rig.root.position;
      if (this.keyLight) {
        this.keyLight.position.set(
          p.x + Math.sin(yaw) * -0.9,
          p.y + 1.55,
          p.z + Math.cos(yaw) * -0.9,
        );
        this.keyLight.intensity = 1.65 * fade;
      }
      if (this.rimLight) {
        this.rimLight.position.set(p.x, p.y + 2.2, p.z);
        this.rimLight.intensity = 1.15 * fade;
      }

      if (s.t >= s.duration) {
        this.sounds.vanish(p.add(new Vector3(0, 1.3, 0)));
        this.hideFigure();
      }
    }

    // --------------------------------------------------- 1. West Stilt House upstairs window
    if (!this.done.has("lit_window")) {
      const win = this.anchors.lit_window;
      const d = Math.hypot(feet.x - win.x, feet.z - win.z);
      if (!this.windowKnocked && d < 17) {
        this.windowKnocked = true;
        this.play("houseKnock", win, 0.72, 0.0, 0.92);
        this.play("splinter", win, 0.35, 0.9, 0.85);
      }
      if (this.windowKnocked && d < 15 && lookingDot(feet, yaw, win) > 0.52) {
        this.done.add("lit_window");
        this.play("powerCut", win, 0.8, 0.0, 1.0);
        this.killUpstairsWindowLight();
        this.sounds.unease();
        this.fear = Math.max(this.fear, 0.38);
      }
    }

    // --------------------------------------------------- 2. Sok Heng's Khmer Coffin Shop
    if (!this.done.has("coffin_knock")) {
      const cof = this.anchors.open_coffin;
      const d = Math.hypot(feet.x - cof.x, feet.z - cof.z);
      if (!this.coffinKnocked && d < 12.5) {
        this.coffinKnocked = true;
        // Three slow heavy knocks from inside the ajar Khmer coffin
        this.play("knock", cof, 0.86, 0.0, 0.82);
        this.play("knock", cof, 0.84, 0.65, 0.8);
        this.play("knock", cof, 0.9, 1.32, 0.78);
        this.coffinScratchTimer = 2.05;
        this.fear = Math.max(this.fear, 0.42);
      }
      if (this.coffinScratchTimer > 0) {
        this.coffinScratchTimer -= dt;
        if (this.coffinScratchTimer <= 0) {
          this.play("scratch", cof, 0.72, 0.0, 0.88);
        }
      }
      if (this.coffinKnocked && d < 8.5 && lookingDot(feet, yaw, cof) > 0.45) {
        this.done.add("coffin_knock");
        this.play("breath", cof, 0.85, 0.0, 0.9);
        this.play("rattle", cof, 0.55, 0.25, 0.95);
        this.sounds.unease();
        this.scare = Math.max(this.scare, 0.82);
        this.fear = Math.max(this.fear, 0.62);
      }
    }

    // --------------------------------------------------- 3. Abandoned East Stilt House doorway watcher
    if (!this.done.has("abandoned_watcher") && !this.activeShow) {
      const door = this.anchors.dark_doorway;
      const d = Math.hypot(feet.x - door.x, feet.z - door.z);
      if (d < 16.5 && d > 4.5 && lookingDot(feet, yaw, door) > 0.44) {
        this.done.add("abandoned_watcher");
        // Stands motionless in the torn-net doorway, tilts head, then slides back into shadow
        const startPos = new Vector3(door.x, door.y - 1.0, door.z);
        const retreatPos = new Vector3(door.x + 1.8, door.y - 1.0, door.z);
        this.showFigure({
          from: startPos,
          to: retreatPos,
          duration: 2.2,
          clip: "listen",
          lookAtPlayer: true,
          neckTwitchAt: 0.75,
          fadeStart: 1.5,
        });
        this.play("underSteps", this.anchors.under_house, 0.55, 0.15, 0.9);
        this.sounds.unease();
        this.scare = Math.max(this.scare, 0.65);
        this.fear = Math.max(this.fear, 0.58);
      }
    }

    // --------------------------------------------------- 4. Concrete Bridge: splash underneath + lookback mist watcher
    if (
      !this.done.has("bridge_steps") &&
      feet.z > 35.5 &&
      feet.z < 43.2 &&
      Math.abs(feet.x) < 4.5
    ) {
      this.done.add("bridge_steps");
      this.bridgeCrossedAt = this.time;
      const under = this.anchors.under_bridge;
      this.play("mudStep", under, 0.9, 0.0, 0.86);
      this.play("mudStep", under.add(new Vector3(0.4, 0, -0.8)), 0.84, 0.46, 0.84);
      this.play("mudStep", under.add(new Vector3(-0.3, 0, -1.6)), 0.78, 0.92, 0.82);
      this.sounds.unease();
      this.scare = Math.max(this.scare, 0.76);
      this.fear = Math.max(this.fear, 0.55);
    }

    if (
      this.done.has("bridge_steps") &&
      !this.done.has("bridge_lookback") &&
      !this.activeShow &&
      this.bridgeCrossedAt > 0 &&
      this.time - this.bridgeCrossedAt > 1.2 &&
      this.time - this.bridgeCrossedAt < 14 &&
      Math.cos(yaw) > 0.35 // Sora turns back south toward the hamlet
    ) {
      this.done.add("bridge_lookback");
      const spotZ = feet.z + 15.5;
      const spotX = roadCenterX(spotZ);
      const pos = new Vector3(spotX, 0.38, spotZ);
      this.showFigure({
        from: pos,
        to: pos.add(new Vector3(-2.6, 0, 1.2)),
        duration: 1.7,
        clip: "listen",
        lookAtPlayer: true,
        neckTwitchAt: 0.45,
        fadeStart: 1.05,
      });
      this.play("glide", pos, 0.65, 0.1, 0.92);
      this.scare = Math.max(this.scare, 0.6);
      this.fear = Math.max(this.fear, 0.52);
    }

    // --------------------------------------------------- 5. Overhanging Forest Corridor stalking footsteps
    if (
      !this.stalkFinished &&
      feet.z > 6.5 &&
      feet.z < 31.5 &&
      Math.abs(feet.x - roadCenterX(feet.z)) < 5.5
    ) {
      if (speed > 0.35) {
        this.stalkWalkTime += dt;
        this.stalkStepCooldown -= dt;
        if (this.stalkWalkTime > 1.1 && this.stalkStepCooldown <= 0) {
          this.stalkStepCooldown = 0.62 + Math.random() * 0.22;
          const behind = new Vector3(
            feet.x - Math.sin(yaw) * 3.8 + (Math.random() - 0.5) * 0.6,
            0.32,
            feet.z - Math.cos(yaw) * 3.8 + (Math.random() - 0.5) * 0.6,
          );
          this.play("mudStep", behind, 0.68, 0.0, 0.88);
          this.fear = Math.max(this.fear, 0.34);
        }
        if (this.stalkWalkTime > 5.2 && !this.done.has("corridor_stalk")) {
          this.done.add("corridor_stalk");
          this.stalkFinished = true;
          const shoulder = new Vector3(
            feet.x - Math.sin(yaw) * 2.4,
            1.35,
            feet.z - Math.cos(yaw) * 2.4,
          );
          this.sounds.behind(shoulder);
          this.play("breath", shoulder, 0.72, 0.35, 0.95);
          this.scare = Math.max(this.scare, 0.68);
          this.fear = Math.max(this.fear, 0.56);
        }
      } else {
        // Stops dead the exact moment Sora stops walking!
        this.stalkStepCooldown = Math.max(this.stalkStepCooldown, 0.45);
      }
    }

    // --------------------------------------------------- 6. Crossing past the fallen tamarind
    if (
      !this.done.has("tamarind_cross") &&
      !this.activeShow &&
      feet.z < -2.2 &&
      feet.z > -12.0 &&
      Math.abs(feet.x) < 6.5 &&
      Math.cos(yaw) < -0.35 // Looking north past the fallen tree
    ) {
      this.done.add("tamarind_cross");
      const crossZ = -15.5;
      const fromPt = roadPoint(crossZ, 3.6);
      const toPt = roadPoint(crossZ - 1.5, -5.8);
      this.showFigure({
        from: new Vector3(fromPt.x, 0.36, fromPt.z),
        to: new Vector3(toPt.x, 0.32, toPt.z),
        duration: 1.55,
        clip: "walk",
        lookAtPlayer: false,
        neckTwitchAt: -1,
        fadeStart: 1.05,
      });
      this.play("glide", new Vector3(fromPt.x, 1.3, fromPt.z), 0.74, 0.0, 0.95);
      this.play("scuttle", new Vector3(toPt.x, 0.4, toPt.z), 0.72, 0.95, 1.0);
      this.sounds.unease();
      this.scare = Math.max(this.scare, 0.62);
      this.fear = Math.max(this.fear, 0.5);
    }

    // --------------------------------------------------- 7. Forest footpath to back gate
    if (
      !this.done.has("gate_watcher") &&
      !this.activeShow &&
      feet.x < -12.5 &&
      feet.z < -15.5 &&
      feet.z > -32.0
    ) {
      const watchPos = new Vector3(-22.8, 0.05, -29.8);
      if (lookingDot(feet, yaw, watchPos) > 0.35) {
        this.done.add("gate_watcher");
        this.play("scuttle", new Vector3(feet.x - 4.2, 0.2, feet.z - 2.5), 0.74, 0.0, 0.94);
        this.showFigure({
          from: watchPos,
          to: new Vector3(-25.8, 0.02, -30.6),
          duration: 1.85,
          clip: "listen",
          lookAtPlayer: true,
          neckTwitchAt: 0.55,
          fadeStart: 1.15,
        });
        this.sounds.unease();
        this.scare = Math.max(this.scare, 0.7);
        this.fear = Math.max(this.fear, 0.64);
      }
    }
  }

  dispose(): void {
    this.hideFigure();
    this.keyLight?.dispose();
    this.rimLight?.dispose();
  }
}
