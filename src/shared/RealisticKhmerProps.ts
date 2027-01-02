import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Curve3 } from "@babylonjs/core/Maths/math.path";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import type { Scene } from "@babylonjs/core/scene";
import { buildKhmerJar, JAR_WARES } from "./KhmerJars";
import {
  brandSubstrateSpec,
  resolveEp1BrandUrl,
  villageBrandTextureUrl,
  type Ep1BrandKey,
  type VillageBrandId,
} from "./brandTextures";

export type BookAtlasKind = "khmer" | "classicA" | "classicB";
export type BottleSilhouette = "longneck" | "waterPet" | "apothecary" | "tonic" | "oilFlask";
export type LotusStyle = "bud" | "halfOpen";

/**
 * Shared material & texture cache for photorealistic Cambodian props
 * (botanical pink lotuses, glazed Martaban `peang` water jars, multi-part real books,
 * crystal-clear & tinted real-branded bottles, and authentic May 1998 calendars)
 * reused across Episodes 1, 2, and 3.
 */
export class RealisticPropLibrary {
  private readonly textures = new Map<string, Texture>();
  private readonly materials = new Map<string, PBRMaterial>();

  constructor(
    private readonly scene: Scene,
    private readonly prefix: string,
    private readonly maxLights = 8,
  ) {}

  tex(url: string, invertY = true, wrapClamp = true, uScale = 1, vScale = 1): Texture {
    const key = `${url}|${invertY ? 1 : 0}|${wrapClamp ? 1 : 0}|${uScale}|${vScale}`;
    const existing = this.textures.get(key);
    if (existing) return existing;
    const t = new Texture(url, this.scene, false, invertY, Texture.TRILINEAR_SAMPLINGMODE);
    t.name = `${this.prefix}_tex_${url.split("/").pop() ?? "img"}`;
    t.wrapU = wrapClamp ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
    t.wrapV = wrapClamp ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
    t.uScale = uScale;
    t.vScale = vScale;
    t.anisotropicFilteringLevel = 4;
    this.textures.set(key, t);
    return t;
  }

  solid(
    key: string,
    hex: string,
    roughness: number,
    metallic = 0,
    clearCoat = 0,
    alpha = 1,
    doubleSided = false,
  ): PBRMaterial {
    const id = `s_${key}_${hex}_${roughness}_${metallic}_${clearCoat}_${alpha}_${doubleSided ? 1 : 0}`;
    const existing = this.materials.get(id);
    if (existing) return existing;
    const m = new PBRMaterial(`${this.prefix}_${key}`, this.scene);
    m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
    m.roughness = roughness;
    m.metallic = metallic;
    m.enableSpecularAntiAliasing = true;
    m.maxSimultaneousLights = this.maxLights;
    if (clearCoat > 0) {
      m.clearCoat.isEnabled = true;
      m.clearCoat.intensity = clearCoat;
      m.clearCoat.roughness = Math.max(0.05, roughness * 0.65);
    }
    if (alpha < 1) {
      m.alpha = alpha;
      m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    }
    if (doubleSided) {
      m.backFaceCulling = false;
      m.twoSidedLighting = true;
    }
    this.materials.set(id, m);
    return m;
  }

  lotusPetalMat(): PBRMaterial {
    const id = "lotus_petal";
    const existing = this.materials.get(id);
    if (existing) return existing;
    const m = new PBRMaterial(`${this.prefix}_lotus_petal`, this.scene);
    m.albedoTexture = this.tex(villageBrandTextureUrl("al_petal_bc"), true, true);
    const bump = this.tex(villageBrandTextureUrl("al_petal_n"), true, true);
    bump.level = 0.9;
    m.bumpTexture = bump;
    m.albedoColor = new Color3(0.94, 0.9, 0.92);
    this.rough(m, "al_petal_r", true);
    m.metallic = 0;
    // A petal held against a flame glows through.
    m.subSurface.isTranslucencyEnabled = true;
    m.subSurface.translucencyIntensity = 0.32;
    m.clearCoat.isEnabled = true;
    m.clearCoat.intensity = 0.16;
    m.clearCoat.roughness = 0.36;
    m.backFaceCulling = false;
    m.twoSidedLighting = true;
    m.maxSimultaneousLights = this.maxLights;
    this.materials.set(id, m);
    return m;
  }

  private rough(m: PBRMaterial, map: VillageBrandId, clamp: boolean): void {
    m.roughness = 1;
    m.metallicTexture = this.tex(villageBrandTextureUrl(map), true, clamp);
    m.useRoughnessFromMetallicTextureAlpha = false;
    m.useRoughnessFromMetallicTextureGreen = true;
    m.useMetallnessFromMetallicTextureBlue = false;
  }

