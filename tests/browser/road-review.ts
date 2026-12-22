/** Development-only visual review harness for Episode 2 Scene I (The Road to Wat Prey Sre). */
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Game } from "@/core/Game";
import { createEngine } from "@/render/createEngine";
import { detectDevice } from "@/render/detectDevice";
import { useLocalDecoders } from "@/render/decoders";
import { isQualityName } from "@/render/qualityPresets";
import { SaveStore } from "@/systems/saves/SaveStore";
import { newGameSave } from "@/systems/saves/SaveData";
import { roadPoint } from "@/episodes/ep2/road/roadCurve";
import type { TempleRoad } from "@/episodes/ep2/road/TempleRoad";

interface ViewSpec {
  feet: [number, number, number];
  target: [number, number, number];
  lamp: boolean;
}

function pt(z: number, lat: number, y: number): [number, number, number] {
  const p = roadPoint(z, lat);
  return [p.x, y, p.z];
}

const VIEWS: Record<string, ViewSpec> = {
  spawn_off: {
    feet: pt(97.5, 0.5, 0.1),
    target: pt(80.0, 0.0, 1.8),
    lamp: false,
  },
  spawn_on: {
    feet: pt(97.5, 0.5, 0.1),
    target: pt(80.0, 0.0, 1.8),
    lamp: true,
  },
  road_grass: {
    feet: pt(52.0, 1.4, 0.1),
    target: pt(46.0, 3.8, 0.8),
    lamp: true,
  },
  road_mid: {
    feet: pt(48.5, 1.0, 0.1),
    target: pt(46.0, 6.5, 1.0),
    lamp: true,
  },
  spirit_checkpoint: {
    feet: pt(15.5, 2.5, 0.1),
    target: pt(11.0, 6.2, 1.35),
    lamp: true,
  },
  stupa_field: {
    feet: [3.2, 0.35, 1.0],
    target: [10.8, 1.65, -2.5],
    lamp: true,
  },
  stupa_closeup: {
    feet: [6.4, 0.3, -0.4],
    target: [8.4, 1.55, -0.4],
    lamp: true,
  },
  fallen_block: {
    feet: [0.0, 0.35, -2.8],
    target: [0.0, 1.05, -7.2],
    lamp: true,
  },
  floating_check: {
    feet: pt(65.5, -1.2, 0.2),
    target: pt(57.5, -3.5, 1.6),
    lamp: true,
  },
  milestone_209: {
    feet: pt(97.2, -2.5, 0.1),
    target: pt(95.0, -4.3, 0.65),
    lamp: true,
  },
  neakta_shrine: {
    feet: pt(57.5, 6.2, 0.1),
    target: pt(57.5, 9.5, 1.35),
    lamp: true,
  },
  coffin_flag: {
    feet: pt(79.2, -3.5, 0.15),
    target: pt(78.6, -5.6, 2.05),
    lamp: true,
  },
  offering_ext: {
    feet: pt(87.2, 0.0, 0.1),
    target: pt(84.5, 7.6, 2.05),
    lamp: true,
  },
  offering_veranda: {
    feet: pt(84.7, 5.75, 0.55),
    target: pt(86.5, 6.15, 1.25),
    lamp: true,
  },
  offering_baskets: {
    feet: pt(83.65, 5.95, 0.55),
    target: pt(82.45, 6.15, 1.12),
    lamp: true,
  },
  offering_door: {
    feet: pt(84.5, 5.45, 0.55),
    target: pt(84.5, 8.2, 1.08),
    lamp: true,
  },
  offering_int: {
    feet: pt(84.0, 7.75, 0.55),
    target: pt(82.65, 8.75, 1.25),
    lamp: true,
  },
  offering_back: {
    feet: pt(84.1, 10.9, 0.55),
    target: pt(85.2, 13.0, 1.15),
    lamp: true,
  },
  offering_shelf_corner: {
    feet: pt(84.55, 12.2, 0.55),
    target: pt(83.35, 14.1, 1.52),
    lamp: true,
  },
  offering_window: {
    feet: pt(84.4, 12.2, 0.55),
    target: pt(84.5, 14.6, 1.65),
    lamp: true,
  },
  incense_shelves: {
    feet: pt(62.4, -8.5, 0.55),
    target: pt(62.5, -10.5, 1.42),
    lamp: true,
  },
  house_west: {
    feet: pt(92.0, -6.5, 0.2),
    target: pt(92.0, -13.0, 1.45),
    lamp: true,
  },
  house_east: {
    feet: pt(68.5, 4.8, 0.2),
    target: pt(68.5, 12.6, 2.05),
    lamp: true,
  },
  offering_crate: {
    feet: pt(85.85, 12.55, 0.55),
    target: pt(86.86, 13.86, 0.72),
    lamp: true,
  },
  offering_trough: {
    feet: pt(88.25, 8.85, 0.55),
    target: pt(89.55, 9.1, 0.88),
    lamp: true,
  },
  offering_annex: {
    feet: pt(88.8, 7.9, 0.55),
    target: pt(89.1, 10.8, 1.12),
    lamp: true,
  },
  coffin_ext: {
    feet: pt(79.4, 0.0, 0.1),
    target: pt(76.5, -7.8, 2.05),
    lamp: true,
  },
  coffin_veranda: {
    feet: pt(76.5, -5.95, 0.55),
    target: pt(78.05, -6.05, 1.35),
    lamp: true,
  },
  coffin_int: {
    feet: pt(76.4, -7.65, 0.55),
    target: pt(78.35, -9.45, 1.25),
    lamp: true,
  },
  coffin_north: {
    feet: pt(76.5, -7.65, 0.55),
    target: pt(75.05, -9.15, 1.25),
    lamp: true,
  },
  coffin_back: {
    feet: pt(77.1, -10.75, 0.55),
    target: pt(75.4, -13.9, 1.35),
    lamp: true,
  },
  coffin_bench: {
    feet: pt(75.5, -11.95, 0.55),
    target: pt(74.22, -13.8, 1.15),
    lamp: true,
  },
  coffin_annex: {
    feet: pt(72.1, -7.75, 0.55),
    target: pt(71.7, -10.8, 1.2),
    lamp: true,
  },
  incense_ext: {
    feet: pt(63.4, 0.0, 0.1),
    target: pt(60.5, -7.6, 2.0),
    lamp: true,
  },
  incense_veranda: {
    feet: pt(60.2, -5.75, 0.55),
    target: pt(58.5, -6.15, 1.25),
    lamp: true,
  },
  incense_int: {
    feet: pt(61.05, -7.75, 0.55),
    target: pt(62.35, -8.75, 1.25),
    lamp: true,
  },
  incense_back: {
    feet: pt(60.3, -10.9, 0.55),
    target: pt(58.3, -13.3, 1.3),
    lamp: true,
  },
  incense_candles: {
    feet: pt(61.0, -11.9, 0.55),
    target: pt(62.52, -13.8, 1.25),
    lamp: true,
  },
  incense_annex: {
    feet: pt(56.5, -8.35, 0.55),
    target: pt(55.9, -11.0, 1.25),
    lamp: true,
  },
  temple_ext: {
    feet: [-0.2, 0.15, 2.4],
    target: [-7.2, 2.35, -0.4],
    lamp: true,
  },
  temple_nave: {
    feet: [-8.0, 1.1, -0.4],
    target: [-14.8, 2.25, -0.4],
    lamp: true,
  },
  temple_altar: {
    feet: [-12.4, 1.45, -0.35],
    target: [-16.4, 2.35, -0.4],
    lamp: true,
  },
  temple_north_chapel: {
    feet: [-10.75, 1.1, -3.2],
    target: [-10.75, 1.9, -7.2],
    lamp: true,
  },
  temple_south_chapel: {
    feet: [-10.75, 1.1, 2.4],
    target: [-10.75, 1.9, 6.4],
    lamp: true,
  },
};

