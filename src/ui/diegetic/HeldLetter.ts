import type { PaperCue } from "@/audio/PaperSounds";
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
import { fitTextureHeight, projectedHeightPx } from "./textureFit";
import { wrapText as wrapWords } from "./pageLayout";
import type { HandStyle } from "./handwriting";
import { inkLayer, paperFormation, paperTooth, soakInk, type InkSoak } from "./paperSurface";

/** Physical colonial correspondence sheet dimensions (metres, portrait). */
export const LETTER_SIZE = {
  width: 0.236,
  height: 0.304,
} as const;

export interface LetterPageData {
  label: string;
  title: string;
  text: string;
  /** Sheet number and count shown in the corner (0-based page). */
  page: number;
  total: number;
  /** This sheet carries on from the one before: no heading. */
  continued?: boolean;
  /** The text goes on overleaf: no sign-off here. */
  more?: boolean;
}

/** The letter is laid out in this logical canvas space, then scaled to the texture's size. */
const TEX_W = 1024;
const TEX_H = 1320;
const RAISE_SECONDS = 0.44;
/** Frames the sheet waits below the frame before rising (see update). */
const RAISE_DELAY_FRAMES = 4;
/** Finished faces kept: a two-sheet letter read twice, and one more. */
const FINISHED_SHEETS = 3;
const FLIP_DIP_SECONDS = 0.24;
const KHMER_RE = /[\u1780-\u17FF]/;

/** Letter layout, in the logical TEX_W x TEX_H canvas space. */
const PAD_X = 112;
const CONTENT_W = TEX_W - PAD_X * 2;
const TITLE_TOP = 178;
const TITLE_GAP = 44;
/** First body baseline on a sheet that continues a letter (no heading). */
const BODY_TOP_CONTINUED = 172;
/** Clear space kept below the last body line. */
const BODY_BOTTOM = 118;
const INK_BODY = "#1b120b";
const INK_TITLE = "#150d07";
/**
 * Body sizes. Below the minimum, handwriting stops reading on a 1080p screen:
 * a letter that does not fit carries on over another sheet instead.
 */
/** Yay Mey's hand: a dip pen, so the ink fades over a word or two until she dips again. */
const LETTER_HAND: HandStyle = { jitter: 1, weight: 1.25, dip: 0.24 };
/** Iron-gall ink on cotton rag: it drinks in unevenly and feathers a little. */
const LETTER_INK: InkSoak = { mottle: 0.24, feather: 0.1, haloColor: "rgba(56, 34, 18, 0.4)" };
/** The ink canvas, reused between paints. */
const letterInk: { ink?: HTMLCanvasElement } = {};