  /** The green of a lotus: its stalk is ribbed and prickly, its sepals the same skin. */
  private lotusGreen(key: string, hex: string, across: number, along: number): PBRMaterial {
    const existing = this.materials.get(key);
    if (existing) return existing;
    const m = new PBRMaterial(`${this.prefix}_${key}`, this.scene);
    m.albedoTexture = this.tex(villageBrandTextureUrl("al_stalk_bc"), true, false, across, along);
    m.bumpTexture = this.tex(villageBrandTextureUrl("al_stalk_n"), true, false, across, along);
    m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
    this.rough(m, "al_stalk_r", false);
    m.metallic = 0;
    m.backFaceCulling = false;
    m.twoSidedLighting = true;
    m.maxSimultaneousLights = this.maxLights;
    this.materials.set(key, m);
    return m;
  }

  lotusCalyxMat(): PBRMaterial {
    return this.lotusGreen("lotus_calyx", "#c8d2b8", 1, 1);
  }

  lotusStemMat(): PBRMaterial {
    return this.lotusGreen("lotus_stem", "#bfc8b0", 8, 1);
  }

  lotusPodMat(): PBRMaterial {
    const id = "lotus_pod";
    const existing = this.materials.get(id);
    if (existing) return existing;
    const m = new PBRMaterial(`${this.prefix}_lotus_pod`, this.scene);
    m.albedoTexture = this.tex(villageBrandTextureUrl("lotus_pod_bc"), true, true);
    const bump = this.tex(villageBrandTextureUrl("lotus_pod_n"), true, true);
    bump.level = 1.0;
    m.bumpTexture = bump;
    m.albedoColor = new Color3(0.92, 0.9, 0.84);
    this.rough(m, "lotus_pod_r", true);
    m.metallic = 0;
    m.backFaceCulling = false;
    m.twoSidedLighting = true;
    m.maxSimultaneousLights = this.maxLights;
    this.materials.set(id, m);
    return m;
  }

  peangWaterMat(): PBRMaterial {
    return this.solid("peang_water", "#101816", 0.06, 0.02, 0.94);
  }

  peangInteriorMat(): PBRMaterial {
    return this.solid("peang_interior", "#1e1610", 0.78, 0, 0, 1, true);
  }

  bookAtlasMat(kind: BookAtlasKind): PBRMaterial {
    const id = `book_atlas_${kind}`;
    const existing = this.materials.get(id);
    if (existing) return existing;
    const brandId =
      kind === "khmer"
        ? "khmer_books_atlas"
        : kind === "classicA"
          ? "real_books_atlas_a"
          : "real_books_atlas_b";
    const m = new PBRMaterial(`${this.prefix}_${id}`, this.scene);
    m.albedoTexture = this.tex(villageBrandTextureUrl(brandId), true, true);
    m.albedoColor = new Color3(0.9, 0.88, 0.84);
    m.roughness = 0.76;
    m.metallic = 0.04;
    m.enableSpecularAntiAliasing = true;
    m.maxSimultaneousLights = this.maxLights;
    this.materials.set(id, m);
    return m;
  }

  bookPagesMat(): PBRMaterial {
    const id = "book_pages";
    const existing = this.materials.get(id);
    if (existing) return existing;
    const m = new PBRMaterial(`${this.prefix}_book_pages`, this.scene);
    m.albedoTexture = this.tex(villageBrandTextureUrl("real_book_pages"), true, false);
    m.albedoColor = new Color3(0.92, 0.88, 0.8);
    m.roughness = 0.92;
    m.metallic = 0;
    m.maxSimultaneousLights = this.maxLights;
    this.materials.set(id, m);
    return m;
  }

