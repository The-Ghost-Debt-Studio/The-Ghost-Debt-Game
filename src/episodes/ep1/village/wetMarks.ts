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

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How hard a bare right foot presses at (u, v), 0-1 each, toes at v = 0: heel, outer edge, ball, toes. */
function footPressure(u: number, v: number): number {
  const blob = (x: number, y: number, rx: number, ry: number) =>
    Math.exp(-(((u - x) / rx) ** 2 + ((v - y) / ry) ** 2) * 1.6);
  return (
    1.05 * blob(0.49, 0.85, 0.2, 0.12) +
    0.85 * blob(0.59, 0.62, 0.17, 0.22) +
    0.95 * blob(0.38, 0.34, 0.2, 0.1) +
    0.9 * blob(0.63, 0.38, 0.2, 0.11) +
    1.05 * blob(0.29, 0.15, 0.1, 0.07) +
    0.95 * blob(0.47, 0.13, 0.065, 0.05) +
    0.9 * blob(0.6, 0.16, 0.06, 0.045) +
    0.85 * blob(0.71, 0.2, 0.055, 0.042) +
    0.8 * blob(0.81, 0.26, 0.05, 0.04)
  );
}

/** Smooth noise (0-1) over a print twice as long as it is wide, `cells` across. */
function valueNoise(cells: number, rand: () => number): (u: number, v: number) => number {
  const values = Array.from({ length: (cells + 1) * (2 * cells + 1) }, () => rand());
  const at = (a: number, b: number) => values[b * (cells + 1) + a];
  return (u, v) => {
    const x = u * cells;
    const y = v * 2 * cells;
    const i = Math.min(cells - 1, Math.floor(x));
    const j = Math.min(2 * cells - 1, Math.floor(y));
    const fx = smooth(0, 1, x - i);
    const fy = smooth(0, 1, y - j);
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * fx;
    const low = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
    return top + (low - top) * fy;
  };
}

/**
 * A light, wet, bare foot's print on dry boards: the wood darkened where it drank the water, the
 * planks still showing through, and a film left shining where her weight was (ShopHaunts).
 */
export function boardPrintMaterial(scene: Scene, name: string): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  mat.albedoColor = new Color3(0.016, 0.011, 0.008);
  mat.metallic = 0;
  mat.roughness = 0.12;
  mat.environmentIntensity = 0.8;
  // No shine where there is no water.
  mat.useRadianceOverAlpha = false;
  mat.useSpecularOverAlpha = false;
  mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  mat.maxSimultaneousLights = 8;
  if (typeof document === "undefined") return mat;
  const w = 192;
  const h = 384;
  const rand = seededRandom(27103);
  const coarse = valueNoise(9, rand);
  const fine = valueNoise(48, rand);
  const drops = Array.from({ length: 22 }, () => [
    rand(),
    0.04 + rand() * 0.92,
    0.006 + rand() ** 2 * 0.016,
  ]);
  const tex = new DynamicTexture(`T_${name}`, { width: w, height: h }, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const image = ctx.createImageData(w, h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const v = (y + 0.5) / h;
      const k = footPressure(u, v) + 0.18 * (coarse(u, v) - 0.5) + 0.18 * (fine(u, v) - 0.5);
      // It runs a little way along the grain before it dries.
      const grain = 0.86 + 0.28 * fine(u, v * 0.12);
      let wet = (0.52 * smooth(0.2, 0.4, k) + 0.38 * smooth(0.45, 0.95, k)) * grain;
      for (const [du, dv, r] of drops)
        wet = Math.max(wet, 0.5 * (1 - smooth(r * 0.6, r, Math.hypot(u - du, (v - dv) * 2))));
      const edge = Math.min(1, Math.min(x, w - 1 - x, y, h - 1 - y) / 8);
      image.data.set([255, 255, 255, 255 * wet * edge], (y * w + x) * 4);
    }
  ctx.putImageData(image, 0, 0);
  tex.update();
  tex.hasAlpha = true;
  mat.albedoTexture = tex;
  mat.useAlphaFromAlbedoTexture = true;
  return mat;
}

/**
 * A heavy foot's print in wet laterite clay: pressed in and wet where his weight was, its edge broken by the leaves it fell on (NeakTaSeat).
 */
export function mudPrintMaterial(scene: Scene, name: string): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  mat.metallic = 0;
  mat.roughness = 0.34;
  mat.environmentIntensity = 1.1;
  // Nothing of it shines where there is no clay.
  mat.useRadianceOverAlpha = false;
  mat.useSpecularOverAlpha = false;
  mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  mat.maxSimultaneousLights = 8;
  if (typeof document === "undefined") return mat;
  const w = 192;
  const h = 384;
  const rand = seededRandom(60119);
  // Two sizes of value noise: the broken edge, and the grain of the clay.
  const coarse = valueNoise(11, rand);
  const fine = valueNoise(42, rand);
  const pressure = new Float32Array(w * h);
  const height = new Float32Array(w * h);
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const u = (x + 0.5) / w;
      const v = (y + 0.5) / h;
      const k = footPressure(u, v) + 0.34 * (coarse(u, v) - 0.5) + 0.16 * (fine(u, v) - 0.5);
      pressure[y * w + x] = k;
      // The rim stands up, the print lies under it.
      height[y * w + x] =
        0.25 * smooth(0.12, 0.34, k) - 1.5 * smooth(0.36, 0.95, k) + 0.28 * (fine(u, v) - 0.5);
    }
  const paint = (id: string, each: (x: number, y: number) => readonly number[]) => {
    const tex = new DynamicTexture(`T_${name}_${id}`, { width: w, height: h }, scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    const image = ctx.createImageData(w, h);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) image.data.set(each(x, y), (y * w + x) * 4);
    ctx.putImageData(image, 0, 0);
    tex.update();
    return tex;
  };
  const skin = paint("bc", (x, y) => {
    const k = pressure[y * w + x];
    const deep = smooth(0.45, 0.95, k);
    const grain = 0.82 + 0.36 * fine((x + 0.5) / w, (y + 0.5) / h);
    const mix = (pale: number, dark: number) =>
      Math.min(255, (pale + (dark - pale) * deep) * grain);
    const edge = Math.min(1, Math.min(x, w - 1 - x, y, h - 1 - y) / 8);
    return [mix(92, 108), mix(62, 74), mix(44, 52), 255 * 0.94 * smooth(0.14, 0.36, k) * edge];
  });
  skin.hasAlpha = true;
  mat.albedoTexture = skin;
  mat.useAlphaFromAlbedoTexture = true;
  const at = (x: number, y: number) =>
    height[Math.max(0, Math.min(h - 1, y)) * w + Math.max(0, Math.min(w - 1, x))];
  const relief = paint("n", (x, y) => {
    const dx = (at(x + 1, y) - at(x - 1, y)) * 2.4;
    const dy = (at(x, y + 1) - at(x, y - 1)) * 2.4;
    const length = Math.hypot(dx, dy, 1);
    return [
      127.5 - (127.5 * dx) / length,
      127.5 + (127.5 * dy) / length,
      127.5 + 127.5 / length,
      255,
    ];
  });
  mat.bumpTexture = relief;
  return mat;
}
