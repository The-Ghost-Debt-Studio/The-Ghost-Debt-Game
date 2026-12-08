import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { Scene } from "@babylonjs/core/scene";
import { seeded } from "./drawings";

/** Physical colonial correspondence sheet dimensions (metres, portrait). */
export const LETTER_SIZE = {
  width: 0.236,
  height: 0.304,
} as const;

export interface LetterPageData {
  label: string;
  title: string;
  text: string;
  page: number;
  total: number;
}

const TEX_W = 1024;
const TEX_H = 1320;
const RAISE_SECONDS = 0.44;
const FLIP_DIP_SECONDS = 0.24;
const KHMER_RE = /[\u1780-\u17FF]/;

const POSE = {
  lowered: { y: -0.44, z: 0.34, tilt: 0.92 },
  raised: { y: 0.012, z: 0.335, tilt: 0.11 },
};

const smooth = (x: number): number => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

/**
 * Computes the subtle 3D surface height (local +Y, facing the camera) of a
 * tri-folded, hand-held 1930s cotton-rag letter sheet.
 * `u` runs 0..1 left-to-right, `v` runs 0..1 bottom-to-top.
 */
export function letterReliefY(u: number, v: number): number {
  const nx = u * 2 - 1; // -1..1
  const ny = v * 2 - 1; // -1..1
  // Gentle natural sag/arch as Sora holds the sheet by its lower-left and lower-right edges
  const arch = 0.0042 * (1 - nx * nx * 0.72) - 0.0024 * ny * ny;
  // Two horizontal tri-fold creases (at v = 0.34 and v = 0.67) softened from being unfolded
  const foldLow = Math.exp(-Math.pow((v - 0.34) / 0.032, 2)) * 0.0024;
  const foldHigh = Math.exp(-Math.pow((v - 0.67) / 0.032, 2)) * -0.0021;
  // Subtle organic thumb-corner curl near outer edges & soft paper ripple
  const edgeCurl = -0.0014 * Math.pow(Math.abs(nx), 3) * (0.5 + 0.5 * Math.cos(ny * 2.2));
  const ripple = 0.00055 * Math.sin(u * 7.5 + v * 4.2) * Math.cos(v * 5.8 - u * 2.4);
  return arch + foldLow + foldHigh + edgeCurl + ripple;
}

/**
 * Diegetic 3D handheld handwritten letter carried in Sora's two 3D hands.
 * Replaces flat modal popups for letters, notes, and journal pages with an aged,
 * tri-folded colonial paper sheet rendered on foreground renderingGroupId = 1.
 */
export class HeldLetter {
  readonly root: TransformNode;
  readonly meshes: Mesh[] = [];

  private readonly frontTexture: DynamicTexture;
  private readonly normalTexture: DynamicTexture;
  private readonly frontMaterial: PBRMaterial;
  private readonly backMaterial: PBRMaterial;
  private wantOpen = false;
  private opening = 0;
  private age = 0;
  private flipDip = 0;
  private pointerTarget = { x: 0, y: 0 };
  private pointerTilt = { x: 0, y: 0 };
  private currentPage: LetterPageData | null = null;
  private pendingFontRepaint = false;

