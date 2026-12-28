import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { EventBus } from "@/core/EventBus";
import { Flags } from "@/core/Flags";
import type { Game } from "@/core/Game";
import { Inventory } from "@/systems/inventory/Inventory";
import { Checkpoints } from "@/systems/saves/Checkpoints";
import { newGameSave, type SaveData } from "@/systems/saves/SaveData";
import type { SaveStore } from "@/systems/saves/SaveStore";
import { DocumentReader } from "@/ui/html/DocumentReader";
import { ResolutionView } from "@/ui/html/ResolutionView";
import { storyClock, waitStory } from "@/ui/html/StoryUi";
import { StudioQuests, QUEST_IDS } from "@/episodes/ep1/prologue/StudioQuests";
import { VillageDoor } from "@/episodes/ep1/act1/VillageDoor";
import { CoffinProgress } from "@/episodes/ep1/act3/CoffinProgress";
import { LastStandoff } from "@/episodes/ep1/act3/LastStandoff";
import { DeskInvestigation } from "@/episodes/ep1/act2/DeskInvestigation";
import { SokInvestigation } from "@/episodes/ep1/act2/SokInvestigation";
import { ShrineRite } from "@/episodes/ep1/village/ShrineRite";
import { WindAudio } from "@/episodes/ep1/audio/WindAudio";
import { WindState } from "@/render/wind";
import { LETTERS } from "@/episodes/ep1/data/letters";
import { SOK_RECORDING } from "@/episodes/ep1/data/investigation";
import en from "@/data/strings/en.json";
import km from "@/data/strings/km.json";

interface FakeElement {
  tagName: string;
  id: string;
  className: string;
  hidden: boolean;
  disabled: boolean;
  textContent: string;
  tabIndex: number;
  scrollTop: number;
  scrollHeight: number;
  clientHeight: number;
  children: FakeElement[];
  attrs: Map<string, string>;
  onclick: (() => void) | null;
  classList: {
    toggle: (cls: string, force?: boolean) => void;
    add: (cls: string) => void;
  };
  setAttribute: (k: string, v: string) => void;
  append: (...nodes: FakeElement[]) => void;
  replaceChildren: (...nodes: FakeElement[]) => void;
  addEventListener: () => void;
  removeEventListener: () => void;
  focus: () => void;
  remove: () => void;
  contains: () => boolean;
  querySelectorAll: () => FakeElement[];
}

function makeEl(tag: string): FakeElement {
  const el: FakeElement = {
    tagName: tag.toUpperCase(),
    id: "",
    className: "",
    hidden: false,
    disabled: false,
    textContent: "",
    tabIndex: 0,
    scrollTop: 0,
    scrollHeight: 0,
    clientHeight: 0,
    children: [],
    attrs: new Map(),
    onclick: null,
    classList: {
      toggle: () => undefined,
      add: () => undefined,
    },
    setAttribute(k, v) {
      this.attrs.set(k, v);
    },
    append(...nodes) {
      this.children.push(...nodes);
    },
    replaceChildren(...nodes) {
      this.children = [...nodes];
    },
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    focus: () => undefined,
    remove: () => undefined,
    contains: () => false,
    querySelectorAll: () => [],
  };
  return el;
}

