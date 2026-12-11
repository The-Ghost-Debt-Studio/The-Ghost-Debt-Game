import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import type { Area } from "@/core/areaLoader";
import { IncenseSmoke, type Plume } from "@/shared/IncenseSmoke";
import { jossMaterial, refineSticks, type PlainSticks } from "@/shared/JossSticks";
import type { Draught } from "../data/draught";
import { WREATH_INCENSE } from "../data/funeral";

const STICKS = /^(.*)_offering_joss_stick$/;
/** Incense that stands unlit until its altar is served (VillagePuzzles). */
const WARD = /^ward_solved_([a-z]+)_incense_M_r7_incense_stick$/;
const KANHA = "r6_kanha_incense";
const TENDED = /^interact_incense_\d$/;
/** Incense the house and the shrine burn (tools/areas/house_review.py, village_review.py). */
const SMOKE_MARKER = /^incense_smoke_/;
/** A pot of a dozen sticks shows the smoke of its tallest few: more is only a blur. */
const POT = 0.16;
const PER_POT = 3;

/** The smoke takes no light: it is coloured as the candles light it in the dark. */
export const CANDLELIT_SMOKE = new Color3(0.44, 0.37, 0.29);
/** Out in the yard there is more moon than candle. */
const YARD_SMOKE = new Color3(0.3, 0.33, 0.35);
/** What Sora's lamp adds to smoke close by it, and how far that reaches (m). */
const LAMP_SMOKE = new Color3(0.8, 0.69, 0.53);
const LAMP_REACH = 5;

export interface BurningTip {
  at: Vector3;
  /** The altar this stands on, when it burns only once that is served. */
  ward?: string;
}

/**
 * Remakes the plain sticks of the level's altars, pots and shrines (JossSticks.ts) before the
 * level is batched. Gives every burning tip.
 */
export function refineVillageIncense(scene: Scene, container: AssetContainer): BurningTip[] {
  const named = new Map(container.meshes.map((m) => [m.name, m]));
  const part = (name: string): Mesh | null => {
    const mesh = named.get(name);
    return mesh instanceof Mesh && mesh.isEnabled() && mesh.getTotalVertices() > 0 ? mesh : null;
  };
  // In the four pots Sora tends only her own sticks burn (Vigil.ts), so that she can see at a
  // glance when they are out: the older stubs round them are dead.
  const tended = container.transformNodes
    .filter((n) => TENDED.test(n.name))
    .map((n) => {
      n.computeWorldMatrix(true);
      return n.getAbsolutePosition();
    });
  const dead = (foot: Vector3): boolean =>
    tended.some((p) => Math.hypot(p.x - foot.x, p.z - foot.z) < POT);
  const tips: BurningTip[] = [];
  const refine = (name: string, plain: PlainSticks, ward?: string): void => {
    const made = refineSticks(scene, name, { ...plain, dead }, jossMaterial(scene));
    if (!made) return;
    container.meshes.push(made.mesh);
    for (const mesh of made.spent) {
      container.meshes.splice(container.meshes.indexOf(mesh), 1);
      mesh.dispose();
    }
    for (const at of made.tips) tips.push({ at, ward });
  };
  for (const name of named.keys()) {
    const sticks = part(name);
    if (!sticks) continue;
    const set = STICKS.exec(name);
    if (set) {
      refine(`${set[1]}_incense`, {
        sticks: [sticks],
        // The spirit house keeps its ash with its other small offerings.
        ash: part(`${set[1]}_offering_ash`) ?? part(`${set[1]}_offering_palette`),
        char: part(`${set[1]}_offering_char`),
      });
      continue;
    }
    const ward = WARD.exec(name);
    const base = ward ? `ward_solved_${ward[1]}_incense` : KANHA;
    if (!ward && name !== `${KANHA}_M_r7_incense_stick`) continue;
    const red = part(`${base}_M_r7_incense_red`);
    refine(
      `${base}_joss`,
      { sticks: red ? [red, sticks] : [sticks], lit: !!ward, radius: ward ? 0.0026 : undefined },
      ward?.[1],
    );
  }
  // The brass pot before Sok's photograph: its older sticks are part of the pot's own model.
  const brass = container.meshes.filter(
    (m): m is Mesh => m instanceof Mesh && m.name.startsWith("hall_altar_brassware"),
  );
  const rods = brass.find((m) => m.material?.name === "M_incense");
  if (rods)
    refine("hall_altar_brassware_incense", {
      sticks: [rods],
      ash: brass.find((m) => m.material?.name === "M_hall_altar_ash"),
      whole: true,
      gap: 0.01,
    });
  return tips;
}

