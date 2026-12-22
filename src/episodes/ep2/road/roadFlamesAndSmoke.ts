import { Constants } from "@babylonjs/core/Engines/constants";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { IncenseSmoke, type Plume } from "@/shared/IncenseSmoke";

const SMOKE_TINT = new Color3(0.46, 0.39, 0.31);
const LAMP_SMOKE = new Color3(0.82, 0.71, 0.55);
const LAMP_REACH = 5.5;

interface CandleVisual {
  anchor: Vector3;
  flame: Mesh;
  halo: Mesh;
  scale: number;
  phase: number;
}

function makeFlameTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture("ep2_road_candle_flame_tex", { width: 64, height: 128 }, scene);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 64, 128);
  // Outer warm amber teardrop
  const outer = ctx.createRadialGradient(32, 82, 4, 32, 66, 36);
  outer.addColorStop(0.0, "rgba(255, 252, 232, 1.0)");
  outer.addColorStop(0.28, "rgba(255, 214, 108, 0.96)");
  outer.addColorStop(0.62, "rgba(255, 132, 34, 0.65)");
  outer.addColorStop(1.0, "rgba(210, 62, 10, 0.0)");
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(32, 8);
  ctx.bezierCurveTo(50, 44, 56, 86, 32, 118);
  ctx.bezierCurveTo(8, 86, 14, 44, 32, 8);
  ctx.closePath();
  ctx.fillStyle = outer;
  ctx.fill();
  // Inner incandescent white-gold core
  const inner = ctx.createRadialGradient(32, 84, 1, 32, 80, 14);
  inner.addColorStop(0.0, "rgba(255, 255, 248, 1.0)");
  inner.addColorStop(0.55, "rgba(255, 236, 175, 0.92)");
  inner.addColorStop(1.0, "rgba(255, 190, 80, 0.0)");
  ctx.fillStyle = inner;
  ctx.fillRect(14, 52, 36, 56);
  // Subtle blue-violet wick base
  const base = ctx.createRadialGradient(32, 108, 1, 32, 108, 10);
  base.addColorStop(0.0, "rgba(95, 145, 255, 0.72)");
  base.addColorStop(1.0, "rgba(65, 110, 220, 0.0)");
  ctx.fillStyle = base;
  ctx.fillRect(18, 94, 28, 26);
  ctx.restore();
  tex.hasAlpha = true;
  tex.update(false);
  return tex;
}

function makeHaloTexture(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture("ep2_road_candle_halo_tex", { width: 64, height: 64 }, scene);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 64, 64);
  const grad = ctx.createRadialGradient(32, 32, 1, 32, 32, 30);
  grad.addColorStop(0.0, "rgba(255, 210, 118, 0.62)");
  grad.addColorStop(0.45, "rgba(255, 148, 52, 0.24)");
  grad.addColorStop(1.0, "rgba(255, 90, 20, 0.0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  tex.hasAlpha = true;
  tex.update(false);
  return tex;
}

/**
 * Physical curling incense smoke plumes (`IncenseSmoke`) and flickering teardrop candle flames
 * across Episode 2 Scene I's shops (Offering, Incense & Candle, Coffin), Neak Ta Shrine,
 * Old Temple altar, and Stupa Field. Discovers every `incense_smoke_*` and `candle_flame_*`
 * marker authored in `ep2_area_road.glb`.
 */
export class RoadFlamesAndSmoke {
  readonly smoke: IncenseSmoke;
  private readonly plumes: { plume: Plume; phase: number; indoor: boolean }[] = [];
  private readonly candles: CandleVisual[] = [];
  private readonly flameMat: PBRMaterial;
  private readonly haloMat: PBRMaterial;
  private time = 0;

