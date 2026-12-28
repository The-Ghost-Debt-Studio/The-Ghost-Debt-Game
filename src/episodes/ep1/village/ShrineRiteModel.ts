import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { trailAt } from "../data/oldForestPath";
import { ALTAR, CANDLE_SQUARE, GATE_ALONG, KHMER_DIGITS, KNOTS } from "../data/shrineRite";
import { modelSpace } from "./OldShrineModel";

/** Where the hurdle turns, in the gate's frame (tools/areas/build-shrine-rite.py, HINGE). */
const HINGE = new Vector3(0.635, 0, 0.02);

/**
 * Altar board constants matching `tools/areas/build-shrine-rite.py` & `tools/build-candle-board.mjs`:
 * 2240×1840 board (`0.56 × 0.46 m`), top center at `y = 0.60`, tilted forward by `0.25 rad`.
 */
export const ALTAR_BOARD = {
  topY: 0.6,
  leanX: 0.25,
  width: 0.56,
  depth: 0.46,
  texW: 2240,
  texH: 1840,
  x0: 130,
  y0: 110,
  cellW: 660,
  cellH: 480,
} as const;

/** Exact center `(x, z)` in tilted board-plane coordinates for cell `index` (`0..8`, row-major). */
export function altarCellCenter(index: number): {
  x: number;
  z: number;
  width: number;
  depth: number;
} {
  const col = index % 3;
  const row = Math.floor(index / 3);
  const px = ALTAR_BOARD.x0 + ALTAR_BOARD.cellW * (col + 0.5);
  const py = ALTAR_BOARD.y0 + ALTAR_BOARD.cellH * (row + 0.5);
  const x = (px / ALTAR_BOARD.texW - 0.5) * ALTAR_BOARD.width;
  const yBoard = (0.5 - py / ALTAR_BOARD.texH) * ALTAR_BOARD.depth;
  return {
    x,
    z: -yBoard,
    width: (ALTAR_BOARD.cellW / ALTAR_BOARD.texW) * ALTAR_BOARD.width,
    depth: (ALTAR_BOARD.cellH / ALTAR_BOARD.texH) * ALTAR_BOARD.depth,
  };
}

export interface ShrineCandleCell {
  /** Invisible full-cell pickup volume so hovering anywhere in the square targets that candle. */
  readonly hitBox: Mesh;
  /** Crisp rectangular border box frame giving a clear box-shaped interactable outline on focus. */
  readonly boxFrame: Mesh;
  /** Soft translucent inner glow pad illuminating the hovered square cell on focus. */
  readonly glowPad: Mesh;
  readonly glowMat: PBRMaterial;
}

export interface ShrineRiteModel {
  /** Across the trail; +z looks back to the farm. */
  readonly gate: TransformNode;
  /** The hurdle turns about y on this. */
  readonly hinge: TransformNode;
  readonly knots: readonly { readonly node: TransformNode; readonly meshes: readonly Mesh[] }[];
  /** The cloth with the square on it. */
  readonly strip: readonly Mesh[];
  /** +z is the side it is used from. */
  readonly altar: TransformNode;
  /** The nine candles, row by row from the far side. */
  readonly candles: readonly (readonly Mesh[])[];
  /** Nine crisp cell boxes, hit volumes, and glow pads aligned with the carved 3×3 altar grid. */
  readonly candleCells: readonly ShrineCandleCell[];
  /** Their wicks, in the altar's frame. */
  readonly wicks: readonly Vector3[];
  readonly cloth: TransformNode;
  readonly fallen: TransformNode;
  readonly tin: readonly Mesh[];
  readonly page: readonly Mesh[];
  /** Repaints the 3D altar board's 9 Khmer numerals to match the playthrough's randomized order. */
  setBoardNumbers(order: readonly number[]): void;
}

