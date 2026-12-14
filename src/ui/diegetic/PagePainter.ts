import type { NotebookSnapshot } from "../notebook/notebookContent";
import { paintCompassRose, paintNotebookMap, type MapLegendItem } from "../notebook/NotebookMap";
import {
  drawHousePlan,
  drawNightCircles,
  drawSketch,
  INK,
  seeded,
  SEPIA,
  VERMILION,
  type Pen,
} from "./drawings";
import {
  layoutPages,
  wrapText,
  type FontRole,
  type LayoutEntry,
  type Measure,
  type PageLayout,
  type PageSpec,
} from "./pageLayout";
import {
  SECTIONS,
  type NightMark,
  type SectionId,
  type SketchbookData,
  type SketchEntry,
} from "./sketchbookContent";
import type { HandStyle } from "./handwriting";
import { inkLayer, paperFormation, paperTooth, soakInk, type InkSoak } from "./paperSurface";

/** A5 portrait page, in millimetres. */
export const PAGE_MM = { width: 148, height: 210 };

const PAPER = "#e2d5bc";
const TEXT_INK = "#130d08";
const MUTED_INK = "#3f3021";
const DONE_INK = "#445138";
const TAB_ROW = 12; // height of the footer margin, mm
/** Sora's hand: a steady fountain pen, a little less wayward than her grandmother's. */
const SKETCH_HAND: HandStyle = { jitter: 0.85, weight: 0.9, dip: 0.08 };
/** Fountain-pen ink on the sketchbook's rag paper. */
const SKETCH_INK: InkSoak = { mottle: 0.16, feather: 0.08, haloColor: "rgba(40, 26, 14, 0.38)" };

const SECTION_ROMAN: Record<SectionId, string> = {
  map: "I",
  now: "II",
  notes: "III",
  people: "IV",
  lore: "V",
};

/** Font sizes in mm of paper; `scale` is the "large text" setting. */
function fontSizes(scale: number): Record<FontRole, { size: number; line: number }> {
  return {
    body: { size: 8.2 * scale, line: 11.2 * scale },
    khmer: { size: 8.8 * scale, line: 14 * scale },
    heading: { size: 9.2 * scale, line: 12.2 * scale },
    small: { size: 5.5 * scale, line: 7.4 * scale },
  };
}

function fontFamily(role: FontRole): string {
  // Khmer in Sora's Khmer hand; English in her English hand, falling back to Khmer.
  return role === "khmer" ? '"Freehand"' : '"Patrick Hand", "Freehand", Georgia, serif';
}

function canvasFont(role: FontRole, px: number, bold = false): string {
  return `${bold ? "bold " : ""}${px}px ${fontFamily(role)}`;
}

export type PageKind = "content" | "map" | "lore" | "blank";

export interface BookPage {
  section: SectionId;
  kind: PageKind;
  layout: PageLayout;
  /** First page of its section (gets the section heading). */
  first: boolean;
}

export interface RevealState {
  entryId: string;
  /** 0–1: how much of the entry Sora has written so far. */
  progress: number;
}

/**
 * Lays out the sketchbook and paints its pages onto canvases. Each section
 * starts on a left-hand page; the book is read as spreads of two pages.
 */
export class PagePainter {
  pages: BookPage[] = [];
  nights: NightMark[] = Array<NightMark>(7).fill("empty");
  private paper: HTMLCanvasElement | null = null;
  /** The page's writing is drawn here first, then soaked into the paper. */
  private readonly layers: { ink?: HTMLCanvasElement } = {};
  private notebook: NotebookSnapshot | null = null;

  setNotebook(content: NotebookSnapshot): void {
    this.notebook = content;
  }
  private get effectiveScale(): number {
    return this.textScale * (this.notebook ? 0.82 : 1);
  }
  private readonly measureCtx: CanvasRenderingContext2D;
  private readonly measure: Measure;

  constructor(
    private readonly data: SketchbookData,
    /** Texture height in pixels; width follows the page's proportions. */
    private _textureHeight: number,
    public textScale = 1,
  ) {
    const scratch = document.createElement("canvas");
    this.measureCtx = scratch.getContext("2d") as CanvasRenderingContext2D;
    // Measure at a fixed 10 px per mm, then convert back to millimetres.
    this.measure = (text, role) => {
      this.measureCtx.font = canvasFont(role, fontSizes(this.effectiveScale)[role].size * 10);
      return this.measureCtx.measureText(text).width / 10;
    };
  }

  /** Texture height in pixels; width follows the page's proportions. */
  get textureHeight(): number {
    return this._textureHeight;
  }

  /** Paints at a new size from now on (fonts and layout stay in millimetres). */
  resize(textureHeight: number): void {
    if (textureHeight === this._textureHeight) return;
    this._textureHeight = textureHeight;
    this.paper = null;
  }

  get textureWidth(): number {
    return Math.round((this.textureHeight * PAGE_MM.width) / PAGE_MM.height);
  }

  /** Pixels per millimetre of paper on the page texture. */
  get mm(): number {
    return this.textureHeight / PAGE_MM.height;
  }

  get bodyFontMm(): number {
    return fontSizes(this.effectiveScale).body.size;
  }

  get spreadCount(): number {
    return this.pages.length / 2;
  }

