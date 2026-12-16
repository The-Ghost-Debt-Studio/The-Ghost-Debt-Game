import { t } from "@/data/strings";
import type { Game } from "@/core/Game";
import { sketchPlateUrl } from "../diegetic/drawings";
import { SECTIONS, type NightMark, type SectionId } from "../diegetic/sketchbookContent";
import { mapSvg, type MapLegendItem } from "../notebook/NotebookMap";
import "./notebook.css";
import { setControlText } from "./controlText";

/** A section's name on the reader's buttons (the drawn sketchbook keeps its handwritten tabs). */
const sectionName = (id: SectionId) => t(`notebook.section.${id}`);

const ROMAN_NIGHTS = ["I", "II", "III", "IV", "V", "VI", "VII"] as const;

const LEGEND_LABELS: Record<MapLegendItem, string> = {
  you: "Your position",
  window: "Window",
  door: "Doorway",
  shrine: "Spirit house (save)",
  path: "Footpath",
  stairs: "Stairs",
  tent: "Pavilion",
};

/** Optional readable presentation of the physical sketchbook, using identical content. */
export class NotebookReader {
  private readonly panel = document.createElement("section");
  private readonly content = document.createElement("div");
  private readonly body = document.createElement("div");
  private readonly controls = document.createElement("nav");
  private readonly status = document.createElement("div");
  private readonly statusLabel = document.createElement("span");
  private readonly statusPips = document.createElement("span");
  private readonly prevButton: HTMLButtonElement;
  private readonly nextButton: HTMLButtonElement;
  private tab: SectionId = "now";
  private wasRaised = false;
  private lastSignature = "";
  private lastSpreadKey = "";
  private refreshAge = 0;
  private lastWheelAt = 0;

