import { afterEach, describe, expect, it, vi } from "vitest";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Game } from "@/core/Game";
import type { Vigil } from "@/episodes/ep1/act1/Vigil";
import type { VillageAudio } from "@/episodes/ep1/audio/VillageAudio";

vi.mock("@/episodes/ep1/entities/KrasueFlyer", () => ({
  KrasueFlyer: class {
    ready = true;
    meshes = [];
    redness = 0;
    root = { setEnabled: vi.fn() };
    pose = vi.fn();
  },
}));
import { KrasueEncounter } from "@/episodes/ep1/entities/KrasueEncounter";
import { atticRoofSurfaceY } from "@/episodes/ep1/data/krasue";

async function rig() {
  const doc = Object.assign(new EventTarget(), {
    hidden: false,
    body: { append: vi.fn() },
    createElement: () => ({
      setAttribute: vi.fn(),
      replaceChildren: vi.fn(),
      remove: vi.fn(),
      hidden: true,
      className: "",
      textContent: "",
    }),
  });
  vi.stubGlobal("document", doc);

  const humSound = {
    play: vi.fn(),
    stop: vi.fn(),
    dispose: vi.fn(),
    volume: 0,
    spatial: { position: Vector3.Zero() },
  };
  const villageAudio = {
    play: vi.fn(),
    playScare: vi.fn(),
    createSpatialLoop: vi.fn(() => Promise.resolve(humSound)),
  };

  const lamp = {
    state: "open" as "open" | "closed" | "out",
    burning: true,
    putOut: vi.fn(() => {
      lamp.state = "out";
      lamp.burning = false;
    }),
  };

  const eye = new Vector3(28, 1.58, 36);
  const flagValues = new Map<string, boolean>([["ep1.puzzle.gate.open", true]]);
  const game = {
    camera: {
      globalPosition: eye,
      // Look east (+X) directly toward waypoint 0 (38, 3.6, 36)
      getDirectionToRef: (_axis: Vector3, to: Vector3) => to.set(1, 0.1, 0).normalize(),
    },
    player: {
      feet: new Vector3(28, 0, 36),
      stance: "stand" as "stand" | "crouch",
      speed: 0,
      jolt: vi.fn(),
      stabilizeCamera: vi.fn(),
    },
    input: { pointerLocked: true },
    flags: {
      get: (k: string, d = false) => flagValues.get(k) ?? d,
      set: (k: string, v: boolean) => flagValues.set(k, v),
    },
    atmosphere: { scare: vi.fn() },
    subtitles: { say: vi.fn(() => Promise.resolve()) },
    scene: { onDisposeObservable: { addOnce: vi.fn() } },
    cutscene: false,
    threatActive: false,
  };

  const encounter = new KrasueEncounter(
    game as unknown as Game,
    { lamp } as unknown as Vigil,
    villageAudio as unknown as VillageAudio,
  );
  await encounter.makeSounds();

  const tick = (seconds: number) => {
    for (let i = 0; i < Math.ceil(seconds * 60); i++) encounter.update(1 / 60);
  };

  return { encounter, game, flagValues, lamp, villageAudio, humSound, doc, tick };
}