  /** Rebuilds every page from the entries written so far. */
  layout(written: ReadonlySet<string>): void {
    const sizes = fontSizes(this.effectiveScale);
    const spec: PageSpec = {
      ...PAGE_MM,
      margin: { top: 26, right: 14, bottom: 14 + TAB_ROW, left: 16 },
      lineHeight: {
        body: sizes.body.line,
        khmer: sizes.khmer.line,
        heading: sizes.heading.line,
        small: sizes.small.line,
      },
      gap: 8.5,
    };
    const entries = this.notebook?.entries ?? this.data.entries.filter((e) => written.has(e.id));
    this.nights = this.notebook?.nights ?? Array<NightMark>(7).fill("empty");
    if (!this.notebook) for (const e of entries) if (e.nights) this.nights = [...e.nights];

    const pages: BookPage[] = [];
    for (const { id: section } of SECTIONS) {
      const own = entries.filter((e) => e.section === section).map(toLayoutEntry);
      if (section === "map" && this.notebook) {
        const anchor = { blocks: layoutPages(own, spec, this.measure).flatMap((p) => p.blocks) };
        pages.push({ section, kind: "map", layout: anchor, first: true });
        pages.push({ section, kind: "map", layout: { blocks: [] }, first: false });
        continue;
      }
      const start = pages.length;
      if (section === "map") {
        // The map page leads the section; notes about the nights follow it.
        pages.push({ section, kind: "map", layout: { blocks: [] }, first: true });
      }
      if (section === "lore" && !this.notebook) {
        pages.push({ section, kind: "lore", layout: { blocks: [] }, first: true });
      } else if (own.length > 0 || section !== "map") {
        const layouts = own.length > 0 ? layoutPages(own, spec, this.measure) : [{ blocks: [] }];
        for (const layout of layouts)
          pages.push({ section, kind: "content", layout, first: pages.length === start });
      }
      if ((pages.length - start) % 2 === 1)
        pages.push({ section, kind: "blank", layout: { blocks: [] }, first: false });
    }
    this.pages = pages;
  }

  /** Spread showing `entryId`, or the last spread with writing on it. */
  spreadOf(entryId: string | null): number {
    const index = this.pages.findIndex((p) => p.layout.blocks.some((b) => b.entryId === entryId));
    return Math.max(0, Math.floor(index / 2));
  }

  /** First spread of a section (the ribbon tab). */
  sectionSpread(section: SectionId): number {
    return Math.floor(this.pages.findIndex((p) => p.section === section) / 2);
  }

  /** Paints page `index` (any page; `null` paints blank paper). */
  paint(
    ctx: CanvasRenderingContext2D,
    index: number | null,
    reveal: RevealState | null = null,
  ): void {
    const mm = this.mm;
    const page = index === null ? null : this.pages[index];
    const right = index !== null && index % 2 === 1;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.paperCanvas(), 0, 0);

    // Paint page content before binding occlusion so ink naturally deepens into the gutter crease.
    // It is written on its own layer, then soaked into the paper (see paperSurface).
    if (page) {
      const inkCanvas = inkLayer(this.layers, this.textureWidth, this.textureHeight, SKETCH_HAND);
      const ink = inkCanvas.getContext("2d") as CanvasRenderingContext2D;
      const pen: Pen = { ctx: ink, mm, rand: seeded(`${page.section}${index}`) };
      if (page.kind === "map" && this.notebook) {
        this.paintMapSpread(pen, right);
        soakInk(ctx, inkCanvas, mm, SKETCH_INK);
      } else {
        this.paintPageChrome(ink, page, index!, right);
        if (page.kind === "map") this.paintMap(pen);
        if (page.kind === "lore") this.paintLore(pen);
        this.paintPageBlocks(ink, page, reveal);
        soakInk(ctx, inkCanvas, mm, SKETCH_INK);
        // Paint high-detail ink-and-wash illustration plates directly onto the rag sheet
        // after text soak so fine cross-hatching stays razor-sharp beneath paperTooth().
        this.paintPagePlates(ctx, page, index!, reveal);
      }
    }
    paperTooth(ctx, this.textureWidth, this.textureHeight, mm, 0.9);

