import type { Scene } from "@babylonjs/core/scene";
import { Constants } from "@babylonjs/core/Engines/constants";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { seededRandom } from "@/audio/synth";
import { TAXI_PADDY_WATER } from "./taxiMotion";

/** Storm far off beyond the fields: [second of the ride, side (0 both), strength]. No thunder comes. */
const SHEET_LIGHTNING: readonly [number, number, number][] = [
  [3.4, 1, 0.75],
  [6.6, -1, 0.7],
  [8.1, 1, 0.5],
  [11.4, 1, 0.9],
  [15.2, -1, 0.8],
  [17.6, 1, 0.7],
  [19.8, 0, 0.6],
];

/** How much the sky low over the fields on `side` is lit from inside, 0–1: slow swells, no strobe. */
export function taxiHorizonFlicker(t: number, side: number): number {
  let light = 0;
  for (const [at, where, strength] of SHEET_LIGHTNING) {
    if (where !== 0 && where !== side) continue;
    const swell = (centre: number, width: number) => Math.exp(-(((t - centre) / width) ** 2));
    light = Math.max(light, strength * Math.max(swell(at, 0.2), 0.7 * swell(at + 0.62, 0.3)));
  }
  return light;
}

/** 1 while the road runs through the open fields, easing to 0 as the forest closes over it. */
export function taxiOpenCountry(distance: number): number {
  const t = Math.min(1, Math.max(0, (168 - distance) / 48));
  return t * t * (3 - 2 * t);
}

/**
 * A far range of country, drawn on a wall round the car that stands inside what the camera draws:
 * each part of the picture is as high, as wide and passes as fast as it would from where it really
 * is, `away` metres from the road.
 */
interface Range {
  /** Metres from the road to the country itself. */
  away: number;
  /** Metres of country one width of the picture covers, and how high it reaches. */
  covers: number;
  height: number;
  width: number;
  tall: number;
  tone: readonly [number, number, number];
  paint: (ctx: CanvasRenderingContext2D, range: Range) => void;
}

const EYE = 1.065;

/** Draws `shape` at `x`, and again a picture's width either side, so that the picture joins up. */
function around(width: number, x: number, shape: (x: number) => void): void {
  for (const shift of [-width, 0, width]) shape(x + shift);
}

/** A sugar palm against the sky: a bare trunk and a round, ragged head of fans. */
function paintPalm(
  ctx: CanvasRenderingContext2D,
  random: () => number,
  x: number,
  ground: number,
  tall: number,
): void {
  const lean = (random() - 0.5) * tall * 0.1,
    crown = tall * (0.17 + random() * 0.04),
    top = ground - tall;
  ctx.lineWidth = Math.max(1.1, tall * 0.035);
  ctx.beginPath();
  ctx.moveTo(x, ground);
  ctx.quadraticCurveTo(x + lean * 0.2, ground - tall * 0.5, x + lean, top);
  ctx.stroke();
  for (let i = 0; i < 17; i++) {
    const a = -Math.PI / 2 + ((i - 8) / 8) * 2.45 + (random() - 0.5) * 0.2,
      reach = crown * (0.8 + random() * 0.35),
      spread = 0.16;
    ctx.beginPath();
    ctx.moveTo(x + lean, top);
    ctx.lineTo(x + lean + Math.cos(a - spread) * reach, top + Math.sin(a - spread) * reach);
    ctx.lineTo(
      x + lean + Math.cos(a) * reach * 1.14,
      top + Math.sin(a) * reach * 1.14 + reach * 0.08,
    );
    ctx.lineTo(x + lean + Math.cos(a + spread) * reach, top + Math.sin(a + spread) * reach);
    ctx.fill();
  }
}

/** A broken line of trees along the far edge of the fields. */
function paintTreeLine(
  ctx: CanvasRenderingContext2D,
  random: () => number,
  width: number,
  ground: number,
  tall: number,
): void {
  const humps = [3, 7, 13, 29, 61].map((n) => [n, random() * 6.28, 1 / Math.sqrt(n)] as const);
  ctx.beginPath();
  ctx.moveTo(0, ctx.canvas.height);
  for (let x = 0; x <= width; x++) {
    let h = 0.42;
    for (const [n, phase, size] of humps)
      h += 0.34 * size * Math.sin((x / width) * Math.PI * 2 * n + phase);
    const ragged = ((Math.sin(x * 12.9898) * 43758.5453) % 1) * 0.07;
    ctx.lineTo(x, ground - tall * Math.max(0.1, h + ragged));
  }
  ctx.lineTo(width, ctx.canvas.height);
  ctx.fill();
}

