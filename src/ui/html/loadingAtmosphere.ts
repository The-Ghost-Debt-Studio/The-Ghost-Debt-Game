import type { LoadingSceneTheme } from "./loadingContent";

/** Either canvas: the page's own, or one handed to the loading worker. */
export type AtmosphereContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Sprite = HTMLCanvasElement | OffscreenCanvas;

/** The canvas's fixed drawing size; CSS stretches it over the screen (it is all soft light). */
export const ATMOSPHERE_WIDTH = 768;
export const ATMOSPHERE_HEIGHT = 432;

interface DustMote {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  phase: number;
  warm: boolean;
}

interface RainStreak {
  x: number;
  y: number;
  len: number;
  speed: number;
  alpha: number;
}

interface SmokePuff {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  phase: number;
}

interface SparkEmber {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  r: number;
}

/** Each scene's lamplight colour (matches --scene-glow-rgb in loading.css). */
const GLOW_RGB: Record<LoadingSceneTheme, string> = {
  studio: "236, 154, 74",
  taxi: "214, 148, 82",
  village: "224, 114, 54",
  pagoda: "168, 188, 214",
  drowned: "116, 188, 198",
};

const SMOKE_RGB: Record<LoadingSceneTheme, string> = {
  studio: "224, 196, 164",
  taxi: "156, 174, 186",
  village: "224, 196, 164",
  pagoda: "186, 198, 214",
  drowned: "130, 178, 190",
};

const rainy = (scene: LoadingSceneTheme) =>
  scene === "taxi" || scene === "village" || scene === "drowned";

function makeCanvas(size: number): { canvas: Sprite; ctx: AtmosphereContext } | null {
  if (typeof OffscreenCanvas !== "undefined") {
    const canvas = new OffscreenCanvas(size, size);
    const ctx = canvas.getContext("2d");
    return ctx ? { canvas, ctx } : null;
  }
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    return ctx ? { canvas, ctx } : null;
  }
  return null;
}

function makeSprite(inner: string, mid: string, outer: string): Sprite | null {
  const made = makeCanvas(24);
  if (!made) return null;
  const { canvas: c, ctx } = made;
  const g = ctx.createRadialGradient(12, 12, 0, 12, 12, 12);
  g.addColorStop(0, inner);
  g.addColorStop(0.4, mid);
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 24, 24);
  return c;
}

/**
 * The loading screen's living backdrop: lamplight that sways and gutters, incense smoke,
 * dust motes caught in the light, scene rain and lightning, match sparks and a VHS tracking
 * band. Pure canvas drawing with no DOM access, so the same code runs on the page or inside
 * the loading worker, where it keeps moving while the main thread is busy building the
 * scene or compiling shaders.
 */
export class LoadingAtmosphere {
  private scene: LoadingSceneTheme = "studio";
  private motes: DustMote[] = [];
  private rain: RainStreak[] = [];
  private smoke: SmokePuff[] = [];
  private sparks: SparkEmber[] = [];
  private warmSprite: Sprite | null = null;
  private coolSprite: Sprite | null = null;
  private sparkSprite: Sprite | null = null;

  private pointer: { x: number; y: number } | null = null;
  private lampX = 0.5;
  private lampY = 0.38;
  private sparkBoost = 0;
  private lightning = 0;
  /** 0..1: how hard a draught is pressing the flame down right now. */
  private gutter = 0;
  private nextGutterAt = 6 + Math.random() * 8;
  private trackingAt = 4 + Math.random() * 6;
  private progress = 0;
  private elapsed = 0;

  constructor(
    private readonly width = ATMOSPHERE_WIDTH,
    private readonly height = ATMOSPHERE_HEIGHT,
  ) {}

  setScene(scene: LoadingSceneTheme): void {
    if (scene === this.scene && this.motes.length) return;
    this.scene = scene;
    this.seed();
  }

  /** Where the player's pointer is (0..1 of the screen), or null to let the light idle. */
  setPointer(x: number | null, y = 0.4): void {
    this.pointer =
      x === null
        ? null
        : { x: Math.max(0.05, Math.min(0.95, x)), y: Math.max(0.06, Math.min(0.94, y)) };
  }

  /** 0..1 loading progress: the lamplight burns a little brighter as the world assembles. */
  setProgress(ratio: number): void {
    this.progress = Math.max(0, Math.min(1, ratio));
  }

  /** A match-strike burst of embers at (x, y), 0..1 of the screen. */
  spark(x: number, y: number): void {
    this.sparkBoost = 1;
    this.gutter = 0;
    const ox = x * this.width;
    const oy = y * this.height;
    for (let i = 0; i < 14; i++) {
      const angle = -Math.PI * 0.5 + (Math.random() - 0.5) * 2.2;
      const speed = 40 + Math.random() * 95;
      this.sparks.push({
        x: ox + (Math.random() - 0.5) * 12,
        y: oy + (Math.random() - 0.5) * 12,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 22,
        life: 0,
        maxLife: 0.45 + Math.random() * 0.4,
        r: 1.1 + Math.random() * 1.8,
      });
    }
  }