const BODY_SIZE = {
  en: { max: 43, min: 38, lineHeight: 1.36 },
  // Khmer stacks vowels above and consonants below the line: it needs the room.
  km: { max: 35, min: 32, lineHeight: 1.64 },
} as const;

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
  /** Heard as the letter is raised, lowered, and a sheet slid behind the rest (PaperSounds). */
  onPaper: ((cue: PaperCue) => void) | null = null;
  /** The render height while reading; the face is painted for it (see DynamicResolution). */
  readingHeight: (() => number) | null = null;
  private pointerTarget = { x: 0, y: 0 };
  private pointerTilt = { x: 0, y: 0 };
  private currentPage: LetterPageData | null = null;
  private pendingFontRepaint = false;
  /** The face needs painting: done once per frame, in update(), after it is fitted. */
  private paintPending = false;
  /** Frames left before the sheet starts to rise (see update). */
  private raiseDelay = 0;
  /** The last few finished faces (per sheet and size): reading again only copies one. */
  private readonly finished = new Map<string, HTMLCanvasElement | OffscreenCanvas>();
  /** Pixel height of the face texture, fitted to the sheet's size on screen. */
  private textureHeight = TEX_H;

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
    // Only a whisper of paper relief: stronger, its per-pixel fibre noise speckled the ink.
    this.frontMaterial.bumpTexture.level = 0.12;
    this.frontMaterial.metallic = 0;
    this.frontMaterial.roughness = 0.94;
    this.frontMaterial.emissiveColor.set(0.032, 0.028, 0.022);
    this.frontMaterial.sheen.isEnabled = true;
    this.frontMaterial.sheen.intensity = 0.06;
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

  /** Raised all the way and still in Sora's hands. */
  get isSettled(): boolean {
    return this.wantOpen && this.opening >= 1;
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
    if (!this.wantOpen) this.onPaper?.("letterRaise");
    else if (turningPage) this.onPaper?.("sheetTurn");
    this.wantOpen = true;
    if (turningPage) this.flipDip = 1;
    // Painted in update(), once the face is fitted to the reading resolution: painting here
    // would paint it twice when the size changes (each a fresh canvas and GPU texture).
    this.paintPending = true;
    // If handwriting web fonts are still settling, repaint once document.fonts is ready.
    if (
      typeof document !== "undefined" &&
      document.fonts &&
      document.fonts.status !== "loaded" &&
      !this.pendingFontRepaint
    ) {
      this.pendingFontRepaint = true;
      void document.fonts.ready.then(() => {
        this.pendingFontRepaint = false;
        if (!this.scene.isDisposed && this.currentPage) this.paintPending = true;
      });
    }
  }

  /** Sheets a page of text needs at a readable size (see splitLetterSheets). */
  paginate(title: string, text: string): string[] {
    return splitLetterSheets(title, text);
  }

  /** Lowers the sheet; `immediate` puts it away at once, unheard (after the loading warm-up). */
  hide(immediate = false): void {
    if (this.wantOpen && !immediate) this.onPaper?.("letterLower");
    this.wantOpen = false;
    this.raiseDelay = 0;
    this.pointerTarget.x = 0;
    this.pointerTarget.y = 0;
    if (immediate) {
      this.opening = 0;
      this.flipDip = 0;
      this.applyPose();
    }
  }

  update(dt: number): void {
    if (!this.wantOpen && this.opening <= 0) return;
    // The face (painted or copied) and the reading layer's first frames reach the GPU a
    // few frames later, and after a quiet spell that costs Chrome a frame or two (its
    // caches are purged): the sheet waits those frames below the frame, so the stall
    // never lands mid-raise.
    if (this.wantOpen && this.opening <= 0) {
      if (this.paintPending) {
        this.applyPose();
        this.paintCurrent();
        this.raiseDelay = RAISE_DELAY_FRAMES;
      }
      if (this.raiseDelay > 0) {
        this.raiseDelay--;
        return;
      }
    }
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
    if (this.paintPending) this.paintCurrent();
  }

  dispose(): void {
    this.root.dispose();
    this.frontTexture.dispose();
    this.normalTexture.dispose();
    this.frontMaterial.dispose();
    this.backMaterial.dispose();
  }

  /** Paints the current sheet's face, or copies it if it was finished before. */
  private paintCurrent(): void {
    this.paintPending = false;
    if (!this.currentPage) return;
    const ctx = this.frontTexture.getContext() as unknown as CanvasRenderingContext2D;
    const key = `${this.textureHeight}:${JSON.stringify(this.currentPage)}`;
    const done = this.finished.get(key);
    if (done) {
      this.finished.delete(key);
      this.finished.set(key, done);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.globalCompositeOperation = "copy";
      ctx.drawImage(done, 0, 0);
      ctx.restore();
      this.frontTexture.update();
      return;
    }
    const scale = this.textureHeight / TEX_H;
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    paintLetterCanvas(ctx, TEX_W, TEX_H, this.currentPage);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.frontTexture.update();
    // Kept only once the handwriting fonts are in (a fallback face is repainted, see show).
    if (document.fonts?.status === "loaded") {
      const copy = document.createElement("canvas");
      copy.width = ctx.canvas.width;
      copy.height = ctx.canvas.height;
      copy.getContext("2d")?.drawImage(ctx.canvas, 0, 0);
      if (this.finished.size >= FINISHED_SHEETS)
        this.finished.delete(this.finished.keys().next().value as string);
      this.finished.set(key, copy);
    }
  }

  /**
   * Paints the face at about the size the raised sheet covers on screen (see
   * textureFit): sampling then stays on the full-size image instead of a
   * blend with its half-size mipmap.
   */
  private fitTexture(readingZ: number, tanHalfFovY: number, renderHeight: number): void {
    const projected = projectedHeightPx(
      LETTER_SIZE.height,
      readingZ,
      POSE.raised.tilt,
      tanHalfFovY,
      renderHeight,
    );
    const height = fitTextureHeight(projected, this.textureHeight);
    if (height === this.textureHeight) return;
    this.textureHeight = height;
    this.frontTexture.scaleTo(Math.round((height * TEX_W) / TEX_H), height);
    this.paintPending = true;
  }

  /** Places the sheet, and re-fits the face texture while it is raised. */
  private applyPose(): void {
    const raise = smooth(this.opening);
    const engine = this.scene.getEngine();
    const rw = engine.getRenderWidth() || 1280;
    const rh = this.readingHeight?.() || engine.getRenderHeight() || 720;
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
    if (this.wantOpen && this.currentPage !== null) this.fitTexture(readingZ, halfTanY, rh);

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
    const laidRib = Math.sin(y * 1.15) * 3;
    for (let x = 0; x < w; x++) {
      const fiberX = (rand() - 0.5) * 6 + Math.sin(x * 0.22 + y * 0.07) * 3;
      const fiberY = (rand() - 0.5) * 6 + laidRib + dFold1 + dFold2;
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
  const pixelW = ctx.canvas.width;
  const pixelH = ctx.canvas.height;
  const pxPerMm = pixelH / (LETTER_SIZE.height * 1000);

  // 1-4. The sheet itself, before anything is written on it: painted once and kept.
  const key = `${data.label}:${data.title}:${data.page}:${pixelW}x${pixelH}`;
  let sheet = blankSheets.get(key);
  if (!sheet) {
    sheet = document.createElement("canvas");
    sheet.width = pixelW;
    sheet.height = pixelH;
    const sheetCtx = sheet.getContext("2d") as CanvasRenderingContext2D;
    sheetCtx.setTransform(ctx.getTransform());
    paintBlankSheet(
      sheetCtx,
      w,
      h,
      pxPerMm,
      seeded(`letter:${data.label}:${data.title}:${data.page}`),
    );
    if (blankSheets.size >= BLANK_SHEETS)
      blankSheets.delete(blankSheets.keys().next().value as string);
    blankSheets.set(key, sheet);
  }
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "copy";
  ctx.drawImage(sheet, 0, 0);
  ctx.restore();

  // 5. The writing, on its own layer, then soaked into the sheet and under its grain
  const inkCanvas = inkLayer(letterInk, pixelW, pixelH, LETTER_HAND);
  const ink = inkCanvas.getContext("2d") as CanvasRenderingContext2D;
  ink.setTransform(ctx.getTransform());
  writeLetter(ink, w, h, data, seeded(`ink:${data.label}:${data.title}:${data.page}`));
  soakInk(ctx, inkCanvas, pxPerMm, LETTER_INK);
  paperTooth(ctx, pixelW, pixelH, pxPerMm, 1.1);

  // 6. Soft aged edge burnish framing the sheet perimeter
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

/** Blank sheets kept (per letter, sheet and size): a few, so paging back and forth is free. */
const BLANK_SHEETS = 4;
const blankSheets = new Map<string, HTMLCanvasElement>();

/** The paper, its formation and fibres, foxing, stains and creases: no writing. */
function paintBlankSheet(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  pxPerMm: number,
  rand: () => number,
): void {
  // 1. Aged warm cotton-rag stationery base gradient
  const base = ctx.createRadialGradient(w * 0.5, h * 0.46, w * 0.08, w * 0.5, h * 0.5, h * 0.72);
  base.addColorStop(0, "#f2e9d5");
  base.addColorStop(0.58, "#eadcc0");
  base.addColorStop(0.88, "#d8c4a0");
  base.addColorStop(1, "#bea57e");
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, w, h);

  // 2. The pulp's cloudy formation, then loose cotton fibres (kept well under the ink)
  paperFormation(ctx, ctx.canvas.width, ctx.canvas.height, pxPerMm, "letter", 0.9);
  for (let i = 0; i < 900; i++) {
    const x = rand() * w;
    const y = rand() * h;
    const len = 3 + rand() * 14;
    const ang = (rand() - 0.5) * 0.6;
    ctx.strokeStyle =
      rand() < 0.55
        ? `rgba(112,86,56,${(0.018 + rand() * 0.03).toFixed(3)})`
        : `rgba(255,249,236,${(0.03 + rand() * 0.04).toFixed(3)})`;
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
    ctx.fillStyle = `rgba(128,88,48,${(0.025 + rand() * 0.045).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(fx, fy, fr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Organic multi-lobed monsoon humidity / tea watermark near upper-right & lower-left corners
  for (const [cx, cy, r, peak] of [
    [0.86, 0.1, 0.13, 0.05],
    [0.8, 0.15, 0.08, 0.035],
    [0.12, 0.9, 0.11, 0.045],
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

  // 4. Soft tri-fold creases (matching the 3D folds at v = 0.67 and v = 0.34), light enough
  // that a line of handwriting crossing one stays as dark as the rest.
  for (const fracY of [0.33, 0.66]) {
    const fy = Math.round(h * fracY);
    const crease = ctx.createLinearGradient(0, fy - 16, 0, fy + 18);
    crease.addColorStop(0, "rgba(74,52,32,0)");
    crease.addColorStop(0.44, "rgba(68,46,26,0.07)");
    crease.addColorStop(0.5, "rgba(56,38,20,0.11)");
    crease.addColorStop(0.56, "rgba(255,248,232,0.12)");
    crease.addColorStop(1, "rgba(255,248,232,0)");
    ctx.fillStyle = crease;
    ctx.fillRect(0, fy - 16, w, 34);
  }
}

/** Yay Mey's writing: the sheet label, heading, body, sign-off and a stray blot. */
function writeLetter(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  data: LetterPageData,
  rand: () => number,
): void {
  const layout = layoutLetter(ctx, data);
  const { handFont } = layout;

  // Top margin sender/source note + page numeral
  ctx.save();
  ctx.fillStyle = "rgba(70,48,30,0.9)";
  ctx.font = `400 27px ${handFont}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(data.label, PAD_X, 102);
  if (data.total > 1) {
    const counter = `${data.page + 1} / ${data.total}`;
    const cw = ctx.measureText(counter).width;
    ctx.fillText(counter, w - PAD_X - cw, 102);
  }
  ctx.restore();

  let cursorY = BODY_TOP_CONTINUED;
  if (layout.titleLines.length > 0) {
    // Expressive hand-dated letter heading (e.g. "Kampong Speu, the 3rd of the waning moon")
    ctx.font = `400 ${layout.titleSize}px ${handFont}`;
    cursorY = TITLE_TOP;
    for (const line of layout.titleLines) {
      drawInkLine(ctx, line, PAD_X, cursorY, {
        color: INK_TITLE,
        tilt: -0.008 + (rand() - 0.5) * 0.005,
        italicSkew: -0.05,
      });
      cursorY += layout.titleLineHeight;
    }

    // Delicate tapered fountain-pen flourish rule under the letter date/heading
    const ruleY = cursorY - 12;
    ctx.save();
    ctx.strokeStyle = "rgba(48,30,18,0.55)";
    ctx.lineWidth = 2.1;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(PAD_X - 4, ruleY);
    ctx.quadraticCurveTo(PAD_X + CONTENT_W * 0.42, ruleY - 5, PAD_X + CONTENT_W * 0.78, ruleY + 2);
    ctx.stroke();
    ctx.restore();
    cursorY += TITLE_GAP;
  }

  // Body paragraphs at a size that stays readable: long letters continue on another sheet.
  const { bodySize, lineHeight, paragraphGap } = layout;
  for (const para of layout.paragraphs) {
    if (para.isSignoff) {
      cursorY += Math.round(paragraphGap * 0.35);
      ctx.font = `400 ${Math.round(bodySize * 1.12)}px ${handFont}`;
    } else {
      ctx.font = `400 ${bodySize}px ${handFont}`;
    }
    for (let li = 0; li < para.lines.length; li++) {
      const line = para.lines[li];
      const signOffset = para.isSignoff ? Math.round(CONTENT_W * 0.08) : 0;
      const xJitter = (rand() - 0.5) * 2.4;
      const yJitter = (rand() - 0.5) * 1.4;
      drawInkLine(ctx, line, PAD_X + signOffset + xJitter, cursorY + yJitter, {
        color: para.isSignoff ? INK_TITLE : INK_BODY,
        tilt: (rand() - 0.5) * 0.007 + (para.isSignoff ? -0.014 : 0),
        italicSkew: para.isSignoff ? -0.09 : -0.04,
      });
      if (para.isSignoff && li === para.lines.length - 1) {
        // Gentle handwritten flourish stroke beneath grandmother's signature
        const sigW = ctx.measureText(line).width;
        const sx = PAD_X + signOffset + 6;
        const sy = cursorY + 12;
        ctx.save();
        ctx.strokeStyle = "rgba(30,18,10,0.6)";
        ctx.lineWidth = 2;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo(sx + sigW * 0.45, sy - 6, sx + sigW * 0.94, sy + 2);
        ctx.stroke();
        ctx.restore();
      }
      cursorY += lineHeight;
    }
    cursorY += paragraphGap;
  }

  if (data.more) {
    // A small turned-page mark: the letter goes on overleaf.
    ctx.save();
    ctx.font = `400 30px ${handFont}`;
    ctx.fillStyle = "rgba(48,30,18,0.82)";
    const mark = "...";
    ctx.fillText(mark, w - PAD_X - ctx.measureText(mark).width, h - BODY_BOTTOM + 34);
    ctx.restore();
  }

  // Tiny dried ink droplet near lower margin for tactile authenticity
  const blotX = w - PAD_X - 24 + (rand() - 0.5) * 30;
  const blotY = h - 118 + (rand() - 0.5) * 26;
  ctx.fillStyle = "rgba(34,22,14,0.42)";
  ctx.beginPath();
  ctx.arc(blotX, blotY, 3.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(blotX + 6.5, blotY - 3, 1.4, 0, Math.PI * 2);
  ctx.fill();
}

function drawInkLine(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  style: { color: string; tilt: number; italicSkew: number },
): void {
  ctx.save();
  ctx.translate(x, y);
  // Subtle natural wrist angle & italic slant of fountain-pen script
  ctx.transform(1, style.tilt, style.italicSkew, 1, 0, 0);
  ctx.fillStyle = style.color;
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

interface LetterLayout {
  handFont: string;
  titleLines: string[];
  titleSize: number;
  titleLineHeight: number;
  bodySize: number;
  lineHeight: number;
  paragraphGap: number;
  paragraphs: { lines: string[]; isSignoff: boolean }[];
  /** Whether the body fits on the sheet at `bodySize`. */
  fits: boolean;
}

/**
 * Lays out one sheet: the heading (unless the sheet continues a letter), then
 * the body at the largest size from BODY_SIZE that fits, never below its minimum.
 */
function layoutLetter(
  ctx: CanvasRenderingContext2D,
  data: Pick<LetterPageData, "title" | "text" | "continued" | "more">,
): LetterLayout {
  const isKhmer = KHMER_RE.test(data.title) || KHMER_RE.test(data.text);
  const handFont = isKhmer ? '"Freehand", cursive' : '"Patrick Hand", cursive';
  const sizes = isKhmer ? BODY_SIZE.km : BODY_SIZE.en;

  const titleSize = isKhmer ? 44 : 54;
  const titleLineHeight = Math.round(titleSize * 1.18);
  ctx.font = `400 ${titleSize}px ${handFont}`;
  const titleLines = data.continued ? [] : wrapText(ctx, data.title, CONTENT_W);
  const bodyTop = data.continued
    ? BODY_TOP_CONTINUED
    : TITLE_TOP + titleLines.length * titleLineHeight + TITLE_GAP;
  const availH = TEX_H - BODY_BOTTOM - bodyTop;

  const rawParagraphs = letterParagraphs(data.text);
  let layout: LetterLayout | null = null;
  for (let bodySize = sizes.max; bodySize >= sizes.min; bodySize -= 1) {
    ctx.font = `400 ${bodySize}px ${handFont}`;
    const lineHeight = Math.round(bodySize * sizes.lineHeight);
    const paragraphGap = Math.round(bodySize * 0.78);
    let totalH = 0;
    const paragraphs = rawParagraphs.map((p, pi) => {
      const lines = p.split("\n").flatMap((seg) => wrapText(ctx, seg.trim(), CONTENT_W));
      const isSignoff =
        !data.more &&
        rawParagraphs.length >= 3 &&
        pi === rawParagraphs.length - 1 &&
        lines.length <= 2 &&
        p.length <= 48;
      totalH += lines.length * lineHeight + (pi < rawParagraphs.length - 1 ? paragraphGap : 0);
      return { lines, isSignoff };
    });
    const fits = totalH <= availH;
    layout = {
      handFont,
      titleLines,
      titleSize,
      titleLineHeight,
      bodySize,
      lineHeight,
      paragraphGap,
      paragraphs,
      fits,
    };
    if (fits) break;
  }
  return layout as LetterLayout;
}

function letterParagraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

let measureContext: CanvasRenderingContext2D | null | undefined;

/**
 * Splits a letter's text over as many sheets as it needs at a readable size
 * (BODY_SIZE minimum). Returns the text of each sheet; one entry when it fits.
 */
export function splitLetterSheets(
  title: string,
  text: string,
  measure?: CanvasRenderingContext2D,
): string[] {
  if (!measure && measureContext === undefined) {
    measureContext =
      typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  }
  const ctx = measure ?? measureContext;
  if (!ctx || typeof ctx.measureText !== "function") return [text];
  const first = layoutLetter(ctx, { title, text });
  if (first.fits) return [text];

  // Pack the minimum-size lines greedily; a sheet break may fall inside a paragraph.
  const { lineHeight, paragraphGap, bodySize, handFont } = first;
  ctx.font = `400 ${bodySize}px ${handFont}`;
  const firstTop = TITLE_TOP + first.titleLines.length * first.titleLineHeight + TITLE_GAP;
  const room = (sheet: number) =>
    TEX_H - BODY_BOTTOM - (sheet === 0 ? firstTop : BODY_TOP_CONTINUED);

  const sheets: string[][] = [[]];
  let used = 0;
  let paragraph = "";
  const closeParagraph = () => {
    if (paragraph) sheets[sheets.length - 1].push(paragraph);
    paragraph = "";
  };
  for (const p of letterParagraphs(text)) {
    if (used > 0) used += paragraphGap;
    p.split("\n").forEach((raw, si) => {
      // Sheets take slices of the original text, so nothing is added at a break
      // (Khmer has no spaces between words to put back).
      const seg = raw.trim();
      const lines = wrapText(ctx, seg, CONTENT_W);
      const starts = lineStarts(seg, lines);
      let from = 0;
      const take = (to: number) => {
        const part = seg.slice(from, to).trim();
        if (part) paragraph += (paragraph && from === 0 && si > 0 ? "\n" : "") + part;
        from = to;
      };
      lines.forEach((_, li) => {
        if (used > 0 && used + lineHeight > room(sheets.length - 1)) {
          take(starts[li]);
          closeParagraph();
          sheets.push([]);
          used = 0;
        }
        used += lineHeight;
      });
      take(seg.length);
    });
    closeParagraph();
  }
  return sheets.filter((s) => s.length > 0).map((s) => s.join("\n\n"));
}

/** Where each wrapped line begins in `text`. */
function lineStarts(text: string, lines: readonly string[]): number[] {
  let cursor = 0;
  return lines.map((line) => {
    const at = text.indexOf(line, cursor);
    const start = at < 0 ? cursor : at;
    cursor = start + line.length;
    return start;
  });
}

/** Wraps one line of the letter, breaking between Khmer words too (see pageLayout). */
function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  if (!text) return [];
  return wrapWords(text, maxWidth, "body", (s) => ctx.measureText(s).width).filter(Boolean);
}
