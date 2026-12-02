import type { Game } from "@/core/Game";
import type { Lamp } from "@/systems/lamp/Lamp";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { HidingWardrobe, WalkerModels } from "./WalkerModels";
import { WardrobeBreath } from "./WardrobeBreath";
import "@/ui/html/walker.css";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";

/** E enters; Space holds breath through slats while the walker inspects outside. */
export class WardrobeHiding {
  readonly breathState = new WardrobeBreath();
  onDoorSound: ((at: Vector3, opening: boolean) => void) | null = null;
  onGasp: (() => void) | null = null;
  onSurvivedInspection: (() => void) | null = null;

  private occupied: HidingWardrobe | null = null;
  private age = 0;
  private opening: string | null = null;
  private openingFor = 0;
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
  ) {
    this.vignette.className = "wardrobe-vignette";
    this.vignette.hidden = true;
    document.body.append(this.vignette);
    for (const w of models.wardrobes) game.interaction.add(`interact_wardrobe_${w.id}`, w.root);
    game.bus.on("interact:focus", ({ id }) => {
      if (id.startsWith("interact_wardrobe_") && !game.hiding)
        game.hints.show("hint.wardrobeEnter", 5);
    });
    game.bus.on("interact:use", ({ id }) => {
      const wardrobe = models.wardrobes.find((w) => id === `interact_wardrobe_${w.id}`);
      if (wardrobe && !game.cutscene && !game.hiding && game.flags.get("ep1.sok.unlocked", false))
        this.enter(wardrobe);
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
        if (!event.repeat && this.age > 0.5) this.exit();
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

  get wardrobe(): HidingWardrobe | null {
    return this.occupied;
  }
  get concealed(): boolean {
    return (
      !!this.occupied &&
      this.age > 0.55 &&
      this.occupied.open < 0.1 &&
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
    if (this.openingFor > 0) {
      this.openingFor -= dt;
      if (this.openingFor <= 0) this.opening = null;
    }
    if (walkerInspecting && this.occupied) this.rattleAge += dt;
    else this.rattleAge = 0;

    this.models.animate(
      dt,
      this.opening,
      walkerInspecting && this.occupied ? this.occupied.id : null,
      this.rattleAge,
    );
    if (!this.occupied) return;
    this.age += dt;
    const step = this.breathState.update(
      dt,
      this.spaceHeld,
      walkerInspecting,
      this.lamp.state === "open",
    );
    if (step.justGasped) this.onGasp?.();
    if (step.discovered) this._discovered = true;
    if (step.justSurvived) this.onSurvivedInspection?.();

    const yaw = this.occupied.yaw;
    const turn = Math.atan2(
      Math.sin(this.game.player.yaw - yaw),
      Math.cos(this.game.player.yaw - yaw),
    );
    this.game.player.yaw = yaw + Math.max(-0.22, Math.min(0.22, turn));
    this.game.player.pitch = Math.max(-0.25, Math.min(0.25, this.game.player.pitch));
    const hint = this.lamp.state === "open" ? "hint.wardrobeLamp" : "hint.wardrobeExit";
    if (hint !== this.hintState) {
      this.hintState = hint;
      this.game.hints.show(hint, 120);
    }
  }

  exit(restorePosition = true): void {
    const w = this.occupied;
    if (!w) return;
    this.occupied = null;
    this.spaceHeld = false;
    this._discovered = false;
    this.breathState.reset();
    this.game.hiding = false;
    this.game.gated.hiding = false;
    this.vignette.hidden = true;
    this.game.atmosphere.nightSight.excludedMeshes =
      this.game.atmosphere.nightSight.excludedMeshes.filter((mesh) => !this.closeMeshes.has(mesh));
    this.closeMeshes.clear();
    this.game.hints.hide();
    this.hintState = "";
    this.opening = w.id;
    this.openingFor = 0.45;
    if (restorePosition) {
      this.onDoorSound?.(w.front, true);
      this.game.player.teleport(w.front, w.yaw);
      this.game.player.pitch = 0;
    }
  }

  private enter(w: HidingWardrobe): void {
    if (Vector3.Distance(this.game.player.feet, w.root.position) > 1.95) return;
    this.game.stopInspecting();
    this.game.satchel.close();
    if (this.game.sketchbook?.isOpen) this.game.sketchbook.toggle();
    this.occupied = w;
    this.spaceHeld = false;
    this._discovered = false;
    this.breathState.reset();
    this.onDoorSound?.(w.front, false);
    // Eye adaptation is a near-camera fill; it must not bleach a door 40 cm away.
    this.closeMeshes = new Set(w.root.getChildMeshes());
    this.game.atmosphere.nightSight.excludedMeshes.push(...this.closeMeshes);
    this.age = 0;
    this.opening = w.id;
    this.openingFor = 0.35;
    this.game.hiding = true;
    this.game.gated.hiding = true;
    this.game.player.teleport(w.root.position, w.yaw);
    this.game.player.pitch = 0;
    this.vignette.hidden = false;
    this.hintState = "";
  }
}
