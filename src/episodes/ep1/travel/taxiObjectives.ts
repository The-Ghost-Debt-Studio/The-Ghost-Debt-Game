import { t } from "@/data/strings";
import type { Objective } from "@/ui/html/StoryUi";

export interface TaxiObjectiveState {
  elapsed: number;
  duration: number;
  lookedAround: boolean;
}

/**
 * Studio-style live checklist for the Phnom Penh -> Kampong Speu night drive:
 * ticks off each stretch of the monsoon road and tracks cabin exploration.
 */
export function taxiObjectives(state: TaxiObjectiveState): {
  lines: Objective[];
  progress: number;
} {
  const duration = Math.max(1, state.duration);
  const elapsed = Math.max(0, Math.min(duration, state.elapsed));
  return {
    progress: elapsed / duration,
    lines: [
      { text: t("objective.taxi.title") },
      { text: t("objective.taxi.look"), sub: true, done: state.lookedAround },
      { text: t("objective.taxi.road"), sub: true, done: elapsed >= 24 },
      { text: t("objective.taxi.forest"), sub: true, done: elapsed >= 54 },
      { text: t("objective.taxi.arrive"), sub: true, done: elapsed >= duration - 2 },
    ],
  };
}
