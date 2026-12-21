/**
 * The red cords led from the old shrine out over its clearing (village/shrineStrings): from
 * which part of it each goes, which way, and what is hung on it. Over the way in from the trail
 * they pass well above anybody's head.
 */
export interface StringLine {
  /** Where on the house it is made fast (tools/areas/build-shrine-bindings.py, tie_*). */
  readonly tie: string;
  /** Which way it goes, from straight out before the doors round to its own side (radians). */
  readonly toward: number;
  /** How high it is tied on the tree, and how far it hangs between (m). */
  readonly high: number;
  readonly sag: number;
  /** How many strips hang on it, and how many small straw people among them. */
  readonly strips: number;
  readonly dolls: number;
}

export const SHRINE_LINES: readonly StringLine[] = [
  { tie: "ridge", toward: 0.35, high: 3.35, sag: 0.22, strips: 8, dolls: 2 },
  { tie: "ridge", toward: -0.5, high: 3.2, sag: 0.26, strips: 8, dolls: 2 },
  { tie: "brow_left", toward: 0.75, high: 3.0, sag: 0.12, strips: 7, dolls: 1 },
  { tie: "brow_right", toward: 0.8, high: 3.1, sag: 0.12, strips: 7, dolls: 1 },
  { tie: "shoulder_left", toward: 1.2, high: 2.7, sag: 0.16, strips: 5, dolls: 2 },
  { tie: "eave_right", toward: 1.15, high: 2.75, sag: 0.14, strips: 5, dolls: 2 },
  { tie: "eave_left", toward: 1.6, high: 2.5, sag: 0.1, strips: 4, dolls: 1 },
  { tie: "shoulder_right", toward: 1.65, high: 2.6, sag: 0.12, strips: 4, dolls: 1 },
  { tie: "back_left", toward: 2.3, high: 2.6, sag: 0.12, strips: 3, dolls: 0 },
  { tie: "back_right", toward: 2.3, high: 2.6, sag: 0.12, strips: 3, dolls: 0 },
];

/** Where along a line (0 the house, 1 the tree) each thing hangs; the dolls are spread among the strips. */
export function hangAt(line: StringLine): { t: number; doll: boolean }[] {
  const count = line.strips + line.dolls;
  const dolls = new Set(
    Array.from({ length: line.dolls }, (_, i) => Math.round(((i + 0.6) * count) / line.dolls) - 1),
  );
  return Array.from({ length: count }, (_, i) => ({
    t: 0.12 + (0.76 * (i + 0.5)) / count,
    doll: dolls.has(i),
  }));
}

/** A strip's yaw, turned about if it must be for its written side (+z) to be to the reader. */
export function written(
  yaw: number,
  at: { readonly x: number; readonly z: number },
  reader: { readonly x: number; readonly z: number },
): number {
  const front = Math.sin(yaw) * (reader.x - at.x) + Math.cos(yaw) * (reader.z - at.z);
  return front < 0 ? yaw + Math.PI : yaw;
}
