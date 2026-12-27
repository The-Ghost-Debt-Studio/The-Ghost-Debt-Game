/**
 * Isolated dev-only gallery harness for Episode 1 Village's redesigned haunted scenes.
 * Open `/tests/browser/village-haunts.html?auto` to render and save all 10 high-res WebGPU
 * screenshots cleanly into `debug-shots/`, or without `?auto` to inspect interactively.
 */
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Game } from "@/core/Game";
import { createEngine } from "@/render/createEngine";
import { detectDevice } from "@/render/detectDevice";
import { useLocalDecoders } from "@/render/decoders";
import { SaveStore } from "@/systems/saves/SaveStore";
import { saveShot } from "@/debug/saveShot";
import type { ActOne } from "@/episodes/ep1/act1/ActOne";

interface ShotSpec {
  id: string;
  label: string;
  feet: [number, number, number];
  lookAt: [number, number, number];
  exactY?: boolean;
  lamp: boolean;
  flash?: boolean;
  coldAura?: number;
  setup: (act: ActOne, eye: Vector3) => void;
}

const SHOTS: readonly ShotSpec[] = [
  {
    id: "haunt-01-road-noodle",
    label: "1. Road: the open shops left mid-meal",
    feet: [-1.5, 0.1, 53.0],
    lookAt: [-1.2, 1.2, 58.2],
    lamp: true,
    setup: (act) => {
      act.krasue.model.root.setEnabled(false);
    },
  },
  {
    id: "haunt-02-shout",
    label: "2. Shrine: the Neak Ta claims his debt",
    feet: [-1.2, 0.0, 36.2],
    lookAt: [3.0, 1.7, 33.6],
    lamp: false,
    flash: true,
    setup: (act) => {
      act.krasue.model.root.setEnabled(false);
      act.horror.stage("shout");
    },
  },
  {
    id: "haunt-03-krasue",
    label: "3. Krasue: a dim light over the fields",
    feet: [8.8, 0.05, 30.2],
    lookAt: [17.2, 2.2, 27.6],
    lamp: false,
    setup: (act) => {
      act.horror.sightings.cancel();
      const pos = new Vector3(17.2, 2.5, 27.6);
      act.krasue.model.root.setEnabled(true);
      act.krasue.model.pose(
        pos,
        pos.add(new Vector3(-6, 0, -6)),
        1.2,
        false,
        new Vector3(-0.7, 0, -0.7),
        false,
        -1,
      );
    },
  },
  {
    id: "haunt-04-well",
    label: "4. Well: nobody, the bowl rocking, the bricks wet",
    feet: [-7.4, 0.0, 36.6],
    lookAt: [-8.8, 0.4, 33.4],
    lamp: true,
    setup: (act) => {
      act.krasue.model.root.setEnabled(false);
      act.horror.stage("well");
    },
  },
  {
    id: "haunt-05-hut",
    label: "5. Servants' hut: combing her hair at the ladder",
    feet: [38.0, 0.0, -27.5],
    lookAt: [39.55, 1.3, -34.45],
    lamp: true,
    setup: (act) => {
      act.krasue.model.root.setEnabled(false);
      act.horror.stage("hut");
    },
  },
  {
    id: "haunt-06-walkway",
    label: "6. Walkway: carrying an unlit lamp",
    feet: [14.5, 0.0, -11.0],
    lookAt: [16.5, 3.4, -19.15],
    lamp: true,
    setup: (act) => {
      act.krasue.model.root.setEnabled(false);
      act.horror.stage("walkway");
    },
  },
  {
    id: "haunt-07-cloth",
    label: "7. Funeral: her shadow on the cloth",
    feet: [1.2, 0.0, -15.0],
    lookAt: [5.92, 1.3, -15.2],
    lamp: true,
    setup: (act) => {
      act.krasue.model.root.setEnabled(false);
      act.horror.stage("cloth");
    },
  },
  {
    id: "haunt-08-monks",
    label: "8. Funeral: the monks' cup still steaming",
    feet: [0.2, 0.0, -14.2],
    lookAt: [2.0, 0.4, -15.9],
    lamp: true,
    setup: (act) => {
      act.krasue.model.root.setEnabled(false);
      act.horror.stage("monks");
    },
  },
];

