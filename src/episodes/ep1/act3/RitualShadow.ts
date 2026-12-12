import { Constants } from "@babylonjs/core/Engines/constants";
import type { Scene } from "@babylonjs/core/scene";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { ritualShadow } from "../data/neakTa";
import type { NeakTa } from "../entities/NeakTa";

/**
 * Just before the wreath and Sok's portrait (funeral_under.py: WREATH), the one bright thing in
 * front of Sora, up to the floor joists. Everything behind it but the flowers, the photograph and
 * the canopy's cloth is black already, so the shadow is seen only on them. (The printed cloth
 * behind the coffin is hidden from the burner by the wreath.)
 */
const PANE = { x: -1.5, z: -15.86, width: 2.4, bottom: 0.3, height: 2 } as const;
/** The silhouette's picture: pixels, and the metres of him it covers. */
const PICTURE = { width: 256, height: 512, metresHigh: 2.2, foot: 0.06 } as const;

/**
 * The Neak Ta's shadow on Sok's wreath and portrait while the seal burns, thrown from behind
 * Sora: his own outline, soft at its edges, drawn once from the figure as he stands. It climbs
 * and grows as he comes nearer her back (data/neakTa ritualShadow).
 */
export class RitualShadow {
  readonly mesh: Mesh;
  private readonly picture: DynamicTexture;
  private readonly material: StandardMaterial;

  constructor(scene: Scene, figure: NeakTa) {
    this.picture = drawOutline(scene, figure);
    const mat = new StandardMaterial("M_ritual_neakta_shadow", scene);
    mat.diffuseColor = Color3.Black();
    mat.specularColor = Color3.Black();
    mat.emissiveColor = Color3.Black();
    mat.disableLighting = true;
    mat.opacityTexture = this.picture;
    mat.backFaceCulling = false;
    mat.disableDepthWrite = true;
    mat.alphaMode = Constants.ALPHA_COMBINE;
    this.material = mat;
    this.mesh = CreatePlane(
      "ritual_neakta_shadow",
      { width: PANE.width, height: PANE.height, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    this.mesh.position.set(PANE.x, PANE.bottom + PANE.height / 2, PANE.z);
    this.mesh.rotation.y = Math.PI;
    this.mesh.material = mat;
    this.mesh.isPickable = false;
    this.mesh.setEnabled(false);
  }

  /** `k` is how far through the ritual (0..1); `time` keeps him breathing and the flame moving. */
  update(k: number, time: number): void {
    const { height, top, dark } = ritualShadow(k);
    const breath = 1 + 0.008 * Math.sin(time * 1.5);
    const flicker = 0.006 * Math.sin(time * 9.1) + 0.004 * Math.sin(time * 14.7);
    // The picture's window on the pane (Babylon scales a texture about its corner).
    const high = (PICTURE.metresHigh * height * breath) / 2;
    const wide = (high * PICTURE.width) / PICTURE.height;
    this.picture.uScale = PANE.width / wide;
    this.picture.vScale = PANE.height / high;
    this.picture.uOffset = 0.5 - this.picture.uScale / 2 + flicker / wide;
    const crown = (2 + PICTURE.foot) / PICTURE.metresHigh;
    this.picture.vOffset = crown - (top - PANE.bottom) / high;
    this.material.alpha = dark * (0.95 + 4 * flicker);
  }

  setEnabled(on: boolean): void {
    this.mesh.setEnabled(on);
  }
}

/** The figure's outline from in front, as a soft white-on-clear picture. */
function drawOutline(scene: Scene, figure: NeakTa): DynamicTexture {
  const { width, height, metresHigh, foot } = PICTURE;
  const texture = new DynamicTexture(
    "T_ritual_neakta_shadow",
    { width, height },
    scene,
    false,
    Texture.BILINEAR_SAMPLINGMODE,
  );
  texture.hasAlpha = true;
  texture.wrapU = Texture.CLAMP_ADDRESSMODE;
  texture.wrapV = Texture.CLAMP_ADDRESSMODE;
  if (typeof document === "undefined") return texture;
  const hard = document.createElement("canvas");
  hard.width = width;
  hard.height = height;
  const pen = hard.getContext("2d");
  if (!pen) return texture;
  const scale = height / metresHigh;
  figure.place(Vector3.Zero(), { x: 0, z: 1 });
  pen.fillStyle = "#fff";
  pen.beginPath();
  const at = new Vector3();
  for (const mesh of figure.meshes) {
    if (!mesh.getTotalVertices()) continue;
    const world = mesh.computeWorldMatrix(true);
    mesh.skeleton?.prepare(true);
    const positions = mesh.getPositionData(true);
    const indices = mesh.getIndices();
    if (!positions || !indices) continue;
    const flat = new Float32Array((positions.length / 3) * 2);
    for (let i = 0; i < positions.length / 3; i++) {
      Vector3.TransformCoordinatesFromFloatsToRef(
        positions[i * 3],
        positions[i * 3 + 1],
        positions[i * 3 + 2],
        world,
        at,
      );
      flat[i * 2] = width / 2 + at.x * scale;
      flat[i * 2 + 1] = height - (at.y + foot) * scale;
    }
    for (let i = 0; i < indices.length; i += 3) {
      if (i % 1500 === 0) {
        pen.fill();
        pen.beginPath();
      }
      const a = indices[i] * 2;
      let b = indices[i + 1] * 2;
      let c = indices[i + 2] * 2;
      // All one way round, or his back would cancel his front.
      const ax = flat[a];
      const ay = flat[a + 1];
      if ((flat[b] - ax) * (flat[c + 1] - ay) < (flat[c] - ax) * (flat[b + 1] - ay))
        [b, c] = [c, b];
      pen.moveTo(flat[a], flat[a + 1]);
      pen.lineTo(flat[b], flat[b + 1]);
      pen.lineTo(flat[c], flat[c + 1]);
      pen.closePath();
    }
  }
  pen.fill();
  // Candlelight is no point: the same outline laid down in rings, each a little paler.
  const soft = texture.getContext() as CanvasRenderingContext2D;
  soft.clearRect(0, 0, width, height);
  soft.globalCompositeOperation = "lighter";
  const rings = [
    { r: 0, n: 1 },
    { r: 2.2, n: 8 },
    { r: 4.6, n: 12 },
    { r: 7.4, n: 16 },
  ];
  soft.globalAlpha = 1 / rings.reduce((sum, ring) => sum + ring.n, 0);
  for (const { r, n } of rings)
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      soft.drawImage(hard, Math.cos(a) * r, Math.sin(a) * r);
    }
  texture.update(true);
  return texture;
}
