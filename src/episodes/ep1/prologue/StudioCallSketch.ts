import type { Scene } from "@babylonjs/core/scene";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";

/** The loose sheet (m): cartridge paper, 3:4. */
const SHEET = { w: 0.24, h: 0.32 };

/**
 * After the call: a loose sheet lying on the drafting table, over the corner of Sora's
 * Wat Phnom illustration, that was not there before. On it, in quick, sure pencil, Sora
 * herself, from behind, standing at the telephone with the receiver at her ear, drawn
 * from the walkway behind her, where the breath came from (the drawing is made by
 * tools/drawings/studioCallSketch.mjs from the game's own view from there).
 *
 * The paper lies as a loose sheet lies, not flat: its corners lifted a little, one edge
 * curled. It takes the desk lamp's light like the drawing under it.
 */
export class StudioCallSketch {
  private sheet: Mesh | null = null;
  private shown = false;
  /** The middle of the drawing under it, for where Sora looks. */
  readonly centre: Vector3;

  constructor(
    private readonly scene: Scene,
    private readonly paper: AbstractMesh,
  ) {
    paper.computeWorldMatrix(true);
    this.centre = paper.getBoundingInfo().boundingBox.centerWorld.clone();
  }

  get visible(): boolean {
    return this.shown;
  }

  /** Lays it on the table (only while the table is out of Sora's sight). */
  show(visible: boolean): void {
    this.shown = visible;
    if (visible) this.build().setEnabled(true);
    else this.sheet?.setEnabled(false);
  }

  /** For the warm-up: shows it once so its material is built; returns the undo. */
  warm(): () => void {
    const sheet = this.build();
    if (sheet.isEnabled()) return () => undefined;
    sheet.setEnabled(true);
    return () => sheet.setEnabled(this.shown);
  }

  private build(): Mesh {
    if (this.sheet) return this.sheet;
    // In the illustration's own frame (draftingSurface.ts: x across its 0.6 m, z its
    // 0.42 m, y up off the board), scaled out of the anchor's scale.
    const m = 1 / Math.abs(this.paper.scaling.x || 1);
    const sheet = new Mesh("studio_call_sketch", this.scene);
    sheet.parent = this.paper;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const nx = 18;
    const nz = 24;
    // Put down a little askew, towards the right-hand, pencilled half of the drawing.
    const angle = 0.21;
    // The illustration's local x runs right to left as Sora sees it (its UVs are flipped).
    const ox = -0.1;
    const oz = -0.02;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    for (let j = 0; j <= nz; j++)
      for (let i = 0; i <= nx; i++) {
        const u = i / nx;
        const v = j / nz;
        const x = (u - 0.5) * SHEET.w;
        const z = (v - 0.5) * SHEET.h;
        // Loose paper: the corners lift, the far edge curls a little where it was rolled.
        const corner = (Math.abs(u - 0.5) * 2) ** 6 * (Math.abs(v - 0.5) * 2) ** 6;
        const curl = Math.max(0, v - 0.86) ** 2 * 0.09;
        const y = 0.0026 + corner * 0.0035 + curl;
        positions.push((ox + x * c - z * s) * m, y * m, (oz + x * s + z * c) * m);
        uvs.push(1 - u, v);
        if (i < nx && j < nz) {
          const a = j * (nx + 1) + i;
          indices.push(a, a + 1, a + nx + 1, a + 1, a + nx + 2, a + nx + 1);
        }
      }
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    const data = new VertexData();
    Object.assign(data, { positions, indices, normals, uvs });
    data.applyToMesh(sheet);
    const mat = new PBRMaterial("M_studio_call_sketch", this.scene);
    const texture = new Texture(
      `${import.meta.env.BASE_URL}assets/ep1/drafting/sora_call.jpg`,
      this.scene,
    );
    texture.anisotropicFilteringLevel = 16;
    mat.albedoTexture = texture;
    mat.albedoColor = Color3.White();
    mat.metallic = 0;
    // Cartridge paper: matt, the graphite on it hardly shinier.
    mat.roughness = 0.9;
    mat.backFaceCulling = false;
    mat.maxSimultaneousLights = 8;
    sheet.material = mat;
    sheet.isPickable = false;
    sheet.receiveShadows = true;
    sheet.setEnabled(false);
    this.sheet = sheet;
    return sheet;
  }
}
