import { TAXI_CONVERSATION, sampleVoiceEnvelope } from "./taxiConversation";
import { TAXI_MIRROR, taxiFlinch } from "./taxiApparitions";
import { taxiAnxietyLevel } from "./TaxiSoundscape";

/** Weights (0–1) for the driver's baked head/face shapes; blinking is timed separately. */
export interface DriverFace {
  talk: number;
  look_road: number;
  look_sora: number;
  nod: number;
  grip: number;
}

/** Weights (0–1) for the driver's live skeletal body & steering-wheel morphs. */
export interface DriverBodyPose {
  steer_left: number;
  steer_right: number;
  grip_tense: number;
  breathe: number;
  lean_peer: number;
}

/** Weights (0–1) for Sora's live skeletal hands, cuffs, nails & wristwatch morphs. */
export interface SoraBodyPose {
  breathe: number;
  tense_grip: number;
  fidget: number;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));
const ease = (x: number) => {
  const c = clamp01(x);
  return c * c * (3 - 2 * c);
};
/** Rises over `rise` s from `from`, holds, falls over `fall` s to `to`. */
const window = (t: number, from: number, to: number, rise = 0.4, fall = 0.5) =>
  Math.min(ease((t - from) / rise), ease((to - t) / fall));
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
/**
 * Slow organic drift, -1..1: three unrelated slow waves, never a visible repeat. A person
 * is never still: the eyes wander a little, the hands correct the wheel, the body settles.
 */
export const drift = (t: number, seed = 0) =>
  Math.sin(t * 0.71 + seed * 1.3) * 0.5 +
  Math.sin(t * 1.37 + seed * 2.9 + 0.4) * 0.3 +
  Math.sin(t * 2.53 + seed * 0.7 + 2.2) * 0.2;

/**
 * Quick glances at the rear-view mirror (ride seconds): a driver's habit, taken in the
 * quiet stretches, never while he talks or something is in the road.
 */
export const DRIVER_MIRROR_CHECKS = [9.6, 19.4, 27.6, 56.0] as const;

/**
 * What the driver's face and hands do at ride time `t`. Speaking, his jaw moves
 * gently on syllables about three a second, closing between words and at the
 * end of the line; he glances round to Sora as he starts, then back to the road,
 * nodding on the stressed words and tapping two fingers on the rim. When
 * Sora speaks he half turns to listen. Otherwise he watches the road, except
 * while he keeps looking into the trees (20–34 s), and the shock of the crossing
 * snaps his eyes forward.
 */
export function taxiDriverFace(t: number): DriverFace {
  let talk = 0,
    sora = 0,
    nod = 0,
    grip = 0.12 * Math.max(0, Math.sin(t * 0.7)) ** 8;
  for (const [index, line] of TAXI_CONVERSATION.entries()) {
    const end = line.at + line.seconds,
      inLine = window(t, line.at, end, 0.25, 0.4);
    if (inLine <= 0) continue;
    const s = t - line.at;
    if (line.speaker === "Driver") {
      const clipEnd = line.at + Math.min(line.seconds, line.clip);
      const env = sampleVoiceEnvelope(line, s);
      if (env !== null) {
        // Real audio-synced Khmer syllable loudness envelope driving the carved parted-lip jaw morph:
        // gamma lift (env ** 0.72) makes every spoken syllable clearly articulate his jaw & lips
        // while still closing cleanly to zero on natural pauses and line ends.
        const tailFade = ease((clipEnd - t) / 0.14);
        const leadFade = ease(s / 0.05);
        talk = clamp01(Math.pow(env, 0.72) * 0.84 * leadFade * tailFade);
      } else if (t < clipEnd) {
        const syllable = s * 3.2 + hash(index) * 3,
          word = Math.floor(syllable / 3.2),
          within = syllable - word * 3.2,
          open = within < 2.5 ? Math.sin((within % 1) * Math.PI) ** 1.35 : 0;
        talk = inLine * open * (0.48 + 0.34 * hash(index * 31 + word)) * ease((clipEnd - t) / 0.22);
      }
      // Keep his face turned cleanly toward Sora across his spoken take so she clearly sees his
      // expression and moving lips, then glance back to the wet road before the line finishes.
      const glanceEnd = line.at + Math.min(line.clip, Math.max(1.4, line.seconds - 0.75));
      sora = Math.max(sora, window(t, line.at, glanceEnd, 0.32, 0.55) * 0.86);
      nod = inLine * 0.58 * Math.max(0, Math.sin(s * 2.4 + hash(index))) ** 6;
      // Two fingers of his near hand lift and tap the rim as he talks.
      const taps = 0.5 + 0.5 * Math.sin(s * 7);
      grip = Math.max(grip, window(t, line.at + 0.6, line.at + 2.6, 0.3, 0.5) * 0.85 * taps);
    } else {
      sora = Math.max(sora, window(t, line.at + 0.5, line.at + 2.2, 0.5, 0.7) * 0.4);
    }
  }
  // Subtle uneasy mirror-check micro-nod as the back-seat rider first sits behind Sora!
  const mirrorCheck = window(
    t,
    TAXI_MIRROR.seated.from + 0.3,
    TAXI_MIRROR.seated.to - 0.3,
    0.4,
    0.5,
  );
  nod = Math.min(1, nod + mirrorCheck * 0.16);
  // His own glances at the mirror: the head comes a little round and up, and back.
  for (const at of DRIVER_MIRROR_CHECKS)
    sora = Math.max(sora, window(t, at, at + 0.75, 0.18, 0.3) * 0.3);
  // Eyes and head never quite still: a slow wander, a small settling nod over the bumps.
  const wander = 0.5 + 0.5 * drift(t, 3);
  sora = Math.min(1, sora + 0.05 * wander);
  nod = Math.min(1, nod + 0.04 * (0.5 + 0.5 * drift(t * 1.7, 5)));
  // He keeps looking into the forest on Sora's side (his rest pose) while she asks
  // why, then mostly watches the road; the crossing snaps his eyes forward.
  const forest = Math.max(window(t, 20.5, 24, 0.8, 0.8), window(t, 26.5, 34, 0.8, 0.8));
  const road = Math.max(
    0.85 * (1 - forest) * (1 - sora),
    taxiFlinch(t),
    window(t, 44, 50, 0.4, 1.5) * 0.9,
  );
  return { talk, look_road: road, look_sora: sora * (1 - taxiFlinch(t)), nod, grip };
}

