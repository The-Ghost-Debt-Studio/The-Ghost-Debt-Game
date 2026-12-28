import { expect, it, vi } from "vitest";
import { Prologue } from "@/episodes/ep1/prologue/Prologue";
import { DreadScore } from "@/audio/DreadScore";
import { PhoneBell } from "@/episodes/ep1/audio/PhoneBell";
import { Flags } from "@/core/Flags";

it("blocks non-desk pickups before answering the phone (desk items first, then answer call)", () => {
  const owned = new Set<string>();
  const take = vi.fn();
  const state = {
    game: {
      flags: new Flags(),
      inventory: { has: (item: string) => owned.has(item) },
      hints: { show: vi.fn() },
    },
    ringing: false,
    waiting: new Map(),
    deskDone: Reflect.get(Prologue.prototype, "deskDone") as () => boolean,
    preCallBlockHint: Reflect.get(Prologue.prototype, "preCallBlockHint") as () => string | null,
    take,
    node: () => null,
  };
  const use = Reflect.get(Prologue.prototype, "onUse") as (this: typeof state, id: string) => void;

  // Before collecting desk & drawer items, satchel/lamp cannot be picked up.
  use.call(state, "interact_satchel");
  expect(state.game.hints.show).toHaveBeenLastCalledWith("hint.finishDeskFirst", 6);
  expect(take).not.toHaveBeenCalled();

  use.call(state, "interact_telephone");
  expect(state.game.hints.show).toHaveBeenLastCalledWith("hint.finishDeskFirst", 8);

  // Once desk & drawer items are collected and the phone is ringing, still block satchel/lamp.
  owned.add("sketchbook");
  owned.add("matches");
  owned.add("letters");
  state.ringing = true;
  use.call(state, "interact_lamp");
  expect(state.game.hints.show).toHaveBeenLastCalledWith("hint.answerPhoneFirst", 6);
  expect(take).not.toHaveBeenCalled();

  // After answering the phone, satchel/lamp are unlocked and collectible.
  state.ringing = false;
  state.game.flags.set("ep1.phone.answered", true);
  use.call(state, "interact_lamp");
  expect(take).toHaveBeenCalledWith("interact_lamp", "lamp", undefined);
});

it("rings the phone immediately once desk & drawer items are collected, then unlocks packing & gate key", async () => {
  let bookOpen = false;
  let satchelOpen = true;
  const order: string[] = [];
  const state = {
    game: {
      cutscene: false,
      input: { lockPointer: vi.fn() },
      player: { inputEnabled: false },
      audio: null,
      fade: { to: vi.fn(), waitForEnter: vi.fn() },
      interaction: { allow: () => true },
      flags: new Flags(),
      inventory: { has: () => true },
      satchel: {
        close: () => {
          satchelOpen = false;
        },
      },
      sketchbook: {
        written: new Set<string>(),
        write: () => {
          bookOpen = true;
          order.push("write");
        },
        restore: (ids: string[]) => {
          state.game.sketchbook.written = new Set(ids);
          order.push("restore");
        },
        close: () => {
          bookOpen = false;
          order.push("close");
        },
      },
      hints: { show: vi.fn() },
    },
    lights: { strike: vi.fn(), snuffCandle: vi.fn() },
    ink: { inkLine: vi.fn(), spill: vi.fn() },
    sfx: new Map(),
    score: new DreadScore(null),
    bell: new PhoneBell(null),
    ringing: false,
    objectives: { show: vi.fn(), hide: vi.fn() },
    packingList: () => [],
    quests: { complete: () => true, hasGateKey: () => false, objectives: () => [] },
    deskDone: Reflect.get(Prologue.prototype, "deskDone") as () => boolean,
    preCallBlockHint: Reflect.get(Prologue.prototype, "preCallBlockHint") as () => string | null,
    showObjectives: Reflect.get(Prologue.prototype, "showObjectives") as () => void,
    stairGateHint: Reflect.get(Prologue.prototype, "stairGateHint") as () => string,
    scares: {},
    makeSounds: vi.fn(),
    markEntered: vi.fn(),
    idleHints: vi.fn(),
    play: vi.fn(),
    wait: vi.fn(),
    until: vi.fn(() => {
      order.push("desk");
      return Promise.resolve();
    }),
    drawIllustration: vi.fn(),
    phoneCall: vi.fn(() => {
      state.ringing = false;
      state.game.flags.set("ep1.phone.answered", true);
    }),
    leave: vi.fn(),
    saveProgress: vi.fn(),
    used: vi.fn((id: string) => {
      if (id === "interact_telephone") {
        expect(state.ringing).toBe(true);
        // Immediate ring after desk & drawer collection (no artificial wait delay).
        expect(state.wait).not.toHaveBeenCalled();
        // Before answering the phone, the stair gate tells Sora to answer the phone first.
        expect(state.stairGateHint()).toBe("hint.answerPhoneFirst");
        expect(state.play).not.toHaveBeenCalled();
        expect(sting).not.toHaveBeenCalled();
        expect(bookOpen).toBe(false);
        expect(satchelOpen).toBe(false);
        expect(state.game.hints.show).toHaveBeenCalledWith("hint.phone", 12);
        order.push("phone");
      }
      return Promise.resolve();
    }),
  };
  const sting = vi.spyOn(state.score, "sting");
  vi.useFakeTimers();
  try {
    const run = Reflect.get(Prologue.prototype, "run") as (this: typeof state) => Promise<void>;
    await run.call(state);
    expect(order).toEqual(["desk", "restore", "close", "phone", "desk"]);
    expect(state.game.sketchbook.written.has("SB-01")).toBe(true);
    expect(state.phoneCall).toHaveBeenCalledOnce();
    // After answering the phone without the key, the stair gate asks for the gate key.
    expect(state.stairGateHint()).toBe("hint.needGateKey");
    expect(state.leave).toHaveBeenCalledOnce();
  } finally {
    vi.clearAllTimers();
    vi.useRealTimers();
  }
});

