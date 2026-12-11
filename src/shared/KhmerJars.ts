import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { seededRandom } from "@/audio/synth";
import { villageBrandTextureUrl } from "@/episodes/ep1/village/VillageBrandLibrary";

/**
 * The clay jars (ពាង) of the villages: one thrown shape and three wares, each with a colour,
 * normal and occlusion/roughness map that wraps once round the jar from the lip to the foot
 * (tools/build-jar-textures.mjs).
 */
export type JarWare = "martaban" | "ochre" | "stone";
export const JAR_WARES: readonly JarWare[] = ["martaban", "ochre", "stone"];

/** Outer wall from the foot to the top of the lip: radius and height, as shares of the whole. */
const OUTER: readonly (readonly [number, number])[] = [
  [0.59, 0],
  [0.62, 0.012],
  [0.64, 0.035],
  [0.71, 0.09],
  [0.85, 0.19],
  [0.955, 0.31],
  [1, 0.44],
  [0.985, 0.55],
  [0.92, 0.67],
  [0.81, 0.78],
  [0.69, 0.865],
  [0.605, 0.92],
  [0.588, 0.943],
  [0.61, 0.962],
  [0.65, 0.974],
  [0.662, 0.986],
  [0.646, 0.998],
  [0.615, 1],
];
/** Inner wall from the top of the lip, where the outer one ends, to the middle of the floor. */
const INNER: readonly (readonly [number, number])[] = [
  OUTER[OUTER.length - 1],
  [0.585, 0.988],
  [0.562, 0.95],
  [0.575, 0.915],
  [0.655, 0.862],
  [0.775, 0.775],
  [0.885, 0.665],
  [0.945, 0.55],
  [0.955, 0.44],
  [0.905, 0.31],
  [0.79, 0.2],
  [0.62, 0.13],
  [0.4, 0.105],
  [0, 0.1],
];

type Pair = readonly [number, number];
/** A smooth run through `points`, `steps` to each span. */
function curve(points: readonly Pair[], steps: number): Pair[] {
  const out: Pair[] = [];
  const at = (i: number) => points[Math.max(0, Math.min(points.length - 1, i))];
  for (let i = 0; i < points.length - 1; i++)
    for (let k = 0; k < steps; k++) {
      const t = k / steps;
      const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
      const mix = (n: 0 | 1) =>
        0.5 *
        (2 * p1[n] +
          (p2[n] - p0[n]) * t +
          (2 * p0[n] - 5 * p1[n] + 4 * p2[n] - p3[n]) * t * t +
          (3 * p1[n] - p0[n] - 3 * p2[n] + p3[n]) * t * t * t);
      out.push([Math.max(0, mix(0)), mix(1)]);
    }
  out.push(points[points.length - 1]);
  return out;
}

const materials = new WeakMap<Scene, Map<JarWare, PBRMaterial>>();

