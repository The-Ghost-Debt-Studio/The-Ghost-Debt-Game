import {
  CharacterSupportedState,
  PhysicsCharacterController,
  type CharacterSurfaceInfo,
} from "@babylonjs/core/Physics/v2/characterController";
import { PhysicsRaycastResult } from "@babylonjs/core/Physics/physicsRaycastResult";
import type { PhysicsEngine } from "@babylonjs/core/Physics/v2/physicsEngine";
import type { PhysicsShape } from "@babylonjs/core/Physics/v2/physicsShape";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { UniversalCamera } from "@babylonjs/core/Cameras/universalCamera";
import type { Scene } from "@babylonjs/core/scene";
import type { Observer } from "@babylonjs/core/Misc/observable";
import type { EventBus } from "@/core/EventBus";
import type { GameEvents } from "@/core/events";
import { GRAVITY, surfaceOf } from "@/core/physics";
import { DEFAULT_PLAYER_CONFIG, type PlayerConfig } from "./PlayerConfig";
import type { InputSource } from "./InputSource";
import {
  approach,
  smoothingFactor,
  targetSpeed,
  wishVelocity,
  type MoveIntent,
  type Stance,
  type Vec2,
} from "./movement";
import { advanceStride, bobOffsetX, bobOffsetY, type StrideState } from "./headBob";
import {
  approachExactly,
  followWithin,
  REST_DEADBAND,
  REST_PUSH,
  REST_SURFACE,
  settleEye,
  stopResting,
} from "./cameraRest";
import { Stamina } from "./Stamina";

/** The longest frame and the longest single step of her body (s). Game.ts caps its own at the same. */
const LONGEST_FRAME = 0.1;
const LONGEST_STEP = 1 / 30;

/**
 * A ladder the player can climb. In levels this will come from a `ladder_`
 * node in Blender; the spike defines them in code.
 */
export interface Ladder {
  min: Vector3;
  max: Vector3;
  /** Horizontal unit vector pointing from the ladder towards the climber. */
  normal: Vector3;
}

const UP = Vector3.Up();
const DOWN = Vector3.Down();

/**
 * Sora's first-person controller on the Havok character controller:
 * walk, hurry, crouch, stairs, ladders, head-bob and footstep noise.
 * Runs after the physics step each frame (TDD section 4, update order 1).
 */
export class PlayerController {
  readonly config: PlayerConfig;
  headBobEnabled = true;
  /** When false, input is ignored (scripted sequences, menus). */
  inputEnabled = true;
  /** When true, an external scripted sequence drives `camera.position` and `camera.rotation`. */
  externalCamera = false;
  /** 0–1 subtle handheld adrenaline tremor while dread / a nearby ghost presses in. */
  dreadTremor = 0;
  /**
   * Opt-in realistic sprint stamina (enabled in Episode 1 Village chases).
   * Off by default so isolated controller tests and other episodes keep their tuned speeds.
   */
  staminaEnabled = false;
  /** 0–1 chase adrenaline slightly easing sprint stamina drain during active pursuits. */
  chaseAdrenaline = 0;
  /** Fired once whenever sprint stamina hits zero so audio can play an exhausted gasp. */
  onExhausted: (() => void) | null = null;
  /**
   * Whether scares and dread may shake the view (a graphics setting, off by default). Off, only
   * the player turns the camera. Head-bob has its own switch.
   */
  scareShake = false;
  /** The system asks for less movement: gentler pulses and attacks on screen. */
  reducedMotion =
    typeof window !== "undefined" &&
    !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  yaw = 0;
  pitch = 0;

  readonly staminaState = new Stamina();
  private effectiveHurry = false;

  private joltTime = 0;
  private joltStrength = 0;
  private joltRollDir = 1;
  private tremorClock = 0;