const status = document.getElementById("status")!;
const nav = document.getElementById("controls")!;
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function run(): Promise<void> {
  if (!import.meta.env.DEV) return;
  const params = new URLSearchParams(location.search);
  params.set("start", "act1");
  history.replaceState(null, "", `${location.pathname}?${params}`);

  const engine = await createEngine(document.getElementById("game") as HTMLCanvasElement);
  if (!engine) throw new Error("WebGPU required");
  useLocalDecoders();

  const device = await detectDevice();
  const game = new Game(engine, device);
  Object.defineProperty(game, "saves", {
    value: new SaveStore(undefined, "boon-sop-haunt-gallery"),
  });
  for (const flag of ["ep1.arrival.road", "ep1.arrival.courtyard", "ep1.puzzle.gate.open"]) {
    game.flags.set(flag, true);
  }
  game.fade.waitForEnter = async () => {};

  status.textContent = "Loading Episode 1 Village & Ghost Models…";
  await game.start({ audio: false });
  const act = (window as unknown as { act: ActOne }).act;
  while (game.cutscene) await pause(80);
  // Pause autonomous loops so our staged poses remain exact during frame capture
  game.cutscene = true;

  const frames = async (n = 4) => {
    for (let i = 0; i < n; i++) {
      await new Promise<void>((done) => game.scene.onAfterRenderObservable.addOnce(() => done()));
    }
  };

  let activeShot: ShotSpec | null = null;
  game.scene.onBeforeRenderObservable.add(() => {
    if (!activeShot) return;
    if (activeShot.coldAura !== undefined) act.lights.coldAura = activeShot.coldAura;
  });

  const PUZZLE_SHOTS: readonly ShotSpec[] = [
    {
      id: "puzzle-01-noodle-calendar",
      label: "P1. Noodle Calendar (7)",
      feet: [-1.25, 0.72, 56.95],
      lookAt: [-1.92, 1.62, 57.56],
      exactY: true,
      lamp: true,
      setup: (act) => {
        act.krasue.model.root.setEnabled(false);
        act.horror.sightings.cancel();
      },
    },
    {
      id: "puzzle-02-moto-workbench",
      label: "P2. Moto Ledger & Crowbar",
      feet: [12.65, 0.47, 59.65],
      lookAt: [12.55, 1.05, 60.85],
      exactY: true,
      lamp: true,
      setup: (act) => {
        act.krasue.model.root.setEnabled(false);
        act.horror.sightings.cancel();
      },
    },
    {
      id: "puzzle-03-gate-padlock",
      label: "P3. Gate Brass Padlock",
      feet: [0.15, 0.02, 41.65],
      lookAt: [0.22, 1.38, 40.0],
      lamp: true,
      setup: (act) => {
        act.krasue.model.root.setEnabled(false);
        act.horror.sightings.cancel();
        game.scene.getTransformNodeByName("interact_village_gate_lock")?.setEnabled(true);
      },
    },
    {
      id: "puzzle-04-hall-clock",
      label: "P4. Hall 20:12 Pendulum Clock",
      feet: [-4.45, 2.5, -13.5],
      lookAt: [-3.09, 4.12, -13.5],
      exactY: true,
      lamp: true,
      setup: (act) => {
        act.krasue.model.root.setEnabled(false);
        act.horror.sightings.cancel();
        game.flags.set("ep1.puzzle.clock.pendulumFitted", true);
      },
    },
  ];

  const stage = async (spec: ShotSpec) => {
    activeShot = spec;
    const fy =
      spec.exactY || spec.feet[1] > 1.5
        ? spec.feet[1]
        : act.border.groundAt(spec.feet[0], spec.feet[2]);
    const feet = new Vector3(spec.feet[0], fy, spec.feet[2]);
    const eye = new Vector3(feet.x, feet.y + 1.58, feet.z);
    const target = new Vector3(...spec.lookAt);
    const d = target.subtract(eye);
    const yaw = Math.atan2(d.x, d.z);
    const pitch = Math.atan2(-d.y, Math.hypot(d.x, d.z));

    game.stopInspecting();
    game.player.teleport(feet, yaw);
    game.player.pitch = pitch;
    game.atmosphere.dim = 1;
    act.lights.wick = 1;
    act.lights.coldAura = spec.coldAura ?? 0;
    act.vigil.incense.renew();
    if (spec.lamp) act.vigil.lamp.light();
    else if (act.vigil.lamp.burning) act.vigil.lamp.putOut();

    await frames(3);
    // The haunts play out on their own clock; puzzle & static micro-haunt shots hold still.
    game.cutscene =
      !spec.id.startsWith("haunt") &&
      spec.id !== "new-haunt-01-preay-corridor-dissolve" &&
      spec.id !== "new-haunt-02-vigil-ghost-dissolve" &&
      spec.id !== "transition-01-preay-dissolve" &&
      spec.id !== "transition-02-vigil-vanish-mist";
    spec.setup(act, game.camera.globalPosition);
    if (spec.flash) act.lights.storm.strike();
    await frames(5);
    const openFloors = [0, 2, 3, 5, 6, 7].filter(
      (i) => game.scene.getTransformNodeByName(`col_vroad_shop_${i}_open_floor`) !== null,
    ).length;
    const oldBarberBlocked = Boolean(
      game.scene.getTransformNodeByName("col_vroad_shop_5_in_body")?.physicsBody,
    );
    status.textContent = `Staged: ${spec.label} | OpenShops=${openFloors}/6 OldBarberBlocked=${oldBarberBlocked}`;
  };

  const NEW_HAUNT_SHOTS: readonly ShotSpec[] = [
    {
      id: "new-haunt-01-preay-corridor-dissolve",
      label: "New 1. Unified Preay Dissolve & Shadow-Mist (Corridor)",
      feet: [0, 2.5, -24.2],
      lookAt: [0, 3.82, -28.2],
      exactY: true,
      lamp: true,
      coldAura: 0.65,
      setup: (act) => {
        act.krasue.model.root.setEnabled(false);
        act.vigilGhost.reset();
        act.horror.sightings.cancel();
        // 24 ticks (1.20 s) = cleanly emerged facing straight at camera, >1.3 s before strikes (no blackout bleed!).
        act.horror.sightings.houseDoorway(new Vector3(0, 2.5, -28.0));
        for (let i = 0; i < 24; i++) act.horror.sightings.update(0.05);
        act.horror.sightings.preay.setPresence(0.76);
        act.horror.sightings.preay.standStill(0.016);
      },
    },
    {
      id: "new-haunt-02-vigil-ghost-dissolve",
      label: "New 2. Vigil Ghost C2 Dissolve & Shadow-Mist (Coffin)",
      feet: [-2.45, 0.0, -12.95],
      lookAt: [-3.25, 1.42, -16.35],
      lamp: true,
      coldAura: 0.62,
      setup: (act) => {
        act.krasue.model.root.setEnabled(false);
        act.horror.sightings.cancel();
        act.vigilGhost.reset();
        game.flags.set("ep1.vigil.started", true);
        game.flags.set("ep1.ritual.coffinRefused", false);
        game.flags.set("ep1.ritual.tokenPlaced", false);
        game.flags.set("ep1.seal1.broken", false);
        game.flags.set("ep1.incense.scripted", false);
        act.vigil.incense.extinguish();
        // Stand clearly beside the funeral canopy (100% clear of corner post & easel) facing straight at camera.
        const at = new Vector3(-3.35, act.border.groundAt(-3.35, -16.35) + 0.08, -16.35);
        const eye = game.camera.globalPosition;
        const yawToCam = Math.atan2(eye.x - at.x, eye.z - at.z);
        act.vigilGhost.brain.summon();
        act.vigilGhost.brain.position.copyFrom(at);
        act.vigilGhost.preay.place(at, yawToCam);
        // Step through appearing -> turning -> early mid-vanish (presence ~0.72, cold moonlight + peak shadow-mist).
        for (let i = 0; i < 40; i++) {
          act.vigilGhost.brain.position.copyFrom(at);
          act.vigilGhost.update(0.05, false);
        }
        act.vigilGhost.brain.position.copyFrom(at);
        act.vigilGhost.brain.banish();
        for (let i = 0; i < 12; i++) act.vigilGhost.update(0.05, false);
        act.vigilGhost.preay.face(eye);
        act.vigilGhost.preay.watch(eye);
      },
    },
    {
      id: "new-haunt-03-well-abyss-dread",
      label: "New 3. Bottomless Well Submerged Reflection (WGSL)",
      feet: [-8.88, 0.0, 33.42],
      lookAt: [-9.52, -2.35, 32.95],
      lamp: true,
      coldAura: 0.45,
      setup: (act) => {
        act.krasue.model.root.setEnabled(false);
        act.horror.sightings.cancel();
        act.vigilGhost.reset();
        const prevCutscene = game.cutscene;
        game.cutscene = false;
        game.flags.set("ep1.chanthou.appeased", false);
        game.flags.set("ep1.seal1.broken", false);
        act.puzzles.wellDread.reset();
        // Step real WellShaftDread into its peak fleeting glimpse beneath the black groundwater.
        for (let i = 0; i < 16; i++) act.puzzles.update(0.05);
        game.cutscene = prevCutscene;
      },
    },
    {
      id: "new-haunt-04-act3-token-procession",
      label: "New 4. Act III Bronze Token Procession (Old Shrine Ring)",
      feet: [-82.8, 0.75, -78.2],
      lookAt: [-84.5, 1.38, -84.0],
      lamp: true,
      flash: true,
      coldAura: 0.58,
      setup: (act) => {
        act.krasue.model.root.setEnabled(false);
        act.horror.sightings.cancel();
        act.vigilGhost.reset();
        game.flags.set("ep1.shrineGate.opened", true);
        game.flags.set("ep1.oldShrine.opened", true);
        game.flags.set("ep1.ritual.coffinRefused", true);
        game.flags.set("ep1.ritual.tokenPlaced", false);
        game.flags.set("ep1.seal1.broken", false);
        act.oldShrine.procession.reset();
        for (let i = 0; i < 36; i++) {
          act.oldShrine.update(0.08, act.lights, act.villageAudio, false);
        }
        // Turn all 6 straw watchers cleanly toward Sora with crooked eerie tilts for the awakened ring.
        const feet = game.player.feet;
        act.oldShrine.model.watchers.forEach(({ root, head }, idx) => {
          const to =
            Math.atan2(feet.x - root.position.x, feet.z - root.position.z) - root.rotation.y;
          head.rotation.y = Math.atan2(Math.sin(to), Math.cos(to));
          head.rotation.z = (idx % 2 === 0 ? 1 : -1) * 0.08;
        });
        act.oldShrine.model.strings.gust();
      },
    },
    {
      id: "new-haunt-05-sok-portrait-skew",
      label: "New 5. Micro-Haunt: Uncle Sok's Portrait Tilted Askew",
      feet: [-1.5, 0.0, -13.6],
      lookAt: [-1.5, 1.42, -16.12],
      lamp: true,
      setup: (act) => {
        act.krasue.model.root.setEnabled(false);
        act.horror.sightings.cancel();
        act.vigilGhost.reset();
        game.flags.set("ep1.act2.started", true);
        game.flags.set("ep1.haunt.portraitSkew", false);
        // Simulate Sora stepping upstairs in Act II, then returning downstairs to spot the slipping portrait.
        act.horror.vigilWrong.update(0.05, new Vector3(0, 2.5, -14));
        for (let i = 0; i < 12; i++) act.horror.vigilWrong.update(0.05, game.player.feet);
      },
    },
    {
      id: "new-haunt-06-shed-door-ajar",
      label: "New 6. Micro-Haunt: Tool Shed Door Creaked Half-Shut",
      feet: [-31.9, 0.0, -39.6],
      lookAt: [-32.85, 1.05, -36.8],
      lamp: true,
      setup: (act) => {
        act.krasue.model.root.setEnabled(false);
        act.horror.sightings.cancel();
        act.vigilGhost.reset();
        const doorAt = act.beats.shedDoor.marker.position;
        // Stand on the latch (+X) side inside the shed looking past the half-shut plank leaf out into the dark yard.
        const stand = new Vector3(
          doorAt.x + 0.85,
          act.border.groundAt(doorAt.x + 0.85, doorAt.z - 2.15),
          doorAt.z - 2.15,
        );
        const eye = new Vector3(stand.x, stand.y + 1.54, stand.z);
        const target = new Vector3(doorAt.x - 0.15, stand.y + 1.02, doorAt.z + 0.55);
        const d = target.subtract(eye);
        game.player.teleport(stand, Math.atan2(d.x, d.z));
        game.player.pitch = Math.atan2(-d.y, Math.hypot(d.x, d.z));
        act.beats.shedDoor.open(true);
        act.beats.shedDoor.creakAjar(0.56, 8.0);
        for (let i = 0; i < 24; i++) act.beats.shedDoor.update(0.05);
      },
    },
    {
      id: "new-haunt-07-road-echo-shops",
      label: "New 7. Micro-Haunt: Roadside Wet Footprints Facing Sora",
      feet: [-0.75, 0.1, 53.35],
      lookAt: [-0.25, 0.2, 56.2],
      lamp: true,
      setup: (act) => {
        act.krasue.model.root.setEnabled(false);
        act.horror.sightings.cancel();
        act.vigilGhost.reset();
        game.flags.set("ep1.puzzle.gate.open", false);
        // Stamp 5 fresh wet muddy bare footprints stepping cleanly across the wooden bridge right toward the camera!
        act.horror.shops.stageEchoFootprints(
          new Vector3(-0.08, 0.1, 56.32),
          new Vector3(-0.68, 0.1, 54.05),
        );
      },
    },
  ];

  const TRANSITION_SHOTS: readonly ShotSpec[] = [
    {
      id: "transition-01-preay-dissolve",
      label: "T1. Preay Mid-Dissolve + Shadow Mist",
      feet: [0, 2.5, -24.2],
      lookAt: [0, 3.82, -28.2],
      exactY: true,
      lamp: true,
      coldAura: 0.65,
      setup: (act) => {
        act.krasue.model.hideInstant();
        act.vigilGhost.reset();
        act.horror.sightings.cancel();
        act.horror.sightings.houseDoorway(new Vector3(0, 2.5, -28.0));
        for (let i = 0; i < 24; i++) act.horror.sightings.update(0.05);
        act.horror.sightings.preay.setPresence(0.62);
      },
    },
    {
      id: "transition-02-vigil-vanish-mist",
      label: "T2. Vigil Ghost Recoil Vanish & Shadow Mist",
      feet: [-2.45, 0.0, -12.95],
      lookAt: [-3.9, 1.48, -18.5],
      lamp: true,
      coldAura: 0.72,
      setup: (act) => {
        act.krasue.model.hideInstant();
        act.horror.sightings.cancel();
        act.vigilGhost.reset();
        game.flags.set("ep1.vigil.started", true);
        game.flags.set("ep1.ritual.coffinRefused", false);
        game.flags.set("ep1.ritual.tokenPlaced", false);
        game.flags.set("ep1.seal1.broken", false);
        game.flags.set("ep1.incense.scripted", false);
        act.vigil.incense.extinguish();
        const at = new Vector3(-3.35, act.border.groundAt(-3.35, -16.35) + 0.12, -16.35);
        const eye = game.camera.globalPosition;
        const yawToCam = Math.atan2(eye.x - at.x, eye.z - at.z);
        act.vigilGhost.brain.summon();
        act.vigilGhost.brain.position.copyFrom(at);
        act.vigilGhost.preay.place(at, yawToCam);
        for (let i = 0; i < 40; i++) {
          act.vigilGhost.brain.position.copyFrom(at);
          act.vigilGhost.update(0.05, false);
        }
        act.vigilGhost.brain.position.copyFrom(at);
        act.vigilGhost.brain.banish();
        // Advance ~0.95 s into C2 vanish (~0.70 presence, hovering backward with full shadow mist & moonlight!)
        for (let i = 0; i < 19; i++) act.vigilGhost.update(0.05, false);
        act.vigilGhost.preay.face(eye);
        act.vigilGhost.preay.watch(eye);
      },
    },
    {
      id: "transition-03-krasue-dissolve",
      label: "T3. Krasue C2 Dissolve & Glowing Viscera",
      feet: [11.5, 0.05, 31.2],
      lookAt: [16.5, 2.35, 28.4],
      lamp: false,
      setup: (act) => {
        act.horror.sightings.cancel();
        act.vigilGhost.reset();
        const pos = new Vector3(16.5, 2.45, 28.4);
        act.krasue.model.redness = 0.85;
        act.krasue.model.applyPresence(0.62);
        act.krasue.model.pose(
          pos,
          game.camera.globalPosition,
          1.5,
          true,
          new Vector3(-0.7, 0, 0.7),
          true,
          0.3,
        );
        // Re-apply presence after pose so mid-dissolve alpha + mist + glowing heart render together.
        act.krasue.model.applyPresence(0.62);
      },
    },
    {
      id: "transition-04-neakta-dissolve",
      label: "T4. Neak Ta Zero-Recompile C2 Dissolve & Mist",
      feet: [-1.8, 0.0, 29.8],
      lookAt: [2.6, 1.9, 32.4],
      lamp: false,
      flash: true,
      setup: (act) => {
        act.krasue.model.hideInstant();
        act.horror.sightings.cancel();
        act.vigilGhost.reset();
        const at = new Vector3(2.6, act.border.groundAt(2.6, 32.4), 32.4);
        act.neakTa.place(at, game.camera.globalPosition, 1.65);
        act.neakTa.watch(game.camera.globalPosition, true);
        act.neakTa.setEnabled(true);
        act.neakTa.shade(0.55);
        act.neakTa.fade(0.65);
        act.neakTa.light(6.5, 16.0, game.camera.globalPosition, true);
        act.lights.storm.hold = 0.58;
      },
    },
  ];

  for (const spec of [...SHOTS, ...PUZZLE_SHOTS, ...NEW_HAUNT_SHOTS, ...TRANSITION_SHOTS]) {
    const btn = document.createElement("button");
    btn.textContent = spec.label;
    btn.onclick = () => void stage(spec);
    nav.append(btn);
  }

  const captureList = async (list: readonly ShotSpec[], label: string) => {
    document.body.classList.add("capturing");
    engine.setSize(1280, 720);
    await frames(2);
    for (const spec of list) {
      await stage(spec);
      if (spec.flash) act.lights.storm.strike();
      await frames(2);
      await saveShot(engine, game.camera, spec.id);
      if (spec.id.startsWith("new-haunt-") || spec.id.startsWith("transition-")) {
        act.horror.sightings.cancel();
        act.vigilGhost.reset();
        act.neakTa.fade(1, 0);
        act.neakTa.setEnabled(false);
        act.krasue.model.hideInstant();
        act.lights.storm.hold = null;
      }
    }
    engine.resize();
    document.body.classList.remove("capturing");
    status.textContent = `DONE: Captured ${list.length} ${label} screenshots into debug-shots/`;
  };

  const capBtn = document.createElement("button");
  capBtn.textContent = "Capture All";
  capBtn.onclick = () => void captureList(SHOTS, "haunt");
  nav.append(capBtn);

  const capNewBtn = document.createElement("button");
  capNewBtn.textContent = "Capture New Haunts";
  capNewBtn.onclick = () => void captureList(NEW_HAUNT_SHOTS, "new-haunt");
  nav.append(capNewBtn);

  const capPuzBtn = document.createElement("button");
  capPuzBtn.textContent = "Capture Puzzles";
  capPuzBtn.onclick = () => void captureList(PUZZLE_SHOTS, "puzzle");
  nav.append(capPuzBtn);

  const lockUiBtn = document.createElement("button");
  lockUiBtn.textContent = "Preview Padlock UI";
  lockUiBtn.onclick = () => {
    game.flags.set("ep1.clue.noodleCalendar", true);
    game.flags.set("ep1.clue.motoLedger", true);
    game.cutscene = false;
    game.bus.emit("interact:use", { id: "interact_village_gate_lock" });
  };
  nav.append(lockUiBtn);

  if (params.has("auto")) {
    await captureList(SHOTS, "haunt");
  } else if (params.has("newHaunts")) {
    await captureList(NEW_HAUNT_SHOTS, "new-haunt");
  } else if (params.has("transitions")) {
    await captureList(TRANSITION_SHOTS, "transition");
  } else if (params.has("puzzles")) {
    await captureList(PUZZLE_SHOTS, "puzzle");
  } else {
    await stage(SHOTS[0]);
  }
}

void run().catch((err: unknown) => {
  status.textContent = `FAIL ${String(err)}`;
  console.error(err);
});