/** The one material of a ware in a scene; every jar of it shares the maps. */
export function jarWareMaterial(scene: Scene, ware: JarWare, maxLights = 8): PBRMaterial {
  let kept = materials.get(scene);
  if (!kept) materials.set(scene, (kept = new Map<JarWare, PBRMaterial>()));
  const known = kept.get(ware);
  if (known) return known;
  const map = (kind: "bc" | "n" | "orm") => {
    const t = new Texture(
      villageBrandTextureUrl(`jar_${ware}_${kind}`),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    t.wrapU = Texture.WRAP_ADDRESSMODE;
    t.wrapV = Texture.CLAMP_ADDRESSMODE;
    t.anisotropicFilteringLevel = 8;
    if (kind !== "bc") t.gammaSpace = false;
    return t;
  };
  const m = new PBRMaterial(`M_khmer_jar_${ware}`, scene);
  m.albedoTexture = map("bc");
  m.bumpTexture = map("n");
  m.bumpTexture.level = 1.15;
  m.invertNormalMapY = true;
  // Held a hand's breadth from the lamp, pale ware burned out to yellow and white.
  if (ware === "ochre") m.albedoColor = new Color3(0.62, 0.58, 0.54);
  if (ware === "stone") m.albedoColor = new Color3(0.66, 0.64, 0.62);
  m.metallicTexture = map("orm");
  m.metallic = 0;
  m.roughness = 1;
  m.useRoughnessFromMetallicTextureAlpha = false;
  m.useRoughnessFromMetallicTextureGreen = true;
  m.useAmbientOcclusionFromMetallicTextureRed = true;
  if (ware !== "stone") {
    // Ash glaze is glass: a thin wet sheen over the runs.
    m.clearCoat.isEnabled = true;
    m.clearCoat.intensity = ware === "ochre" ? 0.2 : 0.28;
    m.clearCoat.roughness = 0.34;
  }
  m.enableSpecularAntiAliasing = true;
  m.maxSimultaneousLights = maxLights;
  kept.set(ware, m);
  return m;
}

export interface KhmerJarOptions {
  height: number;
  /** The widest point of the belly, from the axis (m). */
  radius: number;
  ware: JarWare;
  /** Makes this jar's wobble and the turn of its glaze its own. */
  seed?: number;
  lugs?: number;
  segments?: number;
}

/**
 * One hollow jar standing on y = 0, thrown a little out of true, with its lugs. The outside
 * wears its ware's maps; the inside is raw clay that darkens down the throat.
 */
export function buildKhmerJar(scene: Scene, name: string, opts: KhmerJarOptions): Mesh {
  const { height, radius } = opts;
  const random = seededRandom(7700 + (opts.seed ?? 0) * 131);
  const turn = random();
  const lean = [random() * 6.28, random() * 6.28] as const;
  const out = 0.005 + random() * 0.006;
  const segments = opts.segments ?? 48;
  const outer = curve(OUTER, 3);
  const inner = curve(INNER, 2);
  // Down the outside by length, so that the bands are never stretched where the wall leans.
  const along = [0];
  for (let i = 1; i < outer.length; i++)
    along.push(
      along[i - 1] +
        Math.hypot(
          (outer[i][0] - outer[i - 1][0]) * radius,
          (outer[i][1] - outer[i - 1][1]) * height,
        ),
    );
  const total = along[along.length - 1];
  const wobble = (a: number, y: number) =>
    1 +
    (Math.sin(a * 2 + lean[0] + y * 1.3) * out + Math.sin(a * 3 + lean[1]) * out * 0.5) *
      Math.sin(Math.PI * Math.min(1, y * 1.15));

  const positions: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const indices: number[] = [];
  const wall = (
    points: readonly Pair[],
    v: (i: number) => number,
    light: (y: number) => number,
  ) => {
    const base = positions.length / 3;
    points.forEach(([r, y], i) => {
      for (let k = 0; k <= segments; k++) {
        const a = (k / segments) * Math.PI * 2;
        const rr = r * radius * wobble(k === segments ? 0 : a, y);
        positions.push(Math.cos(a) * rr, y * height, Math.sin(a) * rr);
        uvs.push(k / segments + turn, v(i));
        const l = light(y);
        colors.push(l, l, l, 1);
      }
    });
    const row = segments + 1;
    for (let i = 0; i < points.length - 1; i++)
      for (let k = 0; k < segments; k++) {
        const a = base + i * row + k;
        indices.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
      }
  };
  wall(
    outer,
    (i) => 1 - along[i] / total,
    () => 1,
  );
  wall(
    inner,
    (i) => 0.9 + 0.06 * Math.abs(((i * 0.37) % 2) - 1),
    (y) => 0.1 + 0.5 * Math.max(0, (y - 0.1) / 0.9) ** 2,
  );

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  // The seam's two edges are one line on the jar.
  const row = segments + 1;
  for (let i = 0; i < positions.length / 3; i += row)
    for (let n = 0; n < 3; n++) {
      const a = i * 3 + n;
      const b = (i + segments) * 3 + n;
      normals[a] = normals[b] = (normals[a] + normals[b]) / 2;
    }
  const data = new VertexData();
  data.positions = positions;
  data.indices = indices;
  data.normals = normals;
  data.uvs = uvs;
  data.colors = colors;
  const body = new Mesh(name, scene);
  data.applyToMesh(body);

  const lugs = opts.lugs ?? 4;
  const parts: Mesh[] = [body];
  for (let k = 0; k < lugs; k++) {
    const a = ((k + 0.12) / lugs) * Math.PI * 2 + (random() - 0.5) * 0.12;
    const at = (r: number, y: number, side: number) => {
      const b = a + (side * 0.055 * radius) / (r * radius);
      return new Vector3(Math.cos(b) * r * radius, y * height, Math.sin(b) * r * radius);
    };
    const lug = CreateTube(
      `${name}_lug_${k}`,
      {
        path: [
          at(0.78, 0.782, -1),
          at(0.845, 0.806, -0.9),
          at(0.872, 0.822, -0.35),
          at(0.872, 0.822, 0.35),
          at(0.845, 0.806, 0.9),
          at(0.78, 0.782, 1),
        ],
        radius: Math.max(0.006, radius * 0.027),
        tessellation: 8,
        cap: Mesh.CAP_ALL,
      },
      scene,
    );
    const uv = lug.getVerticesData(VertexBuffer.UVKind)!;
    for (let i = 0; i < uv.length; i += 2) {
      uv[i] = turn + k / lugs + uv[i] * 0.05;
      uv[i + 1] = 0.35 + uv[i + 1] * 0.05;
    }
    lug.setVerticesData(VertexBuffer.UVKind, uv);
    lug.setVerticesData(
      VertexBuffer.ColorKind,
      new Float32Array(lug.getTotalVertices() * 4).fill(1),
    );
    parts.push(lug);
  }
  const jar = Mesh.MergeMeshes(parts, true, true)!;
  jar.name = jar.id = name;
  jar.material = jarWareMaterial(scene, opts.ware);
  return jar;
}
