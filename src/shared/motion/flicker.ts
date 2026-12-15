import { easeBetween } from "./spring";

/** The least time between one dip of a failing light and the next (s): never three flashes a second. */
const CATCH = 0.4;

const chance = (cell: number, seed: number) => {
  const x = Math.sin(cell * 127.1 + seed * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/**
 * 0–1: a flame (or a bulb on a bad supply) that will not burn steadily. It sinks and catches again,
 * each time differently, a little over twice a second at the most: a strobe is hard on the eyes,
 * can be dangerous to some players, and looks like one.
 */
export function gutter(t: number, seed = 0): number {
  const cell = Math.floor(t / CATCH);
  const at = t / CATCH - cell;
  const depth = 0.25 + 0.65 * chance(cell, seed);
  const low = 0.3 + 0.25 * chance(cell, seed + 7);
  const dip = easeBetween(0, low, at) * (1 - easeBetween(low, 1, at));
  return 1 - depth * dip;
}

/** 0–1, up from `from` to `full`, and down again from `ebb` to `to` (all in the units of `t`). */
export function swell(t: number, from: number, full: number, ebb: number, to: number): number {
  return easeBetween(from, full, t) * (1 - easeBetween(ebb, to, t));
}
