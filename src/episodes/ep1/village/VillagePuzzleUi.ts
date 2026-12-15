import "@/ui/html/villagePuzzle.css";
import { t, type StringKey } from "@/data/strings";
import {
  WARD_STATIONS,
  type IncenseCount,
  type WardOfferingId,
  type WardStationId,
} from "../data/villagePuzzles";

const OFFERING_META: Record<WardOfferingId, { label: StringKey; sub: StringKey; icon: string }> = {
  well_water: { label: "puzzle.ward.water", sub: "puzzle.ward.water.sub", icon: "◠" },
  sacred_thread: { label: "puzzle.ward.thread", sub: "puzzle.ward.thread.sub", icon: "◎" },
  ward_marigold: { label: "puzzle.ward.marigold", sub: "puzzle.ward.marigold.sub", icon: "❀" },
};

/**
 * Tactile, museum-grade diegetic puzzle modals & well-tension HUD for Episode 1 Village:
 * - Puzzle 2: Diegetic Brick Well Rope-Strain HUD during `tug_danger`
 * - Puzzle 3: Khmer Ancestral Ward Altar Rite (offering cards + visual incense stick selector)
 */
export class VillagePuzzleUi {
  private readonly root = document.createElement("div");
  private readonly panel = document.createElement("div");
  private readonly tensionRoot = document.createElement("div");
  private readonly tensionLabel = document.createElement("p");
  private readonly tensionBarFill = document.createElement("div");
  private onClose: (() => void) | null = null;
  private modalKeyHandler: ((e: KeyboardEvent) => void) | null = null;
  private readonly abort = new AbortController();

  constructor() {
    this.root.className = "vp-overlay";
    this.root.hidden = true;
    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.panel.className = "vp-panel";
    this.root.append(this.panel);
    document.body.append(this.root);

    // Diegetic well-tug tension HUD (non-blocking bottom banner)
    this.tensionRoot.className = "vp-tension";
    this.tensionRoot.hidden = true;
    this.tensionLabel.className = "vp-tension-label";
    const track = el("div", "vp-tension-track");
    this.tensionBarFill.className = "vp-tension-fill";
    track.append(this.tensionBarFill);
    this.tensionRoot.append(this.tensionLabel, track);
    document.body.append(this.tensionRoot);

    window.addEventListener(
      "keydown",
      (e) => {
        if (!this.isOpen) return;
        if (e.code === "Escape") {
          e.preventDefault();
          this.close();
          return;
        }
        this.modalKeyHandler?.(e);
      },
      { signal: this.abort.signal },
    );
  }

  get isOpen(): boolean {
    return !this.root.hidden;
  }

  /** Updates the non-blocking brick well rope-tug tension indicator during `tug_danger`. */
  setWellTension(active: boolean, progress: number, text: string, danger: boolean): void {
    this.tensionRoot.hidden = !active;
    if (!active) return;
    this.tensionLabel.textContent = text;
    this.tensionRoot.classList.toggle("vp-tension-danger", danger);
    this.tensionBarFill.style.width = `${Math.round(Math.max(0, Math.min(1, progress)) * 100)}%`;
  }

  close(): void {
    if (!this.isOpen) return;
    this.root.hidden = true;
    this.modalKeyHandler = null;
    const cb = this.onClose;
    this.onClose = null;
    cb?.();
  }

  dispose(): void {
    this.abort.abort();
    this.root.remove();
    this.tensionRoot.remove();
  }

