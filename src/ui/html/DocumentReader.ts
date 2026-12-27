import { language, t } from "@/data/strings";
import type { LetterArtId, LetterPaperId } from "@/shared/letterPapers";
import type { LetterPageData } from "@/ui/diegetic/HeldLetter";
import "./document.css";
import { setControlText } from "./controlText";

export interface DocumentPage {
  readonly title: string;
  readonly text: string;
  readonly titleKm?: string;
  readonly textKm?: string;
  readonly khmer?: string;
  /** The sheet it is written on, in the world and in Sora's hands. */
  readonly paper?: LetterPaperId;
  /** A sketch the writer left under the words. */
  readonly art?: LetterArtId;
}

export type DocumentLabel = string | { readonly en: string; readonly km: string } | (() => string);

export interface LetterPresenter {
  show(data: LetterPageData): void;
  hide(): void;
  /** Splits one page's text over the sheets it needs at a readable size. */
  paginate?(title: string, text: string, paper?: LetterPaperId): string[];
  setPointerTilt?(nx: number, ny: number): void;
}

function resolvePage(page: DocumentPage): { title: string; text: string } {
  if (language === "km") {
    const title = page.titleKm ?? page.title;
    const text = page.textKm ?? (page.khmer ? `${page.khmer}\n\n${page.text}` : page.text);
    return { title, text };
  }
  return { title: page.title, text: page.text };
}

function resolveLabel(label: DocumentLabel): string {
  if (typeof label === "function") return label();
  if (typeof label === "string") return label;
  return language === "km" ? label.km : label.en;
}

type Paginate = NonNullable<LetterPresenter["paginate"]>;

/** The sheet a document shows first, as the reader would show it (for the one in the world). */
export function documentSheet(
  pages: readonly DocumentPage[],
  label: DocumentLabel,
  paginate: Paginate,
  index = 0,
): LetterPageData {
  const sheets = pages.flatMap((page) => {
    const { title, text } = resolvePage(page);
    const parts = paginate(title, text, page.paper);
    return parts.map((part, k) => ({
      label: resolveLabel(label),
      title,
      text: part,
      continued: k > 0,
      more: k < parts.length - 1,
      paper: page.paper,
      art: page.art,
    }));
  });
  const page = index % sheets.length;
  return { ...sheets[page], page, total: sheets.length };
}

/** A readable bilingual letter/journal reader synced with the 3D handheld parchment sheet. */
export class DocumentReader {
  private static nextId = 0;
  private static openCount = 0;
  private static presenter: LetterPresenter | null = null;
  /** Installs the active 3D handheld letter presenter so letters render in Sora's hands. */
  static setPresenter(presenter: LetterPresenter | null): void {
    DocumentReader.presenter = presenter;
  }
  /** True while any DocumentReader dialog is open (avoids per-frame DOM queries). */
  static get anyOpen(): boolean {
    return DocumentReader.openCount > 0;
  }
  private readonly overlay = document.createElement("div");
  private readonly panel = document.createElement("article");
  private readonly content = document.createElement("div");
  private readonly byline = document.createElement("small");
  private readonly title = document.createElement("h2");
  private readonly body = document.createElement("p");
  private readonly count = document.createElement("span");
  private readonly next = document.createElement("button");
  private readonly previous = document.createElement("button");
  private readonly closeButton = document.createElement("button");
  private page = 0;
  /** Sheet within the page, when the handheld letter carries a long page over several. */
  private sheet = 0;
  private sheets: string[][] = [];
  private readonly labelSource: DocumentLabel;
  private readonly abort = new AbortController();
  private closeAction: (() => void) | null = null;
  private pageAction: ((page: number) => void) | null = null;
  private previousFocus: HTMLElement | null = null;