  private bumpTex(id: VillageBrandId, level: number): Texture {
    const clamped = id === "noodle_pack_n";
    const key = `bump|${id}|${level.toFixed(2)}`;
    const existing = this.textures.get(key);
    if (existing) return existing;
    const t = new Texture(
      villageBrandTextureUrl(id),
      this.scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    t.name = `${this.prefix}_bump_${id}`;
    t.wrapU = clamped ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
    t.wrapV = clamped ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
    t.uScale = clamped ? 1 : 2;
    t.vScale = clamped ? 1 : 2;
    t.level = level;
    t.anisotropicFilteringLevel = 4;
    this.textures.set(key, t);
    return t;
  }

  bottleLabelMat(brand: Ep1BrandKey): PBRMaterial {
    const id = `lbl_${brand}`;
    const existing = this.materials.get(id);
    if (existing) return existing;
    const spec = brandSubstrateSpec(brand);
    const m = new PBRMaterial(`${this.prefix}_lbl_${brand}`, this.scene);
    // Use WRAP horizontally so our double-sided front+back bottle sleeve shows the complete,
    // uncropped brand name dead-center on BOTH the front and back 180° arcs!
    const t = this.tex(resolveEp1BrandUrl(brand), true, false);
    t.wrapV = Texture.CLAMP_ADDRESSMODE;
    m.albedoTexture = t;
    m.albedoColor = new Color3(0.94, 0.93, 0.9);
    m.roughness = spec.roughness;
    m.metallic = spec.metallic;
    m.enableSpecularAntiAliasing = true;
    const bumpBrand: VillageBrandId =
      spec.substrate === "semiGlossLabel" || spec.substrate === "mattePaper"
        ? "paper_fiber_n"
        : spec.bumpBrand;
    const bumpLevel = spec.substrate === "semiGlossLabel" ? 0.3 : spec.bumpLevel;
    m.bumpTexture = this.bumpTex(bumpBrand, bumpLevel);
    m.invertNormalMapX = false;
    m.invertNormalMapY = false;
    if (spec.clearCoat > 0) {
      m.clearCoat.isEnabled = true;
      m.clearCoat.intensity = spec.clearCoat;
      m.clearCoat.roughness = Math.max(0.18, spec.roughness * 0.6);
    }
    m.maxSimultaneousLights = this.maxLights;
    this.materials.set(id, m);
    return m;
  }

  calendarMat(variant: "standard" | "noodle" | "ep3_torn" = "standard"): PBRMaterial {
    const id = `cal_${variant}`;
    const existing = this.materials.get(id);
    if (existing) return existing;
    const brandId =
      variant === "noodle"
        ? "cambodia_calendar_noodle"
        : variant === "ep3_torn"
          ? "cambodia_calendar_ep3_torn"
          : "cambodia_real_calendar";
    const m = new PBRMaterial(`${this.prefix}_${id}`, this.scene);
    m.albedoTexture = this.tex(villageBrandTextureUrl(brandId), true, true);
    m.albedoColor = new Color3(0.93, 0.91, 0.87);
    m.roughness = 0.82;
    m.metallic = 0;
    m.maxSimultaneousLights = this.maxLights;
    this.materials.set(id, m);
    return m;
  }

  dispose(): void {
    for (const m of this.materials.values()) m.dispose(false, false);
    for (const t of this.textures.values()) t.dispose();
    this.materials.clear();
    this.textures.clear();
  }
}

function prep(mesh: Mesh, parent: TransformNode, mat: PBRMaterial, out: Mesh[]): Mesh {
  mesh.parent = parent;
  mesh.material = mat;
  mesh.isPickable = false;
  mesh.checkCollisions = false;
  mesh.receiveShadows = true;
  out.push(mesh);
  return mesh;
}

// =============================================================================
// 1. PHOTOREALISTIC BOTANICAL PINK LOTUS (`ផ្កាឈូក` / Nelumbo nucifera)
// =============================================================================

/**
 * Builds a single double-curved cupped botanical lotus petal mesh with pointed tip
 * extending along local `+Y` (base at `y = 0`, tip at `y = length`), bulging outward
 * along local `+Z` and cupping inward toward `-Z` around the lotus axis.
 */
function createCuppedPetalMesh(
  name: string,
  length: number,
  maxWidth: number,
  bellyOut: number,
  cupDepth: number,
  tipCurveIn: number,
  scene: Scene,
): Mesh {
  const rows = 10;
  const cols = 6;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let r = 0; r <= rows; r++) {
    const v = r / rows; // 0 = base, 1 = pointed tip
    // Botanical obovate-acuminate lotus petal silhouette: narrows gracefully at base & sharpens to point at tip
    const widthProfile = Math.sin(Math.pow(v, 0.72) * Math.PI) * (1 - 0.14 * v);
    const halfW = maxWidth * 0.5 * widthProfile;
    // Longitudinal curve: swells gently outward at belly (v≈0.4), then cups inward toward apex
    const zMid = Math.sin(v * Math.PI) * bellyOut - Math.pow(v, 2.2) * tipCurveIn;
    const y = v * length;

    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const s = u * 2 - 1; // -1..+1
      const x = s * halfW;
      // Transverse spoon cupping: edges curve inward (-Z) relative to spine
      const cup = (1 - s * s) * cupDepth * Math.sin(v * Math.PI);
      const z = zMid + cup;
      positions.push(x, y, z);
      const photoHalfU = 0.04 + 0.44 * Math.sin(Math.pow(v, 0.72) * Math.PI);
      const pu = 0.5 + s * photoHalfU;
      const pv = 0.02 + v * 0.95;
      uvs.push(pu, pv);
    }
  }

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c;
      const b = a + cols + 1;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }

  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.indices = indices;
  vd.applyToMesh(mesh);
  return mesh;
}

