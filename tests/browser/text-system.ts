/** Real UI components, isolated from graphics initialization and player saves. */
import { Hints, SaveIndicator, SatchelPanel, ScreenFade, Subtitles } from "@/ui/html/StoryUi";
import type { LoadingSceneTheme, LoadingStage } from "@/ui/html/LoadingScreen";
import { setControlText } from "@/ui/html/controlText";
import { DocumentReader } from "@/ui/html/DocumentReader";
import { ARRIVAL_NOTE } from "@/episodes/ep1/data/arrival";
import { NotebookReader } from "@/ui/html/NotebookReader";
import { ResolutionView } from "@/ui/html/ResolutionView";
import { ResolutionProgress } from "@/episodes/ep1/resolution/ResolutionProgress";
import { showWelcomeScreen, showBootError } from "@/ui/html/welcomeScreen";
import { PauseMenu } from "@/ui/html/PauseMenu";
import { readGraphicsSettings } from "@/render/graphicsSettings";
import { t } from "@/data/strings";
import { showRequirementsPage } from "@/ui/html/requirementsPage";
import { renderStallNotice } from "@/ui/html/renderStallNotice";
import { newGameSave } from "@/systems/saves/SaveData";
import { Flags } from "@/core/Flags";
import { Inventory } from "@/systems/inventory/Inventory";
import { EventBus } from "@/core/EventBus";
import { notebookContent } from "@/ui/notebook/notebookContent";
import type { Game } from "@/core/Game";
import type { SectionId } from "@/ui/diegetic/sketchbookContent";
import "@/ui/html/walker.css";