const output = document.getElementById("results")!;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
async function wait(test: () => boolean, label: string, timeout = 30000): Promise<void> {
  const until = performance.now() + timeout;
  while (!test()) {
    if (performance.now() > until) throw new Error("Timed out: " + label);
    await sleep(50);
  }
}

async function boot(): Promise<void> {
  if (!import.meta.env.DEV) return;
  let errorCount = 0;
  window.addEventListener("error", () => errorCount++);
  window.addEventListener("unhandledrejection", () => errorCount++);

  const url = new URL(location.href);
  url.searchParams.set("start", "ep2");
  url.searchParams.set("scene", "road");
  history.replaceState(null, "", url);

  const engine = await createEngine(document.getElementById("game") as HTMLCanvasElement);
  if (!engine) throw new Error("WebGPU required");
  useLocalDecoders();
  const device = await detectDevice();
  const quality = url.searchParams.get("quality");
  if (isQualityName(quality)) device.quality = quality;

  const game = new Game(engine, device);
  const saves = new SaveStore(undefined, "boon-sop-ep2-road-review");
  Object.defineProperty(game, "saves", { value: saves });
  await saves.clear("autosave");
  await saves.clear("checkpoint");
  const reviewSave = newGameSave();
  reviewSave.episode = 2;
  reviewSave.flags = { "ep2.started": true };
  reviewSave.inventory = { satchel: 1, sketchbook: 1, lamp: 1, matches: 10, oil: 2 };
  reviewSave.lamp = { oil: 1, state: "out" };
  await saves.save("autosave", reviewSave);

  game.fade.waitForEnter = () => Promise.resolve();
  await game.start({ audio: false });
  const road = await (async () => {
    await wait(() => !!(window as unknown as { road?: TempleRoad }).road, "road initialization");
    return (window as unknown as { road: TempleRoad }).road;
  })();
  await wait(() => road.active && !game.cutscene, "road begin");
  await game.fade.to(0, 0);
  game.hints.hide();
  game.subtitles.hide();

  const heroMeshes = game.scene.meshes.filter((m) => m.name.startsWith("ep2_hero_")).length;
  const flameLights = road.lights.flames.length;
  let current = url.searchParams.get("view") ?? "spawn_off";

  const setLamp = (on: boolean) => {
    if (on) {
      road.equipment.lamp.restoreAtLeast(0.8);
      if (!road.equipment.lamp.burning) road.equipment.lamp.light();
    } else if (road.equipment.lamp.burning) {
      road.equipment.lamp.putOut();
    }
  };

  const go = (view: string) => {
    const spec = VIEWS[view];
    if (!spec) return;
    current = view;
    const at = Vector3.FromArray(spec.feet);
    const to = Vector3.FromArray(spec.target);
    game.player.teleport(at, Math.atan2(to.x - at.x, to.z - at.z));
    game.player.pitch = Math.atan2(at.y + 1.58 - to.y, Math.hypot(to.x - at.x, to.z - at.z));
    game.fallGuard.reset(at);
    game.input.clear();
    setLamp(spec.lamp);
  };

  for (const btn of document.querySelectorAll<HTMLButtonElement>("[data-view]")) {
    btn.onclick = () => go(btn.dataset.view!);
  }
  document.getElementById("lampToggle")!.onclick = () => setLamp(!road.equipment.lamp.burning);
  document.getElementById("clean")!.onclick = () => {
    document.getElementById("review")!.hidden = true;
    output.hidden = true;
  };

  if (!(current in VIEWS)) current = "spawn_off";
  (window as unknown as { reviewGo?: (view: string) => void }).reviewGo = go;
  go(current);
  if (url.searchParams.has("lamp")) setLamp(url.searchParams.get("lamp") === "1");

  setInterval(() => {
    const fps = engine.getFps().toFixed(0);
    const activeMeshes = game.scene.getActiveMeshes().length;
    const lampState = road.equipment.lamp.burning ? "ON" : "OFF";
    output.textContent = `View: ${current} | FPS: ${fps} | Active meshes: ${activeMeshes} | Lights: ${flameLights} | Hero props: ${heroMeshes} | Lamp: ${lampState} | Errors: ${errorCount}`;
  }, 400);
}

void boot().catch((err) => {
  output.textContent = "BOOT ERROR: " + String(err);
  console.error(err);
});
