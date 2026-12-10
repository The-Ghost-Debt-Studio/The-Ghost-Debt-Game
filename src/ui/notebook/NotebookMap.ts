import { seeded } from "../diegetic/drawings";
import { villageMap } from "./villageMaps";

export type MapLegendItem = "you" | "window" | "door" | "shrine" | "path" | "stairs" | "tent";

export type MapShape =
  | {
      kind: "rect";
      x: number;
      y: number;
      w: number;
      h: number;
      walls?: boolean;
      detail?: boolean;
      role?: "house" | "tent" | "coffin" | "altar" | "furniture" | "water";
    }
  | {
      kind: "path";
      points: number[][];
      style?: "path" | "window" | "detail" | "door" | "fence" | "eave" | "stairs" | "wall";
    }
  | {
      kind: "label";
      x: number;
      y: number;
      text: string;
      emphasis?: "major" | "room" | "minor";
      align?: "center" | "left" | "right";
    }
  | { kind: "you"; x: number; y: number; r: number }
  | { kind: "tree"; x: number; y: number; r: number; variant?: "palm" | "canopy" }
  | { kind: "shrine"; x: number; y: number; r: number }
  | { kind: "doorArc"; x: number; y: number; r: number; start: number; end: number }
  | { kind: "arrow"; x1: number; y1: number; x2: number; y2: number }
  | { kind: "brazier"; x: number; y: number; r: number };

export interface NotebookMap {
  title: string;
  bounds: [number, number, number, number];
  labelSize: number;
  /** Move the physical plan away from the binding without changing world coordinates. */
  bindingOffset: number;
  shapes: MapShape[];
  description: string;
  /** Radians clockwise from up (0 = North up, PI/2 = North right). */
  northAngle?: number;
  /** Tall plans render on the left page with architectural notes on the right; wide plans span both leaves. */
  spreadMode?: "panoramic" | "leftPanel";
  /** Symbols genuinely present on this plan, rendered in the visual legend. */
  legend?: readonly MapLegendItem[];
  /** Subtitle / archival date marginalia for the map spread. */
  locationNote?: string;
}

