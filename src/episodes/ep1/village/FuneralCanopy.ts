import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { Scene } from "@babylonjs/core/scene";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { seededRandom } from "@/audio/synth";
import { villageBrandTextureUrl, type VillageBrandId } from "./VillageBrandLibrary";

/** The four bamboo posts over the coffin, as the level has them (Babylon metres). */
const POST_X = [-2.7, -0.3] as const;
const POST_Z = [-18.65, -16.75] as const;
/** The bamboo rails lashed along the outside of the posts, that everything hangs from. */
const RAIL_Y = 2.06;
const RAIL_OUT = 0.044;
const CLOTH_OUT = 0.064;
/** How far the gathered cloth drops below its rail, and the cutwork below that. */
const DROP = 0.2;
const LACE = 0.06;
/** One gather every so often; one tie round the rail every so often. */
const GATHER = 0.058;

const smooth = (a: number, b: number, v: number): number => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** One side of the canopy: where it starts, which way it runs and which way it faces. */
interface Side {
  from: Vector3;
  along: Vector3;
  out: Vector3;
  length: number;
  seed: number;
}

function sides(): Side[] {
  const [x0, x1] = POST_X;
  const [z0, z1] = POST_Z;
  const x = new Vector3(1, 0, 0);
  const z = new Vector3(0, 0, 1);
  return [
    { from: new Vector3(x0, 0, z1), along: x, out: z, length: x1 - x0, seed: 1.7 },
    { from: new Vector3(x0, 0, z0), along: x, out: z.negate(), length: x1 - x0, seed: 4.1 },
    { from: new Vector3(x0, 0, z0), along: z, out: x.negate(), length: z1 - z0, seed: 7.3 },
    { from: new Vector3(x1, 0, z0), along: z, out: x, length: z1 - z0, seed: 9.9 },
  ];
}

type Point = (u: number, v: number) => Vector3;
type Lay = (u: number, v: number) => [number, number];

/**
 * The white canopy over Uncle Sok's coffin, sewn the way village funerals have it: cotton
 * gathered on bamboo rails lashed to the posts, a rolled hem under a line of old gold braid, a
 * cutwork edge, stitched pennants with a tassel each, and strips of the same cloth knotted round
 * the corners. It takes the place of the level's flat sheet, valance and paper triangles, on the
 * level's own posts. Runs before the statics are merged.
 */
