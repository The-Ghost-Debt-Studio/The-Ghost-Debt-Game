import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { seededRandom } from "@/audio/synth";
import type { TaxiPerfBudget } from "./taxiPerfBudget";

/**
 * The windscreen's glass as the cabin marks it: its lower and upper corners (the glass
 * leans back from bottom to top), and the top-hung vacuum wipers' pivots and blade reach.
 */
export interface WindscreenFrame {
  min: Vector3;
  max: Vector3;
  wipers: Vector3[];
  blade: number;
}
interface Drop {
  x: number;
  y: number;
  radius: number;
  speed: number;
  phase: number;
}

type RainBudget = Pick<
  TaxiPerfBudget,
  "rainWidth" | "rainSideSize" | "rainDrops" | "rainSideDrops" | "rainHz" | "rainAlternate"
>;

const DEFAULT_RAIN_BUDGET: RainBudget = {
  rainWidth: 1024,
  rainSideSize: 512,
  rainDrops: 720,
  rainSideDrops: 360,
  rainHz: 24,
  rainAlternate: false,
};

/** The flat, upright 1930s windscreen. The same wiper angle drives the blades and water removal. */
export class TaxiRain {
  readonly glass: Mesh;
  readonly sideTexture: DynamicTexture;
  private readonly texture: DynamicTexture;
  private readonly material: PBRMaterial;
  private readonly mask: HTMLCanvasElement;
  private readonly maskCtx: CanvasRenderingContext2D;
  private readonly mainCtx: CanvasRenderingContext2D;
  private readonly sideCtx: CanvasRenderingContext2D;
  private readonly mist: HTMLCanvasElement;
  private readonly sideMist: HTMLCanvasElement;
  /** Pre-rendered droplet sprites stamped via drawImage instead of 2,000+ Canvas2D ellipses/tick. */
  private readonly mainDropSprite: HTMLCanvasElement;
  private readonly mainDropSpecSprite: HTMLCanvasElement;
  private readonly sideDropSprite: HTMLCanvasElement;
  private mainSpriteKey = "";
  private sideSpriteKey = "";
  private readonly random = seededRandom(5910);
  private readonly drops: Drop[] = [];
  private readonly sideDrops: Drop[] = [];
  private readonly width: number;
  private readonly height: number;
  private readonly sideSize: number;
  private readonly scaleW: number;
  private readonly scaleS: number;
  private readonly drawInterval: number;
  private readonly alternate: boolean;
  private drawPhase = 0;
  private sinceDraw = 0;
  private maskDt = 0;
  private previous = 0;