  constructor(private readonly game: Game) {
    this.panel.className = "notebook-reader";
    this.panel.hidden = true;
    this.panel.setAttribute("role", "dialog");
    this.panel.setAttribute("aria-modal", "true");
    this.panel.setAttribute("aria-label", t("notebook.label"));

    const book = document.createElement("article"),
      header = document.createElement("header"),
      nav = document.createElement("nav");
    header.innerHTML = `<div class="notebook-reader-title"><small>${t("notebook.eyebrow")}</small><h1>${t("notebook.heading")}</h1></div>`;
    const actions = document.createElement("div");
    actions.className = "notebook-reader-actions";
    actions.append(
      this.button(t("notebook.back"), () => this.back(true)),
      this.button(t("notebook.close"), () => game.closeSketchbook(true)),
    );
    actions.firstElementChild!.classList.add("ui-button-primary");

    nav.setAttribute("aria-label", t("notebook.sections"));
    SECTIONS.forEach(({ id }, index) => {
      const b = this.sectionButton(index + 1, sectionName(id), () => this.select(id));
      b.dataset.tab = id;
      nav.append(b);
    });

    this.content.className = "notebook-content";
    this.content.tabIndex = 0;
    this.body.className = "notebook-reader-body";
    this.body.append(header, nav, this.content);
    book.append(this.body, actions);
    this.panel.append(book);
    document.body.append(this.panel);

    this.controls.className = "notebook-controls";
    this.controls.setAttribute("aria-label", t("notebook.controls"));
    this.controls.hidden = true;

    const sections = document.createElement("div");
    sections.className = "notebook-section-controls";
    SECTIONS.forEach(({ id }, index) => {
      const b = this.sectionButton(index + 1, sectionName(id), () => this.select(id));
      b.dataset.section = id;
      b.addEventListener("pointerenter", () => game.sketchbook?.setHoveredSection?.(id));
      b.addEventListener("pointerleave", () => game.sketchbook?.setHoveredSection?.(null));
      sections.append(b);
    });

    const tools = document.createElement("div");
    tools.className = "notebook-page-controls";
    this.prevButton = this.button(t("notebook.previous"), () => game.sketchbook?.turn(-1));
    this.prevButton.classList.add("notebook-nav-btn");
    this.nextButton = this.button(t("notebook.next"), () => game.sketchbook?.turn(1));
    this.nextButton.classList.add("notebook-nav-btn");

    const readClearlyBtn = this.button(t("notebook.readClearly"), () => this.show());
    readClearlyBtn.classList.add("notebook-clarity-btn");
    const closeBtn = this.button(t("notebook.close"), () => game.closeSketchbook(true));
    closeBtn.classList.add("notebook-close-btn");

    const divider = document.createElement("span");
    divider.className = "notebook-controls-divider";
    divider.setAttribute("aria-hidden", "true");

    this.status.setAttribute("aria-live", "polite");
    this.status.className = "notebook-page-status";
    this.statusLabel.className = "notebook-page-status-text";
    this.statusPips.className = "notebook-page-pips";
    this.statusPips.setAttribute("aria-hidden", "true");
    this.status.append(this.statusLabel, this.statusPips);

    tools.append(this.prevButton, this.status, this.nextButton, divider, readClearlyBtn, closeBtn);
    this.controls.append(sections, tools);
    document.body.append(this.controls);

    const fitControls = () => {
      if (this.controls.hidden) return;
      const top = sections.getBoundingClientRect().bottom + 12;
      const bottom = window.innerHeight - tools.getBoundingClientRect().top + 12;
      game.sketchbook?.setViewportInsets?.(top, bottom);
    };
    const resize = new ResizeObserver(fitControls);
    resize.observe(sections);
    resize.observe(tools);
    resize.observe(this.controls);
    window.addEventListener("resize", fitControls);

    this.bindBookInteractions();

    window.addEventListener(
      "keydown",
      (e) => {
        if (!this.isOpen) {
          if (game.sketchbook?.isRaised && e.code === "Tab") {
            e.preventDefault();
            e.stopImmediatePropagation();
            const buttons = [
              ...this.controls.querySelectorAll<HTMLButtonElement>("button:enabled"),
            ];
            if (!buttons.length) return;
            const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
            buttons[(index + (e.shiftKey ? -1 : 1) + buttons.length) % buttons.length]?.focus();
          }
          return;
        }
        e.stopImmediatePropagation();
        if (e.code === "Tab") {
          e.preventDefault();
          const focusable = [
            ...this.panel.querySelectorAll<HTMLElement>("button:enabled, [tabindex='0']"),
          ];
          const index = focusable.indexOf(document.activeElement as HTMLElement);
          focusable[(index + (e.shiftKey ? -1 : 1) + focusable.length) % focusable.length].focus();
        } else if (!e.repeat && ["KeyQ", "Escape"].includes(e.code)) {
          e.preventDefault();
          game.closeSketchbook(true);
        } else if (!e.repeat && e.code === "KeyR") {
          e.preventDefault();
          this.back(true);
        } else if (!e.repeat && /^Digit[1-5]$/.test(e.code)) {
          e.preventDefault();
          this.select(SECTIONS[Number(e.code.slice(-1)) - 1].id);
        } else if (!e.repeat && (e.code === "ArrowLeft" || e.code === "ArrowRight")) {
          e.preventDefault();
          const cur = SECTIONS.findIndex((s) => s.id === this.tab);
          const dir = e.code === "ArrowRight" ? 1 : -1;
          const next = SECTIONS[(cur + dir + SECTIONS.length) % SECTIONS.length].id;
          this.select(next);
        }
      },
      { capture: true },
    );
  }

  /** Direct tactile interactions with the 3D book: hover tilt, clicking physical tabs/pages & scroll turns. */
  private bindBookInteractions(): void {
    const reducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    const isBookInteractive = () => {
      const book = this.game.sketchbook;
      return Boolean(book?.isOpen && !this.isOpen && !this.controls.hidden);
    };

    window.addEventListener("pointermove", (e) => {
      const book = this.game.sketchbook;
      if (!book || !isBookInteractive()) return;
      if (!reducedMotion()) {
        const nx = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
        const ny = (e.clientY / Math.max(1, window.innerHeight)) * 2 - 1;
        book.setPointerTilt?.(nx, ny);
      }
      const target = e.target as HTMLElement | null;
      if (target?.closest(".notebook-controls")) return;
      const hit = book.pickInteractive?.(e.clientX, e.clientY) ?? null;
      book.setHoveredSection?.(hit?.kind === "tab" ? hit.section : null);
      book.setCanvasCursor?.(hit ? "pointer" : "");
    });

    window.addEventListener("click", (e) => {
      if (!isBookInteractive()) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest(".notebook-controls, .notebook-reader, button, a")) return;
      const book = this.game.sketchbook;
      const hit = book?.pickInteractive?.(e.clientX, e.clientY) ?? null;
      if (!hit) return;
      if (hit.kind === "tab") this.select(hit.section);
      else if (hit.kind === "turn") book?.turn(hit.direction);
    });

