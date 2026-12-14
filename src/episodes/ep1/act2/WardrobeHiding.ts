import type { Game } from "@/core/Game";
import type { Lamp } from "@/systems/lamp/Lamp";
import type { StringKey } from "@/data/strings";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { HidingWardrobe, WalkerModels } from "./WalkerModels";
import { WardrobeBreath } from "./WardrobeBreath";
import "@/ui/html/walker.css";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";

/** Getting in: to the doors as they open, in and round, the doors shut again (s). */
const ENTER = { atDoors: 0.36, stepIn: 0.42, inside: 0.92, shutFrom: 0.86 } as const;
/** Getting out: the doors first, then a step out (s). */
const LEAVE = { stepOut: 0.36, outside: 0.85 } as const;
const REACH = 2.85;

type Phase = "entering" | "in" | "leaving";

const smooth = (t: number) => {
  const c = Math.max(0, Math.min(1, t));
  return c * c * (3 - 2 * c);
};
const turned = (from: number, to: number, t: number) =>
  from + Math.atan2(Math.sin(to - from), Math.cos(to - from)) * t;

/**
 * The wardrobes: E opens and shuts their doors, and while the Preay is in the house E gets
 * Sora inside. There Space holds her breath, with the walker listening at the slats.
 */
export class WardrobeHiding {
  readonly breathState = new WardrobeBreath();
  onDoorSound: ((at: Vector3, opening: boolean) => void) | null = null;
  onGasp: (() => void) | null = null;
  onSurvivedInspection: (() => void) | null = null;

  private occupied: HidingWardrobe | null = null;
  private phase: Phase = "in";
  private age = 0;
  private readonly from = new Vector3();
  private fromYaw = 0;
  private fromPitch = 0;
  private shutting = false;
  private spaceHeld = false;
  private rattleAge = 0;
  private _discovered = false;
  private readonly vignette = document.createElement("div");
  private hintState = "";
  private closeMeshes = new Set<AbstractMesh>();
  private readonly abort = new AbortController();

  constructor(
    private readonly game: Game,
    private readonly models: WalkerModels,
    private readonly lamp: Lamp,
    /** Is there anything to hide from? Otherwise E only opens the doors, to look inside. */
    private readonly hunted: () => boolean,
  ) {
    this.vignette.className = "wardrobe-vignette";
    this.vignette.hidden = true;
    document.body.append(this.vignette);
    for (const w of models.wardrobes)
      game.interaction.add(`interact_wardrobe_${w.id}`, w.root, w.body.handles);
    game.bus.on("interact:focus", ({ id }) => {
      const wardrobe = this.named(id);
      if (wardrobe && !game.hiding) game.hints.show(this.prompt(wardrobe), 5);
    });
    game.bus.on("interact:use", ({ id }) => {
      const wardrobe = this.named(id);
      if (!wardrobe || game.cutscene || game.hiding) return;
      if (this.hunted()) this.enter(wardrobe);
      else this.swing(wardrobe, !wardrobe.body.isOpen);
    });
    window.addEventListener(
      "keydown",
      (event) => {
        if (!this.occupied || game.cutscene) return;
        if (event.code === "Space") {
          event.preventDefault();
          this.spaceHeld = true;
          return;
        }
        if (!["KeyE", "Escape"].includes(event.code)) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        if (!event.repeat) this.exit();
      },
      { capture: true, signal: this.abort.signal },
    );
    window.addEventListener(
      "keyup",
      (event) => {
        if (event.code === "Space") this.spaceHeld = false;
      },
      { capture: true, signal: this.abort.signal },
    );
    window.addEventListener(
      "blur",
      () => {
        this.spaceHeld = false;
      },
      { signal: this.abort.signal },
    );
    game.scene.onDisposeObservable.addOnce(() => {
      this.abort.abort();
      this.vignette.remove();
    });
  }

  /** The wardrobe Sora is in, or on her way into or out of. */
  get wardrobe(): HidingWardrobe | null {
    return this.occupied;
  }
  /** Inside, the doors shut on her. */
  get inside(): boolean {
    return !!this.occupied && this.phase === "in";
  }
  /** Currently stepping into the wardrobe while the doors are closing. */
  get entering(): boolean {
    return !!this.occupied && this.phase === "entering";
  }
  get concealed(): boolean {
    return (
      this.inside &&
      this.occupied!.body.open < 0.1 &&
      this.lamp.state !== "open" &&
      !this._discovered
    );
  }
  get holdingBreath(): boolean {
    return !!this.occupied && this.breathState.holding;
  }
  get breath(): number {
    return this.breathState.breath;
  }
  /** False when Sora failed breath-hold or gasped while the walker was inspecting the slats. */
  get quiet(): boolean {
    return !this._discovered;
  }

  update(dt: number, walkerInspecting = false): void {
    if (walkerInspecting && this.occupied) this.rattleAge += dt;
    else this.rattleAge = 0;
    this.models.animate(
      dt,
      walkerInspecting && this.occupied ? this.occupied.id : null,
      this.rattleAge,
    );
    const w = this.occupied;
    if (!w) {
      this.keepClear(dt);
      return;
    }
    this.age += dt;
    this.vignette.hidden = w.body.open > 0.35;
    if (this.phase === "entering") {
      this.goIn(w);
      return;
    }
    if (this.phase === "leaving") {
      this.goOut(w);
      return;
    }
    const step = this.breathState.update(
      dt,
      this.spaceHeld,
      walkerInspecting,
      this.lamp.state === "open",
    );
    if (step.justGasped) this.onGasp?.();
    if (step.discovered) this._discovered = true;
    if (step.justSurvived) this.onSurvivedInspection?.();

    const player = this.game.player;
    const turn = Math.atan2(Math.sin(player.yaw - w.yaw), Math.cos(player.yaw - w.yaw));
    player.yaw = w.yaw + Math.max(-0.22, Math.min(0.22, turn));
    player.pitch = Math.max(-0.25, Math.min(0.25, player.pitch));
    const hint = this.lamp.state === "open" ? "hint.wardrobeLamp" : "hint.wardrobeExit";
    if (hint !== this.hintState) {
      this.hintState = hint;
      this.game.hints.show(hint, 120);
    }
  }