it("plays the opening bedroom dream before desk objectives on a fresh start and saves Studio · Bedroom", async () => {
  const order: string[] = [];
  const dreamPlay = vi.fn(() => {
    order.push("dream");
    return Promise.resolve();
  });
  const markDreamDone = vi.fn(() => order.push("dreamDone"));
  const state = {
    openingDreamPending: true,
    dream: { play: dreamPlay },
    markDreamDone,
    game: {
      cutscene: false,
      resumedSave: null,
      input: { lockPointer: vi.fn() },
      player: { inputEnabled: false },
      audio: null,
      fade: { to: vi.fn(), waitForEnter: vi.fn() },
      interaction: { allow: () => true },
      flags: new Flags(),
      inventory: { has: () => true },
      satchel: { close: vi.fn() },
      sketchbook: {
        written: new Set<string>(),
        restore: vi.fn(),
        close: vi.fn(),
      },
      hints: { show: vi.fn() },
    },
    ink: { inkLine: vi.fn() },
    score: new DreadScore(null),
    bell: new PhoneBell(null),
    ringing: false,
    objectives: { show: vi.fn(), hide: vi.fn() },
    packingList: () => [],
    quests: { complete: () => true, hasGateKey: () => true, objectives: () => [] },
    deskDone: Reflect.get(Prologue.prototype, "deskDone") as () => boolean,
    preCallBlockHint: Reflect.get(Prologue.prototype, "preCallBlockHint") as () => string | null,
    showObjectives: Reflect.get(Prologue.prototype, "showObjectives") as () => void,
    stairGateHint: Reflect.get(Prologue.prototype, "stairGateHint") as () => string,
    makeSounds: vi.fn(),
    markEntered: vi.fn(),
    idleHints: vi.fn(),
    until: vi.fn(() => {
      order.push("until");
      return Promise.resolve();
    }),
    phoneCall: vi.fn(() => {
      state.ringing = false;
      state.game.flags.set("ep1.phone.answered", true);
    }),
    leave: vi.fn(),
    saveProgress: vi.fn((loc?: string) => {
      if (loc) order.push(`save:${loc}`);
      return Promise.resolve();
    }),
    used: vi.fn(() => Promise.resolve()),
  };
  const run = Reflect.get(Prologue.prototype, "run") as (this: typeof state) => Promise<void>;
  await run.call(state);
  expect(dreamPlay).toHaveBeenCalledOnce();
  expect(markDreamDone).toHaveBeenCalledOnce();
  expect(state.openingDreamPending).toBe(false);
  expect(order.slice(0, 3)).toEqual(["dream", "dreamDone", "save:Studio · Bedroom"]);
});