/** Builds a merged hollow rectangular frame resting flush on a cell's carved perimeter. */
function buildCellBoxFrame(
  name: string,
  width: number,
  depth: number,
  barWidth: number,
  height: number,
  material: PBRMaterial,
  scene: Scene,
): Mesh {
  const halfW = width * 0.5;
  const halfD = depth * 0.5;
  const halfB = barWidth * 0.5;
  const parts: Mesh[] = [
    // Far & near horizontal bars
    CreateBox(`${name}_n`, { width, height, depth: barWidth }, scene),
    CreateBox(`${name}_s`, { width, height, depth: barWidth }, scene),
    // Left & right vertical bars
    CreateBox(`${name}_w`, { width: barWidth, height, depth: depth - barWidth * 2 }, scene),
    CreateBox(`${name}_e`, { width: barWidth, height, depth: depth - barWidth * 2 }, scene),
  ];
  parts[0].position.set(0, height * 0.5, -halfD + halfB);
  parts[1].position.set(0, height * 0.5, halfD - halfB);
  parts[2].position.set(-halfW + halfB, height * 0.5, 0);
  parts[3].position.set(halfW - halfB, height * 0.5, 0);
  for (const p of parts) p.material = material;
  const merged = Mesh.MergeMeshes(parts, true, true, undefined, false, false);
  if (!merged) throw new Error(`[ShrineRiteModel] failed to build cell frame ${name}`);
  merged.name = name;
  merged.material = material;
  merged.receiveShadows = true;
  merged.isPickable = true;
  return merged;
}

/** Paints a weathered teak-and-chalk Khmer numeral patch matching the carved altar board aesthetic. */
function paintNumeralTile(tex: DynamicTexture, num: number, chalkBright: boolean): void {
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const { width: w, height: h } = tex.getSize();
  ctx.clearRect(0, 0, w, h);

  // Weathered dusty teak backing closely matching the carved board's wood tone (feathered at edges)
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0, "#756958");
  bg.addColorStop(0.5, "#7e7260");
  bg.addColorStop(1, "#6d6252");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal wood-grain streaks so the patch blends seamlessly into the plank face
  for (let y = 0; y < h; y += 3) {
    const shade = ((y * 19 + num * 37) % 17) - 8;
    ctx.fillStyle = shade > 0 ? "rgba(255,244,225,0.035)" : "rgba(24,18,12,0.055)";
    ctx.fillRect(0, y, w, 2);
  }

  // Carved Khmer numeral (3 anchor cells retain bright white lime-chalk; 6 are worn faint carvings)
  const glyph = KHMER_DIGITS[num] ?? String(num);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `700 ${Math.round(h * 0.62)}px "Khmer MN", "Noto Serif Khmer", Georgia, serif`;

  // Dark incised shadow groove
  ctx.fillStyle = chalkBright ? "rgba(38, 30, 22, 0.72)" : "rgba(42, 34, 24, 0.42)";
  ctx.fillText(glyph, w * 0.5 + 3, h * 0.54 + 3);

  // Lime-chalk fill (bright for anchor numerals, faint weathered stain for worn numerals)
  ctx.fillStyle = chalkBright ? "rgba(244, 238, 224, 0.94)" : "rgba(182, 169, 148, 0.34)";
  ctx.fillText(glyph, w * 0.5, h * 0.54);

  // Soft edge feather so the wood patch melts invisibly into the altar slab
  ctx.globalCompositeOperation = "destination-in";
  const maskX = ctx.createLinearGradient(0, 0, w, 0);
  maskX.addColorStop(0, "rgba(0,0,0,0)");
  maskX.addColorStop(0.12, "rgba(0,0,0,1)");
  maskX.addColorStop(0.88, "rgba(0,0,0,1)");
  maskX.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = maskX;
  ctx.fillRect(0, 0, w, h);

  const maskY = ctx.createLinearGradient(0, 0, 0, h);
  maskY.addColorStop(0, "rgba(0,0,0,0)");
  maskY.addColorStop(0.12, "rgba(0,0,0,1)");
  maskY.addColorStop(0.88, "rgba(0,0,0,1)");
  maskY.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = maskY;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = "source-over";

  tex.hasAlpha = true;
  tex.update();
}