  constructor(
    private readonly scene: Scene,
    camera: Camera,
  ) {
    this.root = new TransformNode("held_letter", scene);
    this.root.parent = camera;

    this.frontTexture = new DynamicTexture(
      "T_held_letter_face",
      { width: TEX_W, height: TEX_H },
      scene,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    this.frontTexture.anisotropicFilteringLevel = 16;
    this.frontTexture.wrapU = Texture.CLAMP_ADDRESSMODE;
    this.frontTexture.wrapV = Texture.CLAMP_ADDRESSMODE;

    this.normalTexture = buildPaperNormalTexture(scene);

    this.frontMaterial = new PBRMaterial("M_held_letter_front", scene);
    this.frontMaterial.albedoColor = Color3.White();
    this.frontMaterial.albedoTexture = this.frontTexture;
    this.frontMaterial.bumpTexture = this.normalTexture;
    this.frontMaterial.bumpTexture.level = 0.42;
    this.frontMaterial.metallic = 0;
    this.frontMaterial.roughness = 0.94;
    this.frontMaterial.emissiveColor.set(0.032, 0.028, 0.022);
    this.frontMaterial.sheen.isEnabled = true;
    this.frontMaterial.sheen.intensity = 0.14;
    this.frontMaterial.sheen.roughness = 0.84;
    this.frontMaterial.sheen.color.set(0.95, 0.9, 0.8);
    this.frontMaterial.maxSimultaneousLights = 4;
    this.frontMaterial.backFaceCulling = true;

    this.backMaterial = new PBRMaterial("M_held_letter_back", scene);
    this.backMaterial.albedoColor = Color3.FromHexString("#cfc0a2");
    this.backMaterial.bumpTexture = this.normalTexture;
    this.backMaterial.bumpTexture.level = 0.35;
    this.backMaterial.metallic = 0;
    this.backMaterial.roughness = 0.96;
    this.backMaterial.maxSimultaneousLights = 4;
    this.backMaterial.backFaceCulling = true;

    const frontMesh = buildSheetMesh(scene, "held_letter_front", false);
    frontMesh.material = this.frontMaterial;
    frontMesh.parent = this.root;

    const backMesh = buildSheetMesh(scene, "held_letter_back", true);
    backMesh.material = this.backMaterial;
    backMesh.parent = this.root;

    this.meshes.push(frontMesh, backMesh);
    for (const mesh of this.meshes) {
      mesh.isPickable = false;
      mesh.renderingGroupId = 1;
      mesh.alwaysSelectAsActiveMesh = true;
    }

    this.applyPose();
  }

  get isVisible(): boolean {
    return this.wantOpen || this.opening > 0;
  }

  get isRaised(): boolean {
    return this.wantOpen;
  }

  /** Subtle damped reading-angle parallax (-1..1 normalized viewport cursor coords). */
  setPointerTilt(nx: number, ny: number): void {
    this.pointerTarget.x = Math.max(-1, Math.min(1, nx));
    this.pointerTarget.y = Math.max(-1, Math.min(1, ny));
  }

  show(data: LetterPageData): void {
    const turningPage =
      this.wantOpen &&
      this.currentPage !== null &&
      (this.currentPage.page !== data.page || this.currentPage.title !== data.title);
    this.currentPage = data;
    this.wantOpen = true;
    if (turningPage) this.flipDip = 1;
    this.paintCurrent();
    this.applyPose();
    // If handwriting web fonts are still settling, repaint once document.fonts is ready.
    if (typeof document !== "undefined" && document.fonts && !this.pendingFontRepaint) {
      this.pendingFontRepaint = true;
      void document.fonts.ready.then(() => {
        this.pendingFontRepaint = false;
        if (!this.scene.isDisposed && this.currentPage) this.paintCurrent();
      });
    }
  }

  hide(): void {
    this.wantOpen = false;
    this.pointerTarget.x = 0;
    this.pointerTarget.y = 0;
  }

  update(dt: number): void {
    if (!this.wantOpen && this.opening <= 0) return;
    this.age += dt;
    const step = dt / RAISE_SECONDS;
    if (this.wantOpen) this.opening = Math.min(1, this.opening + step);
    else this.opening = Math.max(0, this.opening - step * 1.35);

    if (this.flipDip > 0) {
      this.flipDip = Math.max(0, this.flipDip - dt / FLIP_DIP_SECONDS);
    }

    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 8);
    this.pointerTilt.x += (this.pointerTarget.x - this.pointerTilt.x) * k;
    this.pointerTilt.y += (this.pointerTarget.y - this.pointerTilt.y) * k;

    this.applyPose();
  }

  dispose(): void {
    this.root.dispose();
    this.frontTexture.dispose();
    this.normalTexture.dispose();
    this.frontMaterial.dispose();
    this.backMaterial.dispose();
  }