export interface RealisticLotusOptions {
  name: string;
  /** World/parent position of the lotus BUD BASE (where calyx meets stem). */
  budPos: Vector3;
  /** Optional stem start point (e.g. inside a vase mouth or tray base). */
  stemStart?: Vector3;
  /** Overall bud length in metres (default ~0.078 m, realistic Khmer offering bud). */
  scale?: number;
  /** Bud rotation in radians (defaults to upright; use for leaning buds or tray lotuses). */
  rot?: Vector3;
  style?: LotusStyle;
  stemRadius?: number;
}

/**
 * Builds a high-detail 3-tier sculpted Cambodian pink lotus (18 cupped veined petals +
 * 5 pointed green calyx sepals + inner golden seed receptacle + organic curved stem).
 */
export function buildRealisticLotus(
  scene: Scene,
  lib: RealisticPropLibrary,
  parent: TransformNode,
  out: Mesh[],
  opts: RealisticLotusOptions,
): TransformNode {
  const root = new TransformNode(opts.name, scene);
  root.parent = parent;
  const s = opts.scale ?? 1.0;
  const style = opts.style ?? "bud";
  const petalMat = lib.lotusPetalMat();
  const calyxMat = lib.lotusCalyxMat();
  const stemMat = lib.lotusStemMat();

  const budNode = new TransformNode(`${opts.name}_bud`, scene);
  budNode.parent = root;
  budNode.position.copyFrom(opts.budPos);
  if (opts.rot) budNode.rotation.copyFrom(opts.rot);

  // Subtle green receptacle base cushion
  const baseCup = CreateCylinder(
    `${opts.name}_receptacle`,
    {
      diameterBottom: 0.0085 * s,
      diameterTop: 0.022 * s,
      height: 0.011 * s,
      tessellation: 12,
    },
    scene,
  );
  baseCup.position.y = -0.003 * s;
  prep(baseCup, budNode, calyxMat, out);

  // Golden/green macro-photographed seed pod inside (visible in halfOpen blooms)
  if (style === "halfOpen") {
    const podMat = lib.lotusPodMat();
    const pod = CreateCylinder(
      `${opts.name}_pod`,
      {
        diameterBottom: 0.011 * s,
        diameterTop: 0.024 * s,
        height: 0.022 * s,
        tessellation: 12,
      },
      scene,
    );
    pod.position.y = 0.016 * s;
    prep(pod, budNode, podMat, out);
    const podTop = CreateDisc(
      `${opts.name}_pod_top`,
      { radius: 0.0125 * s, tessellation: 16 },
      scene,
    );
    podTop.position.y = 0.027 * s;
    podTop.rotation.x = Math.PI / 2;
    prep(podTop, budNode, podMat, out);
  }

  // 3 concentric botanical petal tiers (inner tight, middle cupped, outer gracefully embracing)
  const tiers =
    style === "halfOpen"
      ? [
          {
            count: 6,
            len: 0.064 * s,
            w: 0.036 * s,
            r: 0.008 * s,
            tilt: 0.24,
            belly: 0.016 * s,
            cup: 0.009 * s,
            tipIn: 0.014 * s,
            phase: 0.1,
          },
          {
            count: 8,
            len: 0.076 * s,
            w: 0.044 * s,
            r: 0.011 * s,
            tilt: 0.44,
            belly: 0.019 * s,
            cup: 0.01 * s,
            tipIn: 0.008 * s,
            phase: 0.55,
          },
          {
            count: 8,
            len: 0.072 * s,
            w: 0.042 * s,
            r: 0.013 * s,
            tilt: 0.68,
            belly: 0.017 * s,
            cup: 0.008 * s,
            tipIn: 0.002 * s,
            phase: 0.25,
          },
        ]
      : [
          {
            count: 5,
            len: 0.068 * s,
            w: 0.034 * s,
            r: 0.006 * s,
            tilt: 0.06,
            belly: 0.015 * s,
            cup: 0.009 * s,
            tipIn: 0.021 * s,
            phase: 0.0,
          },
          {
            count: 6,
            len: 0.076 * s,
            w: 0.04 * s,
            r: 0.009 * s,
            tilt: 0.13,
            belly: 0.019 * s,
            cup: 0.011 * s,
            tipIn: 0.024 * s,
            phase: 0.52,
          },
          {
            count: 6,
            len: 0.066 * s,
            w: 0.038 * s,
            r: 0.011 * s,
            tilt: 0.22,
            belly: 0.018 * s,
            cup: 0.01 * s,
            tipIn: 0.018 * s,
            phase: 0.22,
          },
        ];

  tiers.forEach((tier, ti) => {
    for (let i = 0; i < tier.count; i++) {
      const ang = (i / tier.count) * Math.PI * 2 + tier.phase;
      const petal = createCuppedPetalMesh(
        `${opts.name}_p${ti}_${i}`,
        tier.len,
        tier.w,
        tier.belly,
        tier.cup,
        tier.tipIn,
        scene,
      );
      petal.position.set(Math.sin(ang) * tier.r, 0.002 * s, Math.cos(ang) * tier.r);
      petal.rotation.set(tier.tilt, ang, 0);
      prep(petal, budNode, petalMat, out);
    }
  });

  // 5 outer pointed olive-green calyx sepals hugging the lower third of the bud
  for (let i = 0; i < 5; i++) {
    const ang = (i / 5) * Math.PI * 2 + 0.32;
    const sepal = createCuppedPetalMesh(
      `${opts.name}_sepal_${i}`,
      0.034 * s,
      0.02 * s,
      0.011 * s,
      0.005 * s,
      0.009 * s,
      scene,
    );
    sepal.position.set(Math.sin(ang) * 0.0115 * s, -0.002 * s, Math.cos(ang) * 0.0115 * s);
    sepal.rotation.set(style === "halfOpen" ? 0.52 : 0.26, ang, 0);
    prep(sepal, budNode, calyxMat, out);
  }

  // Natural gently curved lotus stem
  if (opts.stemStart) {
    const a = opts.stemStart;
    const b = opts.budPos;
    const mid1 = Vector3.Lerp(a, b, 0.35);
    const mid2 = Vector3.Lerp(a, b, 0.72);
    const bend = 0.008 * s;
    mid1.x += bend * 0.6;
    mid2.x -= bend * 0.35;
    mid2.z += bend * 0.45;
    const stem = CreateTube(
      `${opts.name}_stem`,
      {
        path: Curve3.CreateCatmullRomSpline([a, mid1, mid2, b], 7, false).getPoints(),
        radius: opts.stemRadius ?? 0.0032 * s,
        tessellation: 8,
        cap: Mesh.CAP_ALL,
      },
      scene,
    );
    prep(stem, root, stemMat, out);
  }

  return root;
}