  /** Advances the simulation by dt seconds and draws one frame. */
  frame(ctx: AtmosphereContext, dt: number): void {
    if (!this.motes.length) this.seed();
    if (!this.warmSprite) this.makeSprites();
    this.elapsed += dt;
    this.step(dt);
    this.draw(ctx, dt);
  }

  private makeSprites(): void {
    this.warmSprite = makeSprite(
      "rgba(255, 226, 168, 1)",
      "rgba(255, 174, 88, 0.42)",
      "rgba(255, 150, 60, 0)",
    );
    this.coolSprite = makeSprite(
      "rgba(220, 236, 248, 0.9)",
      "rgba(176, 206, 228, 0.32)",
      "rgba(150, 188, 212, 0)",
    );
    this.sparkSprite = makeSprite(
      "rgba(255, 248, 216, 1)",
      "rgba(255, 188, 82, 0.62)",
      "rgba(216, 60, 28, 0)",
    );
  }

  private seed(): void {
    const w = this.width;
    const h = this.height;
    const scene = this.scene;
    const moteCount = scene === "taxi" ? 22 : 36;
    this.motes = Array.from({ length: moteCount }, () => ({
      x: Math.random() * w,
      y: Math.random() * h,
      vx: (Math.random() - 0.5) * 7,
      vy: -(3.5 + Math.random() * 11),
      r: 0.8 + Math.random() * 1.9,
      phase: Math.random() * Math.PI * 2,
      warm: scene !== "pagoda" && scene !== "drowned" ? Math.random() < 0.78 : Math.random() < 0.3,
    }));
    const rainCount = scene === "taxi" ? 46 : rainy(scene) ? 28 : 0;
    this.rain = Array.from({ length: rainCount }, () => ({
      x: Math.random() * (w + 140) - 70,
      y: Math.random() * h,
      len: 14 + Math.random() * 24,
      speed: 230 + Math.random() * 190,
      alpha: 0.06 + Math.random() * 0.11,
    }));
    this.smoke = Array.from({ length: 7 }, (_, i) => ({
      x: (w / 7) * (i + 0.5) + (Math.random() - 0.5) * 55,
      y: h * (0.55 + Math.random() * 0.65),
      vx: (Math.random() - 0.5) * 7,
      vy: -(9 + Math.random() * 12),
      radius: 75 + Math.random() * 90,
      alpha: 0.03 + Math.random() * 0.04,
      phase: Math.random() * Math.PI * 2,
    }));
  }

  private step(dt: number): void {
    const s = this.elapsed;
    // The light drifts gently on its own and eases after the pointer when there is one.
    const tx = this.pointer?.x ?? 0.5 + Math.sin(s * 0.36) * 0.035;
    const ty = this.pointer?.y ?? 0.38 + Math.cos(s * 0.3) * 0.028;
    const ease = 1 - Math.exp(-dt * 4.2);
    this.lampX += (tx - this.lampX) * ease;
    this.lampY += (ty - this.lampY) * ease;
    this.sparkBoost = Math.max(0, this.sparkBoost - dt * 2);

    // Now and then a draught presses the flame down and the room dims for a breath.
    if (s >= this.nextGutterAt) {
      this.gutter = 0.75 + Math.random() * 0.25;
      this.nextGutterAt = s + 9 + Math.random() * 13;
    }
    this.gutter = Math.max(0, this.gutter - dt * 1.4);

    if (rainy(this.scene)) {
      if (this.lightning <= 0 && Math.random() < dt * 0.12) {
        this.lightning = 0.18 + Math.random() * 0.16;
      }
      this.lightning = Math.max(0, this.lightning - dt * 1.6);
    }
  }

