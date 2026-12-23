import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AudioSystem } from "@/audio/AudioSystem";
import { seededRandom, wetStep } from "@/audio/synth";
import { ep1AudioUrls } from "./VillageAudio";

/**
 * Preay's spatialized movement presence (Acts II–III & village stalks):
 * bare feet dragging in the mud, with procedural fallback offline.
 * Ghost breath/sniff audio has been removed.
 */
export class StalkerVoice {
  private readonly drags: StaticSound[] = [];
  private next = 0;

  constructor(private readonly volume = 0.96) {}

  async load(audio: AudioSystem | null, name: string, seed: number): Promise<void> {
    if (!audio) return;
    const rate = audio.context.sampleRate;
    const at = Vector3.Zero();

    const [recMud1, recMud2, recMud3] = await Promise.all([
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
  }

  step(feet: Vector3): void {
    const drag = this.drags[this.next++ % Math.max(1, this.drags.length)];
    if (!drag) return;
    drag.spatial.position = feet.add(new Vector3(0, 0.05, 0));
    drag.spatial.update?.();
    drag.play();
  }

  breathe(_feet: Vector3 | null, _urgency = 0, _presence = 1): void {
    // Ghost breath audio intentionally removed.
  }

  sniffAt(_feet: Vector3): void {
    // Ghost breath/sniff audio intentionally removed.
  }

  stop(): void {
    for (const drag of this.drags) drag.stop();
  }
}
