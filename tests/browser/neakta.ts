/**
 * Dev-only review of the Neak Ta's four scenes in the real village (NeakTaShout.ts, NeakTaSeat.ts,
 * LastStandoff.ts, RitualShadow.ts): beside his shrine, his empty seat after a wrong offering, the
 * end of the last chase, and his shadow at the ritual. The buttons play them live; `neaktaReview.shot(...)` in the console saves a frame into `debug-shots/`.
 */
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Game } from "@/core/Game";
import { createEngine } from "@/render/createEngine";
import { detectDevice } from "@/render/detectDevice";
import { useLocalDecoders } from "@/render/decoders";
import { SaveStore } from "@/systems/saves/SaveStore";
import { saveShot } from "@/debug/saveShot";
import type { ActOne } from "@/episodes/ep1/act1/ActOne";
import { COFFIN_BURNER, CP6_FEET, RITUAL_BURNER } from "@/episodes/ep1/data/ritual";

const status = document.getElementById("status")!;
const nav = document.getElementById("controls")!;
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

async function run(): Promise<void> {
  if (!import.meta.env.DEV) return;
  const params = new URLSearchParams(location.search);
  params.set("start", "act1");
  history.replaceState(null, "", `${location.pathname}?${params}`);
  const engine = await createEngine(document.getElementById("game") as HTMLCanvasElement);
  if (!engine) throw new Error("WebGPU required");
  useLocalDecoders();
  const game = new Game(engine, await detectDevice());
  Object.defineProperty(game, "saves", {
    value: new SaveStore(undefined, "boon-sop-neakta-review"),
  });
  for (const flag of ["ep1.arrival.road", "ep1.arrival.courtyard", "ep1.puzzle.gate.open"])
    game.flags.set(flag, true);
  game.fade.waitForEnter = async () => {};
  await game.start({ audio: params.has("audio") });
  Object.defineProperty(game.input, "pointerLocked", { configurable: true, get: () => true });
  const act = (window as unknown as { act: ActOne }).act;
  while (game.cutscene) await pause(80);
  act.krasue.model.root.setEnabled(false);

  const frames = async (n = 4) => {
    for (let i = 0; i < n; i++)
      await new Promise<void>((done) => game.scene.onAfterRenderObservable.addOnce(() => done()));
  };
  const look = async (feet: Vector3, at: Vector3, lamp = true) => {
    // The ritual plays on into the dawn, and nothing haunts after that.
    if (game.flags.get("ep1.seal1.broken", false))
      status.textContent = "The ritual has ended this night: reload the page to play the others.";
    game.stopInspecting();
    feet.y = act.border.groundAt(feet.x, feet.z);
    const d = at.subtract(feet.add(new Vector3(0, 1.58, 0)));
    game.player.teleport(feet, Math.atan2(d.x, d.z));
    game.player.pitch = Math.atan2(-d.y, Math.hypot(d.x, d.z));
    if (lamp) act.vigil.lamp.light();
    else if (act.vigil.lamp.burning) act.vigil.lamp.putOut();
    await frames(6);
  };
  const shot = async (name: string) => {
    document.body.classList.add("capturing");
    await saveShot(engine, game.camera, name);
    document.body.classList.remove("capturing");
  };
  const ritual = async () => {
    const p = act.ritual.progress;
    for (const [flag, on] of [
      ["ep1.ritual.ready", true],
      ["ep1.ritual.tokenPlaced", true],
      ["ep1.seal1.broken", false],
    ] as const)
      game.flags.set(flag, on);
    if (!game.inventory.has("bronze_token")) game.inventory.add("bronze_token");
    if (!game.inventory.has("blessed_matches")) game.inventory.add("blessed_matches");
    // The chest's last note is long written by now; here it would open over the ritual.
    game.sketchbook?.restore(["SB-07"]);
    p.active = false;
    await look(CP6_FEET.clone(), RITUAL_BURNER);
    game.bus.emit("interact:use", { id: "interact_ritual_burner" });
  };
  const shout = async () => {
    await look(new Vector3(-1.2, 0, 36.2), new Vector3(3, 1.7, 33.6));
    act.horror.stage("shout");
  };
  const shrine = async () => {
    await look(new Vector3(1.3, 0, 33.7), new Vector3(3.9, 1.1, 34.9));
    act.horror.neakTaSeat.begin();
  };
  /** Sora already in the altar's light, the ghost a few metres behind her. */
  const chase = async (side: "west" | "south" = "west") => {
    game.flags.set("ep1.ritual.tokenPlaced", false);
    const west = side === "west";
    await look(
      west ? new Vector3(-3.9, 0, -12.6) : new Vector3(2.2, 0, -11.6),
      COFFIN_BURNER.add(new Vector3(0, 0.8, 0)),
    );
    act.escape.standoff.cancel();
    act.escape.standoff.begin(west ? new Vector3(-9.4, 0, -10.75) : new Vector3(2.4, 0, -6), false);
  };
  for (const [label, play] of [
    ["Pay me back!", shout],
    ["Wrong offering: his empty seat", shrine],
    ["The end of the last chase", () => chase()],
    ["The ritual", ritual],
  ] as const) {
    const button = document.createElement("button");
    button.textContent = label;
    button.onclick = () => void play();
    nav.append(button);
  }
  Object.assign(window, {
    neaktaReview: { game, act, engine, frames, look, shot, shout, ritual, shrine, chase, Vector3 },
  });
  status.textContent = "Ready.";
}

run().catch((error: unknown) => {
  status.textContent = String(error);
  console.error(error);
});
