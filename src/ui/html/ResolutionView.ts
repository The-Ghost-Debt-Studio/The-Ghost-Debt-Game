import { EP1_SKETCHBOOK } from "@/episodes/ep1/data/sketchbook";
import { CHANTHOU_FLAGS } from "@/episodes/ep1/data/chanthouPuzzle";
import type { ResolutionProgress } from "@/episodes/ep1/resolution/ResolutionProgress";
import "./resolution.css";
import { setControlText } from "./controlText";
import { LOGO, language, t } from "@/data/strings";

const textureUrl = (name: string) =>
  `${import.meta.env.BASE_URL}assets/ep1/village-brands/${name}.webp`;

/** Accessible paper overlays: translated slip, seal map, and Sora's closing spread. */
export class ResolutionView {
  private static nextId = 0;
  readonly panel = document.createElement("section");
  private readonly content = document.createElement("div");
  private previousFocus: HTMLElement | null = null;
  private pendingResolve: ((index: number) => void) | null = null;
  constructor(label = t("resolution.label")) {
    this.panel.className = "resolution";
    this.panel.hidden = true;
    this.panel.setAttribute("aria-label", label);
    this.panel.setAttribute("role", "dialog");
    this.panel.setAttribute("aria-modal", "true");
    this.content.className = "resolution-content";
    this.content.tabIndex = 0;
    document.body.append(this.panel);
    this.panel.addEventListener("keydown", (event) => {
      if (event.key !== "Tab") return;
      const focusable: HTMLElement[] = [
        ...(this.content.scrollHeight > this.content.clientHeight ? [this.content] : []),
        ...this.panel.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
      ];
      if (!focusable.length) return;
      event.preventDefault();
      const current = focusable.indexOf(document.activeElement as HTMLElement);
      const index =
        current < 0
          ? event.shiftKey
            ? focusable.length - 1
            : 0
          : (current + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
      focusable[index].focus();
    });
  }
  async show(title: string, paragraphs: string[], buttons: string[]): Promise<number> {
    if (this.panel.hidden)
      this.previousFocus =
        document.activeElement instanceof HTMLElement ? document.activeElement : null;
    this.panel.replaceChildren();
    this.panel.hidden = false;
    const paper = document.createElement("article");
    paper.className = "resolution-paper";
    const heading = document.createElement("h1");
    heading.id = `resolution-title-${ResolutionView.nextId++}`;
    this.panel.setAttribute("aria-labelledby", heading.id);
    heading.textContent = title;
    this.content.replaceChildren(heading);
    for (const text of paragraphs) {
      const p = document.createElement("p");
      p.textContent = text;
      this.content.append(p);
    }
    const nav = document.createElement("nav");
    nav.setAttribute("aria-label", t("resolution.actions"));
    paper.append(this.content, nav);
    this.panel.append(paper);
    this.content.scrollTop = 0;
    if (this.pendingResolve) {
      const stale = this.pendingResolve;
      this.pendingResolve = null;
      stale(-1);
    }
    return new Promise((resolve) => {
      this.pendingResolve = resolve;
      buttons.forEach((label, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = index === 0 ? "ui-button ui-button-primary" : "ui-button";
        setControlText(button, label);
        button.onclick = () => {
          nav.querySelectorAll("button").forEach((b) => (b.disabled = true));
          if (this.pendingResolve === resolve) this.pendingResolve = null;
          resolve(index);
        };
        nav.append(button);
        if (index === 0) button.focus();
      });
    });
  }
  /** Sok's note. `onNames` runs once the names are in front of her. */
  async slip(onNames?: () => void): Promise<void> {
    const action = this.show(
      t("resolution.slip.title"),
      [t("resolution.slip.body"), t("resolution.slip.names")],
      [t("resolution.slip.button")],
    );
    // The sheet itself is a picture (tools/build-ending-papers.mjs); its names stay as text
    // for screen readers.
    const names = document.createElement("div");
    names.className = "resolution-note";
    const sheet = document.createElement("img");
    sheet.src = textureUrl(`sok_names_note_${language === "km" ? "km" : "en"}`);
    sheet.alt = "";
    sheet.width = 1400;
    sheet.height = 1160;
    const list = document.createElement("div");
    list.className = "ui-visually-hidden";
    const paidNames =
      language === "km"
        ? ["១. ជា (Chea) · ១៩១០", "២. ឈុន (Chhun) · ១៩១១", "៣. កញ្ញា (Kanha) · ១៩២០"]
        : ["1. Chea · 1910", "2. Chhun · 1911", "3. Kanha · 1920"];
    for (const name of paidNames) {
      const line = document.createElement("s");
      line.textContent = name;
      list.append(line);
    }
    // The fourth name: one nobody can read any more, and hers written over it.
    const sora = document.createElement("strong");
    sora.textContent = language === "km" ? "៤. សូរ៉ា (Sora)" : "4. Sora";
    list.append(sora);
    names.append(sheet, list);
    this.panel.querySelector(".resolution-paper")!.classList.add("resolution-paper-note");
    this.content.append(names);
    onNames?.();
    await action;
  }
  async map(): Promise<void> {
    const action = this.show(
      t("resolution.map.title"),
      [t("resolution.map.body1"), t("resolution.map.body2")],
      [t("resolution.map.button")],
    );
    const map = document.createElement("div");
    map.className = "resolution-map";

    // The folded 1931 survey map, with blood soaking out from the village pagoda
    // (544, 584 on its 1536 × 1152 units; both made by tools/build-ending-papers.mjs).
    const frame = document.createElement("div");
    frame.className = "resolution-map-parchment";
    const sheet = document.createElement("div");
    sheet.className = "resolution-map-sheet";
    sheet.style.setProperty("--map-mask", `url("${textureUrl("sok_seal_map_mask")}")`);

    const img = document.createElement("img");
    img.src = textureUrl("sok_seal_map_bc");
    img.alt = t("resolution.map.label");
    img.className = "resolution-map-img";

    const blood = document.createElement("img");
    blood.src = textureUrl("sok_seal_map_blood");
    blood.alt = "";
    blood.className = "resolution-map-blood";
    sheet.append(img, blood);
    frame.append(sheet);
    this.panel.querySelector(".resolution-paper")!.classList.add("resolution-paper-map");

    const caption = document.createElement("p");
    caption.className = "resolution-map-caption";
    caption.textContent = `${t("resolution.map.pagoda")} · ${t("resolution.map.nights")}`;

    const nights = document.createElement("p");
    nights.className = "resolution-map-nights";
    nights.setAttribute("aria-label", t("resolution.map.nights"));
    nights.textContent = "● ● ● ○ ○ ○ ○";

    map.append(frame, caption, nights);
    this.content.append(map);
    await action;
  }
  /** The end credits as the title screen: the logo in the player's language (its badge carries the other) on tape. */
  credits(paragraphs: string[], buttons: string[]): Promise<number> {
    const title = t("brand.name");
    const action = this.show(title, paragraphs, buttons);
    this.panel.querySelector(".resolution-paper")!.classList.add("resolution-tape");
    const heading = this.content.querySelector("h1")!;
    heading.className = "resolution-logo";
    heading.setAttribute("aria-label", title);
    const logo = document.createElement("img");
    logo.src = LOGO.src;
    logo.alt = "";
    logo.width = LOGO.width;
    logo.height = LOGO.height;
    heading.replaceChildren(logo);
    return action;
  }
  summary(progress: ResolutionProgress): Promise<number> {
    this.panel.classList.add("resolution-book");
    return this.show(
      t("resolution.summary.title"),
      [
        t("resolution.summary.book"),
        t("resolution.summary.seal"),
        t("resolution.summary.lore", {
          count: progress.lore.length,
          total: EP1_SKETCHBOOK.loreCount,
        }),
        t("resolution.summary.respect", {
          offering: progress.flags.get("ep1.betel.firstTry", false) ? "●" : "○",
          vigil: progress.flags.get("ep1.incense.neglected", false) ? "○" : "●",
        }),
        t(
          progress.flags.get(CHANTHOU_FLAGS.appeased, false)
            ? "resolution.summary.chanthouHonored"
            : "resolution.summary.chanthouUnquiet",
        ),
        t(
          progress.flags.get("ep1.journal.shared", false)
            ? "resolution.summary.shared"
            : "resolution.summary.kept",
        ),
      ],
      [t("resolution.summary.button")],
    );
  }
  hide(): void {
    this.panel.hidden = true;
    this.previousFocus?.focus({ preventScroll: true });
    if (this.pendingResolve) {
      const resolve = this.pendingResolve;
      this.pendingResolve = null;
      resolve(-1);
    }
  }
}
