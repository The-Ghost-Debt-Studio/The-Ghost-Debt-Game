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
import {
  LETTER_ART,
  LETTER_PAPERS,
  LETTER_PAPER_IDS,
  letterPaperUrl,
  type LetterArtId,
  type LetterPaper,
  type LetterPaperId,
} from "@/shared/letterPapers";
import { artImage, loadPaper, paperImage, paperReady } from "./paperStock";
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
  /** The sheet it is written on; a plain folded one without. */
  paper?: LetterPaperId;
  /** A sketch under the writing, where there is room for it. */
  art?: LetterArtId;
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
const KHMER_LETTERS_RE = /[\u1780-\u17FF]/g;
const LATIN_LETTERS_RE = /[A-Za-z]/g;

/**
 * Whether a letter is written in Khmer. An English letter may quote a Khmer name or a single
 * character («ច»): that must not turn the whole page into the Khmer face and its sizes.
 */
export function isKhmerLetter(title: string, text: string): boolean {
  const all = `${title}\n${text}`;
  return (all.match(KHMER_LETTERS_RE)?.length ?? 0) > (all.match(LATIN_LETTERS_RE)?.length ?? 0);
}

/** Each script in its own clear face, whichever language the letter is in. */
const LETTER_FONT = {
  en: '"Patrick Hand", "Letter Khmer", cursive',
  km: '"Letter Khmer", "Patrick Hand", cursive',
} as const;

/** Letter layout, in the logical TEX_W x TEX_H canvas space. */
const PAD_X = 112;
const CONTENT_W = TEX_W - PAD_X * 2;
const TITLE_TOP = 178;
const TITLE_GAP = 44;
/** First body baseline on a sheet that continues a letter (no heading). */
const BODY_TOP_CONTINUED = 172;
/** Baseline of the sender's note at the head of the sheet. */
const LABEL_TOP = 102;
/** Space over a sketch, the smallest it is drawn, and how far writing shrinks to fit it. */
const ART_GAP = 48;
const ART_MIN_SCALE = 0.66;
const ART_SHRINK = 5;
/** How far writing on ruled paper shrinks before it gives up the line between paragraphs. */
const RULED_SHRINK = 6;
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
  en: { max: 52, min: 40, lineHeight: 1.36 },
  // Khmer stacks vowels above and consonants below the line: it needs the room.
  km: { max: 46, min: 38, lineHeight: 1.6 },
} as const;

const POSE = {
  lowered: { y: -0.44, z: 0.34, tilt: 0.92 },
  raised: { y: 0.012, z: 0.335, tilt: 0.11 },
};

const smooth = (x: number): number => {
  const c = Math.min(1, Math.max(0, x));
  return c * c * (3 - 2 * c);
};

const TRIFOLD: LetterPaper = { folds: { y: [0.33, 0.66] } };

/**
 * Computes the subtle 3D surface height (local +Y, facing the camera) of a
 * hand-held 1930s letter sheet, creased where its paper was folded.
 * `u` runs 0..1 left-to-right, `v` runs 0..1 bottom-to-top.
 */
export function letterReliefY(u: number, v: number, paper: LetterPaper = TRIFOLD): number {
  const nx = u * 2 - 1; // -1..1
  const ny = v * 2 - 1; // -1..1
  // Gentle natural sag/arch as Sora holds the sheet by its lower-left and lower-right edges
  const arch = 0.0042 * (1 - nx * nx * 0.72) - 0.0024 * ny * ny;
  // Creases, softened from being unfolded: each turns the other way from the one before.
  let folds = 0;
  (paper.folds?.y ?? []).forEach((at, k) => {
    folds += Math.exp(-Math.pow((1 - v - at) / 0.032, 2)) * (k % 2 ? 0.0024 : -0.0021);
  });
  for (const at of paper.folds?.x ?? []) folds += Math.exp(-Math.pow((u - at) / 0.04, 2)) * -0.0016;
  // Subtle organic thumb-corner curl near outer edges & soft paper ripple
  const edgeCurl = -0.0014 * Math.pow(Math.abs(nx), 3) * (0.5 + 0.5 * Math.cos(ny * 2.2));
  const ripple = 0.00055 * Math.sin(u * 7.5 + v * 4.2) * Math.cos(v * 5.8 - u * 2.4);
  // A bound page dips into the fold of the book.
  const spine = paper.bound ? -0.004 * Math.exp(-u / 0.05) : 0;
  return arch + folds + edgeCurl + ripple + spine;
}