/**
 * Live human driving behavior for the driver's arms, hands, shirt cuffs & torso:
 * his hands physically turn the bakelite steering wheel around bends & emergency swerves,
 * clench white-knuckled during haunts/braking, breathe faster with fear, and lean forward
 * peering into dense monsoon rain & jungle fog.
 */
export function taxiDriverBody(t: number, wheelAngle: number): DriverBodyPose {
  const anxiety = taxiAnxietyLevel(t);
  const flinch = taxiFlinch(t);
  const braking = ease((t - 62.0) / 3.0) * (1 - ease((t - 70.5) / 1.5));
  const steerNorm = Math.max(-1, Math.min(1, wheelAngle / 0.16));

  // Breathing from a relaxed ~15 a minute to a tense ~32 after scares, each breath a little
  // different in depth and length (the phase wanders).
  const breathPhase = t * (1.55 + anxiety * 1.35) + drift(t * 0.31, 7) * 0.9;
  const depth = 0.42 + 0.52 * anxiety + 0.08 * drift(t * 0.43, 9);
  const breathe = clamp01((0.5 + 0.5 * Math.sin(breathPhase)) * depth);

  // Peering forward through heavy rain/fog before the crossing & village braking
  const lean_peer = clamp01(
    Math.max(
      window(t, 18.2, 23.8, 1.2, 1.0) * 0.55,
      window(t, 33.2, 38.6, 1.4, 0.9) * 0.82,
      window(t, 63.5, 68.5, 1.0, 1.4) * 0.65,
      flinch * 0.72,
    ),
  );

  // White-knuckle steering-wheel clench during fear spikes, swerve & hard braking
  const grip_tense = clamp01(anxiety * 0.48 + flinch * 0.92 + braking * 0.42);

  return {
    steer_left: clamp01(steerNorm),
    steer_right: clamp01(-steerNorm),
    grip_tense,
    breathe,
    lean_peer,
  };
}

/**
 * Live human passenger behavior for Sora's hands, sleeves, nails & antique wristwatch:
 * - Natural subtle breathing accelerating gently when scared
 * - Unconscious wrist/finger fidget & subtle watch-check tilt during quiet stretches
 * - Sharp white-knuckle knee/trouser clench + lingering adrenaline hand tremor on every shock!
 */
export function taxiSoraBody(t: number): SoraBodyPose {
  const anxiety = taxiAnxietyLevel(t);
  const flinch = taxiFlinch(t);

  // Subtle calm chest/lap breathing that quickens visibly when terrified
  const breathe = clamp01(
    (0.5 + 0.5 * Math.sin(t * (1.42 + anxiety * 1.55) + 0.8)) * (0.38 + 0.58 * anxiety),
  );

  // Post-mirror-scare lingering nervous grip that slowly releases as the road quiets
  const mirrorAftershock =
    window(t, TAXI_MIRROR.seated.from, TAXI_MIRROR.seated.to + 3.4, 0.08, 2.2) * 0.68;
  // Microscopic adrenaline hand tremor right after big shocks
  const tremor = flinch > 0.14 ? Math.sin(t * 62) * 0.09 * flinch : 0;
  const tense_grip = clamp01(Math.max(anxiety * 0.42, flinch * 0.96, mirrorAftershock) + tremor);

  // Gentle organic watch-glance tilt & fingertip rest shift during calm stretches only
  const calm = 1 - clamp01(anxiety * 1.3 + flinch * 2.0);
  const fidgetWave =
    window(t, 5.2, 9.6, 1.1, 1.3) * 0.72 +
    window(t, 13.8, 17.0, 0.9, 1.0) * 0.55 +
    window(t, 26.2, 30.8, 1.0, 1.2) * 0.65 +
    window(t, 41.8, 45.2, 0.9, 1.0) * 0.58;
  const fidget = clamp01(fidgetWave * calm);

  return { breathe, tense_grip, fidget };
}
