import type { Scene } from "@babylonjs/core/scene";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import type { Area } from "@/core/areaLoader";
import "@babylonjs/core/Particles/particleSystemComponent";

/**
 * Rain running off the roofs: thin streams of drops falling from the eaves of the
 * pavilion and the house. Each roof edge is a pair of markers in the area
 * (`marker_eave_<n>_a` and `_b`); drops start anywhere between them.
 */
export class EaveDrips {
  readonly system: ParticleSystem;
  private readonly edges: { a: Vector3; b: Vector3; len: number; end: number }[] = [];
  private readonly dropTexture: DynamicTexture;
  private readonly baseRate: number;
  private active = true;

  constructor(scene: Scene, area: Area, compact = false) {
    let total = 0;
    for (const [id, a] of area.level.markers) {
      const match = /^eave_(\d+)_a$/.exec(id);
      const b = match && area.level.markers.get(`eave_${match[1]}_b`);
      if (b) {
        const len = Vector3.Distance(a.position, b.position);
        if (len > 1e-4) {
          total += len;
          this.edges.push({ a: a.position.clone(), b: b.position.clone(), len, end: total });
        }
      }
    }
    const drop = new DynamicTexture("T_eave_drop", { width: 8, height: 32 }, scene, false);
    this.dropTexture = drop;
    const ctx = drop.getContext();
    const gradient = ctx.createLinearGradient(0, 0, 0, 32);
    gradient.addColorStop(0, "rgba(255,255,255,0)");
    gradient.addColorStop(0.6, "rgba(255,255,255,1)");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gradient;
    ctx.fillRect(2, 0, 4, 32);
    drop.hasAlpha = true;
    drop.update();

    const length = total;
    const ps = new ParticleSystem("eave_drips", compact ? 360 : 1200, scene);
    ps.particleTexture = drop;
    // Drops leave from a random point along the edges (weighted by precomputed length).
    ps.startPositionFunction = (_matrix, position) => {
      if (!this.edges.length || length <= 0) {
        position.set(0, -100, 0);
        return;
      }
      const at = Math.random() * length;
      let prev = 0;
      for (let i = 0; i < this.edges.length; i++) {
        const e = this.edges[i];
        if (at <= e.end || i === this.edges.length - 1) {
          Vector3.LerpToRef(e.a, e.b, Math.min(1, (at - prev) / e.len), position);
          return;
        }
        prev = e.end;
      }
    };
    ps.emitter = Vector3.Zero();
    ps.direction1 = new Vector3(0, -1, 0);
    ps.direction2 = new Vector3(0, -1, 0);
    ps.gravity = new Vector3(0, -9.8, 0);
    ps.minEmitPower = 0.2;
    ps.maxEmitPower = 0.8;
    ps.minLifeTime = 0.5;
    ps.maxLifeTime = 0.8;
    this.baseRate = length * (compact ? 9 : 26);
    ps.emitRate = this.baseRate;
    ps.minSize = compact ? 0.017 : 0.012;
    ps.maxSize = compact ? 0.025 : 0.02;
    ps.minScaleY = 4;
    ps.maxScaleY = 7;
    ps.billboardMode = ParticleSystem.BILLBOARDMODE_STRETCHED;
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.color1 = new Color4(0.6, 0.62, 0.66, 0.35);
    ps.color2 = new Color4(0.5, 0.52, 0.56, 0.25);
    ps.colorDead = new Color4(0.5, 0.52, 0.56, 0);
    ps.updateSpeed = 1 / 60;
    ps.preWarmCycles = 60;
    ps.start();
    this.system = ps;
  }

  /** Pauses eave-drip CPU emission & updates when indoors or far from the eaves. */
  setActive(active: boolean): void {
    if (active !== this.active) {
      this.active = active;
      this.system.emitRate = active ? this.baseRate : 0;
      if (active && !this.system.isStarted()) this.system.start();
    }
    if (!active && this.system.isStarted() && this.system.getActiveCount() === 0) {
      this.system.stop();
    }
  }

  /** Lightning catches the falling water. */
  light(flash: number): void {
    const a = 0.3 + flash * 0.5;
    this.system.color1.set(0.6 + flash * 0.4, 0.62 + flash * 0.38, 0.66 + flash * 0.34, a);
  }

  stop(): void {
    this.system.stop();
  }

  dispose(): void {
    this.system.dispose(false);
    this.dropTexture.dispose();
  }
}
