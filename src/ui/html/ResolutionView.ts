import { EP1_SKETCHBOOK } from "@/episodes/ep1/data/sketchbook";
import { CHANTHOU_FLAGS } from "@/episodes/ep1/data/chanthouPuzzle";
import type { ResolutionProgress } from "@/episodes/ep1/resolution/ResolutionProgress";
import "./resolution.css";
import { setControlText } from "./controlText";
import { LOGO, language, t } from "@/data/strings";

/** Accessible paper overlays: translated slip, seal map, and Sora's closing spread. */
export class ResolutionView {
  private static nextId = 0;
  readonly panel = document.createElement("section");
  private readonly content = document.createElement("div");
  private previousFocus: HTMLElement | null = null;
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
    return new Promise((resolve) =>
      buttons.forEach((label, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = index === 0 ? "ui-button ui-button-primary" : "ui-button";
        setControlText(button, label);
        button.onclick = () => {
          nav.querySelectorAll("button").forEach((b) => (b.disabled = true));
          resolve(index);
        };
        nav.append(button);
        if (index === 0) button.focus();
      }),
    );
  }
  async slip(): Promise<void> {
    const action = this.show(
      t("resolution.slip.title"),
      [t("resolution.slip.body")],
      [t("resolution.slip.button")],
    );
    const names = document.createElement("div");
    names.className = "resolution-names resolution-slip-card";
    const paidNames =
      language === "km"
        ? ["១. ជា (Chea) · ១៩១០", "២. ឈុន (Chhun) · ១៩១១", "៣. កញ្ញា (Kanha) · ១៩២០"]
        : ["1. Chea · 1910", "2. Chhun · 1911", "3. Kanha · 1920"];
    for (const name of paidNames) {
      const line = document.createElement("s");
      line.textContent = name;
      names.append(line);
    }
    const sora = document.createElement("strong");
    sora.textContent = language === "km" ? "៤. សូរ៉ា (Sora)" : "4. Sora";
    names.append(sora);
    this.content.append(names);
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

    // High-resolution 1931 Kampong Speu parchment river survey map with animated seeping bloodstain
    // blooming organically onto Seal II (Village Pagoda · វត្តភូមិ at 544, 584 of 1536×1152).
    const frame = document.createElement("div");
    frame.className = "resolution-map-parchment";

    const img = document.createElement("img");
    img.src = `${import.meta.env.BASE_URL}assets/ep1/village-brands/sok_seal_map_bc.webp`;
    img.alt = t("resolution.map.label");
    img.className = "resolution-map-img";
    frame.append(img);

    const bleedOverlay = document.createElement("div");
    bleedOverlay.className = "resolution-map-overlay";
    bleedOverlay.innerHTML = `<svg viewBox="0 0 1536 1152" role="img" aria-label="${t("resolution.map.label")}">
      <defs>
        <filter id="resBloodBleed" x="-40%" y="-40%" width="180%" height="180%">
          <feTurbulence type="fractalNoise" baseFrequency="0.028" numOctaves="4" seed="7" result="noise"/>
          <feDisplacementMap in="SourceGraphic" in2="noise" scale="34" xChannelSelector="R" yChannelSelector="G"/>
        </filter>
        <radialGradient id="resBloodCore" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#3c0503" stop-opacity="0.92"/>
          <stop offset="46%" stop-color="#680c08" stop-opacity="0.72"/>
          <stop offset="76%" stop-color="#7c140e" stop-opacity="0.34"/>
          <stop offset="100%" stop-color="#7c140e" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="resBloodHalo" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#5c0b07" stop-opacity="0.56"/>
          <stop offset="68%" stop-color="#781610" stop-opacity="0.22"/>
          <stop offset="100%" stop-color="#781610" stop-opacity="0"/>
        </radialGradient>
      </defs>
      <!-- Seeping organic dark crimson blood bloom darkening Seal II (Village Pagoda) -->
      <g filter="url(#resBloodBleed)">
        <circle class="res-blood-outer" cx="544" cy="584" r="146" fill="url(#resBloodHalo)"/>
        <circle class="res-blood-inner" cx="544" cy="584" r="96" fill="url(#resBloodCore)"/>
        <circle class="res-blood-drop" cx="486" cy="642" r="32" fill="url(#resBloodCore)"/>
        <circle class="res-blood-drop" cx="614" cy="542" r="24" fill="url(#resBloodCore)"/>
      </g>
      <!-- Subtle glowing target ring around the Village Pagoda -->
      <circle cx="544" cy="584" r="64" fill="none" stroke="#a61e16" stroke-width="4" stroke-dasharray="14 8" opacity="0.85"/>
    </svg>`;
    frame.append(bleedOverlay);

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
  }
}
