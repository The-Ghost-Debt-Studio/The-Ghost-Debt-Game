import "@/ui/html/gateLock.css";
import "@/ui/html/villagePuzzle.css";
import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import type { Scene } from "@babylonjs/core/scene";
import { t, type StringKey } from "@/data/strings";
import { KANHA_LAYOUT, SLOTS, type Offering, type Slot, type Tray } from "../data/betel";
import { button, el, place, shareOf } from "../village/closeUpDom";
import { BetelTrayCloseUp, type BetelPickTarget } from "./BetelTrayCloseUp";

const SLOT_LABELS: Record<Slot, StringKey> = {
  back: "puzzle.betel.slot.back",
  left: "puzzle.betel.slot.left",
  centre: "puzzle.betel.slot.centre",
  right: "puzzle.betel.slot.right",
  front: "puzzle.betel.slot.front",
};

const OFFERING_LABELS: Record<Offering, StringKey> = {
  betel: "puzzle.betel.item.betel",
  areca: "puzzle.betel.item.areca",
  lime: "puzzle.betel.item.lime",
  candle: "puzzle.betel.item.candle",
  incense: "puzzle.betel.item.incense",
};

export interface BetelTrayScreenOptions {
  getTray: () => Readonly<Tray>;
  hasInSatchel: (offering: Offering) => boolean;
  drawingSeen: boolean;
  tornHalfFound: boolean;
  show: (scene: Scene | null) => void;
  onPlace: (slot: Slot, offering: Offering) => void;
  onRemove: (slot: Slot) => void;
  onClearAll: () => void;
  onCheck: () => { ok: boolean; wrong: Slot[]; message: string };
  onClose: () => void;
}

/**
 * Real-3D close-up screen for arranging Mother's betel offering tray:
 * renders the actual PBR lacquer tray and 5 real 3D offering models directly via CloseUpStage
 * (zero schematic icons or drawings), with click-to-lift and click-to-place interaction.
 */
export class BetelTrayScreen {
  private readonly root = el("div", "gl-screen bt-screen");
  private readonly status = el("p", "gl-status");
  private readonly prompt = el("p", "gl-how");
  private readonly hoverTag = el("div", "bt-hover-tag");
  private readonly clearBtn: HTMLButtonElement;
  private readonly offerBtn: HTMLButtonElement;
  private readonly closeUp: BetelTrayCloseUp;
  private readonly abort = new AbortController();
  private readonly resize: ResizeObserver;
  private held: Offering | null = null;
  private focusedSlot: Slot | null = null;
  private hovered: BetelPickTarget = null;
  private wrongSlots = new Set<Slot>();
  private closed = false;

