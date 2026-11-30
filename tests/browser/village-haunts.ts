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
    id: "haunt-01-road-gate",
    label: "1. Road: the dentist's gate hauled shut",
    feet: [-11.5, 0.1, 52.5],
    lookAt: [-11.46, 1.2, 46.3],
    lamp: true,
    setup: (act) => {
      act.krasue.model.root.setEnabled(false);
      act.horror.road.closeNow(6);
    },
  },
  {
    id: "haunt-02-field",
    label: "2. Paddies: a woman standing in the rice",
    feet: [1.5, 0.0, 25.0],
    lookAt: [-21.5, 1.2, 21.0],
    lamp: false,
    flash: true,
    setup: (act) => {
      act.krasue.model.root.setEnabled(false);
      act.horror.stage("field");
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
    act.lights.coldAura = spec.coldAura ?? 0;
    if (spec.lamp) act.vigil.lamp.light();
    else if (act.vigil.lamp.burning) act.vigil.lamp.putOut();

    await frames(3);
    // The haunts play out on their own clock; the puzzle shots hold still.
    game.cutscene = !spec.id.startsWith("haunt");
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

  for (const spec of [...SHOTS, ...PUZZLE_SHOTS]) {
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
    }
    engine.resize();
    document.body.classList.remove("capturing");
    status.textContent = `DONE: Captured ${list.length} ${label} screenshots into debug-shots/`;
  };

  const capBtn = document.createElement("button");
  capBtn.textContent = "Capture All";
  capBtn.onclick = () => void captureList(SHOTS, "haunt");
  nav.append(capBtn);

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