const RANGES: readonly Range[] = [
  {
    // Over half a mile off: forest, with palms standing out of it.
    away: 912,
    covers: 1000,
    height: 34,
    width: 2048,
    tall: 128,
    tone: [0.0105, 0.0145, 0.021],
    paint(ctx, { width, tall, height, covers }) {
      const random = seededRandom(8812);
      const up = tall / height,
        across = width / covers;
      paintTreeLine(ctx, random, width, tall - 2, 13 * up);
      for (let i = 0; i < 46; i++) {
        const x = random() * width,
          h = (15 + random() * 8) * up,
          seed = 900 + i;
        around(width, x, (at) => paintPalm(ctx, seededRandom(seed), at, tall, h));
      }
      // One old chedi, far from any road.
      const x = 610 * across,
        base = tall - 4 * up;
      ctx.beginPath();
      ctx.moveTo(x - 5 * across, base);
      ctx.quadraticCurveTo(x - 4 * across, base - 9 * up, x - 1 * across, base - 11 * up);
      ctx.lineTo(x, base - 26 * up);
      ctx.lineTo(x + 1 * across, base - 11 * up);
      ctx.quadraticCurveTo(x + 4 * across, base - 9 * up, x + 5 * across, base);
      ctx.fill();
    },
  },
  {
    // Across the fields: sugar palms along the dikes, scrub, and a house or two with no light in it.
    away: 318,
    covers: 430,
    height: 20,
    width: 2048,
    tall: 128,
    tone: [0.0034, 0.0048, 0.0068],
    paint(ctx, { width, tall, height, covers }) {
      const random = seededRandom(5521);
      const up = tall / height,
        across = width / covers;
      ctx.fillRect(0, tall - 1.1 * up, width, 1.1 * up);
      for (let i = 0; i < 34; i++) {
        const x = random() * width,
          w = (2 + random() * 8) * across,
          h = (1.6 + random() * 3.4) * up;
        around(width, x, (at) => {
          ctx.beginPath();
          ctx.ellipse(at, tall - 0.6 * up, w, h, 0, Math.PI, 0);
          ctx.fill();
        });
      }
      for (let stand = 0; stand < 13; stand++) {
        const middle = random() * width,
          count = 1 + Math.floor(random() * 5);
        for (let i = 0; i < count; i++) {
          const x = middle + (random() - 0.5) * 34 * across,
            h = (9 + random() * 7) * up,
            seed = stand * 31 + i;
          around(width, x, (at) => paintPalm(ctx, seededRandom(seed), at, tall, h));
        }
      }
      for (const at of [96, 301]) {
        const x = at * across,
          floor = tall - 3 * up;
        for (const leg of [-3.2, -1.1, 1.1, 3.2])
          ctx.fillRect(x + leg * across, floor, 1.2, 3 * up);
        ctx.fillRect(x - 3.6 * across, floor - 2.4 * up, 7.2 * across, 2.4 * up);
        ctx.beginPath();
        ctx.moveTo(x - 4.6 * across, floor - 2.2 * up);
        ctx.lineTo(x - 2.2 * across, floor - 5.2 * up);
        ctx.lineTo(x + 2.2 * across, floor - 5.2 * up);
        ctx.lineTo(x + 4.6 * across, floor - 2.2 * up);
        ctx.fill();
      }
    },
  },
];

/** How far round from straight out of the window the country is drawn, each way. */
const ROUND = 1.47;

