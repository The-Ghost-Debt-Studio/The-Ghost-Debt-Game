import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { t } from "@/data/strings";
import { Lamp } from "./Lamp";
import { HeldLamp } from "@/player/HeldLamp";
import type { Game } from "@/core/Game";
import type { PointLight } from "@babylonjs/core/Lights/pointLight";
import type { StringKey } from "@/data/strings";

export interface ExpeditionLights {
  readonly lamp: PointLight;
  update(dt: number, flame: number): void;
}

/** The same physical lantern as Episode 1, with Sophal's sliding shutter. */
export class LanternEquipment {
  readonly lamp: Lamp;
  held!: HeldLamp;
  memory = false;
  private time = 0;
  private striking = false;
  private raised = false;
  private readonly abort = new AbortController();
  private readonly satchelCleanups: (() => void)[] = [];
  private shutter: ReturnType<typeof CreateCylinder> | null = null;
  private afterLit: (() => void) | null = null;
  constructor(
    private readonly game: Game,
    private readonly lights: ExpeditionLights,
    private readonly matchHint = "No matches left. Sophal keeps extra matches on his table.",
  ) {
    // Out until Sora strikes a match, as in Episode 1 (no hands show until it burns).
    this.lamp = new Lamp(game.bus, game.savedLamp?.oil ?? 1, game.savedLamp?.state ?? "out");
    this.lamp.restoreAtLeast(0.5);
    this.satchelCleanups.push(
      game.registerSatchelItemNote("lamp", () => {
        const pct = Math.round(this.lamp.oil * 100);
        const state =
          this.lamp.state === "shuttered"
            ? "Covered"
            : this.lamp.burning
              ? "On"
              : this.lamp.oil <= 0
                ? "Empty"
                : "Off";
        return `Lamp oil: ${pct}% · ${state}. F to turn on/off, X to cover.`;
      }),
      game.registerSatchelItemAction("oil", () => ({
        label: this.lamp.oil >= 0.9 ? t("satchel.action.lampFull") : t("satchel.action.refill"),
        enabled: this.lamp.oil < 0.9 && game.inventory.has("oil"),
        perform: () => {
          if (this.lamp.oil < 0.9 && game.inventory.remove("oil")) {
            this.lamp.refill();
            game.hands.animate("pour");
            game.refreshSatchel();
          }
        },
      })),
    );
  }
  get visibleFlame(): number {
    return this.memory ? 0.32 : this.lamp.state === "open" ? this.lamp.flame(this.time) : 0;
  }
  async load(): Promise<void> {
    const g = this.game;
    this.held = await HeldLamp.load(g.scene, g.camera);
    g.hands.attachLamp(this.held.root, () => this.memory || this.lamp.burning);
    this.lights.lamp.excludedMeshes.push(...this.held.meshes, ...g.hands.meshes);
    // A real opaque sleeve closes over the chimney; its state also extinguishes exterior light.
    const material = this.held.meshes.find((m) => /brass/i.test(m.material?.name ?? ""))?.material;
    this.shutter = CreateCylinder(
      "lamp_sliding_shutter",
      { diameter: 0.15, height: 0.22, tessellation: 24 },
      g.scene,
    );
    this.shutter.parent = this.held.root;
    this.shutter.position.set(0, 0.13, 0);
    this.shutter.material = material ?? null;
    this.shutter.renderingGroupId = 1;
    this.shutter.isPickable = false;
    this.lights.lamp.excludedMeshes.push(this.shutter);
    window.addEventListener(
      "keydown",
      (e) => {
        if (!e.repeat) void this.key(e.code);
      },
      { signal: this.abort.signal },
    );
    window.addEventListener(
      "mousedown",
      (e) => {
        if (e.button === 2 && g.input.pointerLocked) this.raised = true;
      },
      { signal: this.abort.signal },
    );
    window.addEventListener(
      "mouseup",
      (e) => {
        if (e.button === 2) this.raised = false;
      },
      { signal: this.abort.signal },
    );
    window.addEventListener(
      "blur",
      () => {
        this.raised = false;
      },
      { signal: this.abort.signal },
    );
    g.scene.onDisposeObservable.addOnce(() => this.dispose());
    window.addEventListener(
      "contextmenu",
      (e) => {
        if (g.input.pointerLocked) e.preventDefault();
      },
      { signal: this.abort.signal },
    );
  }
  /**
   * A scene's first hints: with the lamp out, Episode 1's "F to light the lamp" first,
   * and the scene's controls once it burns; with it lit, the controls straight away.
   */
  introduce(controls: StringKey): void {
    const g = this.game;
    if (this.lamp.burning) {
      g.hints.show(controls, 12);
      return;
    }
    g.hints.show("hint.lamp", 20);
    this.afterLit = () => g.hints.show(controls, 12);
  }
  update(dt: number): void {
    const g = this.game;
    this.time += dt;
    if (
      !this.memory &&
      !g.cutscene &&
      !document.hidden &&
      !g.satchel.isOpen &&
      !g.sketchbook?.isOpen &&
      g.input.pointerLocked
    )
      this.lamp.update(dt);
    this.held.update(dt, this.visibleFlame, this.lamp.oil, this.raised, g.player.speed);
    if (this.shutter) this.shutter.setEnabled(!this.memory && this.lamp.state === "shuttered");
    this.lights.update(dt, this.visibleFlame);
  }
  async key(code: string): Promise<void> {
    const g = this.game;
    if (this.memory || g.cutscene || g.gated.reading || g.satchel.isOpen || !g.input.pointerLocked)
      return;
    if (code === "KeyX") {
      this.lamp.toggleShutter();
      void g.subtitles.say(
        "Sora",
        this.lamp.state === "shuttered"
          ? "Lamp cover closed. The flame is still burning."
          : "Lamp cover open.",
        2,
      );
      return;
    }
    if (code === "KeyF") {
      if (this.striking) return;
      if (this.lamp.burning) {
        this.lamp.putOut();
        return;
      }
      if (this.lamp.oil <= 0) {
        void g.subtitles.say("Sora", "The lamp is out of oil. Press R to refill it.", 3);
        return;
      }
      if (!g.inventory.remove("matches")) {
        void g.subtitles.say("Sora", this.matchHint, 3);
        return;
      }
      this.striking = true;
      g.hands.animate("strike");
      await new Promise((r) => setTimeout(r, 550));
      this.striking = false;
      if (!this.lamp.light()) return;
      g.hints.performed("hint.lamp");
      this.afterLit?.();
      this.afterLit = null;
    }
    if (code === "KeyR" && this.lamp.oil < 0.9 && g.inventory.remove("oil")) {
      this.lamp.refill();
      g.hands.animate("pour");
    }
  }
  dispose(): void {
    for (const cleanup of this.satchelCleanups) cleanup();
    this.satchelCleanups.length = 0;
    this.abort.abort();
    this.held.dispose();
    this.shutter?.dispose();
  }
}
