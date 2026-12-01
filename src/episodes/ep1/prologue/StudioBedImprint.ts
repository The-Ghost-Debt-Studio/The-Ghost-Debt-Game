import type { Scene } from "@babylonjs/core/scene";
import type { Material } from "@babylonjs/core/Materials/material";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { seededRandom } from "@/audio/synth";
import { MATTRESS, runtime } from "../data/studioScares";

/** The cotton sheet over the mattress (Blender): its top, how far it hangs, its rise. */
const SHEET = { x0: 3.42, x1: 4.28, y0: 12.02, y1: 13.88, drop: 0.07, lift: 0.009 };
/** The pillow's flat top (Blender; ep1_area_studio.py: x 3.5..4.2, y 13.33..13.72). */
const PILLOW = { x0: 3.55, x1: 4.15, y0: 13.37, y1: 13.68 };
/** Texture repeat of the room's linen (its material's own tile, 0.27 m). */
const LINEN_TILE = 0.27;

/** Smooth value noise in [0, 1], over a grid of `cells`. */
function valueNoise(seed: number, cells: number): (u: number, v: number) => number {
  const rand = seededRandom(seed);
  const grid = Array.from({ length: (cells + 1) * (cells + 1) }, () => rand());
  const at = (i: number, j: number) => grid[(j % (cells + 1)) * (cells + 1) + (i % (cells + 1))];
  const s = (t: number) => t * t * (3 - 2 * t);
  return (u, v) => {
    const x = Math.max(0, Math.min(0.9999, u)) * cells;
    const y = Math.max(0, Math.min(0.9999, v)) * cells;
    const i = Math.floor(x);
    const j = Math.floor(y);
    const fx = s(x - i);
    const fy = s(y - j);
    const a = at(i, j) + (at(i + 1, j) - at(i, j)) * fx;
    const b = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
    return a + (b - a) * fy;
  };
}

