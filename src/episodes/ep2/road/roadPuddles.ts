import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { RawTexture } from "@babylonjs/core/Materials/Textures/rawTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";

/**
 * The rain left standing in the road's ruts (tools/areas/ep2_area_road.py puddles()) as water,
 * not as black paint (the user, Dec 2026: "Make all of the ground realistic"): each pool's edge
 * feathers out into the wet mud collar the ground mask lays round it, its surface is still but
 * for a breath of wind, and it holds the night sky at a glancing angle and goes dark looking
 * straight down, as Episode 1's taxi road dresses its puddles (travel/TaxiVisuals.ts).
 *
 * Runs on the loaded area before batching (areaLoader beforeBatch): the pools are exported as a
 * fan round a centre vertex, so each gets radial UVs here (the centre at 0.5, 0.5, the authored
 * shore on the unit circle) for the edge mask.
 */
const PUDDLE = /^road_puddle_\d+$/;
/** The authored shore becomes where the feathered edge has faded out: the pools open a little. */
const GROW = 1.22;

export function dressRoadPuddles(scene: Scene, container: AssetContainer): number {
  const pools = container.meshes.filter((m): m is Mesh => m instanceof Mesh && PUDDLE.test(m.name));
  if (pools.length === 0) return 0;
  const material = puddleMaterial(scene);
  pools.forEach((pool, k) => {
    if (radialPool(pool, k * 2.39996)) pool.material = material;
  });
  return pools.length;
}

/** Radial UVs round the fan's centre (turned by `spin` so no two shores fray alike), the
 * shore pushed out by GROW. False if the mesh is not a fan. */
function radialPool(pool: Mesh, spin: number): boolean {
  const pos = pool.getVerticesData(VertexBuffer.PositionKind);
  const idx = pool.getIndices();
  if (!pos || !idx || idx.length < 9) return false;
  const n = pos.length / 3;
  // The fan's centre is the vertex every triangle shares.
  const uses = new Uint32Array(n);
  for (const i of idx) uses[i]++;
  let centre = 0;
  for (let i = 1; i < n; i++) if (uses[i] > uses[centre]) centre = i;
  // Up is the axis the flat pool does not spread along.
  const lo = [Infinity, Infinity, Infinity];
  const hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < n; i++) {
    for (let a = 0; a < 3; a++) {
      lo[a] = Math.min(lo[a], pos[i * 3 + a]);
      hi[a] = Math.max(hi[a], pos[i * 3 + a]);
    }
  }
  const spread = [0, 1, 2].map((a) => hi[a] - lo[a]);
  const up = spread.indexOf(Math.min(...spread));
  const [a0, a1] = [0, 1, 2].filter((a) => a !== up);
  const cx = pos[centre * 3 + a0];
  const cy = pos[centre * 3 + a1];
  const cos = Math.cos(spin);
  const sin = Math.sin(spin);
  const uvs = new Float32Array(n * 2);
  for (let i = 0; i < n; i++) {
    const dx = pos[i * 3 + a0] - cx;
    const dy = pos[i * 3 + a1] - cy;
    const r = Math.hypot(dx, dy);
    pos[i * 3 + a0] = cx + dx * GROW;
    pos[i * 3 + a1] = cy + dy * GROW;
    if (r < 1e-4) {
      uvs[i * 2] = uvs[i * 2 + 1] = 0.5;
      continue;
    }
    const ux = dx / r;
    const uy = dy / r;
    uvs[i * 2] = 0.5 + 0.5 * (ux * cos - uy * sin);
    uvs[i * 2 + 1] = 0.5 + 0.5 * (ux * sin + uy * cos);
  }
  pool.setVerticesData(VertexBuffer.PositionKind, pos, false);
  pool.setVerticesData(VertexBuffer.UVKind, uvs, false);
  pool.refreshBoundingInfo();
  return true;
}