// =============================================================================
// 2. CLEAN GLAZED CAMBODIAN MARTABAN WATER JAR (`ពាង` / PEANG)
// =============================================================================

export interface PeangJarOptions {
  name: string;
  /** Exact center X,Z and vertical bottom/top [minY, maxY] to match original placement & lids. */
  x: number;
  z: number;
  minY: number;
  maxY: number;
  maxRadius: number;
  rotY?: number;
  withWater?: boolean;
}

/**
 * Builds a Cambodian `peang` water jar (src/shared/KhmerJars.ts) with rainwater standing in it,
 * its lip flush at `maxY`. Replaces the broken 30k-triangle crusty photogrammetry scan `MAHS-IDN-COL-028-O-0002`.
 */
export function buildRealisticPeangJar(
  scene: Scene,
  lib: RealisticPropLibrary,
  parent: TransformNode,
  out: Mesh[],
  opts: PeangJarOptions,
): TransformNode {
  const root = new TransformNode(opts.name, scene);
  root.parent = parent;
  root.position.set(opts.x, opts.minY, opts.z);
  root.rotation.y = opts.rotY ?? 0;

  const h = Math.max(0.28, opts.maxY - opts.minY);
  const r = Math.max(0.14, opts.maxRadius);
  // Which ware it is, and how it was thrown, follow from where it stands.
  const seed = Math.abs(Math.round(opts.x * 31 + opts.z * 17));
  const ware = JAR_WARES[seed % JAR_WARES.length];
  const body = buildKhmerJar(scene, `${opts.name}_body`, { height: h, radius: r, ware, seed });
  prep(body, root, body.material as PBRMaterial, out);

  // Dark inner backing + calm dark rainwater meniscus inside jar mouth
  const waterY = h * 0.8;
  const waterDisc = CreateDisc(`${opts.name}_water`, { radius: r * 0.74, tessellation: 24 }, scene);
  waterDisc.position.y = waterY;
  waterDisc.rotation.x = Math.PI / 2;
  prep(
    waterDisc,
    root,
    opts.withWater === false ? lib.peangInteriorMat() : lib.peangWaterMat(),
    out,
  );

  return root;
}

// =============================================================================
// 3. REAL MULTI-PART DETAILED BOOKS (FRONT COVER, BACK COVER, SPINE, PAGE BLOCK)
// =============================================================================

/** Creates a single quad with explicit UV sub-rect [u0..u1, v0..v1] facing +Z. */
function createSubUvPlane(
  name: string,
  width: number,
  height: number,
  u0: number,
  v0: number,
  u1: number,
  v1: number,
  scene: Scene,
): Mesh {
  // Use Babylon's CreatePlane for native LHS normals & rewrite UVs directly to the atlas cell
  const plane = CreatePlane(name, { width, height }, scene);
  plane.setVerticesData("uv", [u0, v0, u1, v0, u1, v1, u0, v1]);
  return plane;
}

