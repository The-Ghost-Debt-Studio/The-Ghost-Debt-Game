import type { PointLight } from "@babylonjs/core/Lights/pointLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Game } from "@/core/Game";
import type { VillageLights } from "../act1/VillageLights";
import type { VillageAudio } from "../audio/VillageAudio";
import { housePath } from "../data/houseNavigation";
import {
  DREAD_BREAK,
  STANDOFF,
  STANDOFFS,
  STANDOFF_SCALE,
  STANDOFF_TIMES,
  WALK_CLIP,
  alongRoute,
  standoffFor,
  standoffMoment,
  stride,
  wrap,
  type Standoff,
} from "../data/neakTa";
import type { NeakTa } from "../entities/NeakTa";
import { PREAY_EYE_HEIGHT, type Preay } from "../entities/Preay";

/**
 * Stark, restrained silhouette lighting so Neak Ta & the Ghost NEVER look bright or flatly lit:
 * they remain nearly invisible in pitch darkness, then cut out briefly (~2.5s) in cold lightning rim.
 */
const EMBER = 7.2;
const RIM = 10.5;
const KEY = { dark: 0.18, storm: 5.2 } as const;
/** Drawn from the start, unseen, and never quite solid: one shader throughout (NeakTaShout). */
const UNSEEN = 0.004;
const SOLID = 0.999;
/** Any fainter than this and the last of her is drawn as a flare: she is simply gone. */
const FAINTEST = 0.17;
/** Sora sees her within this of the middle of her view (rad). */
const IN_VIEW = 0.5;

/** The ghost of the chase, as ActThreeEscape drives her: `form` stands at `root`. */
export interface Pursuer {
  readonly root: TransformNode;
  readonly form: Preay;
  readonly light: PointLight;
}

/**
 * The end of the last chase — pitched into oppressive darkness and driven primarily by directional
 * horror audio (Neak Ta's dread + heavy wet steps; the Ghost's rattle, startled recoil & flight).
 * Only a single stark ~2.5-second lightning flash reveals them in dark silhouette before total
 * pitch darkness swallows them back and Neak Ta's footsteps recede into the yard.
 */
export class LastStandoff {
  /** Seconds since Sora saw her; -1 until then. */
  private since = -1;
  private running = false;
  private waited = 0;
  private cue = 0;
  private sounded = false;
  private ghostRecoiled = false;
  private ghostFledSfx = false;
  private flashThunder = false;
  private told = false;
  private place: Standoff = STANDOFFS.west;
  private path: Vector3[] = [];
  private arrived = false;
  private walked = 0;
  private phase = 0;
  private yaw = 0;
  private readonly at = new Vector3();
  private readonly him = new Vector3();
  private readonly eye = new Vector3();
  private readonly facing = new Vector3();
  private readonly face = new Vector3();

  constructor(
    private readonly game: Game,
    private readonly lights: VillageLights,
    private readonly ghost: Pursuer,
    private readonly figure: NeakTa,
    private readonly groundAt: (x: number, z: number) => number,
    private readonly audio: VillageAudio | null,
    /** He has turned from her: Sora can speak. */
    private readonly onSafe: () => void,
  ) {
    // As she fades her highlights go with her, or the last of her is a white flare.
    for (const mesh of ghost.form.figure.meshes)
      if (mesh.material instanceof PBRMaterial) {
        mesh.material.useRadianceOverAlpha = false;
        mesh.material.useSpecularOverAlpha = false;
      }
  }

  get active(): boolean {
    return this.running;
  }

  /** `from` is where the ghost was when Sora reached the light. */
  begin(from: Vector3, trapdoorOpen: boolean): void {
    this.place = standoffFor(this.game.player.feet);
    const { her } = this.place;
    this.path = housePath(from, new Vector3(her.x, 0, her.z), trapdoorOpen ? [] : ["trapdoor"]);
    this.at.copyFrom(from);
    this.running = true;
    this.since = -1;
    this.waited = this.cue = this.walked = this.phase = 0;
    this.sounded =
      this.ghostRecoiled =
      this.ghostFledSfx =
      this.flashThunder =
      this.told =
      this.arrived =
        false;
    this.ghost.root.setEnabled(true);
    this.ghost.form.setPresence(0.35);
  }

  update(dt: number): void {
    if (!this.running || dt <= 0) return;
    const g = this.game;
    // The ritual, the books, a cutscene: the rest of it is not waited for.
    if (g.cutscene || g.flags.get("ep1.ritual.tokenPlaced", false)) {
      this.cancel();
      return;
    }
    this.eye.copyFrom(g.camera.globalPosition);
    if (!this.arrived) this.come(dt);
    else if (this.since < 0) this.wait(dt);
    else this.play(dt);
  }

