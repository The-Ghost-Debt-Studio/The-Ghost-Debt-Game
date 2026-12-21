import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";

/** Wet bare footprints on the bricks by the well (PreaySightings). */
export function wetFootprintMaterial(scene: Scene, name: string): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  // Dark glistening water-soaked mud print (catches lantern specular, never pale grey!)
  mat.albedoColor = new Color3(0.013, 0.012, 0.011);
  mat.emissiveColor = new Color3(0.0025, 0.0032, 0.0038);
  mat.roughness = 0.03;
  mat.metallic = 0.14;
  mat.clearCoat.isEnabled = true;
  mat.clearCoat.intensity = 1.0;
  mat.clearCoat.roughness = 0.03;
  mat.environmentIntensity = 2.2;
  if (typeof document !== "undefined") {
    mat.opacityTexture = wetFootprintAlpha(scene);
  }
  mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  mat.alpha = 0.8;
  mat.maxSimultaneousLights = 8;
  return mat;
}

/** Anatomically sculpted wet bare human footprint alpha mask (plantar Bézier curve, toes & wet droplets). */
function wetFootprintAlpha(scene: Scene): DynamicTexture {
  const w = 128;
  const h = 256;
  const tex = new DynamicTexture("T_well_wet_footprint", { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, w, h);

  // Soft wet halo edge for natural water soak into brick/earth
  ctx.save();
  ctx.shadowColor = "rgba(255,255,255,0.55)";
  ctx.shadowBlur = 7;
  ctx.fillStyle = "rgba(255,255,255,0.92)";

  // Continuous anatomical sole silhouette: heel -> hollow medial arch -> flared ball of foot
  ctx.beginPath();
  ctx.moveTo(64, 232);
  ctx.bezierCurveTo(44, 232, 42, 206, 48, 186); // medial heel
  ctx.bezierCurveTo(54, 166, 62, 152, 54, 128); // concave inner arch
  ctx.bezierCurveTo(46, 108, 30, 96, 36, 76); // big-toe ball
  ctx.bezierCurveTo(44, 62, 74, 66, 94, 86); // outer ball sweep
  ctx.bezierCurveTo(100, 108, 92, 146, 86, 178); // lateral outer edge
  ctx.bezierCurveTo(84, 204, 84, 232, 64, 232); // lateral heel
  ctx.closePath();
  ctx.fill();

  // Five anatomically proportioned & naturally splayed toes
  const toes: readonly [number, number, number, number, number][] = [
    [39, 44, 11.5, 15.5, 0.12],
    [59, 42, 7.2, 11.5, 0.08],
    [74, 48, 6.2, 10.0, 0.14],
    [87, 57, 5.4, 8.6, 0.22],
    [97, 70, 4.6, 7.2, 0.3],
  ];
  for (const [tx, ty, rx, ry, rot] of toes) {
    ctx.beginPath();
    ctx.ellipse(tx, ty, rx, ry, rot, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // Tiny scattered water droplets splashed around the stepping edge
  const rand = seededRandom(4409);
  for (let i = 0; i < 18; i++) {
    const dx = 22 + rand() * 84;
    const dy = 24 + rand() * 212;
    const dr = 1.6 + rand() * 2.4;
    ctx.fillStyle = `rgba(255,255,255,${0.25 + rand() * 0.45})`;
    ctx.beginPath();
    ctx.arc(dx, dy, dr, 0, Math.PI * 2);
    ctx.fill();
  }
  tex.hasAlpha = true;
  tex.getAlphaFromRGB = true;
  tex.update();
  return tex;
}

/** The ragged edge of water soaked into brick and laterite: dark in, broken at the edge. */
export function wetPatch(scene: Scene): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture("T_well_wet_patch", { width: size, height: size }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, size, size);
  const rand = seededRandom(19331);
  for (let i = 0; i < 70; i++) {
    const r = size * (0.05 + rand() * 0.14);
    const a = rand() * Math.PI * 2;
    const dist = rand() ** 0.7 * size * 0.32;
    const x = size / 2 + Math.cos(a) * dist * 1.2;
    const y = size / 2 + Math.sin(a) * dist * 0.85;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, `rgba(255,255,255,${0.35 + rand() * 0.4})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  tex.hasAlpha = true;
  tex.getAlphaFromRGB = true;
  tex.update();
  return tex;
}