  constructor(
    scene: Scene,
    private readonly frame: WindscreenFrame,
    budget: RainBudget = DEFAULT_RAIN_BUDGET,
  ) {
    this.width = budget.rainWidth;
    this.sideSize = budget.rainSideSize;
    this.scaleW = this.width / 1024;
    this.scaleS = this.sideSize / 512;
    this.drawInterval = 1 / Math.max(8, budget.rainHz);
    this.alternate = budget.rainAlternate;

    const spanW = frame.max.x - frame.min.x,
      tall = frame.max.y - frame.min.y;
    this.height = Math.max(128, Math.round((this.width * tall) / spanW / 32) * 32);
    const W = this.width,
      H = this.height,
      S = this.sideSize;

    this.texture = new DynamicTexture(
      "taxi_windshield_water",
      { width: W, height: H },
      scene,
      false,
    );
    this.texture.hasAlpha = true;
    this.mainCtx = this.texture.getContext() as CanvasRenderingContext2D;

    this.sideTexture = new DynamicTexture(
      "taxi_side_window_runoff",
      { width: S, height: S },
      scene,
      false,
    );
    this.sideTexture.hasAlpha = true;
    this.sideCtx = this.sideTexture.getContext() as CanvasRenderingContext2D;

    this.mask = document.createElement("canvas");
    this.mask.width = W;
    this.mask.height = H;
    this.maskCtx = this.mask.getContext("2d")!;
    this.maskCtx.fillStyle = "white";
    this.maskCtx.fillRect(0, 0, W, H);

    this.mist = document.createElement("canvas");
    this.mist.width = W;
    this.mist.height = H;
    const mist = this.mist.getContext("2d")!;
    const mistCount = Math.round(2200 * this.scaleW * this.scaleW);
    for (let i = 0; i < mistCount; i++) {
      const x = this.random() * W,
        y = this.random() * H;
      mist.fillStyle = `rgba(165,184,198,${(0.025 + this.random() * 0.065).toFixed(3)})`;
      mist.beginPath();
      mist.ellipse(
        x,
        y,
        (0.55 + this.random() * 0.9) * this.scaleW,
        (0.7 + this.random() * 1.1) * this.scaleW,
        0,
        0,
        Math.PI * 2,
      );
      mist.fill();
    }

    this.sideMist = document.createElement("canvas");
    this.sideMist.width = S;
    this.sideMist.height = S;
    const sideMist = this.sideMist.getContext("2d")!;
    const sideMistCount = Math.round(1400 * this.scaleS * this.scaleS);
    for (let i = 0; i < sideMistCount; i++) {
      const x = this.random() * S,
        y = this.random() * S;
      sideMist.fillStyle = `rgba(150,172,188,${(0.03 + this.random() * 0.075).toFixed(3)})`;
      sideMist.beginPath();
      sideMist.arc(x, y, (0.6 + this.random() * 1.1) * this.scaleS, 0, Math.PI * 2);
      sideMist.fill();
    }

    for (let i = 0; i < budget.rainDrops; i++)
      this.drops.push(this.resetDrop({ x: 0, y: 0, radius: 1, speed: 1, phase: 0 }, true));
    for (let i = 0; i < budget.rainSideDrops; i++)
      this.sideDrops.push(this.resetSideDrop({ x: 0, y: 0, radius: 1, speed: 1, phase: 0 }, true));

    this.mainDropSprite = document.createElement("canvas");
    this.mainDropSprite.width = 32;
    this.mainDropSprite.height = 44;
    this.mainDropSpecSprite = document.createElement("canvas");
    this.mainDropSpecSprite.width = 32;
    this.mainDropSpecSprite.height = 44;
    this.sideDropSprite = document.createElement("canvas");
    this.sideDropSprite.width = 36;
    this.sideDropSprite.height = 36;

    this.material = new PBRMaterial("M_taxi_wet_windshield", scene);
    this.material.albedoTexture = this.texture;
    this.material.emissiveTexture = this.texture;
    this.material.albedoColor = new Color3(0.74, 0.8, 0.86);
    this.material.emissiveColor.set(0.11, 0.13, 0.15);
    this.material.useAlphaFromAlbedoTexture = true;
    this.material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.material.roughness = 0.08;
    this.material.backFaceCulling = false;
    this.material.metallic = 0;
    this.glass = new Mesh("taxi_curved_windshield", scene);
    const positions: number[] = [],
      uvs: number[] = [],
      indices: number[] = [],
      normals: number[] = [];
    // Flat glass, a hair inside the frame's rubber, leaning back from its foot to its head.
    for (let j = 0; j <= 4; j++)
      for (let i = 0; i <= 8; i++) {
        const u = i / 8,
          v = j / 4;
        positions.push(
          frame.min.x + (frame.max.x - frame.min.x) * u,
          frame.min.y + (frame.max.y - frame.min.y) * v,
          frame.min.z + (frame.max.z - frame.min.z) * v,
        );
        uvs.push(u, v);
        if (i < 8 && j < 4) {
          const a = j * 9 + i;
          indices.push(a, a + 9, a + 1, a + 1, a + 9, a + 10);
        }
      }
    VertexData.ComputeNormals(positions, indices, normals);
    const data = new VertexData();
    data.positions = positions;
    data.normals = normals;
    data.uvs = uvs;
    data.indices = indices;
    data.applyToMesh(this.glass);
    this.glass.material = this.material;
    this.glass.isPickable = false;
    this.paintWindscreen(0, 1);
    this.paintSide(0, 1);
  }

  private resetDrop(d: Drop, anywhere = false): Drop {
    const r = (0.85 + this.random() ** 2.1 * 2.75) * this.scaleW;
    d.x = this.random() * this.width;
    d.y = anywhere ? this.random() * this.height : -12 * this.scaleW;
    d.radius = r;
    d.speed =
      (r > 1.75 * this.scaleW ? 48 + this.random() * 88 : 1.2 + this.random() * 3.8) * this.scaleW;
    d.phase = this.random() * Math.PI * 2;
    return d;
  }

  private resetSideDrop(d: Drop, anywhere = false): Drop {
    const r = (0.9 + this.random() ** 2.0 * 2.5) * this.scaleS;
    d.x = anywhere ? this.random() * this.sideSize : this.random() * (this.sideSize * 0.72);
    d.y = anywhere ? this.random() * this.sideSize : (-10 + this.random() * 230) * this.scaleS;
    d.radius = r;
    d.speed =
      (r > 1.7 * this.scaleS ? 38 + this.random() * 68 : 1.5 + this.random() * 4.2) * this.scaleS;
    d.phase = this.random() * Math.PI * 2;
    return d;
  }