async function preview(): Promise<void> {
  if (!import.meta.env.DEV) return;
  const params = new URLSearchParams(location.search);
  const view = params.get("view") ?? "hud";
  const controls = document.querySelector<HTMLElement>(".text-preview-controls")!;
  for (const [id, label] of Object.entries({
    hud: "Gameplay",
    stealth: "Stealth",
    title: "Story card",
    satchel: "Satchel",
    document: "Document",
    notebook: "Notebook",
    ending: "Ending",
    map: "Ending map",
    summary: "Ending summary",
    credits: "Credits",
    choice: "Story choice",
    caught: "Caught",
    loading: "Loading",
    entry: "Entry",
    menu: "Main menu",
    pause: "Pause",
    requirements: "Requirements",
    error: "Load error",
    stall: "Render warning",
  })) {
    const link = document.createElement("a");
    link.href = `?view=${id}`;
    link.textContent = label;
    if (id === view) link.setAttribute("aria-current", "page");
    controls.append(link);
  }
  controls.hidden = params.has("clean");
  const overlay = document.getElementById("overlay")!;
  switch (view) {
    case "pause": {
      const graphics = readGraphicsSettings();
      new PauseMenu().open({
        resume: () => undefined,
        restart: () => undefined,
        quit: () => undefined,
        clock: t("pause.clock", { time: "23:45" }),
        // The Settings panel with its real controls; changes are not kept.
        settings: {
          graphics,
          loaded: graphics,
          device: { quality: "low", formFactor: "desktop" },
          sensitivity: 0.0022,
          invertY: false,
          touch: params.has("touch"),
          onGraphics: () => undefined,
          onLook: () => undefined,
        },
      });
      break;
    }
    case "title": {
      const fade = new ScreenFade();
      await fade.show({
        title: t("resolution.summary.title"),
        khmer: "បំណុលខ្មោច",
        body: t("episode.1"),
        button: t("welcome.continue"),
      });
      await fade.to(0, 0.65);
      break;
    }
    case "loading": {
      const fade = new ScreenFade();
      const rawScene = params.get("scene");
      const scene: LoadingSceneTheme =
        rawScene === "taxi" ||
        rawScene === "village" ||
        rawScene === "pagoda" ||
        rawScene === "drowned"
          ? rawScene
          : "studio";
      const rawStage = params.get("stage");
      const stage: LoadingStage =
        rawStage === "engine" ||
        rawStage === "area" ||
        rawStage === "scene" ||
        rawStage === "shaders"
          ? rawStage
          : "area";
      const rawRatio = params.get("ratio");
      const ratio =
        rawRatio !== null && Number.isFinite(Number(rawRatio)) ? Number(rawRatio) : 0.46;
      const pct = Math.round(Math.max(0, Math.min(1, ratio)) * 100);
      const labelByStage: Record<LoadingStage, string> = {
        engine: t("loading.engine"),
        area: t("loading.download"),
        scene: t("loading.scene"),
        shaders: t("loading.shaders"),
      };
      const detailByStage: Record<LoadingStage, string> = {
        engine: t("loading.engine.detail"),
        area: `52 MB / 114 MB · ${pct}%`,
        scene: t("loading.scene.detail"),
        shaders: t("loading.shaders.detail"),
      };
      fade.setLoading(labelByStage[stage], {
        ratio,
        detail: detailByStage[stage],
        stage,
        scene,
      });
      if (params.has("demo")) {
        let step = 0;
        const timeline: {
          label: string;
          ratio: number;
          detail: string;
          stage: LoadingStage;
        }[] = [
          {
            label: t("loading.engine"),
            ratio: 0.14,
            detail: t("loading.engine.detail"),
            stage: "engine",
          },
          {
            label: t("loading.download"),
            ratio: 0.36,
            detail: "34 MB / 114 MB · 30%",
            stage: "area",
          },
          {
            label: t("loading.download"),
            ratio: 0.62,
            detail: "84 MB / 114 MB · 74%",
            stage: "area",
          },
          {
            label: t("loading.scene"),
            ratio: 0.86,
            detail: t("loading.scene.detail"),
            stage: "scene",
          },
          {
            label: t("loading.shaders"),
            ratio: 0.96,
            detail: t("loading.shaders.detail"),
            stage: "shaders",
          },
        ];
        window.setInterval(() => {
          const item = timeline[step % timeline.length];
          if (step > 0 && step % timeline.length === 0) fade.setLoading(null);
          fade.setLoading(item.label, {
            ratio: item.ratio,
            detail: item.detail,
            stage: item.stage,
            scene,
          });
          step++;
        }, 2400);
      }
      break;
    }
    case "entry": {
      const fade = new ScreenFade();
      await fade.waitForEnter(() => {});
      await fade.to(0, 0.65);
      break;
    }
    case "satchel": {
      const satchel = new SatchelPanel();
      satchel.setAction({
        label: "Light the lamp · F",
        enabled: true,
        perform: () => satchel.close(),
      });
      satchel.open([
        { id: "lamp", name: "Hurricane lamp", note: "The lamp is out." },
        { id: "matches", name: "Matches", count: 10, note: "Keep them dry." },
        { id: "oil", name: "Kerosene oil", count: 2, note: "Amber bottle of lamp oil." },
        { id: "ward_marigold", name: "Marigold offering", note: "Fresh marigolds on brass." },
        { id: "bronze_token", name: "Bronze token", note: "Sok’s cast-bronze medallion." },
        { id: "letters", name: "Letters", note: "The letters from home." },
      ]);
      break;
    }
    case "document": {
      const arrival = params.get("note") === "arrival";
      const reader = new DocumentReader(
        arrival
          ? ARRIVAL_NOTE
          : [
              {
                title: t("resolution.slip.title"),
                text: t("resolution.slip.body"),
              },
              {
                title: t("resolution.map.title"),
                text: t("resolution.map.body1"),
              },
            ],
        arrival ? "Yay Mey’s instructions" : undefined,
      );
      reader.show(0, () => {});
      break;
    }
    case "notebook": {
      const flags = new Flags();
      const inventory = new Inventory(new EventBus());
      const book = {
        isRaised: true,
        isVisible: true,
        section: "now" as SectionId,
        refreshContent() {},
        setPresentationHidden() {},
        showSection() {},
        goToSection(section: SectionId) {
          this.section = section;
        },
      };
      const reader = new NotebookReader({
        sketchbook: book,
        input: { clear() {} },
        gated: {},
        satchel: { close() {} },
        stopInspecting() {},
        closeSketchbook() {
          reader.back();
        },
        notebookContent: () =>
          notebookContent(
            flags,
            inventory,
            new Set(["SB-01"]),
            { x: 0, y: 0, z: 0 },
            "Studio · Drafting table",
          ),
      } as unknown as Game);
      reader.show();
      break;
    }
    case "ending":
    case "credits":
    case "map":
    case "summary":
    case "choice": {
      const resolution = new ResolutionView();
      if (view === "map") await resolution.map();
      else if (view === "credits")
        await resolution.credits(
          [t("credits.episode1"), t("credits.created")],
          [t("credits.summary"), t("credits.export")],
        );
      else if (view === "summary") {
        const flags = new Flags();
        flags.set("lore.ep1.L1", true);
        await resolution.summary(new ResolutionProgress(flags));
      } else if (view === "choice")
        await resolution.show(
          "Sok’s journal",
          ["The journal is still in Sora’s hands. Vuthy waits beside the doorway."],
          ["Show Vuthy", "Keep the journal"],
        );
      else await resolution.slip();
      break;
    }
    case "caught": {
      const panel = document.createElement("div");
      panel.className = "walker-caught";
      const text = document.createElement("p");
      text.textContent = t("caught.page.hunt");
      panel.append(text);
      document.body.append(panel);
      break;
    }
    case "menu": {
      await showWelcomeScreen(overlay, {
        load: () =>
          Promise.resolve({ save: params.has("saved") ? newGameSave() : null, problem: null }),
      });
      break;
    }
    case "requirements": {
      showRequirementsPage(overlay, "no-webgpu");
      break;
    }
    case "error": {
      showBootError(overlay);
      break;
    }
    case "stall": {
      renderStallNotice.onStall?.(new Error("Preview of a recoverable rendering interruption."));
      break;
    }
    case "stealth": {
      const status = document.createElement("div");
      status.className = "road-stealth-status";
      status.setAttribute("role", "status");
      setControlText(
        status,
        "Footsteps at the gate. F puts out the lamp.\nStay beneath the pavilion. Hold C and let it pass.",
      );
      document.body.append(status);
      new Subtitles().show("Sora", "Those footsteps… Keep the lamp out. Let it pass.");
      break;
    }
    default: {
      const subtitles = new Subtitles();
      subtitles.show("Driver", "The rain has not stopped since we left the city.");
      new Hints().show("hint.sketchbook", 3600);
      new SaveIndicator().set(true);
    }
  }
}
void preview();
