import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import {
  KRASUE_BARN_AMBUSH,
  KRASUE_PADDY_PATHS,
  KRASUE_PATH_BLOCKADE,
  KRASUE_ROOFTOP_PATHS,
  exposedToPaddies,
  rooftopOverheadAnchor,
  type KrasueObstacleMode,
  type PaddyFlightPath,
  type RooftopSide,
} from "../data/krasue";
import { KrasueFeast, STUPA_FEAST, type FeastSense } from "./KrasueFeast";
import { KrasueHunt } from "./KrasueHunt";
import { SHRINE_WARD } from "../data/shrineRite";

export {
  KRASUE_CATCH_RANGE,
  KRASUE_HUNT_HIDE_SECONDS,
  KRASUE_HUNT_MAX_SECONDS,
} from "./KrasueHunt";

export type KrasueState =
  "dormant" | "drifting" | "alert" | "approaching" | "pass" | "hunting" | "caught" | "retreating";

/** Quiet intervals (s) between autonomous appearances outdoors in Krasue territory. */
export const KRASUE_DORMANT_MIN = 36;
export const KRASUE_DORMANT_MAX = 62;
/** Seconds of quiet monsoon tension once Sora steps out into the open rice paddies. */
export const KRASUE_FIRST_WAIT = 14;
/** Range (m) within which an open kerosene lamp or close gaze disturbs the Krasue. */
export const KRASUE_DISTURB_RANGE = 34;
/** Distance (m) at which an unchecked red-glowing Krasue sweeps past and snuffs Sora's lamp. */
export const KRASUE_PASS_RANGE = 4.4;

/** Somewhere she can fly: not through a house. */
const openSky = (x: number, z: number) => exposedToPaddies({ x, y: 0, z });

/** Away from the stupas, over the trees behind the garden. */
const STUPA_PATH: PaddyFlightPath = {
  id: "stupa_feast",
  baseRedness: 0,
  waypoints: [STUPA_FEAST.feeds, STUPA_FEAST.peers, STUPA_FEAST.exit],
};

