import { Constants } from "@babylonjs/core/Engines/constants";
import type { Scene } from "@babylonjs/core/scene";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { OLD_SHRINE } from "../data/oldForest";
import { forestHeight } from "../data/oldForestPath";
import { RITUAL_SHADOW_LOCAL, shrineWorld } from "../data/ritual";
import { ritualShadow } from "../data/neakTa";
import type { NeakTa } from "../entities/NeakTa";
import { ghostSmootherstep } from "../entities/whiteGhostLook";

/**
 * Full-height shadow plane directly before the old forest shrine's open doors and carved gable,
 * extending from just above the front step (`bottom: 0.14`) up past the roof eaves so the looming
 * guardian shadow climbs smoothly from the open doorway over the carved face without clipping.
 */
const PANE = { width: 2.65, bottom: 0.14, height: 2.8, topLift: 0.42 } as const;
/** High-resolution silhouette canvas for silky-smooth candlelight penumbra and smoky tendrils. */
const PICTURE = { width: 768, height: 1280, metresHigh: 2.35, foot: 0.04 } as const;

/**
 * The Neak Ta's shadow on the abandoned forest shrine's open doors and carved gable while the seal
 * burns, thrown from behind Sora: a smooth, multi-layered candlelight umbra + drifting dark-smoke
 * penumbra projected from his 3D silhouette (with seamless torso fill and feathered floor fade so
 * edges never cut off), plus faint eerie eye hollows that emerge as his shadow climbs the doorway.
 */
export class RitualShadow {
  readonly mesh: Mesh;
  private readonly auraMesh: Mesh;
  private readonly eyesMesh: Mesh;
  private readonly coreTex: DynamicTexture;
  private readonly auraTex: DynamicTexture;
  private readonly eyesTex: DynamicTexture;
  private readonly coreMat: StandardMaterial;
  private readonly auraMat: StandardMaterial;
  private readonly eyesMat: StandardMaterial;
  private fadeOut = -1;
  private lastK = 0;
  private lastTime = 0;