    // Physical book depth: multi-stage spine ambient occlusion, arch highlight, sewn stitches & fore-edge lines.
    this.paintBindingDepth(ctx, right);
    if (index !== null) this.paintFolioNumber(ctx, index, right);
    ctx.restore();
  }

  /** Section banner, subtle archival ruling, and framing chrome on non-map pages. */
  private paintPageChrome(
    ctx: CanvasRenderingContext2D,
    page: BookPage,
    index: number,
    right: boolean,
  ): void {
    const mm = this.mm;
    ctx.save();
    // Subtle hand-ruled writing guides on text-heavy notebook pages.
    if (page.kind === "content" && page.section !== "people") {
      const step = fontSizes(this.effectiveScale).body.line;
      ctx.strokeStyle = "rgba(116, 94, 66, 0.13)";
      ctx.lineWidth = 0.22 * mm;
      for (let y = 33; y <= 182; y += step) {
        ctx.beginPath();
        ctx.moveTo(15 * mm, y * mm);
        ctx.lineTo(134 * mm, y * mm);
        ctx.stroke();
      }
    }

    // Delicate archival corner mounting ticks & field ledger lines on People & Lore leaves.
    if (page.section === "people" || page.section === "lore") {
      this.paintCornerTicks(ctx, 13, 24, 122, 166, 5.2, "rgba(86, 66, 42, 0.42)");
    }
    if (page.section === "people" && page.layout.blocks.length > 0) {
      this.paintPeopleFooterLedger(ctx, page, right);
    }

    if (page.first) {
      const label = SECTIONS.find((s) => s.id === page.section)?.label ?? "";
      const roman = SECTION_ROMAN[page.section];
      ctx.font = canvasFont("heading", fontSizes(this.effectiveScale).heading.size * mm, true);
      ctx.fillStyle = TEXT_INK;
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.fillText(label, 16 * mm, 16.5 * mm);

      // Quiet Roman section index on the outer header corner.
      ctx.font = canvasFont("small", 4.9 * mm);
      ctx.fillStyle = MUTED_INK;
      ctx.textAlign = "right";
      ctx.fillText(`SECTION ${roman}`, 134 * mm, 16.2 * mm);

      // Authentic double hairline rule (iron-gall + muted crimson accent).
      ctx.strokeStyle = "rgba(62, 48, 34, 0.55)";
      ctx.lineWidth = 0.32 * mm;
      ctx.beginPath();
      ctx.moveTo(16 * mm, 19.6 * mm);
      ctx.lineTo(134 * mm, 19.6 * mm);
      ctx.stroke();

      ctx.strokeStyle = "rgba(156, 45, 32, 0.58)";
      ctx.lineWidth = 0.45 * mm;
      ctx.beginPath();
      ctx.moveTo(16 * mm, 20.8 * mm);
      ctx.lineTo(44 * mm, 20.8 * mm);
      ctx.stroke();
    } else if (page.kind === "blank") {
      // Quiet intentional sketchbook end-leaf mark so blank facing pages look crafted, never broken.
      ctx.save();
      ctx.strokeStyle = "rgba(116, 94, 66, 0.2)";
      ctx.lineWidth = 0.25 * mm;
      const cx = (PAGE_MM.width / 2) * mm;
      const cy = 104 * mm;
      ctx.beginPath();
      ctx.moveTo(cx - 14 * mm, cy);
      ctx.lineTo(cx - 4 * mm, cy);
      ctx.moveTo(cx + 4 * mm, cy);
      ctx.lineTo(cx + 14 * mm, cy);
      ctx.stroke();
      ctx.fillStyle = "rgba(116, 94, 66, 0.28)";
      ctx.beginPath();
      ctx.moveTo(cx, cy - 1.8 * mm);
      ctx.lineTo(cx + 1.8 * mm, cy);
      ctx.lineTo(cx, cy + 1.8 * mm);
      ctx.lineTo(cx - 1.8 * mm, cy);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    } else if (right) {
      // Quiet running section caption on continuation right-hand leaves.
      const label = SECTIONS.find((s) => s.id === page.section)?.label ?? "";
      ctx.font = canvasFont("small", 4.6 * mm);
      ctx.fillStyle = "rgba(96, 78, 54, 0.65)";
      ctx.textAlign = "right";
      ctx.fillText(label.toUpperCase(), 134 * mm, 16 * mm);
      ctx.strokeStyle = "rgba(110, 88, 60, 0.25)";
      ctx.lineWidth = 0.22 * mm;
      ctx.beginPath();
      ctx.moveTo(16 * mm, 19.6 * mm);
      ctx.lineTo(134 * mm, 19.6 * mm);
      ctx.stroke();
    }
    void index;
    ctx.restore();
  }

  private paintPageBlocks(
    ctx: CanvasRenderingContext2D,
    page: BookPage,
    reveal: RevealState | null,
  ): void {
    const mm = this.mm;
    const allEntries = this.notebook?.entries ?? this.data.entries;
    let lastEntryId: string | null = null;

    for (const placed of page.layout.blocks) {
      const entry = allEntries.find((e) => e.id === placed.entryId);
      const amount =
        reveal && reveal.entryId === placed.entryId
          ? this.revealFor(entry, placed, reveal.progress)
          : 1;
      if (amount <= 0) continue;

      // Subtle ornamental ink divider between distinct notes/entries on the same page.
      if (
        lastEntryId !== null &&
        lastEntryId !== placed.entryId &&
        page.section === "notes" &&
        placed.y > 32
      ) {
        const divY = (placed.y - 4.2) * mm;
        ctx.save();
        ctx.strokeStyle = "rgba(110, 88, 60, 0.34)";
        ctx.lineWidth = 0.25 * mm;
        ctx.beginPath();
        ctx.moveTo(28 * mm, divY);
        ctx.lineTo(68 * mm, divY);
        ctx.moveTo(80 * mm, divY);
        ctx.lineTo(120 * mm, divY);
        ctx.stroke();
        ctx.fillStyle = "rgba(156, 45, 32, 0.5)";
        ctx.beginPath();
        ctx.arc(74 * mm, divY, 0.9 * mm, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      lastEntryId = placed.entryId;

      // Special archival box treatment for the checkpoint note on Objective pages.
      if (placed.entryId === "live:checkpoint" && placed.block.kind === "text") {
        ctx.save();
        const boxX = (placed.x - 2) * mm;
        const boxY = (placed.y - 2.5) * mm;
        const boxW = (PAGE_MM.width - 26) * mm;
        const boxH = (placed.height + 5) * mm;
        ctx.fillStyle = "rgba(128, 102, 68, 0.08)";
        ctx.fillRect(boxX, boxY, boxW, boxH);
        ctx.strokeStyle = "rgba(110, 88, 60, 0.42)";
        ctx.lineWidth = 0.28 * mm;
        ctx.setLineDash([1.6 * mm, 1.2 * mm]);
        ctx.strokeRect(boxX, boxY, boxW, boxH);
        ctx.setLineDash([]);
        ctx.restore();
      }

      if (placed.block.kind === "drawing") {
        // Rendered crisply in `paintPagePlates` directly on the paper sheet (skip blur/mottle).
        continue;
      } else {
        const isSubtitle =
          placed.block.font === "small" &&
          entry?.subtitle !== undefined &&
          placed.block.text === entry.subtitle;
        const isLoreCount = placed.entryId === "live:lore-count";
        this.paintLines(
          ctx,
          placed.entryId,
          placed.block.font,
          placed.lines,
          placed.x,
          placed.y,
          amount,
          isSubtitle,
        );
        if (placed.block.font === "heading" && page.section !== "people") {
          // Subtle crimson/sepia underline beneath live headings.
          ctx.save();
          ctx.strokeStyle = "rgba(156, 45, 32, 0.45)";
          ctx.lineWidth = 0.35 * mm;
          const uy = (placed.y + placed.height - 1.2) * mm;
          ctx.beginPath();
          ctx.moveTo(placed.x * mm, uy);
          ctx.lineTo((placed.x + 34) * mm, uy);
          ctx.stroke();
          ctx.restore();
        }
        if (isLoreCount && this.notebook) {
          this.paintLorePips(
            ctx,
            placed.x,
            placed.y + placed.height + 2.5,
            this.notebook.loreFound,
            this.notebook.loreTotal,
          );
        }
      }
    }
  }

  /** Draws illustration plates crisply onto the rag paper without handwriting ink-feather blur. */
  private paintPagePlates(
    ctx: CanvasRenderingContext2D,
    page: BookPage,
    index: number,
    reveal: RevealState | null,
  ): void {
    const mm = this.mm;
    const allEntries = this.notebook?.entries ?? this.data.entries;
    const pageWidth = PAGE_MM.width - 30;
    for (const placed of page.layout.blocks) {
      if (placed.block.kind !== "drawing") continue;
      const entry = allEntries.find((e) => e.id === placed.entryId);
      const amount =
        reveal && reveal.entryId === placed.entryId
          ? this.revealFor(entry, placed, reveal.progress)
          : 1;
      if (amount <= 0) continue;
      ctx.save();
      ctx.globalAlpha = amount * 0.96;
      drawSketch(
        { ctx, mm, rand: seeded(`${placed.entryId}:${index}`) },
        placed.block.id,
        placed.x,
        placed.y,
        pageWidth,
        placed.height,
      );
      ctx.restore();
    }
  }

  private paintLorePips(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    found: number,
    total: number,
  ): void {
    const mm = this.mm;
    ctx.save();
    for (let i = 0; i < total; i++) {
      const cx = (x + 2.5 + i * 6.5) * mm;
      const cy = y * mm;
      const r = 1.8 * mm;
      ctx.beginPath();
      ctx.moveTo(cx, cy - r);
      ctx.lineTo(cx + r, cy);
      ctx.lineTo(cx, cy + r);
      ctx.lineTo(cx - r, cy);
      ctx.closePath();
      if (i < found) {
        ctx.fillStyle = VERMILION;
        ctx.fill();
      }
      ctx.strokeStyle = i < found ? VERMILION : SEPIA;
      ctx.lineWidth = 0.28 * mm;
      ctx.stroke();
    }
    ctx.restore();
  }

  /** Lines in Sora's hand: each slightly organic on the baseline, with crisp custom checkboxes. */
  private paintLines(
    ctx: CanvasRenderingContext2D,
    entryId: string,
    role: FontRole,
    lines: string[],
    x: number,
    y: number,
    amount: number,
    muted = false,
  ): void {
    const mm = this.mm;
    const { size, line } = fontSizes(this.effectiveScale)[role];
    const graphemes = new Intl.Segmenter("km", { granularity: "grapheme" });
    const total = lines.reduce((n, l) => n + [...graphemes.segment(l)].length, 0);
    let budget = Math.ceil(total * amount);
    ctx.font = canvasFont(role, size * mm, role === "heading");
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    lines.forEach((text, i) => {
      if (budget <= 0) return;
      const parts = Array.from(graphemes.segment(text), (s) => s.segment);
      let shown = parts.slice(0, budget).join("");
      budget -= parts.length;
      const rand = seeded(`${entryId}:${role}:${i}`);
      const baseline = y + i * line + line * 0.74 + (rand() - 0.5) * 0.35;

      // Render crisp hand-drawn square checkboxes for checklist lines (`✓ ` / `○ `).
      const isDone = i === 0 && shown.startsWith("✓ ");
      const isTodo = i === 0 && shown.startsWith("○ ");
      let xOffset = 0;
      if (isDone || isTodo) {
        const bx = x * mm;
        const by = (baseline - size * 0.62) * mm;
        const bs = size * 0.62 * mm;
        ctx.save();
        ctx.strokeStyle = isDone ? DONE_INK : SEPIA;
        ctx.lineWidth = 0.32 * mm;
        ctx.strokeRect(bx, by, bs, bs);
        if (isDone) {
          ctx.strokeStyle = VERMILION;
          ctx.lineWidth = 0.48 * mm;
          ctx.lineCap = "round";
          ctx.lineJoin = "round";
          ctx.beginPath();
          ctx.moveTo(bx + bs * 0.16, by + bs * 0.54);
          ctx.lineTo(bx + bs * 0.44, by + bs * 0.84);
          ctx.lineTo(bx + bs * 1.04, by - bs * 0.12);
          ctx.stroke();
        }
        ctx.restore();
        shown = shown.slice(2);
        xOffset = size * 0.88;
      }

      ctx.save();
      ctx.fillStyle = isDone ? DONE_INK : muted ? MUTED_INK : TEXT_INK;
      ctx.translate((x + xOffset + (rand() - 0.5) * 0.5) * mm, baseline * mm);
      ctx.rotate(((rand() - 0.5) * 0.55 * Math.PI) / 180);
      ctx.fillText(shown, 0, 0);
      ctx.restore();
    });
  }

  /** How much of one block is visible while its entry is being written. */
  private revealFor(
    entry: SketchEntry | undefined,
    placed: { block: { kind: string; font?: FontRole } },
    progress: number,
  ): number {
    if (!entry) return 1;
    const order: string[] = [];
    if (entry.text) order.push("body");
    if (entry.khmer) order.push("khmer");
    if (entry.drawing) order.push("drawing");
    const key = placed.block.kind === "drawing" ? "drawing" : (placed.block.font ?? "body");
    const i = order.indexOf(key);
    const share = 1 / Math.max(1, order.length);
    return Math.min(1, Math.max(0, (progress - Math.max(0, i) * share) / share));
  }

  /**
   * Hand-drafted 1932 double-page cartographic spread:
   * - Panoramic locations span cleanly across left & right leaves with zero labels in the gutter.
   * - Tall floor plans (Studio) sit sharp on the left leaf with compass rose & field notes on the right.
   */
  private paintMapSpread(pen: Pen, right: boolean): void {
    const { ctx, mm } = pen;
    const model = this.notebook!;
    const map = model.map;
    const isLeftPanel = map.spreadMode === "leftPanel";

    ctx.save();
    ctx.scale(mm, mm);
    ctx.translate(right ? -PAGE_MM.width : 0, 0);

    // 1. Editorial cartographic headers broken cleanly around the central spine gutter.
    ctx.textBaseline = "alphabetic";
    ctx.fillStyle = TEXT_INK;
    ctx.font = canvasFont("heading", 7.3, true);
    ctx.textAlign = "left";
    ctx.fillText(map.title, 14, 15.2, 74);
    ctx.fillText(isLeftPanel ? "Field notes & key" : "Location plan", 162, 15.2, 76);

    // Quiet archival subtitle captions on outer header edges with generous clearance.
    ctx.font = canvasFont("small", 4.3, true);
    ctx.fillStyle = MUTED_INK;
    ctx.textAlign = "right";
    if (map.locationNote) ctx.fillText(map.locationNote, 136, 15, 44);
    ctx.fillText("SECTION I · MAP", 282, 15, 44);

    // Double drafting header rules (stopping cleanly clear of the spine crease).
    ctx.strokeStyle = "rgba(42, 30, 18, 0.68)";
    ctx.lineWidth = 0.36;
    ctx.beginPath();
    ctx.moveTo(14, 18.6);
    ctx.lineTo(136, 18.6);
    ctx.moveTo(162, 18.6);
    ctx.lineTo(282, 18.6);
    ctx.stroke();

    ctx.strokeStyle = "rgba(156, 45, 32, 0.78)";
    ctx.lineWidth = 0.52;
    ctx.beginPath();
    ctx.moveTo(14, 19.8);
    ctx.lineTo(46, 19.8);
    ctx.moveTo(162, 19.8);
    ctx.lineTo(194, 19.8);
    ctx.stroke();

    // 2. Cartographic frame & main plan drawing.
    if (isLeftPanel) {
      // Studio floorplan fills the Left Page crisply inside a surveyor's hairline frame.
      this.paintFrameMm(ctx, 13, 24, 123, 147);
      paintNotebookMap(ctx, map, 16, 27, 117, 141);

      // Right Page: ornate Compass Rose + Sora's handwritten studio notes + visual key.
      this.paintFrameMm(ctx, 161, 24, 122, 147);
      paintCompassRose(ctx, 222, 49, 13.5, map.northAngle ?? 0);

      // Ornamental divider beneath the compass rose.
      ctx.strokeStyle = "rgba(96, 76, 50, 0.38)";
      ctx.lineWidth = 0.25;
      ctx.beginPath();
      ctx.moveTo(174, 71);
      ctx.lineTo(270, 71);
      ctx.stroke();

      ctx.textAlign = "left";
      ctx.font = canvasFont("heading", 6.2, true);
      ctx.fillStyle = TEXT_INK;
      ctx.fillText("Architectural notes", 171, 80);

      const noteLines = wrapText(map.description, 102, "small", (text) => {
        this.measureCtx.font = canvasFont("small", 53);
        return this.measureCtx.measureText(text).width / 10;
      });
      ctx.font = canvasFont("small", 5.3);
      ctx.fillStyle = "#2b2219";
      noteLines.slice(0, 10).forEach((line, i) => {
        ctx.fillText(line, 171, 88.5 + i * 7.2);
      });
    } else {
      // Panoramic spread (Village, Approach, Pagoda, Clinic): spans left & right with spine safety.
      // Outer surveyor's corner brackets framing the spread without crossing the gutter.
      this.paintCornerTicksMm(ctx, 13, 24, 123, 147, 5, "rgba(86, 68, 44, 0.42)");
      this.paintCornerTicksMm(ctx, 161, 24, 122, 147, 5, "rgba(86, 68, 44, 0.42)");

      paintNotebookMap(ctx, map, 12 + map.bindingOffset, 24, 274, 146);

      // Ornate hand-drawn Compass Rose tucked cleanly in the upper-right corner of the right leaf.
      paintCompassRose(ctx, 266, 44, 10.6, map.northAngle ?? 0);
    }

    // 3. Footer dividers across both leaves (broken cleanly at spine).
    ctx.strokeStyle = "rgba(64, 48, 30, 0.56)";
    ctx.lineWidth = 0.34;
    ctx.beginPath();
    ctx.moveTo(14, 173.5);
    ctx.lineTo(136, 173.5);
    ctx.moveTo(162, 173.5);
    ctx.lineTo(282, 173.5);
    ctx.stroke();

    // Bottom Left: Seven Nights Lunar Vigil Ledger header.
    const sealed = this.nights.filter((n) => n === "ink").length;
    ctx.textAlign = "left";
    ctx.font = canvasFont("small", 5.8, true);
    ctx.fillStyle = TEXT_INK;
    ctx.fillText("Seven nights", 15, 180.2);
    ctx.textAlign = "right";
    ctx.font = canvasFont("small", 5.0);
    ctx.fillStyle = MUTED_INK;
    ctx.fillText(sealed > 0 ? `${sealed} of 7 sealed` : "Vigil ledger", 135, 180.2);

    // Bottom Right: Illustrated Symbol Legend + Night Note.
    const nightNote = model.entries
      .filter((entry) => entry.section === "map" && !entry.id.startsWith("live:"))
      .at(-1)?.text;
    const legendItems: readonly MapLegendItem[] = map.legend ?? ["you", "window", "path"];
    this.paintMapLegendMm(ctx, legendItems, 162, nightNote ? 186 : 182.5);

    if (nightNote) {
      ctx.textAlign = "left";
      ctx.font = canvasFont("small", 5.3, true);
      ctx.fillStyle = VERMILION;
      ctx.fillText(`— ${nightNote}`, 162, 179.8, 120);
    }

    ctx.textAlign = "left";
    ctx.font = canvasFont("small", 5.0);
    ctx.fillStyle = MUTED_INK;
    ctx.fillText("Hand-drafted orientation sketch · not to scale", 162, 198.2);
    ctx.restore();

    // Draw the 7 night lunar circles with Roman numerals in pixel coordinates on the same spread.
    ctx.save();
    ctx.translate(right ? -PAGE_MM.width * mm : 0, 0);
    drawNightCircles(pen, this.nights, 16, 183, 118);
    ctx.restore();
  }

  /** Draws crisp miniature hand-inked symbol swatches in the right-page map legend (mm units). */
  private paintMapLegendMm(
    ctx: CanvasRenderingContext2D,
    items: readonly MapLegendItem[],
    startX: number,
    y: number,
  ): void {
    const labels: Record<MapLegendItem, string> = {
      you: "You",
      window: "Window",
      door: "Door",
      shrine: "Spirit house",
      path: "Footpath",
      stairs: "Stairs",
      tent: "Pavilion",
    };
    ctx.save();
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.font = canvasFont("small", 5.4, true);

    let cx = startX;
    let cy = y;
    const maxX = 282;

    for (const item of items) {
      const text = labels[item];
      const itemWidth = 9.5 + text.length * 2.65;
      if (cx + itemWidth > maxX && cx > startX) {
        cx = startX;
        cy += 7.2;
      }
      // Miniature icon swatch centered at (cx + 2.4, cy).
      const ix = cx + 2.4;
      if (item === "you") {
        ctx.strokeStyle = VERMILION;
        ctx.lineWidth = 0.35;
        ctx.beginPath();
        ctx.arc(ix, cy, 1.9, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = VERMILION;
        ctx.beginPath();
        ctx.arc(ix, cy, 1.05, 0, Math.PI * 2);
        ctx.fill();
      } else if (item === "window") {
        ctx.strokeStyle = "#2b657a";
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(ix - 2.1, cy);
        ctx.lineTo(ix + 2.1, cy);
        ctx.stroke();
        ctx.strokeStyle = PAPER;
        ctx.lineWidth = 0.42;
        ctx.stroke();
      } else if (item === "shrine") {
        ctx.fillStyle = VERMILION;
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI) / 4 - Math.PI / 2;
          const r = i % 2 === 0 ? 2.1 : 0.7;
          const px = ix + Math.cos(a) * r;
          const py = cy + Math.sin(a) * r;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.fill();
      } else if (item === "path") {
        ctx.strokeStyle = "#7a6648";
        ctx.lineWidth = 0.55;
        ctx.setLineDash([1.1, 0.9]);
        ctx.beginPath();
        ctx.moveTo(ix - 2.2, cy);
        ctx.lineTo(ix + 2.2, cy);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (item === "stairs") {
        ctx.strokeStyle = "#4c4030";
        ctx.lineWidth = 0.32;
        for (let k = -1.6; k <= 1.6; k += 1.05) {
          ctx.beginPath();
          ctx.moveTo(ix + k, cy - 1.5);
          ctx.lineTo(ix + k, cy + 1.5);
          ctx.stroke();
        }
      } else if (item === "door") {
        ctx.strokeStyle = "#5e4c36";
        ctx.lineWidth = 0.35;
        ctx.beginPath();
        ctx.arc(ix - 1.5, cy + 1.2, 2.4, -Math.PI / 2, 0);
        ctx.stroke();
      }

      ctx.fillStyle = TEXT_INK;
      ctx.fillText(text, cx + 6.2, cy + 0.2);
      cx += itemWidth + 3.4;
    }
    ctx.restore();
  }

  private paintFrameMm(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
  ): void {
    ctx.save();
    ctx.strokeStyle = "rgba(86, 68, 44, 0.36)";
    ctx.lineWidth = 0.28;
    ctx.strokeRect(x, y, w, h);
    ctx.strokeStyle = "rgba(86, 68, 44, 0.18)";
    ctx.lineWidth = 0.18;
    ctx.strokeRect(x + 1.4, y + 1.4, w - 2.8, h - 2.8);
    ctx.restore();
  }

  private paintCornerTicksMm(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    len: number,
    strokeStyle: string,
  ): void {
    ctx.save();
    ctx.strokeStyle = strokeStyle;
    ctx.lineWidth = 0.32;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(x, y + len);
    ctx.lineTo(x, y);
    ctx.lineTo(x + len, y);
    // Top-right
    ctx.moveTo(x + w - len, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y + len);
    // Bottom-left
    ctx.moveTo(x, y + h - len);
    ctx.lineTo(x, y + h);
    ctx.lineTo(x + len, y + h);
    // Bottom-right
    ctx.moveTo(x + w - len, y + h);
    ctx.lineTo(x + w, y + h);
    ctx.lineTo(x + w, y + h - len);
    ctx.stroke();
    ctx.restore();
  }

  private paintCornerTicks(
    ctx: CanvasRenderingContext2D,
    x: number,
    y: number,
    w: number,
    h: number,
    len: number,
    strokeStyle: string,
  ): void {
    ctx.save();
    ctx.scale(this.mm, this.mm);
    this.paintCornerTicksMm(ctx, x, y, w, h, len, strokeStyle);
    ctx.restore();
  }

  private paintMap(pen: Pen): void {
    const { ctx, mm } = pen;
    drawNightCircles(pen, this.nights, 20, 24, 108);
    if (this.notebook) {
      paintNotebookMap(ctx, this.notebook.map, 12 * mm, 48 * mm, 124 * mm, 128 * mm);
      return;
    }
    drawHousePlan(pen, 22, 56, 104, 92);
    for (const label of this.data.mapLabels) {
      ctx.font = canvasFont("small", fontSizes(this.effectiveScale).small.size * mm);
      ctx.fillStyle = TEXT_INK;
      ctx.fillText(label.text, label.x * mm, label.y * mm);
      if (label.khmer) {
        ctx.font = canvasFont("khmer", fontSizes(this.effectiveScale).small.size * 1.15 * mm);
        ctx.fillText(label.khmer, label.x * mm, (label.y + 8 * this.textScale) * mm);
      }
    }
  }

  private paintLore(pen: Pen): void {
    const { ctx, mm } = pen;
    ctx.save();
    ctx.setLineDash([2 * mm, 1.6 * mm]);
    ctx.lineWidth = 0.35 * mm;
    ctx.strokeStyle = INK;
    ctx.globalAlpha = 0.55;
    for (let i = 0; i < this.data.loreCount; i++) {
      const x = 18 + (i % 2) * 58;
      const y = 28 + Math.floor(i / 2) * 62;
      ctx.strokeRect(x * mm, y * mm, 50 * mm, 52 * mm);
      ctx.font = canvasFont("heading", 14 * mm);
      ctx.fillStyle = INK;
      ctx.fillText("?", (x + 21) * mm, (y + 31) * mm);
    }
    ctx.restore();
  }

  /** Realistic 2-stage spine occlusion, convex page-shoulder lift, sewn stitches & stacked fore-edge. */
  private paintBindingDepth(ctx: CanvasRenderingContext2D, right: boolean): void {
    const mm = this.mm;
    const w = this.textureWidth;
    const h = this.textureHeight;

    // 1. Deep binding gutter shadow + subtle convex arch highlight along the paper shoulder.
    const spineX = right ? 0 : w;
    const dir = right ? 1 : -1;
    const gutter = ctx.createLinearGradient(spineX, 0, spineX + dir * 32 * mm, 0);
    gutter.addColorStop(0, "rgba(32, 20, 10, 0.52)");
    gutter.addColorStop(0.12, "rgba(44, 29, 16, 0.32)");
    gutter.addColorStop(0.36, "rgba(56, 38, 22, 0.12)");
    gutter.addColorStop(0.68, "rgba(60, 42, 24, 0.02)");
    gutter.addColorStop(1, "rgba(255, 248, 232, 0.045)");
    ctx.fillStyle = gutter;
    ctx.fillRect(right ? 0 : w - 32 * mm, 0, 32 * mm, h);

    // 2. Subtle outer fore-edge stacked-leaf depth shadow.
    const outerX = right ? w : 0;
    const outerDir = right ? -1 : 1;
    const outerGrad = ctx.createLinearGradient(outerX, 0, outerX + outerDir * 7 * mm, 0);
    outerGrad.addColorStop(0, "rgba(68, 48, 28, 0.2)");
    outerGrad.addColorStop(0.4, "rgba(68, 48, 28, 0.05)");
    outerGrad.addColorStop(1, "rgba(68, 48, 28, 0)");
    ctx.fillStyle = outerGrad;
    ctx.fillRect(right ? w - 7 * mm : 0, 0, 7 * mm, h);

    // 3. Delicate hand-sewn linen binding thread stations right inside the gutter fold.
    const stitchX = right ? 1.1 * mm : w - 1.1 * mm;
    ctx.strokeStyle = "rgba(182, 162, 130, 0.55)";
    ctx.lineWidth = 0.55 * mm;
    ctx.lineCap = "round";
    for (const sy of [28, 66, 105, 144, 182]) {
      ctx.beginPath();
      ctx.moveTo(stitchX, (sy - 2.6) * mm);
      ctx.lineTo(stitchX, (sy + 2.6) * mm);
      ctx.stroke();
    }
  }

  /** Quiet outer-corner folio page number (`01`, `02`, …). */
  private paintFolioNumber(ctx: CanvasRenderingContext2D, index: number, right: boolean): void {
    const mm = this.mm;
    ctx.save();
    ctx.font = canvasFont("small", 4.2 * mm);
    ctx.fillStyle = "rgba(92, 74, 52, 0.58)";
    ctx.textBaseline = "alphabetic";
    ctx.textAlign = right ? "right" : "left";
    const num = String(index + 1).padStart(2, "0");
    ctx.fillText(num, (right ? PAGE_MM.width - 10 : 10) * mm, (PAGE_MM.height - 5.5) * mm);
    ctx.restore();
  }

  /**
   * Authentic 1932 handmade laid cotton-rag paper: smooth organic warm clouding,
   * fine horizontal laid lines & chain lines, micro cotton fibers, aged corner
   * handling patina, and subtle realistic micro-foxing (cached once per size).
   */
  private paperCanvas(): HTMLCanvasElement {
    if (this.paper) return this.paper;
    const w = this.textureWidth;
    const h = this.textureHeight;
    const mm = this.mm;
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d") as CanvasRenderingContext2D;
    ctx.fillStyle = PAPER;
    ctx.fillRect(0, 0, w, h);

    const image = ctx.getImageData(0, 0, w, h);
    const data = image.data;
    const rand = seeded("cotton-rag-paper-1932");
    for (let y = 0; y < h; y++) {
      // Smooth laid-paper horizontal wire line modulation (every ~2.1 mm).
      const laid = Math.sin((y / mm) * ((Math.PI * 2) / 2.15)) * 1.4;
      for (let x = 0; x < w; x++) {
        const grain = (rand() - 0.5) * 5;
        const delta = laid + grain;
        const i = (y * w + x) * 4;
        data[i] = Math.min(255, Math.max(0, data[i] + delta));
        data[i + 1] = Math.min(255, Math.max(0, data[i + 1] + delta * 0.94));
        data[i + 2] = Math.min(255, Math.max(0, data[i + 2] + delta * 0.82));
      }
    }
    ctx.putImageData(image, 0, 0);
    // The pulp's cloudy formation (the clumping of its fibres).
    paperFormation(ctx, w, h, mm, "sketchbook-rag", 0.7);

    // Subtle vertical chain lines (characteristic of handmade laid rag sheets).
    ctx.strokeStyle = "rgba(130, 108, 78, 0.045)";
    ctx.lineWidth = Math.max(1, 0.25 * mm);
    for (let x = 18; x < PAGE_MM.width; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x * mm, 0);
      ctx.lineTo(x * mm, h);
      ctx.stroke();
    }

    // Fine organic cotton cellulose fibers embedded in the pulp.
    for (let i = 0; i < 240; i++) {
      const fx = rand() * w;
      const fy = rand() * h;
      const ang = rand() * Math.PI * 2;
      const len = (0.7 + rand() * 2.2) * mm;
      ctx.strokeStyle =
        rand() < 0.65
          ? `rgba(128, 102, 70, ${0.04 + rand() * 0.06})`
          : `rgba(255, 250, 236, ${0.08 + rand() * 0.08})`;
      ctx.lineWidth = Math.max(0.6, 0.12 * mm);
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.quadraticCurveTo(
        fx + Math.cos(ang + 0.3) * len * 0.5,
        fy + Math.sin(ang + 0.3) * len * 0.5,
        fx + Math.cos(ang) * len,
        fy + Math.sin(ang) * len,
      );
      ctx.stroke();
    }

    // Subtle realistic micro-foxing clusters (tiny organic specks, mostly near edges).
    for (let i = 0; i < 85; i++) {
      const edge = rand() < 0.78;
      const x = edge ? (rand() < 0.5 ? rand() * 0.15 : 0.85 + rand() * 0.15) * w : rand() * w;
      const y = rand() * h;
      const r = (0.28 + rand() * 1.35) * mm;
      const spot = ctx.createRadialGradient(x, y, 0, x, y, r);
      spot.addColorStop(0, `rgba(128, 84, 40, ${0.09 + rand() * 0.1})`);
      spot.addColorStop(1, "rgba(128, 84, 40, 0)");
      ctx.fillStyle = spot;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
    }

    // Authentic subtle diagonal page-turn handling creases in the lower outer corners.
    ctx.save();
    for (const [cx, cy, r] of [
      [w * 0.08, h * 0.92, 26 * mm],
      [w * 0.92, h * 0.92, 26 * mm],
    ]) {
      const thumb = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      thumb.addColorStop(0, "rgba(98, 70, 38, 0.13)");
      thumb.addColorStop(0.55, "rgba(98, 70, 38, 0.05)");
      thumb.addColorStop(1, "rgba(98, 70, 38, 0)");
      ctx.fillStyle = thumb;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    // Ultra-faint reverse-side ink bleed-through ghost lines (authentic thin 1930s rag paper).
    ctx.strokeStyle = "rgba(68, 52, 34, 0.028)";
    ctx.lineWidth = 0.65 * mm;
    ctx.lineCap = "round";
    for (let row = 0; row < 11; row++) {
      const gy = (36 + row * 12.5) * mm;
      const x1 = (20 + rand() * 12) * mm;
      const x2 = (86 + rand() * 38) * mm;
      ctx.beginPath();
      ctx.moveTo(x1, gy);
      ctx.lineTo(x2, gy + (rand() - 0.5) * 1.2 * mm);
      ctx.stroke();
    }
    ctx.restore();

    // Warm aged deckle edge vignette framing the cotton rag sheet.
    const edges = ctx.createRadialGradient(
      w * 0.5,
      h * 0.48,
      Math.min(w, h) * 0.38,
      w * 0.5,
      h * 0.5,
      Math.max(w, h) * 0.74,
    );
    edges.addColorStop(0, "rgba(108, 78, 42, 0)");
    edges.addColorStop(0.68, "rgba(108, 78, 42, 0.06)");
    edges.addColorStop(1, "rgba(88, 60, 30, 0.24)");
    ctx.fillStyle = edges;
    ctx.fillRect(0, 0, w, h);

    this.paper = canvas;
    return canvas;
  }

  /** Hand-ruled lower archival observation lines & field-sketch seal on People dossier leaves. */
  private paintPeopleFooterLedger(
    ctx: CanvasRenderingContext2D,
    page: BookPage,
    right: boolean,
  ): void {
    const mm = this.mm;
    const lowestBlock = page.layout.blocks.reduce((m, b) => Math.max(m, b.y + b.height), 115);
    const startY = Math.max(138, Math.min(150, lowestBlock + 10));
    ctx.save();
    // Ornamental sepia divider rule separating the bio from Sora's field observation ledger.
    ctx.strokeStyle = "rgba(86, 66, 42, 0.44)";
    ctx.lineWidth = 0.28 * mm;
    ctx.beginPath();
    ctx.moveTo(18 * mm, startY * mm);
    ctx.lineTo(130 * mm, startY * mm);
    ctx.stroke();

    ctx.font = canvasFont("small", 4.3 * mm, true);
    ctx.fillStyle = MUTED_INK;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.fillText("FIELD OBSERVATIONS", 18 * mm, (startY + 6) * mm);

    // Three delicate hand-ruled sepia lines for ongoing notes.
    ctx.strokeStyle = "rgba(102, 80, 52, 0.26)";
    ctx.lineWidth = 0.22 * mm;
    for (let i = 1; i <= 3; i++) {
      const ly = (startY + 6 + i * 8.2) * mm;
      if (ly > 183 * mm) break;
      ctx.beginPath();
      ctx.moveTo(18 * mm, ly);
      ctx.lineTo(130 * mm, ly);
      ctx.stroke();
    }

    // Quiet vintage archival date seal in the lower outer corner of the dossier frame.
    const sealX = (right ? 114 : 112) * mm;
    const sealY = 179 * mm;
    ctx.strokeStyle = "rgba(156, 45, 32, 0.36)";
    ctx.lineWidth = 0.3 * mm;
    ctx.strokeRect(sealX - 15 * mm, sealY - 5.5 * mm, 30 * mm, 7.5 * mm);
    ctx.font = canvasFont("small", 3.8 * mm, true);
    ctx.fillStyle = "rgba(156, 45, 32, 0.56)";
    ctx.textAlign = "center";
    ctx.fillText("1932 · DOSSIER", sealX, sealY - 0.6 * mm);
    ctx.restore();
  }
}

function toLayoutEntry(entry: SketchEntry): LayoutEntry {
  const heading = entry.heading
    ? [{ kind: "text" as const, font: "heading" as const, text: entry.heading }]
    : [];
  const subtitle = entry.subtitle
    ? [{ kind: "text" as const, font: "small" as const, text: entry.subtitle }]
    : [];
  const text = entry.text
    ? [{ kind: "text" as const, font: "body" as const, text: entry.text }]
    : [];
  const khmer = entry.khmer
    ? [{ kind: "text" as const, font: "khmer" as const, text: entry.khmer }]
    : [];
  const drawing = entry.drawing ? [{ kind: "drawing" as const, ...entry.drawing }] : [];
  const small = entry.smallText
    ? [{ kind: "text" as const, font: "small" as const, text: entry.smallText }]
    : [];
  const blocks =
    entry.section === "people"
      ? [...heading, ...subtitle, ...drawing, ...khmer, ...text, ...small]
      : [...heading, ...subtitle, ...text, ...khmer, ...drawing, ...small];
  return { id: entry.id, blocks, pageBreakBefore: entry.pageBreakBefore };
}