/** All the incense smoke of the village, under the house, on the altars and at the shrines. */
export class VillageIncense {
  readonly smoke: IncenseSmoke;
  private lamp = 0;
  private readonly plumes: { plume: Plume; ward?: string; gust: number }[] = [];

  constructor(scene: Scene, area: Area, tips: readonly BurningTip[], low: boolean) {
    this.smoke = new IncenseSmoke(scene, { low });
    // The four corner pots smoke from the sticks Sora keeps alight (Vigil.ts).
    const kept = area.level.interactables.filter((m) => m.extras.action === "tend");
    for (const { at, ward } of [...tips].sort((a, b) => b.at.y - a.at.y)) {
      if (kept.some(({ position: p }) => Math.hypot(p.x - at.x, p.z - at.z) < POT)) continue;
      this.add(at, ward);
    }
    // Where the level has smoke but no stick of its own: the burner on the offering table, the
    // two pots before the wreath, and any altar whose sticks were not found.
    const places = WREATH_INCENSE.map((p) => p.clone());
    for (const [id, marker] of area.level.markers) {
      if (SMOKE_MARKER.test(id)) places.push(marker.position);
      else if (id === "main_burner") places.push(marker.position.add(new Vector3(0, 0.12, 0)));
    }
    for (const at of places)
      if (!this.plumes.some((p) => Vector3.Distance(p.plume.at, at) < 0.35)) this.add(at);
  }

  add(at: Vector3, ward?: string): void {
    if (this.plumes.filter((p) => Vector3.Distance(p.plume.at, at) < POT).length >= PER_POT) return;
    const inside = at.z < -10 && at.z > -30;
    const plume = this.smoke.add(at, inside ? CANDLELIT_SMOKE : YARD_SMOKE, ward ? 0 : 1);
    this.plumes.push({ plume, ward, gust: 0 });
  }

  /** The air Sora stirs pushes the smoke near her aside; it thins as the vigil's incense dies. */
  update(
    dt: number,
    level: number,
    draught: Draught,
    eye: Vector3,
    lamp: boolean,
    served: (ward: string) => boolean,
  ): void {
    this.lamp += ((lamp ? 1 : 0) - this.lamp) * Math.min(1, dt * 4);
    for (const { plume, dark } of this.smoke.shown) {
      const near = Math.max(0, 1 - Vector3.Distance(plume.at, eye) / LAMP_REACH);
      LAMP_SMOKE.scaleToRef(this.lamp * near * near, plume.tint).addToRef(dark, plume.tint);
    }
    for (const p of this.plumes) {
      const { plume } = p;
      plume.strength = p.ward ? (served(p.ward) ? 1 : 0) : Math.max(0.35, level);
      if (Math.abs(plume.at.x - eye.x) + Math.abs(plume.at.z - eye.z) > 16) continue;
      const { x, y, z } = plume.at;
      const target = draught.at(x, y - 0.2, z);
      p.gust += (target - p.gust) * Math.min(1, dt * (target > p.gust ? 9 : 1.6));
      if (p.gust < 0.01) {
        plume.push.setAll(0);
        plume.rise = 1;
        continue;
      }
      const push = draught.push(x, z);
      plume.push.set(push.x * 0.3 * p.gust, 0, push.z * 0.3 * p.gust);
      plume.rise = 1 - 0.45 * p.gust;
    }
    this.smoke.update(dt, eye);
  }

  dispose(): void {
    this.smoke.dispose();
  }
}