  private readonly controller: PhysicsCharacterController;
  private readonly physics: PhysicsEngine;
  private readonly intent: MoveIntent = { x: 0, z: 0, hurry: false, crouch: false };
  private readonly look = { yaw: 0, pitch: 0 };
  private readonly stride: StrideState = { phase: 0, amplitude: 0 };
  private readonly stepResult = { stepped: false };
  private readonly ladders: Ladder[] = [];
  private readonly observer: Observer<Scene>;

  private _stance: Stance = "stand";
  private _support: CharacterSurfaceInfo | null = null;
  private _climbing: Ladder | null = null;
  private eyeHeight: number;
  private eyeY: number;
  private horizontal: Vec2 = { x: 0, z: 0 };
  private _speed = 0;
  /** Where the camera stands while Sora is still (see cameraRest.ts); null after a teleport. */
  private readonly rest: Vec2 = { x: 0, z: 0 };
  private restValid = false;

  // Scratch objects: no allocation per frame (TDD section 14).
  private readonly wish: Vec2 = { x: 0, z: 0 };
  private readonly smoothWish: Vec2 = { x: 0, z: 0 };
  private readonly next: Vec2 = { x: 0, z: 0 };
  private readonly forward = new Vector3();
  private readonly desired = new Vector3();
  private readonly velocity = new Vector3();
  private readonly lastPosition = new Vector3();
  private readonly held = new Vector3();
  private readonly rayFrom = new Vector3();
  private readonly rayTo = new Vector3();
  private readonly ray = new PhysicsRaycastResult();

  constructor(
    private readonly scene: Scene,
    private readonly camera: UniversalCamera,
    public input: InputSource,
    spawnFeet: Vector3,
    private readonly bus?: EventBus<GameEvents>,
    config: Partial<PlayerConfig> = {},
  ) {
    this.config = { ...DEFAULT_PLAYER_CONFIG, ...config };
    const c = this.config;

    const physics = scene.getPhysicsEngine();
    if (!physics) throw new Error("PlayerController needs physics enabled on the scene");
    this.physics = physics as PhysicsEngine;

    const center = spawnFeet.add(new Vector3(0, c.standHeight / 2, 0));
    this.controller = new PhysicsCharacterController(
      center,
      { capsuleHeight: c.standHeight, capsuleRadius: c.radius },
      scene,
    );
    this.controller.maxStepHeight = c.maxStepHeight;
    this.controller.maxSlopeCosine = Math.cos((c.maxSlopeDeg * Math.PI) / 180);
    // Babylon's `acceleration` is a gain, the share of the speed difference made up
    // each step (1 = all of it), and `maxAcceleration` the limit in m/s². The gain
    // was set to 14: each step overshot the target fourteen-fold, clamped at the
    // default 50 m/s², so speed flipped every frame (0.83 and 1.67 m/s for a 1.6 m/s
    // walk) and never settled at rest, where Sora crept on at 0.35 m/s and the
    // head-bob came back: the picture walked and shook with no key pressed
    // (November 2026). The configured acceleration is the limit.
    this.controller.acceleration = 1;
    this.controller.maxAcceleration = c.acceleration;
    this.lastPosition.copyFrom(center);

    this.eyeHeight = c.standEyeHeight;
    this.eyeY = spawnFeet.y + c.standEyeHeight;
    camera.minZ = 0.05;
    camera.inputs.clear();

    this.observer = scene.onAfterPhysicsObservable.add(() => this.update());
  }

  get stance(): Stance {
    return this._stance;
  }

  /** Sight queries that hit Sora's capsule have reached her, not an obstruction. */
  get collisionShape(): PhysicsShape {
    return this.controller.shape;
  }

  get climbing(): boolean {
    return this._climbing !== null;
  }

  get supported(): boolean {
    return this._support?.supportedState === CharacterSupportedState.SUPPORTED;
  }

  /** Horizontal speed in m/s. */
  get speed(): number {
    return this._speed;
  }