/** Fractal noise: a few octaves of value noise. */
function fractal(seed: number): (u: number, v: number) => number {
  const octaves = [5, 11, 23, 47].map((c, k) => [valueNoise(seed + k * 7, c), 0.5 ** k] as const);
  const sum = octaves.reduce((t, [, w]) => t + w, 0);
  return (u, v) => octaves.reduce((t, [n, w]) => t + n(u, v) * w, 0) / sum;
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const lieNoise = fractal(1932_29);
const creaseNoise = fractal(1932_30);
const sheetNoise = fractal(1932_32);

/**
 * How hard a body lying on its back pressed into the bed at Blender (x, y), 0–1+: the
 * shoulder blades, the upper back, the small of the back barely, the seat of the hips
 * hardest, the backs of the thighs, the calves, the heels, the backs of the arms and the
 * hands at her sides, and where she first sat on the west edge with her weight on it.
 */
export function bodyPress(x: number, y: number): number {
  const g = (cx: number, cy: number, rx: number, ry: number, w: number) =>
    w * Math.exp(-(((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2));
  const c = 3.85;
  return (
    g(c - 0.075, 13.2, 0.07, 0.085, 0.95) + // shoulder blades
    g(c + 0.075, 13.2, 0.07, 0.085, 0.95) +
    g(c, 13.12, 0.13, 0.13, 0.55) + // upper back
    g(c, 12.97, 0.1, 0.11, 0.35) + // the small of the back, barely touching
    g(c - 0.065, 12.78, 0.085, 0.085, 1.1) + // the seat of the hips
    g(c + 0.065, 12.78, 0.085, 0.085, 1.1) +
    g(c - 0.075, 12.5, 0.055, 0.15, 0.62) + // backs of the thighs
    g(c + 0.075, 12.5, 0.055, 0.15, 0.62) +
    g(c - 0.07, 12.24, 0.04, 0.075, 0.55) + // calves
    g(c + 0.07, 12.24, 0.04, 0.075, 0.55) +
    g(c - 0.07, 12.09, 0.032, 0.035, 0.7) + // heels
    g(c + 0.07, 12.09, 0.032, 0.035, 0.7) +
    g(c - 0.21, 13.0, 0.035, 0.16, 0.42) + // the backs of her arms
    g(c + 0.21, 13.0, 0.035, 0.16, 0.42) +
    g(c - 0.2, 12.78, 0.035, 0.05, 0.5) + // her hands at her sides
    g(c + 0.2, 12.78, 0.035, 0.05, 0.5) +
    // Where she sat first, on the west edge.
    g(3.53, 12.8, 0.075, 0.13, 1.15) +
    g(3.47, 12.8, 0.05, 0.16, 0.6)
  );
}

/** How far the sheet goes down (m, negative) where she lay, at Blender (x, y). */
function pressAt(x: number, y: number): number {
  const p = bodyPress(x, y);
  const hollow = smoothstep(0.08, 1.15, p);
  const rim = smoothstep(0.02, 0.18, p) * (1 - smoothstep(0.18, 0.6, p));
  const ring = Math.max(0, 1 - Math.abs(hollow - 0.4) * 2.4);
  return -hollow * (SHEET.lift - 0.0012) + rim * 0.0022 + creaseField(x, y) * ring * 0.0016;
}

/** The sheet's own lie: soft long undulations (m), over the top (u, v 0–1). */
function lieAt(u: number, v: number): number {
  return (lieNoise(u, v * 0.5) - 0.5) * 0.004 + (sheetNoise(u * 1.7, v) - 0.5) * 0.0015;
}

/**
 * The bed after the woman has gone from it. A plain cotton sheet lies over the mattress
 * from the start (so the bed looks no different before), in the room's own linen. Once
 * the lightning has shown her lying there, the sheet is pressed down where she lay,
 * deepest under the hips and shoulder blades, with the small sharp creases a body drags
 * into cotton drawn in towards the hollows and a soft raised ridge round them; the cloth
 * is damp there, darker, with a faint tide line where the wet stopped; the pillow is
 * hollowed where her head lay. Nothing else is left.
 *
 * The hollow is real geometry, so the lightning and the lamp throw real shadow into it.
 */
export class StudioBedImprint {
  private sheet: Mesh | null = null;
  private damp: Mesh[] = [];
  private flat: number[] = [];
  private pressed: number[] = [];
  private indices: number[] = [];
  private shown = false;

  constructor(private readonly scene: Scene) {}

  /** Lays the sheet over the mattress (once the studio is loaded). */
  build(): void {
    if (this.sheet) return;
    this.sheet = this.makeSheet(this.scene.getMaterialByName("M_linen"));
    this.damp = [
      this.makeDamp(),
      this.decal("bed_damp_pillow", PILLOW, MATTRESS.pillow + 0.0018, 256, 140, pillowAt),
    ];
    for (const mesh of this.damp) mesh.setEnabled(false);
  }

  /** The sheet pressed and damp where she lay (true), or as it was (false). */
  show(visible: boolean): void {
    this.build();
    this.shown = visible;
    const sheet = this.sheet!;
    const positions = visible ? this.pressed : this.flat;
    sheet.updateVerticesData("position", positions);
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, this.indices, normals);
    sheet.updateVerticesData("normal", normals);
    sheet.refreshBoundingInfo();
    for (const mesh of this.damp) mesh.setEnabled(visible);
  }

  get visible(): boolean {
    return this.shown;
  }

  /** For the warm-up: the damp layers, so their shaders are built. */
  warmupMeshes(): AbstractMesh[] {
    this.build();
    return this.damp;
  }

  /**
   * A grid over the mattress's top (u west to east, v foot to head) whose border rows
   * turn down over its edges like a tucked sheet: lying smooth, or pressed where she lay.
   */
  private makeSheet(linen: Material | null): Mesh {
    const nx = 64;
    const ny = 128;
    const border = 4;
    const positions: number[] = [];
    const pressed: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const w = SHEET.x1 - SHEET.x0;
    const l = SHEET.y1 - SHEET.y0;
    const cols = nx + 2 * border;
    const rows = ny + 2 * border;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= cols; i++) {
        const outX = i < border ? border - i : i > nx + border ? i - nx - border : 0;
        const outY = j < border ? border - j : j > ny + border ? j - ny - border : 0;
        const fold = Math.max(outX, outY) / border;
        const u = Math.max(0, Math.min(nx, i - border)) / nx;
        const v = Math.max(0, Math.min(ny, j - border)) / ny;
        let x = SHEET.x0 + u * w;
        let y = SHEET.y0 + v * l;
        // The fold: round over the edge, then straight down the mattress's side.
        const round = 0.012;
        const k = Math.min(1, fold / 0.35);
        const out = fold < 0.35 ? Math.sin(k * (Math.PI / 2)) * round : round + 0.002;
        const down =
          fold < 0.35
            ? (1 - Math.cos(k * (Math.PI / 2))) * round
            : round + ((fold - 0.35) / 0.65) * SHEET.drop;
        if (i < border) x -= out;
        if (i > nx + border) x += out;
        if (j < border) y -= out;
        if (j > ny + border) y += out;
        const z = MATTRESS.top + SHEET.lift - down + (fold ? 0 : lieAt(u, v));
        const flat = runtime(x, y, z);
        positions.push(flat.x, flat.y, flat.z);
        const pp = runtime(x, y, z + (fold ? 0 : pressAt(x, y)));
        pressed.push(pp.x, pp.y, pp.z);
        uvs.push(
          (x + (i < border || i > nx + border ? down : 0)) / LINEN_TILE,
          (y + (j < border || j > ny + border ? down : 0)) / LINEN_TILE,
        );
        if (i < cols && j < rows) {
          const a = j * (cols + 1) + i;
          indices.push(a, a + cols + 1, a + 1, a + 1, a + cols + 1, a + cols + 2);
        }
      }
    const mesh = new Mesh("bed_cotton_sheet", this.scene);
    const data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    data.uvs = uvs;
    data.uvs2 = uvs;
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    data.normals = normals;
    data.applyToMesh(mesh, true);
    this.flat = positions;
    this.pressed = pressed;
    this.indices = indices;
    let mat: Material;
    if (linen) {
      mat = linen.clone("M_bed_cotton_sheet") ?? linen;
    } else {
      const pbr = new PBRMaterial("M_bed_cotton_sheet", this.scene);
      pbr.albedoColor = new Color3(0.78, 0.72, 0.6);
      pbr.roughness = 0.92;
      pbr.metallic = 0;
      mat = pbr;
    }
    mat.backFaceCulling = false;
    mesh.material = mat;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    return mesh;
  }

  /** The damp: a copy of the pressed sheet's top, just over it, dark where it is wet. */
  private makeDamp(): Mesh {
    const tex = this.texture("bed_damp_sheet", 400, 920, (u, v) =>
      sheetAt(SHEET.x0 + u * (SHEET.x1 - SHEET.x0), SHEET.y0 + v * (SHEET.y1 - SHEET.y0), u, v),
    );
    const nx = 64;
    const ny = 128;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        const u = i / nx;
        const v = j / ny;
        const x = SHEET.x0 + u * (SHEET.x1 - SHEET.x0);
        const y = SHEET.y0 + v * (SHEET.y1 - SHEET.y0);
        const z = MATTRESS.top + SHEET.lift + lieAt(u, v) + pressAt(x, y) + 0.0006;
        const pt = runtime(x, y, z);
        positions.push(pt.x, pt.y, pt.z);
        uvs.push(u, v);
        if (i < nx && j < ny) {
          const a = j * (nx + 1) + i;
          indices.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
        }
      }
    const mesh = new Mesh("bed_damp_sheet", this.scene);
    const data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    data.uvs = uvs;
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    data.normals = normals;
    data.applyToMesh(mesh);
    mesh.material = this.dampMaterial("M_bed_damp_sheet", tex);
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    return mesh;
  }

  /** A flat damp patch over a rectangle (Blender), at height `z`. */
  private decal(
    name: string,
    r: { x0: number; x1: number; y0: number; y1: number },
    z: number,
    w: number,
    h: number,
    wet: (u: number, v: number) => number,
  ): Mesh {
    const corners = [
      runtime(r.x0, r.y0, z),
      runtime(r.x1, r.y0, z),
      runtime(r.x1, r.y1, z),
      runtime(r.x0, r.y1, z),
    ];
    const mesh = new Mesh(name, this.scene);
    const data = new VertexData();
    data.positions = corners.flatMap((p) => [p.x, p.y, p.z]);
    data.indices = [0, 2, 1, 0, 3, 2];
    data.uvs = [0, 0, 1, 0, 1, 1, 0, 1];
    data.normals = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
    data.applyToMesh(mesh);
    mesh.material = this.dampMaterial(`M_${name}`, this.texture(name, w, h, wet));
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    return mesh;
  }

  /** Wetness per texel (0–1) as the alpha of a dark, warm, faintly glossy layer. */
  private texture(
    name: string,
    w: number,
    h: number,
    wet: (u: number, v: number) => number,
  ): DynamicTexture {
    const tex = new DynamicTexture(`${name}_albedo`, { width: w, height: h }, this.scene, true);
    const ctx = tex.getContext() as CanvasRenderingContext2D;
    const img = ctx.createImageData(w, h);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const k = j * w + i;
        // Canvas row 0 is the top of the texture: the head end (v 1).
        const a = wet((i + 0.5) / w, 1 - (j + 0.5) / h);
        img.data[k * 4] = 52;
        img.data[k * 4 + 1] = 44;
        img.data[k * 4 + 2] = 33;
        img.data[k * 4 + 3] = Math.round(255 * Math.min(0.62, a));
      }
    ctx.putImageData(img, 0, 0);
    tex.update(true);
    tex.hasAlpha = true;
    tex.anisotropicFilteringLevel = 8;
    return tex;
  }

  private dampMaterial(name: string, tex: DynamicTexture): PBRMaterial {
    const mat = new PBRMaterial(name, this.scene);
    mat.albedoTexture = tex;
    mat.albedoColor = Color3.White();
    mat.useAlphaFromAlbedoTexture = true;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    // Only where it is wet: no sheen over the dry cloth.
    mat.useSpecularOverAlpha = false;
    mat.useRadianceOverAlpha = false;
    mat.metallic = 0;
    // Soaked cotton: a soft, low sheen.
    mat.roughness = 0.5;
    mat.zOffset = -2;
    mat.backFaceCulling = false;
    mat.maxSimultaneousLights = 8;
    return mat;
  }
}