export function notebookMap(
  studio: boolean,
  at: { x: number; y: number; z: number },
  sokOpen: boolean,
): NotebookMap {
  if (!studio) return villageMap(at, sokOpen);

  const shapes: MapShape[] = [];
  const rect = (
    x: number,
    y: number,
    w: number,
    h: number,
    walls = false,
    role?: "house" | "tent" | "coffin" | "altar" | "furniture" | "water",
  ) => shapes.push({ kind: "rect", x, y, w, h, walls, role });
  const label = (
    x: number,
    y: number,
    text: string,
    emphasis: "major" | "room" | "minor" = "room",
    align: "center" | "left" | "right" = "center",
  ) => shapes.push({ kind: "label", x, y, text, emphasis, align });
  const path = (
    points: number[][],
    style?: "path" | "window" | "detail" | "door" | "fence" | "eave" | "stairs" | "wall",
  ) => shapes.push({ kind: "path", points, style });

  // Sora's floor of the shophouse (tools/areas/ep1_area_studio.py), street at the top.
  const bounds: NotebookMap["bounds"] = [-5.0, -14.4, 5.4, 15.2];
  const bindingOffset = 0;
  const labelSize = 0.4;
  const title = "Studio · Phnom Penh";
  const spreadMode = "leftPanel";
  const northAngle = 0;
  const legend: readonly MapLegendItem[] = ["you", "window", "door", "stairs"];
  const locationNote = "Rue de la Poste · Upper floor";

  rect(-4.6, -6, 4.6, 6, true, "house");
  rect(-4.6, -9.12, 4.6, 3.12, true, "house");
  rect(-4.6, -14, 4.6, 4.88, true, "house");

  // Shuttered balcony doors onto the street (blue architectural glazing).
  path(
    [
      [-1.65, 0],
      [-0.75, 0],
    ],
    "window",
  );
  path(
    [
      [-3.85, 0],
      [-2.95, 0],
    ],
    "window",
  );
  label(-2.3, 0.52, "BALCONY · STREET", "major");

  // Drawing table & pinned illustration sheet.
  rect(-3.65, -1.1, 1.3, 0.76, false, "furniture");
  label(-3.0, -1.52, "Drawing table", "room");
  shapes.push({ kind: "rect", x: -3.3, y: -0.95, w: 0.6, h: 0.45, detail: true });

  // Writing desk & drawer.
  rect(-0.68, -3.25, 0.66, 1.5, false, "furniture");
  label(-1.35, -2.65, "Desk", "room");
  label(-1.35, -2.25, "& drawer", "minor");

  // Tea table, plan chest, shelf / satchel.
  rect(-4.17, -3.17, 0.84, 0.84, false, "furniture");
  label(-3.75, -3.62, "Tea table", "room");
  rect(-0.72, -4.8, 0.72, 1.25, false, "furniture");
  label(-1.48, -4.2, "Plan chest", "room");
  rect(-3.55, -6.0, 1.5, 0.32, false, "furniture");
  label(-2.8, -5.3, "Shelf / satchel", "room");

  // Studio to airwell hall doorway + architectural swing arc.
  path(
    [
      [-1.15, -6],
      [-0.15, -6],
    ],
    "door",
  );
  shapes.push({ kind: "doorArc", x: -1.15, y: -6, r: 0.85, start: 0, end: -Math.PI / 2 });

  label(-1.55, -7.1, "HALL", "major");
  rect(-2.4, -8.4, 0.9, 0.8, false, "furniture");
  label(-1.95, -8.78, "Table", "minor");
  rect(-0.34, -8.55, 0.34, 1.3, false, "furniture");
  label(-0.95, -7.85, "Kitchen", "room");
  rect(-3.15, -6.38, 0.36, 0.26, false, "furniture");
  label(-2.95, -6.75, "Phone", "minor");
  label(-2.05, -6.75, "Lamp", "minor");

  // Stairwell down to street exit.
  rect(-4.5, -9.05, 1.05, 2.05, false, "furniture");
  for (let i = 1; i < 8; i++)
    path(
      [
        [-4.5, -7 - i * 0.25],
        [-3.45, -7 - i * 0.25],
      ],
      "stairs",
    );
  shapes.push({ kind: "arrow", x1: -3.97, y1: -7.25, x2: -3.97, y2: -8.8 });
  path(
    [
      [-4.5, -7],
      [-3.45, -7],
    ],
    "door",
  );
  label(-3.97, -9.52, "Stairs · Exit", "room");

  // Hall to bedroom doorway.
  path(
    [
      [-1.05, -9.12],
      [-0.15, -9.12],
    ],
    "door",
  );
  shapes.push({ kind: "doorArc", x: -1.05, y: -9.12, r: 0.8, start: 0, end: -Math.PI / 2 });

  // Bedroom: bed, family altar, wardrobe.
  rect(-4.3, -13.95, 0.95, 2.0, false, "furniture");
  label(-3.82, -11.55, "Bed", "room");
  rect(-1.8, -14.0, 1.3, 0.38, false, "altar");
  label(-1.15, -13.2, "Family altar", "room");
  rect(-0.62, -12.02, 0.62, 1.15, false, "furniture");
  label(-1.35, -11.45, "Wardrobe", "room");

  shapes.push({ kind: "you", x: at.x, y: at.z, r: 0.16 });
  const description =
    "Sora's floor of the shophouse: the studio on the street with the drawing table under the balcony doors and the writing desk and its drawer on the west wall; the hall with the kitchen corner, the telephone, the lamp on its hook and the stairs down, the way out; her bedroom and the family altar at the back. A red dot marks your position.";

  return {
    title,
    bounds,
    labelSize,
    bindingOffset,
    shapes,
    description,
    northAngle,
    spreadMode,
    legend,
    locationNote,
  };
}

/** Normalizes legacy [minX, minY, maxX, maxY] bounds (where bw <= 0) into [x, y, width, height]. */
export function resolveMapBounds(
  bounds: readonly [number, number, number, number],
): [number, number, number, number] {
  const [bx, by, bw, bh] = bounds;
  return [bx, by, bw <= 0 ? Math.max(1, bw - bx) : bw, bh <= 0 ? Math.max(1, bh - by) : bh];
}