  /** Remaining sprint stamina (0–1). Always 1 when `staminaEnabled` is false. */
  get stamina(): number {
    return this.staminaEnabled ? this.staminaState.level : 1;
  }

  /** True while Sora is winded and catching her breath before sprinting again. */
  get exhausted(): boolean {
    return this.staminaEnabled && this.staminaState.exhausted;
  }

  /** True when Sora is actively sprinting this frame. */
  get sprinting(): boolean {
    return this.effectiveHurry;
  }

  /** Restores full sprint stamina (checkpoints, retries, cutscenes). */
  resetStamina(): void {
    this.staminaState.reset();
    this.effectiveHurry = false;
  }

  /** Wished horizontal velocity for the current input, used by tests to detect snagging. */
  get wishVelocity(): Readonly<Vec2> {
    return this.wish;
  }

  get wishSpeed(): number {
    return Math.hypot(this.wish.x, this.wish.z);
  }

  get feet(): Vector3 {
    return this.feetToRef(new Vector3());
  }

  feetToRef(result: Vector3): Vector3 {
    const p = this.controller.getPosition();
    return result.set(p.x, p.y - this.currentHeight() / 2, p.z);
  }

  addLadder(ladder: Ladder): void {
    this.ladders.push(ladder);
  }

  /**
   * Brief, visceral first-person flinch & damped handheld tremor on a close scare or blackout cut.
   * Additive on camera rotation only, and only where the player has asked for it (`scareShake`).
   */
  jolt(strength = 0.8, rollDir?: -1 | 1): void {
    if (!this.scareShake) return;
    this.joltStrength = Math.max(this.joltStrength, Math.min(1.2, Math.max(0.15, strength)));
    this.joltTime = 0.44;
    this.joltRollDir = rollDir ?? (Math.random() < 0.5 ? -1 : 1);
  }

  /**
   * Immediately clears any transient camera jolt, dread tremor, or residual UniversalCamera
   * inertia/quaternion so player mouse rotation stays rock-steady and fully responsive.
   */
  stabilizeCamera(): void {
    this.joltTime = 0;
    this.joltStrength = 0;
    this.dreadTremor = 0;
    if (!Number.isFinite(this.yaw)) this.yaw = 0;
    if (!Number.isFinite(this.pitch)) this.pitch = 0;
    const max = this.config.maxPitch;
    this.pitch = Math.max(-max, Math.min(max, this.pitch));
    if (this.camera.rotationQuaternion !== null) this.camera.rotationQuaternion = null;
    if (this.camera.cameraRotation.x !== 0 || this.camera.cameraRotation.y !== 0) {
      this.camera.cameraRotation.set(0, 0);
    }
    this.camera.rotation.set(this.pitch, this.yaw, 0);
  }

  teleport(feet: Vector3, yaw = this.yaw): void {
    this.controller.setPosition(feet.add(new Vector3(0, this.currentHeight() / 2, 0)));
    this.controller.setVelocity(Vector3.Zero());
    this.lastPosition.copyFrom(this.controller.getPosition());
    this.horizontal = { x: 0, z: 0 };
    this.smoothWish.x = 0;
    this.smoothWish.z = 0;
    this.yaw = yaw;
    this.eyeY = feet.y + this.eyeHeight;
    this._climbing = null;
    this.restValid = false;
  }

  dispose(): void {
    this.observer.remove();
    this.controller.dispose();
  }

  private update(): void {
    // Long frames (tab switches, hitches) are cut short, like the rest of the game's clock.
    const frame = Math.min(this.scene.getEngine().getDeltaTime() / 1000, LONGEST_FRAME);
    if (!(frame > 0)) return;
    this.readInput();
    this.updateStance();
    // In steps too short to tunnel through a floor. They add up to the whole frame: cut to one
    // step, Sora ran slower than what chased her wherever the game ran under 30 fps.
    const steps = Math.ceil(frame / LONGEST_STEP - 1e-6);
    for (let i = 0; i < steps; i++) this.advance(frame / steps);
  }