  update(dt: number, angle: number, flash: number, power = 1): void {
    const H = this.height,
      S = this.sideSize;
    const wobble = 2.4 * this.scaleW;
    const hLimit = H + 16 * this.scaleW;
    for (let i = 0; i < this.drops.length; i++) {
      const d = this.drops[i];
      d.y += d.speed * dt;
      d.x += (d.speed * 0.065 + Math.sin(d.y * 0.028 + d.phase) * wobble) * dt;
      if (d.y > hLimit) this.resetDrop(d, false);
    }
    // Side-window droplets stream diagonally back in the car's slipstream while gravity pulls down.
    const sideWobble = 3 * this.scaleS;
    const sLimit = S + 14 * this.scaleS;
    for (let i = 0; i < this.sideDrops.length; i++) {
      const d = this.sideDrops[i];
      d.y += d.speed * 0.72 * dt;
      d.x += (d.speed * 0.92 + Math.sin(d.y * 0.03 + d.phase) * sideWobble) * dt;
      if (d.y > sLimit || d.x > sLimit) this.resetSideDrop(d, false);
    }
    this.material.emissiveColor.set(
      0.06 + power * 0.06 + flash * 0.22,
      0.07 + power * 0.055 + flash * 0.26,
      0.09 + power * 0.04 + flash * 0.34,
    );
    this.sinceDraw += dt;
    this.maskDt += dt;
    if (this.sinceDraw >= this.drawInterval) {
      this.sinceDraw = 0;
      const paintMain = !this.alternate || (this.drawPhase++ & 1) === 0;
      if (paintMain) {
        this.updateWiperMask(this.maskDt, angle);
        this.maskDt = 0;
        this.previous = angle;
        this.paintWindscreen(flash, power);
      }
      if (!this.alternate || !paintMain) {
        this.paintSide(flash, power);
      }
    }
  }

  private updateWiperMask(dt: number, angle: number): void {
    const W = this.width,
      H = this.height,
      { min, max, wipers, blade } = this.frame,
      spanW = max.x - min.x,
      tall = max.y - min.y,
      mask = this.maskCtx;
    mask.globalCompositeOperation = "source-over";
    mask.fillStyle = `rgba(255,255,255,${Math.min(1, dt * 1.55).toFixed(3)})`;
    mask.fillRect(0, 0, W, H);
    mask.globalCompositeOperation = "destination-out";
    mask.fillStyle = "black";
    const bladeScaleX = (blade / spanW) * W;
    const bladeScaleY = (blade / tall) * H;
    const sinPrev = Math.sin(this.previous),
      cosPrev = Math.cos(this.previous);
    const sinNow = Math.sin(angle),
      cosNow = Math.cos(angle);
    mask.lineWidth = Math.max(4, 8 * this.scaleW);
    for (let i = 0; i < wipers.length; i++) {
      const pivot = wipers[i];
      const cx = ((pivot.x - min.x) / spanW) * W,
        cy = (1 - (pivot.y - min.y) / tall) * H;
      const ax = cx + sinPrev * bladeScaleX,
        ay = cy + cosPrev * bladeScaleY;
      const bx = cx + sinNow * bladeScaleX,
        by = cy + cosNow * bladeScaleY;
      mask.beginPath();
      mask.moveTo(cx, cy);
      mask.lineTo(ax, ay);
      mask.lineTo(bx, by);
      mask.closePath();
      mask.fill();
      mask.beginPath();
      mask.moveTo(cx, cy);
      mask.lineTo(bx, by);
      mask.stroke();
    }
    mask.globalCompositeOperation = "source-over";
  }