/**
 * Diegetic 3D handheld handwritten letter carried in Sora's two 3D hands.
 * Replaces flat modal popups for letters, notes, and journal pages with the very sheet
 * she picked up (see letterPapers), rendered on foreground renderingGroupId = 1.
 */
export class HeldLetter {
  readonly root: TransformNode;
  readonly meshes: Mesh[] = [];

  private readonly frontTexture: DynamicTexture;
  private readonly normalTexture: DynamicTexture;
  private readonly frontMaterial: PBRMaterial;
  private readonly backMaterial: PBRMaterial;
  private readonly underMaterial: PBRMaterial;
  private readonly frontMesh: Mesh;
  private readonly backMesh: Mesh;
  /** The pages beneath, of a letter that is a book. */
  private readonly underPages: Mesh[] = [];
  /** Surface maps of the papers shown so far. */
  private readonly paperNormals = new Map<LetterPaperId, Texture>();
  private paper: LetterPaperId | undefined;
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

    this.frontTexture.hasAlpha = true;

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
    // Torn and burnt papers are cut out along their edge.
    this.frontMaterial.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
    this.frontMaterial.useAlphaFromAlbedoTexture = true;
    this.frontMaterial.alphaCutOff = 0.5;

    this.backMaterial = new PBRMaterial("M_held_letter_back", scene);
    this.backMaterial.albedoColor = Color3.FromHexString("#cfc0a2");
    this.backMaterial.bumpTexture = this.normalTexture;
    this.backMaterial.bumpTexture.level = 0.35;
    this.backMaterial.metallic = 0;
    this.backMaterial.roughness = 0.96;
    this.backMaterial.maxSimultaneousLights = 4;
    this.backMaterial.backFaceCulling = true;

    this.underMaterial = new PBRMaterial("M_held_letter_under", scene);
    this.underMaterial.albedoColor = Color3.FromHexString("#c6b48e");
    this.underMaterial.metallic = 0;
    this.underMaterial.roughness = 0.96;
    this.underMaterial.maxSimultaneousLights = 4;

    const frontMesh = buildSheetMesh(scene, "held_letter_front", false);
    frontMesh.material = this.frontMaterial;
    frontMesh.parent = this.root;

    const backMesh = buildSheetMesh(scene, "held_letter_back", true);
    backMesh.material = this.backMaterial;
    backMesh.parent = this.root;

    for (let k = 1; k <= 4; k++) {
      const page = buildSheetMesh(scene, `held_letter_under_${k}`, false);
      page.material = this.underMaterial;
      page.parent = this.root;
      page.position.set(0.0009 * k, -0.0011 * k, -0.0008 * k + (k % 2) * 0.0007);
      page.rotation.y = (k % 2 ? 1 : -1) * 0.0022 * k;
      this.underPages.push(page);
    }
    this.frontMesh = frontMesh;
    this.backMesh = backMesh;

    this.meshes.push(frontMesh, backMesh, ...this.underPages);
    for (const mesh of this.meshes) {
      mesh.isPickable = false;
      mesh.renderingGroupId = 1;
      mesh.alwaysSelectAsActiveMesh = true;
    }

