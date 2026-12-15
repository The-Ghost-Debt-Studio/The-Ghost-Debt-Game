import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { TurnedWork, type Turn } from "@/shared/TurnedWork";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";

export interface PorcelainTeaMaterials {
  china: PBRMaterial;
  cane: PBRMaterial;
  wire: PBRMaterial;
  tea: PBRMaterial;
}

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/** Profiles give v down the texture; flip to Babylon's V-up convention. */
const pictureUp = ([r, y, v]: Turn): Turn => (v === undefined ? [r, y] : [r, y, 1 - v]);

/** Quaternion rotating +Y onto `axis`. */
function toward(axis: Vector3): Quaternion {
  const to = axis.normalizeToNew();
  if (Vector3.Dot(to, Vector3.Up()) < -0.9999)
    return Quaternion.RotationAxis(Vector3.Right(), Math.PI);
  return Quaternion.FromUnitVectorsToRef(Vector3.Up(), to, new Quaternion());
}

/** A turned piece about `axis` through `at`. */
function spin(
  work: TurnedWork,
  profile: readonly Turn[],
  at: Vector3,
  axis: Vector3,
  lay: Parameters<TurnedWork["lathe"]>[2] = {},
): void {
  const piece = new TurnedWork(true).lathe(profile.map(pictureUp), Vector3.Zero(), lay);
  const turn = toward(axis);
  piece.reshape(
    (p) => p.applyRotationQuaternion(turn).addInPlace(at),
    (n) => n.applyRotationQuaternion(turn),
  );
  work.append(piece);
}

export interface TeaWorkSink {
  on(material: PBRMaterial): TurnedWork;
}

/**
 * Creates standalone PBR materials matching Village's cobalt-and-white hand-thrown porcelain
 * tea service (`vp_china`, `vd_cord`, `vp_chrome`, glossy dark amber tea) for scenes that
 * do not run `LevelParts` (such as Studio).
 */