function strip(scene: Scene, name: string, side: number, range: Range, radius: number): Mesh {
  const { away, covers, height } = range;
  const positions: number[] = [],
    normals: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  const steps = 96;
  for (let i = 0; i <= steps; i++) {
    const a = -ROUND + (2 * ROUND * i) / steps;
    // What is seen this way is `away / cos a` off: so much smaller on the wall.
    const small = (radius * Math.cos(a)) / away;
    const ground = EYE + (TAXI_PADDY_WATER - EYE) * small;
    // The two sides show different lengths of the same picture.
    const u = (away * Math.tan(a)) / covers + (side > 0 ? 0 : 0.43);
    // Its foot runs on down behind the last of the rice, so that no sky shows under the land.
    for (const [y, v] of [
      [ground - 3, 0],
      [ground, 0],
      [ground + height * small, 1],
    ]) {
      positions.push(side * Math.cos(a) * radius, y, Math.sin(a) * radius);
      normals.push(0, 1, 0);
      uvs.push(u, v);
    }
    if (i === steps) break;
    const at = i * 3;
    for (const k of [at, at + 1]) indices.push(k, k + 1, k + 4, k, k + 4, k + 3);
  }
  const data = new VertexData();
  data.positions = positions;
  data.normals = normals;
  data.uvs = uvs;
  data.indices = indices;
  const mesh = new Mesh(name, scene);
  data.applyToMesh(mesh);
  return mesh;
}

/** Light low in the cloud: brightest just over the ground, gone a third of the way up the sky. */
function paintGlow(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const random = seededRandom(3319);
  const waves = [2, 5, 9, 17, 31].map((n) => [n, random() * 6.28, random() * 6.28] as const);
  const image = ctx.createImageData(width, height);
  for (let y = 0; y < height; y++) {
    const up = 1 - y / (height - 1);
    const fall = Math.exp(-up * 3.6) * (1 - up) ** 0.6;
    for (let x = 0; x < width; x++) {
      const u = (x / width) * Math.PI * 2;
      let cloud = 0;
      waves.forEach(([n, a, b], i) => {
        cloud += Math.sin(u * n + a + up * 5) * Math.cos(up * (5 + n * 1.3) + b) * 0.62 ** i;
      });
      const v = Math.max(0, fall * (0.72 + 0.3 * cloud)) * 255;
      image.data.set([v, v, v, 255], (y * width + x) * 4);
    }
  }
  ctx.putImageData(image, 0, 0);
}

/**
 * Half of a band of sky standing round the car, from just under the horizon to 30° up. `aside`:
 * the light falls off towards the road ahead and behind, where the other half begins.
 */
function skyBand(scene: Scene, name: string, side: number, radius: number, aside: boolean): Mesh {
  const positions: number[] = [],
    colors: number[] = [],
    normals: number[] = [],
    uvs: number[] = [],
    indices: number[] = [];
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI;
    for (const v of [0, 1]) {
      positions.push(
        side * Math.sin(a) * radius,
        (-0.035 + v * 0.6) * radius,
        Math.cos(a) * radius,
      );
      normals.push(0, 1, 0);
      uvs.push(side * (i / steps) * 0.5, v);
      const light = aside ? Math.min(1, Math.max(0, Math.sin(a) * 1.5 - 0.5)) ** 2 : 1;
      colors.push(light, light, light, 1);
    }
    if (i < steps) indices.push(i * 2, i * 2 + 1, i * 2 + 3, i * 2, i * 2 + 3, i * 2 + 2);
  }
  const mesh = new Mesh(name, scene);
  const data = new VertexData();
  data.positions = positions;
  data.normals = normals;
  data.uvs = uvs;
  data.colors = colors;
  data.indices = indices;
  data.applyToMesh(mesh);
  mesh.infiniteDistance = true;
  return mesh;
}

/**
 * The country beyond the fields. The land runs on past the last rice the camera draws: palms and
 * empty houses, then forest, each sliding by at the pace of its distance, black against a
 * sky that sheet lightning lights from far behind them.
 */
export class TaxiHorizon {
  readonly meshes: Mesh[] = [];
  private readonly root: TransformNode;
  private readonly ranges: {
    covers: number;
    texture: DynamicTexture;
    material: StandardMaterial;
  }[] = [];
  /** The sky's own light, and over it on each side the storm beyond the fields (`far`). */
  private readonly glow: { side: number; far: boolean; material: StandardMaterial }[] = [];
  private readonly textures: DynamicTexture[] = [];

