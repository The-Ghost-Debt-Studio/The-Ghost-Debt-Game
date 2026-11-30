import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Node } from "@babylonjs/core/node";
import type { Scene } from "@babylonjs/core/scene";
import type { AudioSystem } from "@/audio/AudioSystem";
import { seededRandom } from "@/audio/synth";
import { meshesOf } from "@/systems/interaction/Interaction";
import { chainRattle, haspBreak, hingeCreak, pryBoards } from "./audio/doorSounds";
import { DOORS, type DoorId, type DoorKind } from "./data/village";

/** What happens when Sora tries a locked door. */
export type DoorVerdict = "open" | "need_crowbar" | "far_side";

/**
 * The rules of the clinic's locked doors. `swingSide`: Sora stands in the room the leaf
 * swings into. Boards and the padlocked hasp are on the side she reaches first (the
 * other side), and need the crowbar; a chain hangs on the swing side and lifts off by
 * hand from there.
 */
export function tryDoor(kind: DoorKind, hasCrowbar: boolean, swingSide: boolean): DoorVerdict {
  if (kind === "chained") return swingSide ? "open" : "far_side";
  if (swingSide) return "far_side";
  return hasCrowbar ? "open" : "need_crowbar";
}

/** What Sora says at a locked door. */
export function doorLine(kind: DoorKind, verdict: DoorVerdict): string {
  if (verdict === "open")
    return kind === "boarded"
      ? "The bar bites under the plank. The nails come out screaming."
      : kind === "chained"
        ? "I lift the chain off its hook. The way back is open."
        : "The hasp tears out of the rotten frame. The padlock drops into the water.";
  if (verdict === "far_side")
    return kind === "chained"
      ? "Chained from the other side. I hear the links shift when I push."
      : "It will not move. Something holds it from the other side.";
  return kind === "boarded"
    ? "Swollen shut, and two planks nailed across. I need something to lever them off."
    : "A chain through the handle and a padlock rusted solid. The hasp is weaker than the lock.";
}

const OPEN_ANGLE = 1.45;

/**
 * One locked door, rigged from the area: `interact_door_<id>` stands on the hinge with
 * the leaf, the boards or chain under it, `door_<id>_swing` marks the room the leaf
 * opens into, and `col_door_<id>` closes the doorway until it opens.
 */
export class ClinicDoor {
  readonly hinge: TransformNode;
  private readonly sign: number;
  private readonly swingAt: Vector3;
  private readonly middle: Vector3;
  private readonly loose: AbstractMesh[];
  private target = 0;
  private fall = 0;

  constructor(
    private readonly scene: Scene,
    readonly id: DoorId,
    root: Node,
  ) {
    const node = root as TransformNode;
    node.computeWorldMatrix(true);
    this.hinge = new TransformNode(`door_${id}_hinge`, scene);
    this.hinge.position.copyFrom(node.getAbsolutePosition());
    // Imported glTF nodes inherit a mirror: keep their world pose when reparenting.
    node.setParent(this.hinge, true);
    const swing = scene.getTransformNodeByName(`door_${id}_swing`);
    this.middle = this.leafCentre();
    this.swingAt = swing ? swing.getAbsolutePosition().clone() : this.middle.clone();
    // Which way about the hinge takes the leaf into its room: try both, keep the nearer.
    const trial = (s: number) => {
      this.hinge.rotation.y = s * 0.5;
      const d = Vector3.Distance(this.leafCentre(), this.swingAt);
      this.hinge.rotation.y = 0;
      return d;
    };
    this.sign = trial(1) <= trial(-1) ? 1 : -1;
    this.hinge.computeWorldMatrix(true);
    this.loose = meshesOf(node).filter((m) =>
      /_(board\d*|chain|padlock)(\.\d+)?$/.test(m.name.replace(/_primitive\d+$/, "")),
    );
  }