  /** Puzzle 3: Four-Direction Ancestral Ward Station Offering & Incense Count. */
  openWardStation(opts: {
    stationId: WardStationId;
    availableOfferings: WardOfferingId[];
    solvedCount: number;
    onSelectSound: () => void;
    onCommit: (
      offering: WardOfferingId,
      incense: IncenseCount,
    ) => { ok: boolean; message: string; closeAfter?: boolean };
    onClose: () => void;
  }): void {
    const spec = WARD_STATIONS.find((s) => s.id === opts.stationId);
    if (!spec) return;
    let selectedOffering: WardOfferingId | null = opts.availableOfferings[0] ?? null;
    let selectedIncense: IncenseCount = 3;

    this.panel.replaceChildren();
    this.panel.className = "vp-panel vp-panel-ward";

    const eyebrow = el(
      "p",
      "vp-eyebrow",
      t("puzzle.ward.eyebrow", { solved: opts.solvedCount, total: WARD_STATIONS.length }),
    );
    const title = el("h2", "vp-title", t(`puzzle.ward.${spec.id}.name`));
    const inscription = el("blockquote", "vp-inscription", t(`puzzle.ward.${spec.id}.hint`));
    const status = el("p", "vp-status", "");

    const offGroup = el("div", "vp-group");
    offGroup.append(el("span", "vp-dial-label", t("puzzle.ward.offering")));
    const offGrid = el("div", "vp-choice-grid");
    const offButtons: { id: WardOfferingId; node: HTMLButtonElement }[] = [];
    for (const id of ["well_water", "sacred_thread", "ward_marigold"] as WardOfferingId[]) {
      const has = opts.availableOfferings.includes(id);
      const meta = OFFERING_META[id];
      const b = document.createElement("button");
      b.type = "button";
      b.className = "vp-choice vp-choice-card";
      b.disabled = !has;
      b.setAttribute("aria-pressed", String(id === selectedOffering));
      b.append(
        el("span", "vp-choice-icon", meta.icon),
        el("span", "vp-choice-title", t(meta.label)),
        el("span", "vp-choice-sub", t(has ? meta.sub : "puzzle.ward.notCarried")),
      );
      b.addEventListener("click", () => {
        selectedOffering = id;
        opts.onSelectSound();
        for (const item of offButtons)
          item.node.setAttribute("aria-pressed", String(item.id === selectedOffering));
      });
      offButtons.push({ id, node: b });
      offGrid.append(b);
    }
    offGroup.append(offGrid);

    const incGroup = el("div", "vp-group");
    incGroup.append(el("span", "vp-dial-label", t("puzzle.ward.incense")));
    const incGrid = el("div", "vp-choice-grid");
    const incButtons: { n: IncenseCount; node: HTMLButtonElement }[] = [];
    const incSpecs: { n: IncenseCount; sticks: string; title: string; sub: string }[] = [
      { n: 1, sticks: "│", title: t("puzzle.ward.stick1"), sub: t("puzzle.ward.stick1.sub") },
      { n: 2, sticks: "│ │", title: t("puzzle.ward.stick2"), sub: t("puzzle.ward.stick2.sub") },
      { n: 3, sticks: "│ │ │", title: t("puzzle.ward.stick3"), sub: t("puzzle.ward.stick3.sub") },
    ];
    for (const s of incSpecs) {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "vp-choice vp-choice-card";
      b.setAttribute("aria-pressed", String(s.n === selectedIncense));
      b.append(
        el("span", "vp-choice-sticks", s.sticks),
        el("span", "vp-choice-title", s.title),
        el("span", "vp-choice-sub", s.sub),
      );
      b.addEventListener("click", () => {
        selectedIncense = s.n;
        opts.onSelectSound();
        for (const item of incButtons)
          item.node.setAttribute("aria-pressed", String(item.n === selectedIncense));
      });
      incButtons.push({ n: s.n, node: b });
      incGrid.append(b);
    }
    incGroup.append(incGrid);

    const actions = el("div", "vp-actions");
    const cancel = btn("ui-button", t("puzzle.ward.leave"), () => this.close());
    const confirm = btn("ui-button ui-button-primary", t("puzzle.ward.place"), () => {
      if (!selectedOffering) {
        status.textContent = t("puzzle.ward.nothing");
        return;
      }
      const res = opts.onCommit(selectedOffering, selectedIncense);
      status.textContent = res.message;
      if (res.ok || res.closeAfter) this.close();
    });
    actions.append(cancel, confirm);

    this.panel.append(eyebrow, title, inscription, offGroup, incGroup, status, actions);
    this.show(opts.onClose);
    confirm.focus();
  }

  private show(onClose: () => void): void {
    this.onClose = onClose;
    this.root.hidden = false;
  }
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function btn(className: string, label: string, onClick: () => void): HTMLButtonElement {
  const b = document.createElement("button");
  b.type = "button";
  b.className = className;
  b.textContent = label;
  b.addEventListener("click", onClick);
  return b;
}