function stubMinimalDom() {
  const body = makeEl("body");
  const windowListeners: Array<{
    type: string;
    fn: (e: unknown) => void;
    signal?: AbortSignal;
  }> = [];
  const exitPointerLock = vi.fn();
  vi.stubGlobal("HTMLElement", class {});
  vi.stubGlobal("document", {
    body,
    activeElement: null,
    hidden: false,
    createElement: (tag: string) => makeEl(tag),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
    exitPointerLock,
  });
  vi.stubGlobal("window", {
    innerWidth: 1280,
    innerHeight: 720,
    addEventListener: (type: string, fn: (e: unknown) => void, opts?: { signal?: AbortSignal }) => {
      windowListeners.push({ type, fn, signal: opts?.signal });
    },
    removeEventListener: () => undefined,
  });
  return { body, windowListeners, exitPointerLock };
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("Episode 1 Critical & High audit fixes", () => {
  it("keeps ep1.studio.lampLit completed after putting out the lamp and running out of matches", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const bus = new EventBus();
      const flags = new Flags();
      const inventory = new Inventory();
      flags.set("ep1.studio.lampFilled", true);
      flags.set("ep1.studio.gateKey", true);
      flags.set("ep1.studio.letterRead", true);
      inventory.add("lamp", 1);
      inventory.add("matches", 1);

      const game = {
        scene,
        bus,
        flags,
        inventory,
        cutscene: false,
        satchel: { isOpen: false },
        sketchbook: { isOpen: false },
        hints: { show: vi.fn(), performed: vi.fn() },
        camera: { globalPosition: Vector3.Zero() },
      } as unknown as Game;

      const quests = new StudioQuests(game);
      expect(quests.complete()).toBe(false);

      // Light the lamp with the last match.
      (quests as unknown as { lampKey(): void }).lampKey();
      expect(inventory.count("matches")).toBe(0);
      expect(flags.get("ep1.studio.lampLit", false)).toBe(true);
      expect(quests.complete()).toBe(true);

      // Put the lamp out with F: studio completion must remain intact instead of softlocking.
      (quests as unknown as { lampKey(): void }).lampKey();
      expect(inventory.count("matches")).toBe(0);
      expect(flags.get("ep1.studio.lampLit", false)).toBe(true);
      expect(quests.complete()).toBe(true);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it("does not pause FinalRitual when pointer lock is inactive after closing Sok's shrine page", () => {
    const src = readFileSync("src/episodes/ep1/act3/FinalRitual.ts", "utf8");
    const updateBlock = src.slice(src.indexOf("update(dt: number): void"));
    expect(updateBlock).toContain("const paused = g.paused || g.cutscene || document.hidden;");
    expect(updateBlock).not.toContain("!g.input.pointerLocked");
    expect(src).toContain("void g.input.lockPointer()");
  });

  it("resets VillageHorrorDirector on in-place retry instead of permanently stopping it", () => {
    const actOneSrc = readFileSync("src/episodes/ep1/act1/ActOne.ts", "utf8");
    const retryBlock = actOneSrc.slice(actOneSrc.indexOf("private async retryCheckpointInPlace"));
    expect(retryBlock).toContain("this.horror.cancelTransient();");
    expect(retryBlock).toContain("this.horror.resetForRetry();");
    expect(retryBlock).not.toContain("this.horror.stop();");
    expect(retryBlock).toContain("this.krasue.resetForRetry();");
    expect(retryBlock).toContain("this.escape.stop(true);");
    expect(retryBlock).toContain("this.krasueObstacles.resetForRetry();");
    expect(retryBlock).toContain("this.trapdoor.resetForRetry();");
    expect(retryBlock).toContain("this.chest.resetForRetry();");
  });

  it("closes VillageDoor cleanly on rollback and allows reopening", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const leaf = CreateBox("interact_shed_door", { width: 0.06, height: 2.0, depth: 0.9 }, scene);
      leaf.position.set(10, 1, 5);
      leaf.computeWorldMatrix(true);
      const padlock = CreateBox("shed_padlock", {}, scene);
      const door = new VillageDoor(
        scene,
        { name: leaf.name, position: leaf.position.clone(), yaw: 0, extras: {}, node: leaf },
        "col_shed_door",
        padlock.name,
      );
      door.open(true);
      expect(padlock.isEnabled()).toBe(false);

      door.close();
      expect(padlock.isEnabled()).toBe(true);
      const hinge = scene.getTransformNodeByName("interact_shed_door_hinge")!;
      expect(hinge.rotation.y).toBe(0);

      door.open(true);
      expect(padlock.isEnabled()).toBe(false);
      expect(Math.abs(hinge.rotation.y)).toBeGreaterThan(1);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it("restores CoffinProgress cleanly from rolled-back flags", () => {
    const flags = new Flags();
    const p = new CoffinProgress(flags);
    expect(p.update(0.1, true, true, true, false, false)).toBe("rattle");
    let bang: string | null = null;
    for (let i = 0; i < 12 && !bang; i++) bang = p.update(0.1, true, true, true, false, false);
    expect(bang).toBe("bang");
    for (let i = 0; i < 5; i++) p.update(0.1, true, true, true, false, false);
    expect(p.phase).toBe("open");
    for (let i = 0; i < 21; i++) p.update(0.1, true, true, true, false, false);
    let closed: string | null = null;
    for (let i = 0; i < 31 && !closed; i++) closed = p.update(0.1, true, true, true, true, false);
    expect(closed).toBe("closed");
    expect(p.phase).toBe("closed");

    flags.load({});
    p.restore();
    expect(p.phase).toBe("waiting");
    expect(p.openness).toBe(0);
    expect(p.seenSeconds).toBe(0);
    expect(p.elapsed).toBe(0);
    expect(p.closing).toBe(0);
  });

  it("skips onSafe side effects when LastStandoff is cancelled silently for checkpoint retry", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const onSafe = vi.fn();
      const root = new TransformNode("ghost", scene);
      const light = new PointLight("ghost_l", Vector3.Zero(), scene);
      const standoff = new LastStandoff(
        { player: { feet: new Vector3(0, 0, -15) } } as unknown as Game,
        { wick: 1, standoffDarkness: 0, storm: { hold: null } } as never,
        {
          root,
          light,
          form: { figure: { meshes: [] }, setPresence: vi.fn() } as never,
        },
        { setEnabled: vi.fn(), fade: vi.fn() } as never,
        () => 0,
        null,
        onSafe,
      );

      standoff.begin(new Vector3(0, 0, -24), false);
      standoff.cancel(false);
      expect(standoff.active).toBe(false);
      expect(onSafe).not.toHaveBeenCalled();

      standoff.begin(new Vector3(0, 0, -24), false);
      standoff.cancel(true);
      expect(onSafe).toHaveBeenCalledTimes(1);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it("supports silent DocumentReader close and resolves pending ResolutionView promises on hide()", async () => {
    stubMinimalDom();
    const reader = new DocumentReader([{ title: "Note", text: "Hello" }], "Test");
    const onClose = vi.fn();
    reader.show(0, onClose);
    expect(DocumentReader.anyOpen).toBe(true);
    reader.close(true);
    expect(DocumentReader.anyOpen).toBe(false);
    expect(onClose).not.toHaveBeenCalled();

    reader.show(0, onClose);
    reader.close();
    expect(onClose).toHaveBeenCalledTimes(1);

    const view = new ResolutionView("Test");
    const pending = view.show("Well", ["Speak her name"], ["Kanha", "Chanthou"]);
    view.hide();
    await expect(pending).resolves.toBe(-1);
  });

  it("awaits in-flight checkpoint marks inside Checkpoints.prepareRetry() for durable CP5 jars", async () => {
    let finishWrite!: () => void;
    const savedMap = new Map<string, SaveData>();
    const store = {
      load: vi.fn(() => Promise.resolve({ save: null })),
      save: vi.fn((key: string, data: SaveData) => {
        savedMap.set(key, structuredClone(data));
        return Promise.resolve();
      }),
      saveCheckpoint: vi.fn(
        () =>
          new Promise<void>((resolve) => {
            finishWrite = resolve;
          }),
      ),
    } as unknown as SaveStore;

    const checkpoints = new Checkpoints(() => store);
    const initial = { ...newGameSave(), checkpoint: "CP5" };
    await checkpoints.load(initial);

    const withJar: SaveData = {
      ...initial,
      flags: { ...initial.flags, "ep1.jar.J2.open": true, "ep1.jar.J2.taken": true },
      inventory: { ...initial.inventory, key_fragment_1: 1 },
    };
    const markPromise = checkpoints.mark(withJar, "Under the house");
    const retryPromise = checkpoints.prepareRetry();
    await Promise.resolve();
    finishWrite();
    await markPromise;
    const restored = await retryPromise;

    expect(restored.flags["ep1.jar.J2.taken"]).toBe(true);
    expect(restored.inventory.key_fragment_1).toBe(1);
  });

  it("advances Journal B even if the player reads to the last page and flips back before closing", () => {
    stubMinimalDom();
    const bus = new EventBus();
    const flags = new Flags();
    const inventory = new Inventory();
    flags.set("ep1.walker.complete", true);
    flags.set("ep1.desk.open", true);
    const hints = { show: vi.fn(), hide: vi.fn() };
    const saveProgress = vi.fn(() => Promise.resolve());

    const game = {
      scene: { onDisposeObservable: { addOnce: vi.fn() } },
      bus,
      flags,
      inventory,
      cutscene: false,
      threatActive: false,
      hiding: false,
      satchel: { isOpen: false },
      sketchbook: { isOpen: false, isBusy: false, written: new Set<string>() },
      gated: { holdStill: false, holdLook: false },
      hints,
      stopInspecting: vi.fn(),
      interaction: { add: vi.fn(), remove: vi.fn() },
      subtitles: { say: vi.fn(() => Promise.resolve()) },
    } as unknown as Game;

    const desk = new DeskInvestigation(
      game,
      { level: { interactables: [] }, container: { meshes: [] } } as never,
      {
        drawer: {},
        journal: { setEnabled: vi.fn() },
        key: { setEnabled: vi.fn(), getChildMeshes: () => [] },
        panel: { getChildMeshes: () => [] },
        recessMeshes: [],
        portrait: {},
        drawerReady: true,
        intactThreadMeshes: [],
        threadMeshes: [],
        restore: vi.fn(),
      } as never,
      {} as never,
      { practicalLevels: new Map() } as never,
      saveProgress,
      null,
    );

    bus.emit("interact:use", { id: "interact_sok_journal_b" });
    expect(desk.reader.open).toBe(true);
    // Flip forward to the final page, then flip back to page 0 before closing.
    const lastIdx = LETTERS.journalDesk.pages.length - 1;
    const turn = (desk.reader as unknown as { turn(dir: number): void }).turn.bind(desk.reader);
    for (let i = 0; i < lastIdx; i++) turn(1);
    expect(desk.reader.pageIndex).toBe(lastIdx);
    turn(-1);
    expect(desk.reader.pageIndex).toBe(lastIdx - 1);
    desk.reader.close();

    expect(flags.get("ep1.journalB.read", false)).toBe(true);
    expect(inventory.has("sok_journal_b")).toBe(true);
    expect(hints.show).toHaveBeenCalledWith("note.journalBRead", 7);
  });

  it("shows the shrine ward + match hint only pre-seal and never claims a match post-seal", () => {
    stubMinimalDom();
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const runCase = (sealBroken: boolean) => {
        const bus = new EventBus();
        const flags = new Flags();
        const inventory = new Inventory();
        if (sealBroken) flags.set("ep1.seal1.broken", true);
        const hints = { show: vi.fn(), hide: vi.fn() };
        const altar = new TransformNode("altar", scene);
        const pageMesh = CreateBox("page", {}, scene);
        const tinMesh = CreateBox("tin", {}, scene);

        const game = {
          scene,
          bus,
          flags,
          inventory,
          cutscene: false,
          threatActive: false,
          hiding: false,
          inspecting: false,
          satchel: { isOpen: false },
          sketchbook: { isOpen: false, isBusy: false },
          gated: { holdStill: false, holdLook: false },
          hints,
          stopInspecting: vi.fn(),
          interaction: { add: vi.fn(), remove: vi.fn() },
        } as unknown as Game;

        const rite = new ShrineRite(
          game,
          {
            rite: {
              altar,
              candles: [],
              cloth: CreateBox("cloth", {}, scene),
              fallen: CreateBox("fallen", {}, scene),
              tin: [tinMesh],
              page: [pageMesh],
            },
          } as never,
          {
            listening: () => true,
            dead: () => sealBroken,
            breathe: vi.fn(),
            awaken: vi.fn(),
            lampLit: () => true,
          },
          () => Promise.resolve(),
          vi.fn(),
          vi.fn(),
        );

        bus.emit("interact:use", { id: "interact_shrine_page" });
        rite.reader.close();
        return { inventory, hints };
      };

      const preSeal = runCase(false);
      expect(preSeal.inventory.count("blessed_matches")).toBe(1);
      expect(preSeal.hints.show).toHaveBeenCalledWith("note.shrineWardActive", 9);
      expect(en["note.shrineWardActive"]).toMatch(/blessed match/i);
      expect(km["note.shrineWardActive"]).toMatch(/ឈើគូសសូត្រប្រោះ/);

      const postSeal = runCase(true);
      expect(postSeal.inventory.count("blessed_matches")).toBe(0);
      expect(postSeal.hints.show).not.toHaveBeenCalledWith("note.shrineMatch", expect.anything());
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it("unlocks the bound shrine doors only after all nine altar candles are lit in order", () => {
    stubMinimalDom();
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const bus = new EventBus();
      const flags = new Flags();
      const inventory = new Inventory();
      const altar = new TransformNode("altar", scene);
      const awaken = vi.fn();

      const game = {
        scene,
        bus,
        flags,
        inventory,
        cutscene: false,
        threatActive: false,
        hiding: false,
        inspecting: false,
        satchel: { isOpen: false },
        sketchbook: { isOpen: false, isBusy: false },
        gated: { holdStill: false, holdLook: false },
        hints: { show: vi.fn(), hide: vi.fn() },
        stopInspecting: vi.fn(),
        interaction: { add: vi.fn(), remove: vi.fn() },
      } as unknown as Game;

      const rite = new ShrineRite(
        game,
        {
          rite: {
            altar,
            candles: Array.from({ length: 9 }, () => []),
            cloth: CreateBox("cloth", {}, scene),
            fallen: CreateBox("fallen", {}, scene),
            tin: [],
            page: [],
          },
        } as never,
        {
          listening: () => false,
          dead: () => false,
          breathe: vi.fn(),
          awaken,
          lampLit: () => true,
        },
        () => Promise.resolve(),
        vi.fn(),
        vi.fn(),
      );

      for (let num = 1; num <= 8; num++) {
        const idx = rite.square.order.indexOf(num);
        bus.emit("interact:use", { id: `interact_shrine_candle_${idx}` });
        expect(awaken).not.toHaveBeenCalled();
      }
      const ninthIdx = rite.square.order.indexOf(9);
      bus.emit("interact:use", { id: `interact_shrine_candle_${ninthIdx}` });
      expect(awaken).toHaveBeenCalledTimes(1);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it("guards BetelOffering interactions against active chases and removes dead crowbar bypass code", () => {
    const betelSrc = readFileSync("src/episodes/ep1/act1/BetelOffering.ts", "utf8");
    expect(betelSrc).toContain("!g.threatActive");
    expect(betelSrc).toContain("if (!this.handsFree) return;");

    const puzzlesSrc = readFileSync("src/episodes/ep1/village/VillagePuzzles.ts", "utf8");
    const modelsSrc = readFileSync("src/episodes/ep1/village/VillagePuzzleModels.ts", "utf8");
    expect(puzzlesSrc).not.toContain("interact_shop_crowbar");
    expect(puzzlesSrc).not.toContain("onFenceWardSnapped");
    expect(modelsSrc).not.toContain("buildMotoCrowbar");
  });
});

describe("Episode 1 Medium audit fixes", () => {
  it("pauses waitStory() while storyClock.paused is true and resumes cleanly", async () => {
    vi.useFakeTimers();
    storyClock.paused = true;
    try {
      let done = false;
      const p = waitStory(0.2).then(() => {
        done = true;
      });
      await vi.advanceTimersByTimeAsync(1000);
      expect(done).toBe(false);

      storyClock.paused = false;
      await vi.advanceTimersByTimeAsync(250);
      await p;
      expect(done).toBe(true);
    } finally {
      storyClock.paused = false;
      vi.useRealTimers();
    }
  });

  it("blocks Pause on cutscene Escape and never pauses on pointer-lock loss while hiding or inspecting", () => {
    const gameSrc = readFileSync("src/core/Game.ts", "utf8");
    expect(gameSrc).toContain(
      "if (this.cutscene || this.inspecting || this.hiding || !this.nothingOpen()) return;",
    );
    expect(gameSrc).toContain("if (this.hiding) return;");
    expect(gameSrc).toContain("this.stopInspecting();");
  });

  it("saves StudioQuests pickups, exits pointer lock on readIfAll, and disposes its reader", () => {
    const { exitPointerLock, windowListeners } = stubMinimalDom();
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const flags = new Flags();
      const inventory = new Inventory();
      flags.set("ep1.phone.answered", true);
      inventory.add("lamp", 1);
      inventory.add("letters", 1);
      const saveProgress = vi.fn(() => Promise.resolve());

      const game = {
        scene,
        bus: new EventBus(),
        flags,
        inventory,
        cutscene: false,
        satchel: { isOpen: false, close: vi.fn() },
        sketchbook: { isOpen: false },
        gated: { holdStill: false, holdLook: false },
        input: { clear: vi.fn() },
        hands: { animate: vi.fn() },
        hints: { show: vi.fn(), hide: vi.fn(), performed: vi.fn() },
        interaction: { remove: vi.fn() },
        stopInspecting: vi.fn(),
        camera: { globalPosition: Vector3.Zero() },
      } as unknown as Game;

      const quests = new StudioQuests(game, saveProgress);
      expect(quests.onUse(QUEST_IDS.kerosene)).toBe(true);
      expect(quests.onUse(QUEST_IDS.gateKey)).toBe(true);
      expect(saveProgress).toHaveBeenCalledTimes(2);

      for (const id of QUEST_IDS.letters) {
        expect(quests.onUse(id)).toBe(true);
      }
      expect(exitPointerLock).toHaveBeenCalledTimes(1);
      expect(game.gated.holdLook).toBe(true);
      expect(DocumentReader.anyOpen).toBe(true);

      quests.dispose();
      expect(DocumentReader.anyOpen).toBe(false);
      expect(windowListeners.every((l) => l.signal?.aborted)).toBe(true);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it("keeps SokInvestigation gramophone playback advancing during threatActive and cleans up listeners on dispose", () => {
    const { windowListeners } = stubMinimalDom();
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const bus = new EventBus();
      const flags = new Flags();
      flags.set("ep1.sok.unlocked", true);
      flags.set("ep1.gramophone.started", true);

      const game = {
        scene,
        bus,
        flags,
        cutscene: false,
        threatActive: false,
        hiding: false,
        inspecting: false,
        satchel: { isOpen: false },
        sketchbook: { isOpen: false, isBusy: false, written: new Set<string>() },
        hints: { show: vi.fn(), hide: vi.fn() },
        stopInspecting: vi.fn(),
        interaction: { add: vi.fn(), remove: vi.fn(), allow: () => true },
        subtitles: { say: vi.fn(() => Promise.resolve()), hide: vi.fn() },
        camera: { globalPosition: Vector3.Zero() },
        audio: null,
      } as unknown as Game;

      const sok = new SokInvestigation(
        game,
        {
          plank: {},
          papers: {},
          gramophone: { position: Vector3.Zero() },
          gramophoneMeshes: [],
          gramophoneHighlightMeshes: [],
          setCipherState: vi.fn(),
          update: vi.fn(),
        } as never,
        () => Promise.resolve(),
        null,
        null,
      );

      // Start message playback, then trigger a threat while the recording is playing.
      (sok as unknown as { finishGramophoneSolved(): void }).finishGramophoneSolved();
      expect(sok.playingMessage).toBe(true);

      game.threatActive = true;
      for (let i = 0; i < SOK_RECORDING.length * 40; i++) sok.update(0.1);
      expect(sok.playingMessage).toBe(false);
      expect(flags.get("ep1.gramophone.heard", false)).toBe(true);

      scene.dispose();
      expect(windowListeners.every((l) => l.signal?.aborted)).toBe(true);
    } finally {
      if (!scene.isDisposed) scene.dispose();
      engine.dispose();
    }
  });

  it("ignores wind gusts spawned behind the entry screen before WindAudio.update() starts", async () => {
    const wind = new WindState();
    const played: Array<{ name: string; opts?: unknown }> = [];
    const makeSound = (name: string) => ({
      loop: false,
      volume: 0,
      playbackRate: 1,
      spatial: { position: Vector3.Zero() },
      play: vi.fn((opts?: unknown) => {
        played.push({ name, opts });
      }),
      stop: vi.fn(),
    });
    const audio = {
      context: { sampleRate: 22050 },
      load: vi.fn(() => Promise.resolve({ duration: 4 } as unknown as AudioBuffer)),
      buffer: vi.fn(() => ({ duration: 4 }) as unknown as AudioBuffer),
      sound: vi.fn((name: string) => Promise.resolve(makeSound(name))),
      spatialSound: vi.fn((name: string) => Promise.resolve(makeSound(name))),
    };
    const game = {
      audio,
      camera: { globalPosition: Vector3.Zero() },
    } as unknown as Game;

    const windAudio = new WindAudio(game, wind);
    await windAudio.makeSounds();
    const gust = { start: 0, duration: 5, peak: 1, origin: 0 };

    // Gust spawned while still behind the entry screen must NOT queue or fire on frame 1.
    wind.onGust?.(gust, 0);
    windAudio.update(0.016);
    expect(played.filter((p) => p.name.startsWith("wind_gust_"))).toHaveLength(0);

    // Once active, gusts schedule and play normally when their swell arrives.
    wind.time = 10;
    wind.onGust?.(gust, 1.5);
    windAudio.update(0.016);
    expect(played.filter((p) => p.name.startsWith("wind_gust_"))).toHaveLength(1);

    windAudio.stop();
  });

  it("provides bilingual FinalRitual distance/angle hints, guards Chanthou rememberHer, and cleans up DocumentReader", () => {
    const { windowListeners } = stubMinimalDom();
    const reader = new DocumentReader([{ title: "T", text: "Body" }], "Label");
    reader.show(0, vi.fn());
    expect(DocumentReader.anyOpen).toBe(true);
    reader.dispose();
    expect(DocumentReader.anyOpen).toBe(false);
    expect(windowListeners.every((l) => l.signal?.aborted)).toBe(true);

    expect(en["note.ritualStepCloser"].length).toBeGreaterThan(5);
    expect(km["note.ritualStepCloser"].length).toBeGreaterThan(5);
    expect(en["note.ritualFaceBurner"].length).toBeGreaterThan(5);
    expect(km["note.ritualFaceBurner"].length).toBeGreaterThan(5);

    const chanthouSrc = readFileSync("src/episodes/ep1/village/ChanthouPuzzle.ts", "utf8");
    expect(chanthouSrc).toContain("if (discoveredNow) {\n          this.rememberHer();\n        }");
    expect(chanthouSrc).not.toContain("beginAtticRafterHaunt");
  });
});