describe("Rice-Field KrasueEncounter integration", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("drifts emerald-green, shifts blood-red on open lamp with horror alert, and attacks on close pass", async () => {
    const r = await rig();
    r.encounter.summon(0);
    r.tick(0.2);
    expect(r.humSound.play).toHaveBeenCalled();
    expect(r.encounter.model.redness).toBeLessThan(0.2);

    // Keep the lamp open towards it: shifts to blood-red alert and plays scary horror alert audio.
    r.tick(2.4);
    expect(r.encounter.brain.state).toBe("alert");
    expect(r.encounter.model.redness).toBeGreaterThan(0.6);
    expect(r.villageAudio.playScare).toHaveBeenCalledWith("krasueAlert", expect.any(Vector3));

    // Left open -> approaches and sweeps past in full crimson attack, shrieking & snuffing the lamp.
    r.tick(6.5);
    expect(r.encounter.brain.passes).toBe(1);
    expect(r.lamp.putOut).toHaveBeenCalled();
    expect(r.villageAudio.playScare).toHaveBeenCalledWith("krasueAttack", expect.any(Vector3));
    expect(r.game.atmosphere.scare).toHaveBeenCalled();
    expect(r.game.player.jolt).not.toHaveBeenCalled();
    // Once retreating or dormant, danger drops to 0 and camera is stabilized cleanly.
    r.tick(2.4);
    expect(["retreating", "dormant"]).toContain(r.encounter.brain.state);
    expect(r.encounter.danger).toBe(0);
    expect(r.game.player.stabilizeCamera).toHaveBeenCalled();
    r.encounter.stop();
  });

  it("stays dormant on the village road before the gate is unlocked", async () => {
    const r = await rig();
    r.flagValues.set("ep1.puzzle.gate.open", false);
    r.game.player.feet.set(0, 0, 50);
    r.tick(20);
    expect(r.encounter.brain.state).toBe("dormant");
    expect(r.encounter.brain.sightings).toBe(0);
    r.encounter.stop();
  });

  it("never speaks the green-light paddy sighting line while Sora is indoors", async () => {
    const r = await rig();
    // Place Sora inside the upstairs main house looking toward the drifting Krasue outside.
    r.game.player.feet.set(0, 2.5, -14);
    r.game.camera.globalPosition.set(0, 4.08, -14);
    r.encounter.summon(3); // yard_edge_flyby passes ~12–15 m away outside the house
    r.tick(2.5);
    const spoken = r.game.subtitles.say.mock.calls.map((c: unknown[]) =>
      typeof c[1] === "string" ? c[1] : "",
    );
    expect(spoken.some((text) => /green light/i.test(text))).toBe(false);
    r.encounter.stop();
  });

  it("silences spatial hum immediately when tab is hidden", async () => {
    const r = await rig();
    r.encounter.summon(0);
    r.tick(0.2);
    expect(r.humSound.play).toHaveBeenCalled();

    r.doc.hidden = true;
    r.doc.dispatchEvent(new Event("visibilitychange"));
    expect(r.humSound.stop).toHaveBeenCalled();
    r.encounter.stop();
  });

  it("summons the Krasue overhead above the attic roof rafters and lets Sora escape by closing the lamp and crouching", async () => {
    const r = await rig();
    r.game.player.feet.set(1.2, 5.27, -17.5);
    r.game.camera.globalPosition.set(1.2, 6.87, -17.5);
    r.game.player.stance = "stand";
    r.lamp.state = "open";

    // Entering the rooftop room quickly summons the Krasue gliding ALREADY INSIDE the visible
    // sloped-rafter span (|x| < 5, never hidden behind the solid end gables at |x| = 6).
    r.tick(1.0);
    expect(r.encounter.brain.rooftopMode).toBe(true);
    expect(r.encounter.brain.state).toBe("drifting");
    expect(Math.abs(r.encounter.brain.position.x)).toBeLessThan(5.0);
    expect(r.encounter.brain.position.y).toBeGreaterThan(
      atticRoofSurfaceY(r.encounter.brain.position.z),
    );
    expect(r.encounter.banner).toContain("KRASUE ABOVE THE ROOF");
    expect(r.encounter.banner).toContain("TURN OFF LAMP (F)");
    expect(r.encounter.banner).toContain("CROUCH");

    // Leaving the lamp open alerts her to blood-red hovering right outside the sloped rafters in
    // front of Sora at a natural 20°-48° upward angle (never 90° straight above Sora's scalp!).
    r.tick(2.4);
    expect(r.encounter.brain.state).toBe("alert");
    expect(r.encounter.model.redness).toBeGreaterThan(0.5);
    const toK = r.encounter.brain.position.subtract(r.game.camera.globalPosition);
    const elevDeg = (Math.atan2(toK.y, Math.hypot(toK.x, toK.z)) * 180) / Math.PI;
    expect(elevDeg).toBeGreaterThan(20);
    expect(elevDeg).toBeLessThan(48);

    // Closing the lamp alone still prompts Sora to crouch.
    r.lamp.state = "out";
    r.lamp.burning = false;
    expect(r.encounter.banner).toContain("CROUCH (C) TO HIDE");

    // Crouching with the lamp closed switches banner to hold still and causes her to lose Sora & retreat!
    r.game.player.stance = "crouch";
    expect(r.encounter.banner).toContain("STAY HIDDEN");
    r.tick(2.4);
    expect(r.encounter.brain.escapes).toBe(1);
    expect(r.encounter.brain.state).toBe("retreating");
    expect(r.encounter.danger).toBe(0);
    expect(r.game.player.jolt).not.toHaveBeenCalled();
    expect(r.game.player.stabilizeCamera).toHaveBeenCalled();
    r.encounter.stop();
  });

  it("triggers the rooftop arrival jumpscare and summons Krasue even if she was drifting outside over the paddies", async () => {
    const r = await rig();
    r.encounter.summon(0);
    r.tick(0.2);
    expect(r.encounter.brain.rooftopMode).toBe(false);

    r.game.player.feet.set(1.2, 4.8, -17.5);
    r.game.camera.globalPosition.set(1.2, 6.4, -17.5);
    r.tick(1.0);
    expect(r.flagValues.get("ep1.attic.scareSeen")).toBe(true);
    expect(r.encounter.brain.rooftopMode).toBe(true);
    expect(r.villageAudio.playScare).toHaveBeenCalledWith("krasueAttack", expect.any(Vector3));
    expect(r.game.atmosphere.scare).toHaveBeenCalled();
    r.encounter.stop();
  });

  it("swoops down against the outer roof rafters and blows out Sora's lamp if she stays lit and standing", async () => {
    const r = await rig();
    r.game.player.feet.set(1.2, 5.27, -17.5);
    r.game.camera.globalPosition.set(1.2, 6.87, -17.5);
    r.game.player.stance = "stand";
    r.lamp.state = "open";

    r.encounter.summonRooftop("south");
    r.tick(8.5);
    expect(r.encounter.brain.passes).toBe(1);
    expect(r.lamp.putOut).toHaveBeenCalled();
    expect(r.villageAudio.playScare).toHaveBeenCalledWith("krasueAttack", expect.any(Vector3));
    // Always stays strictly outside above the sloped roof rafters (never clips inside attic!)
    expect(r.encounter.brain.position.y).toBeGreaterThan(
      atticRoofSurfaceY(r.encounter.brain.position.z),
    );
    r.encounter.stop();
  });

  it("activates the path blockade in the west crossing and repels cleanly with thorny bamboo", async () => {
    const r = await rig();
    r.game.player.feet.set(-14.0, 0, -14.2);
    r.game.camera.globalPosition.set(-14.0, 1.58, -14.2);
    r.game.player.stance = "stand";
    r.lamp.state = "open";

    r.tick(0.2);
    expect(r.encounter.brain.obstacleMode).toBe("pathBlockade");
    expect(r.encounter.brain.state).toBe("drifting");
    expect(r.encounter.banner).toContain("KRASUE BLOCKING THE PATH");
    expect(r.encounter.banner).toContain("THORNY BAMBOO");

    // Repelling with thorny bamboo plays recoil attack audio and shifts to retreating
    expect(r.encounter.repelWithThorns()).toBe(true);
    expect(r.encounter.brain.state).toBe("retreating");
    expect(r.villageAudio.playScare).toHaveBeenCalledWith("krasueAttack", expect.any(Vector3));
    r.encounter.stop();
  });

  it("holds the West Barn doorway ambush even while UnderHouseHunt sets threatActive, and marks barnCleared on dark crouch escape", async () => {
    const r = await rig();
    r.game.threatActive = true;
    r.game.player.feet.set(-24.0, 1.2, -22.5);
    r.game.camera.globalPosition.set(-24.0, 2.75, -22.5);
    r.game.player.stance = "stand";
    r.lamp.state = "open";

    r.encounter.summonBarnAmbush();
    r.tick(0.2);
    expect(r.encounter.brain.obstacleMode).toBe("barnAmbush");
    expect(r.encounter.brain.hidden).toBe(false);
    expect(r.encounter.banner).toContain("KRASUE AT THE BARN DOOR");

    // Douse lamp and crouch in shadow -> Krasue loses Sora, retreats, and marks barnCleared
    r.lamp.state = "out";
    r.lamp.burning = false;
    r.game.player.stance = "crouch";
    expect(r.encounter.banner).toContain("STAY STILL IN THE DARK");
    r.tick(2.8);
    expect(r.encounter.brain.state).toBe("retreating");
    expect(r.flagValues.get("ep1.krasue.barnCleared")).toBe(true);
    r.encounter.stop();
  });

  it("plays terrifying chase audio and sustains high danger while hunting a fleeing player", async () => {
    const r = await rig();
    r.encounter.summonHunt(new Vector3(14, 2.6, 36));
    r.tick(0.1);
    expect(r.encounter.brain.state).toBe("hunting");
    expect(r.encounter.danger).toBeGreaterThanOrEqual(0.8);
    expect(r.encounter.banner).toContain("KRASUE CHASING YOU");
    expect(r.villageAudio.playScare).toHaveBeenCalledWith("krasueChase", expect.any(Vector3));

    // While Sora runs away for several seconds, the Krasue repeatedly fires scary chase cries
    r.villageAudio.play.mockClear();
    for (let i = 0; i < 60 * 5; i++) {
      r.game.player.feet.x += 4.2 / 60;
      r.game.camera.globalPosition.x += 4.2 / 60;
      r.encounter.update(1 / 60);
    }
    expect(r.encounter.brain.state).toBe("hunting");
    expect(r.villageAudio.play).toHaveBeenCalled();
    r.encounter.stop();
  });

  it("feeds at the stupas until Sora's offering there, and is driven off by it for good", async () => {
    const r = await rig();
    const stand = (z: number) => {
      r.game.player.feet.set(25, 0, z);
      r.game.camera.globalPosition.set(25, 1.58, z);
    };
    r.flagValues.set("ep1.puzzle.ward.stupas", false);
    stand(-34);
    r.tick(0.2);
    expect(r.encounter.brain.feasting).toBe(true);
    expect(r.encounter.danger).toBe(0);
    expect(r.encounter.banner).toBeUndefined();

    // Sora bends over the altar: it goes quiet, and nothing moves until she looks up.
    stand(-45.6);
    for (let i = 0; i < 300; i++) r.encounter.update(1 / 60, true, true);
    expect(r.encounter.brain.feast.phase).toBe("hushed");

    r.flagValues.set("ep1.puzzle.ward.stupas", true);
    r.tick(0.1);
    expect(r.encounter.brain.state).toBe("retreating");
    expect(r.encounter.brain.repels).toBe(1);
    expect(r.villageAudio.playScare).toHaveBeenCalledWith("krasueAttack", expect.any(Vector3));

    stand(-10);
    r.encounter.reset();
    r.tick(60);
    r.encounter.reset();
    stand(-34);
    r.tick(1);
    expect(r.encounter.brain.feasting).toBe(false);
    r.encounter.stop();
  });

  it("is not at the stupas before the gate is open, nor when Sora starts right beside them", async () => {
    const r = await rig();
    r.flagValues.set("ep1.puzzle.gate.open", false);
    r.game.player.feet.set(25, 0, -34);
    r.tick(0.5);
    expect(r.encounter.brain.feasting).toBe(false);
    r.flagValues.set("ep1.puzzle.gate.open", true);
    r.game.player.feet.set(25, 0, -45.5);
    r.tick(0.5);
    expect(r.encounter.brain.feasting).toBe(false);
    r.encounter.stop();
  });
});
