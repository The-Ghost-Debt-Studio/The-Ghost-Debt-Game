import { Vector3 } from "@babylonjs/core/Maths/math.vector";

/**
 * The family's stupas behind the house. The Krasue comes for the food left to the dead: the food
 * only, never what lies in the stupas (Story Bible 2, rule 18).
 */
export const STUPA_FEAST = {
  /** The stone where Sora makes her own offering. */
  altar: new Vector3(25, 0, -46.85),
  /** Bent over the dishes, behind the middle stupa: only her light is seen, on the stones round her. */
  feeds: new Vector3(25.12, 0.78, -50.1),
  /** Risen in the gap between two stupas. */
  peers: new Vector3(26.4, 2.05, -49.6),
  /** Off over the trees. */
  exit: new Vector3(40, 10.5, -60),
  /** She is already at it when Sora is this near the altar (m)... */
  heard: 17,
  /** ...stops when Sora is this near... */
  stops: 5.4,
  /** ...and is left to it, as if nothing had happened, beyond this. */
  leaves: 23,
} as const;

/**
 * - `feeding`: a green light low behind the stupa, and the sound of it.
 * - `hushed`: Sora has come too near. It stops.
 * - `rising`: her head comes up over the stones, her back to Sora.
 * - `listening`: it turns, slowly. What Sora does now decides the rest.
 * - `passing`: Sora is low and dark: she drifts by, a hand's breadth from her face.
 */
export type FeastPhase = "feeding" | "hushed" | "rising" | "listening" | "passing";

export interface FeastSense {
  eye: Vector3;
  speed: number;
  looking: boolean;
  lampOpen: boolean;
  crouched: boolean;
}

/** Sora runs at 4.25 m/s and walks at 2.45. */
const RUNNING = 3.2;
/** Seconds for her head to come all the way round: to a lit lamp, or to someone in the dark. */
export const TURNS = { lit: 3.4, dark: 6.5 } as const;
/** Low and dark for this long, and she has not heard anything after all (s). */
const PASSES_AFTER = 1.5;
const RISES = 2.6;
/** The way she is turned as she eats: from Sora, along the back of the stones. */
const BENT = new Vector3(0.93, 0, -0.36);

const ease = (x: number) => {
  const t = Math.max(0, Math.min(1, x));
  return t * t * (3 - 2 * t);
};

export class KrasueFeast {
  phase: FeastPhase = "feeding";
  private age = 0;
  private clock = 0;
  /** 0 with her back to Sora, 1 face to face. */
  turned = 0;
  private low = 0;
  private along = 0;
  private path: Vector3[] = [];

  begin(at: Vector3, towards: Vector3): void {
    this.enter("feeding");
    this.clock = this.turned = this.low = 0;
    at.copyFrom(STUPA_FEAST.feeds);
    towards.copyFrom(BENT);
  }

  /** Nothing has shown itself yet: Sora may still walk away from it. */
  get secret(): boolean {
    return this.phase === "feeding" || this.phase === "hushed";
  }

  /** Sora has knelt at the altar itself: what is behind it goes quiet, and waits for her. */
  hush(): void {
    if (this.phase === "feeding") this.enter("hushed");
  }