  constructor(
    scene: Scene,
    figure: NeakTa,
    groundAt: (x: number, z: number) => number = forestHeight,
  ) {
    const { core, aura, eyes } = drawShadowLayers(scene, figure);
    this.coreTex = core;
    this.auraTex = aura;
    this.eyesTex = eyes;

    this.coreMat = makeShadowMat("M_ritual_neakta_shadow_core", scene, this.coreTex, "#030205");
    this.auraMat = makeShadowMat("M_ritual_neakta_shadow_aura", scene, this.auraTex, "#09050b");
    this.eyesMat = makeEyesMat("M_ritual_neakta_shadow_eyes", scene, this.eyesTex);

    const base = shrineWorld(RITUAL_SHADOW_LOCAL.x, 0, RITUAL_SHADOW_LOCAL.z, groundAt);
    const midY = base.y + PANE.bottom + PANE.height / 2;
    const facingYaw = OLD_SHRINE.yaw + Math.PI;
    const nx = Math.sin(OLD_SHRINE.yaw);
    const nz = Math.cos(OLD_SHRINE.yaw);

    this.mesh = CreatePlane(
      "ritual_neakta_shadow",
      { width: PANE.width, height: PANE.height, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    this.mesh.position.set(base.x, midY, base.z);
    this.mesh.rotation.y = facingYaw;
    this.mesh.material = this.coreMat;
    this.mesh.isPickable = false;
    this.mesh.setEnabled(false);

    // Wider creeping smoky penumbra layer with subtle firelight phase lag
    this.auraMesh = CreatePlane(
      "ritual_neakta_shadow_aura",
      { width: PANE.width * 1.08, height: PANE.height * 1.04, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    this.auraMesh.position.set(base.x + nx * 0.032, midY, base.z + nz * 0.032);
    this.auraMesh.rotation.y = facingYaw;
    this.auraMesh.material = this.auraMat;
    this.auraMesh.isPickable = false;
    this.auraMesh.setEnabled(false);

    // Chilling pale-amber eye pinpricks emerging faintly inside the head shadow once it looms high
    this.eyesMesh = CreatePlane(
      "ritual_neakta_shadow_eyes",
      { width: PANE.width, height: PANE.height, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    this.eyesMesh.position.set(base.x + nx * 0.016, midY, base.z + nz * 0.016);
    this.eyesMesh.rotation.y = facingYaw;
    this.eyesMesh.material = this.eyesMat;
    this.eyesMesh.isPickable = false;
    this.eyesMesh.setEnabled(false);
  }

  /** `k` is how far through the ritual (0..1); `time` keeps him breathing and firelight quivering. */
  update(k: number, time: number, fadeScale = 1): void {
    this.lastK = k;
    this.lastTime = time;
    const { height, top: rawTop, dark } = ritualShadow(k);
    const scale = Math.max(0, Math.min(1, fadeScale));
    const top = rawTop + PANE.topLift;
    const breath = 1 + 0.015 * Math.sin(time * 1.35) + 0.006 * Math.sin(time * 2.9);
    const lean = 0.02 * Math.sin(time * 0.78) * (0.25 + 0.75 * k);
    const flicker =
      0.008 * Math.sin(time * 9.7) + 0.005 * Math.sin(time * 17.3) + 0.0025 * Math.cos(time * 26.1);

    // Core umbra projected smoothly onto the open shrine doors and carved gable down to the steps
    const high = (PICTURE.metresHigh * height * breath) / 2;
    const wide = (high * PICTURE.width) / PICTURE.height;
    this.coreTex.uScale = PANE.width / wide;
    this.coreTex.vScale = PANE.height / high;
    this.coreTex.uOffset = 0.5 - this.coreTex.uScale / 2 + (lean + flicker) / wide;
    const crown = (2 + PICTURE.foot) / PICTURE.metresHigh;
    this.coreTex.vOffset = crown - (top - PANE.bottom) / high;
    this.coreMat.alpha = Math.min(0.95, dark * scale * (0.94 + 2.8 * flicker));

    // Synchronize the eerie eye hollows with the head umbra, revealing them gradually past k = 0.32
    this.eyesTex.uScale = this.coreTex.uScale;
    this.eyesTex.vScale = this.coreTex.vScale;
    this.eyesTex.uOffset = this.coreTex.uOffset;
    this.eyesTex.vOffset = this.coreTex.vOffset;
    const eyeReveal = Math.max(0, Math.min(1, (k - 0.32) / 0.42));
    this.eyesMat.alpha = eyeReveal * dark * scale * (0.26 + 0.1 * Math.sin(time * 3.8 + 0.7));

    // Creeping smoky penumbra that breathes and sways just behind the firelight
    const auraHigh = high * (1.045 + 0.016 * Math.sin(time * 1.9));
    const auraWide = (auraHigh * PICTURE.width) / PICTURE.height;
    const auraFlicker = -flicker * 1.5 + 0.013 * Math.cos(time * 5.2);
    this.auraTex.uScale = (PANE.width * 1.08) / auraWide;
    this.auraTex.vScale = (PANE.height * 1.04) / auraHigh;
    this.auraTex.uOffset = 0.5 - this.auraTex.uScale / 2 + (lean * 1.35 + auraFlicker) / auraWide;
    this.auraTex.vOffset = crown - (top + 0.03 * Math.sin(time * 1.6) - PANE.bottom) / auraHigh;
    this.auraMat.alpha = Math.min(0.76, dark * scale * 0.72 * (0.88 + 0.12 * Math.sin(time * 5.9)));
  }

  /** Smoothly dissolves the looming shadow off the shrine doors like dying fire-smoke (0.8 s). */
  dismiss(): void {
    if (!this.mesh.isEnabled() || this.fadeOut >= 0) return;
    this.fadeOut = 0;
  }

  /** True while smoothly dissolving after a ritual ends or aborts. */
  get dismissing(): boolean {
    return this.fadeOut >= 0;
  }

  stepDismiss(dt: number): void {
    if (this.fadeOut < 0) return;
    this.fadeOut += dt;
    const span = 0.8;
    const scale = 1 - ghostSmootherstep(this.fadeOut / span);
    this.update(this.lastK, this.lastTime + dt, scale);
    if (this.fadeOut >= span) {
      this.fadeOut = -1;
      this.setEnabled(false);
    }
  }

  setEnabled(on: boolean): void {
    if (on) this.fadeOut = -1;
    this.mesh.setEnabled(on);
    this.auraMesh.setEnabled(on);
    this.eyesMesh.setEnabled(on);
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

function makeEyesMat(name: string, scene: Scene, opacity: DynamicTexture): StandardMaterial {
  const mat = new StandardMaterial(name, scene);
  mat.diffuseColor = Color3.Black();
  mat.specularColor = Color3.Black();
  mat.emissiveColor = Color3.FromHexString("#d9c298");
  mat.disableLighting = true;
  mat.opacityTexture = opacity;
  mat.backFaceCulling = false;
  mat.disableDepthWrite = true;
  mat.alphaMode = Constants.ALPHA_ADD;
  return mat;
}

/**
 * Projects Neak Ta's 3D silhouette into three smooth high-resolution shadow layers:
 * - `core`: deep, silky candlelight umbra with solid torso/neck fill (no jagged mesh gaps or bow cutouts)
 *           and smooth feathered lower skirt so it dissolves cleanly into the shadows near the floor
 * - `aura`: wide smoky penumbra with layered organic ink-smoke tendrils drifting off his shoulders & crown
 * - `eyes`: tiny, haunting sunken eye pinpricks centered inside his looming skull silhouette
 */
function drawShadowLayers(
  scene: Scene,
  figure: NeakTa,
): { core: DynamicTexture; aura: DynamicTexture; eyes: DynamicTexture } {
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
  const eyes = makeDyn("T_ritual_neakta_shadow_eyes");
  if (typeof document === "undefined") return { core, aura, eyes };

  const hard = document.createElement("canvas");
  hard.width = width;
  hard.height = height;
  const pen = hard.getContext("2d");
  if (!pen) return { core, aura, eyes };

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

  // Fill the inner torso/shoulders solidly so no cloth-knot/bow cutout or polygon seam shows through,
  // and extend his lower robes cleanly to the canvas base so there is never a hard silhouette step.
  const topY = Math.max(76, Math.min(height * 0.24, headMinY));
  pen.fillStyle = "#fff";
  pen.beginPath();
  pen.ellipse(width * 0.5, topY + 280, width * 0.155, 190, 0, 0, Math.PI * 2);
  pen.fill();
  pen.beginPath();
  pen.moveTo(width * 0.34, topY + 420);
  pen.lineTo(width * 0.66, topY + 420);
  pen.lineTo(width * 0.72, height);
  pen.lineTo(width * 0.28, height);
  pen.closePath();
  pen.fill();

  // Softened intermediate silhouette canvas so every edge is organically smooth like real lantern shadow
  const smooth = document.createElement("canvas");
  smooth.width = width;
  smooth.height = height;
  const sCtx = smooth.getContext("2d");
  if (sCtx) {
    sCtx.filter = "blur(10px)";
    sCtx.drawImage(hard, 0, 0);
    sCtx.filter = "blur(4px)";
    sCtx.globalAlpha = 0.85;
    sCtx.drawImage(hard, 0, 0);
  }

  // 1. Core umbra: silky candlelight penumbra with gentle vertical feather near the bottom edge
  const coreCtx = core.getContext() as CanvasRenderingContext2D;
  coreCtx.clearRect(0, 0, width, height);
  coreCtx.save();
  coreCtx.filter = "blur(9px)";
  coreCtx.globalAlpha = 0.88;
  coreCtx.drawImage(smooth, 0, 0);
  coreCtx.filter = "blur(4.5px)";
  coreCtx.globalAlpha = 0.78;
  coreCtx.drawImage(smooth, 0, 0);
  // Soft vertical alpha feather at very bottom and top so the shadow never hits a hard plane edge
  coreCtx.filter = "none";
  coreCtx.globalCompositeOperation = "destination-in";
  const vMask = coreCtx.createLinearGradient(0, 0, 0, height);
  vMask.addColorStop(0, "rgba(255,255,255,0)");
  vMask.addColorStop(0.05, "rgba(255,255,255,1)");
  vMask.addColorStop(0.84, "rgba(255,255,255,1)");
  vMask.addColorStop(0.95, "rgba(255,255,255,0.45)");
  vMask.addColorStop(1, "rgba(255,255,255,0)");
  coreCtx.fillStyle = vMask;
  coreCtx.fillRect(0, 0, width, height);
  coreCtx.restore();
  core.update(true);

  // 2. Outer haunting smoky penumbra + organic dark incense-smoke wisps curling off his shoulders & crown
  const auraCtx = aura.getContext() as CanvasRenderingContext2D;
  auraCtx.clearRect(0, 0, width, height);
  auraCtx.save();
  auraCtx.filter = "blur(24px)";
  auraCtx.globalAlpha = 0.76;
  auraCtx.drawImage(smooth, 0, 0);

  auraCtx.filter = "blur(13px)";
  auraCtx.lineCap = "round";
  const tendrils: readonly [number, number, number, number, number, number, number][] = [
    [width * 0.32, topY + 185, width * 0.22, topY + 86, width * 0.27, topY - 18, 28],
    [width * 0.68, topY + 185, width * 0.78, topY + 82, width * 0.73, topY - 20, 28],
    [width * 0.42, topY + 62, width * 0.36, topY - 24, width * 0.43, topY - 82, 20],
    [width * 0.58, topY + 62, width * 0.64, topY - 22, width * 0.57, topY - 78, 20],
    [width * 0.24, topY + 370, width * 0.15, topY + 265, width * 0.21, topY + 170, 24],
    [width * 0.76, topY + 370, width * 0.85, topY + 270, width * 0.79, topY + 175, 24],
    [width * 0.27, topY + 560, width * 0.19, topY + 460, width * 0.23, topY + 365, 26],
    [width * 0.73, topY + 560, width * 0.81, topY + 465, width * 0.77, topY + 370, 26],
  ];
  for (const [x0, y0, cx, cy, x1, y1, lw] of tendrils) {
    const grad = auraCtx.createLinearGradient(x0, y0, x1, y1);
    grad.addColorStop(0, "rgba(255,255,255,0.58)");
    grad.addColorStop(0.55, "rgba(255,255,255,0.24)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    auraCtx.strokeStyle = grad;
    auraCtx.lineWidth = lw;
    auraCtx.beginPath();
    auraCtx.moveTo(x0, y0);
    auraCtx.quadraticCurveTo(cx, cy, x1, y1);
    auraCtx.stroke();
  }
  // Feather bottom & edges of aura cleanly so no seam is ever visible
  auraCtx.filter = "none";
  auraCtx.globalCompositeOperation = "destination-in";
  const aMask = auraCtx.createLinearGradient(0, 0, 0, height);
  aMask.addColorStop(0, "rgba(255,255,255,0)");
  aMask.addColorStop(0.06, "rgba(255,255,255,1)");
  aMask.addColorStop(0.82, "rgba(255,255,255,1)");
  aMask.addColorStop(0.95, "rgba(255,255,255,0.4)");
  aMask.addColorStop(1, "rgba(255,255,255,0)");
  auraCtx.fillStyle = aMask;
  auraCtx.fillRect(0, 0, width, height);
  auraCtx.restore();
  aura.update(true);

  // 3. Faint eerie sunken eye pinpricks inside the looming guardian skull
  const eyesCtx = eyes.getContext() as CanvasRenderingContext2D;
  eyesCtx.clearRect(0, 0, width, height);
  const eyeY = topY + 78;
  for (const ex of [width * 0.468, width * 0.532]) {
    const g = eyesCtx.createRadialGradient(ex, eyeY, 1.5, ex, eyeY, 13);
    g.addColorStop(0, "rgba(255,255,255,0.92)");
    g.addColorStop(0.35, "rgba(255,245,220,0.42)");
    g.addColorStop(1, "rgba(255,245,220,0)");
    eyesCtx.fillStyle = g;
    eyesCtx.beginPath();
    eyesCtx.arc(ex, eyeY, 13, 0, Math.PI * 2);
    eyesCtx.fill();
  }
  eyes.update(true);

  return { core, aura, eyes };
}
