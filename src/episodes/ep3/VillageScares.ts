import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Game } from "@/core/Game";
import type { Lightning } from "@/render/weather/Lightning";
import type { VillageSoundscape } from "./VillageSoundscape";
import type { VillageStage } from "./VillageProgress";

/**
 * The drowned woman's six scares (Episode 3, November 2026), two to an act, each played
 * once and remembered in the save (`ep3.scare.<id>`):
 *
 * - market_flash: the market at dusk; a lightning flash shows her standing on the lake
 *   past the west end of the alley, gone in the next instant.
 * - oar_hair: halfway across, she surfaces at the side of the boat.
 * - delivery_net: the delivery room where she died: lightning, she is at the bed, then
 *   she is in Sora's face.
 * - corridor_sheets: after the second fuse, the flood in the north corridor heaves and she
 *   rises out of it and lunges.
 * - vault_behind: in Sok's vault she stands behind Sora until Sora turns round.
 * - roof_ankle: on the roofs, something grabs at Sora's ankle from below.
 */
export type ScareId =
  "market_flash" | "oar_hair" | "delivery_net" | "corridor_sheets" | "vault_behind" | "roof_ankle";
export const SCARES: readonly ScareId[] = [
  "market_flash",
  "oar_hair",
  "delivery_net",
  "corridor_sheets",
  "vault_behind",
  "roof_ankle",
];

/** What the scares read of the game each frame (game axes). */
export type ScareState = {
  stage: VillageStage;
  feet: { x: number; y: number; z: number };
  /** Horizontal unit vector Sora looks along. */
  facing: { x: number; z: number };
  crossing: number;
  fuses: number;
  metLok: boolean;
  /** Seconds Sora has spent in the vault this visit. */
  vaultSeconds: number;
  seen: (id: ScareId) => boolean;
};

const within = (p: { x: number; z: number }, x0: number, x1: number, z0: number, z1: number) =>
  p.x > x0 && p.x < x1 && p.z > z0 && p.z < z1;

/** The vault (under the pump house), in game axes. */
export const VAULT = { x0: -5, x1: 5, z0: -27.6, z1: -22 } as const;

/** The scare due now, if any: the first not yet seen whose moment has come. */
export function dueScare(s: ScareState): ScareId | null {
  const f = s.feet;
  const rules: Record<ScareId, () => boolean> = {
    // The west end of the alley, looking out over the lake.
    market_flash: () =>
      s.stage === "market" &&
      s.metLok &&
      f.x < -76.5 &&
      within(f, -85, -76.5, -4.8, -1.7) &&
      s.facing.x < -0.6,
    oar_hair: () => s.stage === "crossing" && s.crossing >= 0.5,
    delivery_net: () => s.stage === "clinic" && f.y < 1 && within(f, -26, -15, -4, 2),
    corridor_sheets: () =>
      s.stage === "clinic" && s.fuses >= 2 && f.y < 1 && within(f, -5, 5, -12, -9),
    vault_behind: () =>
      s.stage === "vault" &&
      f.y < 0.3 &&
      within(f, VAULT.x0, VAULT.x1, VAULT.z0, VAULT.z1) &&
      s.vaultSeconds >= 4,
    // Halfway along the second roof bridge.
    roof_ankle: () => s.stage === "escape" && Math.hypot(f.x + 18, f.z + 11.5) < 1.6,
  };
  for (const id of SCARES) if (!s.seen(id) && rules[id]()) return id;
  return null;
}

type Beat = { id: ScareId; time: number; phase: number; anchor: Vector3; yaw: number };

/** Stages a scare with Kanha's figure, the storm, the dread score and the camera. */
export class VillageScares {
  private beat: Beat | null = null;
  private readonly reduced = matchMedia("(prefers-reduced-motion: reduce)");

  constructor(
    private readonly game: Game,
    private readonly kanha: TransformNode,
    private readonly lightning: Lightning,
    private readonly sounds: VillageSoundscape,
  ) {}

  /** True while a scare holds Kanha's figure (the spirit's own placement waits). */
  get active(): boolean {
    return this.beat !== null;
  }

  update(dt: number, s: ScareState): void {
    if (!this.beat) {
      const id = dueScare(s);
      if (id) this.start(id, s);
      return;
    }
    const b = this.beat;
    b.time += dt;
    this.play(b, s);
  }

  private start(id: ScareId, s: ScareState): void {
    this.game.flags.set(`ep3.scare.${id}`, true);
    const f = new Vector3(s.feet.x, s.feet.y, s.feet.z);
    const fwd = new Vector3(s.facing.x, 0, s.facing.z);
    const anchor =
      id === "market_flash"
        ? new Vector3(-95, -0.12, -3.2)
        : id === "oar_hair"
          ? f.add(new Vector3(fwd.z, 0, -fwd.x).scale(1.15)).add(fwd.scale(0.6))
          : id === "delivery_net"
            ? new Vector3(-19.1, -0.5, -0.3) // at the foot of the bed, clear of the net
            : id === "corridor_sheets"
              ? f.add(fwd.scale(3.2))
              : id === "vault_behind"
                ? f.subtract(fwd.scale(1.3))
                : f.add(new Vector3(fwd.z, 0, -fwd.x).scale(0.9)).add(new Vector3(0, -2.3, 0));
    this.beat = { id, time: 0, phase: 0, anchor, yaw: 0 };
    const snd = this.sounds;
    if (id === "market_flash") {
      this.lightning.strike();
      snd.sting("shock", 0.55);
      snd.thunderSoon(0.5, 1);
    } else if (id === "oar_hair") {
      this.lightning.strike();
      snd.burst();
      snd.sting("shock", 0.9);
      this.game.atmosphere?.scare();
    } else if (id === "delivery_net") {
      this.lightning.strike();
      snd.sting("rise", 0.8);
      snd.thunderSoon(0.3, 1);
    } else if (id === "corridor_sheets") {
      snd.burst();
      snd.sting("rise", 0.9);
    } else if (id === "roof_ankle") {
      snd.burst();
      snd.sting("drop", 1);
      this.game.atmosphere?.scare();
      this.lightning.strike();
    }
    this.show(anchor, s.feet, false);
  }

