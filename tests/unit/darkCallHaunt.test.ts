import { existsSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { seededRandom } from "@/audio/synth";
import { assetByteSize } from "./lfsAsset";
import {
  DARK_CALL_PHRASES,
  DARK_CALL_SPEAKERS,
  darkCallAssetName,
  darkCallOriginBehind,
  darkCallZoneAt,
  pickDarkCallPhrase,
  synthDarkCallVoice,
  type DarkCallPersona,
  type DarkCallZone,
} from "@/episodes/ep1/village/DarkCallHaunt";

describe("DarkCallHaunt — whisper voice calling Sora from the dark", () => {
  it("detects Funeral Area, Inside Main House, and Rooftop/Attic Room zones", () => {
    expect(darkCallZoneAt({ x: -1.25, y: 0, z: -14.05 })).toBe("funeral");
    expect(darkCallZoneAt({ x: 0.5, y: 2.5, z: -18.5 })).toBe("house");
    expect(darkCallZoneAt({ x: 0.5, y: 5.25, z: -18.0 })).toBe("rooftop");
    // Open roadside yard far from house should not trigger indoor/funeral dark calls
    expect(darkCallZoneAt({ x: 0, y: 0, z: 50 })).toBeNull();
  });

  it("includes scary bilingual English + Khmer phrases for all 3 voices in all 3 zones", () => {
    const zones: DarkCallZone[] = ["funeral", "house", "rooftop"];
    const personas: DarkCallPersona[] = ["neakTa", "ghost", "vuthy"];
    for (const z of zones) {
      for (const p of personas) {
        const match = DARK_CALL_PHRASES.filter((ph) => ph.zone === z && ph.persona === p);
        expect(match.length, `${z}/${p}`).toBeGreaterThanOrEqual(1);
        for (const ph of match) {
          expect(ph.en.length).toBeGreaterThan(10);
          expect(ph.km.length).toBeGreaterThan(10);
          expect(ph.seconds).toBeGreaterThanOrEqual(2.0);
          expect(ph.seconds).toBeLessThanOrEqual(5.0);
        }
      }
    }
    for (const p of personas) {
      expect(DARK_CALL_SPEAKERS[p].en.length).toBeGreaterThan(3);
      expect(DARK_CALL_SPEAKERS[p].km.length).toBeGreaterThan(3);
    }
  });

  it("rotates across personas without repeating the same voice back-to-back", () => {
    const used = new Set<string>();
    let last: DarkCallPersona | null = null;
    const seenPersonas = new Set<DarkCallPersona>();
    for (let i = 0; i < 3; i++) {
      const picked = pickDarkCallPhrase("rooftop", used, last, () => 0.1);
      expect(picked.persona).not.toBe(last);
      used.add(picked.id);
      last = picked.persona;
      seenPersonas.add(picked.persona);
    }
    expect(seenPersonas.size).toBe(3);
  });

  it("places the spatial voice source behind Sora's forward gaze", () => {
    const eye = new Vector3(0, 4.1, -18);
    const forward = new Vector3(0, 0, -1); // looking North (-Z)
    const at = darkCallOriginBehind(eye, forward, 1, 2.6);
    expect(at.z).toBeGreaterThan(eye.z + 2.0); // behind Sora (+Z)
    expect(Math.abs(at.x - eye.x)).toBeGreaterThan(0.5); // offset toward a dark corner
  });

  it("synthesizes bounded non-silent audio buffers for Neak Ta, Ghost, and Vuthy", () => {
    for (const persona of ["neakTa", "ghost", "vuthy"] as const) {
      const buf = synthDarkCallVoice(persona, 22050, seededRandom(42));
      expect(buf.length).toBeGreaterThan(44100);
      let peak = 0;
      for (let i = 0; i < buf.length; i++) {
        expect(Number.isFinite(buf[i])).toBe(true);
        peak = Math.max(peak, Math.abs(buf[i]));
      }
      expect(peak).toBeGreaterThan(0.5);
      expect(peak).toBeLessThanOrEqual(0.85);
    }
  });

  it("ships mastered spoken Khmer .ogg and .m4a audio clips for every dark-call phrase", () => {
    for (const phrase of DARK_CALL_PHRASES) {
      const stem = darkCallAssetName(phrase.id);
      for (const ext of ["ogg", "m4a"]) {
        const path = `public/assets/ep1/audio/${stem}.${ext}`;
        expect(existsSync(path), path).toBe(true);
        expect(assetByteSize(path), path).toBeGreaterThan(10000);
      }
    }
  });
});
