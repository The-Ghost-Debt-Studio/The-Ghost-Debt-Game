/**
 * Sora's hand-drawn fountain-pen & sepia ink-wash illustrations, vigil lunar
 * marks, and character keepsake medallions (1932 Phnom Penh / Kampong Speu).
 * Deterministic per seed so pages never shimmer between repaints.
 */

export const INK = "#130d08";
export const SEPIA = "#403121";
export const VERMILION = "#9c261a";

/** Maps every sketchbook drawing ID to its realistic 1932 ink-and-wash WebP plate(s). */
const PLATE_FILES: Readonly<Record<string, string>> = {
  duty_lamp: "duty_lamp.webp",
  duty_incense: "duty_incense.webp",
  duty_thread: "duty_thread.webp",
  altar: "altar.webp",
  betelTray: "betelTray.webp",
  names: "names.webp",
  jars: "jars.webp",
  burner: "burner.webp",
  inkBlot: "inkBlot.webp",
  wellMemorial: "well_memorial.webp",
  "emblem:sora": "emblem_sora.webp",
  "emblem:yaymey": "emblem_yaymey.webp",
  "emblem:sok": "emblem_sok.webp",
  "emblem:vuthy": "emblem_vuthy.webp",
  "emblem:sophal": "emblem_sophal.webp",
  "emblem:palok": "emblem_palok.webp",
  "emblem:pich": "emblem_pich.webp",
};

const plateCache = new Map<string, HTMLImageElement>();
const plateListeners = new Set<() => void>();

export function sketchPlateUrl(id: string): string | null {
  const file = PLATE_FILES[id] ?? (id.startsWith("emblem:") ? PLATE_FILES["emblem:pich"] : null);
  if (!file) return null;
  return `${import.meta.env.BASE_URL}assets/ui/sketchbook/${file}`;
}

/** Registers a callback fired whenever a realistic sketchbook plate finishes decoding. */
export function onSketchPlateLoaded(listener: () => void): () => void {
  plateListeners.add(listener);
  return () => plateListeners.delete(listener);
}

function loadPlate(id: string): HTMLImageElement | null {
  if (typeof Image === "undefined") return null;
  const url = sketchPlateUrl(id);
  if (!url) return null;
  let img = plateCache.get(url);
  if (!img) {
    img = new Image();
    img.decoding = "async";
    img.onload = () => {
      for (const listener of plateListeners) listener();
    };
    img.src = url;
    plateCache.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : null;
}

/** Eagerly preloads all 16 realistic sketchbook illustrations so spreads paint immediately. */
export function preloadSketchPlates(): void {
  if (typeof Image === "undefined") return;
  for (const id of Object.keys(PLATE_FILES)) loadPlate(id);
}

/** Draws a transparent watercolor/ink plate fitted cleanly inside a millimetre rectangle. */
function drawFittedPlate(
  pen: Pen,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const { ctx, mm } = pen;
  const aspect = img.naturalWidth / Math.max(1, img.naturalHeight);
  let drawW = w;
  let drawH = drawW / aspect;
  if (drawH > h) {
    drawH = h;
    drawW = drawH * aspect;
  }
  const dx = (x + (w - drawW) * 0.5) * mm;
  const dy = (y + (h - drawH) * 0.5) * mm;
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, dx, dy, drawW * mm, drawH * mm);
  ctx.restore();
}

export interface Pen {
  ctx: CanvasRenderingContext2D;
  /** Pixels per millimetre of paper. */
  mm: number;
  rand: () => number;
}