export function createPorcelainTeaMaterials(
  scene: Scene,
  prefix = "M_ep1_tea",
  maxLights = 8,
): PorcelainTeaMaterials {
  const tex = (id: VillageBrandId) => {
    const t = new Texture(
      villageBrandTextureUrl(id),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = 4;
    return t;
  };

  const make = (
    suffix: string,
    base: string,
    tint: string,
    roughness: number,
    opts: { metallic?: number; relief?: number; clearCoat?: number } = {},
  ): PBRMaterial => {
    const m = new PBRMaterial(`${prefix}_${suffix}`, scene);
    m.albedoTexture = tex(`${base}_bc` as VillageBrandId);
    m.bumpTexture = tex(`${base}_n` as VillageBrandId);
    m.bumpTexture.level = opts.relief ?? 0.6;
    m.metallicTexture = tex(`${base}_r` as VillageBrandId);
    m.useRoughnessFromMetallicTextureGreen = true;
    m.useRoughnessFromMetallicTextureAlpha = false;
    m.useMetallnessFromMetallicTextureBlue = false;
    m.albedoColor = Color3.FromHexString(tint).toLinearSpace();
    m.roughness = roughness;
    m.metallic = opts.metallic ?? 0;
    m.enableSpecularAntiAliasing = true;
    m.maxSimultaneousLights = maxLights;
    if (opts.clearCoat) {
      m.clearCoat.isEnabled = true;
      m.clearCoat.intensity = opts.clearCoat;
      m.clearCoat.roughness = 0.12;
    }
    return m;
  };

  const china = make("china", "vp_china", "#ffffff", 0.92, { relief: 0.45, clearCoat: 0.62 });
  china.environmentIntensity = 0.85;
  const cane = make("cane", "vd_cord", "#b08a5c", 1.0, { relief: 0.95 });
  const wire = make("wire", "vp_chrome", "#8a8178", 0.65, { metallic: 0.9, relief: 0.35 });
  wire.environmentIntensity = 0.88;
  const tea = make("tea", "vp_paint", "#4a2a10", 0.22, { relief: 0.05, clearCoat: 0.85 });
  tea.environmentIntensity = 0.9;
  return { china, cane, wire, tea };
}

/**
 * Adds a hand-thrown glazed cobalt-and-white porcelain teapot into `sink`, its spout pointing
 * along `heading` (radians from +X toward +Z): foot ring, hand-thrown belly, inset gallery
 * lid with bud finial, organic curved spout grown from the belly, twin shoulder lugs, brass
 * wire loops, and a woven cane-bound bail handle.
 */
export function addPorcelainTeapot(
  sink: TeaWorkSink,
  mats: PorcelainTeaMaterials,
  at: Vector3,
  heading: number,
  seed: number,
  scale = 1,
): void {
  const local = new Map<PBRMaterial, TurnedWork>();
  const on = (mat: PBRMaterial): TurnedWork => {
    let w = local.get(mat);
    if (!w) local.set(mat, (w = new TurnedWork(true)));
    return w;
  };

  const body = on(mats.china);
  // v: 0 at the lid seat, 1 at the foot (cobalt bands sit under shoulder & above foot, scroll round belly).
  const outside: Turn[] = [
    [0, 0.002, 1],
    [0.03, 0.002, 1],
    [0.031, 0.0, 0.99],
    [0.035, 0.0, 0.98],
    [0.037, 0.006, 0.96],
    [0.034, 0.009, 0.94],
    [0.045, 0.014, 0.88],
    [0.058, 0.026, 0.76],
    [0.066, 0.042, 0.6],
    [0.068, 0.056, 0.47],
    [0.065, 0.071, 0.34],
    [0.056, 0.086, 0.21],
    [0.045, 0.096, 0.12],
    [0.04, 0.101, 0.06],
    [0.0405, 0.106, 0.02],
    [0.038, 0.108, 0.0],
    [0.0345, 0.106, 0.0],
    [0.034, 0.098, 0.03],
    [0.05, 0.088, 0.05],
    [0.056, 0.05, 0.06],
    [0.03, 0.014, 0.07],
    [0, 0.012, 0.07],
  ];
  spin(body, outside, Vector3.Zero(), Vector3.Up(), {
    segments: 56,
    repeats: 1,
    swell: (round, y) => 0.0012 * Math.sin(round * Math.PI * 4 + seed) * Math.min(1, y / 0.05),
  });

  // Inset gallery lid with low dome and bud finial knob.
  spin(
    body,
    [
      [0.031, 0.094, 0.16],
      [0.033, 0.106, 0.155],
      [0.0405, 0.108, 0.15],
      [0.041, 0.111, 0.145],
      [0.034, 0.118, 0.13],
      [0.022, 0.125, 0.11],
      [0.012, 0.128, 0.095],
      [0.01, 0.131, 0.09],
      [0.013, 0.137, 0.085],
      [0.011, 0.144, 0.08],
      [0.005, 0.148, 0.075],
      [0, 0.149, 0.07],
    ],
    Vector3.Zero(),
    Vector3.Up(),
    { segments: 40, repeats: 1 },
  );

  // Curved spout grown from a swelling on the belly up to a clean cut pouring lip.
  const spout = [
    v3(0.048, 0.03, 0),
    v3(0.072, 0.05, 0),
    v3(0.094, 0.082, 0),
    v3(0.108, 0.112, 0),
    v3(0.118, 0.124, 0),
  ];
  body.rod(spout, (t) => 0.0145 - t * 0.0085, 2.2, 14);
  body.ball(
    v3(0.058, 0.043, 0),
    v3(0.024, 0.022, 0.02),
    v3(0.6, 0.8, 0),
    10,
    14,
    () => 1,
    [0, 0.02, 1, 0.04],
  );
  spin(
    body,
    [
      [0.006, 0, 0.03],
      [0.0072, 0.004, 0.02],
      [0.0055, 0.004, 0.02],
    ],
    v3(0.118, 0.124, 0),
    v3(0.65, 0.76, 0),
    { segments: 14, repeats: 1 },
  );

  // Twin ceramic shoulder loops + brass wire rings + woven cane bail arch.
  for (const side of [-1, 1]) {
    body.rod(
      [v3(-0.006, 0.088, side * 0.05), v3(0, 0.104, side * 0.052), v3(0.006, 0.088, side * 0.05)],
      0.0042,
      1,
      8,
    );
    on(mats.wire).rod(
      [v3(0, 0.096, side * 0.05), v3(0, 0.108, side * 0.06), v3(0, 0.13, side * 0.06)],
      0.0018,
      0.3,
      6,
    );
  }
  const arc: Vector3[] = [];
  for (let k = 0; k <= 12; k++) {
    const a = (k / 12) * Math.PI;
    arc.push(v3(0, 0.13 + Math.sin(a) * 0.075, Math.cos(a) * 0.06));
  }
  on(mats.cane).rod(arc, 0.0052, 0.02, 10);

  const turn = Quaternion.RotationAxis(Vector3.Up(), -heading);
  for (const [mat, work] of local) {
    work.reshape(
      (p) => p.scaleInPlace(scale).applyRotationQuaternion(turn).addInPlace(at),
      (n) => n.applyRotationQuaternion(turn),
    );
    sink.on(mat).append(work);
  }
}

/**
 * Adds a matching hand-thrown handleless porcelain teacup on a foot ring (optionally filled
 * with glossy amber jasmine tea).
 */
export function addPorcelainTeacup(
  sink: TeaWorkSink,
  mats: PorcelainTeaMaterials,
  at: Vector3,
  k: number,
  opts: { filled?: boolean; scale?: number } = {},
): void {
  const filled = opts.filled ?? true;
  const s = opts.scale ?? 1;
  const cupProfile: Turn[] = [
    [0, 0.002, 1],
    [0.016, 0.002, 1],
    [0.017, 0.0, 0.98],
    [0.02, 0.0, 0.97],
    [0.021, 0.005, 0.93],
    [0.019, 0.007, 0.9],
    [0.025, 0.016, 0.7],
    [0.029, 0.03, 0.45],
    [0.031, 0.041, 0.2],
    [0.0315, 0.043, 0.1],
    [0.0295, 0.043, 0.05],
    [0.0285, 0.03, 0.06],
    [0.022, 0.014, 0.07],
    [0, 0.009, 0.07],
  ].map(([r, y, v]) => [r * s, y * s, v] as Turn);

  spin(sink.on(mats.china), cupProfile, at, Vector3.Up(), {
    segments: 40,
    repeats: 1,
    swell: (round) => 0.0004 * s * Math.sin(round * Math.PI * 6 + k),
  });
  if (filled) {
    spin(
      sink.on(mats.tea),
      [
        [0.0272 * s, 0.034 * s],
        [0, 0.0345 * s],
      ],
      at,
      Vector3.Up(),
      { segments: 32, flat: 0.06 },
    );
  }
}

/** Convenience builder that turns a set of teapot + cups directly into Babylon `Mesh`es. */
export function buildPorcelainTeaSetMeshes(
  scene: Scene,
  namePrefix: string,
  mats: PorcelainTeaMaterials,
  spec: {
    potAt: Vector3;
    potHeading: number;
    potScale?: number;
    seed?: number;
    cups: readonly { at: Vector3; filled?: boolean; scale?: number }[];
  },
): Mesh[] {
  const works = new Map<PBRMaterial, TurnedWork>();
  const sink: TeaWorkSink = {
    on(mat) {
      let w = works.get(mat);
      if (!w) works.set(mat, (w = new TurnedWork(true)));
      return w;
    },
  };
  addPorcelainTeapot(sink, mats, spec.potAt, spec.potHeading, spec.seed ?? 0, spec.potScale ?? 1);
  spec.cups.forEach((c, idx) =>
    addPorcelainTeacup(sink, mats, c.at, idx, { filled: c.filled, scale: c.scale }),
  );
  const created: Mesh[] = [];
  let idx = 0;
  for (const [mat, work] of works) {
    const mesh = work.build(`${namePrefix}_${idx++}`, scene);
    mesh.material = mat;
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    created.push(mesh);
  }
  return created;
}