  /** Out again by the doors; `false` when she is dragged out (the doors are torn open). */
  exit(byHerself = true): void {
    const w = this.occupied;
    if (!w) return;
    if (!byHerself) {
      this.release();
      return;
    }
    if (this.phase !== "in") return;
    this.phase = "leaving";
    this.age = 0;
    this.spaceHeld = false;
    this.breathState.reset();
    this.fromYaw = this.game.player.yaw;
    this.fromPitch = this.game.player.pitch;
    this.game.hints.hide();
    this.hintState = "";
    w.body.target = 1;
    this.onDoorSound?.(w.front, true);
  }

  /** Both wardrobes shut (a fresh start at the checkpoint). */
  shutAll(): void {
    for (const w of this.models.wardrobes) w.body.open = w.body.target = 0;
  }

  private named(id: string): HidingWardrobe | undefined {
    return this.models.wardrobes.find((w) => id === `interact_wardrobe_${w.id}`);
  }

  private prompt(w: HidingWardrobe): StringKey {
    if (this.hunted()) return "hint.wardrobeEnter";
    return w.body.isOpen ? "hint.wardrobeShut" : "hint.wardrobeOpen";
  }

  private swing(w: HidingWardrobe, open: boolean): void {
    w.body.target = open ? 1 : 0;
    this.onDoorSound?.(w.front, open);
    this.game.hints.show(this.prompt(w), 4);
  }

  private enter(w: HidingWardrobe): void {
    const player = this.game.player;
    if (
      Math.abs(player.feet.y - w.root.position.y) > 1.2 ||
      Vector3.Distance(player.feet, w.root.position) > REACH
    )
      return;
    this.game.stopInspecting();
    this.game.satchel.close();
    if (this.game.sketchbook?.isOpen) this.game.sketchbook.toggle();
    this.game.hints.hide();
    this.hintState = "";
    this.occupied = w;
    this.phase = "entering";
    this.age = 0;
    this.shutting = false;
    this.spaceHeld = false;
    this._discovered = false;
    this.breathState.reset();
    this.from.copyFrom(player.feet);
    this.fromYaw = player.yaw;
    this.fromPitch = player.pitch;
    if (!w.body.isOpen) this.onDoorSound?.(w.front, true);
    w.body.target = 1;
    // Eye adaptation is a near-camera fill; it must not bleach a door 40 cm away.
    this.closeMeshes = new Set(w.body.meshes);
    this.game.atmosphere.nightSight.excludedMeshes.push(...this.closeMeshes);
    this.game.hiding = true;
    this.game.gated.hiding = true;
  }

  private goIn(w: HidingWardrobe): void {
    const player = this.game.player;
    const facing = w.yaw + Math.PI;
    if (this.age < ENTER.stepIn) {
      const t = smooth(this.age / ENTER.atDoors);
      player.teleport(Vector3.Lerp(this.from, w.front, t), turned(this.fromYaw, facing, t));
      player.pitch = this.fromPitch * (1 - t);
      return;
    }
    const t = smooth((this.age - ENTER.stepIn) / (ENTER.inside - ENTER.stepIn));
    // Round by her right, so that she ends with her back to the clothes.
    player.teleport(Vector3.Lerp(w.front, w.root.position, t), facing + Math.PI * t);
    player.pitch = 0;
    if (this.age >= ENTER.shutFrom && !this.shutting) {
      this.shutting = true;
      w.body.target = 0;
      this.onDoorSound?.(w.front, false);
    }
    if (this.age >= ENTER.inside && w.body.open <= 0) {
      player.teleport(w.root.position, w.yaw);
      this.phase = "in";
    }
  }

  private goOut(w: HidingWardrobe): void {
    const player = this.game.player;
    const t = smooth((this.age - LEAVE.stepOut) / (LEAVE.outside - LEAVE.stepOut));
    player.teleport(Vector3.Lerp(w.root.position, w.front, t), turned(this.fromYaw, w.yaw, t));
    player.pitch = this.fromPitch * (1 - t);
    if (this.age < LEAVE.outside) return;
    player.teleport(w.front, w.yaw);
    w.body.target = 0;
    this.onDoorSound?.(w.front, false);
    this.release();
  }

  private release(): void {
    this.occupied = null;
    this.phase = "in";
    this.spaceHeld = false;
    this._discovered = false;
    this.breathState.reset();
    this.game.hiding = false;
    this.game.gated.hiding = false;
    this.vignette.hidden = true;
    const nightSight = this.game.atmosphere.nightSight;
    nightSight.excludedMeshes = nightSight.excludedMeshes.filter(
      (mesh) => !this.closeMeshes.has(mesh),
    );
    this.closeMeshes.clear();
    this.game.hints.hide();
    this.hintState = "";
  }

  /** Sora steps back out of the way of swinging doors. */
  private keepClear(dt: number): void {
    const player = this.game.player;
    for (const { body } of this.models.wardrobes) {
      const to = body.pushBack(player.feet, dt);
      if (to) player.teleport(to);
    }
  }
}