export interface RealisticBookOptions {
  name: string;
  /** Book thickness (spine width, local X), height (local Y), depth (front-to-back, local Z). */
  thickness: number;
  height: number;
  depth: number;
  atlas: BookAtlasKind;
  /** Cell index 0..15 inside the 4×4 book atlas. */
  cellIndex: number;
  /** Position of the book's bottom-center in parent space. */
  pos: Vector3;
  /** Euler rotation in radians. Standing book: spine faces +Z by default! */
  rot?: Vector3;
}

/**
 * Builds a realistic multi-part 3D hardcover book with:
 * - Overhanging front & back cover boards textured from real Cambodian/vintage book covers
 * - Textured spine facing `+Z` with authentic titles, bands & year
 * - Recessed layered yellowed page block (`real_book_pages.webp`) visible on top/bottom/fore-edge
 *
 * Local coordinate convention (origin at bottom center of standing book):
 * - X: thickness (`-thickness/2 .. +thickness/2`)
 * - Y: height (`0 .. height`)
 * - Z: depth (`-depth/2 .. +depth/2`, spine at `+depth/2` facing `+Z`, fore-edge pages at `-depth/2`)
 */
export function buildRealisticBook(
  scene: Scene,
  lib: RealisticPropLibrary,
  parent: TransformNode,
  out: Mesh[],
  opts: RealisticBookOptions,
): TransformNode {
  const root = new TransformNode(opts.name, scene);
  root.parent = parent;
  root.position.copyFrom(opts.pos);
  if (opts.rot) root.rotation.copyFrom(opts.rot);

  const cell = ((opts.cellIndex % 16) + 16) % 16;
  const col = cell % 4;
  const row = Math.floor(cell / 4); // row 0 is top of image => v in [0.75..1.0]
  const uCell0 = col * 0.25 + 0.003;
  const uSplit = col * 0.25 + 0.25 * 0.72;
  const uCell1 = (col + 1) * 0.25 - 0.003;
  const vCell0 = 1 - (row + 1) * 0.25 + 0.004;
  const vCell1 = 1 - row * 0.25 - 0.004;

  const coverMat = lib.bookAtlasMat(opts.atlas);
  const pagesMat = lib.bookPagesMat();

  const t = opts.thickness;
  const h = opts.height;
  const d = opts.depth;
  const boardT = Math.min(0.0032, t * 0.14);
  const overhang = 0.0035;

  // Recessed page block (visible along top, bottom, and -Z fore-edge)
  const pages = CreateBox(
    `${opts.name}_pages`,
    {
      width: Math.max(0.004, t - boardT * 2),
      height: Math.max(0.02, h - overhang * 2),
      depth: Math.max(0.02, d - overhang - boardT),
    },
    scene,
  );
  pages.position.set(0, h * 0.5, -overhang * 0.35);
  prep(pages, root, pagesMat, out);

  // Structural spine & board core (dark cloth color picked from atlas cover edge)
  const boardBack = CreateBox(
    `${opts.name}_board_l`,
    { width: boardT, height: h, depth: d },
    scene,
  );
  boardBack.position.set(-t * 0.5 + boardT * 0.5, h * 0.5, 0);
  prep(boardBack, root, coverMat, out);

  const boardFront = CreateBox(
    `${opts.name}_board_r`,
    { width: boardT, height: h, depth: d },
    scene,
  );
  boardFront.position.set(t * 0.5 - boardT * 0.5, h * 0.5, 0);
  prep(boardFront, root, coverMat, out);

  const spineBlock = CreateBox(
    `${opts.name}_spine_blk`,
    { width: t, height: h, depth: boardT * 1.15 },
    scene,
  );
  spineBlock.position.set(0, h * 0.5, d * 0.5 - boardT * 0.55);
  prep(spineBlock, root, coverMat, out);

  // Crisp UV-mapped spine graphic on +Z face (CreatePlane faces -Z in Babylon LHS -> rotate Y by PI to face +Z!)
  const spineFace = createSubUvPlane(
    `${opts.name}_spine_face`,
    t,
    h,
    uSplit + 0.002,
    vCell0,
    uCell1,
    vCell1,
    scene,
  );
  spineFace.position.set(0, h * 0.5, d * 0.5 + 0.0007);
  spineFace.rotation.y = Math.PI;
  prep(spineFace, root, coverMat, out);

  // Crisp UV-mapped front cover on +X face (visible on lying books and row ends!)
  const frontFace = createSubUvPlane(
    `${opts.name}_front_face`,
    d,
    h,
    uCell0,
    vCell0,
    uSplit - 0.002,
    vCell1,
    scene,
  );
  frontFace.position.set(t * 0.5 + 0.0007, h * 0.5, 0);
  frontFace.rotation.y = -Math.PI * 0.5;
  prep(frontFace, root, coverMat, out);

  // Back cover on -X face
  const backFace = createSubUvPlane(
    `${opts.name}_back_face`,
    d,
    h,
    uCell0,
    vCell0,
    uSplit - 0.002,
    vCell1,
    scene,
  );
  backFace.position.set(-t * 0.5 - 0.0007, h * 0.5, 0);
  backFace.rotation.y = Math.PI * 0.5;
  prep(backFace, root, coverMat, out);

  return root;
}