  private show(at: Vector3, look: { x: number; z: number }, hide: boolean): void {
    this.kanha.setEnabled(!hide);
    if (hide) return;
    this.kanha.setAbsolutePosition(at);
    this.kanha.rotation.y = Math.atan2(look.x - at.x, look.z - at.z);
    this.kanha.rotation.z = 0;
  }

  /** Close to: drowned grey-green skin and slick dark hair. */
  private drowned: { mat: PBRMaterial; albedo: Color3; rough: number }[] | null = null;
  private drown(on: boolean): void {
    if (on && !this.drowned) {
      const seen = new Set<PBRMaterial>();
      for (const m of this.kanha.getChildMeshes())
        if (m.material instanceof PBRMaterial && !seen.has(m.material)) seen.add(m.material);
      this.drowned = [...seen].map((mat) => ({
        mat,
        albedo: mat.albedoColor.clone(),
        rough: mat.roughness ?? 1,
      }));
      for (const { mat } of this.drowned) {
        const eye = /eye|sclera|iris|pupil/i.test(mat.name);
        mat.albedoColor = eye
          ? new Color3(0.55, 0.58, 0.5)
          : mat.albedoColor.multiply(new Color3(0.34, 0.42, 0.38));
        mat.roughness = 0.25;
      }
    } else if (!on && this.drowned) {
      for (const { mat, albedo, rough } of this.drowned) {
        mat.albedoColor = albedo;
        mat.roughness = rough;
      }
      this.drowned = null;
    }
  }

  /** Kanha's face half a metre in front of the camera, at eye level. */
  private inFace(): Vector3 {
    const cam = this.game.camera.globalPosition;
    const dir = this.game.camera.getDirection(new Vector3(0, 0, 1));
    dir.y = 0;
    dir.normalize();
    return cam.add(dir.scale(0.48)).add(new Vector3(0, -1.47, 0));
  }

  private lunge(): void {
    this.drown(true);
    this.sounds.shriek();
    this.sounds.sting("shock", 1);
    this.game.atmosphere?.scare();
    const cam = this.game.camera.globalPosition;
    this.show(this.inFace(), cam, false);
  }

  private end(): void {
    this.drown(false);
    this.kanha.setEnabled(false);
    this.beat = null;
  }

  private play(b: Beat, s: ScareState): void {
    const t = b.time;
    const cam = this.game.camera.globalPosition;
    switch (b.id) {
      case "market_flash":
        // Seen only while the flash lights her.
        this.show(b.anchor, s.feet, this.lightning.level < 0.15 && t > 0.15);
        if (t > 1.3) this.end();
        break;
      case "oar_hair": {
        const rise = Math.min(1, t / 0.35),
          sink = Math.max(0, (t - 1.3) / 0.6);
        const y = -1.75 + 0.85 * rise - 1.2 * sink;
        this.show(new Vector3(b.anchor.x, y, b.anchor.z), cam, false);
        if (t > 1.9) this.end();
        break;
      }
      case "delivery_net":
        if (b.phase === 0) {
          this.show(b.anchor, s.feet, false);
          if (t > 1.1) {
            b.phase = 1;
            this.lunge();
          }
        } else {
          this.show(this.inFace(), cam, false);
          if (t > 1.5) this.end();
        }
        break;
      case "corridor_sheets":
        if (b.phase === 0) {
          const rise = Math.min(1, t / 0.6);
          this.show(new Vector3(b.anchor.x, -2.2 + 1.7 * rise, b.anchor.z), cam, false);
          if (t > 1.1) {
            b.phase = 1;
            this.lunge();
          }
        } else {
          this.show(this.inFace(), cam, false);
          if (t > 1.5) this.end();
        }
        break;
      case "vault_behind": {
        if (b.phase === 0) {
          this.show(b.anchor, cam, false);
          const dir = this.game.camera.getDirection(new Vector3(0, 0, 1));
          const to = b.anchor
            .add(new Vector3(0, 1.5, 0))
            .subtract(cam)
            .normalize();
          if (Vector3.Dot(dir, to) > 0.75) {
            b.phase = 1;
            b.time = 0;
            this.lunge();
          } else if (t > 14) this.end();
        } else {
          this.show(this.inFace(), cam, false);
          if (t > 0.45) this.end();
        }
        break;
      }
      case "roof_ankle": {
        this.show(b.anchor, cam, t > 0.7);
        if (!this.reduced.matches && t < 0.5)
          this.game.player.pitch = Math.min(
            1.2,
            this.game.player.pitch + 0.9 * (1 - t / 0.5) * 0.05,
          );
        if (t > 1.0) this.end();
        break;
      }
    }
  }
}