/** Evaluates a smooth Catmull-Rom curve across `pts` at segment `seg` and fraction `u` (0..1). */
function catmullRom(pts: readonly Vector3[], seg: number, u: number, out: Vector3): void {
  const n = pts.length;
  const p0 = pts[Math.max(0, seg - 1)];
  const p1 = pts[Math.max(0, Math.min(n - 1, seg))];
  const p2 = pts[Math.max(0, Math.min(n - 1, seg + 1))];
  const p3 = pts[Math.max(0, Math.min(n - 1, seg + 2))];
  const u2 = u * u;
  const u3 = u2 * u;
  out.x =
    0.5 *
    (2 * p1.x +
      (-p0.x + p2.x) * u +
      (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * u2 +
      (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * u3);
  out.y =
    0.5 *
    (2 * p1.y +
      (-p0.y + p2.y) * u +
      (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * u2 +
      (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * u3);
  out.z =
    0.5 *
    (2 * p1.z +
      (-p0.z + p2.z) * u +
      (2 * p0.z - 5 * p1.z + 4 * p2.z - p3.z) * u2 +
      (-p0.z + 3 * p1.z - 3 * p2.z + p3.z) * u3);
}

/**
 * Pure state machine for Episode 1's Rice-Field Krasue (អាប).
 *
 * - **Green Light (`redness = 0`, `drifting`):** Glides smoothly along curved Catmull-Rom flight
 *   paths over the flooded paddies — non-hostile atmospheric horror unless provoked.
 * - **Red Light (`redness -> 1`, `alert` → `approaching` → `pass`):** Keeping an open kerosene
 *   lamp exposed nearby (or staring straight at her up close) agitates her. Her glowing organs
 *   shift smoothly from emerald-green to deep blood-red as she hovers and locks onto Sora.
 *   Extinguishing the lamp (`F`) or taking shelter calms her back toward green and she drifts
 *   gracefully away; ignoring the red warning triggers a swift banking attack pass that shrieks
 *   and snuffs Sora's lantern.
 */
export class KrasueBrain {
  state: KrasueState = "dormant";
  path: PaddyFlightPath = KRASUE_PADDY_PATHS[0];
  readonly position = new Vector3(38, 4.5, 36);
  readonly direction = new Vector3(-1, 0, -0.3);
  elapsed = 0;
  /** 0 = emerald-green calm drift (no attack), 1 = deep blood-red alerted/attacking. */
  redness = 0;
  /** 0–1 agitation driven by Sora's open lamp and direct gaze while exposed. */
  agitation = 0;
  /** Incremented each time it shifts into blood-red alert (triggers scary alert audio). */
  alerts = 0;
  /** Incremented each time a red close pass strikes Sora (snuffs lamp + shriek). */
  passes = 0;
  /** Incremented each time a blood-red lethal pursuit locks onto Sora outdoors. */
  hunts = 0;
  /** Incremented each time the hunting Krasue catches an exposed player. */
  catches = 0;
  /** Incremented each time Sora breaks a red hunt by reaching shelter or hiding in the dark. */
  escapes = 0;
  /** Incremented each time thorny bamboo (`បន្លាឫស្សី`) repels the Krasue from a crossing or doorway. */
  repels = 0;
  /** Incremented each time a new rice-field appearance starts. */
  sightings = 0;
  /** True while flying a rooftop/attic gable lookout sighting where Sora must close the lamp & crouch to hide. */
  rooftopMode = false;
  rooftopSide: RooftopSide = "south";
  /** Active haunted obstacle mode (`"none"` for standard paddy/rooftop patrols). */
  obstacleMode: KrasueObstacleMode = "none";
  /** True once Sora has answered the old forest shrine: softens outdoor Krasue aggression. */
  shrineWarded = false;

  /** The chase, while `hunting`. */
  readonly hunt = new KrasueHunt();
  /** What she does at the stupas, while `feasting`. */
  readonly feast = new KrasueFeast();
  /** The way Sora faces; the encounter keeps it. She comes at her from in front of it. */
  readonly facing = new Vector3(0, 0, 1);

  private stateAge = 0;
  private waitRemaining = KRASUE_FIRST_WAIT;
  private pathIndex = 0;
  private splineSeg = 0;
  private splineU = 0;
  private speed = 2.4;
  private hideProgress = 0;
  private hasPrevEye = false;
  /** Sora's, evened out over a few frames (m/s). */
  private playerSpeed = 0;
  private readonly prevEye = new Vector3();
  private readonly passTarget = new Vector3();
  private readonly curveGoal = new Vector3();
  private readonly windowPeerGoal = new Vector3();

  get hidden(): boolean {
    return this.state === "dormant";
  }

  /** Taken up with Sora, or still on her way from her: no one else shows herself meanwhile. */
  get engaged(): boolean {
    return (
      this.active || this.obstacleMode !== "none" || this.rooftopMode || this.state === "retreating"
    );
  }

  get active(): boolean {
    return (
      this.state === "alert" ||
      this.state === "approaching" ||
      this.state === "pass" ||
      this.state === "hunting"
    );
  }

  get hunting(): boolean {
    return this.state === "hunting";
  }

  /** At the dead's food, behind the stupas. */
  get feasting(): boolean {
    return this.obstacleMode === "stupaFeast" && this.state === "drifting";
  }

  /** Gone into the dark in the middle of a hunt: not to be drawn, nor heard. */
  get unseen(): boolean {
    return this.hunting && this.hunt.unseen;
  }

  /** Starts an immediate blood-red outdoor pursuit from `from` (or current position). */
  startHunt(from?: Vector3): void {
    if (from) this.position.copyFrom(from);
    this.obstacleMode = "none";
    this.rooftopMode = false;
    this.redness = 1;
    this.agitation = 1;
    this.hideProgress = 0;
    this.hunt.begin();
    this.hunts++;
    this.setState("hunting");
  }

  /** Forces an immediate rice-field appearance along `index` (story milestone or QA). */
  summon(pathIndex?: number): void {
    const idx =
      pathIndex !== undefined
        ? ((pathIndex % KRASUE_PADDY_PATHS.length) + KRASUE_PADDY_PATHS.length) %
          KRASUE_PADDY_PATHS.length
        : this.pathIndex++ % KRASUE_PADDY_PATHS.length;
    this.rooftopMode = false;
    this.obstacleMode = "none";
    this.path = KRASUE_PADDY_PATHS[idx];
    this.splineSeg = 0;
    this.splineU = 0;
    this.position.copyFrom(this.path.waypoints[0]);
    if (this.path.waypoints.length > 1) {
      this.direction
        .copyFrom(this.path.waypoints[1])
        .subtractInPlace(this.path.waypoints[0])
        .normalize();
    }
    // Always begins calm & emerald-green (no attack until disturbed)
    this.redness = this.path.baseRedness;
    this.agitation = 0;
    this.hideProgress = 0;
    this.speed = 2.4;
    this.sightings++;
    this.setState("drifting");
  }

  /** Forces an immediate attic roof-rafter flyby where Sora sees the Krasue through the rafters and must close her lamp & crouch to hide. */
  summonRooftop(side: RooftopSide = "south"): void {
    this.rooftopMode = true;
    this.obstacleMode = "none";
    this.rooftopSide = side;
    this.path = KRASUE_ROOFTOP_PATHS[side];
    this.splineSeg = 0;
    this.splineU = 0;
    this.position.copyFrom(this.path.waypoints[0]);
    if (this.path.waypoints.length > 1) {
      this.direction
        .copyFrom(this.path.waypoints[1])
        .subtractInPlace(this.path.waypoints[0])
        .normalize();
    }
    this.redness = 0;
    this.agitation = 0;
    this.hideProgress = 0;
    this.speed = 1.9;
    this.sightings++;
    this.setState("drifting");
  }

  /** Obstacle #1: Low-hovering Krasue blocking the narrow west crossing path until bypassed in dark stealth or repelled with thorny bamboo. */
  summonPathBlockade(): void {
    this.rooftopMode = false;
    this.obstacleMode = "pathBlockade";
    this.path = KRASUE_PATH_BLOCKADE.path;
    this.splineSeg = 0;
    this.splineU = 0;
    this.position.copyFrom(this.path.waypoints[0]);
    if (this.path.waypoints.length > 1) {
      this.direction
        .copyFrom(this.path.waypoints[1])
        .subtractInPlace(this.path.waypoints[0])
        .normalize();
    }
    this.redness = 0;
    this.agitation = 0;
    this.hideProgress = 0;
    this.speed = 1.55;
    this.sightings++;
    this.setState("drifting");
  }

  /** Obstacle #2: Krasue drops directly outside the West Barn's open doorway right after Sora opens a barn jar. */
  summonBarnAmbush(): void {
    this.rooftopMode = false;
    this.obstacleMode = "barnAmbush";
    this.path = KRASUE_BARN_AMBUSH.path;
    this.splineSeg = 0;
    this.splineU = 0;
    this.position.copyFrom(KRASUE_BARN_AMBUSH.doorAnchor);
    this.direction.set(-1, 0, 0);
    this.redness = 0.25;
    this.agitation = 0.2;
    this.hideProgress = 0;
    this.speed = 1.35;
    this.sightings++;
    this.setState("drifting");
  }

  /** Behind the stupas, at what was left there for the dead. */
  summonFeast(): void {
    this.rooftopMode = false;
    this.obstacleMode = "stupaFeast";
    this.path = STUPA_PATH;
    this.feast.begin(this.position, this.direction);
    this.redness = 0;
    this.agitation = 0;
    this.hideProgress = 0;
    this.speed = 1.2;
    this.sightings++;
    this.setState("drifting");
  }

  /** The night at the stupas, frame by frame: what it comes to, she becomes. */
  private feed(dt: number, sense: FeastSense): void {
    this.redness += (0 - this.redness) * Math.min(1, dt * 3);
    const end = this.feast.step(dt, sense, this.position, this.direction);
    if (end === "on") return;
    if (end === "left") {
      // Nobody was there to see it: it was only a light.
      if (this.feast.secret) this.goDormant();
      else this.beginRetreat();
      return;
    }
    if (end === "passed") {
      this.escapes++;
      this.beginRetreat();
      return;
    }
    this.obstacleMode = "none";
    if (end === "chased") {
      this.startHunt();
      return;
    }
    this.agitation = 1;
    this.alerts++;
    this.setState("alert");
  }

  /** Folklore counter: thorny bamboo (`បន្លាឫស្សី`) planted across a path or threshold forces an immediate crimson recoil & retreat. */
  repelWithThorns(): boolean {
    if (this.hidden || this.state === "caught") return false;
    this.redness = 1;
    this.agitation = 0;
    this.hideProgress = 0;
    this.repels++;
    this.speed = 5.4;
    this.setState("retreating");
    return true;
  }

  update(
    dt: number,
    playerEye: Vector3,
    playerLookingAtKrasue: boolean,
    lampOpen: boolean,
    playerExposed: boolean,
    playerHiddenInDark = false,
  ): void {
    // The same longest frame as Sora's own steps (PlayerController): with a longer one she gained on
    // Sora whenever the frame rate fell below 30.
    dt = Math.max(0, Math.min(dt, 1 / 30));
    this.elapsed += dt;
    this.stateAge += dt;

    let playerMoving = false;
    if (this.hasPrevEye && dt > 1e-4) {
      const horizSpeed =
        Math.hypot(playerEye.x - this.prevEye.x, playerEye.z - this.prevEye.z) / dt;
      playerMoving = horizSpeed > 0.55;
      this.playerSpeed += (horizSpeed - this.playerSpeed) * Math.min(1, dt * 14);
    } else this.playerSpeed = 0;
    this.prevEye.copyFrom(playerEye);
    this.hasPrevEye = true;

    if (this.state === "caught") return;

    if (this.state === "dormant") {
      // Only build toward a sighting when Sora is actually outdoors in Krasue territory
      if (playerExposed) this.waitRemaining -= dt;
      if (this.waitRemaining <= 0) this.summon();
      return;
    }

    if (this.feasting) {
      this.feed(dt, {
        eye: playerEye,
        speed: this.playerSpeed,
        looking: playerLookingAtKrasue,
        lampOpen,
        crouched: playerHiddenInDark,
      });
      return;
    }

    const dist = Vector3.Distance(this.position, playerEye);
    const isPathBlockade = this.obstacleMode === "pathBlockade";
    const isBarnAmbush = this.obstacleMode === "barnAmbush";
    const rooftopDisturbed =
      this.rooftopMode && playerExposed && dist < 26 && (lampOpen || !playerHiddenInDark);
    const pathBlockadeDisturbed =
      isPathBlockade && playerExposed && dist < 13.5 && (lampOpen || !playerHiddenInDark);
    const barnAmbushDisturbed =
      isBarnAmbush && playerExposed && dist < 11.5 && (lampOpen || !playerHiddenInDark);
    const disturbed = this.rooftopMode
      ? rooftopDisturbed
      : isPathBlockade
        ? pathBlockadeDisturbed
        : isBarnAmbush
          ? barnAmbushDisturbed
          : playerExposed &&
            dist < KRASUE_DISTURB_RANGE &&
            ((lampOpen && (playerLookingAtKrasue || dist < 21)) ||
              (playerLookingAtKrasue && dist < 17));

    if (this.state === "drifting") {
      if (isBarnAmbush) {
        // Hovers right outside the West Barn open doorway, swaying across the threshold & peering in!
        const anchor = KRASUE_BARN_AMBUSH.doorAnchor;
        this.windowPeerGoal.set(
          anchor.x + Math.cos(this.elapsed * 0.9) * 0.16,
          anchor.y + Math.sin(this.elapsed * 1.4) * 0.14,
          anchor.z + Math.sin(this.elapsed * 0.85) * 0.72,
        );
        this.flyTo(this.windowPeerGoal, dt * 1.95);
        const toSora = playerEye.subtract(this.position);
        if (toSora.lengthSquared() > 1e-4) this.direction.copyFrom(toSora).normalize();

        if (!playerExposed && dist > 15) {
          this.beginRetreat();
          return;
        }
        if (!lampOpen && playerHiddenInDark) {
          // Sora doused her lamp & crouched low in the dark barn shadows -> Krasue cools down & drifts off!
          this.hideProgress += dt;
          this.agitation = Math.max(0, this.agitation - dt * 0.45);
          this.redness += (0.08 - this.redness) * Math.min(1, dt * 2.2);
          if (this.hideProgress >= 2.6) {
            this.escapes++;
            this.beginRetreat();
            return;
          }
          return;
        }
        this.hideProgress = Math.max(0, this.hideProgress - dt * 1.2);
        if (disturbed) {
          this.agitation = Math.min(1, this.agitation + dt * (lampOpen ? 0.46 : 0.26));
        } else {
          this.agitation = Math.max(0, this.agitation - dt * 0.3);
        }
        const wantRed = Math.max(0.12, (this.agitation - 0.1) / 0.6);
        this.redness += (Math.min(1, wantRed) - this.redness) * Math.min(1, dt * 3.0);
        if (this.agitation >= 0.65) {
          this.alerts++;
          this.hideProgress = 0;
          this.setState("alert");
        }
        return;
      }

      // Smooth Catmull-Rom curved flight with gentle breathing buoyancy over the flooded rice or crossing
      const pts = this.path.waypoints;
      const segLen = Math.max(
        1,
        Vector3.Distance(pts[this.splineSeg], pts[Math.min(pts.length - 1, this.splineSeg + 1)]),
      );
      const baseCruise = isPathBlockade ? 1.45 : this.rooftopMode ? 1.85 : 2.55;
      const cruiseSpeed = baseCruise + 0.24 * Math.sin(this.elapsed * 0.55);
      this.splineU += (dt * cruiseSpeed) / segLen;
      while (this.splineU >= 1 && this.splineSeg < pts.length - 2) {
        this.splineU -= 1;
        this.splineSeg++;
      }
      if (this.splineU >= 1 && this.splineSeg >= pts.length - 2) {
        if (isPathBlockade) {
          // Stays patrolling across the narrow crossing while Sora is in or near the crossing
          if (!playerExposed && dist > 26) {
            this.beginRetreat();
            return;
          }
          this.splineSeg = 0;
          this.splineU = 0;
        } else {
          this.beginRetreat();
          return;
        }
      }

      catmullRom(pts, this.splineSeg, Math.min(1, this.splineU), this.curveGoal);
      this.curveGoal.y +=
        0.16 * Math.sin(this.elapsed * 0.85) + 0.06 * Math.sin(this.elapsed * 1.7 + 0.8);
      this.flyTo(this.curveGoal, dt * (cruiseSpeed + 1.2));

      const wardAgitation = this.shrineWarded ? SHRINE_WARD.krasueAgitation : 1;
      const wardCalm = this.shrineWarded ? SHRINE_WARD.krasueCalm : 1;
      if (disturbed) {
        const rate = isPathBlockade
          ? lampOpen
            ? 0.52
            : 0.28
          : this.rooftopMode
            ? lampOpen
              ? 0.34
              : 0.18
            : lampOpen
              ? 0.38
              : 0.2;
        this.agitation = Math.min(1, this.agitation + dt * rate * wardAgitation);
      } else {
        this.agitation = Math.max(0, this.agitation - dt * 0.42 * wardCalm);
      }

      // Calm green (`0`) while undisturbed; shifts smoothly toward red as agitation climbs
      const wantRed = Math.max(this.path.baseRedness, Math.max(0, (this.agitation - 0.12) / 0.65));
      this.redness += (Math.min(1, wantRed) - this.redness) * Math.min(1, dt * 2.6);

      if (this.agitation >= 0.65) {
        this.alerts++;
        this.hideProgress = 0;
        this.setState("alert");
        return;
      }
      return;
    }

    if (this.state === "alert") {
      if (isBarnAmbush) {
        const anchor = KRASUE_BARN_AMBUSH.doorAnchor;
        this.windowPeerGoal.set(
          anchor.x - 0.28,
          anchor.y + Math.sin(this.elapsed * 2.2) * 0.1,
          anchor.z + Math.sin(this.elapsed * 1.4) * 0.28,
        );
        this.flyTo(this.windowPeerGoal, dt * 2.6);
        const toSora = playerEye.subtract(this.position);
        if (toSora.lengthSquared() > 1e-4) this.direction.copyFrom(toSora).normalize();
        if (!lampOpen && playerHiddenInDark) {
          this.hideProgress += dt;
          this.redness += (0.22 - this.redness) * Math.min(1, dt * 2.0);
          if (this.hideProgress >= 2.2) {
            this.escapes++;
            this.beginRetreat();
            return;
          }
          return;
        }
        this.hideProgress = Math.max(0, this.hideProgress - dt * 1.4);
        this.redness += (1 - this.redness) * Math.min(1, dt * 5.2);
        if (this.stateAge >= 2.2) {
          this.speed = 4.2;
          this.setState("approaching");
        }
        return;
      }
      if (isPathBlockade) {
        this.redness += (1 - this.redness) * Math.min(1, dt * 5.2);
        this.position.y += Math.sin(this.elapsed * 2.1) * 0.08 * dt;
        const toSora = playerEye.subtract(this.position);
        if (toSora.lengthSquared() > 1e-4) this.direction.copyFrom(toSora).normalize();
        if (!lampOpen && playerHiddenInDark) {
          // Dousing the lamp & crouching immediately calms her back to emerald crossing patrol so Sora can creep past!
          this.agitation = Math.max(0, this.agitation - dt * 0.85);
          this.redness += (0 - this.redness) * Math.min(1, dt * 2.8);
          if (this.agitation <= 0.18) {
            this.setState("drifting");
            return;
          }
          return;
        }
        if (!playerExposed) {
          this.beginRetreat();
          return;
        }
        if (this.stateAge >= 1.7) {
          this.speed = 4.2;
          this.setState("approaching");
        }
        return;
      }
      if (this.rooftopMode) {
        // Looms menacingly right OUTSIDE the sloped wooden roof rafters in front of Sora, peering down at her!
        const hover = rooftopOverheadAnchor(playerEye, this.rooftopSide, 1.05);
        this.windowPeerGoal.set(
          hover.x + Math.sin(this.elapsed * 1.15) * 0.42,
          hover.y + Math.sin(this.elapsed * 1.9) * 0.14,
          hover.z + Math.cos(this.elapsed * 0.95) * 0.22,
        );
        this.flyTo(this.windowPeerGoal, dt * 3.2);
        const toSora = playerEye.subtract(this.position);
        if (toSora.lengthSquared() > 1e-4) this.direction.copyFrom(toSora).normalize();
        if (!playerExposed) {
          this.escapes++;
          this.beginRetreat();
          return;
        }
        if (!lampOpen && playerHiddenInDark) {
          // Sora closed the lamp & crouched low in the dark — she searches outside the rafters, cools down & drifts off
          this.hideProgress += dt;
          this.redness += (0.28 - this.redness) * Math.min(1, dt * 1.6);
          if (this.hideProgress >= 2.1) {
            this.escapes++;
            this.beginRetreat();
            return;
          }
          return;
        }
        this.hideProgress = Math.max(0, this.hideProgress - dt * 1.4);
        this.redness += (1 - this.redness) * Math.min(1, dt * 5.0);
        if (this.stateAge >= 3.5) {
          this.speed = 4.2;
          this.setState("approaching");
        }
        return;
      }

      // Hovers smoothly, turning its glowing blood-red viscera directly toward Sora as a clear warning
      this.redness += (1 - this.redness) * Math.min(1, dt * 5.0);
      this.position.y += Math.sin(this.elapsed * 1.9) * 0.08 * dt;
      const toSora = playerEye.subtract(this.position);
      if (toSora.lengthSquared() > 1e-4) this.direction.copyFrom(toSora).normalize();
      if (!playerExposed || (!disturbed && !lampOpen)) {
        const wardCalm = this.shrineWarded ? SHRINE_WARD.krasueCalm : 1;
        this.agitation = Math.max(0, this.agitation - dt * 0.7 * wardCalm);
        if (this.agitation <= 0.15 || !playerExposed) {
          this.beginRetreat();
          return;
        }
      }
      if (this.stateAge >= 1.9) {
        this.speed = 3.6;
        this.setState("approaching");
      }
      return;
    }

    if (this.state === "approaching") {
      if (isBarnAmbush) {
        const lunge = KRASUE_BARN_AMBUSH.lungeAnchor;
        if (!lampOpen && playerHiddenInDark) {
          this.hideProgress += dt;
          this.redness += (0.2 - this.redness) * Math.min(1, dt * 2.4);
          if (this.hideProgress >= 1.5) {
            this.escapes++;
            this.beginRetreat();
            return;
          }
          return;
        }
        this.hideProgress = Math.max(0, this.hideProgress - dt * 1.2);
        this.redness += (1 - this.redness) * Math.min(1, dt * 5.5);
        this.speed = Math.min(6.4, this.speed + dt * 2.0);
        this.flyTo(lunge, dt * this.speed);
        if (Vector3.Distance(this.position, lunge) <= 0.65) {
          this.passes++;
          this.passTarget.copyFrom(KRASUE_BARN_AMBUSH.retreatExit);
          this.setState("pass");
        }
        return;
      }
      if (isPathBlockade && !lampOpen && playerHiddenInDark) {
        // Last-second lamp close + crouch aborts the crossing strike & returns her to calm patrol
        this.agitation = Math.max(0, this.agitation - dt * 0.9);
        this.redness += (0 - this.redness) * Math.min(1, dt * 2.6);
        if (this.agitation <= 0.18) {
          this.setState("drifting");
          return;
        }
      }
      if (this.rooftopMode) {
        const anchor = rooftopOverheadAnchor(playerEye, this.rooftopSide, 0.65);
        if (!playerExposed) {
          this.escapes++;
          this.beginRetreat();
          return;
        }
        if (!lampOpen && playerHiddenInDark) {
          // Last-second lamp close + crouch brakes her outside the roof rafters and breaks lock-on
          this.hideProgress += dt;
          this.redness += (0.25 - this.redness) * Math.min(1, dt * 2.0);
          if (this.hideProgress >= 1.5) {
            this.escapes++;
            this.beginRetreat();
            return;
          }
          return;
        }
        this.hideProgress = Math.max(0, this.hideProgress - dt * 1.2);
        this.redness += (1 - this.redness) * Math.min(1, dt * 5.5);
        this.speed = Math.min(6.0, this.speed + dt * 1.8);
        this.flyTo(anchor, dt * this.speed);
        if (Vector3.Distance(this.position, anchor) <= 0.9) {
          this.passes++;
          const outZ = this.rooftopSide === "south" ? 12 : -12;
          this.passTarget.set(anchor.x - 4, 15.8, anchor.z + outZ);
          this.setState("pass");
        }
        return;
      }

      this.redness += (1 - this.redness) * Math.min(1, dt * 5.5);
      if (!playerExposed || (!lampOpen && !playerLookingAtKrasue)) {
        this.agitation = Math.max(0, this.agitation - dt * 0.55);
        if (this.agitation <= 0.12 || !playerExposed) {
          this.beginRetreat();
          return;
        }
      } else {
        this.agitation = Math.min(1, this.agitation + dt * 0.3);
      }

      // Smooth accelerating crimson swoop toward Sora's eye height
      this.speed = Math.min(7.2, this.speed + dt * 1.8);
      const goal = playerEye.add(new Vector3(0, 0.32, 0));
      this.flyTo(goal, dt * this.speed);
      // If Sora sprints/flees outdoors while the blood-red Krasue is closing in, lock straight into a sustained chase!
      if (playerMoving && playerExposed && this.stateAge >= 1.1 && dist < 24) {
        this.startHunt();
        return;
      }
      if (Vector3.Distance(this.position, playerEye) <= KRASUE_PASS_RANGE) {
        this.passes++;
        const away = this.direction.clone();
        away.y = 0.28;
        away.normalize();
        this.passTarget.copyFrom(playerEye).addInPlace(away.scale(24));
        this.passTarget.y = playerEye.y + 4.8;
        this.setState("pass");
      }
      return;
    }

    if (this.state === "pass") {
      // Sweeps swiftly past Sora's face with glowing red light and banks smoothly up into the storm.
      // If Sora runs away outdoors, relights her lamp, or keeps staring at her after the strike,
      // she whips around into a relentless blood-red pursuit!
      this.redness = 1;
      this.flyTo(this.passTarget, dt * 11.8);
      if (
        !this.rooftopMode &&
        !isBarnAmbush &&
        this.stateAge >= 1.15 &&
        playerExposed &&
        (lampOpen || playerMoving || (playerLookingAtKrasue && dist < 24))
      ) {
        this.startHunt();
        return;
      }
      if (this.stateAge >= 2.2) {
        this.beginRetreat();
      }
      return;
    }

    if (this.state === "hunting") {
      if (!playerExposed) {
        this.escapes++;
        this.beginRetreat();
        return;
      }
      const end = this.hunt.step(
        dt,
        {
          eye: playerEye,
          speed: this.playerSpeed,
          facing: this.facing,
          looking: playerLookingAtKrasue,
          lampOpen,
          low: playerHiddenInDark,
          clear: openSky,
        },
        this.position,
        this.direction,
      );
      this.redness += (this.hunt.redness - this.redness) * Math.min(1, dt * 5);
      if (end === "lost") {
        this.escapes++;
        this.beginRetreat();
      } else if (end === "caught") {
        this.catches++;
        this.setState("caught");
      }
      return;
    }

    if (this.state === "retreating") {
      const exit =
        this.obstacleMode === "pathBlockade"
          ? KRASUE_PATH_BLOCKADE.retreatExit
          : this.obstacleMode === "barnAmbush"
            ? KRASUE_BARN_AMBUSH.retreatExit
            : this.obstacleMode === "stupaFeast"
              ? STUPA_FEAST.exit
              : this.path.waypoints[this.path.waypoints.length - 1].add(new Vector3(0, 4.8, 0));
      // If Sora provocatively flashes an open lamp while the Krasue is still glowing red nearby,
      // she snaps back into a deadly pursuit (paddy patrols only, never after a thorn ward repel).
      if (
        !this.rooftopMode &&
        this.obstacleMode === "none" &&
        this.passes > 0 &&
        this.redness > 0.45 &&
        playerExposed &&
        lampOpen &&
        dist < 24 &&
        this.stateAge > 0.6
      ) {
        this.startHunt();
        return;
      }
      // Calms back from blood-red to emerald-green as she withdraws into the palms
      this.redness += (0 - this.redness) * Math.min(1, dt * 2.0);
      this.speed = Math.min(9.5, Math.max(3.6, this.speed + dt * 2.8));
      this.flyTo(exit, dt * this.speed);
      if (Vector3.Distance(this.position, exit) < 1.8 || this.stateAge >= 6.5) {
        this.goDormant();
      }
    }
  }

  reset(): void {
    this.agitation = 0;
    this.redness = 0;
    this.hideProgress = 0;
    this.hasPrevEye = false;
    this.goDormant(KRASUE_DORMANT_MIN * 0.8);
  }

  /** Something else is about to happen to Sora: she flies off, rather than being suddenly not there. */
  leave(): void {
    if (!this.hidden && this.state !== "retreating" && this.state !== "caught") this.beginRetreat();
  }

  private beginRetreat(): void {
    this.agitation = 0;
    this.hideProgress = 0;
    this.speed = 4.0;
    this.setState("retreating");
  }

  private goDormant(customWait?: number): void {
    this.rooftopMode = false;
    this.obstacleMode = "none";
    this.setState("dormant");
    const span = KRASUE_DORMANT_MAX - KRASUE_DORMANT_MIN;
    const pseudo = Math.abs(Math.sin(this.elapsed * 1.37 + this.sightings * 2.13));
    const base = customWait ?? KRASUE_DORMANT_MIN + pseudo * span;
    this.waitRemaining =
      customWait === undefined && this.shrineWarded ? base * SHRINE_WARD.krasueDormantScale : base;
  }

  private flyTo(target: Vector3, distance: number): void {
    const delta = target.subtract(this.position);
    const len = delta.length();
    if (len > 1e-4) this.direction.copyFrom(delta).scaleInPlace(1 / len);
    this.position.addInPlace(delta.scale(Math.min(1, distance / Math.max(0.001, len))));
  }

  private setState(next: KrasueState): void {
    this.state = next;
    this.stateAge = 0;
  }
}