/** Relative widths keep architectural lines crisp at every location's world scale. */
function mapShapeStyle(
  unit: number,
  shape: MapShape,
): { stroke: string; width: number; dash?: [number, number] } {
  if (shape.kind === "rect" && shape.walls) return { stroke: "#18110b", width: unit * 0.0088 };
  if (shape.kind === "path" && shape.style === "window")
    return { stroke: "#1e5d75", width: unit * 0.0105 };
  if (shape.kind === "path" && shape.style === "door")
    return { stroke: "#e2d5bc", width: unit * 0.0105 };
  if (shape.kind === "path" && shape.style === "wall")
    return { stroke: "#221911", width: unit * 0.006 };
  if (shape.kind === "path" && shape.style === "fence")
    return { stroke: "#4f402e", width: unit * 0.0038, dash: [unit * 0.014, unit * 0.009] };
  if (shape.kind === "path" && shape.style === "eave")
    return { stroke: "#6c5c46", width: unit * 0.0024, dash: [unit * 0.009, unit * 0.008] };
  if (shape.kind === "path" && shape.style === "stairs")
    return { stroke: "#362b1f", width: unit * 0.0032 };
  if (shape.kind === "path" && shape.style === "path")
    return { stroke: "#614e35", width: unit * 0.0042, dash: [unit * 0.014, unit * 0.01] };
  if (
    (shape.kind === "path" && shape.style === "detail") ||
    (shape.kind === "rect" && shape.detail)
  )
    return { stroke: "#63543f", width: unit * 0.0026 };
  return { stroke: "#2e2318", width: unit * 0.0046 };
}

const escape = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");