// =============================================================================
// 4. PHOTOREALISTIC MULTI-PART REAL-BRANDED BOTTLES
// =============================================================================

export interface RealisticBottleOptions {
  name: string;
  brand: Ep1BrandKey;
  silhouette: BottleSilhouette;
  /** Glass/PET hex tint */
  glassHex: string;
  glassAlpha?: number;
  glassRoughness?: number;
  /** Liquid color inside bottle (omit for opaque bottle) */
  liquidHex?: string;
  /** Liquid translucency alpha (use ~0.12–0.20 for clear water/spirits, ~0.65–0.85 for dark sauces/oils) */
  liquidAlpha?: number;
  liquidFill?: number; // 0.3..0.88
  capHex: string;
  capMetallic?: number;
  /** Total height of bottle in metres */
  height: number;
  /** Base radius in metres */
  radius: number;
  pos: Vector3;
  rotY?: number;
  rotX?: number;
  rotZ?: number;
}

/**
 * Builds an open cylindrical label sleeve whose UVs repeat cleanly front + back (2 repeats
 * around 360° with u = 0.5 centered dead-on +Z, u = 0 at -X, u = 1 at +X), ensuring 100% of
 * rectangular brand logos ("Angkor Beer", "Vital", "Knife", "Pearl River Vinegar") appear
 * upright, non-mirrored, and uncropped from the viewer's angle!
 */
function createDoubleWrapBottleSleeve(
  name: string,
  radius: number,
  height: number,
  segments: number,
  scene: Scene,
): Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const ang = (0.5 - t) * Math.PI * 2;
    const sx = Math.sin(ang);
    const cz = Math.cos(ang);
    const u = t * 2 - 0.5; // Front 180° (t = 0.25..0.75) maps u = 0..1 with u = 0.5 at +Z!
    positions.push(sx * radius, -height * 0.5, cz * radius);
    uvs.push(u, 0);
    positions.push(sx * radius, height * 0.5, cz * radius);
    uvs.push(u, 1);
  }
  for (let i = 0; i < segments; i++) {
    const b0 = i * 2;
    const t0 = b0 + 1;
    const b1 = b0 + 2;
    const t1 = b0 + 3;
    indices.push(b0, b1, t1, b0, t1, t0);
  }
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.indices = indices;
  vd.applyToMesh(mesh);
  return mesh;
}

/**
 * Builds a photorealistic multi-part bottle (turned glass/PET silhouette with neck & collar ring,
 * internal liquid column with meniscus, crisp real-brand cylindrical label sleeve, and cap/cork).
 */
