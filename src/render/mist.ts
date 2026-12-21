/** Local ground volumes; no camera-wide increase in brightness or fog density. */
export interface MistPocket {
  x: number;
  z: number;
  radiusX: number;
  radiusZ: number;
  baseY: number;
  height: number;
  density: number;
}

export const MAX_MIST_POCKETS = 8;
