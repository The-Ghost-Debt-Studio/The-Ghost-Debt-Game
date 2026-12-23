import { describe, expect, it } from "vitest";
import { Flags } from "@/core/Flags";
import { ArrivalProgress } from "@/episodes/ep1/act1/ArrivalProgress";
import { VigilProgress } from "@/episodes/ep1/act1/VigilProgress";
import { seesVillageRoadOrShop } from "@/episodes/ep1/data/arrival";

const reload = (flags: Flags) => {
  const restored = new Flags();
  restored.load(structuredClone(flags.toJSON()));
  return restored;
};
describe("phone arrival", () => {
  it("keeps Vuthy present when reloading his dawn journal conversation", () => {
    const flags = new Flags();
    flags.set("ep1.vigil.started", true);
    flags.set("ep1.resolution.started", true);
    flags.set("ep1.vuthy.left", false);
    new ArrivalProgress(flags);
    expect(flags.get("ep1.vuthy.left", true)).toBe(false);
  });
  it("keeps the vigil stopped until the whole phone call finishes", () => {
    const flags = new Flags();
    const arrival = new ArrivalProgress(flags);
    expect(flags.get("ep1.vuthy.left", false)).toBe(true);
    flags.set("ep1.arrival.noteRead", true);
    flags.set("ep1.betel.asked", true); // interrupted during the call
    const saved = reload(flags);
    const resumed = new ArrivalProgress(saved);
    expect(resumed.called).toBe(false);
    const vigil = new VigilProgress(saved, 660);
    vigil.update(1000);
    expect(saved.get("ep1.incense.cyclePassed", false)).toBe(false);
    resumed.finishCall();
    expect(new ArrivalProgress(reload(saved)).called).toBe(true);
    expect(arrival.called).toBe(false);
  });
  it("never replenishes collected or spent prepared matches on reload", () => {
    const flags = new Flags();
    const arrival = new ArrivalProgress(flags);
    expect(arrival.takeMatches()).toBe(true);
    expect(arrival.takeMatches()).toBe(false);
    expect(new ArrivalProgress(reload(flags)).takeMatches()).toBe(false);
  });
  it("waits for the prepared matchbox before the Act II handover", () => {
    const flags = new Flags();
    const arrival = new ArrivalProgress(flags);
    arrival.finishCall();
    flags.set("ep1.betel.done", true);
    flags.set("ep1.village.puzzlesActive", true);
    flags.set("ep1.puzzle.clock.solved", true);
    flags.set("ep1.shrineRite.page", true);
    const vigil = new VigilProgress(flags, 660);
    vigil.update(660);
    expect(vigil.ready(true, true)).toBe(false);
    arrival.takeMatches();
    expect(vigil.ready(true, true)).toBe(true);
  });
  it("preserves older completed-offering saves without duplicate matches or a new phone gate", () => {
    const flags = new Flags();
    flags.set("ep1.vigil.started", true);
    flags.set("ep1.betel.done", true);
    const arrival = new ArrivalProgress(flags);
    expect(arrival.called).toBe(true);
    expect(arrival.taken).toBe(true);
    expect(arrival.takeMatches()).toBe(false);
    const vigil = new VigilProgress(flags, 660);
    vigil.update(660);
    // Legacy save without village.puzzlesActive advances cleanly without forcing new puzzles
    expect(vigil.ready(true, true)).toBe(true);
    flags.set("ep1.village.puzzlesActive", true);
    expect(vigil.ready(true, true)).toBe(false);
    flags.set("ep1.puzzle.clock.solved", true);
    expect(vigil.ready(true, true)).toBe(false);
    flags.set("ep1.shrineRite.page", true);
    expect(vigil.ready(true, true)).toBe(true);
  });
});

describe("village arrival road/shop sight gate", () => {
  const spawn = { x: 0, z: 42.6 };
  const spawnYaw = Math.PI; // facing north (-Z) toward the locked gate

  it("stays silent on first load before the camera rotates", () => {
    expect(seesVillageRoadOrShop(spawn, spawnYaw, 0, spawnYaw)).toBe(false);
    // Tiny jitter (< 14 deg) still does not trigger
    expect(seesVillageRoadOrShop(spawn, spawnYaw + 0.1, 0, spawnYaw)).toBe(false);
  });

  it("triggers when Sora rotates around to look at the lit road or a roadside shop", () => {
    // Turn south (+Z) toward the road and Noodle Shop (Shop 0)
    expect(seesVillageRoadOrShop(spawn, 0, 0, spawnYaw)).toBe(true);
    // Turn east-southeast toward Barber Shop (Shop 5 at 11.72, 45.42)
    expect(seesVillageRoadOrShop(spawn, Math.PI * 0.44, 0, spawnYaw)).toBe(true);
    // Turn west-southwest toward Dentist Shop (Shop 6 at -11.69, 44.48)
    expect(seesVillageRoadOrShop(spawn, -Math.PI * 0.45, 0, spawnYaw)).toBe(true);
  });

  it("does not trigger while looking straight at the ground or sky", () => {
    expect(seesVillageRoadOrShop(spawn, 0, 1.2, spawnYaw)).toBe(false);
    expect(seesVillageRoadOrShop(spawn, 0, -1.2, spawnYaw)).toBe(false);
  });
});
