import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Game } from "@/core/Game";
import { biquad, seededRandom } from "@/audio/synth";
import { CEILING, UPSTAIRS, stepAbove } from "../data/studioScares";

interface Mote {
  mesh: Mesh;
  life: number;
  age: number;
  fall: number;
  drift: Vector3;
}

/**
 * Someone on the empty floor above Sora's (beat 5). The ceiling is the floor above it,
 * teak boards on joists: whoever walks there is heard through the boards, the high end
 * of each step gone, the thud of the heel left, and the dust of eighty monsoons shaken
 * down through the gaps between the boards. They keep pace with Sora from just behind
 * her: each of her steps answered a moment later; when she stops, one more, then
 * nothing; if she stands still, a board gives right over her head.
 *
 * Real recordings: the teak-floor footsteps Sora's own steps use, and the studio's
 * floor creaks, each low-passed as the boards and the plaster between would.
 */
export class StudioUpstairs {
  private readonly steps: StaticSound[] = [];
  private readonly creaks: StaticSound[] = [];
  private readonly motes: Mote[] = [];
  private readonly rand = seededRandom(19320);
  private readonly material: StandardMaterial;
  private active = false;
  private time = 0;
  private lastHers = -10;
  private pending: { at: number; where: Vector3 }[] = [];
  /** Whether the one step after hers (when she stops) has been taken. */
  private settled = true;
  private stillCreaks = 0;
  private lastStep = 0;
  private count = 0;
  private stepIndex = -1;
  private unsubscribe: (() => void) | null = null;

