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
  milestone: {
    feet: pt(97.3, -4.1, 0.1),
    target: pt(95.0, -5.85, 0.52),
    lamp: true,
  },
  grocery_ext: {
    feet: pt(94.8, 0.4, 0.1),
    target: pt(93.0, 7.6, 2.05),
    lamp: true,
  },
  grocery_int: {
    feet: pt(93.0, 7.4, 0.52),
    target: pt(92.4, 10.2, 1.35),
    lamp: true,
  },
  offering_ext: {
    feet: pt(83.2, 0.2, 0.1),
    target: pt(81.0, 7.6, 1.95),
    lamp: true,
  },
  offering_int: {
    feet: pt(80.8, 7.4, 0.52),
    target: pt(80.2, 10.2, 1.35),
    lamp: true,
  },
  coffin_ext: {
    feet: pt(78.8, -0.2, 0.1),
    target: pt(76.5, -7.8, 2.05),
    lamp: true,
  },
  coffin_int: {
    feet: pt(76.3, -7.2, 0.52),
    target: pt(77.2, -9.8, 1.25),
    lamp: true,
  },
  coffin_bench: {
    feet: pt(76.4, -7.8, 0.52),
    target: pt(74.2, -9.15, 0.98),
    lamp: true,
  },
  incense_ext: {
    feet: pt(65.8, -0.2, 0.1),
    target: pt(63.5, -7.6, 1.95),
    lamp: true,
  },
  incense_int: {
    feet: pt(63.5, -7.3, 0.52),
    target: pt(64.2, -10.1, 1.35),
    lamp: true,
  },
  noodle_ext: {
    feet: pt(53.8, -0.2, 0.1),
    target: pt(51.5, -7.6, 1.95),
    lamp: true,
  },
  noodle_int: {
    feet: pt(52.2, -5.6, 0.52),
    target: pt(50.9, -9.8, 1.3),
    lamp: true,
  },
  tasaing_ext: {
    feet: [-0.8, 0.1, 2.2],
    target: [-6.8, 1.95, -0.4],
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
  go(current);
  if (url.searchParams.has("lamp")) setLamp(url.searchParams.get("lamp") === "1");

  setInterval(() => {
    const fps = engine.getFps().toFixed(0);
    const activeMeshes = game.scene.getActiveMeshes().length;
    const lampState = road.equipment.lamp.burning ? "ON" : "OFF";
    output.textContent = `View: ${current} | Lamp: ${lampState} | FPS: ${fps} | ActiveMeshes: ${activeMeshes} | HeroProps: ${heroMeshes} | ShopLights: ${flameLights} | Errors: ${errorCount}`;
  }, 400);
}

void boot().catch((err) => {
  output.textContent = "BOOT ERROR: " + String(err);
  console.error(err);
});