/** Small deterministic random generator (mulberry32). */
export function seeded(text: string): () => number {
  let h = 1779033703;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 3432918353);
  return () => {
    h = (h + 0x6d2b79f5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A hand-drawn polyline through points given in millimetres with subtle dip-pen wobble. */
function stroke(
  pen: Pen,
  points: [number, number][],
  width = 0.35,
  close = false,
  colour = INK,
  wobble = 0.36,
): void {
  const { ctx, mm, rand } = pen;
  ctx.beginPath();
  points.forEach(([x, y], i) => {
    const jx = (rand() - 0.5) * wobble;
    const jy = (rand() - 0.5) * wobble;
    if (i === 0) ctx.moveTo((x + jx) * mm, (y + jy) * mm);
    else ctx.lineTo((x + jx) * mm, (y + jy) * mm);
  });
  if (close) ctx.closePath();
  ctx.lineWidth = width * mm;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = colour;
  ctx.stroke();
}

function ellipse(cx: number, cy: number, rx: number, ry: number, steps = 28, from = 0, to = 1) {
  const pts: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (from + (to - from) * (i / steps)) * Math.PI * 2;
    pts.push([cx + Math.cos(a) * rx, cy + Math.sin(a) * ry]);
  }
  return pts;
}

/** Translucent ink wash over a closed shape. */
function wash(pen: Pen, points: [number, number][], alpha: number, colour = INK): void {
  const { ctx, mm } = pen;
  ctx.save();
  ctx.beginPath();
  points.forEach(([x, y], i) =>
    i === 0 ? ctx.moveTo(x * mm, y * mm) : ctx.lineTo(x * mm, y * mm),
  );
  ctx.closePath();
  ctx.globalAlpha *= alpha;
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.restore();
}

/** Fine diagonal cross-hatching lines inside a rectangular band. */
function hatch(
  pen: Pen,
  x: number,
  y: number,
  w: number,
  h: number,
  step = 1.6,
  alpha = 0.24,
  colour = SEPIA,
): void {
  const { ctx } = pen;
  ctx.save();
  ctx.globalAlpha *= alpha;
  for (let d = -h; d < w; d += step) {
    const x1 = Math.max(x, x + d);
    const y1 = y + Math.max(0, -d);
    const x2 = Math.min(x + w, x + d + h);
    const y2 = y + Math.min(h, w - d);
    if (x2 > x1)
      stroke(
        pen,
        [
          [x1, y1],
          [x2, y2],
        ],
        0.16,
        false,
        colour,
        0.15,
      );
  }
  ctx.restore();
}

/** Detailed Khmer hurricane lantern with wire bail, vented cap, glass chimney & lit wick. */
function lamp(pen: Pen, x: number, y: number, h: number): void {
  const w = h * 0.56;
  const cx = x + w / 2;
  // Soft warm glow wash behind glass chimney.
  wash(pen, ellipse(cx, y + h * 0.48, w * 0.44, h * 0.24), 0.11, "#b87a2e");
  // Wire carrying bail.
  stroke(pen, ellipse(cx, y + h * 0.22, w * 0.36, h * 0.18, 18, 0.5, 1), 0.28);
  // Top vented hood & crown.
  const hood: [number, number][] = [
    [cx - w * 0.26, y + h * 0.28],
    [cx - w * 0.16, y + h * 0.18],
    [cx + w * 0.16, y + h * 0.18],
    [cx + w * 0.26, y + h * 0.28],
  ];
  wash(pen, hood, 0.18, SEPIA);
  stroke(pen, hood, 0.32, true);
  // Bulbous glass chimney.
  const glass = ellipse(cx, y + h * 0.5, w * 0.34, h * 0.22, 24);
  wash(pen, glass, 0.08, "#d49a48");
  stroke(pen, glass, 0.34, true);
  // Side guard tubes.
  stroke(
    pen,
    [
      [cx - w * 0.24, y + h * 0.28],
      [cx - w * 0.44, y + h * 0.48],
      [cx - w * 0.36, y + h * 0.74],
    ],
    0.26,
  );
  stroke(
    pen,
    [
      [cx + w * 0.24, y + h * 0.28],
      [cx + w * 0.44, y + h * 0.48],
      [cx + w * 0.36, y + h * 0.74],
    ],
    0.26,
  );
  // Glowing teardrop wick flame.
  const flame = ellipse(cx, y + h * 0.5, w * 0.08, h * 0.1, 16);
  wash(pen, flame, 0.52, VERMILION);
  stroke(pen, flame, 0.22, true, VERMILION);
  // Brass fuel fount & base.
  const fount: [number, number][] = [
    [cx - w * 0.38, y + h * 0.74],
    [cx + w * 0.38, y + h * 0.74],
    [cx + w * 0.46, y + h * 0.9],
    [cx - w * 0.46, y + h * 0.9],
  ];
  wash(pen, fount, 0.22, SEPIA);
  hatch(pen, cx - w * 0.36, y + h * 0.75, w * 0.72, h * 0.14, 1.8, 0.28);
  stroke(pen, fount, 0.36, true);
  stroke(
    pen,
    [
      [cx - w * 0.5, y + h * 0.93],
      [cx + w * 0.5, y + h * 0.93],
    ],
    0.42,
  );
}

/** Ceramic lotus incense bowl with three burning joss sticks and rising smoke curls. */
function incense(pen: Pen, x: number, y: number, h: number): void {
  const cx = x + 9;
  const bowlY = y + h * 0.72;
  // Three angled incense sticks with glowing red ember tips & curling smoke.
  for (const [dx, tilt] of [
    [-2.8, -1.6],
    [0, 0.3],
    [2.8, 1.9],
  ]) {
    const tx = cx + dx + tilt;
    const ty = y + h * 0.24;
    stroke(
      pen,
      [
        [cx + dx * 0.65, bowlY],
        [tx, ty],
      ],
      0.28,
    );
    wash(pen, ellipse(tx, ty - 0.5, 0.7, 0.95, 12), 0.78, VERMILION);
    // Wispy curling smoke ribbon.
    stroke(
      pen,
      [
        [tx, ty - 1.4],
        [tx + 1.3, ty - 4.2],
        [tx - 0.8, ty - 7.4],
        [tx + 0.9, Math.max(y, ty - 10.5)],
      ],
      0.16,
      false,
      SEPIA,
      0.25,
    );
  }
  // Ornate footed censer bowl.
  const bowl = ellipse(cx, bowlY + 1.4, 7.2, 4.6, 20, 0, 0.5);
  wash(pen, bowl, 0.22, SEPIA);
  stroke(pen, bowl, 0.36, true);
  stroke(pen, ellipse(cx, bowlY + 0.6, 7.2, 1.5, 20), 0.26, true);
  stroke(
    pen,
    [
      [cx - 4.2, y + h * 0.92],
      [cx + 4.2, y + h * 0.92],
    ],
    0.38,
  );
}

/** Coiled white protective cotton thread (sai sin) bound with a crimson knot. */
function thread(pen: Pen, x: number, y: number, h: number): void {
  const cx = x + h * 0.42;
  const cy = y + h * 0.54;
  for (let ring = 0; ring < 3; ring++) {
    const pts: [number, number][] = [];
    const rx = h * (0.34 - ring * 0.045);
    const ry = h * (0.26 - ring * 0.035);
    for (let i = 0; i <= 36; i++) {
      const a = (i / 36) * Math.PI * 2;
      pts.push([
        cx + Math.cos(a) * rx + Math.sin(a * 3 + ring) * 0.45,
        cy + Math.sin(a) * ry + Math.cos(a * 2 + ring) * 0.35,
      ]);
    }
    stroke(pen, pts, 0.26 - ring * 0.03, true);
  }
  // Small tied binding wrap at the base of the coil.
  wash(pen, ellipse(cx, cy + h * 0.24, 2.2, 1.5, 14), 0.55, VERMILION);
  stroke(
    pen,
    [
      [cx - 1.2, cy + h * 0.26],
      [cx - 3.6, cy + h * 0.4],
    ],
    0.24,
    false,
    VERMILION,
  );
  stroke(
    pen,
    [
      [cx + 1.2, cy + h * 0.26],
      [cx + 3.8, cy + h * 0.39],
    ],
    0.24,
    false,
    VERMILION,
  );
}

/** Hand-inked octagonal Cambodian lotus medallion cartouche for character keepsake emblems. */
function drawEmblemMedallion(
  pen: Pen,
  id: string,
  x: number,
  y: number,
  w: number,
  h: number,
): void {
  const cx = x + w * 0.5;
  const cy = y + h * 0.5;
  const r = Math.min(w * 0.38, h * 0.44);

  // Subtle warm archival medallion wash & bold iron-gall double ring.
  wash(pen, ellipse(cx, cy, r * 1.06, r * 1.06, 36), 0.11, "#8f6f42");
  stroke(pen, ellipse(cx, cy, r, r, 36), 0.48, true, INK, 0.22);
  stroke(pen, ellipse(cx, cy, r * 0.87, r * 0.87, 36), 0.28, true, SEPIA, 0.18);

  // Four subtle cardinal lotus-petal diamond accents on the rim.
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    const dx = Math.cos(a);
    const dy = Math.sin(a);
    const px = cx + dx * (r + 1.4);
    const py = cy + dy * (r + 1.4);
    const diamond: [number, number][] = [
      [px + dx * 1.6, py + dy * 1.6],
      [px - dy * 1.1, py + dx * 1.1],
      [px - dx * 1.1, py - dy * 1.1],
      [px + dy * 1.1, py - dx * 1.1],
    ];
    wash(pen, diamond, 0.62, i % 2 === 0 ? VERMILION : SEPIA);
  }

  // Horizontal decorative filigree wings beside the medallion.
  for (const dir of [-1, 1]) {
    const sx = cx + dir * (r + 4.5);
    const ex = cx + dir * Math.min(w * 0.46, r + 20);
    stroke(
      pen,
      [
        [sx, cy],
        [ex, cy],
      ],
      0.22,
      false,
      SEPIA,
      0.15,
    );
    stroke(
      pen,
      [
        [sx + dir * 2, cy - 1.3],
        [ex - dir * 3, cy - 1.3],
      ],
      0.13,
      false,
      SEPIA,
      0.12,
    );
    stroke(
      pen,
      [
        [sx + dir * 2, cy + 1.3],
        [ex - dir * 3, cy + 1.3],
      ],
      0.13,
      false,
      SEPIA,
      0.12,
    );
  }

  const key = id.replace("emblem:", "");
  switch (key) {
    case "sora": {
      // Dip-pen nib & blooming lotus petal.
      const nib: [number, number][] = [
        [cx, cy - r * 0.56],
        [cx + r * 0.24, cy - r * 0.02],
        [cx + r * 0.14, cy + r * 0.44],
        [cx - r * 0.14, cy + r * 0.44],
        [cx - r * 0.24, cy - r * 0.02],
      ];
      wash(pen, nib, 0.16, SEPIA);
      stroke(pen, nib, 0.34, true);
      stroke(
        pen,
        [
          [cx, cy - r * 0.56],
          [cx, cy + r * 0.04],
        ],
        0.24,
      );
      wash(pen, ellipse(cx, cy + r * 0.04, r * 0.07, r * 0.07, 12), 0.85, INK);
      // Flanking lotus petals.
      for (const dir of [-1, 1]) {
        const petal: [number, number][] = [
          [cx + dir * r * 0.16, cy + r * 0.34],
          [cx + dir * r * 0.56, cy + r * 0.12],
          [cx + dir * r * 0.44, cy - r * 0.24],
          [cx + dir * r * 0.2, cy + r * 0.08],
        ];
        wash(pen, petal, 0.12, VERMILION);
        stroke(pen, petal, 0.24, true, SEPIA);
      }
      break;
    }
    case "yaymey": {
      // Sacred betel leaf + prayer beads & red-tied match emblem.
      const leaf: [number, number][] = [
        [cx, cy - r * 0.54],
        [cx + r * 0.38, cy - r * 0.08],
        [cx + r * 0.34, cy + r * 0.36],
        [cx, cy + r * 0.26],
        [cx - r * 0.34, cy + r * 0.36],
        [cx - r * 0.38, cy - r * 0.08],
      ];
      wash(pen, leaf, 0.16, "#5d6846");
      stroke(pen, leaf, 0.32, true);
      stroke(
        pen,
        [
          [cx, cy - r * 0.5],
          [cx, cy + r * 0.5],
        ],
        0.22,
      );
      for (const dir of [-1, 1]) {
        stroke(
          pen,
          [
            [cx, cy - r * 0.12],
            [cx + dir * r * 0.24, cy + r * 0.04],
          ],
          0.18,
          false,
          SEPIA,
        );
        stroke(
          pen,
          [
            [cx, cy + r * 0.08],
            [cx + dir * r * 0.22, cy + r * 0.22],
          ],
          0.18,
          false,
          SEPIA,
        );
      }
      // Subtle prayer-bead arc at the bottom.
      for (let i = -3; i <= 3; i++) {
        const a = Math.PI * 0.5 + i * 0.22;
        wash(
          pen,
          ellipse(cx + Math.cos(a) * r * 0.64, cy + Math.sin(a) * r * 0.64, 0.9, 0.9, 10),
          0.72,
          VERMILION,
        );
      }
      break;
    }
    case "sok": {
      // Stopped pocket watch (20:12) & antique brass key silhouette.
      stroke(pen, ellipse(cx, cy + r * 0.04, r * 0.46, r * 0.46, 28), 0.34, true);
      stroke(pen, ellipse(cx, cy - r * 0.5, r * 0.14, r * 0.12, 16), 0.28, true);
      wash(pen, ellipse(cx, cy + r * 0.04, r * 0.42, r * 0.42, 24), 0.1, SEPIA);
      // 12 hour ticks.
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        stroke(
          pen,
          [
            [cx + Math.cos(a) * r * 0.34, cy + r * 0.04 + Math.sin(a) * r * 0.34],
            [cx + Math.cos(a) * r * 0.42, cy + r * 0.04 + Math.sin(a) * r * 0.42],
          ],
          0.18,
        );
      }
      // Hands stopped at 20:12 (8:12).
      stroke(
        pen,
        [
          [cx, cy + r * 0.04],
          [cx - r * 0.24, cy + r * 0.16],
        ],
        0.36,
        false,
        VERMILION,
      );
      stroke(
        pen,
        [
          [cx, cy + r * 0.04],
          [cx + r * 0.28, cy - r * 0.12],
        ],
        0.26,
        false,
        INK,
      );
      break;
    }
    case "vuthy": {
      // Travel lantern & monsoon crescent over winding road.
      lamp(pen, cx - r * 0.34, cy - r * 0.55, r * 1.05);
      break;
    }
    case "sophal": {
      // Tiered temple stupa spire & three bell arcs.
      const spire: [number, number][] = [
        [cx, cy - r * 0.58],
        [cx + r * 0.14, cy - r * 0.16],
        [cx + r * 0.34, cy + r * 0.12],
        [cx + r * 0.42, cy + r * 0.46],
        [cx - r * 0.42, cy + r * 0.46],
        [cx - r * 0.34, cy + r * 0.12],
        [cx - r * 0.14, cy - r * 0.16],
      ];
      wash(pen, spire, 0.16, SEPIA);
      stroke(pen, spire, 0.32, true);
      stroke(
        pen,
        [
          [cx - r * 0.46, cy + r * 0.46],
          [cx + r * 0.46, cy + r * 0.46],
        ],
        0.38,
      );
      break;
    }
    case "palok": {
      // Wooden boat silhouette over gentle Tonle Sap water lines.
      const hull: [number, number][] = [
        [cx - r * 0.58, cy + r * 0.06],
        [cx + r * 0.58, cy + r * 0.06],
        [cx + r * 0.36, cy + r * 0.32],
        [cx - r * 0.36, cy + r * 0.32],
      ];
      wash(pen, hull, 0.2, SEPIA);
      stroke(pen, hull, 0.34, true);
      stroke(
        pen,
        [
          [cx - r * 0.18, cy - r * 0.42],
          [cx + r * 0.28, cy + r * 0.36],
        ],
        0.26,
      );
      stroke(
        pen,
        [
          [cx - r * 0.48, cy + r * 0.44],
          [cx + r * 0.48, cy + r * 0.44],
        ],
        0.2,
        false,
        "#2b657a",
      );
      break;
    }
    default: {
      // Concentric water rings & small flickering candle wick (Pich / generic).
      stroke(pen, ellipse(cx, cy + r * 0.24, r * 0.5, r * 0.16, 24), 0.22, true, "#2b657a");
      stroke(pen, ellipse(cx, cy + r * 0.24, r * 0.28, r * 0.09, 20), 0.2, true, "#2b657a");
      const flame = ellipse(cx, cy - r * 0.22, r * 0.12, r * 0.22, 16);
      wash(pen, flame, 0.55, VERMILION);
      stroke(pen, flame, 0.24, true, VERMILION);
      break;
    }
  }
}