  constructor(private readonly game: Game) {
    const scene = game.scene;
    const tex = new DynamicTexture("T_studio_ceiling_dust", 64, scene, true);
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(205,195,175,0.9)");
    g.addColorStop(0.4, "rgba(190,180,160,0.35)");
    g.addColorStop(1, "rgba(180,170,150,0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    tex.hasAlpha = true;
    tex.update();
    this.material = new StandardMaterial("M_studio_ceiling_dust", scene);
    this.material.disableLighting = true;
    this.material.diffuseColor = Color3.Black();
    this.material.specularColor = Color3.Black();
    this.material.emissiveTexture = tex;
    this.material.opacityTexture = tex;
    this.material.disableDepthWrite = true;
    this.material.backFaceCulling = false;
    for (let i = 0; i < 48; i++) {
      const mesh = CreatePlane(`studio_ceiling_dust_${i}`, { size: 1 }, scene);
      mesh.billboardMode = Mesh.BILLBOARDMODE_ALL;
      mesh.material = this.material;
      mesh.isPickable = false;
      mesh.isVisible = false;
      this.motes.push({ mesh, life: 0, age: 0, fall: 0, drift: Vector3.Zero() });
    }
  }

  async load(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    const shared = `${import.meta.env.BASE_URL}assets/shared/audio/`;
    const ep1 = `${import.meta.env.BASE_URL}assets/ep1/audio/`;
    const through = (buffer: AudioBuffer, cutoff: number, gain: number): AudioBuffer => {
      // Mixed to one channel, then through the boards: two passes of a low-pass.
      const rate = buffer.sampleRate;
      const out = new Float32Array(buffer.length + Math.round(rate * 0.08));
      for (let ch = 0; ch < buffer.numberOfChannels; ch++) {
        const data = buffer.getChannelData(ch);
        for (let i = 0; i < data.length; i++) out[i] += data[i] / buffer.numberOfChannels;
      }
      biquad(out, rate, "lowpass", cutoff, 0.75);
      biquad(out, rate, "lowpass", cutoff * 1.3, 0.6);
      for (let i = 0; i < out.length; i++) out[i] *= gain;
      return audio.buffer(out, rate);
    };
    const load = (base: string, file: string) =>
      audio.load([`${base}${file}.ogg`, `${base}${file}.m4a`]);
    const stepFiles = [0, 1, 2, 3, 4].map((k) => `sfx_step_teak_00${k}`);
    const creakFiles = [1, 2, 3].map((k) => `sfx_ep1_studio_creak_${k}`);
    const [steps, creaks] = await Promise.all([
      Promise.all(stepFiles.map((f) => load(shared, f))),
      Promise.all(creakFiles.map((f) => load(ep1, f))),
    ]);
    const above = new Vector3(0, CEILING, 0);
    for (const [k, buffer] of steps.entries())
      if (buffer)
        this.steps.push(
          await audio.spatialSound(
            `studio_upstairs_step_${k}`,
            through(buffer, 620, 2.2),
            "threat",
            above,
            {
              minDistance: 1.6,
              maxDistance: 14,
              volume: 0.62,
            },
          ),
        );
    for (const [k, buffer] of creaks.entries())
      if (buffer)
        this.creaks.push(
          await audio.spatialSound(
            `studio_upstairs_creak_${k}`,
            through(buffer, 1400, 1.4),
            "threat",
            above,
            {
              minDistance: 1.4,
              maxDistance: 12,
              volume: 0.5,
            },
          ),
        );
  }

  /** From now, whoever is up there keeps pace with her. */
  start(): void {
    if (this.active) return;
    this.active = true;
    this.lastStep = this.time;
    this.unsubscribe = this.game.bus.on("player:step", () => this.hers());
  }

  /** At the threshold, weight lands on the next ceiling joist and dust crosses the player's path. */
  lastFootfall(): void {
    const ahead = this.game.camera.getDirection(Vector3.Forward());
    const at = stepAbove(this.game.player.feet, ahead.negate());
    this.play(this.steps, at, 1);
    this.play(this.creaks, at, 0.65);
    this.dust(new Vector3(at.x, CEILING - 0.02, at.z), 24);
  }

  /** At the stairs: nothing more from above. */
  stop(): void {
    this.active = false;
    this.pending = [];
    this.unsubscribe?.();
    this.unsubscribe = null;
  }

  get walking(): boolean {
    return this.active;
  }

  update(dt: number, light: number): void {
    this.time += dt;
    for (const mote of this.motes) {
      if (mote.life <= 0) continue;
      mote.age += dt;
      const p = mote.age / mote.life;
      if (p >= 1) {
        mote.life = 0;
        mote.mesh.isVisible = false;
        continue;
      }
      mote.mesh.position.y -= mote.fall * dt;
      mote.mesh.position.addInPlace(mote.drift.scale(dt));
      // Seen only where light reaches it; fading in out of the boards, out as it settles.
      const glow = 0.25 + 0.75 * Math.min(1, light);
      mote.mesh.visibility = Math.min(1, p / 0.12) * (1 - p) * 0.85 * glow;
    }
    if (!this.active) return;
    for (let i = this.pending.length - 1; i >= 0; i--)
      if (this.time >= this.pending[i].at) this.step(this.pending.splice(i, 1)[0].where);
    // She has stopped: one more step above, then stillness.
    if (!this.settled && this.time - this.lastHers > 0.62) {
      this.settled = true;
      // One last foot comes down directly overhead after Sora has stopped.
      const feet = this.game.player.feet;
      this.pending.push({
        at: this.time + 0.12,
        where: new Vector3(feet.x, CEILING + 0.12, feet.z),
      });
    }
    // Standing still a while: the board right over her head.
    if (
      this.settled &&
      this.stillCreaks < 3 &&
      this.time - this.lastHers > UPSTAIRS.stillCreak &&
      this.time - this.lastStep > UPSTAIRS.stillCreak
    ) {
      this.stillCreaks++;
      this.lastStep = this.time;
      const feet = this.game.player.feet;
      const over = new Vector3(feet.x + 0.15, CEILING + 0.1, feet.z + 0.1);
      this.play(this.creaks, over, 0.9);
      this.dust(over, 16);
    }
  }

  /** Sora took a step: so does whoever is above, a moment after. */
  private hers(): void {
    this.lastHers = this.time;
    this.settled = false;
    this.stillCreaks = Math.max(0, this.stillCreaks - 1);
    this.pending.push({
      at: this.time + UPSTAIRS.delay + this.rand() * 0.05,
      where: this.behind(),
    });
  }

  private behind(): Vector3 {
    const forward = this.game.camera.getDirection(Vector3.Forward());
    return stepAbove(this.game.player.feet, forward);
  }

  private step(where: Vector3): void {
    this.lastStep = this.time;
    this.count++;
    this.play(this.steps, where, 0.75 + this.rand() * 0.25);
    // Every few steps a board takes the weight with a creak, and dust comes down.
    if (this.count % 4 === 0) this.play(this.creaks, where, 0.45 + this.rand() * 0.2);
    if (this.count % 3 === 0) this.dust(new Vector3(where.x, CEILING - 0.02, where.z), 8);
  }

  private play(pool: StaticSound[], at: Vector3, loudness: number): void {
    if (!pool.length) return;
    let k = Math.floor(this.rand() * pool.length);
    if (pool === this.steps && pool.length > 1 && k === this.stepIndex) k = (k + 1) % pool.length;
    if (pool === this.steps) this.stepIndex = k;
    const sound = pool[k];
    sound.spatial.position = at.clone();
    sound.volume = 0.62 * loudness;
    sound.play();
  }

  /** A sift of dust from between two boards, falling slowly through the dark. */
  private dust(at: Vector3, count: number): void {
    let made = 0;
    for (const mote of this.motes) {
      if (made >= count) break;
      if (mote.life > 0) continue;
      made++;
      mote.life = 2.2 + this.rand() * 1.6;
      mote.age = 0;
      mote.fall = 0.35 + this.rand() * 0.45;
      mote.drift.set((this.rand() - 0.5) * 0.06, 0, (this.rand() - 0.5) * 0.06);
      // A line of dust along the gap between two boards.
      mote.mesh.position.set(
        at.x + (this.rand() - 0.5) * 0.5,
        at.y - this.rand() * 0.04,
        at.z + (this.rand() - 0.5) * 0.05,
      );
      const size = 0.01 + this.rand() * 0.016;
      mote.mesh.scaling.set(size, size * (1.4 + this.rand()), 1);
      mote.mesh.isVisible = true;
      mote.mesh.visibility = 0;
    }
  }

  warmupMeshes(): Mesh[] {
    return this.motes.slice(0, 1).map((m) => m.mesh);
  }
}