  private refreshMainDropSprites(
    rHi: number,
    gHi: number,
    bHi: number,
    rimAlpha: number,
    key: string,
  ): void {
    if (key === this.mainSpriteKey) return;
    this.mainSpriteKey = key;
    const rimStyle = `rgba(${rHi},${gHi},${bHi},${rimAlpha.toFixed(3)})`;
    const specStyle = `rgba(${rHi},${gHi},${bHi},${Math.min(0.85, rimAlpha * 1.15).toFixed(3)})`;
    const paint = (canvas: HTMLCanvasElement, withSpec: boolean) => {
      const ctx = canvas.getContext("2d")!;
      ctx.clearRect(0, 0, 32, 44);
      const cx = 16,
        cy = 22,
        r = 10;
      ctx.fillStyle = "rgba(8,14,20,0.13)";
      ctx.beginPath();
      ctx.ellipse(cx, cy, r, r * 1.45, -0.08, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = rimStyle;
      ctx.lineWidth = 2.6;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.ellipse(cx + 0.8, cy + 1.8, r * 0.78, r * 1.15, -0.08, Math.PI * 0.12, Math.PI * 0.88);
      ctx.stroke();

      if (withSpec) {
        ctx.fillStyle = specStyle;
        ctx.beginPath();
        ctx.arc(cx - r * 0.25, cy - r * 0.45, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    paint(this.mainDropSprite, false);
    paint(this.mainDropSpecSprite, true);
  }

  private refreshSideDropSprite(sRim: number, key: string): void {
    if (key === this.sideSpriteKey) return;
    this.sideSpriteKey = key;
    const ctx = this.sideDropSprite.getContext("2d")!;
    ctx.clearRect(0, 0, 36, 36);
    const cx = 18,
      cy = 18,
      r = 9;
    ctx.fillStyle = "rgba(8,14,20,0.14)";
    ctx.beginPath();
    ctx.ellipse(cx, cy, r * 1.1, r * 1.45, -0.68, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(196,214,228,${sRim.toFixed(3)})`;
    ctx.lineWidth = 2.4;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.ellipse(cx, cy + 1.4, r * 0.85, r * 1.15, -0.68, Math.PI * 0.15, Math.PI * 0.9);
    ctx.stroke();
  }

  private paintWindscreen(flash: number, power: number): void {
    const W = this.width,
      H = this.height,
      c = this.mainCtx;
    c.clearRect(0, 0, W, H);
    c.drawImage(this.mist, 0, 0);
    const rHi = Math.round(212 + power * 36 - flash * 16);
    const gHi = Math.round(214 + power * 14 + flash * 20);
    const bHi = Math.round(205 - power * 38 + flash * 48);
    const rimAlpha = 0.28 + power * 0.24 + flash * 0.36;
    const trailAlpha = 0.1 + power * 0.08 + flash * 0.16;
    const trailStyle = `rgba(${rHi},${gHi},${bHi},${trailAlpha.toFixed(3)})`;
    const styleKey = `${Math.round(flash * 12)}|${Math.round(power * 10)}`;
    this.refreshMainDropSprites(rHi, gHi, bHi, rimAlpha, styleKey);

    const fastThresh = 20 * this.scaleW;
    const specThresh = 1.55 * this.scaleW;
    const xTrail = 1.2 * this.scaleW;
    const drops = this.drops;
    c.lineCap = "round";

    // Pass 1: fast-running streaks (single batched stroke).
    c.strokeStyle = trailStyle;
    c.lineWidth = Math.max(0.8, 1.05 * this.scaleW);
    c.beginPath();
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      if (d.speed > fastThresh) {
        c.moveTo(d.x - xTrail, d.y - d.radius * 9.5);
        c.lineTo(d.x, d.y);
      }
    }
    c.stroke();

    // Pass 2: stamp pre-rendered droplet sprites (10x faster than 2,160 Bezier ellipses).
    const plain = this.mainDropSprite;
    const spec = this.mainDropSpecSprite;
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      const scale = d.radius * 0.1;
      const w = 32 * scale;
      const h = 44 * scale;
      c.drawImage(d.radius > specThresh ? spec : plain, d.x - w * 0.5, d.y - h * 0.5, w, h);
    }

    c.globalCompositeOperation = "destination-in";
    c.drawImage(this.mask, 0, 0);
    c.globalCompositeOperation = "source-over";
    this.texture.update();
  }

  private paintSide(flash: number, power: number): void {
    const S = this.sideSize,
      side = this.sideCtx;
    side.clearRect(0, 0, S, S);
    side.drawImage(this.sideMist, 0, 0);
    const sRim = 0.22 + power * 0.12 + flash * 0.42;
    const sTrail = 0.08 + power * 0.05 + flash * 0.18;
    const trailStyle = `rgba(182,202,218,${sTrail.toFixed(3)})`;
    const styleKey = `${Math.round(flash * 12)}|${Math.round(power * 10)}`;
    this.refreshSideDropSprite(sRim, styleKey);

    const fastThresh = 18 * this.scaleS;
    const drops = this.sideDrops;
    side.lineCap = "round";

    side.strokeStyle = trailStyle;
    side.lineWidth = Math.max(0.7, 0.9 * this.scaleS);
    side.beginPath();
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      if (d.speed > fastThresh) {
        side.moveTo(d.x - d.radius * 7.8, d.y - d.radius * 6.2);
        side.lineTo(d.x, d.y);
      }
    }
    side.stroke();

    const sprite = this.sideDropSprite;
    for (let i = 0; i < drops.length; i++) {
      const d = drops[i];
      const sz = d.radius * 4;
      side.drawImage(sprite, d.x - sz * 0.5, d.y - sz * 0.5, sz, sz);
    }

    this.sideTexture.update();
  }

  dispose(): void {
    this.texture.dispose();
    this.sideTexture.dispose();
    this.material.dispose();
    this.glass.dispose();
  }
}