  private paintCurrent(): void {
    if (!this.currentPage) return;
    const ctx = this.frontTexture.getContext() as unknown as CanvasRenderingContext2D;
    paintLetterCanvas(ctx, TEX_W, TEX_H, this.currentPage);
    this.frontTexture.update();
  }

  private applyPose(): void {
    const raise = smooth(this.opening);
    const engine = this.scene.getEngine();
    const rw = engine.getRenderWidth() || 1280;
    const rh = engine.getRenderHeight() || 720;
    const aspect = rw / rh;
    const camera = this.scene.activeCamera;
    const fov = camera?.fov ?? 1.309;
    const halfTanY = camera?.fovMode === 1 ? Math.tan(fov / 2) / aspect : Math.tan(fov / 2);
    const halfTanX = halfTanY * aspect;

    // Fit portrait sheet cleanly into ~77% of vertical viewport (above the bottom control bar)
    // and ensure both side-gripping hands remain comfortably framed on narrower screens.
    const zForHeight = (LETTER_SIZE.height * 0.5) / (halfTanY * 0.77);
    const zForWidth = (LETTER_SIZE.width * 0.5 + 0.085) / (halfTanX * 0.9);
    const readingZ = Math.max(0.28, Math.min(0.62, Math.max(zForHeight, zForWidth)));

    const dip = Math.sin(this.flipDip * Math.PI);
    const breathY = Math.sin(this.age * 1.45) * 0.0018 * raise;
    const breathRoll = Math.cos(this.age * 0.95) * 0.0045 * raise;

    const y = POSE.lowered.y + (POSE.raised.y - POSE.lowered.y) * raise + breathY - dip * 0.016;
    const z = POSE.lowered.z + (readingZ - POSE.lowered.z) * raise + dip * 0.012;
    const tilt = POSE.lowered.tilt + (POSE.raised.tilt - POSE.lowered.tilt) * raise;

    const inspectPitch = this.pointerTilt.y * 0.032 * raise;
    const inspectYaw = -this.pointerTilt.x * 0.042 * raise;

    this.root.position.set(-this.pointerTilt.x * 0.004 * raise, y, z);
    // Local +Y faces the eye; local +Z points to the top edge of the sheet (matches BookModel).
    this.root.rotation.set(
      -Math.PI / 2 + tilt + inspectPitch + dip * 0.06,
      -0.018 * raise + inspectYaw,
      0.016 * raise + breathRoll - this.pointerTilt.x * 0.012 * raise,
    );
    this.root.setEnabled(this.opening > 0.001);
  }
}

function buildSheetMesh(scene: Scene, name: string, isBack: boolean): Mesh {
  const cols = 28;
  const rows = 38;
  const halfW = LETTER_SIZE.width / 2;
  const halfH = LETTER_SIZE.height / 2;
  const thicknessOffset = isBack ? -0.00055 : 0;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const rand = seeded("held-letter-deckle-v1");

  // Subtle organic hand-worn paper deckle along outer edges (~0.45 mm max)
  const leftJitter = Array.from({ length: rows + 1 }, () => (rand() - 0.5) * 0.0007);
  const rightJitter = Array.from({ length: rows + 1 }, () => (rand() - 0.5) * 0.0007);
  const topJitter = Array.from({ length: cols + 1 }, () => (rand() - 0.5) * 0.00065);
  const botJitter = Array.from({ length: cols + 1 }, () => (rand() - 0.5) * 0.00065);

  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      let x = (u - 0.5) * LETTER_SIZE.width;
      let z = (v - 0.5) * LETTER_SIZE.height;
      if (c === 0) x += leftJitter[r];
      if (c === cols) x += rightJitter[r];
      if (r === 0) z += botJitter[c];
      if (r === rows) z += topJitter[c];
      // Gently worn rounded corners (~3 mm bevel at extreme corner vertices)
      const cornerX = Math.max(0, Math.abs(x) - (halfW - 0.003));
      const cornerZ = Math.max(0, Math.abs(z) - (halfH - 0.003));
      if (cornerX > 0 && cornerZ > 0) {
        const pull = 0.35;
        x -= Math.sign(x) * cornerZ * pull;
        z -= Math.sign(z) * cornerX * pull;
      }
      const y = letterReliefY(u, v) + thicknessOffset;
      positions.push(x, y, z);
      uvs.push(isBack ? 1 - u : u, v);
    }
  }

  const stride = cols + 1;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const b = a + 1;
      const d = a + stride;
      const e = d + 1;
      if (!isBack) {
        indices.push(a, b, d, d, b, e);
      } else {
        indices.push(a, d, b, d, e, b);
      }
    }
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  data.uvs = uvs;
  data.applyToMesh(mesh);
  return mesh;
}