export function buildFuneralCanopy(scene: Scene, container: AssetContainer): void {
  const old = container.meshes.filter((mesh) =>
    /^fu_(canopy_(sheet|valance)|flag_)/.test(mesh.name),
  );
  if (!old.length) return;
  for (const mesh of old) {
    mesh.isVisible = false;
    mesh.setEnabled(false);
  }

  const material = (
    name: string,
    map: string,
    tint: string,
    roughness: number,
    cut = false,
    thin = true,
  ): PBRMaterial => {
    const load = (id: string): Texture => {
      const texture = new Texture(
        villageBrandTextureUrl(id as VillageBrandId),
        scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      texture.anisotropicFilteringLevel = 8;
      return texture;
    };
    const made = new PBRMaterial(name, scene);
    made.albedoTexture = load(`${map}_bc`);
    made.bumpTexture = load(`${map}_n`);
    made.albedoColor = Color3.FromHexString(tint).toLinearSpace();
    made.roughness = roughness;
    made.metallic = 0;
    made.maxSimultaneousLights = 8;
    if (thin) {
      made.backFaceCulling = false;
      made.twoSidedLighting = true;
      // A lamp under the canopy glows through it: no fold of thin cloth is ever black.
      made.subSurface.isTranslucencyEnabled = true;
      made.subSurface.translucencyIntensity = 0.45;
    }
    if (cut) {
      made.albedoTexture.hasAlpha = true;
      made.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
      made.alphaCutOff = 0.45;
    }
    container.materials.push(made);
    return made;
  };
  const cotton = material("M_fu_canopy_cotton", "fu_cotton", "#d6ccb8", 0.93);
  const lace = material("M_fu_canopy_lace", "fu_lace", "#d6ccb8", 0.93, true);
  const flag = material("M_fu_canopy_pennant", "fu_pennant", "#d6ccb8", 0.93, true);
  const braid = material("M_fu_canopy_braid", "fu_fringe", "#a39470", 0.7, false, false);
  const rope = material("M_fu_canopy_rope", "hemp_rope", "#b8a082", 0.95, false, false);
  const bamboo = material("M_fu_canopy_bamboo", "bamboo_culm", "#a08a68", 0.7, false, false);

  const add = (mesh: Mesh, made: PBRMaterial): Mesh => {
    mesh.material = made;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    mesh.computeWorldMatrix(true);
    container.meshes.push(mesh);
    return mesh;
  };
  const grid = (
    name: string,
    columns: number,
    rows: number,
    point: Point,
    lay: Lay,
    made: PBRMaterial,
  ): Mesh => {
    const data = new VertexData();
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let r = 0; r <= rows; r++)
      for (let c = 0; c <= columns; c++) {
        const p = point(c / columns, r / rows);
        positions.push(p.x, p.y, p.z);
        uvs.push(...lay(c / columns, r / rows));
        if (r === rows || c === columns) continue;
        const i = r * (columns + 1) + c;
        indices.push(i, i + 1, i + columns + 1, i + 1, i + columns + 2, i + columns + 1);
      }
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    data.positions = positions;
    data.normals = normals;
    data.uvs = uvs;
    data.indices = indices;
    const mesh = new Mesh(name, scene);
    data.applyToMesh(mesh);
    return add(mesh, made);
  };
  const tube = (
    name: string,
    path: Vector3[],
    radius: number,
    tessellation: number,
    around: number,
    metres: number,
    made: PBRMaterial,
  ): void => {
    const mesh = CreateTube(name, { path, radius, tessellation, cap: Mesh.CAP_ALL }, scene);
    const uvs = mesh.getVerticesData("uv");
    let length = 0;
    for (let i = 1; i < path.length; i++) length += Vector3.Distance(path[i - 1], path[i]);
    if (uvs) {
      // Along the tube by the metre, so a short lashing and a long rail wear the same grain.
      for (let i = 0; i < uvs.length; i += 2) {
        const along = uvs[i];
        uvs[i] = uvs[i + 1] * around;
        uvs[i + 1] = (along * length) / metres;
      }
      mesh.setVerticesData("uv", uvs);
    }
    add(mesh, made);
  };

  const random = seededRandom(2612);

  for (const [n, side] of sides().entries()) {
    const { from, along, out, length, seed } = side;
    const at = (s: number, o: number, y: number): Vector3 =>
      new Vector3(from.x + along.x * s + out.x * o, y, from.z + along.z * s + out.z * o);
    // The side rails lie over the front and back ones where they cross.
    const rail = RAIL_Y + (n > 1 ? 0.027 : 0);
    const bend = (s: number): number => Math.sin((s / length) * Math.PI) * -0.012;
    tube(
      `fu_canopy_rail_${n}`,
      Array.from({ length: 13 }, (_, k) => {
        const s = -0.13 + ((length + 0.26) * k) / 12;
        return at(s, RAIL_OUT, rail + bend(s) + Math.sin(k * 1.9 + seed) * 0.002);
      }),
      0.0135,
      10,
      1,
      0.45,
      bamboo,
    );

    // The gathered cloth, from the frill above the rail (v = 0) to the hem (v = 1) and past it.
    const start = 0.038;
    const span = length - start * 2;
    const gathers = span / GATHER;
    const cloth = (u: number, v: number, lift = 0): Vector3 => {
      const down = Math.min(v, 1);
      const loose = 1 + 0.3 * Math.sin(u * 17 + seed) + 0.2 * Math.sin(u * 41 + seed * 3);
      const phase =
        (u * gathers + 0.35 * Math.sin(u * 23 + seed) + 0.1 * Math.sin(v * 3 + u * 60)) *
        Math.PI *
        2;
      const frill = 1 - smooth(0, 0.12, down);
      const deep =
        (0.004 + 0.015 * smooth(0.12, 0.9, down) + 0.005 * frill) *
        loose *
        smooth(0, 0.02, Math.min(u, 1 - u));
      // Full gathers fold back on themselves rather than wave.
      const s = start + u * span - deep * 0.75 * Math.sin(phase * 2);
      const o = CLOTH_OUT + deep * (Math.sin(phase) + 0.75) + lift - 0.006 * smooth(0.5, 0, down);
      const hem = 0.005 * Math.sin(u * 13 + seed * 2) + 0.004 * Math.sin(phase);
      const y = rail + bend(s) + 0.034 - v * (DROP + 0.034) + hem * down;
      return at(s, o, y);
    };
    const columns = Math.round(gathers * 9);
    const wide = (span * 1.45) / 0.8;
    grid(
      `fu_canopy_gathers_${n}`,
      columns,
      12,
      (u, v) => cloth(u, v),
      (u, v) => [u * wide + seed, -v * 0.29],
      cotton,
    );
    // The hem is turned up once and sewn: a second thickness, standing a little proud.
    grid(
      `fu_canopy_hem_${n}`,
      columns,
      2,
      (u, v) => cloth(u, 0.91 + v * 0.092, v === 0 ? 0.0006 : 0.0026),
      (u, v) => [u * wide + seed * 2, -v * 0.03 + 0.4],
      cotton,
    );
    grid(
      `fu_canopy_braid_${n}`,
      columns,
      2,
      (u, v) => cloth(u, 0.862 + v * 0.04, v === 0.5 ? 0.0042 : 0.0012),
      (u, v) => [v * 0.14, (u * span * 1.45) / 0.05],
      braid,
    );
    grid(
      `fu_canopy_lace_${n}`,
      columns,
      3,
      (u, v) => cloth(u, 0.985 + (v * LACE) / (DROP + 0.034), 0.0008),
      (u, v) => [(u * span * 1.45) / 0.32 + seed, 1 - v],
      lace,
    );

    // Pennants, sewn inside the hem so they hang behind the cutwork.
    const count = n > 1 ? 7 : 9;
    for (let k = 0; k < count; k++) {
      const middle = start + (span * (k + 0.5)) / count + (random() - 0.5) * 0.02;
      const own = random();
      const turn = (random() - 0.5) * 0.35;
      const top = rail + bend(middle) - DROP + 0.022;
      // Short: the tassels stay above the eyes of whoever leans over the coffin.
      const tall = 0.165 + random() * 0.012;
      const hang = (u: number, v: number): Vector3 => {
        const x = (u - 0.5) * 0.118;
        const curl = Math.sin(v * 2.6 + own * 5) * 0.012 * v + (own - 0.45) * 0.05 * v * v;
        const belly = Math.cos((u - 0.5) * Math.PI) * 0.013 * (0.4 + v * 0.6);
        return at(
          middle + x * Math.cos(turn * v),
          0.05 + curl + belly + x * Math.sin(turn * v) + 0.002 * Math.sin(u * 11 + own * 9),
          top - v * tall,
        );
      };
      const mirrored = random() < 0.5;
      grid(
        `fu_canopy_pennant_${n}_${k}`,
        8,
        12,
        hang,
        (u, v) => [mirrored ? 1 - u : u, 1 - v],
        flag,
      );
      const tip = hang(0.5, 0.965);
      const tassel = CreateLathe(
        `fu_canopy_tassel_${n}_${k}`,
        {
          shape: [
            [0, 0.004],
            [0.003, 0.002],
            [0.0062, -0.004],
            [0.0058, -0.009],
            [0.0034, -0.0125],
            [0.0048, -0.015],
            [0.0082, -0.034],
            [0.0094, -0.052],
            [0.006, -0.0535],
            [0, -0.05],
          ].map(([r, y]) => new Vector3(r, y, 0)),
          tessellation: 10,
          sideOrientation: Mesh.DOUBLESIDE,
        },
        scene,
      );
      const uvs = tassel.getVerticesData("uv");
      if (uvs) {
        // A lathe's texture runs down its first coordinate: turn the threads to hang.
        for (let i = 0; i < uvs.length; i += 2)
          [uvs[i], uvs[i + 1]] = [uvs[i + 1] * 0.9, uvs[i] * 0.8];
        tassel.setVerticesData("uv", uvs);
      }
      tassel.position.copyFrom(tip);
      tassel.rotation.set((random() - 0.5) * 0.3, random() * 6, (random() - 0.5) * 0.3);
      tassel.bakeCurrentTransformIntoVertices();
      add(tassel, braid);
    }
  }

  // The ceiling: one sheet tied out to the rails, hanging between its ties and in the middle.
  const [x0, x1] = POST_X;
  const [z0, z1] = POST_Z;
  const w = x1 - x0;
  const d = z1 - z0;
  grid(
    "fu_canopy_ceiling",
    72,
    56,
    (u, v) => {
      const x = u * w;
      const z = v * d;
      const edgeX = Math.min(u, 1 - u) * w;
      const edgeZ = Math.min(v, 1 - v) * d;
      const sag = 0.115 * Math.sin(Math.PI * u) ** 0.8 * Math.sin(Math.PI * v) ** 0.8;
      // Between its ties an edge droops; from each tie a pull runs in across the cloth.
      const tied = (s: number, length: number, edge: number): number => {
        const step = (s / length) * 5 * Math.PI;
        return (
          0.02 * Math.abs(Math.sin(step)) * Math.exp(-edge / 0.1) +
          0.006 * Math.cos(step * 2) * Math.exp(-edge / 0.3) * smooth(0, 0.05, edge)
        );
      };
      let pull = 0;
      for (const cx of [0, w])
        for (const cz of [0, d]) {
          const away = Math.hypot(x - cx, z - cz);
          const angle = Math.atan2(Math.abs(z - cz), Math.abs(x - cx));
          pull +=
            0.009 * Math.sin(angle * 22 + cx) * Math.exp(-away / 0.45) * smooth(0, 0.15, away);
        }
      const loose = 0.005 * Math.sin(x * 7 + z * 3) * Math.sin(z * 8 - x * 2);
      return new Vector3(
        x0 + x,
        RAIL_Y + 0.004 - sag - tied(x, w, edgeZ) - tied(z, d, edgeX) + pull + loose,
        z0 + z,
      );
    },
    (u, v) => [(u * w) / 0.8, (v * d) / 0.8],
    cotton,
  );

  // Each corner: rope round post and rail, and a strip of the cloth knotted over it.
  for (const x of POST_X)
    for (const z of POST_Z) {
      const sx = x === x0 ? -1 : 1;
      const sz = z === z0 ? -1 : 1;
      const round = (
        turns: number,
        radius: number,
        y0: number,
        y1: number,
        tilt: number,
      ): Vector3[] =>
        Array.from({ length: turns * 14 + 1 }, (_, k) => {
          const a = (k / 14) * Math.PI * 2;
          const t = k / (turns * 14);
          const px = Math.cos(a) * radius;
          const pz = Math.sin(a) * radius;
          // Pushed out where it passes over the rails.
          const push = Math.max(0, px * sx) * 0.85 + Math.max(0, pz * sz) * 0.85;
          return new Vector3(
            x + px + (px * sx > 0 ? sx * push : 0),
            y0 + (y1 - y0) * t + tilt * (px * sx - pz * sz) * 0.6,
            z + pz + (pz * sz > 0 ? sz * push : 0),
          );
        });
      tube(
        "fu_canopy_lashing",
        round(4, 0.036, RAIL_Y - 0.03, RAIL_Y - 0.008, 0),
        0.0042,
        6,
        1,
        0.04,
        rope,
      );
      tube(
        "fu_canopy_lashing",
        round(3, 0.037, RAIL_Y + 0.002, RAIL_Y + 0.02, 0.5),
        0.0042,
        6,
        1,
        0.04,
        rope,
      );
      tube(
        "fu_canopy_lashing",
        round(3, 0.037, RAIL_Y + 0.006, RAIL_Y + 0.024, -0.5),
        0.0042,
        6,
        1,
        0.04,
        rope,
      );

      // The knotted strip, facing out of the corner.
      const face = new Vector3(sx, 0, sz).normalize();
      const across = new Vector3(-face.z, 0, face.x);
      const knot = new Vector3(x, RAIL_Y - 0.062, z);
      const spin = random() * 6;
      grid(
        "fu_canopy_tie_band",
        28,
        4,
        (u, v) => {
          const a = u * Math.PI * 2;
          const pinch = 0.55 + 0.45 * Math.abs(Math.sin((a - Math.atan2(face.z, face.x)) / 2));
          const r = 0.0345 + 0.003 * Math.sin(v * Math.PI) + 0.0014 * Math.sin(v * 15 + a * 2);
          return new Vector3(
            x + Math.cos(a) * r,
            knot.y + (0.5 - v) * 0.042 * pinch + 0.004 * Math.sin(a + spin),
            z + Math.sin(a) * r,
          );
        },
        (u, v) => [u * 0.3, v * 0.06],
        cotton,
      );
      grid(
        "fu_canopy_tie_knot",
        14,
        8,
        (u, v) => {
          const a = u * Math.PI * 2;
          const b = v * Math.PI;
          const fold = 1 + 0.12 * Math.sin(a * 3 + b * 2 + spin);
          return knot
            .add(face.scale(0.041 + Math.cos(a) * Math.sin(b) * 0.011 * fold))
            .add(across.scale(Math.sin(a) * Math.sin(b) * 0.016 * fold))
            .add(new Vector3(0, Math.cos(b) * 0.017 * fold, 0));
        },
        (u, v) => [u * 0.1, v * 0.06],
        cotton,
      );
      for (const way of [-1, 1]) {
        const tall = 0.2 + random() * 0.09;
        const own = random() * 6;
        grid(
          "fu_canopy_tie_tail",
          5,
          14,
          (u, v) => {
            const narrow = 0.011 + 0.017 * smooth(0, 0.35, v);
            const sway = way * (0.008 + 0.045 * v ** 0.8) + 0.008 * Math.sin(v * 5 + own);
            const turn = 0.5 * Math.sin(v * 3 + own);
            const s = (u - 0.5) * 2 * narrow;
            // Torn, not cut: the end runs off at a slant.
            const slant = v * tall * (1 + (u - 0.5) * 0.14 * way);
            return knot
              .add(across.scale(sway + s * Math.cos(turn)))
              .add(
                face.scale(
                  0.044 +
                    0.012 * Math.sin(v * 2.4) +
                    s * Math.sin(turn) +
                    0.004 * Math.cos(u * 6 + own),
                ),
              )
              .add(new Vector3(0, -0.006 - slant, 0));
          },
          (u, v) => [u * 0.06 + own, -(v * tall) / 0.8],
          cotton,
        );
      }
    }
}