export function buildRealisticBottle(
  scene: Scene,
  lib: RealisticPropLibrary,
  parent: TransformNode,
  out: Mesh[],
  opts: RealisticBottleOptions,
): TransformNode {
  const root = new TransformNode(opts.name, scene);
  root.parent = parent;
  root.position.copyFrom(opts.pos);
  root.rotation.set(opts.rotX ?? 0, opts.rotY ?? 0, opts.rotZ ?? 0);

  const h = opts.height;
  const r = opts.radius;
  const alpha = opts.glassAlpha ?? 0.52;
  const glassMat = lib.solid(
    `bglass_${opts.glassHex}_${alpha}`,
    opts.glassHex,
    opts.glassRoughness ?? 0.1,
    0.04,
    0.92,
    alpha,
  );
  const capMat = lib.solid(
    `bcap_${opts.capHex}_${opts.capMetallic ?? 0.15}`,
    opts.capHex,
    opts.capMetallic && opts.capMetallic > 0.5 ? 0.26 : 0.38,
    opts.capMetallic ?? 0.12,
    0.35,
  );
  const labelMat = lib.bottleLabelMat(opts.brand);

  let profile: [number, number][];
  let lblY0: number;
  let lblY1: number;
  let lblR: number;
  let capY0: number;
  let capH: number;
  let capR: number;

  if (opts.silhouette === "waterPet") {
    // Classic Cambodian Vital Premium Water / mineral water ribbed PET bottle
    profile = [
      [0, 0],
      [r * 0.88, 0],
      [r, h * 0.04],
      [r, h * 0.26],
      [r * 0.94, h * 0.3],
      [r * 0.99, h * 0.35],
      [r * 0.99, h * 0.62],
      [r * 0.94, h * 0.67],
      [r * 0.98, h * 0.72],
      [r * 0.72, h * 0.82],
      [r * 0.44, h * 0.89],
      [r * 0.46, h * 0.91],
      [r * 0.42, h * 0.93],
      [0, h * 0.93],
    ];
    lblY0 = h * 0.34;
    lblY1 = h * 0.63;
    lblR = r * 1.005;
    capY0 = h * 0.915;
    capH = h * 0.085;
    capR = r * 0.47;
  } else if (opts.silhouette === "apothecary") {
    // Classic Indochina pharmacy/clinic rounded-shoulder medicine bottle
    profile = [
      [0, 0],
      [r * 0.92, 0],
      [r, h * 0.04],
      [r, h * 0.66],
      [r * 0.88, h * 0.76],
      [r * 0.44, h * 0.83],
      [r * 0.44, h * 0.91],
      [r * 0.5, h * 0.93],
      [0, h * 0.93],
    ];
    lblY0 = h * 0.16;
    lblY1 = h * 0.62;
    lblR = r * 1.012;
    capY0 = h * 0.91;
    capH = h * 0.09;
    capR = r * 0.48;
  } else if (opts.silhouette === "tonic") {
    // Classic barber shop cologne / hair tonic / Florida Water / Sunsilk bottle
    profile = [
      [0, 0],
      [r * 0.9, 0],
      [r, h * 0.04],
      [r * 0.98, h * 0.64],
      [r * 0.84, h * 0.76],
      [r * 0.42, h * 0.85],
      [r * 0.42, h * 0.92],
      [0, h * 0.92],
    ];
    lblY0 = h * 0.16;
    lblY1 = h * 0.62;
    lblR = r * 1.01;
    capY0 = h * 0.9;
    capH = h * 0.1;
    capR = r * 0.48;
  } else if (opts.silhouette === "oilFlask") {
    // Cooking oil / kerosene / fish sauce tall tapered bottle
    profile = [
      [0, 0],
      [r * 0.9, 0],
      [r, h * 0.04],
      [r, h * 0.56],
      [r * 0.82, h * 0.7],
      [r * 0.42, h * 0.84],
      [r * 0.4, h * 0.93],
      [r * 0.45, h * 0.95],
      [0, h * 0.95],
    ];
    lblY0 = h * 0.14;
    lblY1 = h * 0.54;
    lblR = r * 1.012;
    capY0 = h * 0.925;
    capH = h * 0.075;
    capR = r * 0.45;
  } else {
    // Longneck beer / soy sauce / chili sauce bottle (Angkor Beer, Kampot Fish Sauce, Maggi, Chin-Su)
    profile = [
      [0, 0],
      [r * 0.9, 0],
      [r, h * 0.04],
      [r, h * 0.52],
      [r * 0.84, h * 0.64],
      [r * 0.44, h * 0.78],
      [r * 0.38, h * 0.92],
      [r * 0.44, h * 0.95],
      [0, h * 0.95],
    ];
    lblY0 = h * 0.14;
    lblY1 = h * 0.5;
    lblR = r * 1.012;
    capY0 = h * 0.945;
    capH = h * 0.055;
    capR = r * 0.45;
  }

  // Optional internal liquid core (rendered inside translucent glass/PET for true realism!)
  if (opts.liquidHex && alpha < 0.95) {
    const fill = opts.liquidFill ?? 0.72;
    const liqH = h * fill * 0.72;
    const liqAlpha = opts.liquidAlpha ?? (opts.silhouette === "waterPet" ? 0.14 : 0.72);
    const liqMat = lib.solid(
      `bliq_${opts.liquidHex}_${liqAlpha}`,
      opts.liquidHex,
      0.06,
      0.02,
      0.7,
      liqAlpha,
    );
    const liq = CreateCylinder(
      `${opts.name}_liquid`,
      { diameter: r * 1.82, height: liqH, tessellation: 20 },
      scene,
    );
    liq.position.y = h * 0.03 + liqH * 0.5;
    prep(liq, root, liqMat, out);
  }

  // Outer turned glass / PET shell
  const body = CreateLathe(
    `${opts.name}_glass`,
    {
      shape: profile.map(([pr, py]) => new Vector3(pr, py, 0)),
      tessellation: 22,
      closed: true,
    },
    scene,
  );
  prep(body, root, glassMat, out);

  // Crisp real-brand front+back label sleeve (full uncropped brand text centered on +Z and -Z)
  const sleeve = createDoubleWrapBottleSleeve(`${opts.name}_label`, lblR, lblY1 - lblY0, 24, scene);
  sleeve.position.y = (lblY0 + lblY1) * 0.5;
  prep(sleeve, root, labelMat, out);

  // Screw cap / crown cap / stopper + neck collar ring
  const cap = CreateCylinder(
    `${opts.name}_cap`,
    { diameter: capR * 2, height: capH, tessellation: 18 },
    scene,
  );
  cap.position.y = capY0 + capH * 0.5;
  prep(cap, root, capMat, out);

  return root;
}