  constructor(
    engine: AbstractEngine,
    private readonly options: BetelTrayScreenOptions,
  ) {
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.closeUp = new BetelTrayCloseUp(engine, still);

    this.root.setAttribute("role", "dialog");
    this.root.setAttribute("aria-modal", "true");
    this.root.setAttribute("aria-label", t("puzzle.betel.title"));

    // Clean top bar (floating over the dark altar top edge, zero obstruction of the 3D plate)
    const head = el("div", "gl-head gl-words bt-head");
    head.append(
      el("p", "gl-place", t("puzzle.betel.eyebrow")),
      el("h2", "gl-title", t("puzzle.betel.title")),
    );

    if (options.drawingSeen) {
      let showGuide = false;
      const guideToggle = button("vp-betel-guide-btn", t("puzzle.betel.showDrawing"), () => {
        showGuide = !showGuide;
        guideToggle.textContent = t(
          showGuide ? "puzzle.betel.hideDrawing" : "puzzle.betel.showDrawing",
        );
        guideToggle.setAttribute("aria-expanded", String(showGuide));
        guideBox.hidden = !showGuide;
      });
      guideToggle.setAttribute("aria-expanded", "false");
      const guideBox = el("div", "vp-betel-guide");
      guideBox.hidden = true;
      const intactSlots = new Set<Slot>(["back", "left", "centre"]);
      const summary = el(
        "p",
        "vp-betel-guide-line",
        SLOTS.map((slot) => {
          const shown = options.tornHalfFound || intactSlots.has(slot);
          const value = shown
            ? t(OFFERING_LABELS[KANHA_LAYOUT[slot]])
            : t("puzzle.betel.tornMissing");
          return `${t(SLOT_LABELS[slot])}: ${value}`;
        }).join(" · "),
      );
      guideBox.append(summary);
      if (options.tornHalfFound) {
        guideBox.append(el("p", "vp-betel-torn-hint", t("puzzle.betel.tornRestored")));
      } else {
        guideBox.append(el("p", "vp-betel-torn-hint", t("puzzle.betel.tornHint")));
      }
      const guideWrap = el("div", "vp-betel-guide-wrap");
      guideWrap.append(guideToggle, guideBox);
      head.append(guideWrap);
    } else {
      head.append(el("p", "vp-betel-note", t("puzzle.betel.needDrawing")));
    }

    this.hoverTag.hidden = true;
    this.status.setAttribute("role", "status");

    const backBtn = button("ui-button", t("puzzle.betel.leave"), () => this.close());
    this.clearBtn = button("ui-button", t("puzzle.betel.clear"), () => {
      this.held = null;
      this.focusedSlot = null;
      this.wrongSlots.clear();
      this.status.textContent = "";
      this.options.onClearAll();
      this.refresh();
    });
    this.offerBtn = button("ui-button ui-button-primary", t("puzzle.betel.offer"), () => {
      this.held = null;
      this.focusedSlot = null;
      const res = this.options.onCheck();
      this.status.textContent = res.message;
      this.wrongSlots = new Set(res.wrong);
      this.refresh();
      if (res.ok) this.close();
    });

    const actions = el("div", "gl-actions");
    actions.append(backBtn, this.clearBtn, this.offerBtn);
    const foot = el("div", "gl-foot gl-words bt-foot");
    foot.append(this.status, actions, this.prompt);

    this.root.append(head, this.hoverTag, foot);
    document.body.append(this.root);

    this.listen();
    this.resize = new ResizeObserver(() => this.layout());
    this.resize.observe(this.root);
    this.layout();
    this.refresh(true);

    void this.closeUp.ready.then(() => {
      if (this.closed) return;
      options.show(this.closeUp.scene);
      requestAnimationFrame(() => this.root.classList.add("gl-ready"));
    });
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    this.abort.abort();
    this.resize.disconnect();
    this.root.remove();
    this.options.show(null);
    this.closeUp.dispose();
    this.options.onClose();
  }

  private layout(): void {
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    if (!w || !h) return;
    this.closeUp.frame(w / h);
    this.updateHoverTag();
  }

  private refresh(immediate = false): void {
    const tray = this.options.getTray();
    let placedCount = 0;
    for (const slot of SLOTS) if (tray[slot]) placedCount++;

    this.closeUp.sync(
      tray,
      this.options.hasInSatchel,
      {
        held: this.held,
        hovered: this.hovered,
        focusedSlot: this.focusedSlot,
        wrongSlots: this.wrongSlots,
      },
      immediate,
    );

    this.clearBtn.disabled = placedCount === 0;
    this.offerBtn.textContent =
      placedCount === SLOTS.length
        ? t("puzzle.betel.offer")
        : t("puzzle.betel.offerCount", { n: placedCount });

    if (this.held) {
      this.prompt.textContent = t("puzzle.betel.holding", {
        item: t(OFFERING_LABELS[this.held]),
      });
    } else if (this.focusedSlot) {
      this.prompt.textContent = t("puzzle.betel.chooseForSlot", {
        slot: t(SLOT_LABELS[this.focusedSlot]),
      });
    } else {
      this.prompt.textContent = t("puzzle.betel.how3d");
    }
    this.updateHoverTag();
  }

  private updateHoverTag(): void {
    const active: BetelPickTarget =
      this.hovered ??
      (this.held
        ? { kind: "offering", offering: this.held }
        : this.focusedSlot
          ? { kind: "slot", slot: this.focusedSlot }
          : null);
    if (!active || active.kind === "mat") {
      this.hoverTag.hidden = true;
      return;
    }
    const w = this.root.clientWidth;
    const h = this.root.clientHeight;
    const pos = this.closeUp.projectTarget(active, w, h);
    if (!pos) {
      this.hoverTag.hidden = true;
      return;
    }
    if (active.kind === "offering") {
      this.hoverTag.textContent = t(OFFERING_LABELS[active.offering]);
    } else {
      const placed = this.options.getTray()[active.slot];
      this.hoverTag.textContent = placed
        ? `${t(SLOT_LABELS[active.slot])} · ${t(OFFERING_LABELS[placed])}`
        : t(SLOT_LABELS[active.slot]);
    }
    place(
      this.hoverTag,
      Math.max(64, Math.min(w - 64, pos[0])),
      Math.max(70, Math.min(h - 90, pos[1])),
    );
    this.hoverTag.hidden = false;
  }

