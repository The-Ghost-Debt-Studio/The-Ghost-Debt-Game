import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AudioSystem } from "@/audio/AudioSystem";
import { rattlingBreath, seededRandom, wetStep } from "@/audio/synth";
import { sniff } from "./houseSounds";
import { ep1AudioUrls } from "./VillageAudio";

const HEAD = 1.62;

/**
 * Preay's intimate, spatialized vocal & movement presence (Acts II–III & village stalks):
 * backed by real recordings: her close breath, a breath drawn in as she stops to listen,
 * and her bare feet dragging in the mud (no throat rattle; Nov 29, 2026), with procedural
 * fallback offline.
 */
export class StalkerVoice {
  private readonly drags: StaticSound[] = [];
  private breath: StaticSound | null = null;
  private sniffSound: StaticSound | null = null;
  private breathing = false;
  private next = 0;

  constructor(private readonly volume = 0.96) {}

  async load(audio: AudioSystem | null, name: string, seed: number): Promise<void> {
    if (!audio) return;
    const rate = audio.context.sampleRate;
    const at = Vector3.Zero();

    // Her breath, a breath drawn in as she stops to listen, and realistic soft wet mud bare-foot drags.
    const [recBreath, recSniff, recMud1, recMud2, recMud3] = await Promise.all([
      audio.load(ep1AudioUrls("sfx_ep1_preay_breath_1")),
      audio.load(ep1AudioUrls("sfx_ep1_preay_breath_2")),
      audio.load(ep1AudioUrls("sfx_ep1_ghost_step_mud_1")),
      audio.load(ep1AudioUrls("sfx_ep1_ghost_step_mud_2")),
      audio.load(ep1AudioUrls("sfx_ep1_ghost_step_mud_3")),
    ]);
    const mudClips = [recMud1, recMud2, recMud3];

    for (let k = 0; k < 3; k++) {
      const drag = await audio.spatialSound(
        `${name}_drag_${k}`,
        mudClips[k] ?? audio.buffer(wetStep(rate, seededRandom(seed + k)), rate),
        "threat",
        at,
        {
          panning: "HRTF",
          minDistance: 3.6,
          maxDistance: 34,
          rolloffFactor: 0.72,
          volume: this.volume * 0.9,
        },
      );
      drag.playbackRate = 0.88 + k * 0.05;
      this.drags.push(drag);
    }

    this.breath = await audio.spatialSound(
      `${name}_breath`,
      recBreath ?? audio.buffer(rattlingBreath(rate, seededRandom(seed + 10)), rate),
      "threat",
      at,
      {
        panning: "HRTF",
        loop: true,
        minDistance: 3.8,
        maxDistance: 34,
        rolloffFactor: 0.7,
        volume: 0,
      },
    );

    this.sniffSound = await audio.spatialSound(
      `${name}_sniff`,
      recSniff ?? audio.buffer(sniff(rate, seededRandom(seed + 12)), rate),
      "threat",
      at,
      {
        panning: "HRTF",
        minDistance: 3.8,
        maxDistance: 34,
        rolloffFactor: 0.7,
        volume: this.volume * 1.12,
      },
    );
  }

  step(feet: Vector3): void {
    const drag = this.drags[this.next++ % Math.max(1, this.drags.length)];
    if (!drag) return;
    drag.spatial.position = feet.add(new Vector3(0, 0.05, 0));
    drag.spatial.update?.();
    drag.play();
  }

  breathe(feet: Vector3 | null, urgency = 0, presence = 1): void {
    const breath = this.breath;
    if (!breath) return;
    if (!feet) {
      if (this.breathing) breath.stop();
      this.breathing = false;
      return;
    }
    const headPos = feet.add(new Vector3(0, HEAD, 0));
    breath.spatial.position = headPos;
    breath.spatial.update?.();
    breath.volume = this.volume * (0.82 + 0.36 * urgency) * Math.max(0, Math.min(1, presence));
    breath.playbackRate = 0.92 + 0.3 * urgency;
    if (!this.breathing) breath.play();
    this.breathing = true;
    // Only her breath: no throat rattle, however hard she hurries (Nov 29, 2026).
  }

  sniffAt(feet: Vector3): void {
    const pos = feet.add(new Vector3(0, HEAD - 0.1, 0));
    if (this.sniffSound) {
      this.sniffSound.spatial.position = pos;
      this.sniffSound.spatial.update?.();
      this.sniffSound.play();
    }
  }

  stop(): void {
    this.breathe(null);
    for (const drag of this.drags) drag.stop();
    this.sniffSound?.stop();
  }
}