  private draw(ctx: AtmosphereContext, dt: number): void {
    const w = this.width;
    const h = this.height;
    const s = this.elapsed;
    ctx.clearRect(0, 0, w, h);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;

    const flicker =
      1 +
      0.035 * Math.sin(s * 7.1) * Math.sin(s * 2.7) +
      0.02 * Math.sin(s * 13.3) +
      this.sparkBoost * 0.42;
    // The draught pulls the light down hard, then it recovers with a waver.
    const draught = this.gutter * (0.55 + 0.15 * Math.sin(s * 31));
    const light = Math.max(0.15, flicker * (1 - draught)) * (0.85 + this.progress * 0.25);
    const glow = GLOW_RGB[this.scene];
    const lx = this.lampX * w;
    const ly = this.lampY * h;

    // Lamplight halo, added on top of the veiled room.
    ctx.globalCompositeOperation = "lighter";
    const haloR = w * 0.34;
    const halo = ctx.createRadialGradient(lx, ly, 0, lx, ly, haloR);
    halo.addColorStop(0, `rgba(${glow}, ${(0.11 * light).toFixed(3)})`);
    halo.addColorStop(0.38, `rgba(${glow}, ${(0.035 * light).toFixed(3)})`);
    halo.addColorStop(1, `rgba(${glow}, 0)`);
    ctx.fillStyle = halo;
    ctx.fillRect(lx - haloR, ly - haloR, haloR * 2, haloR * 2);
    ctx.globalCompositeOperation = "source-over";

    if (this.lightning > 0.005) {
      ctx.fillStyle = `rgba(180, 205, 228, ${(this.lightning * 0.2).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }

    const smokeRgb = SMOKE_RGB[this.scene];
    for (const puff of this.smoke) {
      puff.phase += dt * 0.5;
      puff.x += (puff.vx + Math.sin(puff.phase) * 8) * dt;
      puff.y += puff.vy * dt;
      if (puff.y < -puff.radius) {
        puff.y = h + puff.radius * 0.8;
        puff.x = Math.random() * w;
      }
      const grad = ctx.createRadialGradient(puff.x, puff.y, 4, puff.x, puff.y, puff.radius);
      grad.addColorStop(0, `rgba(${smokeRgb}, ${puff.alpha.toFixed(3)})`);
      grad.addColorStop(1, `rgba(${smokeRgb}, 0)`);
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(puff.x, puff.y, puff.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    if (this.rain.length) {
      const slant = this.scene === "taxi" ? -0.32 : -0.16;
      ctx.lineWidth = 1;
      for (const drop of this.rain) {
        drop.x += drop.speed * slant * dt;
        drop.y += drop.speed * dt;
        if (drop.y > h + 30) {
          drop.y = -30 - Math.random() * 40;
          drop.x = Math.random() * (w + 180) - 60;
        }
        ctx.strokeStyle = `rgba(210, 224, 232, ${drop.alpha.toFixed(3)})`;
        ctx.beginPath();
        ctx.moveTo(drop.x, drop.y);
        ctx.lineTo(drop.x + drop.len * slant, drop.y + drop.len);
        ctx.stroke();
      }
    }

    const lampRadius = Math.min(w, h) * 0.52;
    for (const mote of this.motes) {
      mote.phase += dt * 1.3;
      mote.x += (mote.vx + Math.sin(mote.phase) * 6) * dt;
      mote.y += mote.vy * dt;
      if (mote.y < -12) {
        mote.y = h + 12;
        mote.x = Math.random() * w;
      }
      if (mote.x < -12) mote.x = w + 12;
      if (mote.x > w + 12) mote.x = -12;
      const dist = Math.hypot(mote.x - lx, mote.y - ly);
      const proximity = Math.max(0, 1 - dist / lampRadius);
      const shimmer = 0.55 + 0.45 * Math.sin(mote.phase * 1.7 + s);
      const alpha = (0.12 + proximity * 0.58 * Math.min(1.3, light)) * shimmer;
      const radius = mote.r * (1.7 + proximity);
      const sprite = mote.warm ? this.warmSprite : this.coolSprite;
      if (sprite) {
        ctx.globalAlpha = Math.min(1, alpha);
        ctx.drawImage(sprite, mote.x - radius, mote.y - radius, radius * 2, radius * 2);
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      sp.life += dt;
      if (sp.life >= sp.maxLife) {
        this.sparks.splice(i, 1);
        continue;
      }
      sp.vy += 110 * dt;
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      const left = 1 - sp.life / sp.maxLife;
      const radius = sp.r * 2.2 * left;
      if (this.sparkSprite) {
        ctx.globalAlpha = left * 0.92;
        ctx.drawImage(this.sparkSprite, sp.x - radius, sp.y - radius, radius * 2, radius * 2);
      }
    }
    ctx.globalAlpha = 1;

    // A VHS tracking band rolls down the picture every so often.
    const sinceTracking = s - this.trackingAt;
    if (sinceTracking >= 0) {
      const roll = sinceTracking / 2.6;
      if (roll >= 1) {
        this.trackingAt = s + 8 + Math.random() * 9;
      } else {
        const bandY = roll * (h + 40) - 20;
        const fade = Math.sin(roll * Math.PI);
        for (let i = 0; i < 7; i++) {
          const y = bandY + i * 3 + Math.random() * 2;
          ctx.fillStyle = `rgba(236, 232, 220, ${(0.035 * fade * Math.random()).toFixed(3)})`;
          ctx.fillRect(Math.random() * -40, y, w + 80, 1 + Math.random() * 1.5);
        }
      }
    }
  }
}