  private leafCentre(): Vector3 {
    this.hinge.computeWorldMatrix(true);
    const leaf = this.scene.getNodeByName(`door_${this.id}_leaf`);
    const meshes = leaf ? meshesOf(leaf) : [];
    const min = new Vector3(Infinity, Infinity, Infinity),
      max = new Vector3(-Infinity, -Infinity, -Infinity);
    for (const m of meshes) {
      m.computeWorldMatrix(true);
      const box = m.getBoundingInfo().boundingBox;
      min.minimizeInPlace(box.minimumWorld);
      max.maximizeInPlace(box.maximumWorld);
    }
    return meshes.length ? min.add(max).scale(0.5) : this.hinge.position.clone();
  }

  get kind(): DoorKind {
    return DOORS[this.id].kind;
  }

  get opened(): boolean {
    return this.target !== 0;
  }

  /** Whether a point (Sora's feet) is in the room the leaf swings into. */
  onSwingSide(at: Vector3): boolean {
    const nx = this.swingAt.x - this.middle.x,
      nz = this.swingAt.z - this.middle.z;
    return (at.x - this.middle.x) * nx + (at.z - this.middle.z) * nz > 0;
  }

  /** Opens the doorway: its collider goes, the boards or chain fall, the leaf swings. */
  open(immediate = false): void {
    if (this.opened) return;
    this.target = this.sign * OPEN_ANGLE;
    const anchor = this.scene.getTransformNodeByName(`col_door_${this.id}_body`);
    const shape = anchor?.physicsBody?.shape;
    anchor?.physicsBody?.dispose();
    shape?.dispose();
    anchor?.dispose();
    for (const m of this.loose) m.setParent(null, true);
    if (immediate) {
      this.hinge.rotation.y = this.target;
      for (const m of this.loose) m.setEnabled(false);
    } else this.fall = 1;
  }

  update(dt: number): void {
    if (!this.opened) return;
    const step = Math.sign(this.target - this.hinge.rotation.y) * dt * 0.9;
    if (Math.abs(this.target - this.hinge.rotation.y) <= Math.abs(step))
      this.hinge.rotation.y = this.target;
    else this.hinge.rotation.y += step;
    if (this.fall > 0) {
      this.fall = Math.max(0, this.fall - dt * 1.4);
      for (const m of this.loose) {
        m.position.y -= dt * (2.4 - this.fall * 2);
        m.rotation.z += dt * 1.3;
        if (this.fall === 0) m.setEnabled(false);
      }
    }
  }
}

/** The episode's locked doors, their sounds, and the crowbar's place in them. */
export class ClinicDoors {
  readonly doors = new Map<DoorId, ClinicDoor>();
  private sounds: Partial<Record<"pry" | "chain" | "hasp" | "creak", StaticSound>> = {};

  constructor(scene: Scene) {
    for (const id of Object.keys(DOORS) as DoorId[]) {
      const root = scene.getTransformNodeByName(`interact_door_${id}`);
      if (root) this.doors.set(id, new ClinicDoor(scene, id, root));
      else console.warn(`[Episode 3] door ${id} is missing from the area`);
    }
  }

  async load(audio: AudioSystem | null | undefined): Promise<void> {
    if (!audio) return;
    const rate = audio.context.sampleRate;
    const make = async (name: string, samples: Float32Array, volume: number) =>
      audio.sound(name, audio.buffer(samples, rate), "sfx", volume);
    this.sounds = {
      pry: await make("ep3_door_pry", pryBoards(rate, seededRandom(4101)), 0.9),
      chain: await make("ep3_door_chain", chainRattle(rate, seededRandom(4102)), 0.75),
      hasp: await make("ep3_door_hasp", haspBreak(rate, seededRandom(4103)), 0.85),
      creak: await make("ep3_door_creak", hingeCreak(rate, seededRandom(4104)), 0.6),
    };
  }

  /** Plays the door's own sound, then the hinge a moment later. */
  play(kind: DoorKind): void {
    const first =
      kind === "boarded"
        ? this.sounds.pry
        : kind === "chained"
          ? this.sounds.chain
          : this.sounds.hasp;
    first?.play();
    window.setTimeout(() => this.sounds.creak?.play(), kind === "boarded" ? 1300 : 800);
  }

  update(dt: number): void {
    for (const door of this.doors.values()) door.update(dt);
  }
}