/**
 * Small sharp creases in cotton, drawn in towards the nearest weight: ridges running
 * out from the hollow, short, uneven, broken (signed height, about −1..1).
 */
function creaseField(x: number, y: number): number {
  const centres = [
    [3.85, 13.18],
    [3.85, 12.78],
    [3.5, 12.8],
    [3.85, 12.3],
  ];
  let best = Infinity;
  let angle = 0;
  for (const [cx, cy] of centres) {
    const d = Math.hypot(x - cx, (y - cy) * 0.8);
    if (d < best) {
      best = d;
      angle = Math.atan2(y - cy, x - cx);
    }
  }
  const n = creaseNoise((x - 3.4) * 1.1, (y - 12) * 0.55);
  const ridges = Math.sin(angle * 14 + n * 9);
  const sharp = Math.sign(ridges) * Math.abs(ridges) ** 3;
  const broken = smoothstep(0.35, 0.65, creaseNoise((x - 3.4) * 3, (y - 12) * 1.6));
  return sharp * broken;
}

/** How wet the sheet is at Blender (x, y) (u, v across the sheet). */
function sheetAt(x: number, y: number, u: number, v: number): number {
  const p = bodyPress(x, y);
  const n = sheetNoise(u, v);
  const fine = creaseNoise(u * 2.3, v * 2.3);
  // Water wicks out through the weave past where she touched, raggedly and unevenly.
  const reach = p * (0.75 + n * 0.5) + (n - 0.5) * 0.24;
  const wet = smoothstep(0.1, 0.9, reach) * (0.7 + fine * 0.3);
  // A faint tide line where the spreading stopped.
  const rim = smoothstep(0.05, 0.1, reach) * (1 - smoothstep(0.1, 0.2, reach));
  return wet * 0.4 + rim * 0.13;
}

function pillowAt(u: number, v: number): number {
  // The back of her head: a hollow towards the pillow's south side, damp.
  const d = Math.hypot((u - 0.48) / 0.3, (v - 0.55) / 0.45);
  const n = sheetNoise(u * 0.7 + 0.1, v * 0.4 + 0.5);
  const hollow = smoothstep(1, 0.25, d);
  const wet = smoothstep(1.15, 0.55, d + (n - 0.5) * 0.55);
  return wet * 0.26 + hollow * 0.1;
}