/** Draws drawing `id` into the box (millimetres), at the context's current alpha. */
export function drawSketch(pen: Pen, id: string, x: number, y: number, w: number, h: number): void {
  const { ctx } = pen;
  ctx.save();

  // Prefer Sora's high-detail 1932 realistic ink-and-wash plates whenever decoded in the browser.
  if (id === "duties") {
    const lampImg = loadPlate("duty_lamp");
    const incenseImg = loadPlate("duty_incense");
    const threadImg = loadPlate("duty_thread");
    if (lampImg || incenseImg || threadImg) {
      const labelBand = 7.2;
      const artH = Math.max(12, h - labelBand);
      const colW = w / 3;
      // Subtle archival triptych hairline dividers matching Sora's notebook ruling.
      stroke(
        pen,
        [
          [x + colW, y + 3],
          [x + colW, y + artH - 1.5],
        ],
        0.14,
        false,
        "rgba(96, 76, 50, 0.34)",
        0.08,
      );
      stroke(
        pen,
        [
          [x + colW * 2, y + 3],
          [x + colW * 2, y + artH - 1.5],
        ],
        0.14,
        false,
        "rgba(96, 76, 50, 0.34)",
        0.08,
      );
      if (lampImg) drawFittedPlate(pen, lampImg, x + 1.5, y + 0.5, colW - 3, artH - 1);
      else lamp(pen, x + w * 0.08, y + 3, artH - 5);
      if (incenseImg) drawFittedPlate(pen, incenseImg, x + colW + 1.5, y + 0.5, colW - 3, artH - 1);
      else incense(pen, x + w * 0.41, y + 3, artH - 5);
      if (threadImg)
        drawFittedPlate(pen, threadImg, x + colW * 2 + 1.5, y + 0.5, colW - 3, artH - 1);
      else thread(pen, x + w * 0.72, y + 3, artH - 5);

      ctx.font = `${4.3 * pen.mm}px "Patrick Hand", Georgia, serif`;
      ctx.fillStyle = SEPIA;
      ctx.textAlign = "center";
      ctx.textBaseline = "alphabetic";
      ctx.fillText("Lamp", (x + colW * 0.5) * pen.mm, (y + h - 1.2) * pen.mm);
      ctx.fillText("Incense", (x + colW * 1.5) * pen.mm, (y + h - 1.2) * pen.mm);
      ctx.fillText("Thread", (x + colW * 2.5) * pen.mm, (y + h - 1.2) * pen.mm);
      ctx.restore();
      return;
    }
  } else {
    const plate = loadPlate(id);
    if (plate) {
      drawFittedPlate(pen, plate, x, y, w, h);
      ctx.restore();
      return;
    }
  }

  if (id.startsWith("emblem:")) {
    drawEmblemMedallion(pen, id, x, y, w, h);
    ctx.restore();
    return;
  }

  switch (id) {
    case "inkBlot": {
      // Sora's unfinished lotus-temple plate ruined by the creeping 20:12 ink spill.
      stroke(
        pen,
        [
          [x + 2, y + 2],
          [x + w - 2, y + 2],
          [x + w - 2, y + h - 2],
          [x + 2, y + h - 2],
        ],
        0.22,
        true,
        SEPIA,
      );
      // Delicate temple silhouette on the unspoiled left half.
      const spire: [number, number][] = [
        [x + w * 0.28, y + h * 0.16],
        [x + w * 0.34, y + h * 0.44],
        [x + w * 0.44, y + h * 0.86],
        [x + w * 0.12, y + h * 0.86],
        [x + w * 0.22, y + h * 0.44],
      ];
      wash(pen, spire, 0.12, SEPIA);
      stroke(pen, spire, 0.3, true);
      stroke(
        pen,
        [
          [x + w * 0.06, y + h * 0.86],
          [x + w * 0.94, y + h * 0.86],
        ],
        0.28,
      );
      // Spreading iron-gall ink blot with irregular capillary tendrils.
      const blot: [number, number][] = [];
      for (let i = 0; i < 56; i++) {
        const a = (i / 56) * Math.PI * 2;
        const lobe = i % 9 === 0 ? 0.14 : i % 5 === 0 ? -0.05 : 0;
        const r = h * (0.26 + pen.rand() * 0.11 + lobe);
        blot.push([x + w * 0.62 + Math.cos(a) * r * 1.15, y + h * 0.5 + Math.sin(a) * r * 0.82]);
      }
      wash(pen, blot, 0.24, SEPIA);
      wash(pen, blot, 0.88, INK);
      for (let i = 0; i < 14; i++) {
        const a = pen.rand() * Math.PI * 2;
        const d = h * (0.36 + pen.rand() * 0.34);
        wash(
          pen,
          ellipse(
            x + w * 0.62 + Math.cos(a) * d * 1.1,
            y + h * 0.5 + Math.sin(a) * d * 0.78,
            0.4 + pen.rand() * 1.4,
            0.4 + pen.rand() * 1.2,
            10,
          ),
          0.82,
          INK,
        );
      }
      break;
    }
    case "duties": {
      // Framed triptych study: Hurricane lamp · Incense bowl · Sacred thread.
      const frameH = h - 7;
      stroke(
        pen,
        [
          [x + 1, y + 1],
          [x + w - 1, y + 1],
          [x + w - 1, y + frameH],
          [x + 1, y + frameH],
        ],
        0.2,
        true,
        SEPIA,
      );
      stroke(
        pen,
        [
          [x + w / 3, y + 3],
          [x + w / 3, y + frameH - 2],
        ],
        0.15,
        false,
        SEPIA,
      );
      stroke(
        pen,
        [
          [x + (w * 2) / 3, y + 3],
          [x + (w * 2) / 3, y + frameH - 2],
        ],
        0.15,
        false,
        SEPIA,
      );
      lamp(pen, x + w * 0.08, y + 3, frameH - 5);
      incense(pen, x + w * 0.41, y + 3, frameH - 5);
      thread(pen, x + w * 0.72, y + 3, frameH - 5);
      ctx.font = `${4.1 * pen.mm}px "Patrick Hand", Georgia, serif`;
      ctx.fillStyle = SEPIA;
      ctx.textAlign = "center";
      ctx.fillText("Lamp", (x + w * 0.17) * pen.mm, (y + h - 1.5) * pen.mm);
      ctx.fillText("Incense", (x + w * 0.5) * pen.mm, (y + h - 1.5) * pen.mm);
      ctx.fillText("Thread", (x + w * 0.83) * pen.mm, (y + h - 1.5) * pen.mm);
      break;
    }
    case "altar": {
      const top = y + h * 0.48;
      // Stepped wooden ancestral altar table with carved apron & cross-hatched body.
      const table: [number, number][] = [
        [x + w * 0.14, top],
        [x + w * 0.86, top],
        [x + w * 0.86, y + h * 0.94],
        [x + w * 0.14, y + h * 0.94],
      ];
      wash(pen, table, 0.16, SEPIA);
      hatch(pen, x + w * 0.16, top + 2, w * 0.68, h * 0.42, 2.2, 0.22);
      stroke(pen, table, 0.36, true);
      stroke(
        pen,
        [
          [x + w * 0.08, top],
          [x + w * 0.92, top],
        ],
        0.52,
      );
      // Framed ancestral portrait plaque centered on the altar.
      const plaque: [number, number][] = [
        [x + w * 0.4, y + h * 0.12],
        [x + w * 0.6, y + h * 0.12],
        [x + w * 0.6, top - 1],
        [x + w * 0.4, top - 1],
      ];
      wash(pen, plaque, 0.14, SEPIA);
      stroke(pen, plaque, 0.32, true);
      stroke(pen, ellipse(x + w * 0.5, y + h * 0.28, w * 0.045, h * 0.08, 16), 0.22, true);
      // Twin flanking candlesticks with glowing vermilion flames.
      for (const fx of [0.25, 0.75]) {
        stroke(
          pen,
          [
            [x + w * fx, top],
            [x + w * fx, y + h * 0.18],
          ],
          0.34,
        );
        stroke(
          pen,
          [
            [x + w * fx - 2.2, top],
            [x + w * fx + 2.2, top],
          ],
          0.38,
        );
        wash(pen, ellipse(x + w * fx, y + h * 0.12, 1.1, 2.0, 14), 0.72, VERMILION);
      }
      break;
    }
    case "betelTray": {
      // Sora's annotated copy of Kanha's offering tray: round silver salver + 5 items.
      const cx = x + w * 0.5;
      const cy = y + h * 0.52;
      const r = Math.min(w * 0.4, h * 0.44);
      wash(pen, ellipse(cx, cy, r, r * 0.9, 40), 0.1, SEPIA);
      stroke(pen, ellipse(cx, cy, r, r * 0.9, 40), 0.38, true);
      stroke(pen, ellipse(cx, cy, r * 0.87, r * 0.78, 40), 0.2, true, SEPIA);
      // Back: lit candle.
      const by = cy - r * 0.52;
      stroke(
        pen,
        [
          [cx - 1.2, by + 3.6],
          [cx - 1.2, by - 0.8],
          [cx + 1.2, by - 0.8],
          [cx + 1.2, by + 3.6],
        ],
        0.28,
        true,
      );
      wash(pen, ellipse(cx, by - 2.3, 0.95, 1.7, 14), 0.76, VERMILION);
      // Front: three incense sticks.
      const fy = cy + r * 0.54;
      for (let k = -1; k <= 1; k++) {
        stroke(
          pen,
          [
            [cx - r * 0.36, fy + k * 1.15],
            [cx + r * 0.36, fy + k * 1.15 - 0.5],
          ],
          0.24,
        );
        wash(pen, ellipse(cx + r * 0.38, fy + k * 1.15 - 0.5, 0.45, 0.45, 8), 0.72, VERMILION);
      }
      // Left: veined heart-shaped betel leaves.
      for (let k = 0; k < 3; k++) {
        const lx = cx - r * 0.54 + k * 1.3;
        const ly = cy - 2.4 + k * 2.2;
        const leaf = ellipse(lx, ly, 2.6, 3.4, 18);
        wash(pen, leaf, 0.16, "#586442");
        stroke(pen, leaf, 0.24, true);
        stroke(
          pen,
          [
            [lx, ly - 2.8],
            [lx, ly + 2.8],
          ],
          0.15,
          false,
          SEPIA,
        );
      }
      // Right: clustered areca nuts.
      for (const [dx, dy] of [
        [0, -2.0],
        [-1.8, 1.3],
        [1.8, 1.5],
      ]) {
        const nut = ellipse(cx + r * 0.54 + dx, cy + dy, 1.55, 1.45, 16);
        wash(pen, nut, 0.24, SEPIA);
        stroke(pen, nut, 0.26, true);
      }
      // Centre: lime chalice pot.
      const lime = ellipse(cx, cy + 0.4, 2.6, 2.0, 20);
      wash(pen, lime, 0.14, "#b8a888");
      stroke(pen, lime, 0.32, true);
      stroke(pen, ellipse(cx, cy + 0.1, 1.6, 1.1, 16), 0.18, true, SEPIA);
      break;
    }
    case "names": {
      // Torn 1910 ledger slip with Chea's name, four lined names, and five wax seal marks.
      const card: [number, number][] = [
        [x + 4, y + 2],
        [x + w - 4, y + 2],
        [x + w - 4, y + h - 2],
        [x + 4, y + h - 2],
      ];
      wash(pen, card, 0.1, SEPIA);
      stroke(pen, card, 0.28, true, SEPIA);
      stroke(
        pen,
        [
          [x + 12, y + 2],
          [x + 12, y + h - 2],
        ],
        0.22,
        false,
        VERMILION,
      );
      ctx.font = `bold ${5.2 * pen.mm}px "Patrick Hand", Georgia, serif`;
      ctx.fillStyle = INK;
      ctx.textAlign = "left";
      ctx.fillText("1910 · Chea", (x + 16) * pen.mm, (y + 8.5) * pen.mm);
      stroke(
        pen,
        [
          [x + 16, y + 10.5],
          [x + w * 0.62, y + 10.5],
        ],
        0.24,
      );
      for (let i = 1; i <= 4; i++) {
        const ly = y + 10 + i * 6.2;
        stroke(
          pen,
          [
            [x + 16, ly],
            [x + 22, ly - 0.8],
            [x + 28, ly + 0.5],
            [x + 35, ly - 0.6],
            [x + 42 + pen.rand() * 8, ly],
          ],
          0.28,
        );
      }
      // Five crimson seal impressions down the right side.
      for (let i = 0; i < 5; i++) {
        const sx = x + w - 14;
        const sy = y + 7 + i * 5.8;
        wash(pen, ellipse(sx, sy, 1.8, 1.8, 14), 0.55, VERMILION);
        stroke(pen, ellipse(sx, sy, 1.8, 1.8, 14), 0.18, true, VERMILION);
      }
      break;
    }
    case "jars": {
      // Undercroft stilt beams framing three bulbous Khmer clay water jars (peang).
      stroke(
        pen,
        [
          [x + 2, y + 5],
          [x + w - 2, y + 5],
        ],
        0.52,
      );
      for (const px of [0.08, 0.92]) {
        const post: [number, number][] = [
          [x + w * px - 1.5, y + 5],
          [x + w * px + 1.5, y + 5],
          [x + w * px + 1.5, y + h - 2],
          [x + w * px - 1.5, y + h - 2],
        ];
        wash(pen, post, 0.24, SEPIA);
        stroke(pen, post, 0.32, true);
      }
      for (let i = 0; i < 3; i++) {
        const cx = x + w * (0.28 + i * 0.22);
        const cy = y + h * 0.66;
        const body = ellipse(cx, cy, 6.2, 8.2, 26);
        wash(pen, body, 0.2, SEPIA);
        hatch(pen, cx + 0.8, cy - 5, 4.8, 11, 1.7, 0.26);
        stroke(pen, body, 0.36, true);
        // Shoulder band & rolled clay mouth.
        stroke(
          pen,
          [
            [cx - 5.2, cy - 4.2],
            [cx + 5.2, cy - 4.2],
          ],
          0.2,
          false,
          SEPIA,
        );
        stroke(pen, ellipse(cx, cy - 7.6, 3.0, 1.0, 18), 0.32, true);
      }
      stroke(
        pen,
        [
          [x + 2, y + h - 2],
          [x + w - 2, y + h - 2],
        ],
        0.25,
        false,
        SEPIA,
      );
      break;
    }
    case "burner": {
      // Ceremonial tripod bronze brazier, glowing flame, and tall looming shadow behind Sora.
      const cx = x + w * 0.36;
      const bowl = ellipse(cx, y + h * 0.58, 9, 4.6, 22, 0, 0.5);
      wash(pen, bowl, 0.26, SEPIA);
      stroke(pen, bowl, 0.4, true);
      stroke(
        pen,
        [
          [cx - 9, y + h * 0.58],
          [cx + 9, y + h * 0.58],
        ],
        0.42,
      );
      stroke(
        pen,
        [
          [cx - 4.5, y + h * 0.69],
          [cx - 6.8, y + h * 0.94],
        ],
        0.36,
      );
      stroke(
        pen,
        [
          [cx + 4.5, y + h * 0.69],
          [cx + 6.8, y + h * 0.94],
        ],
        0.36,
      );
      wash(pen, ellipse(cx, y + h * 0.44, 2.8, 4.6, 18), 0.65, VERMILION);
      stroke(
        pen,
        [
          [cx, y + h * 0.34],
          [cx + 1.4, y + h * 0.16],
          [cx - 1.2, y + h * 0.06],
        ],
        0.18,
        false,
        SEPIA,
      );
      // Small kneeling figure & towering ink-wash shadow behind.
      const fx = x + w * 0.62;
      stroke(pen, ellipse(fx, y + h * 0.44, 1.8, 2.0, 16), 0.32, true);
      stroke(
        pen,
        [
          [fx, y + h * 0.5],
          [fx, y + h * 0.76],
          [fx - 2.2, y + h * 0.94],
        ],
        0.32,
      );
      stroke(
        pen,
        [
          [fx, y + h * 0.76],
          [fx + 2.2, y + h * 0.94],
        ],
        0.32,
      );
      const shadow: [number, number][] = [
        [fx + 5, y + h * 0.94],
        [fx + 6.5, y + h * 0.12],
        [fx + 11.5, y + h * 0.05],
        [fx + 15, y + h * 0.18],
        [fx + 14, y + h * 0.94],
      ];
      wash(pen, shadow, 0.52, INK);
      break;
    }
    default:
      drawEmblemMedallion(pen, "emblem:sora", x, y, w, h);
  }
  ctx.restore();
}

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];