function puddleMaterial(scene: Scene): PBRMaterial {
  const mat = new PBRMaterial("ep2_road_puddle", scene);
  // Muddy rainwater: almost no colour of its own, a dielectric mirror (F0 ~0.02-0.04).
  mat.albedoColor.set(0.012, 0.011, 0.009);
  mat.metallic = 0;
  mat.roughness = 0.045;
  mat.reflectionTexture = nightSky(scene);
  mat.bumpTexture = stillWater(scene);
  mat.opacityTexture = shoreMask(scene);
  mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  mat.alpha = 0.96;
  // The shore must fade into the mud: no radiance or highlights kept over the clear edge.
  mat.useRadianceOverAlpha = false;
  mat.useSpecularOverAlpha = false;
  mat.forceDepthWrite = false;
  // A few millimetres over the ground: pulled forward so it never flickers through at range.
  mat.zOffset = -2;
  return mat;
}

/** What a still pool shows at a glancing angle on this night: the overcast's faint blue-grey. */
function nightSky(scene: Scene): RawCubeTexture {
  const size = 4;
  const face = (r: number, g: number, b: number) => {
    const data = new Uint8Array(size * size * 4);
    for (let i = 0; i < size * size; i++) data.set([r, g, b, 255], i * 4);
    return data;
  };
  const zenith = face(30, 35, 46);
  const horizon = face(44, 49, 60);
  const ground = face(8, 8, 8);
  // +x, -x, +y, -y, +z, -z
  const sky = new RawCubeTexture(scene, [horizon, horizon, zenith, ground, horizon, horizon], size);
  sky.name = "ep2_road_puddle_sky";
  // As bright as the mist down the road it mirrors (checked in the game at a walker's glance).
  sky.level = 2.6;
  return sky;
}

/** The shore's alpha: opaque water in the middle, fraying out unevenly to nothing at r = 1. */
function shoreMask(scene: Scene): RawTexture {
  const size = 128;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x + 0.5) / size - 0.5;
      const v = (y + 0.5) / size - 0.5;
      const ang = Math.atan2(v, u);
      const r = Math.hypot(u, v) * 2;
      const edge =
        0.94 +
        0.04 * Math.sin(ang * 5 + 0.8) +
        0.022 * Math.sin(ang * 11 - 1.3) +
        0.012 * Math.cos(ang * 19 + 0.4);
      const t = Math.max(0, Math.min(1, (edge - r) / 0.34));
      const a = Math.round(t * t * (3 - 2 * t) * 255);
      data.set([a, a, a, a], (y * size + x) * 4);
    }
  }
  const tex = RawTexture.CreateRGBATexture(data, size, size, scene, true, false);
  tex.name = "ep2_road_puddle_shore";
  tex.hasAlpha = true;
  tex.wrapU = tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  return tex;
}

/** A breath of wind on still water: long low swells, tiled. */
function stillWater(scene: Scene): RawTexture {
  const size = 128;
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      h[y * size + x] =
        Math.sin(u * 2 + v * 3) * 0.5 +
        Math.sin(-u * 5 + v * 2 + 1.7) * 0.3 +
        Math.cos(u * 7 - v * 6 + 0.4) * 0.18;
    }
  }
  const data = new Uint8Array(size * size * 4);
  const k = 0.35;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = -(h[y * size + ((x + 1) % size)] - h[y * size + ((x - 1 + size) % size)]) * k;
      const ny = -(h[((y + 1) % size) * size + x] - h[((y - 1 + size) % size) * size + x]) * k;
      const len = Math.hypot(nx, ny, 1);
      data.set(
        [
          Math.round((nx / len) * 127.5 + 127.5),
          Math.round((ny / len) * 127.5 + 127.5),
          Math.round((1 / len) * 127.5 + 127.5),
          255,
        ],
        (y * size + x) * 4,
      );
    }
  }
  const tex = RawTexture.CreateRGBATexture(data, size, size, scene, true, false);
  tex.name = "ep2_road_puddle_swell";
  tex.uScale = tex.vScale = 2.5;
  tex.level = 0.3;
  return tex;
}