    this.setPaper(undefined);
    this.applyPose();
    // Fetched now, so a sheet is never waited for when she picks it up.
    for (const paper of LETTER_PAPER_IDS) void loadPaper({ paper });
  }

  /** Takes up a different sheet: its creases, its surface, and the book under it. */
  private setPaper(id: LetterPaperId | undefined): void {
    const paper = id ? LETTER_PAPERS[id] : TRIFOLD;
    this.paper = id;
    shapeSheet(this.frontMesh, false, paper);
    shapeSheet(this.backMesh, true, paper);
    for (const page of this.underPages) {
      page.setEnabled(paper.bound === true);
      if (paper.bound) shapeSheet(page, false, paper);
    }
    let normal: Texture = this.normalTexture;
    if (id) {
      let map = this.paperNormals.get(id);
      if (!map) {
        map = new Texture(letterPaperUrl(id, "n"), this.scene);
        map.wrapU = Texture.CLAMP_ADDRESSMODE;
        map.wrapV = Texture.CLAMP_ADDRESSMODE;
        map.level = 0.5;
        this.paperNormals.set(id, map);
      }
      normal = map;
    }
    this.frontMaterial.bumpTexture = normal;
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
    if (data.paper !== this.paper) this.setPaper(data.paper);
    if (!paperReady(data))
      void loadPaper(data).then(() => {
        if (!this.scene.isDisposed && this.currentPage === data) this.paintPending = true;
      });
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
  paginate(title: string, text: string, paper?: LetterPaperId): string[] {
    return splitLetterSheets(title, text, undefined, paper);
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
    for (const map of this.paperNormals.values()) map.dispose();
    this.frontMaterial.dispose();
    this.backMaterial.dispose();
    this.underMaterial.dispose();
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
    // Kept only once the paper and the handwriting fonts are in (a fallback face is repainted, see show).
    if (document.fonts?.status === "loaded" && paperReady(this.currentPage)) {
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
  const mesh = new Mesh(name, scene);
  sheetData(isBack, TRIFOLD).applyToMesh(mesh, true);
  return mesh;
}

/** Creases a sheet's mesh the way its paper was folded. */
function shapeSheet(mesh: Mesh, isBack: boolean, paper: LetterPaper): void {
  const data = sheetData(isBack, paper);
  mesh.updateVerticesData("position", data.positions as number[]);
  mesh.updateVerticesData("normal", data.normals as number[]);
}

/**
 * A sheet of `LETTER_SIZE`: +Y its written face, +Z its top edge. Also the shape of the sheets
 * lying about the world (see paperProp).
 */
export function sheetData(isBack: boolean, paper: LetterPaper, cols = 28, rows = 38): VertexData {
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
      const y = letterReliefY(u, v, paper) + thicknessOffset;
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
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  data.uvs = uvs;
  return data;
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

  const stock = data.paper ? paperImage(data.paper) : null;
  if (stock) {
    // 1-4. The photographed sheet she picked up.
    ctx.save();
    ctx.globalCompositeOperation = "copy";
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(stock, 0, 0, w, h);
    ctx.restore();
  } else {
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
  }
  const ruled = data.paper ? LETTER_PAPERS[data.paper].ruled : undefined;
  if (ruled) ruleSheet(ctx, w, h, data, ruled);

  // 5. The writing, on its own layer, then soaked into the sheet and under its grain
  const inkCanvas = inkLayer(letterInk, pixelW, pixelH, LETTER_HAND);
  const ink = inkCanvas.getContext("2d") as CanvasRenderingContext2D;
  ink.setTransform(ctx.getTransform());
  writeLetter(ink, w, h, data, seeded(`ink:${data.label}:${data.title}:${data.page}`));
  soakInk(ctx, inkCanvas, pxPerMm, LETTER_INK);
  paperTooth(ctx, pixelW, pixelH, pxPerMm, stock ? 0.5 : 1.1);
  if (stock) {
    // Nothing is written where the sheet is torn away. (Its own edges are already worn.)
    ctx.save();
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(stock, 0, 0, w, h);
    ctx.restore();
    return;
  }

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

/** The printed lines of a school or account book, where the writing will sit on them. */
function ruleSheet(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  data: LetterPageData,
  ruled: NonNullable<LetterPaper["ruled"]>,
): void {
  const { lineHeight, bodyTop } = layoutLetter(ctx, data);
  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  ctx.lineWidth = 1.7;
  ctx.strokeStyle = ruled.line;
  ctx.beginPath();
  const first = bodyTop + 11;
  for (let y = first; y < h; y += lineHeight) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y + 1);
  }
  // Up to the head of the page, where the date goes.
  for (let y = first - lineHeight; y > (ruled.ledger ? 128 : 60); y -= lineHeight) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y + 1);
  }
  ctx.stroke();
  if (ruled.margin) {
    ctx.strokeStyle = ruled.margin;
    ctx.beginPath();
    const down = ruled.ledger ? [PAD_X - 30, PAD_X - 24, w - PAD_X + 34] : [PAD_X - 26];
    for (const x of down) {
      ctx.moveTo(x, ruled.ledger ? 122 : 0);
      ctx.lineTo(x + 1, h);
    }
    if (ruled.ledger)
      for (const y of [116, 122]) {
        ctx.moveTo(0, y);
        ctx.lineTo(w, y + 1);
      }
    ctx.stroke();
  }
  ctx.restore();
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
  if (data.paper && LETTER_PAPERS[data.paper].bare) return;
  const layout = layoutLetter(ctx, data);
  const { handFont } = layout;
  const labelY = LABEL_TOP + layout.head;

  // Top margin sender/source note + page numeral
  ctx.save();
  ctx.fillStyle = "rgba(70,48,30,0.9)";
  ctx.font = `400 27px ${handFont}`;
  ctx.textBaseline = "alphabetic";
  ctx.fillText(data.label, PAD_X, labelY);
  if (data.total > 1) {
    const counter = `${data.page + 1} / ${data.total}`;
    const cw = ctx.measureText(counter).width;
    ctx.fillText(counter, w - PAD_X - cw, labelY);
  }
  ctx.restore();

  let cursorY = layout.bodyTop;
  if (layout.titleLines.length > 0) {
    // Expressive hand-dated letter heading (e.g. "Kampong Speu, the 3rd of the waning moon")
    ctx.font = `400 ${layout.titleSize}px ${handFont}`;
    cursorY = TITLE_TOP + layout.head;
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
    cursorY = layout.bodyTop;
  }

  // Body paragraphs at a size that stays readable: long letters continue on another sheet.
  const { bodySize, lineHeight, paragraphGap } = layout;
  for (const para of layout.paragraphs) {
    if (para.isSignoff) {
      if (!layout.ruled) cursorY += Math.round(paragraphGap * 0.35);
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

  if (layout.art) {
    const sketch = artImage(layout.art.id);
    const { top, scale } = layout.art;
    const width = CONTENT_W * scale;
    if (sketch)
      ctx.drawImage(
        sketch,
        PAD_X + (CONTENT_W - width) / 2,
        top,
        width,
        LETTER_ART[layout.art.id] * scale,
      );
  }

  if (data.more) {
    // A small turned-page mark: the letter goes on overleaf.
    ctx.save();
    ctx.font = `400 30px ${handFont}`;
    ctx.fillStyle = "rgba(48,30,18,0.82)";
    const mark = "...";
    ctx.fillText(mark, w - PAD_X - ctx.measureText(mark).width, h - layout.foot + 34);
    ctx.restore();
  }

  if (data.paper) return;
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
  /** First body baseline, and what the paper keeps clear at its head and foot. */
  bodyTop: number;
  head: number;
  foot: number;
  ruled: boolean;
  art?: { id: LetterArtId; top: number; scale: number };
}

/**
 * Lays out one sheet: the heading (unless the sheet continues a letter), then
 * the body at the largest size from BODY_SIZE that fits, never below its minimum.
 */
function layoutLetter(
  ctx: CanvasRenderingContext2D,
  data: Pick<LetterPageData, "title" | "text" | "continued" | "more" | "paper" | "art">,
): LetterLayout {
  const isKhmer = isKhmerLetter(data.title, data.text);
  const handFont = isKhmer ? LETTER_FONT.km : LETTER_FONT.en;
  const sizes = isKhmer ? BODY_SIZE.km : BODY_SIZE.en;

  const titleSize = isKhmer ? 50 : 54;
  const titleLineHeight = Math.round(titleSize * 1.18);
  ctx.font = `400 ${titleSize}px ${handFont}`;
  const titleLines = data.continued ? [] : wrapText(ctx, data.title, CONTENT_W);
  const paper = data.paper ? LETTER_PAPERS[data.paper] : undefined;
  const head = paper?.head ?? 0;
  const foot = paper?.foot ?? BODY_BOTTOM;
  const ruled = paper?.ruled !== undefined;
  const bodyTop =
    head +
    (data.continued
      ? BODY_TOP_CONTINUED
      : TITLE_TOP + titleLines.length * titleLineHeight + TITLE_GAP);
  const availH = TEX_H - foot - bodyTop;

  const rawParagraphs = letterParagraphs(data.text);
  // Room is made for the sketch by writing a little smaller, never below an easy size.
  const artHeight = data.art && !data.more ? LETTER_ART[data.art] : 0;
  let layout: LetterLayout | null = null;
  let plain: LetterLayout | null = null;
  // On ruled paper a paragraph skips a line; where that takes too much room it is indented.
  const spaced = { indent: "", skip: true };
  const modes = ruled ? [spaced, { indent: "\u00a0\u00a0\u00a0\u00a0", skip: false }] : [spaced];
  const tries = modes.flatMap((mode, k) => {
    const smallest = k < modes.length - 1 ? sizes.max - RULED_SHRINK : sizes.min;
    return Array.from({ length: sizes.max - smallest + 1 }, (_, n) => ({
      ...mode,
      bodySize: sizes.max - n,
    }));
  });
  for (const { bodySize, indent, skip } of tries) {
    ctx.font = `400 ${bodySize}px ${handFont}`;
    const lineHeight = Math.round(bodySize * sizes.lineHeight);
    const paragraphGap = !ruled ? Math.round(bodySize * 0.78) : skip ? lineHeight : 0;
    let totalH = 0;
    const paragraphs = rawParagraphs.map((p, pi) => {
      const lines = p
        .split("\n")
        .flatMap((seg) => wrapText(ctx, seg.trim(), CONTENT_W - ctx.measureText(indent).width));
      if (indent && lines.length) lines[0] = indent + lines[0];
      const isSignoff =
        !data.more &&
        rawParagraphs.length >= 3 &&
        pi === rawParagraphs.length - 1 &&
        lines.length <= 2 &&
        p.length <= 48 &&
        !p.startsWith("[");
      totalH += lines.length * lineHeight + (pi < rawParagraphs.length - 1 ? paragraphGap : 0);
      return { lines, isSignoff };
    });
    const fits = totalH <= availH;
    const spare = availH - totalH + lineHeight - ART_GAP;
    const scale = artHeight ? Math.min(1, spare / artHeight) : 0;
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
      bodyTop,
      head,
      foot,
      ruled,
    };
    if (!fits) continue;
    plain ??= { ...layout };
    if (data.art && scale >= ART_MIN_SCALE) {
      const top = bodyTop + totalH - lineHeight + ART_GAP;
      layout.art = { id: data.art, top: top + (spare - artHeight * scale) * 0.35, scale };
      return layout;
    }
    if (!artHeight || bodySize <= plain.bodySize - ART_SHRINK) break;
  }
  // No room for the sketch: the words keep their full size.
  return plain ?? (layout as unknown as LetterLayout);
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
  paper?: LetterPaperId,
): string[] {
  if (!measure && measureContext === undefined) {
    measureContext =
      typeof document === "undefined" ? null : document.createElement("canvas").getContext("2d");
  }
  if (paper && LETTER_PAPERS[paper].bare) return [text];
  const ctx = measure ?? measureContext;
  if (!ctx || typeof ctx.measureText !== "function") return [text];
  const first = layoutLetter(ctx, { title, text, paper });
  if (first.fits) return [text];

  // Pack the minimum-size lines greedily; a sheet break may fall inside a paragraph.
  const { lineHeight, paragraphGap, bodySize, handFont } = first;
  ctx.font = `400 ${bodySize}px ${handFont}`;
  const room = (sheet: number) =>
    TEX_H - first.foot - (sheet === 0 ? first.bodyTop : BODY_TOP_CONTINUED + first.head);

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