/** Hand-drafted architectural SVG for the "Read clearly" panel, matching the 3D book's cartography. */
export function mapSvg(map: NotebookMap): string {
  const [bx, by, bw, bh] = resolveMapBounds(map.bounds);
  const unit = bw;
  const defs = `<defs>
    <pattern id="mapHatch" width="${(unit * 0.018).toFixed(3)}" height="${(unit * 0.018).toFixed(3)}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
      <line x1="0" y1="0" x2="0" y2="${(unit * 0.018).toFixed(3)}" stroke="#4a3c2c" stroke-opacity="0.22" stroke-width="${(unit * 0.0022).toFixed(4)}"/>
    </pattern>
    <pattern id="mapPlanks" width="${(unit * 0.028).toFixed(3)}" height="${(unit * 0.028).toFixed(3)}" patternUnits="userSpaceOnUse">
      <line x1="0" y1="0" x2="${(unit * 0.028).toFixed(3)}" y2="0" stroke="#7d694c" stroke-opacity="0.16" stroke-width="${(unit * 0.0016).toFixed(4)}"/>
    </pattern>
  </defs>`;

  const parts: string[] = [];
  // Subtle surveyor's border frame around the plan.
  const pad = unit * 0.012;
  parts.push(
    `<rect x="${bx + pad}" y="${by + pad}" width="${bw - pad * 2}" height="${bh - pad * 2}" fill="none" stroke="#9e8e72" stroke-opacity="0.45" stroke-width="${unit * 0.0018}"/>`,
  );

  for (const s of map.shapes) {
    const style = mapShapeStyle(unit, s);
    if (s.kind === "tree") {
      // Soft organic curved botanical canopy cluster for Read Clearly SVG.
      const r = s.r;
      parts.push(
        `<g opacity="0.52"><circle cx="${s.x}" cy="${s.y}" r="${(r * 0.62).toFixed(2)}" fill="#9c9370" fill-opacity="0.28" stroke="#6c6145" stroke-width="${unit * 0.0018}"/><circle cx="${(s.x + r * 0.42).toFixed(2)}" cy="${(s.y + r * 0.2).toFixed(2)}" r="${(r * 0.44).toFixed(2)}" fill="#9c9370" fill-opacity="0.24" stroke="#6c6145" stroke-width="${unit * 0.0016}"/><circle cx="${(s.x - r * 0.34).toFixed(2)}" cy="${(s.y + r * 0.28).toFixed(2)}" r="${(r * 0.4).toFixed(2)}" fill="#9c9370" fill-opacity="0.22" stroke="#6c6145" stroke-width="${unit * 0.0016}"/></g>`,
      );
    } else if (s.kind === "shrine") {
      const r = s.r;
      const star = [
        [0, -r],
        [r * 0.28, -r * 0.28],
        [r, 0],
        [r * 0.28, r * 0.28],
        [0, r],
        [-r * 0.28, r * 0.28],
        [-r, 0],
        [-r * 0.28, -r * 0.28],
      ]
        .map(([dx, dy], i) => `${i ? "L" : "M"}${s.x + dx} ${s.y + dy}`)
        .join(" ");
      parts.push(
        `<g class="shrine"><circle cx="${s.x}" cy="${s.y}" r="${r * 1.15}" fill="#c89444" fill-opacity="0.2" stroke="#8a5a24" stroke-width="${unit * 0.0024}"/><path d="${star} Z" fill="#9a3a22" stroke="#2c1f14" stroke-width="${unit * 0.0018}"/></g>`,
      );
    } else if (s.kind === "brazier") {
      parts.push(
        `<circle cx="${s.x}" cy="${s.y}" r="${s.r}" fill="#b84a27" fill-opacity="0.82" stroke="#2b1e14" stroke-width="${unit * 0.0016}"/>`,
      );
    } else if (s.kind === "doorArc") {
      const x1 = s.x + Math.cos(s.start) * s.r;
      const y1 = s.y + Math.sin(s.start) * s.r;
      const x2 = s.x + Math.cos(s.end) * s.r;
      const y2 = s.y + Math.sin(s.end) * s.r;
      const sweep = s.end > s.start ? 1 : 0;
      parts.push(
        `<path d="M${s.x} ${s.y} L${x1} ${y1} A${s.r} ${s.r} 0 0 ${sweep} ${x2} ${y2}" fill="none" stroke="#6d5d46" stroke-width="${unit * 0.002}" stroke-dasharray="${unit * 0.007} ${unit * 0.005}"/>`,
      );
    } else if (s.kind === "arrow") {
      const ang = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
      const head = unit * 0.016;
      const ax1 = s.x2 - Math.cos(ang - 0.52) * head;
      const ay1 = s.y2 - Math.sin(ang - 0.52) * head;
      const ax2 = s.x2 - Math.cos(ang + 0.52) * head;
      const ay2 = s.y2 - Math.sin(ang + 0.52) * head;
      parts.push(
        `<path d="M${s.x1} ${s.y1} L${s.x2} ${s.y2} M${ax1} ${ay1} L${s.x2} ${s.y2} L${ax2} ${ay2}" fill="none" stroke="#5a4936" stroke-width="${unit * 0.0026}" stroke-linecap="round"/>`,
      );
    } else if (s.kind === "rect") {
      const isWalls = !!s.walls;
      const fill =
        s.role === "coffin"
          ? "#c7b493"
          : s.role === "altar"
            ? "#d3bc94"
            : s.role === "tent"
              ? "#e4d8bd"
              : isWalls
                ? "url(#mapPlanks)"
                : "#d7cab0";
      const shadow = isWalls
        ? `<rect x="${s.x + unit * 0.008}" y="${s.y + unit * 0.008}" width="${s.w}" height="${s.h}" fill="#4a3926" fill-opacity="0.14"/>`
        : "";
      const baseWash = isWalls
        ? `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" fill="#e6dac0" stroke="none"/>`
        : "";
      const innerWall = isWalls
        ? `<rect x="${s.x + style.width * 1.4}" y="${s.y + style.width * 1.4}" width="${Math.max(0, s.w - style.width * 2.8)}" height="${Math.max(0, s.h - style.width * 2.8)}" fill="none" stroke="#3c3024" stroke-opacity="0.45" stroke-width="${style.width * 0.42}"/>`
        : "";
      parts.push(
        `${shadow}${baseWash}<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" class="${isWalls ? "walls" : ""}" style="stroke:${style.stroke};stroke-width:${style.width};fill:${fill}"/>${innerWall}`,
      );
    } else if (s.kind === "label") {
      const size =
        s.emphasis === "major"
          ? map.labelSize * 1.08
          : s.emphasis === "minor"
            ? map.labelSize * 0.88
            : map.labelSize * 0.96;
      const anchor = s.align === "left" ? "start" : s.align === "right" ? "end" : "middle";
      const weight = s.emphasis === "major" ? "700" : "600";
      const lines = s.text.split("\n");
      const lh = size * 1.12;
      const startY = s.y - ((lines.length - 1) * lh) / 2;
      const tspans = lines
        .map((line, i) => `<tspan x="${s.x}" y="${startY + i * lh}">${escape(line)}</tspan>`)
        .join("");
      parts.push(
        `<text x="${s.x}" y="${startY}" text-anchor="${anchor}" style="font-size:${size}px;font-weight:${weight};paint-order:stroke;stroke:#efe5cf;stroke-width:${size * 0.26};stroke-linejoin:round">${tspans}</text>`,
      );
    } else if (s.kind === "you") {
      parts.push(
        `<g class="you-marker"><circle cx="${s.x}" cy="${s.y}" r="${s.r * 1.85}" fill="#a62c20" fill-opacity="0.16" stroke="#a62c20" stroke-width="${s.r * 0.26}"/><circle cx="${s.x}" cy="${s.y}" r="${s.r}" class="you"/></g>`,
      );
    } else {
      const d = s.points.map(([x, y], i) => `${i ? "L" : "M"}${x} ${y}`).join(" ");
      const dash = style.dash ? ` stroke-dasharray="${style.dash[0]} ${style.dash[1]}"` : "";
      const underWash =
        s.style === "path"
          ? `<path d="${d}" fill="none" stroke="#c8b38b" stroke-opacity="0.42" stroke-width="${unit * 0.022}" stroke-linecap="round" stroke-linejoin="round"/>`
          : "";
      parts.push(
        `${underWash}<path d="${d}" class="${s.style ?? ""}" style="stroke:${style.stroke};stroke-width:${style.width};fill:none" stroke-linecap="round" stroke-linejoin="round"${dash}/>`,
      );
    }
  }

  return `<svg viewBox="${bx} ${by} ${bw} ${bh}" role="img" aria-label="${escape(map.title + ". " + map.description)}">${defs}${parts.join("")}</svg>`;
}