  step(
    dt: number,
    s: FeastSense,
    at: Vector3,
    towards: Vector3,
  ): "on" | "left" | "spotted" | "chased" | "passed" {
    this.age += dt;
    this.clock += dt;
    const { altar, feeds, peers, stops, leaves } = STUPA_FEAST;
    const away = Math.hypot(s.eye.x - altar.x, s.eye.z - altar.z);
    if (away > leaves) return "left";

    if (this.phase === "feeding") {
      // Down into the dish, a pull (and then some of her hair shows past the stone), and down again.
      const pull = Math.max(0, Math.sin(this.clock * 1.05)) ** 8;
      at.set(
        feeds.x + 0.05 * Math.sin(this.clock * 2.3) + 0.42 * pull,
        feeds.y + 0.12 * pull + 0.02 * Math.sin(this.clock * 7.1),
        feeds.z + 0.04 * Math.sin(this.clock * 1.7),
      );
      if (away < stops) this.enter("hushed");
      return "on";
    }
    if (this.phase === "hushed") {
      // Held until Sora is looking, or has had time to wonder.
      if (this.age > (s.looking ? 1.1 : 2.8)) this.enter("rising");
      return "on";
    }
    if (this.phase === "rising") {
      const k = ease(this.age / RISES);
      Vector3.LerpToRef(feeds, peers, k, at);
      // Her back to Sora, as she comes up.
      const bx = at.x - s.eye.x;
      const bz = at.z - s.eye.z;
      const far = Math.hypot(bx, bz) || 1;
      const turn = ease(this.age / (RISES * 0.6));
      towards.set(-0.7 + (bx / far + 0.7) * turn, 0, 0.7 + (bz / far - 0.7) * turn).normalize();
      if (s.speed > RUNNING && this.age > 0.8) return "chased";
      if (this.age >= RISES) this.enter("listening");
      return "on";
    }

    const hidden = !s.lampOpen && s.crouched;
    if (this.phase === "listening") {
      at.set(peers.x, peers.y + 0.05 * Math.sin(this.clock * 1.1), peers.z);
      if (s.speed > RUNNING) return "chased";
      if (hidden) {
        this.low += dt;
        this.turned = Math.max(0, this.turned - dt * 0.12);
      } else {
        this.low = 0;
        this.turned += dt / (s.lampOpen ? TURNS.lit : TURNS.dark);
      }
      // Round by the shoulder, not through it: from her back to her face.
      const back = Math.atan2(at.x - s.eye.x, at.z - s.eye.z);
      const yaw = back + Math.PI * ease(this.turned);
      towards.set(Math.sin(yaw), 0, Math.cos(yaw));
      if (this.turned >= 1) return "spotted";
      if (this.low >= PASSES_AFTER) {
        this.setOut(s.eye, at);
        this.enter("passing");
      }
      return "on";
    }

    // Passing: the last of it is over the wall and away, and nothing can call her back.
    if (this.along < this.path.length - 2 && !hidden)
      return s.speed > RUNNING ? "chased" : "spotted";
    const last = this.path.length - 1;
    const step = Math.min(last - 1, Math.floor(this.along));
    const length = Math.max(0.4, Vector3.Distance(this.path[step], this.path[step + 1]));
    const pace = step >= last - 1 ? 4.2 : step >= 1 ? 1.15 : 1.9;
    this.along += (dt * pace * Math.min(1, 0.25 + this.age * 0.5)) / length;
    const before = at.clone();
    along(this.path, Math.min(last, this.along), at);
    const moved = at.subtract(before);
    if (moved.lengthSquared() > 1e-8) towards.copyFrom(moved.normalize());
    return this.along >= last ? "passed" : "on";
  }

  /** Through the gap in the stones, by Sora's ear, and away over the trees behind her. */
  private setOut(eye: Vector3, from: Vector3): void {
    const dx = eye.x - 26.4;
    const dz = eye.z + 47.4;
    const length = Math.hypot(dx, dz) || 1;
    const [x, z] = [dx / length, dz / length];
    // On the side she is already on.
    const side = (from.x - eye.x) * z - (from.z - eye.z) * x > 0 ? 1 : -1;
    this.along = 0;
    this.path = [
      from.clone(),
      new Vector3(26.4, Math.max(1.5, eye.y + 0.35), -47.4),
      new Vector3(eye.x + z * 0.72 * side, eye.y + 0.2, eye.z - x * 0.72 * side),
      new Vector3(eye.x + x * 3.5 + z * 1.2 * side, eye.y + 0.9, eye.z + z * 3.5 - x * 1.2 * side),
      new Vector3(eye.x + x * 9 + z * 4 * side, eye.y + 4.5, eye.z + z * 9 - x * 4 * side),
    ];
  }

  private enter(phase: FeastPhase): void {
    this.phase = phase;
    this.age = 0;
  }
}

/** A smooth curve through `points` (Catmull-Rom), `u` of the way from the first. */
function along(points: readonly Vector3[], u: number, out: Vector3): void {
  const i = Math.min(points.length - 2, Math.floor(u));
  const p = (k: number) => points[Math.max(0, Math.min(points.length - 1, k))];
  out.copyFrom(Vector3.CatmullRom(p(i - 1), p(i), p(i + 1), p(i + 2), u - i));
}