  private listen(): void {
    const { signal } = this.abort;
    window.addEventListener(
      "keydown",
      (e) => {
        if (e.code === "Escape") {
          e.preventDefault();
          if (this.held || this.focusedSlot) {
            this.held = null;
            this.focusedSlot = null;
            this.refresh();
          } else {
            this.close();
          }
        }
      },
      { signal },
    );

    this.root.addEventListener(
      "pointermove",
      (e) => {
        if ((e.target as HTMLElement)?.closest("button")) {
          this.root.style.cursor = "pointer";
          return;
        }
        const [u, v] = shareOf(this.root, e);
        const hit = this.closeUp.pick(u, v);
        this.hovered = hit;
        this.root.style.cursor =
          hit && (hit.kind !== "mat" || this.held !== null) ? "pointer" : "default";
        this.refresh();
      },
      { signal },
    );

    this.root.addEventListener(
      "contextmenu",
      (e) => {
        e.preventDefault();
        if (this.held) {
          const placedSlot = SLOTS.find((s) => this.options.getTray()[s] === this.held);
          if (placedSlot) this.options.onRemove(placedSlot);
          this.held = null;
          this.refresh();
          return;
        }
        const [u, v] = shareOf(this.root, e);
        const hit = this.closeUp.pick(u, v);
        if (hit?.kind === "offering") {
          const placedSlot = SLOTS.find((s) => this.options.getTray()[s] === hit.offering);
          if (placedSlot) this.options.onRemove(placedSlot);
          this.refresh();
        } else if (hit?.kind === "slot" && this.options.getTray()[hit.slot]) {
          this.options.onRemove(hit.slot);
          this.refresh();
        }
      },
      { signal },
    );

    this.root.addEventListener(
      "pointerdown",
      (e) => {
        if (e.button !== 0) return;
        if ((e.target as HTMLElement)?.closest("button")) return;
        const [u, v] = shareOf(this.root, e);
        const hit = this.closeUp.pick(u, v);
        this.handleClick(hit);
      },
      { signal },
    );
  }

  private handleClick(hit: BetelPickTarget): void {
    this.wrongSlots.clear();
    this.status.textContent = "";
    const tray = this.options.getTray();

    if (!hit) {
      this.held = null;
      this.focusedSlot = null;
      this.refresh();
      return;
    }

    if (hit.kind === "mat") {
      if (this.held) {
        const placedSlot = SLOTS.find((s) => tray[s] === this.held);
        if (placedSlot) this.options.onRemove(placedSlot);
        this.held = null;
      }
      this.focusedSlot = null;
      this.refresh();
      return;
    }

    if (hit.kind === "offering") {
      // If a tray slot was clicked first, place this offering straight into that slot!
      if (this.focusedSlot) {
        this.options.onPlace(this.focusedSlot, hit.offering);
        this.focusedSlot = null;
        this.held = null;
        this.refresh();
        return;
      }
      // If already holding another offering and clicking one sitting on a tray slot, swap them!
      const targetSlot = SLOTS.find((s) => tray[s] === hit.offering);
      if (this.held && this.held !== hit.offering && targetSlot) {
        this.options.onPlace(targetSlot, this.held);
        this.held = null;
        this.refresh();
        return;
      }
      // Clicking the currently held offering puts it back down
      this.held = this.held === hit.offering ? null : hit.offering;
      this.refresh();
      return;
    }

    if (hit.kind === "slot") {
      if (this.held) {
        this.options.onPlace(hit.slot, this.held);
        this.held = null;
        this.focusedSlot = null;
        this.refresh();
        return;
      }
      const occupying = tray[hit.slot];
      if (occupying) {
        // Clicking an occupied spot lifts that real 3D offering up so it can be moved or returned
        this.held = occupying;
        this.focusedSlot = null;
      } else {
        // Clicking an empty spot selects it so the next offering clicked goes straight there
        this.focusedSlot = this.focusedSlot === hit.slot ? null : hit.slot;
      }
      this.refresh();
    }
  }
}
