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
 * the canopy's cloth is black already, so the shadow is seen only on them.
 */
const PANE = { x: -1.5, z: -15.86, width: 2.5, bottom: 0.28, height: 2.08 } as const;
/** High-resolution silhouette canvas so guardian shoulders, head, hands and tendrils read crisply. */
const PICTURE = { width: 512, height: 1024, metresHigh: 2.25, foot: 0.06 } as const;

/**
 * The Neak Ta's shadow on Sok's wreath and portrait while the seal burns, thrown from behind
 * Sora: a high-detail two-layer umbra + creeping misty penumbra drawn directly from his 3D form,
 * complete with organic smoky shoulder tendrils and firelight tremble as it climbs over Sok's face.
 */
export class RitualShadow {
  readonly mesh: Mesh;
  private readonly auraMesh: Mesh;
  private readonly coreTex: DynamicTexture;
  private readonly auraTex: DynamicTexture;
  private readonly coreMat: StandardMaterial;
  private readonly auraMat: StandardMaterial;

  constructor(scene: Scene, figure: NeakTa) {
    const { core, aura } = drawShadowLayers(scene, figure);
    this.coreTex = core;
    this.auraTex = aura;

    this.coreMat = makeShadowMat("M_ritual_neakta_shadow_core", scene, this.coreTex, "#040305");
    this.auraMat = makeShadowMat("M_ritual_neakta_shadow_aura", scene, this.auraTex, "#09060a");

    this.mesh = CreatePlane(
      "ritual_neakta_shadow",
      { width: PANE.width, height: PANE.height, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    this.mesh.position.set(PANE.x, PANE.bottom + PANE.height / 2, PANE.z);
    this.mesh.rotation.y = Math.PI;
    this.mesh.material = this.coreMat;
    this.mesh.isPickable = false;
    this.mesh.setEnabled(false);

    // Subtle forward penumbra/mist-tendril layer creates eerie depth & breathing sway in firelight.
    this.auraMesh = CreatePlane(
      "ritual_neakta_shadow_aura",
      { width: PANE.width * 1.06, height: PANE.height * 1.04, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    this.auraMesh.position.set(PANE.x, PANE.bottom + PANE.height / 2, PANE.z + 0.035);
    this.auraMesh.rotation.y = Math.PI;
    this.auraMesh.material = this.auraMat;
    this.auraMesh.isPickable = false;
    this.auraMesh.setEnabled(false);
  }

  /** `k` is how far through the ritual (0..1); `time` keeps him breathing and firelight quivering. */
  update(k: number, time: number): void {
    const { height, top, dark } = ritualShadow(k);
    const breath = 1 + 0.014 * Math.sin(time * 1.45) + 0.006 * Math.sin(time * 3.1);
    const lean = 0.018 * Math.sin(time * 0.85) * (0.3 + 0.7 * k);
    const flicker =
      0.009 * Math.sin(time * 10.3) + 0.006 * Math.sin(time * 17.9) + 0.003 * Math.cos(time * 27.4);

    // Core umbra projected directly onto the wreath and photograph
    const high = (PICTURE.metresHigh * height * breath) / 2;
    const wide = (high * PICTURE.width) / PICTURE.height;
    this.coreTex.uScale = PANE.width / wide;
    this.coreTex.vScale = PANE.height / high;
    this.coreTex.uOffset = 0.5 - this.coreTex.uScale / 2 + (lean + flicker) / wide;
    const crown = (2 + PICTURE.foot) / PICTURE.metresHigh;
    this.coreTex.vOffset = crown - (top - PANE.bottom) / high;
    this.coreMat.alpha = Math.min(0.97, dark * (0.96 + 3.2 * flicker));

    // Slightly wider creeping smoky aura that trails the firelight with a tiny phase lag
    const auraHigh = high * (1.035 + 0.015 * Math.sin(time * 2.1));
    const auraWide = (auraHigh * PICTURE.width) / PICTURE.height;
    const auraFlicker = -flicker * 1.6 + 0.012 * Math.cos(time * 5.7);
    this.auraTex.uScale = (PANE.width * 1.06) / auraWide;
    this.auraTex.vScale = (PANE.height * 1.04) / auraHigh;
    this.auraTex.uOffset = 0.5 - this.auraTex.uScale / 2 + (lean * 1.35 + auraFlicker) / auraWide;
    this.auraTex.vOffset = crown - (top + 0.03 * Math.sin(time * 1.7) - PANE.bottom) / auraHigh;
    this.auraMat.alpha = Math.min(0.72, dark * 0.68 * (0.88 + 0.14 * Math.sin(time * 6.3)));
  }

  setEnabled(on: boolean): void {
    this.mesh.setEnabled(on);
    this.auraMesh.setEnabled(on);
  }
}

function makeShadowMat(
  name: string,
  scene: Scene,
  opacity: DynamicTexture,
  tintHex: string,
): StandardMaterial {
  const mat = new StandardMaterial(name, scene);
  const tint = Color3.FromHexString(tintHex);
  mat.diffuseColor = tint;
  mat.specularColor = Color3.Black();
  mat.emissiveColor = Color3.Black();
  mat.disableLighting = true;
  mat.opacityTexture = opacity;
  mat.backFaceCulling = false;
  mat.disableDepthWrite = true;
  mat.alphaMode = Constants.ALPHA_COMBINE;
  return mat;
}

/**
 * Projects Neak Ta's actual 3D silhouette into two high-resolution shadow maps:
 * - `core`: crisp dark umbra showing head tilt, broad guardian shoulders, tense arms and sampot folds
 * - `aura`: wider smoky penumbra with subtle rising dark wisps curling from his crown & shoulders
 */
function drawShadowLayers(
  scene: Scene,
  figure: NeakTa,
): { core: DynamicTexture; aura: DynamicTexture } {
  const { width, height, metresHigh, foot } = PICTURE;
  const makeDyn = (name: string) => {
    const tex = new DynamicTexture(
      name,
      { width, height },
      scene,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    tex.hasAlpha = true;
    tex.wrapU = Texture.CLAMP_ADDRESSMODE;
    tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    return tex;
  };
  const core = makeDyn("T_ritual_neakta_shadow_core");
  const aura = makeDyn("T_ritual_neakta_shadow_aura");
  if (typeof document === "undefined") return { core, aura };

  const hard = document.createElement("canvas");
  hard.width = width;
  hard.height = height;
  const pen = hard.getContext("2d");
  if (!pen) return { core, aura };

  const scale = height / metresHigh;
  figure.place(Vector3.Zero(), { x: 0, z: 1 });
  pen.fillStyle = "#fff";
  pen.beginPath();
  const at = new Vector3();
  let headMinY: number = height;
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
      const px = width / 2 + at.x * scale;
      const py = height - (at.y + foot) * scale;
      flat[i * 2] = px;
      flat[i * 2 + 1] = py;
      if (py < headMinY) headMinY = py;
    }
    for (let i = 0; i < indices.length; i += 3) {
      if (i % 1500 === 0) {
        pen.fill();
        pen.beginPath();
      }
      const a = indices[i] * 2;
      let b = indices[i + 1] * 2;
      let c = indices[i + 2] * 2;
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

  // 1. Core umbra: tight candlelight penumbra so shoulders, head, neck, and arms read clearly
  const coreCtx = core.getContext() as CanvasRenderingContext2D;
  coreCtx.clearRect(0, 0, width, height);
  coreCtx.save();
  coreCtx.filter = "blur(3.2px)";
  coreCtx.globalAlpha = 0.92;
  coreCtx.drawImage(hard, 0, 0);
  coreCtx.filter = "blur(1.2px)";
  coreCtx.globalAlpha = 0.72;
  coreCtx.drawImage(hard, 0, 0);
  coreCtx.restore();
  // Carve subtle eerie eye-socket hollow glow contrast at the upper skull (pure black core, faint edge grain)
  core.update(true);

  // 2. Outer misty aura + creeping dark ink tendrils rising off the guardian's shoulders & crown
  const auraCtx = aura.getContext() as CanvasRenderingContext2D;
  auraCtx.clearRect(0, 0, width, height);
  auraCtx.save();
  auraCtx.filter = "blur(11px)";
  auraCtx.globalAlpha = 0.7;
  auraCtx.drawImage(hard, 0, 0);

  // Organic creeping tendrils rising along his shoulders & back like living incense smoke
  auraCtx.filter = "blur(7px)";
  auraCtx.strokeStyle = "#fff";
  auraCtx.lineCap = "round";
  const topY = Math.max(48, Math.min(height * 0.25, headMinY));
  const tendrils: readonly [number, number, number, number, number, number, number][] = [
    [width * 0.34, topY + 135, width * 0.26, topY + 60, width * 0.29, topY - 12, 16],
    [width * 0.66, topY + 135, width * 0.74, topY + 58, width * 0.71, topY - 14, 16],
    [width * 0.42, topY + 42, width * 0.38, topY - 18, width * 0.44, topY - 58, 12],
    [width * 0.58, topY + 42, width * 0.63, topY - 16, width * 0.57, topY - 54, 12],
    [width * 0.26, topY + 280, width * 0.19, topY + 210, width * 0.23, topY + 140, 14],
    [width * 0.74, topY + 280, width * 0.81, topY + 215, width * 0.77, topY + 145, 14],
  ];
  for (const [x0, y0, cx, cy, x1, y1, lw] of tendrils) {
    const grad = auraCtx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, "rgba(255,255,255,0.62)");
    grad.addColorStop(0.55, "rgba(255,255,255,0.28)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    auraCtx.strokeStyle = grad;
    auraCtx.lineWidth = lw;
    auraCtx.beginPath();
    auraCtx.moveTo(x0, y0);
    auraCtx.quadraticCurveTo(cx, cy, x1, y1);
    auraCtx.stroke();
  }
  auraCtx.restore();
  aura.update(true);

  return { core, aura };
}