  constructor(
    private readonly pages: readonly DocumentPage[],
    label: DocumentLabel = () => t("reader.journal"),
  ) {
    this.labelSource = label;
    const initialLabel = resolveLabel(label);
    this.overlay.className = "document-reader-overlay";
    this.overlay.hidden = true;
    this.panel.className = "document-reader";
    this.panel.hidden = true;
    this.panel.setAttribute("aria-label", initialLabel);
    this.panel.setAttribute("role", "dialog");
    this.panel.setAttribute("aria-modal", "true");
    this.title.id = `document-reader-title-${DocumentReader.nextId++}`;
    this.panel.setAttribute("aria-labelledby", this.title.id);
    this.content.className = "document-reader-content";
    this.content.tabIndex = 0;
    this.byline.textContent = initialLabel;
    const controls = document.createElement("footer");
    this.previous.textContent = t("reader.previous");
    this.previous.onclick = () => this.turn(-1);
    this.count.hidden = this.pages.length === 1;
    this.count.setAttribute("role", "status");
    this.next.className = "ui-button ui-button-primary document-reader-next";
    this.next.onclick = () => this.turn(1);
    setControlText(this.closeButton, t("ui.close"));
    this.closeButton.onclick = () => this.close();
    controls.append(this.previous, this.count, this.next, this.closeButton);
    this.content.append(this.byline, this.title, this.body);
    this.panel.append(this.content, controls);
    this.overlay.append(this.panel);
    document.body.append(this.overlay);
    window.addEventListener(
      "keydown",
      (event) => {
        if (!this.open) return;
        if (event.code === "Tab") {
          event.preventDefault();
          event.stopImmediatePropagation();
          const focusable: HTMLElement[] = [
            ...(this.content.scrollHeight > this.content.clientHeight ? [this.content] : []),
            ...this.panel.querySelectorAll<HTMLButtonElement>(
              "button:not(:disabled):not([hidden])",
            ),
          ];
          const current = focusable.indexOf(document.activeElement as HTMLElement);
          const index =
            current < 0
              ? event.shiftKey
                ? focusable.length - 1
                : 0
              : (current + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
          focusable[index].focus();
          return;
        }
        if (["Escape", "ArrowLeft", "ArrowRight", "KeyE", "Enter"].includes(event.code)) {
          event.preventDefault();
          event.stopImmediatePropagation();
          if (event.repeat) return;
          if (event.code === "Escape") this.close();
          else if (
            event.code === "Enter" &&
            document.activeElement instanceof HTMLButtonElement &&
            this.panel.contains(document.activeElement)
          )
            document.activeElement.click();
          else this.turn(event.code === "ArrowLeft" ? -1 : 1);
        }
      },
      { capture: true, signal: this.abort.signal },
    );
    window.addEventListener(
      "pointermove",
      (event) => {
        if (!this.open || !DocumentReader.presenter?.setPointerTilt) return;
        const w = window.innerWidth || 1;
        const h = window.innerHeight || 1;
        DocumentReader.presenter.setPointerTilt(
          (event.clientX / w) * 2 - 1,
          (event.clientY / h) * 2 - 1,
        );
      },
      { signal: this.abort.signal },
    );
  }

  get open(): boolean {
    return !this.panel.hidden;
  }

  get pageIndex(): number {
    return this.page;
  }

  show(page: number, onClose: () => void, onPage?: (page: number) => void): void {
    const wasOpen = this.open;
    this.page = Math.max(0, Math.min(this.pages.length - 1, page));
    this.sheet = 0;
    const activeLabel = resolveLabel(this.labelSource);
    this.byline.textContent = activeLabel;
    this.panel.setAttribute("aria-label", activeLabel);
    this.previous.textContent = t("reader.previous");
    setControlText(this.closeButton, t("ui.close"));
    const presenter = DocumentReader.presenter;
    this.sheets = this.pages.map((p) => {
      const resolved = resolvePage(p);
      return presenter?.paginate?.(resolved.title, resolved.text, p.paper) ?? [resolved.text];
    });
    this.closeAction = onClose;
    this.pageAction = onPage ?? null;
    this.previousFocus =
      document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const diegetic = DocumentReader.presenter !== null;
    this.overlay.classList.toggle("is-diegetic", diegetic);
    this.panel.classList.toggle("is-diegetic", diegetic);
    this.panel.hidden = false;
    this.overlay.hidden = false;
    if (!wasOpen) DocumentReader.openCount++;
    this.paint();
    this.next.focus({ preventScroll: true });
  }

  close(silent = false): void {
    if (!this.open) return;
    this.panel.hidden = true;
    this.overlay.hidden = true;
    DocumentReader.openCount = Math.max(0, DocumentReader.openCount - 1);
    if (DocumentReader.openCount === 0) DocumentReader.presenter?.hide();
    this.previousFocus?.focus({ preventScroll: true });
    const action = this.closeAction;
    this.closeAction = null;
    this.pageAction = null;
    if (!silent) action?.();
  }

  /** Detaches window listeners and removes the reader overlay from the DOM. */
  dispose(): void {
    this.close(true);
    this.abort.abort();
    this.overlay.remove();
  }

  private sheetCount(page: number): number {
    return this.sheets[page]?.length ?? 1;
  }

  private turn(direction: number): void {
    if (direction > 0) {
      if (this.sheet < this.sheetCount(this.page) - 1) this.sheet++;
      else if (this.page === this.pages.length - 1) return this.close();
      else {
        this.page++;
        this.sheet = 0;
      }
    } else if (this.sheet > 0) this.sheet--;
    else if (this.page > 0) {
      this.page--;
      this.sheet = this.sheetCount(this.page) - 1;
    }
    this.paint();
  }

  private paint(): void {
    const current = resolvePage(this.pages[this.page]);
    const activeLabel = resolveLabel(this.labelSource);
    this.title.textContent = current.title;
    this.body.textContent = current.text;
    this.count.textContent = `${this.page + 1} / ${this.pages.length}`;
    const sheets = this.sheets.reduce((sum, list) => sum + list.length, 0) || this.pages.length;
    const sheetIndex =
      this.sheets.slice(0, this.page).reduce((sum, list) => sum + list.length, 0) + this.sheet;
    const lastSheet = this.sheet >= this.sheetCount(this.page) - 1;
    this.previous.hidden = sheets === 1;
    this.previous.disabled = this.page === 0 && this.sheet === 0;
    if (this.previous.disabled && document.activeElement === this.previous)
      this.next.focus({ preventScroll: true });
    this.content.scrollTop = 0;
    setControlText(
      this.next,
      t(this.page === this.pages.length - 1 && lastSheet ? "reader.finish" : "reader.next"),
    );
    DocumentReader.presenter?.show({
      label: activeLabel,
      title: current.title,
      text: this.sheets[this.page]?.[this.sheet] ?? current.text,
      page: sheetIndex,
      total: sheets,
      continued: this.sheet > 0,
      more: !lastSheet,
      paper: this.pages[this.page].paper,
      art: this.pages[this.page].art,
    });
    this.pageAction?.(this.page);
  }
}