/** Organic hand-inked line segment with subtle deterministic nib wobble. */
function inkLine(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  jitter: number,
  rand: () => number,
): void {
  const dist = Math.hypot(x2 - x1, y2 - y1);
  const steps = Math.max(1, Math.min(8, Math.ceil(dist / Math.max(0.4, jitter * 18))));
  ctx.moveTo(x1, y1);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const jx = (rand() - 0.5) * jitter;
    const jy = (rand() - 0.5) * jitter;
    ctx.lineTo(x1 + (x2 - x1) * t + jx, y1 + (y2 - y1) * t + jy);
  }
  ctx.lineTo(x2, y2);
}

/** Hand-drawn scalloped tropical tree canopy or palm rosette in sepia wash + dip pen. */
function paintTree(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  variant: "palm" | "canopy",
  unit: number,
  rand: () => number,
): void {
  ctx.save();
  if (variant === "palm") {
    const fronds = 6;
    const baseA = rand() * Math.PI * 2;
    ctx.strokeStyle = "rgba(74, 62, 40, 0.44)";
    ctx.lineWidth = unit * 0.0024;
    for (let i = 0; i < fronds; i++) {
      const a = baseA + (i / fronds) * Math.PI * 2 + (rand() - 0.5) * 0.25;
      const len = r * (0.8 + rand() * 0.28);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(
        x + Math.cos(a + 0.2) * len * 0.55,
        y + Math.sin(a + 0.2) * len * 0.55,
        x + Math.cos(a) * len,
        y + Math.sin(a) * len,
      );
      ctx.stroke();
    }
  } else {
    // Organic clustered multi-crown botanical canopy in delicate sepia ink & stipple wash.
    const puffs: [number, number, number][] = [
      [0, 0, r * 0.58],
      [r * 0.42, r * 0.16, r * 0.42],
      [-r * 0.36, r * 0.24, r * 0.38],
      [r * 0.08, -r * 0.38, r * 0.36],
    ];
    for (const [dx, dy, pr] of puffs) {
      ctx.fillStyle = "rgba(116, 106, 74, 0.15)";
      ctx.beginPath();
      ctx.arc(x + dx, y + dy, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = "rgba(74, 62, 40, 0.38)";
      ctx.lineWidth = unit * 0.0018;
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** Hand-drawn miniature Khmer Spirit House (Phra Phum) shrine emblem. */
function paintShrine(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  r: number,
  unit: number,
): void {
  ctx.save();
  // Warm amber-vermilion spirit aura.
  const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 1.65);
  glow.addColorStop(0, "rgba(182, 118, 42, 0.34)");
  glow.addColorStop(1, "rgba(182, 118, 42, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.65, 0, Math.PI * 2);
  ctx.fill();

  // Outer inked ring.
  ctx.strokeStyle = "#7a4a1e";
  ctx.lineWidth = unit * 0.0024;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.05, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp 4-point vermilion sanctuary star.
  ctx.fillStyle = "#9c3222";
  ctx.strokeStyle = "#261b12";
  ctx.lineWidth = unit * 0.0018;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 - Math.PI / 2;
    const rad = i % 2 === 0 ? r * 0.92 : r * 0.28;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

/** Ornate hand-drawn 1932 cartographer's compass rose (in paper mm coordinates). */
export function paintCompassRose(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  northAngle = 0,
): void {
  ctx.save();
  ctx.translate(cx, cy);

  // Outer graduated surveyor rings.
  ctx.strokeStyle = "rgba(62, 50, 36, 0.52)";
  ctx.lineWidth = 0.24;
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = "rgba(62, 50, 36, 0.28)";
  ctx.lineWidth = 0.16;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.84, 0, Math.PI * 2);
  ctx.stroke();

  // Rotate pointers so North aligns with world north.
  ctx.save();
  ctx.rotate(northAngle);

  // Diagonal minor points (NE, SE, SW, NW).
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2 + Math.PI / 4);
    ctx.fillStyle = "rgba(74, 58, 40, 0.32)";
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.62);
    ctx.lineTo(radius * 0.12, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "rgba(58, 46, 32, 0.55)";
    ctx.lineWidth = 0.18;
    ctx.beginPath();
    ctx.moveTo(0, -radius * 0.62);
    ctx.lineTo(-radius * 0.12, 0);
    ctx.lineTo(0, 0);
    ctx.lineTo(radius * 0.12, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  // Four main cardinal blades (North blade accented in crimson-rust ink).
  for (let i = 0; i < 4; i++) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 2);
    const isNorth = i === 0;
    const len = isNorth ? radius * 0.98 : radius * 0.82;
    ctx.fillStyle = isNorth ? "#9a2a1e" : "#3a2e22";
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(radius * 0.18, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = "#efe4ce";
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(-radius * 0.18, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = isNorth ? "#6e1c13" : "#2c2218";
    ctx.lineWidth = 0.22;
    ctx.beginPath();
    ctx.moveTo(0, -len);
    ctx.lineTo(radius * 0.18, 0);
    ctx.lineTo(-radius * 0.18, 0);
    ctx.closePath();
    ctx.stroke();
    ctx.restore();
  }

  // Center pin.
  ctx.fillStyle = "#ebe1cc";
  ctx.strokeStyle = "#2c2218";
  ctx.lineWidth = 0.22;
  ctx.beginPath();
  ctx.arc(0, 0, radius * 0.12, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Upright cardinal letters positioned around the rotated rim.
  const cardinals: [string, number, boolean][] = [
    ["N", northAngle - Math.PI / 2, true],
    ["E", northAngle, false],
    ["S", northAngle + Math.PI / 2, false],
    ["W", northAngle + Math.PI, false],
  ];
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  for (const [ch, ang, isNorth] of cardinals) {
    const lx = Math.cos(ang) * (radius + 2.7);
    const ly = Math.sin(ang) * (radius + 2.7);
    ctx.font = `${isNorth ? "bold " : ""}${isNorth ? 3.9 : 3.2}px "Patrick Hand", Georgia, serif`;
    ctx.fillStyle = isNorth ? "#94271b" : "#3f3325";
    ctx.fillText(ch, lx, ly);
  }
  ctx.restore();
}

/** The physical book renders hand-drafted 1932 architectural cartography on cotton paper. */
export function paintNotebookMap(
  ctx: CanvasRenderingContext2D,
  map: NotebookMap,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  const [bx, by, bw, bh] = resolveMapBounds(map.bounds);
  const scale = Math.min(width / bw, height / bh);
  const rand = seeded(`map:${map.title}`);
  const jitter = bw * 0.0022;

  ctx.save();
  ctx.translate(x + (width - bw * scale) / 2, y + (height - bh * scale) / 2);
  ctx.scale(scale, scale);
  ctx.translate(-bx, -by);
  ctx.lineJoin = "round";
  ctx.lineCap = "round";

  // Pass 1: Environmental foliage & soft dirt footpath ground wash.
  for (const s of map.shapes) {
    if (s.kind === "tree") {
      paintTree(ctx, s.x, s.y, s.r, s.variant ?? "canopy", bw, rand);
    } else if (s.kind === "path" && s.style === "path") {
      ctx.save();
      ctx.strokeStyle = "rgba(156, 128, 86, 0.22)";
      ctx.lineWidth = bw * 0.028;
      ctx.beginPath();
      s.points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
      ctx.stroke();
      ctx.restore();
    }
  }

  // Pass 2: Architectural structures (walls, sepia drop shadows, timber planks, furnishings).
  for (const s of map.shapes) {
    if (s.kind !== "rect") continue;
    const style = mapShapeStyle(bw, s);
    ctx.save();
    ctx.setLineDash([]);
    if (s.walls) {
      // Soft ambient drop wash lifting the structure off the cotton page.
      ctx.fillStyle = "rgba(72, 54, 34, 0.14)";
      ctx.fillRect(s.x + bw * 0.0085, s.y + bw * 0.0085, s.w, s.h);

      // Warm sepia floor wash.
      ctx.fillStyle = s.role === "tent" ? "rgba(182, 160, 120, 0.14)" : "rgba(146, 120, 82, 0.12)";
      ctx.fillRect(s.x, s.y, s.w, s.h);

      // Subtle architectural timber floorboards inside houses.
      if (s.role !== "tent") {
        ctx.save();
        ctx.beginPath();
        ctx.rect(s.x, s.y, s.w, s.h);
        ctx.clip();
        ctx.strokeStyle = "rgba(108, 86, 56, 0.12)";
        ctx.lineWidth = bw * 0.0014;
        const step = Math.max(bw * 0.022, 0.45);
        for (let py = s.y + step; py < s.y + s.h; py += step) {
          ctx.beginPath();
          ctx.moveTo(s.x, py);
          ctx.lineTo(s.x + s.w, py);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Double-line architectural wall poché with organic dip-pen stroke.
      const inset = style.width * 1.55;
      ctx.strokeStyle = style.stroke;
      ctx.lineWidth = style.width;
      ctx.beginPath();
      inkLine(ctx, s.x, s.y, s.x + s.w, s.y, jitter, rand);
      inkLine(ctx, s.x + s.w, s.y, s.x + s.w, s.y + s.h, jitter, rand);
      inkLine(ctx, s.x + s.w, s.y + s.h, s.x, s.y + s.h, jitter, rand);
      inkLine(ctx, s.x, s.y + s.h, s.x, s.y, jitter, rand);
      ctx.stroke();

      if (s.w > inset * 3 && s.h > inset * 3) {
        ctx.strokeStyle = "rgba(56, 44, 30, 0.45)";
        ctx.lineWidth = style.width * 0.42;
        ctx.strokeRect(s.x + inset, s.y + inset, s.w - inset * 2, s.h - inset * 2);
      }
    } else if (s.role === "coffin") {
      // Ceremonial coffin with beveled lid & decorative inner panel.
      ctx.fillStyle = "rgba(104, 78, 48, 0.24)";
      ctx.fillRect(s.x, s.y, s.w, s.h);
      ctx.strokeStyle = "#2d2218";
      ctx.lineWidth = bw * 0.0042;
      ctx.strokeRect(s.x, s.y, s.w, s.h);
      ctx.strokeStyle = "rgba(68, 48, 30, 0.55)";
      ctx.lineWidth = bw * 0.002;
      ctx.strokeRect(s.x + s.w * 0.16, s.y + s.h * 0.18, s.w * 0.68, s.h * 0.64);
    } else if (s.role === "altar") {
      ctx.fillStyle = "rgba(156, 98, 44, 0.22)";
      ctx.fillRect(s.x, s.y, s.w, s.h);
      ctx.strokeStyle = "#4d3520";
      ctx.lineWidth = bw * 0.0034;
      ctx.strokeRect(s.x, s.y, s.w, s.h);
    } else {
      ctx.fillStyle = s.detail ? "rgba(255, 250, 238, 0.35)" : "rgba(112, 92, 64, 0.16)";
      ctx.fillRect(s.x, s.y, s.w, s.h);
      ctx.strokeStyle = style.stroke;
      ctx.lineWidth = style.width;
      ctx.strokeRect(s.x, s.y, s.w, s.h);
    }
    ctx.restore();
  }

  // Pass 3: Interior walls, fences with posts, eaves, stairs, doors, windows, arrows, braziers & shrines.
  for (const s of map.shapes) {
    if (s.kind === "path") {
      const style = mapShapeStyle(bw, s);
      ctx.save();
      ctx.strokeStyle = style.stroke;
      ctx.lineWidth = style.width;
      ctx.setLineDash(style.dash ?? []);

      if (s.style === "window" && s.points.length >= 2) {
        // Architectural glazed blue window with white/cream mullion center line.
        ctx.beginPath();
        s.points.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
        ctx.stroke();
        ctx.strokeStyle = "#e8dfcb";
        ctx.lineWidth = style.width * 0.34;
        ctx.stroke();
      } else {
        ctx.beginPath();
        for (let i = 0; i < s.points.length - 1; i++) {
          const [x1, y1] = s.points[i];
          const [x2, y2] = s.points[i + 1];
          if (s.style === "path" || s.style === "stairs" || s.style === "door") {
            ctx.moveTo(x1, y1);
            ctx.lineTo(x2, y2);
          } else {
            inkLine(ctx, x1, y1, x2, y2, jitter * 0.75, rand);
          }
        }
        ctx.stroke();
      }

      // Draw crisp timber fence post markers along compound fence segments.
      if (s.style === "fence") {
        ctx.setLineDash([]);
        ctx.fillStyle = "#4d3f2e";
        const postSize = bw * 0.0085;
        for (let i = 0; i < s.points.length; i++) {
          const [px, py] = s.points[i];
          ctx.fillRect(px - postSize / 2, py - postSize / 2, postSize, postSize);
        }
      }
      ctx.restore();
    } else if (s.kind === "doorArc") {
      ctx.save();
      ctx.strokeStyle = "rgba(92, 76, 56, 0.58)";
      ctx.lineWidth = bw * 0.0022;
      ctx.setLineDash([bw * 0.008, bw * 0.006]);
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, s.start, s.end, s.end < s.start);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(s.x, s.y);
      ctx.lineTo(s.x + Math.cos(s.end) * s.r, s.y + Math.sin(s.end) * s.r);
      ctx.stroke();
      ctx.restore();
    } else if (s.kind === "arrow") {
      ctx.save();
      const ang = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
      const head = bw * 0.017;
      ctx.strokeStyle = "#4b3c2c";
      ctx.lineWidth = bw * 0.0028;
      ctx.beginPath();
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
      ctx.moveTo(s.x2 - Math.cos(ang - 0.52) * head, s.y2 - Math.sin(ang - 0.52) * head);
      ctx.lineTo(s.x2, s.y2);
      ctx.lineTo(s.x2 - Math.cos(ang + 0.52) * head, s.y2 - Math.sin(ang + 0.52) * head);
      ctx.stroke();
      ctx.restore();
    } else if (s.kind === "brazier") {
      ctx.save();
      const ember = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.r * 2.1);
      ember.addColorStop(0, "rgba(196, 84, 34, 0.55)");
      ember.addColorStop(1, "rgba(196, 84, 34, 0)");
      ctx.fillStyle = ember;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * 2.1, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#a63d20";
      ctx.strokeStyle = "#2b1d12";
      ctx.lineWidth = bw * 0.0018;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    } else if (s.kind === "shrine") {
      paintShrine(ctx, s.x, s.y, s.r, bw);
    }
  }

  // Pass 4: Crisp, bold, multi-line hand-lettered architectural labels with zero overlap.
  for (const s of map.shapes) {
    if (s.kind !== "label") continue;
    ctx.save();
    const isMajor = s.emphasis === "major";
    const isMinor = s.emphasis === "minor";
    const size = isMajor
      ? map.labelSize * 1.18
      : isMinor
        ? map.labelSize * 0.94
        : map.labelSize * 1.02;
    ctx.font = `bold ${size}px "Patrick Hand", Georgia, serif`;
    ctx.textAlign = s.align ?? "center";
    ctx.textBaseline = "middle";
    ctx.strokeStyle = "rgba(226, 213, 188, 0.96)";
    ctx.lineWidth = size * 0.34;
    ctx.fillStyle = isMajor ? "#110b06" : isMinor ? "#2b2016" : "#160f09";
    const lines = s.text.split("\n");
    const lh = size * 1.08;
    const startY = s.y - ((lines.length - 1) * lh) / 2;
    lines.forEach((line, i) => {
      const ly = startY + i * lh;
      ctx.strokeText(line, s.x, ly);
      ctx.fillText(line, s.x, ly);
    });
    ctx.restore();
  }

  // Pass 5: Unmistakable hand-inked crimson "You" position pin on top.
  for (const s of map.shapes) {
    if (s.kind !== "you") continue;
    ctx.save();
    // Soft crimson ink halo + surveyor crosshair ticks.
    ctx.fillStyle = "rgba(168, 40, 28, 0.16)";
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r * 2.1, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = "#a62b1e";
    ctx.lineWidth = s.r * 0.28;
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r * 1.65, 0, Math.PI * 2);
    ctx.stroke();

    // Fine cardinal ticks on the outer ring.
    const tickIn = s.r * 1.65;
    const tickOut = s.r * 2.35;
    ctx.lineWidth = s.r * 0.22;
    ctx.beginPath();
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2;
      ctx.moveTo(s.x + Math.cos(a) * tickIn, s.y + Math.sin(a) * tickIn);
      ctx.lineTo(s.x + Math.cos(a) * tickOut, s.y + Math.sin(a) * tickOut);
    }
    ctx.stroke();

    // Paper ring + vivid crimson core dot.
    ctx.strokeStyle = "#efe5cf";
    ctx.lineWidth = s.r * 0.65;
    ctx.fillStyle = "#ad291c";
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
}