  constructor(scene: Scene, skyRadius: number) {
    this.root = new TransformNode("taxi_horizon", scene);
    const sky = this.picture(scene, "T_taxi_horizon_glow", 1024, 128, (ctx) =>
      paintGlow(ctx, 1024, 128),
    );
    for (const side of [-1, 1]) {
      for (const far of [false, true]) {
        const name = `taxi_horizon_${far ? "storm" : "glow"}_${side}`;
        const material = this.unlit(scene, `M_${name}`, sky);
        material.alphaMode = Constants.ALPHA_ADD;
        material.alpha = 0.999;
        const band = skyBand(scene, name, side, skyRadius * 0.97, far);
        this.add(band, material, 0);
        this.glow.push({ side, far, material });
      }
    }
    RANGES.forEach((range, i) => {
      const texture = this.picture(
        scene,
        `T_taxi_horizon_${i}`,
        range.width,
        range.tall,
        (ctx) => {
          ctx.clearRect(0, 0, range.width, range.tall);
          ctx.fillStyle = ctx.strokeStyle = "#fff";
          range.paint(ctx, range);
        },
        true,
      );
      const material = this.unlit(scene, `M_taxi_horizon_${i}`, texture);
      material.useAlphaFromDiffuseTexture = true;
      material.emissiveColor.set(...range.tone);
      for (const side of [-1, 1]) {
        const mesh = strip(
          scene,
          `taxi_horizon_${i}_${side}`,
          side,
          range,
          skyRadius * (0.94 - i * 0.04),
        );
        mesh.parent = this.root;
        this.add(mesh, material, i + 1);
      }
      this.ranges.push({ covers: range.covers, texture, material });
    });
  }

  private picture(
    scene: Scene,
    name: string,
    width: number,
    height: number,
    paint: (ctx: CanvasRenderingContext2D) => void,
    alpha = false,
  ): DynamicTexture {
    const texture = new DynamicTexture(name, { width, height }, scene, true);
    paint(texture.getContext() as unknown as CanvasRenderingContext2D);
    texture.hasAlpha = alpha;
    texture.wrapU = Texture.WRAP_ADDRESSMODE;
    texture.wrapV = Texture.CLAMP_ADDRESSMODE;
    texture.anisotropicFilteringLevel = 4;
    texture.update();
    this.textures.push(texture);
    return texture;
  }

  private unlit(scene: Scene, name: string, texture: Texture): StandardMaterial {
    const material = new StandardMaterial(name, scene);
    // Unlit, a standard material shows its emissive colour times its diffuse texture.
    material.diffuseTexture = texture;
    material.specularColor = Color3.Black();
    material.disableLighting = true;
    material.backFaceCulling = false;
    material.disableDepthWrite = true;
    material.fogEnabled = false;
    return material;
  }

  /** `order`: the furthest is drawn first, and all of it before the glass and the rain. */
  private add(mesh: Mesh, material: StandardMaterial, order: number): void {
    mesh.material = material;
    mesh.alphaIndex = order;
    mesh.isPickable = false;
    mesh.receiveShadows = false;
    mesh.alwaysSelectAsActiveMesh = true;
    this.meshes.push(mesh);
  }

  /** `yaw` is the route's turn under the car; `flash` the storm overhead. */
  update(t: number, distance: number, yaw: number, flash: number): void {
    const open = taxiOpenCountry(distance);
    for (const mesh of this.meshes) if (mesh.isEnabled() !== open > 0) mesh.setEnabled(open > 0);
    if (open <= 0) return;
    this.root.rotation.y = yaw;
    for (const { covers, texture, material } of this.ranges) {
      texture.uOffset = (distance / covers) % 1;
      material.alpha = open;
    }
    for (const { side, far, material } of this.glow) {
      const light = open * (far ? taxiHorizonFlicker(t, side) * 4.2 : 1 + flash * 4);
      material.emissiveColor.set(0.165 * light, 0.205 * light, 0.262 * light);
    }
  }

  dispose(): void {
    for (const mesh of this.meshes) {
      mesh.material?.dispose();
      mesh.dispose();
    }
    for (const texture of this.textures) texture.dispose();
    this.root.dispose();
  }
}