/** The bamboo gate across the trail, and the altar with nine candles before the shrine. */
export function buildShrineRite(
  scene: Scene,
  asset: AssetContainer,
  place: {
    /** The shrine's own frame: +z is the way it faces. */
    root: TransformNode;
    groundAt: (x: number, z: number) => number;
    keep: (mesh: Mesh) => Mesh;
  },
): ShrineRiteModel {
  asset.addAllToScene();
  const nodes = asset.getNodes();
  const find = (name: string): TransformNode => {
    const node = nodes.find((n) => n.name === `shrine_rite_${name}`);
    if (!(node instanceof TransformNode)) throw new Error(`The shrine's rite has no ${name}`);
    return node;
  };
  const meshesOf = (node: TransformNode): Mesh[] =>
    node
      .getChildMeshes(false)
      .filter((mesh): mesh is Mesh => mesh instanceof Mesh && mesh.getTotalVertices() > 0);
  /** Moves a part under `parent`, whose children keep the model's own axes. */
  const stand = (name: string, parent: TransformNode): { node: TransformNode; meshes: Mesh[] } => {
    const node = find(name);
    node.parent = parent;
    const meshes = meshesOf(node).map(place.keep);
    return { node, meshes };
  };

  // ------------------------------------------------------------- the gate
  const at = trailAt(GATE_ALONG);
  const gate = new TransformNode("old_shrine_gate", scene);
  gate.position.set(at.x, place.groundAt(at.x, at.z), at.z);
  gate.rotation.y = Math.atan2(-at.dx, -at.dz);
  const still = modelSpace("old_shrine_gate_still", gate, scene);
  const hinge = new TransformNode("old_shrine_gate_hinge", scene);
  hinge.parent = gate;
  hinge.position.copyFrom(HINGE);
  const turning = modelSpace("old_shrine_gate_turning", hinge, scene);
  turning.position.copyFrom(HINGE).scaleInPlace(-1);
  stand("gate", still);
  stand("hurdle", turning);
  const strip = stand("strip", still).meshes;
  const knots = Array.from({ length: KNOTS }, (_, k) => stand(`knot_${k}`, still));

  // ------------------------------------------------------------- the altar
  const altar = new TransformNode("old_shrine_altar", scene);
  const spot = Vector3.TransformCoordinates(
    new Vector3(ALTAR.x, 0, ALTAR.z),
    place.root.getWorldMatrix(),
  );
  altar.position.set(spot.x, place.groundAt(spot.x, spot.z), spot.z);
  altar.rotation.y = place.root.rotation.y + ALTAR.yaw;
  altar.computeWorldMatrix(true);
  const wood = modelSpace("old_shrine_altar_wood", altar, scene);
  wood.computeWorldMatrix(true);
  stand("altar", wood);
  const cloth = stand("cloth", wood).node;
  const fallen = stand("fallen", wood).node;
  const tin = stand("tin", wood).meshes;
  const page = stand("page", wood).meshes;
  const inverse = altar.getWorldMatrix().clone().invert();
  const wicks = CANDLE_SQUARE.map((_, i) => {
    const wick = find(`wick_${i}`);
    wick.parent = wood;
    wick.computeWorldMatrix(true);
    return Vector3.TransformCoordinates(wick.getAbsolutePosition(), inverse);
  });
  const candles = CANDLE_SQUARE.map((_, i) => stand(`candle_${i}`, wood).meshes);
  fallen.setEnabled(false);

  // Tilted 3×3 altar board frame matching `build-shrine-rite.py` (`TOP = 0.60`, `LEAN = 0.25`)
  const boardFrame = new TransformNode("shrine_rite_board_frame", scene);
  boardFrame.parent = wood;
  boardFrame.position.set(0, ALTAR_BOARD.topY, 0);
  boardFrame.rotation.x = ALTAR_BOARD.leanX;
  boardFrame.computeWorldMatrix(true);

  const frameMat = new PBRMaterial("M_shrine_rite_cell_frame", scene);
  frameMat.albedoColor = Color3.FromHexString("#4a3f32").toLinearSpace();
  frameMat.roughness = 0.82;
  frameMat.metallic = 0.08;
  frameMat.maxSimultaneousLights = 8;

  const hitMat = new PBRMaterial("M_shrine_rite_cell_hit", scene);
  hitMat.alpha = 0;

  const candleCells: ShrineCandleCell[] = [];
  const numeralTextures: DynamicTexture[] = [];
  const numeralPlanes: Mesh[] = [];

  for (let i = 0; i < 9; i++) {
    const cell = altarCellCenter(i);

    // 1. Invisible full-cell pick volume covering both candle and numeral
    const hitBox = CreateBox(
      `shrine_rite_candle_hit_${i}`,
      { width: cell.width - 0.008, height: 0.088, depth: cell.depth - 0.008 },
      scene,
    );
    hitBox.parent = boardFrame;
    hitBox.position.set(cell.x, 0.044, cell.z);
    hitBox.material = hitMat;
    hitBox.visibility = 0;
    hitBox.isPickable = true;
    hitBox.receiveShadows = false;

    // 2. Crisp rectangular box border frame resting along the cell's carved groove
    const boxFrame = buildCellBoxFrame(
      `shrine_rite_candle_box_${i}`,
      cell.width - 0.009,
      cell.depth - 0.009,
      0.0046,
      0.011,
      frameMat,
      scene,
    );
    boxFrame.parent = boardFrame;
    boxFrame.position.set(cell.x, 0.001, cell.z);
    place.keep(boxFrame);

    // 3. Soft warm-ivory inner highlight shadow pad enabled ONLY while this cell is focused
    const glowMat = new PBRMaterial(`M_shrine_rite_cell_glow_${i}`, scene);
    glowMat.unlit = true;
    glowMat.albedoColor = Color3.Black();
    glowMat.emissiveColor = new Color3(0.95, 0.85, 0.62);
    glowMat.alpha = 0;
    glowMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    glowMat.disableDepthWrite = true;
    glowMat.backFaceCulling = false;

    const glowPad = CreateGround(
      `shrine_rite_candle_glow_${i}`,
      { width: cell.width - 0.018, height: cell.depth - 0.018, subdivisions: 1 },
      scene,
    );
    glowPad.parent = boardFrame;
    glowPad.position.set(cell.x, 0.0032, cell.z);
    glowPad.material = glowMat;
    glowPad.isPickable = false;
    glowPad.receiveShadows = false;
    glowPad.setEnabled(false);

    candleCells.push({ hitBox, boxFrame, glowPad, glowMat });

    // 4. Dynamic weathered-wood Khmer numeral overlay cleanly covering the right numeral slot
    //    without touching the 3D candle cup on the left side of the cell.
    const numPlane = CreateGround(
      `shrine_rite_numeral_${i}`,
      { width: 0.082, height: 0.098, subdivisions: 1 },
      scene,
    );
    numPlane.parent = boardFrame;
    numPlane.position.set(cell.x + 0.032, 0.0022, cell.z + 0.002);
    numPlane.isPickable = false;
    numPlane.receiveShadows = true;
    const numMat = new PBRMaterial(`M_shrine_rite_numeral_${i}`, scene);
    numMat.roughness = 0.92;
    numMat.metallic = 0;
    numMat.maxSimultaneousLights = 8;
    numMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    numMat.disableDepthWrite = true;
    numMat.backFaceCulling = false;
    if (typeof document !== "undefined") {
      const tex = new DynamicTexture(
        `T_shrine_rite_numeral_${i}`,
        { width: 128, height: 152 },
        scene,
        true,
      );
      // On CreateGround under `wood`, -Z (far/top of board) has v=0 and +Z (near/bottom) has v=1;
      // flipping V maps canvas top (y=0) cleanly to the far/top edge of each cell.
      tex.vScale = -1;
      tex.vOffset = 1;
      numMat.albedoTexture = tex;
      numMat.useAlphaFromAlbedoTexture = true;
      numeralTextures.push(tex);
    }
    numPlane.material = numMat;
    numPlane.setEnabled(false);
    numeralPlanes.push(numPlane);
    place.keep(numPlane);
  }

  const setBoardNumbers = (order: readonly number[]) => {
    const isDefault = order.length === 9 && order.every((n, idx) => n === CANDLE_SQUARE[idx]);
    // Keep the original baked Cycles texture untouched only if the order equals the baked default;
    // whenever randomized, paint crisp weathered Khmer numerals for all 9 cells (highlighting 4, 5, 6
    // in bright chalk and rendering the other 6 worn/faint to preserve the authentic puzzle difficulty).
    for (let i = 0; i < numeralPlanes.length; i++) {
      const plane = numeralPlanes[i];
      if (isDefault) {
        plane.setEnabled(false);
        continue;
      }
      const n = order[i] ?? CANDLE_SQUARE[i];
      const tex = numeralTextures[i];
      if (tex) paintNumeralTile(tex, n, n === 4 || n === 5 || n === 6);
      plane.setEnabled(true);
    }
  };

  return {
    gate,
    hinge,
    knots,
    strip,
    altar,
    candles,
    candleCells,
    wicks,
    cloth,
    fallen,
    tin,
    page,
    setBoardNumbers,
  };
}

/** What a hand may find in `meshes`. */
export function touchable(meshes: readonly AbstractMesh[]): AbstractMesh[] {
  for (const mesh of meshes) mesh.isPickable = true;
  return [...meshes];
}