  /** She comes on as far as the light's edge while darkness creeps in around the yard. */
  private come(dt: number): void {
    this.lights.standoffDarkness = Math.min(0.75, this.lights.standoffDarkness + dt * 1.4);
    let travel = dt * STANDOFF.speed;
    while (this.path.length && travel > 0) {
      const to = this.path[0].subtract(this.at);
      const left = to.length();
      if (left > 1e-4) this.facing.copyFrom(to).normalize();
      if (left > travel) {
        this.at.addInPlace(to.scaleInPlace(travel / left));
        travel = 0;
      } else {
        this.at.copyFrom(this.path.shift()!);
        travel -= left;
      }
    }
    this.arrived = this.path.length === 0;
    this.pose(dt, 0.4, this.eye);
  }

  /** Stands shrouded in the pitch dark, rattling and breathing, until Sora turns toward the sound. */
  private wait(dt: number): void {
    const g = this.game;
    this.waited += dt;
    this.lights.standoffDarkness = Math.min(0.92, this.lights.standoffDarkness + dt * 0.9);
    this.cue -= dt;
    if (this.cue <= 0) {
      this.cue = 1.9;
      this.audio?.play("ghostRattle", this.at, 1.15);
      this.audio?.play("preayBreath", this.at, 0.95);
    }
    this.towards(this.eye);
    // Keep her barely a faint dark silhouette in the gloom until the lightning flash hits
    this.pose(dt, 0.35, this.eye);
    const { him, her } = this.place;
    const bearing = (to: { x: number; z: number }) =>
      wrap(Math.atan2(to.x - this.eye.x, to.z - this.eye.z) - g.player.yaw);
    const off = bearing(her);
    const middle = off + wrap(bearing(him) - off) / 2;
    const busy = g.satchel.isOpen || !!g.sketchbook?.isOpen || g.inspecting;
    // Her eyes are her own: nothing turns them. With her back to it for long enough, it goes on.
    const anyway = this.waited > STANDOFF.unseen && !busy;
    if (!anyway && (Math.abs(middle) > IN_VIEW || this.waited < 0.35)) return;
    this.since = 0;
    this.him.set(him.x, this.groundAt(him.x, him.z), him.z);
    this.figure.place(this.him, her, STANDOFF_SCALE);
    this.yaw = Math.atan2(her.x - him.x, her.z - him.z);
    this.figure.fade(UNSEEN);
    this.figure.setEnabled(true);
    this.audio?.triggerVacuum(STANDOFF_TIMES.dim, 0.08);
    // Immediate eerie breath + heavy step in the dark before the flash breaks
    this.audio?.play("preayBreath", this.at, 1.05);
  }

