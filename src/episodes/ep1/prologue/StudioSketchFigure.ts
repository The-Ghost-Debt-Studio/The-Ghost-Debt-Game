import type { Scene } from "@babylonjs/core/scene";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";

/**
 * The woman in Sora's drawing (beat 2 onwards). The Wat Phnom illustration on the
 * drafting table is inked on the left and only pencilled on the right; she comes into
 * the pencilled half in graphite, a little nearer each time Sora looks (drawn by
 * tools/drawings/studioHaunt.mjs with the illustration's own pencil). Each stage lies
 * over the sheet on a copy of its surface, so she curls with the paper and takes the
 * desk lamp's light the way the drawing does; graphite has a faint sheen.
 */
export class StudioSketchFigure {
  private overlay: Mesh | null = null;
  private readonly material: PBRMaterial;
  private readonly textures: Texture[] = [];
  private shown = 0;
  /** The middle of the sheet, for where Sora looks. */
  readonly centre: Vector3;

  constructor(
    scene: Scene,
    private readonly paper: AbstractMesh,
  ) {
    paper.computeWorldMatrix(true);
    this.centre = paper.getBoundingInfo().boundingBox.centerWorld.clone();
    this.material = new PBRMaterial("M_studio_drawing_figure", scene);
    this.material.albedoColor = Color3.White();
    this.material.useAlphaFromAlbedoTexture = true;
    this.material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.material.metallic = 0;
    // Graphite is a little glossier than the cotton under it.
    this.material.roughness = 0.62;
    this.material.zOffset = -1;
    this.material.backFaceCulling = false;
    this.material.maxSimultaneousLights = 8;
    for (let k = 1; k <= 3; k++) {
      const texture = new Texture(
        `${import.meta.env.BASE_URL}assets/ep1/drafting/figure_${k}.png`,
        scene,
      );
      texture.hasAlpha = true;
      texture.anisotropicFilteringLevel = 16;
      this.textures.push(texture);
    }
  }

  /** Her surface: a copy of the cotton sheet (made by InkMarks after this). */
  private surface(): Mesh | null {
    if (this.overlay) return this.overlay;
    const sheet = this.paper
      .getChildMeshes(true)
      .find((m) => m.name === "studio_cotton_drawing_sheet") as Mesh | undefined;
    if (!sheet) return null;
    const m = 1 / Math.abs(this.paper.scaling.x || 1);
    const overlay = sheet.clone("studio_drawing_figure", sheet.parent);
    overlay.position.y += 0.00025 * m;
    overlay.material = this.material;
    overlay.isPickable = false;
    overlay.receiveShadows = true;
    overlay.setEnabled(false);
    this.overlay = overlay;
    return overlay;
  }

  /** How far she has come (0 none, 1–3). */
  get stage(): number {
    return this.shown;
  }

  /** Puts her at `stage` (only ever called while the sheet is out of Sora's sight). */
  show(stage: number): void {
    const k = Math.max(0, Math.min(3, Math.round(stage)));
    this.shown = k;
    const overlay = this.surface();
    if (!overlay) return;
    if (k === 0) return void overlay.setEnabled(false);
    this.material.albedoTexture = this.textures[k - 1];
    overlay.setEnabled(true);
  }

  /** For the warm-up: shows her once so her material is built; returns the undo. */
  warm(): () => void {
    const overlay = this.surface();
    if (!overlay || overlay.isEnabled()) return () => undefined;
    this.material.albedoTexture = this.textures[0];
    overlay.setEnabled(true);
    return () => this.show(this.shown);
  }
}