/** Procedural cotton-rag laid paper & horizontal tri-fold crease normal map. */
function buildPaperNormalTexture(scene: Scene): DynamicTexture {
  const w = 512;
  const h = 660;
  const tex = new DynamicTexture(
    "T_held_letter_normal",
    { width: w, height: h },
    scene,
    true,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const img = ctx.createImageData(w, h);
  const rand = seeded("held-letter-paper-normal-v1");

  for (let y = 0; y < h; y++) {
    // Remember DynamicTexture flips Y: canvas y = 0 is top (v = 1), y = h is bottom (v = 0).
    const v = 1 - y / h;
    // Tri-fold crease slope in Y (derivative of Gaussian ridges at v = 0.34 and v = 0.67)
    const dFold1 = -((v - 0.34) / 0.018) * Math.exp(-Math.pow((v - 0.34) / 0.018, 2)) * 42;
    const dFold2 = ((v - 0.67) / 0.018) * Math.exp(-Math.pow((v - 0.67) / 0.018, 2)) * 38;
    const laidRib = Math.sin(y * 1.15) * 6;
    for (let x = 0; x < w; x++) {
      const fiberX = (rand() - 0.5) * 14 + Math.sin(x * 0.22 + y * 0.07) * 5;
      const fiberY = (rand() - 0.5) * 14 + laidRib + dFold1 + dFold2;
      const idx = (y * w + x) * 4;
      img.data[idx] = Math.min(255, Math.max(0, Math.round(128 + fiberX)));
      img.data[idx + 1] = Math.min(255, Math.max(0, Math.round(128 + fiberY)));
      img.data[idx + 2] = 246;
      img.data[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  tex.update();
  return tex;
}

/** Paints a detailed, aged 1930s handwritten letter onto the 2D canvas texture. */
export function paintLetterCanvas(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  data: LetterPageData,
): void {
  const rand = seeded(`letter:${data.label}:${data.title}:${data.page}`);

  // 1. Aged warm cotton-rag stationery base gradient
  const base = ctx.createRadialGradient(w * 0.5, h * 0.46, w * 0.08, w * 0.5, h * 0.5, h * 0.72);
  base.addColorStop(0, "#ede2cb");
  base.addColorStop(0.58, "#e3d3b6");
  base.addColorStop(0.88, "#d2be9a");
  base.addColorStop(1, "#bea57e");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // 2. Subtle horizontal laid-paper watermark ribs & cotton-rag micro-fibers
  for (let y = 0; y < h; y += 5) {
    ctx.fillStyle = y % 10 === 0 ? "rgba(255,248,232,0.12)" : "rgba(116,92,62,0.045)";
    ctx.fillRect(0, y, w, 1.5);
  }
  for (let i = 0; i < 1600; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 3 + rand() * 14;
    const ang = (rand() - 0.5) * 0.6;
    ctx.strokeStyle =
      rand() < 0.55
        ? `rgba(112,86,56,${(0.03 + rand() * 0.055).toFixed(3)})`
        : `rgba(255,249,236,${(0.04 + rand() * 0.06).toFixed(3)})`;
    ctx.lineWidth = 0.7 + rand() * 0.8;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }

  // 3. Soft foxing specks, monsoon humidity blotches, and gentle corner aging
  for (let i = 0; i < 95; i++) {
    const fx = rand() * w;
    const fy = rand() * h;
    const fr = 1.2 + rand() * 4.5;
    ctx.fillStyle = `rgba(128,88,48,${(0.035 + rand() * 0.075).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(fx, fy, fr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Organic multi-lobed monsoon humidity / tea watermark near upper-right & lower-left corners
  for (const [cx, cy, r, peak] of [
    [0.83, 0.13, 0.14, 0.075],
    [0.77, 0.18, 0.09, 0.055],
    [0.14, 0.87, 0.12, 0.06],
  ]) {
    const sx = w * (cx + (rand() - 0.5) * 0.03);
    const sy = h * (cy + (rand() - 0.5) * 0.025);
    const sr = w * r;
    const stain = ctx.createRadialGradient(sx, sy, sr * 0.1, sx, sy, sr);
    stain.addColorStop(0, `rgba(138,100,56,${(peak * 0.35).toFixed(3)})`);
    stain.addColorStop(0.7, `rgba(126,88,46,${(peak * 0.8).toFixed(3)})`);
    stain.addColorStop(0.92, `rgba(112,74,38,${peak.toFixed(3)})`);
    stain.addColorStop(1, "rgba(112,74,38,0)");
    ctx.fillStyle = stain;
    ctx.beginPath();
    ctx.arc(sx, sy, sr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Gentle worn thumb handling darkening on the lower-left and lower-right margins
  for (const sx of [0.05, 0.95]) {
    const thumb = ctx.createRadialGradient(w * sx, h * 0.7, 12, w * sx, h * 0.7, w * 0.16);
    thumb.addColorStop(0, "rgba(110,82,52,0.14)");
    thumb.addColorStop(1, "rgba(110,82,52,0)");
    ctx.fillStyle = thumb;
    ctx.fillRect(0, h * 0.5, w, h * 0.4);
  }

  // 4. Subtle ghosted reverse-side ink bleed-through strokes
  ctx.save();
  ctx.globalAlpha = 0.032;
  ctx.strokeStyle = "#3a281c";
  ctx.lineWidth = 2.2;
  for (let row = 0; row < 12; row++) {
    const gy = h * (0.24 + row * 0.054);
    const gx0 = w * (0.16 + rand() * 0.08);
    const gx1 = w * (0.64 + rand() * 0.18);
    ctx.beginPath();
    ctx.moveTo(gx0, gy);
    for (let x = gx0; x < gx1; x += 26) {
      ctx.lineTo(x, gy + Math.sin(x * 0.14 + row) * 3.5);
    }
    ctx.stroke();
  }
  ctx.restore();

  // 5. Delicate vintage stationery frame & faint sepia correspondence rules
  const padX = 112;
  const contentW = w - padX * 2;
  ctx.strokeStyle = "rgba(118,90,60,0.22)";
  ctx.lineWidth = 1.6;
  ctx.strokeRect(42, 42, w - 84, h - 84);
  ctx.strokeStyle = "rgba(118,90,60,0.11)";
  ctx.lineWidth = 1;
  ctx.strokeRect(50, 50, w - 100, h - 100);

  // Subtle hand-ruled writing lines across the letter body area
  ctx.strokeStyle = "rgba(112,88,62,0.11)";
  ctx.lineWidth = 1.1;
  for (let ly = 335; ly <= h - 135; ly += 48) {
    ctx.beginPath();
    ctx.moveTo(padX - 16, ly);
    ctx.lineTo(w - padX + 16, ly + (rand() - 0.5) * 1.4);
    ctx.stroke();
  }

  // 6. Crisp tri-fold letter crease shadows & highlights (matching 3D folds at v = 0.67 and v = 0.34)
  for (const fracY of [0.33, 0.66]) {
    const fy = Math.round(h * fracY);
    const crease = ctx.createLinearGradient(0, fy - 24, 0, fy + 26);
    crease.addColorStop(0, "rgba(74,52,32,0)");
    crease.addColorStop(0.42, "rgba(68,46,26,0.16)");
    crease.addColorStop(0.5, "rgba(56,38,20,0.24)");
    crease.addColorStop(0.56, "rgba(255,248,232,0.24)");
    crease.addColorStop(1, "rgba(255,248,232,0)");
    ctx.fillStyle = crease;
    ctx.fillRect(0, fy - 24, w, 50);
  }

  // 7. Handwritten Typography (Patrick Hand for English, Freehand for Khmer)
  const isKhmer = KHMER_RE.test(data.title) || KHMER_RE.test(data.text);
  const handFont = isKhmer ? '"Freehand", cursive' : '"Patrick Hand", cursive';

  // Top margin sender/source note + page numeral
  ctx.save();
  ctx.fillStyle = "rgba(88,62,40,0.78)";
  ctx.font = `400 25px ${handFont}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(data.label, padX, 102);
  if (data.total > 1) {
    const counter = `${data.page + 1} / ${data.total}`;
    const cw = ctx.measureText(counter).width;
    ctx.fillText(counter, w - padX - cw, 102);
  }
  ctx.restore();

  // Expressive hand-dated letter heading (e.g. "Kampong Speu, the 3rd of the waning moon")
  const titleSize = isKhmer ? 44 : 54;
  const titleLH = Math.round(titleSize * 1.18);
  ctx.font = `400 ${titleSize}px ${handFont}`;
  const titleLines = wrapText(ctx, data.title, contentW);
  let cursorY = 178;
  for (let i = 0; i < titleLines.length; i++) {
    drawInkLine(ctx, titleLines[i], padX, cursorY, rand, {
      color: "#22160f",
      tilt: -0.008 + (rand() - 0.5) * 0.005,
      italicSkew: -0.06,
      alpha: 0.95,
    });
    cursorY += titleLH;
  }

  // Delicate tapered fountain-pen flourish rule under the letter date/heading
  const ruleY = cursorY - 12;
  ctx.save();
  ctx.strokeStyle = "rgba(56,36,22,0.48)";
  ctx.lineWidth = 2.1;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(padX - 4, ruleY);
  ctx.quadraticCurveTo(padX + contentW * 0.42, ruleY - 5, padX + contentW * 0.78, ruleY + 2);
  ctx.stroke();
  ctx.restore();
  cursorY += 44;

  // Body paragraphs — auto-scale font cleanly so both short letters & long journals fit with zero clipping
  const rawParagraphs = data.text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const availH = h - 118 - cursorY;

  let bodySize = isKhmer ? 35 : 43;
  let wrapped: { lines: string[]; isSignoff: boolean }[] = [];
  for (; bodySize >= 22; bodySize -= 2) {
    ctx.font = `400 ${bodySize}px ${handFont}`;
    const lh = Math.round(bodySize * (isKhmer ? 1.44 : 1.36));
    const paraGap = Math.round(bodySize * 0.78);
    let totalH = 0;
    const trial: { lines: string[]; isSignoff: boolean }[] = [];
    for (let pi = 0; pi < rawParagraphs.length; pi++) {
      const p = rawParagraphs[pi];
      const subLines = p.split("\n").flatMap((seg) => wrapText(ctx, seg.trim(), contentW));
      const isSignoff =
        rawParagraphs.length >= 3 &&
        pi === rawParagraphs.length - 1 &&
        subLines.length <= 2 &&
        p.length <= 48;
      trial.push({ lines: subLines, isSignoff });
      totalH += subLines.length * lh + (pi < rawParagraphs.length - 1 ? paraGap : 0);
    }
    wrapped = trial;
    if (totalH <= availH) break;
  }

  const lineH = Math.round(bodySize * (isKhmer ? 1.44 : 1.36));
  const paraGap = Math.round(bodySize * 0.78);

  for (let pi = 0; pi < wrapped.length; pi++) {
    const para = wrapped[pi];
    if (para.isSignoff) {
      cursorY += Math.round(paraGap * 0.35);
      ctx.font = `400 ${Math.round(bodySize * 1.12)}px ${handFont}`;
    } else {
      ctx.font = `400 ${bodySize}px ${handFont}`;
    }
    for (let li = 0; li < para.lines.length; li++) {
      const line = para.lines[li];
      const signOffset = para.isSignoff ? Math.round(contentW * 0.08) : 0;
      const xJitter = (rand() - 0.5) * 3.2;
      const yJitter = (rand() - 0.5) * 1.8;
      drawInkLine(ctx, line, padX + signOffset + xJitter, cursorY + yJitter, rand, {
        color: para.isSignoff ? "#1f140d" : "#281c14",
        tilt: (rand() - 0.5) * 0.0085 + (para.isSignoff ? -0.014 : 0),
        italicSkew: para.isSignoff ? -0.09 : -0.045,
        alpha: 0.88 + rand() * 0.09,
      });
      if (para.isSignoff && li === para.lines.length - 1) {
        // Gentle handwritten flourish stroke beneath grandmother's signature
        const sigW = ctx.measureText(line).width;
        const sx = padX + signOffset + 6;
        const sy = cursorY + 12;
        ctx.save();
        ctx.strokeStyle = "rgba(38,24,15,0.52)";
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + sigW * 0.45, sy - 6, sx + sigW * 0.94, sy + 2);
        ctx.stroke();
        ctx.restore();
      }
      cursorY += lineH;
    }
    cursorY += paraGap;
  }

  // 8. Tiny dried fountain-pen ink droplet near lower margin for tactile authenticity
  const blotX = w - padX - 24 + (rand() - 0.5) * 30;
  const blotY = h - 118 + (rand() - 0.5) * 26;
  ctx.fillStyle = "rgba(34,22,14,0.42)";
  ctx.beginPath();
  ctx.arc(blotX, blotY, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(blotX + 6.5, blotY - 3, 1.4, 0, Math.PI * 2);
  ctx.fill();

  // 9. Soft aged edge burnish framing the sheet perimeter
  const edge = ctx.createLinearGradient(0, 0, 0, h);
  edge.addColorStop(0, "rgba(82,58,34,0.22)");
  edge.addColorStop(0.045, "rgba(82,58,34,0)");
  edge.addColorStop(0.955, "rgba(82,58,34,0)");
  edge.addColorStop(1, "rgba(82,58,34,0.26)");
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, w, h);

  const sideEdge = ctx.createLinearGradient(0, 0, w, 0);
  sideEdge.addColorStop(0, "rgba(82,58,34,0.22)");
  sideEdge.addColorStop(0.05, "rgba(82,58,34,0)");
  sideEdge.addColorStop(0.95, "rgba(82,58,34,0)");
  sideEdge.addColorStop(1, "rgba(82,58,34,0.22)");
  ctx.fillStyle = sideEdge;
  ctx.fillRect(0, 0, w, h);
}

function drawInkLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  rand: () => number,
  style: { color: string; tilt: number; italicSkew: number; alpha: number },
): void {
  ctx.save();
  ctx.translate(x, y);
  // Subtle natural wrist angle & italic slant of fountain-pen script
  ctx.transform(1, style.tilt, style.italicSkew, 1, 0, 0);
  ctx.globalAlpha = style.alpha;
  ctx.fillStyle = style.color;
  ctx.fillText(text, 0, 0);
  // Faint second pass offset by 0.6 px mimics organic fountain-pen ink absorption into paper fibers
  ctx.globalAlpha = style.alpha * (0.14 + rand() * 0.08);
  ctx.fillText(text, 0.65, 0.45);
  ctx.restore();
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  if (!text) return [];
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);
  return lines;
}