/**
 * The seven night lunar-vigil circles: hand-inked double rings, Roman night numerals,
 * delicate dashed inner halo for remaining nights, graphite cross-hatching for pencilled
 * nights, and rich iron-gall wash with vermilion wax seal dot for completed nights.
 */
export function drawNightCircles(
  pen: Pen,
  marks: readonly string[],
  x: number,
  y: number,
  w: number,
): void {
  const { ctx, mm } = pen;
  const r = Math.min(5.1, w / 16.5);
  const cy = y + r;
  const centers: number[] = [];
  for (let i = 0; i < 7; i++) centers.push(x + r + (i * (w - 2 * r)) / 6);

  // Subtle connecting ledger thread linking the seven nights.
  ctx.save();
  ctx.strokeStyle = "rgba(110, 88, 60, 0.34)";
  ctx.lineWidth = 0.2 * mm;
  ctx.beginPath();
  ctx.moveTo((centers[0] + r) * mm, cy * mm);
  ctx.lineTo((centers[6] - r) * mm, cy * mm);
  ctx.stroke();
  ctx.restore();

  for (let i = 0; i < 7; i++) {
    const cx = centers[i];
    const mark = marks[i] ?? "empty";
    const outer = ellipse(cx, cy, r, r, 28);

    // Subtle cream backplate to cleanly break the connecting rule.
    wash(pen, outer, 0.94, "#e2d5bc");

    if (mark === "ink") {
      wash(pen, outer, 0.88, INK);
      wash(pen, ellipse(cx, cy, r * 0.36, r * 0.36, 14), 0.8, VERMILION);
      stroke(pen, outer, 0.54, true, INK, 0.24);
    } else if (mark === "pencil") {
      wash(pen, outer, 0.18, SEPIA);
      ctx.save();
      ctx.globalAlpha *= 0.68;
      for (let k = -r * 0.82; k <= r * 0.82; k += 1.05) {
        const half = Math.sqrt(Math.max(0, r * r - k * k)) * 0.86;
        stroke(
          pen,
          [
            [cx + k - 0.5, cy - half],
            [cx + k + 0.5, cy + half],
          ],
          0.26,
          false,
          "#2d2318",
          0.16,
        );
      }
      ctx.restore();
      stroke(pen, outer, 0.48, true, INK, 0.24);
    } else {
      // Open night: bold crisp hand-drawn circle + delicate inner dashed lunar ring.
      stroke(pen, outer, 0.48, true, "#251c13", 0.22);
      ctx.save();
      ctx.setLineDash([0.95 * mm, 0.95 * mm]);
      stroke(pen, ellipse(cx, cy, r * 0.72, r * 0.72, 24), 0.22, true, SEPIA, 0.1);
      ctx.restore();
    }

    // Crisp bold Roman night numeral below each circle.
    ctx.save();
    ctx.font = `bold ${4.1 * mm}px "Patrick Hand", Georgia, serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillStyle = mark === "ink" ? VERMILION : SEPIA;
    ctx.fillText(ROMAN[i], cx * mm, (cy + r + 1.3) * mm);
    ctx.restore();
  }
}

/** Sora's standalone house sketch (used by non-live standalone sketchbook fixtures). */
export function drawHousePlan(pen: Pen, x: number, y: number, w: number, h: number): void {
  const house: [number, number][] = [
    [x, y],
    [x + w * 0.62, y],
    [x + w * 0.62, y + h * 0.55],
    [x, y + h * 0.55],
  ];
  stroke(pen, house, 0.45, true);
  wash(pen, house, 0.08, SEPIA);
  stroke(
    pen,
    [
      [x + w * 0.32, y],
      [x + w * 0.32, y + h * 0.3],
    ],
    0.3,
  );
  stroke(
    pen,
    [
      [x, y + h * 0.3],
      [x + w * 0.45, y + h * 0.3],
    ],
    0.3,
  );
  for (let i = 0; i < 6; i++) {
    const sx = x + w * 0.62 + i * 1.6;
    stroke(
      pen,
      [
        [sx, y + h * 0.42],
        [sx, y + h * 0.55],
      ],
      0.2,
    );
  }
  for (const [px, py] of [
    [0.05, 0.08],
    [0.3, 0.08],
    [0.57, 0.08],
    [0.05, 0.48],
    [0.3, 0.48],
    [0.57, 0.48],
  ]) {
    stroke(pen, ellipse(x + w * px, y + h * py, 0.8, 0.8, 8), 0.3, true);
  }
  const coffin: [number, number][] = [
    [x + w * 0.4, y + h * 0.36],
    [x + w * 0.54, y + h * 0.36],
    [x + w * 0.54, y + h * 0.44],
    [x + w * 0.4, y + h * 0.44],
  ];
  stroke(pen, coffin, 0.35, true);
  wash(pen, coffin, 0.16, SEPIA);
  for (const [px, py] of [
    [0.38, 0.34],
    [0.56, 0.34],
    [0.38, 0.46],
    [0.56, 0.46],
  ])
    wash(pen, ellipse(x + w * px, y + h * py, 0.45, 0.45, 8), 0.72, VERMILION);
}
