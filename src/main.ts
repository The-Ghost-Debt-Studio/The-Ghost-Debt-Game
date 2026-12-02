import type { Game } from "./core/Game";
import { detectDevice } from "./render/detectDevice";
import { readGraphicsSettings } from "./render/graphicsSettings";
import { isQualityName } from "./render/qualityPresets";
import { hasSpike, runSpike } from "./spikes";
import { showRequirementsPage } from "./ui/html/requirementsPage";
import { installDiagnostics } from "./ui/html/diagnostics";
import { showGpuLoss } from "./ui/html/renderStallNotice";
import { t } from "./data/strings";
import {
  readWelcomeSettings,
  showBootError,
  showWelcomeScreen,
  wantsTouch,
} from "./ui/html/welcomeScreen";

/**
 * The engine and the game live in separate chunks so the welcome screen renders
 * first without competing with Babylon.js for bandwidth or main-thread parse time.
 * Preloading starts right after first paint (or immediately for direct-entry URLs).
 */
const importGameModules = () =>
  Promise.all([
    import("./core/Game"),
    import("./render/createEngine"),
    import("./render/decoders"),
  ]);
let gameModulesPromise: ReturnType<typeof importGameModules> | null = null;
function loadGameModules(): ReturnType<typeof importGameModules> {
  if (!gameModulesPromise) {
    gameModulesPromise = importGameModules();
    // A failed download is reported when boot awaits it, not while the welcome screen is up.
    gameModulesPromise.catch(() => undefined);
  }
  return gameModulesPromise;
}

// ?debug: errors and GPU warnings on screen, for phones and tablets that have no console.
const diagnostics = new URLSearchParams(location.search).has("debug") ? installDiagnostics() : null;

function installLandscapeGate(): void {
  if (document.querySelector(".landscape-gate")) return;
  const gate = document.createElement("div");
  gate.className = "landscape-gate";
  gate.setAttribute("role", "status");
  gate.innerHTML = `<div class="landscape-gate-card"><svg class="landscape-gate-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><rect x="7" y="2.5" width="10" height="19" rx="2"/><path d="M11 18.5h2"/><path d="M3 10a9 9 0 0 1 2.2-5.8M4.5 2.5v2.5H7"/></svg><p class="landscape-gate-text"></p></div>`;
  gate.querySelector(".landscape-gate-text")!.textContent = t("touch.rotate");
  document.body.append(gate);
}

async function boot(): Promise<void> {
  installLandscapeGate();
  const canvas = document.getElementById("game") as HTMLCanvasElement;
  const overlay = document.getElementById("overlay") as HTMLElement;
  overlay.hidden = true;

  const params = new URLSearchParams(window.location.search);
  const spike = params.get("spike");
  // Keep existing developer/checkpoint entry URLs direct.
  const direct =
    hasSpike(spike) || params.has("start") || params.has("continue") || params.has("episode");
  if (direct) {
    void loadGameModules();
  } else {
    // Let the welcome plate and fonts paint first, then warm the engine chunks behind it.
    requestAnimationFrame(() => {
      window.setTimeout(() => void loadGameModules(), 150);
    });
  }
  // The device check runs behind the title screen, whose settings name the "Auto" pick.
  const detecting = detectDevice();
  void detecting
    .then((profile) => {
      document.documentElement.dataset.handheld = String(profile.formFactor !== "desktop");
      document.documentElement.dataset.formFactor = profile.formFactor;
    })
    .catch(() => undefined);
  const settings = direct
    ? readWelcomeSettings()
    : await showWelcomeScreen(overlay, undefined, detecting);

  // Browsers without (hardware) WebGPU get the requirements page.
  const device = await detecting;
  console.info(`[boot] ${device.label} → ${device.blocked ?? `${device.quality} preset`}`);
  diagnostics?.note(
    `device: ${device.label} · ${device.formFactor} → ${device.blocked ?? `${device.quality} preset`}`,
  );
  if (device.blocked) {
    showRequirementsPage(overlay, device.blocked);
    return;
  }

  const [{ Game }, { createEngine }, { useLocalDecoders }] = await loadGameModules();
  const engine = await createEngine(canvas, { handheld: device.formFactor !== "desktop" });
  if (!engine) {
    showRequirementsPage(overlay, "no-webgpu");
    return;
  }

  useLocalDecoders();
  diagnostics?.attach(engine);
  showGpuLoss(engine);

  // Phase 1 spikes: ?spike=s1 (movement), ?spike=s2 (lighting), ?spike=s3 (assets), ?spike=s4 (spatial audio), ?spike=s5 (sketchbook), ?spike=s6 (saves) or ?spike=s7 (atmosphere).
  if (hasSpike(spike)) {
    await runSpike(spike, engine, params, device);
    return;
  }

  // The player's graphics settings. Development builds only: ?quality=low|medium|high|ultra
  // tests a preset without changing them.
  const graphics = readGraphicsSettings();
  const forced = params.get("quality");
  if (import.meta.env.DEV && isQualityName(forced)) graphics.preset = forced;
  const game = new Game(
    engine,
    device,
    import.meta.env.DEV && ["ep2-play", "ep3-play"].includes(params.get("profile") ?? "")
      ? `boon-sop-${params.get("profile")}`
      : undefined,
    { graphics, touch: wantsTouch(settings.touchControls, device) },
  );
  game.input.sensitivity = settings.sensitivity;
  game.input.invertY = settings.invertY;
  await game.start({ audio: settings.sound });
  diagnostics?.note("game started");
  overlay.hidden = true;
  overlay.replaceChildren();

  // Development builds only: inspect the game from the browser console.
  if (import.meta.env.DEV) {
    (window as unknown as { game: Game }).game = game;
  }
}

void boot().catch((error: unknown) => {
  console.error("[boot]", error);
  showBootError(document.getElementById("overlay")!);
});