  private advance(dt: number): void {
    const c = this.config;
    const support = this.controller.checkSupport(dt, DOWN);
    this._support = support;

    const ladder = this.findLadder();
    if (this._climbing && ladder !== this._climbing) this._climbing = null;
    if (!this._climbing && ladder && this.intent.z > 0 && this.facing(ladder)) {
      this._climbing = ladder;
    }

    const movingIntent = Math.hypot(this.intent.x, this.intent.z) > 0.05;
    if (this.staminaEnabled) {
      const wantsSprint =
        this.inputEnabled && this._stance === "stand" && !this._climbing && this.intent.hurry;
      const step = this.staminaState.update(dt, wantsSprint, movingIntent, this.chaseAdrenaline);
      this.effectiveHurry = step.sprinting;
      if (step.justExhausted) this.onExhausted?.();
    } else {
      this.effectiveHurry = this._stance === "stand" && this.intent.hurry && movingIntent;
    }

    const speed = targetSpeed(this._stance, this.effectiveHurry, c);
    wishVelocity(this.intent, this.yaw, speed, this.wish);
    const wishBlend = smoothingFactor(dt, 0.055);
    this.smoothWish.x += (this.wish.x - this.smoothWish.x) * wishBlend;
    this.smoothWish.z += (this.wish.z - this.smoothWish.z) * wishBlend;
    if (
      this.wish.x === 0 &&
      this.wish.z === 0 &&
      Math.hypot(this.smoothWish.x, this.smoothWish.z) < 0.02
    ) {
      this.smoothWish.x = 0;
      this.smoothWish.z = 0;
    }

    if (this._climbing) this.climb(dt, support, this._climbing);
    else if (support.supportedState === CharacterSupportedState.SUPPORTED) this.walk(dt, support);
    else this.fall(dt, support);

    // Speed from actual movement: the solver's velocity is noisy even at rest.
    const p = this.controller.getPosition();
    const moved = this._climbing
      ? Math.abs(p.y - this.lastPosition.y)
      : Math.hypot(p.x - this.lastPosition.x, p.z - this.lastPosition.z);
    this._speed += (moved / dt - this._speed) * smoothingFactor(dt, 0.075);
    this.lastPosition.copyFrom(p);
    this.updateCamera(dt);
  }

