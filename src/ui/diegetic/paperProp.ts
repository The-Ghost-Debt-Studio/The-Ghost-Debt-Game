import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { LETTER_PAPERS, letterPaperUrl } from "@/shared/letterPapers";
import { documentSheet, type DocumentLabel, type DocumentPage } from "@/ui/html/DocumentReader";
import { loadSketchbookFonts } from "./fonts";
import { LETTER_SIZE, paintLetterCanvas, sheetData, splitLetterSheets } from "./HeldLetter";
import { loadPaper } from "./paperStock";

/** The letter's logical canvas (see HeldLetter). */
const LOGICAL_W = 1024;
const LOGICAL_H = 1320;
/** Painted smaller than the one in her hands: it is seen from standing height. */
const FACE_W = 794;
const FACE_H = 1024;

export interface PaperDocument {
  readonly pages: readonly DocumentPage[];
  readonly label: DocumentLabel;
}

export interface PaperFaceOptions {
  /** Which of the document's sheets lies on top (0 is the first). */
  sheet?: number;
  /** An open book: a blank facing page on the left, the sheet on the right. */
  spread?: boolean;
  /** Lying on its face: only the ink that has gone through shows, backwards. */
  faceDown?: boolean;
}

/** Faces are painted one after another, so a room full of letters never stalls a frame. */
let painting: Promise<void> = Promise.resolve();

/**
 * A letter's written face for the sheet lying in the world: the same paper, hand and words
 * as the one Sora then holds (HeldLetter), in the player's language.
 */
export function paperFace(
  scene: Scene,
  letter: PaperDocument,
  { sheet = 0, spread = false, faceDown = false }: PaperFaceOptions = {},
): PBRMaterial {
  const paper = letter.pages[0].paper;
  const material = new PBRMaterial("M_letter_face", scene);
  material.albedoColor = new Color3(0.9, 0.88, 0.84);
  material.metallic = 0;
  material.roughness = 0.93;
  material.backFaceCulling = false;
  material.twoSidedLighting = true;
  material.maxSimultaneousLights = 8;
  material.useAlphaFromAlbedoTexture = true;
  material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
  material.alphaCutOff = 0.5;
  if (paper && !spread && !faceDown) {
    const bump = new Texture(letterPaperUrl(paper, "n"), scene);
    bump.wrapU = Texture.CLAMP_ADDRESSMODE;
    bump.wrapV = Texture.CLAMP_ADDRESSMODE;
    bump.level = 0.8;
    material.bumpTexture = bump;
    material.onDisposeObservable.addOnce(() => bump.dispose());
  }
  if (typeof document === "undefined") return material;

  const texture = new DynamicTexture(
    "T_letter_face",
    { width: spread ? FACE_W * 2 : FACE_W, height: FACE_H },
    scene,
    true,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  texture.wrapU = Texture.CLAMP_ADDRESSMODE;
  texture.wrapV = Texture.CLAMP_ADDRESSMODE;
  texture.anisotropicFilteringLevel = 8;
  texture.hasAlpha = true;
  material.albedoTexture = texture;
  let gone = false;
  material.onDisposeObservable.addOnce(() => {
    gone = true;
    texture.dispose();
  });

  const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
  ctx.fillStyle = "#dccba4";
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  texture.update();

  painting = painting
    .then(async () => {
      if (gone) return;
      await loadSketchbookFonts();
      const data = documentSheet(
        letter.pages,
        letter.label,
        (title, text, on) => splitLetterSheets(title, text, undefined, on),
        sheet,
      );
      await loadPaper(data);
      if (gone || scene.isDisposed) return;
      const page = canvas(FACE_W, FACE_H);
      paint(page, data);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
      if (spread || faceDown) {
        const blank = canvas(FACE_W, FACE_H);
        paint(blank, { ...data, title: "", text: "", label: "", total: 1, more: false });
        ctx.save();
        ctx.translate(FACE_W, 0);
        ctx.scale(-1, 1);
        ctx.drawImage(blank, 0, 0);
        if (faceDown) {
          ctx.globalAlpha = 0.16;
          ctx.drawImage(page, 0, 0);
        }
        ctx.restore();
      }
      if (!faceDown) ctx.drawImage(page, spread ? FACE_W : 0, 0);
      texture.update();
    })
    .catch(() => {
      // A letter that could not be painted stays a plain sheet; it still opens to be read.
    });
  return material;
}

function canvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

function paint(target: HTMLCanvasElement, data: Parameters<typeof paintLetterCanvas>[3]): void {
  const ctx = target.getContext("2d") as CanvasRenderingContext2D;
  ctx.setTransform(target.width / LOGICAL_W, 0, 0, target.height / LOGICAL_H, 0, 0);
  paintLetterCanvas(ctx, LOGICAL_W, LOGICAL_H, data);
}

/** Width of a letter's sheet for its height: always the shape of the one she holds. */
export const paperWidth = (height: number): number =>
  (height * LETTER_SIZE.width) / LETTER_SIZE.height;

/**
 * A letter's sheet lying in the world, resting on y = 0: +Y its written face, +Z its top edge.
 * `height` is its long side in metres; `relief` how far its folds stand up.
 */
export function paperSheet(
  scene: Scene,
  name: string,
  letter: PaperDocument,
  { height, relief = 0.7, ...face }: PaperFaceOptions & { height: number; relief?: number },
): Mesh {
  const paper = letter.pages[0].paper;
  const data = sheetData(false, paper ? LETTER_PAPERS[paper] : {}, 14, 18);
  const positions = data.positions as number[];
  const scale = height / LETTER_SIZE.height;
  let lowest = Infinity;
  for (let i = 0; i < positions.length; i += 3) {
    positions[i] *= scale;
    positions[i + 1] *= scale * relief;
    positions[i + 2] *= scale;
    lowest = Math.min(lowest, positions[i + 1]);
  }
  for (let i = 1; i < positions.length; i += 3) positions[i] += 0.0008 - lowest;
  const mesh = new Mesh(name, scene);
  data.applyToMesh(mesh);
  mesh.material = paperFace(scene, letter, face);
  mesh.receiveShadows = true;
  return mesh;
}