  constructor(scene: Scene, low: boolean) {
    this.smoke = new IncenseSmoke(scene, { low, reach: low ? 11 : 16, most: low ? 6 : 14 });

    const flameTex = makeFlameTexture(scene);
    this.flameMat = new PBRMaterial("M_ep2_road_candle_flame", scene);
    this.flameMat.albedoTexture = flameTex;
    this.flameMat.emissiveTexture = flameTex;
    this.flameMat.emissiveColor = new Color3(1.0, 0.88, 0.65);
    this.flameMat.emissiveIntensity = 2.4;
    this.flameMat.disableLighting = true;
    this.flameMat.useAlphaFromAlbedoTexture = true;
    this.flameMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.flameMat.alphaMode = Constants.ALPHA_COMBINE;
    this.flameMat.backFaceCulling = false;
    this.flameMat.disableDepthWrite = true;

    const haloTex = makeHaloTexture(scene);
    this.haloMat = new PBRMaterial("M_ep2_road_candle_halo", scene);
    this.haloMat.albedoTexture = haloTex;
    this.haloMat.emissiveTexture = haloTex;
    this.haloMat.emissiveColor = new Color3(1.0, 0.72, 0.34);
    this.haloMat.emissiveIntensity = 1.4;
    this.haloMat.disableLighting = true;
    this.haloMat.useAlphaFromAlbedoTexture = true;
    this.haloMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.haloMat.alphaMode = Constants.ALPHA_ADD;
    this.haloMat.backFaceCulling = false;
    this.haloMat.disableDepthWrite = true;

    const seenSmoke = new Set<string>();
    const seenCandle = new Set<string>();

    for (const node of scene.transformNodes) {
      if (/^incense_smoke_/.test(node.name) && !seenSmoke.has(node.name)) {
        seenSmoke.add(node.name);
        node.computeWorldMatrix(true);
        const pos = node.getAbsolutePosition().clone();
        const indoor = !/neakta|stupa/.test(node.name);
        // Spawn 2 staggered thin curling plumes per burning bronze censer so wisps weave naturally.
        const count = low ? 1 : 2;
        for (let k = 0; k < count; k++) {
          const offset = new Vector3((k - 0.5) * 0.022, k * 0.012, (0.5 - k) * 0.018);
          const plume = this.smoke.add(pos.add(offset), SMOKE_TINT, 1.08);
          this.plumes.push({ plume, phase: this.plumes.length * 1.73, indoor });
        }
      } else if (/^candle_flame_/.test(node.name) && !seenCandle.has(node.name)) {
        seenCandle.add(node.name);
        node.computeWorldMatrix(true);
        const pos = node.getAbsolutePosition().clone();
        const scale = /rear|coffin/.test(node.name) ? 1.18 : 1.0;

        const flame = CreatePlane(
          `ep2_flame_${this.candles.length}`,
          { width: 0.026 * scale, height: 0.056 * scale },
          scene,
        );
        flame.material = this.flameMat;
        flame.position.copyFrom(pos).addInPlaceFromFloats(0, 0.024 * scale, 0);
        flame.billboardMode = Mesh.BILLBOARDMODE_Y;
        flame.isPickable = false;

        const halo = CreatePlane(
          `ep2_halo_${this.candles.length}`,
          { width: 0.14 * scale, height: 0.14 * scale },
          scene,
        );
        halo.material = this.haloMat;
        halo.position.copyFrom(pos).addInPlaceFromFloats(0, 0.028 * scale, 0);
        halo.billboardMode = Mesh.BILLBOARDMODE_ALL;
        halo.isPickable = false;

        this.candles.push({
          anchor: pos,
          flame,
          halo,
          scale,
          phase: this.candles.length * 2.17,
        });
      }
    }

    if (import.meta.env.DEV) {
      console.info(
        `[RoadFlamesAndSmoke] ${this.plumes.length} incense smoke plumes, ${this.candles.length} candle flames`,
      );
    }
  }

  update(dt: number, eye: Vector3, lampLit: number): void {
    this.time += dt;
    const t = this.time;

    // Gentle night air sway on incense plumes + warm lantern illumination when Sora steps close.
    for (const entry of this.plumes) {
      const drift = entry.indoor ? 0.014 : 0.036;
      entry.plume.push.set(
        Math.sin(t * 0.65 + entry.phase) * drift,
        0,
        Math.cos(t * 0.52 + entry.phase * 1.3) * drift,
      );
    }
    for (const { plume, dark } of this.smoke.shown) {
      const d = Vector3.Distance(eye, plume.at);
      const spill = lampLit * Math.max(0, 1 - d / LAMP_REACH) ** 2;
      plume.tint.set(
        dark.r + (LAMP_SMOKE.r - dark.r) * spill,
        dark.g + (LAMP_SMOKE.g - dark.g) * spill,
        dark.b + (LAMP_SMOKE.b - dark.b) * spill,
      );
    }
    this.smoke.update(dt, eye);

    // Organic teardrop flicker & gentle breathing halo on every lit shop/shrine/stupa candle.
    for (const c of this.candles) {
      const f =
        0.92 + 0.09 * Math.sin(t * 11.4 + c.phase) + 0.05 * Math.sin(t * 23.7 + c.phase * 1.9);
      const swayX = 0.0024 * Math.sin(t * 7.8 + c.phase);
      c.flame.scaling.set(0.92 + 0.08 * f, 0.88 + 0.22 * f, 1);
      c.flame.position.set(c.anchor.x + swayX, c.anchor.y + 0.024 * c.scale * f, c.anchor.z);
      const hs = 0.9 + 0.16 * f;
      c.halo.scaling.set(hs, hs, 1);
    }
  }

  dispose(): void {
    this.smoke.dispose();
    for (const c of this.candles) {
      c.flame.dispose();
      c.halo.dispose();
    }
    this.flameMat.dispose(false, true);
    this.haloMat.dispose(false, true);
  }
}