  private readInput(): void {
    if (!this.inputEnabled) {
      this.intent.x = 0;
      this.intent.z = 0;
      this.intent.hurry = false;
      this.input.consumeLook(this.look);
      return;
    }
    this.input.readMove(this.intent);
    this.input.consumeLook(this.look);
    if (Number.isFinite(this.look.yaw)) {
      this.yaw += this.look.yaw;
      if (this.yaw > Math.PI || this.yaw <= -Math.PI) {
        this.yaw = Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw));
      }
    }
    if (Number.isFinite(this.look.pitch)) {
      const max = this.config.maxPitch;
      this.pitch = Math.max(-max, Math.min(max, this.pitch + this.look.pitch));
    }
  }

  private updateStance(): void {
    const c = this.config;
    if (this.intent.crouch && this._stance === "stand") {
      this.controller.setShapeOptions(
        { capsuleHeight: c.crouchHeight, capsuleRadius: c.radius },
        true,
      );
      this._stance = "crouch";
    } else if (!this.intent.crouch && this._stance === "crouch" && this.canStand()) {
      this.controller.setShapeOptions(
        { capsuleHeight: c.standHeight, capsuleRadius: c.radius },
        true,
      );
      this._stance = "stand";
    }
  }

  /** Checks for headroom above a crouched player before standing up. */
  private canStand(): boolean {
    const c = this.config;
    const feet = this.feet;
    const probe = c.radius * 0.8;
    const offsets = [
      [0, 0],
      [probe, 0],
      [-probe, 0],
      [0, probe],
      [0, -probe],
    ];
    for (const [ox, oz] of offsets) {
      this.rayFrom.set(feet.x + ox, feet.y + c.crouchHeight + 0.02, feet.z + oz);
      this.rayTo.set(feet.x + ox, feet.y + c.standHeight + 0.05, feet.z + oz);
      this.physics.raycastToRef(this.rayFrom, this.rayTo, this.ray);
      if (this.ray.hasHit) return false;
    }
    return true;
  }

  private walk(dt: number, support: CharacterSurfaceInfo): void {
    this.forward.set(Math.sin(this.yaw), 0, Math.cos(this.yaw));
    this.desired.set(this.smoothWish.x, 0, this.smoothWish.z);
    const current = this.controller.getVelocity();
    const out = this.controller.calculateMovement(
      dt,
      this.forward,
      support.averageSurfaceNormal,
      current,
      support.averageSurfaceVelocity,
      this.desired,
      UP,
    );

    // Keep ground speed constant on slopes and stairs: project onto the surface
    // without losing horizontal length (from the Babylon character controller sample).
    out.subtractInPlace(support.averageSurfaceVelocity);
    if (out.dot(UP) > 1e-3) {
      const length = out.length();
      out.normalizeFromLength(length);
      const horizontalLength = length / support.averageSurfaceNormal.dot(UP);
      const side = support.averageSurfaceNormal.cross(out);
      side.cross(UP).scaleToRef(horizontalLength, out);
    }
    const still = this.standsStill(support);
    if (still) stopResting(out, dt);
    else out.addInPlace(support.averageSurfaceVelocity);

    this.held.copyFrom(this.controller.getPosition());
    this.controller.setVelocity(out);
    this.controller.integrate(dt, support, GRAVITY);
    this.horizontal.x = out.x;
    this.horizontal.z = out.z;
    // At rest the solver still creeps, up a slope's normal or out of a post's edge, for as long
    // as she stands there. A bigger move than that is a real one, and stays.
    if (
      still &&
      out.lengthSquared() === 0 &&
      Vector3.Distance(this.held, this.controller.getPosition()) < REST_PUSH * dt
    )
      this.controller.setPosition(this.held);
    this.snapToGround(support);
  }

  /** No key held, on still ground she can stand on. */
  private standsStill(support: CharacterSurfaceInfo): boolean {
    return (
      this.smoothWish.x === 0 &&
      this.smoothWish.z === 0 &&
      // Not a moving floor: Havok eases a capsule out of a slope and calls that the slope's speed.
      support.averageSurfaceVelocity.length() < REST_SURFACE &&
      support.averageSurfaceNormal.y > Math.cos((this.config.maxSlopeDeg * Math.PI) / 180)
    );
  }

  /**
   * Keeps the capsule on flat floors. Havok reports "supported" within a contact
   * tolerance, so after riding over a threshold or warped board the capsule can
   * hover several centimetres up indefinitely; this moves it back down.
   * Slopes and slope transitions are left alone: a centre-line ray can't tell
   * where a rounded capsule rests there, and snapping would push it into the ramp.
   */
  private snapToGround(support: CharacterSurfaceInfo): void {
    const c = this.config;
    if (support.averageSurfaceNormal.y < 0.98) return;
    const p = this.controller.getPosition();
    const feetY = p.y - this.currentHeight() / 2;
    this.rayFrom.set(p.x, feetY + c.radius, p.z);
    this.rayTo.set(p.x, feetY - c.groundSnap, p.z);
    this.physics.raycastToRef(this.rayFrom, this.rayTo, this.ray);
    if (!this.ray.hasHit || this.ray.hitNormalWorld.y < 0.98) return;

    const keep = this.controller.keepDistance;
    const gap = feetY - this.ray.hitPointWorld.y;
    if (gap > keep + 0.01 && gap < c.groundSnap) {
      p.y -= gap - keep;
      this.controller.setPosition(p);
    }
  }

  private fall(dt: number, support: CharacterSurfaceInfo): void {
    const current = this.controller.getVelocity();
    approach(
      this.horizontal,
      this.wish,
      this.config.acceleration * this.config.airControl * dt,
      this.next,
    );
    this.horizontal.x = this.next.x;
    this.horizontal.z = this.next.z;
    this.velocity.set(this.next.x, current.y + GRAVITY.y * dt, this.next.z);
    this.controller.setVelocity(this.velocity);
    this.controller.integrate(dt, support, GRAVITY);
  }

  /** W climbs, S descends; looking well down while pressing W also descends. */
  private climb(dt: number, support: CharacterSurfaceInfo, ladder: Ladder): void {
    const c = this.config;
    const lookingDown = this.pitch > 0.6;
    const vertical = this.intent.z * c.climbSpeed * (lookingDown ? -1 : 1);

    // Stepping back off the bottom of the ladder returns to walking.
    if (vertical < 0 && support.supportedState === CharacterSupportedState.SUPPORTED) {
      this._climbing = null;
      this.walk(dt, support);
      return;
    }

    // Lean into the ladder so the climber steps onto the floor at the top.
    const into = this.intent.z > 0 ? 0.6 : 0;
    this.velocity.set(-ladder.normal.x * into, vertical, -ladder.normal.z * into);
    this.controller.setVelocity(this.velocity);
    this.controller.integrate(dt, support, Vector3.ZeroReadOnly);
  }

  private findLadder(): Ladder | null {
    const p = this.controller.getPosition();
    const feetY = p.y - this.currentHeight() / 2;
    for (const ladder of this.ladders) {
      if (
        p.x >= ladder.min.x &&
        p.x <= ladder.max.x &&
        p.z >= ladder.min.z &&
        p.z <= ladder.max.z &&
        feetY >= ladder.min.y - 0.1 &&
        feetY <= ladder.max.y
      ) {
        return ladder;
      }
    }
    return null;
  }

  private facing(ladder: Ladder): boolean {
    // Facing the ladder means looking against its normal.
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    return fx * -ladder.normal.x + fz * -ladder.normal.z > 0.5;
  }

  private currentHeight(): number {
    return this._stance === "crouch" ? this.config.crouchHeight : this.config.standHeight;
  }

  private updateCamera(dt: number): void {
    const c = this.config;
    const p = this.controller.getPosition();
    const feetY = p.y - this.currentHeight() / 2;

    const targetEye = this._stance === "crouch" ? c.crouchEyeHeight : c.standEyeHeight;
    this.eyeHeight = approachExactly(
      this.eyeHeight,
      targetEye,
      smoothingFactor(dt, c.crouchTransition),
      1e-4,
    );

    // Standing still (or pressing into a wall): hold the camera exactly where it
    // is against the capsule's sub-millimetre settling, so TAA can keep its history.
    const onGround = this.supported && !this._climbing;
    const atRest = onGround && (this.wishSpeed === 0 || this._speed < 0.1);
    if (atRest && this.restValid) followWithin(this.rest, p.x, p.z, REST_DEADBAND);
    else {
      this.rest.x = p.x;
      this.rest.z = p.z;
      this.restValid = true;
    }

    // Smooth vertical motion so step-ups don't snap the view; snap on big
    // changes (falls, teleports) so the camera never lags far behind.
    const eyeTarget = feetY + this.eyeHeight;
    if (Math.abs(eyeTarget - this.eyeY) > 0.5 || this._climbing) this.eyeY = eyeTarget;
    else
      this.eyeY = settleEye(
        this.eyeY,
        eyeTarget,
        smoothingFactor(dt, c.eyeSmoothing),
        REST_DEADBAND,
        atRest && this.eyeHeight === targetEye,
      );

    // Head-bob and footsteps while walking on the ground.
    const moving = onGround && this._speed > 0.2;
    const stride =
      this._stance === "crouch"
        ? c.strideCrouch
        : this.effectiveHurry
          ? c.strideHurry
          : c.strideWalk;
    const bobTarget = !moving
      ? 0
      : this._stance === "crouch"
        ? c.bobCrouch
        : this.effectiveHurry
          ? c.bobHurry
          : c.bobWalk;
    // Lands exactly on 0 when Sora stops, instead of creeping towards it for minutes.
    this.stride.amplitude = approachExactly(
      this.stride.amplitude,
      bobTarget,
      smoothingFactor(dt, 0.15),
      1e-5,
    );
    if (moving) {
      advanceStride(this.stride, this._speed * dt, stride, this.stepResult);
      if (this.stepResult.stepped) this.footstep(feetY);
    }

    const bob = this.headBobEnabled ? this.stride.amplitude : 0;
    const sway = bobOffsetX(this.stride.phase, bob);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    this.tremorClock += dt;
    let kickPitch = 0;
    let kickYaw = 0;
    let kickRoll = 0;
    if (this.joltTime > 0) {
      this.joltTime = Math.max(0, this.joltTime - dt);
      if (this.joltTime <= 0) {
        this.joltStrength = 0;
      } else {
        const env = (this.joltTime / 0.44) ** 1.6 * this.joltStrength;
        kickPitch = -0.042 * env + Math.sin(this.tremorClock * 58) * 0.014 * env;
        kickYaw = Math.cos(this.tremorClock * 47) * 0.016 * env;
        kickRoll = 0.048 * env * this.joltRollDir + Math.sin(this.tremorClock * 41) * 0.012 * env;
      }
    }
    if (this.dreadTremor > 0.05 && this.scareShake) {
      const tr = Math.min(1, this.dreadTremor) * 0.0045;
      kickPitch += Math.sin(this.tremorClock * 11.3) * tr;
      kickRoll += Math.cos(this.tremorClock * 8.7) * tr * 1.1;
    }

    // Scripted first-person sequences (e.g. waking up in bed) own the camera directly.
    if (this.externalCamera) return;

    // Never let UniversalCamera inertia or an external quaternion fight Euler player look,
    // and never let kickPitch push camera.rotation.x past maxPitch into ±90° gimbal flip.
    if (this.camera.rotationQuaternion !== null) this.camera.rotationQuaternion = null;
    if (this.camera.cameraRotation.x !== 0 || this.camera.cameraRotation.y !== 0) {
      this.camera.cameraRotation.set(0, 0);
    }
    const max = this.config.maxPitch;
    const finalPitch = Math.max(-max, Math.min(max, this.pitch + kickPitch));

    // With no bob and no kick these are the same numbers as last frame, so the
    // camera's view matrix is not rebuilt and TAA counts the frame as still.
    this.camera.position.set(
      this.rest.x + rightX * sway,
      this.eyeY + bobOffsetY(this.stride.phase, bob),
      this.rest.z + rightZ * sway,
    );
    this.camera.rotation.set(finalPitch, this.yaw + kickYaw, kickRoll);
  }

  private footstep(feetY: number): void {
    if (!this.bus) return;
    const c = this.config;
    const p = this.controller.getPosition();
    this.rayFrom.set(p.x, feetY + 0.05, p.z);
    this.rayTo.set(p.x, feetY - 0.3, p.z);
    this.physics.raycastToRef(this.rayFrom, this.rayTo, this.ray);
    const surface = surfaceOf(this.ray.body?.transformNode) ?? "dirt";
    const loudness =
      this._stance === "crouch" ? c.noiseCrouch : this.effectiveHurry ? c.noiseHurry : c.noiseWalk;
    this.bus.emit("player:step", { surface, loudness });
    this.bus.emit("noise:made", {
      position: { x: p.x, y: feetY, z: p.z },
      loudness,
      source: "player",
    });
  }
}