    window.addEventListener(
      "wheel",
      (e) => {
        if (!isBookInteractive()) return;
        const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
        if (Math.abs(delta) < 12) return;
        const now = performance.now();
        if (now - this.lastWheelAt < 240) return;
        this.lastWheelAt = now;
        this.game.sketchbook?.turn(delta > 0 ? 1 : -1);
      },
      { passive: true },
    );
  }

  private button(label: string, action: () => void): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ui-button";
    setControlText(b, label);
    b.onclick = action;
    return b;
  }

  private sectionButton(num: number, label: string, action: () => void): HTMLButtonElement {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "ui-button notebook-tab-btn";
    const key = document.createElement("kbd");
    key.className = "notebook-key";
    key.textContent = String(num);
    const text = document.createElement("span");
    text.textContent = label;
    b.append(key, text);
    b.onclick = action;
    return b;
  }

  get isOpen(): boolean {
    return !this.panel.hidden;
  }

  show(): void {
    const g = this.game,
      book = g.sketchbook;
    if (!book?.isRaised || g.cutscene || g.threatActive || g.hiding) return;
    g.input.clear();
    book.refreshContent();
    this.tab = book.section;
    this.panel.hidden = false;
    this.controls.hidden = true;
    book.setPresentationHidden(true);
    book.setHoveredSection?.(null);
    book.setCanvasCursor?.("");
    g.gated.notebook = true;
    g.stopInspecting();
    g.satchel.close();
    document.exitPointerLock();
    this.paint();
    this.panel.querySelector<HTMLButtonElement>(".notebook-reader-actions button")?.focus();
  }

  /** Hide the reading overlay without closing the notebook. */
  back(focus = false): void {
    if (!this.isOpen) return;
    this.panel.hidden = true;
    this.game.sketchbook?.showSection(this.tab);
    this.game.sketchbook?.setPresentationHidden(false);
    this.game.input.clear();
    this.controls.hidden = !this.game.sketchbook?.isRaised;
    if (focus)
      this.controls.querySelector<HTMLButtonElement>(`[data-section="${this.tab}"]`)?.focus();
  }

  /** Compatibility for callers closing all menus. */
  close(relock = false): void {
    if (this.isOpen || this.game.sketchbook?.isVisible) this.game.closeSketchbook(relock);
  }

  select(section: SectionId): void {
    const book = this.game.sketchbook;
    if (!book?.isRaised) return;
    book.goToSection(section);
    if (this.isOpen) {
      this.tab = section;
      this.paint();
    }
  }

  /** Covers manual openings and automatic story discoveries. No permanent reading preference. */
  update(dt: number): void {
    const g = this.game,
      book = g.sketchbook;
    const raised = book?.isRaised ?? false;
    if (!raised && this.isOpen) this.back();
    g.gated.notebook = book?.isVisible ?? false;
    const available = raised && !g.cutscene && !g.threatActive && !g.hiding && !g.satchel.isOpen;
    this.controls.hidden = !available || this.isOpen;
    document.documentElement.toggleAttribute("data-reading-book", available || this.isOpen);
    if (!available) book?.setCanvasCursor?.("");
    if (raised && !this.wasRaised) g.input.clear();
    this.wasRaised = raised;
    this.refreshAge += dt;
    if (raised && this.refreshAge >= 0.25) {
      this.refreshAge = 0;
      book?.refreshContent();
      if (this.isOpen) {
        const signature = g.notebookContent().signature;
        if (signature !== this.lastSignature) this.paint(false);
      }
    }
    if (!book || !raised) return;
    for (const b of this.controls.querySelectorAll<HTMLButtonElement>("[data-section]"))
      b.setAttribute("aria-pressed", String(b.dataset.section === book.section));

    const spreadCount = book.painter?.spreadCount ?? 1;
    const spread = book.activeSpread ?? book.spread ?? 0;
    this.prevButton.disabled = book.canTurn ? !book.canTurn(-1) : spread <= 0;
    this.nextButton.disabled = book.canTurn ? !book.canTurn(1) : spread >= spreadCount - 1;

    const label = sectionName(book.section);
    const next = `${label} · ${spread + 1} / ${spreadCount}`;
    if (next !== this.statusLabel.textContent) this.statusLabel.textContent = next;

    const spreadKey = `${spread}:${spreadCount}`;
    if (spreadKey !== this.lastSpreadKey) {
      this.lastSpreadKey = spreadKey;
      this.statusPips.replaceChildren();
      for (let i = 0; i < spreadCount; i++) {
        const pip = document.createElement("span");
        pip.className = i === spread ? "notebook-pip active" : "notebook-pip";
        this.statusPips.append(pip);
      }
    }
  }

  private paint(resetScroll = true): void {
    const scrollTop = resetScroll ? 0 : this.body.scrollTop;
    const model = this.game.notebookContent();
    this.lastSignature = model.signature;
    this.content.replaceChildren();
    for (const b of this.panel.querySelectorAll<HTMLButtonElement>("nav button")) {
      const selected = b.dataset.tab === this.tab;
      b.setAttribute("aria-pressed", String(selected));
      b.classList.toggle("ui-button-primary", selected);
    }

    if (this.tab === "map") {
      const head = document.createElement("div");
      head.className = "notebook-map-head";
      const title = document.createElement("h2");
      title.textContent = model.map.title;
      head.append(title);
      if (model.map.locationNote) {
        const note = document.createElement("span");
        note.className = "notebook-map-sub";
        note.textContent = model.map.locationNote;
        head.append(note);
      }
      this.content.append(head);

      const holder = document.createElement("div");
      holder.className = "notebook-map";
      holder.innerHTML = mapSvg(model.map);
      this.content.append(holder);

      // Illustrated legend bar matching the 3D book's cartography symbols.
      const legendItems = model.map.legend ?? ["you", "window", "path"];
      const legend = document.createElement("ul");
      legend.className = "notebook-map-legend";
      for (const item of legendItems) {
        const li = document.createElement("li");
        li.innerHTML = `<span class="notebook-legend-swatch swatch-${item}" aria-hidden="true"></span><span>${LEGEND_LABELS[item]}</span>`;
        legend.append(li);
      }
      this.content.append(legend);

      // Visual Seven Nights lunar vigil strip with accessible full text.
      const nightsBlock = document.createElement("div");
      nightsBlock.className = "notebook-nights";
      const summaryText = t("notebook.nights", {
        list: model.nights.map((mark, i) => t(`notebook.night.${mark}`, { n: i + 1 })).join("; "),
      });
      nightsBlock.setAttribute("aria-label", summaryText);
      const nightsLabel = document.createElement("span");
      nightsLabel.className = "notebook-nights-label";
      nightsLabel.textContent = "Seven nights";
      const strip = document.createElement("ol");
      strip.className = "notebook-nights-strip";
      model.nights.forEach((mark: NightMark, i: number) => {
        const li = document.createElement("li");
        li.className = `notebook-night-mark mark-${mark}`;
        li.title = t(`notebook.night.${mark}`, { n: i + 1 });
        li.innerHTML = `<span class="night-circle" aria-hidden="true"></span><span class="night-num">${ROMAN_NIGHTS[i]}</span>`;
        strip.append(li);
      });
      nightsBlock.append(nightsLabel, strip);
      this.content.append(nightsBlock);
    }

    for (const entry of model.entries.filter((e) => e.section === this.tab)) {
      const article = document.createElement("article");
      if (entry.section === "people") article.className = "notebook-person-card";
      if (entry.id === "live:checkpoint") article.className = "notebook-checkpoint-card";
      if (entry.id === "live:ward:head") article.className = "notebook-shrine-head";
      else if (entry.id.startsWith("live:ward:")) article.className = "notebook-shrine-row";
      else if (entry.id === "live:servant:head") article.className = "notebook-dossier-head";
      else if (entry.id.startsWith("live:servant:")) article.className = "notebook-dossier-thread";
      else if (entry.id.startsWith("live:group:")) article.className = "notebook-group-banner";

      if (entry.section === "people" && entry.heading) {
        // Authentic archival character dossier header (calligraphic monogram crest — zero AI art).
        const dossier = document.createElement("div");
        dossier.className = "notebook-person-header";
        const crest = document.createElement("div");
        crest.className = "notebook-person-crest";
        crest.setAttribute("aria-hidden", "true");
        crest.textContent =
          entry.id === "P-SERVANT" && entry.khmer
            ? entry.khmer
            : entry.heading.charAt(0).toUpperCase();
        const meta = document.createElement("div");
        meta.className = "notebook-person-meta";
        const h = document.createElement("h2");
        h.textContent = entry.heading;
        meta.append(h);
        if (entry.subtitle) {
          const role = document.createElement("p");
          role.className = "notebook-person-role";
          role.textContent = entry.subtitle;
          meta.append(role);
        }
        if (entry.khmer) {
          const km = document.createElement("span");
          km.className = "notebook-person-khmer";
          km.textContent = entry.khmer;
          meta.append(km);
        }
        dossier.append(crest, meta);
        article.append(dossier);
      } else if (entry.heading && !(this.tab === "map" && entry.id === "live:map")) {
        const h = document.createElement("h2");
        h.textContent = entry.heading;
        article.append(h);
        if (entry.subtitle) {
          const sub = document.createElement("p");
          sub.className = "notebook-dossier-sub";
          sub.textContent = entry.subtitle;
          article.append(sub);
        }
      }

      const bodyTexts =
        entry.section === "people"
          ? [entry.text, entry.smallText]
          : [entry.text, entry.smallText, entry.khmer];
      for (const text of bodyTexts) {
        if (!text) continue;
        const p = document.createElement("p");
        p.textContent = text;
        if (text.startsWith("✓")) p.className = "notebook-task-done";
        else if (text.startsWith("○")) p.className = "notebook-task-open";
        article.append(p);
      }
      if (entry.drawing) {
        const plateEl = this.renderDrawingFigure(entry.drawing.id);
        if (plateEl) article.append(plateEl);
      }
      this.content.append(article);
    }

    if (this.tab === "lore") {
      const pips = document.createElement("div");
      pips.className = "notebook-lore-pips";
      pips.setAttribute("aria-hidden", "true");
      for (let i = 0; i < model.loreTotal; i++) {
        const d = document.createElement("span");
        d.className = i < model.loreFound ? "lore-pip found" : "lore-pip";
        pips.append(d);
      }
      this.content.append(pips);
    }

    this.body.scrollTop = scrollTop;
  }

  private renderDrawingFigure(id: string): HTMLElement | null {
    if (id === "duties") {
      const fig = document.createElement("figure");
      fig.className = "notebook-plate notebook-plate-triptych";
      for (const [plateId, label] of [
        ["duty_lamp", "Lamp"],
        ["duty_incense", "Incense"],
        ["duty_thread", "Thread"],
      ] as const) {
        const url = sketchPlateUrl(plateId);
        if (!url) continue;
        const item = document.createElement("div");
        item.className = "notebook-plate-cell";
        const img = document.createElement("img");
        img.src = url;
        img.alt = label;
        img.loading = "lazy";
        const cap = document.createElement("figcaption");
        cap.textContent = label;
        item.append(img, cap);
        fig.append(item);
      }
      return fig.childElementCount ? fig : null;
    }
    const url = sketchPlateUrl(id);
    if (!url) return null;
    const fig = document.createElement("figure");
    fig.className = id.startsWith("emblem:")
      ? "notebook-plate notebook-plate-emblem"
      : "notebook-plate";
    const img = document.createElement("img");
    img.src = url;
    img.alt = "";
    img.loading = "lazy";
    fig.append(img);
    return fig;
  }
}