  private play(dt: number): void {
    this.since += dt;
    const t = this.since;
    const at = STANDOFF_TIMES;
    const now = standoffMoment(t);
    this.lights.wick = now.wick;
    this.lights.standoffDarkness = Math.max(now.darkness, t < at.dark - 1 ? 0.96 : now.darkness);
    this.lights.storm.hold = now.storm;

    // 1. Neak Ta's dread swells out of the pitch dark right before the brief ~2.5s reveal
    if (!this.sounded && t >= at.hit - DREAD_BREAK) {
      this.sounded = true;
      this.audio?.play("neakTaDread", this.him, 1.0);
    }
    // 2. Sharp thunder crack + heavy bare arrival thud at the exact moment lightning silhouette-reveals them
    if (!this.flashThunder && t >= at.hit) {
      this.flashThunder = true;
      this.audio?.play("neakTaStep", this.him, 1.15);
      this.audio?.play("thunder", this.him.add(new Vector3(0, 12, 0)), 0.72, 0.92);
    }
    // 3. Ghost hears him beside her, snaps her head with a bone-cracking recoil gasp
    if (!this.ghostRecoiled && t >= at.sees) {
      this.ghostRecoiled = true;
      this.audio?.play("preayNeck", this.at, 1.1);
      this.audio?.play("ghostRattle", this.at, 1.05);
    }
    // 4. Ghost panics & flees backward into the pitch dark with an eerie rushing glide + wet mud scurry
    if (!this.ghostFledSfx && t >= at.backs) {
      this.ghostFledSfx = true;
      this.audio?.play("ghostGlide", this.at, 1.05);
      this.audio?.play("ghostApproachUnder", this.at, 0.85);
    }

    // Her: barely visible until flash reveals her turning to him and fleeing into the black
    const herVis = now.her * (0.22 + 0.78 * Math.min(1, now.storm * 1.4));
    if (now.her > FAINTEST && (t < at.hit || herVis > 0.08)) {
      this.face.set(this.him.x, this.him.y + 2, this.him.z);
      if (t >= at.backs) {
        const { back } = this.place;
        const dx = back.x - this.at.x;
        const dz = back.z - this.at.z;
        const left = Math.hypot(dx, dz);
        const pace = 2.6 * Math.min(1, (t - at.backs) / 0.45) * Math.min(1, left / 0.7);
        if (left > 0.05) {
          this.at.x += (dx / left) * pace * dt;
          this.at.z += (dz / left) * pace * dt;
        }
      }
      this.towards(t >= at.sees ? this.face : this.eye);
      this.pose(dt, Math.max(0.18, herVis), t >= at.sees ? this.face : this.eye);
    } else {
      this.ghost.root.setEnabled(false);
      this.ghost.light.intensity = 0;
    }

    // Him: revealed ONLY during the brief ~2.5s flash; once pitch darkness returns, ONLY his footsteps are heard!
    if (t >= at.looks && t < at.away) this.figure.watch(this.eye);
    else this.figure.unwatch();
    if (now.walk === 0 && t >= at.looks) {
      const left = wrap(Math.atan2(this.eye.x - this.him.x, this.eye.z - this.him.z) - this.yaw);
      const turn = Math.max(-1.1, Math.min(1.1, left * 1.6)) * Math.min(1, (t - at.looks) / 0.4);
      this.yaw += turn * dt;
      this.phase = stride(this.phase, dt * 0.8 * Math.abs(turn)).phase;
      this.figure.figure.root.rotation.y = this.yaw;
      this.figure.walk(Math.min(0.4, Math.abs(turn) * 0.5), this.phase);
    }
    if (now.walk > 0) {
      const { phase, strike } = stride(this.phase, dt * now.walk);
      this.phase = phase;
      this.walked += dt * now.walk * WALK_CLIP.speed * STANDOFF_SCALE;
      const on = alongRoute(this.place.leaves, this.walked);
      this.him.set(on.x, this.groundAt(on.x, on.z), on.z);
      this.yaw += wrap(on.heading - this.yaw) * (1 - Math.exp(-dt * 2.6));
      this.figure.position.copyFrom(this.him);
      this.figure.figure.root.rotation.y = this.yaw;
      this.figure.walk(now.walk, this.phase);
      // Heavy bare footsteps receding slowly through the dark mud after visual silhouette vanishes
      if (strike) this.audio?.play("neakTaStep", this.him, 1.05);
    }
    this.figure.update(dt);
    this.figure.fade(Math.min(SOLID, Math.max(UNSEEN, now.him)));
    this.figure.light(EMBER * now.storm, RIM * now.storm, this.eye, true);

    if (!this.told && t >= at.away) {
      this.told = true;
      this.onSafe();
    }
    const feet = this.game.player.feet;
    const near = Math.hypot(feet.x - this.him.x, feet.z - this.him.z) < STANDOFF.nearest;
    if (near && t > at.hit) this.lights.blackout(0.7);
    if (t >= at.dark || (near && t > at.hit)) this.cancel();
  }

  /** Puts her where she is now, looking at `at`. */
  private pose(dt: number, presence: number, at: Vector3): void {
    const { root, form, light } = this.ghost;
    if (this.arrived) this.at.y = this.groundAt(this.at.x, this.at.z);
    root.position.copyFrom(this.at);
    const afraid = this.since >= STANDOFF_TIMES.sees;
    form.setHorror(
      afraid
        ? { neckTilt: 0.12, hunch: 0.24, twitch: 0.22 }
        : { neckTilt: -0.24, hunch: 0.12, twitch: 0.3 },
    );
    form.watch(at);
    form.follow(dt, this.at, this.facing, false);
    form.setPresence(presence);
    light.position.set(
      this.at.x + (this.eye.x - this.at.x) * 0.2,
      this.at.y + PREAY_EYE_HEIGHT,
      this.at.z + (this.eye.z - this.at.z) * 0.2,
    );
    light.intensity = (KEY.dark + KEY.storm * this.lights.storm.level) * presence;
  }

  private towards(point: Vector3): void {
    this.facing.set(point.x - this.at.x, 0, point.z - this.at.z);
    if (this.facing.lengthSquared() > 1e-4) this.facing.normalize();
  }

  cancel(): void {
    if (!this.running) return;
    this.running = false;
    this.lights.wick = 1;
    this.lights.standoffDarkness = 0;
    this.lights.storm.hold = null;
    this.ghost.form.setPresence(1);
    this.ghost.root.setEnabled(false);
    this.ghost.light.intensity = 0;
    this.figure.setEnabled(false);
    this.figure.fade(1);
    if (!this.told) {
      this.told = true;
      this.onSafe();
    }
  }
}
