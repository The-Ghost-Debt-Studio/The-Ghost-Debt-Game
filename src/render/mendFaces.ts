/** A surface's own copy of its geometry, as it is mended here. */
export interface Faces {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array | null;
  readonly indices: Uint32Array;
}

/** Less of its picture than this, beside what is usual, and a face shows one smeared dot. */
const FLAT = 0.12;
/** A face whose normals lean further from it than this (cosine) is lit as if it lay elsewhere. */
const ASTRAY = 0.45;

type Triple = [number, number, number];
const sub = (a: Triple, b: Triple): Triple => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a: Triple, b: Triple): Triple => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: Triple, b: Triple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const unit = (a: Triple): Triple => {
  const l = Math.hypot(...a) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * Mends bark that was cut down to few faces. A face that is wound against its normals is turned:
 * a material lit from both sides would light it from the far one. One whose normals point quite
 * elsewhere is given its own; and one that kept no width of its picture is laid flat on a piece
 * of the nearest sound bark. All three were black before a lamp.
 */
export function mendFaces(faces: Faces): Faces {
  const { positions, normals, uvs } = faces;
  const indices = faces.indices.slice();
  const at = (from: Float32Array, i: number): Triple => [
    from[i * 3],
    from[i * 3 + 1],
    from[i * 3 + 2],
  ];
  const looked: { way: Triple; middle: Triple; dense: number; astray: boolean }[] = [];
  for (let i = 0; i + 2 < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
    const [pa, pb, pc] = [at(positions, a), at(positions, b), at(positions, c)];
    // As Babylon winds a new mesh.
    let way = cross(sub(pa, pb), sub(pc, pb));
    const [na, nb, nc] = [at(normals, a), at(normals, b), at(normals, c)];
    const worn = unit([na[0] + nb[0] + nc[0], na[1] + nb[1] + nc[1], na[2] + nb[2] + nc[2]]);
    if (dot(way, worn) < 0) {
      [indices[i + 1], indices[i + 2]] = [c, b];
      way = [-way[0], -way[1], -way[2]];
    }
    const size = Math.hypot(...way);
    way = unit(way);
    const shown = uvs
      ? Math.abs(
          (uvs[b * 2] - uvs[a * 2]) * (uvs[c * 2 + 1] - uvs[a * 2 + 1]) -
            (uvs[b * 2 + 1] - uvs[a * 2 + 1]) * (uvs[c * 2] - uvs[a * 2]),
        )
      : 0;
    looked.push({
      way,
      middle: [0, 1, 2].map((k) => (pa[k] + pb[k] + pc[k]) / 3) as Triple,
      dense: size > 1e-10 ? Math.sqrt(shown / size) : -1,
      astray: size > 1e-10 && dot(way, worn) < ASTRAY,
    });
  }
  const usual = looked
    .map((one) => one.dense)
    .filter((dense) => dense > 0)
    .sort((a, b) => a - b);
  const dense = usual[usual.length >> 1] ?? 0;
  const flat = looked.map((one) => dense > 0 && one.dense >= 0 && one.dense < dense * FLAT);
  const sound = looked.flatMap((one, t) => (one.dense > dense * 0.5 && !one.astray ? [t] : []));

  const more = { positions: [] as number[], normals: [] as number[], uvs: [] as number[] };
  let next = positions.length / 3;
  looked.forEach((one, t) => {
    if (!one.astray && !flat[t]) return;
    const { way, middle } = one;
    // Across it, level; and up it.
    const level = cross([0, 1, 0], way);
    const across = Math.hypot(...level) > 0.05 ? unit(level) : ([1, 0, 0] as Triple);
    const up = cross(way, across);
    let from: readonly [number, number] | null = null;
    if (uvs && flat[t] && sound.length) {
      const far = (k: number) => Math.hypot(...sub(looked[k].middle, middle));
      const near = sound.reduce((best, k) => (far(k) < far(best) ? k : best));
      const [a, b, c] = [0, 1, 2].map((k) => indices[near * 3 + k] * 2);
      from = [(uvs[a] + uvs[b] + uvs[c]) / 3, (uvs[a + 1] + uvs[b + 1] + uvs[c + 1]) / 3];
    }
    for (let k = 0; k < 3; k++) {
      const i = indices[t * 3 + k];
      const p = at(positions, i);
      more.positions.push(...p);
      more.normals.push(...(one.astray ? way : at(normals, i)));
      if (uvs) {
        const off = sub(p, middle);
        more.uvs.push(
          from ? from[0] + dot(off, across) * dense : uvs[i * 2],
          from ? from[1] + dot(off, up) * dense : uvs[i * 2 + 1],
        );
      }
      indices[t * 3 + k] = next++;
    }
  });
  const joined = (a: Float32Array, b: readonly number[]) => {
    const out = new Float32Array(a.length + b.length);
    out.set(a);
    out.set(b, a.length);
    return out;
  };
  return {
    positions: joined(positions, more.positions),
    normals: joined(normals, more.normals),
    uvs: uvs && joined(uvs, more.uvs),
    indices,
  };
}
