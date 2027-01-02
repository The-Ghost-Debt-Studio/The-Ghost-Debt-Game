import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { StudioBrandLibrary, type StudioBrandId } from "./StudioKhmerLabels";
import { buildRealisticStudioBedding, type BoxBounds } from "./StudioRealisticBedding";
import {
  brandSubstrateSpec,
  swapMaterialAlbedoTexture,
  villageBrandTextureUrl,
  type VillageBrandId,
} from "../village/VillageBrandLibrary";
import { buildPorcelainTeaSetMeshes, createPorcelainTeaMaterials } from "../shared/PorcelainTeaSet";
import { Surfacer, type Surface } from "../village/FuneralTextures";

/**
 * Exact GLB node-name patterns of crude placeholder props that `StudioKhmerProps`
 * hides and replaces with multi-part, real-branded 1990s–2000s studio objects.
 */
const REPLACED_PROP_PATTERNS: readonly RegExp[] = [
  /^desk_(ink_bottle|brush_cup|dip_pen_|envelope_|ruler)/,
  /^paper_roll_\d+$/,
  /^ink_jar(_cap)?$/,
  /^water_jar_for_brushes/,
  /^drafting_pencil$/,
  /^newspaper_\d+$/,
  /^tea_pot/,
  /^tea_cup_/,
  /^bath_(soap_dish|soap_bar|tumbler|toothbrush|amber_|green_|comb|razor|spare_soap|tin_powder|tp_roll|scrub_)/,
  /^(mattress|pillow|krama_folded)$/,
];

/**
 * Builds an open-ended cylindrical or tapered label sleeve with guaranteed:
 * - Outward-facing normals (verified in Babylon LHS)
 * - Upright UVs (`v = 0` bottom, `v = 1` top)
 * - Non-mirrored left-to-right UVs (`u = 0.5` centered on `+Z`, rotating `rotation.y = yaw`
 *   points the front label along `(sin(yaw), 0, cos(yaw))`).
 */
export function createLabelSleeve(
  name: string,
  rBottom: number,
  rTop: number,
  height: number,
  segments: number,
  scene: Scene,
): Mesh {
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  for (let i = 0; i <= segments; i++) {
    const u = i / segments;
    const ang = (0.5 - u) * Math.PI * 2;
    const sx = Math.sin(ang);
    const cz = Math.cos(ang);
    positions.push(sx * rBottom, -height / 2, cz * rBottom);
    uvs.push(u, 0);
    positions.push(sx * rTop, height / 2, cz * rTop);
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
 * Replaces every simple/unbranded placeholder prop across all 4 rooms of the Episode 1
 * Phnom Penh studio with detailed multi-part 3D objects carrying real 1990s–2000s Cambodian
 * and non-Thai regional household branding.
 */
export class StudioKhmerProps {
  readonly root: TransformNode;
  readonly staticMeshes: Mesh[] = [];
  readonly replacedCount: number;
  readonly brands: StudioBrandLibrary;

  private readonly solidMats = new Map<string, PBRMaterial>();
  private readonly brandMats = new Map<string, PBRMaterial>();
  private readonly pbrMats = new Map<string, PBRMaterial>();
  private readonly bumpTextures = new Map<string, Texture>();
  private readonly surfacer: Surfacer;

  constructor(
    private readonly scene: Scene,
    brands?: StudioBrandLibrary,
  ) {
    this.brands = brands ?? new StudioBrandLibrary(scene);
    this.surfacer = new Surfacer(scene);
    this.root = new TransformNode("studio_khmer_props_root", scene);
    const beddingBounds = this.captureBeddingBounds();
    this.replacedCount = this.hideOriginalPlaceholders();

    // Zone 1: Front Studio — Writing Desk & Corner
    this.buildWritingDeskProps();
    this.buildWickerBasketPaperRolls();

    // Zone 2: Front Studio — Drafting Table, Newspaper Stack, Tea Table, Lamp Stand
    this.buildDraftingTableProps();
    this.buildNewspaperStack();
    this.buildTeaTableProps();
    this.buildLampStandProps();

    // Zone 3: Rear Bathroom — Sink Shelf, East Ledge, Toilet Paper, Cistern Rim, Floor
    this.buildBathSinkShelfProps();
    this.buildBathEastLedgeProps();
    this.buildBathToiletRoll();
    this.buildBathCisternAndFloorProps();

    // Zone 4: Hall / Kitchen & Back Bedroom
    this.buildHallAndKitchenProps();
    this.buildBedroomWashstandProps();
    this.staticMeshes.push(...buildRealisticStudioBedding(scene, this.root, beddingBounds));

    // Ensure Studio's books atlas A carries 100% authentic Khmer/French/classic covers (zero Thai)
    for (const matName of ["M_studio_book_books_a", "M_studio_book_books_a_LM"]) {
      const tex = swapMaterialAlbedoTexture(
        scene,
        matName,
        villageBrandTextureUrl("real_books_atlas_a"),
        { defaultInvertY: false },
      );
      if (tex) scene.onDisposeObservable.addOnce(() => tex.dispose());
    }
    // Swap the 1990s & colour studio print atlases with authentic Cambodian brand posters (zero Thai)
    for (const matName of ["M_studio_print_nineties_l", "M_studio_print_nineties_l_LM"]) {
      const tex = swapMaterialAlbedoTexture(
        scene,
        matName,
        villageBrandTextureUrl("studio_print_nineties_l"),
        { defaultInvertY: false },
      );
      if (tex) scene.onDisposeObservable.addOnce(() => tex.dispose());
    }
    for (const matName of ["M_studio_print_colour", "M_studio_print_colour_LM"]) {
      const tex = swapMaterialAlbedoTexture(
        scene,
        matName,
        villageBrandTextureUrl("studio_print_colour"),
        { defaultInvertY: false },
      );
      if (tex) scene.onDisposeObservable.addOnce(() => tex.dispose());
    }
    scene.onDisposeObservable.addOnce(() => {
      for (const tex of this.bumpTextures.values()) tex.dispose();
      this.bumpTextures.clear();
    });
  }

  private captureBeddingBounds(): { mattress: BoxBounds; pillow: BoxBounds; krama: BoxBounds } {
    const readBox = (name: string, fallbackMin: Vector3, fallbackMax: Vector3): BoxBounds => {
      const m = this.scene.getMeshByName(name);
      if (m) {
        m.computeWorldMatrix(true);
        const bb = m.getBoundingInfo().boundingBox;
        return { min: bb.minimumWorld.clone(), max: bb.maximumWorld.clone() };
      }
      return { min: fallbackMin, max: fallbackMax };
    };
    return {
      mattress: readBox(
        "mattress",
        new Vector3(-4.28, 0.42, -13.96),
        new Vector3(-3.42, 0.56, -12.1),
      ),
      pillow: readBox("pillow", new Vector3(-4.2, 0.56, -13.92), new Vector3(-3.5, 0.66, -13.53)),
      krama: readBox(
        "krama_folded",
        new Vector3(-4.25, 0.56, -12.63),
        new Vector3(-3.45, 0.58, -12.18),
      ),
    };
  }

  private hideOriginalPlaceholders(): number {
    let hidden = 0;
    for (const mesh of this.scene.meshes) {
      if (REPLACED_PROP_PATTERNS.some((re) => re.test(mesh.name))) {
        mesh.isVisible = false;
        mesh.setEnabled(false);
        hidden++;
      }
    }
    return hidden;
  }

  // ---------------------------------------------------------------------------
  // Material helpers (cached so mergeStaticMeshes batches parts cleanly)
  // ---------------------------------------------------------------------------

  private pbr(
    key: string,
    surface: Omit<Surface, "metres"> & { scale?: number; clearCoat?: number; alpha?: number },
  ): PBRMaterial {
    const existing = this.pbrMats.get(key);
    if (existing) return existing;
    const mat = new PBRMaterial(`M_khpbr_${key}`, this.scene);
    mat.enableSpecularAntiAliasing = true;
    mat.maxSimultaneousLights = 8;
    this.surfacer.dress(mat, { ...surface, metres: 0 });
    const sc = surface.scale ?? 1;
    if (sc !== 1) {
      for (const tex of [mat.albedoTexture, mat.bumpTexture, mat.metallicTexture]) {
        if (tex instanceof Texture) {
          const cloned = tex.clone();
          cloned.uScale = sc;
          cloned.vScale = sc;
          if (tex === mat.albedoTexture) mat.albedoTexture = cloned;
          else if (tex === mat.bumpTexture) {
            mat.bumpTexture = cloned;
            cloned.level = surface.relief ?? 1;
          } else if (tex === mat.metallicTexture) mat.metallicTexture = cloned;
        }
      }
    }
    if (surface.clearCoat && surface.clearCoat > 0) {
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = surface.clearCoat;
      mat.clearCoat.roughness = Math.max(0.08, surface.roughness * 0.55);
    }
    if (surface.alpha !== undefined && surface.alpha < 1) {
      mat.alpha = surface.alpha;
      mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      mat.needDepthPrePass = true;
    }
    this.pbrMats.set(key, mat);
    return mat;
  }

  private solid(
    key: string,
    hex: string,
    roughness: number,
    metallic = 0,
    clearCoat = 0,
    alpha = 1,
  ): PBRMaterial {
    // Share identical visual materials across props so mergeStaticMeshes collapses draw calls cleanly.
    const cacheKey = `${hex.toLowerCase()}|${roughness.toFixed(2)}|${metallic.toFixed(2)}|${clearCoat.toFixed(2)}|${alpha.toFixed(2)}`;
    const existing = this.solidMats.get(cacheKey);
    if (existing) return existing;
    const mat = new PBRMaterial(`M_khprop_${key}`, this.scene);
    mat.albedoColor = Color3.FromHexString(hex).toLinearSpace();
    mat.roughness = roughness;
    mat.metallic = metallic;
    mat.enableSpecularAntiAliasing = true;
    mat.maxSimultaneousLights = 8;
    // Give every procedural surface authentic micro-relief so zero props ever read as flat plastic.
    if (alpha >= 0.99) {
      const microId =
        metallic >= 0.55
          ? "vd_tin_n"
          : roughness >= 0.85
            ? "paper_fiber_n"
            : clearCoat >= 0.45
              ? "al_porcelain_n"
              : "vd_plastic_n";
      const bump = this.surfacer.texture(microId);
      mat.bumpTexture = bump;
      mat.bumpTexture.level = metallic >= 0.55 ? 0.35 : roughness >= 0.85 ? 0.42 : 0.25;
      mat.invertNormalMapX = false;
      mat.invertNormalMapY = false;
    }
    if (clearCoat > 0) {
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = clearCoat;
      mat.clearCoat.roughness = Math.max(0.06, roughness * 0.65);
    }
    if (alpha < 1) {
      mat.alpha = alpha;
      mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      mat.needDepthPrePass = true;
    }
    this.solidMats.set(cacheKey, mat);
    return mat;
  }

  private brandBumpTexture(id: VillageBrandId, level: number): Texture {
    const clamped = id === "noodle_pack_n";
    const key = `${id}|${level.toFixed(2)}`;
    const existing = this.bumpTextures.get(key);
    if (existing) return existing;
    const tex = new Texture(
      villageBrandTextureUrl(id),
      this.scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    tex.name = `T_khbrand_bump_${id}`;
    tex.wrapU = clamped ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
    tex.wrapV = clamped ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
    tex.uScale = clamped ? 1 : 2;
    tex.vScale = clamped ? 1 : 2;
    tex.level = level;
    tex.anisotropicFilteringLevel = 4;
    this.bumpTextures.set(key, tex);
    return tex;
  }

  private brandMat(
    id: StudioBrandId,
    opts: { roughness?: number; metallic?: number; clearCoat?: number; tint?: string } = {},
  ): PBRMaterial {
    const spec = brandSubstrateSpec(id);
    const r = opts.roughness ?? spec.roughness;
    const m = opts.metallic ?? spec.metallic;
    const cc = opts.clearCoat ?? spec.clearCoat;
    const t = opts.tint ?? "#e8e3d8";
    const key = `${id}_${r}_${m}_${cc}_${t}`;
    const existing = this.brandMats.get(key);
    if (existing) return existing;
    const mat = new PBRMaterial(`M_khbrand_${key}`, this.scene);
    mat.albedoTexture = this.brands.brand(id);
    mat.albedoColor = Color3.FromHexString(t).toLinearSpace();
    mat.roughness = r;
    mat.metallic = m;
    mat.enableSpecularAntiAliasing = true;
    mat.maxSimultaneousLights = 8;
    // Attach calibrated physical substrate micro-relief (foil crinkle, porcelain glaze, litho tin, or paper fiber).
    mat.bumpTexture = this.brandBumpTexture(spec.bumpBrand, spec.bumpLevel);
    mat.invertNormalMapX = false;
    mat.invertNormalMapY = false;
    if (cc > 0) {
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = cc;
      mat.clearCoat.roughness = Math.max(0.14, r * 0.55);
    }
    this.brandMats.set(key, mat);
    return mat;
  }

  private texMat(
    key: string,
    tex: BaseTexture,
    roughness = 0.72,
    metallic = 0,
    clearCoat = 0,
  ): PBRMaterial {
    const existing = this.brandMats.get(key);
    if (existing) return existing;
    const mat = new PBRMaterial(`M_khtex_${key}`, this.scene);
    mat.albedoTexture = tex;
    mat.albedoColor = Color3.White();
    mat.roughness = roughness;
    mat.metallic = metallic;
    mat.enableSpecularAntiAliasing = true;
    mat.maxSimultaneousLights = 8;
    if (clearCoat > 0) {
      mat.clearCoat.isEnabled = true;
      mat.clearCoat.intensity = clearCoat;
      mat.clearCoat.roughness = 0.24;
    }
    this.brandMats.set(key, mat);
    return mat;
  }

  // ---------------------------------------------------------------------------
  // Geometry helpers
  // ---------------------------------------------------------------------------

  private group(name: string, pos: [number, number, number], yaw = 0): TransformNode {
    const node = new TransformNode(name, this.scene);
    node.parent = this.root;
    node.position.set(pos[0], pos[1], pos[2]);
    node.rotation.y = yaw;
    return node;
  }

  private add(
    mesh: Mesh,
    parent: TransformNode,
    pos: [number, number, number],
    mat: PBRMaterial,
    rot?: [number, number, number],
    scale?: [number, number, number],
  ): Mesh {
    mesh.parent = parent;
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    if (scale) mesh.scaling.set(scale[0], scale[1], scale[2]);
    mesh.material = mat;
    mesh.isPickable = false;
    mesh.checkCollisions = false;
    mesh.receiveShadows = true;
    this.staticMeshes.push(mesh);
    return mesh;
  }

  private lathe(
    name: string,
    profile: readonly [number, number][],
    parent: TransformNode,
    mat: PBRMaterial,
    tessellation = 24,
    pos: [number, number, number] = [0, 0, 0],
    scale?: [number, number, number],
  ): Mesh {
    const shape = profile.map(([r, y]) => new Vector3(r, y, 0));
    const mesh = CreateLathe(name, { shape, tessellation }, this.scene);
    return this.add(mesh, parent, pos, mat, undefined, scale);
  }

  private sleeve(
    name: string,
    rBottom: number,
    rTop: number,
    height: number,
    yCenter: number,
    parent: TransformNode,
    mat: PBRMaterial,
    segments = 24,
    yaw = 0,
    scale?: [number, number, number],
  ): Mesh {
    const mesh = createLabelSleeve(name, rBottom, rTop, height, segments, this.scene);
    return this.add(mesh, parent, [0, yCenter, 0], mat, [0, yaw, 0], scale);
  }

  /** Creates a detailed Hero 202 ink bottle (optionally open with cap resting nearby). */
  private buildHeroInkBottle(
    prefix: string,
    pos: [number, number, number],
    yaw: number,
    openCap: boolean,
  ): void {
    const root = this.group(prefix, pos, yaw);
    const glass = this.solid("ink_glass", "#12151d", 0.14, 0.05, 0.85);
    const bakelite = this.solid("ink_cap", "#1c1c1e", 0.34, 0.06, 0.42);
    const label = this.brandMat("hero_ink_label");

    // Faceted wide-shouldered ink bottle profile (base y=0, total h=0.088)
    this.lathe(
      `${prefix}_body`,
      [
        [0.0, 0.0],
        [0.023, 0.0],
        [0.026, 0.005],
        [0.026, 0.056],
        [0.023, 0.064],
        [0.0155, 0.071],
        [0.0155, 0.084],
        [0.014, 0.085],
        [0.013, 0.072],
        [0.0, 0.072],
      ],
      root,
      glass,
      20,
    );
    this.sleeve(`${prefix}_label`, 0.0264, 0.0264, 0.044, 0.031, root, label, 20);

    // Fluted Bakelite screw cap
    const capParent = openCap
      ? this.group(`${prefix}_cap_off`, [pos[0] + 0.054, pos[1], pos[2] - 0.016], yaw + 0.4)
      : root;
    const capY = openCap ? 0.018 : 0.084;
    const capRot: [number, number, number] = openCap ? [Math.PI, 0, 0] : [0, 0, 0];
    this.add(
      CreateCylinder(
        `${prefix}_cap_core`,
        { diameter: 0.034, height: 0.018, tessellation: 20 },
        this.scene,
      ),
      capParent,
      [0, openCap ? 0.009 : capY + 0.009, 0],
      bakelite,
      capRot,
    );
    // Molded grip ribs on cap circumference
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      this.add(
        CreateBox(
          `${prefix}_cap_rib_${i}`,
          { width: 0.0022, height: 0.015, depth: 0.0024 },
          this.scene,
        ),
        capParent,
        [Math.sin(a) * 0.0172, openCap ? 0.009 : capY + 0.009, Math.cos(a) * 0.0172],
        bakelite,
        [0, a, 0],
      );
    }
    if (openCap) {
      // Glossy wet ink meniscus inside open neck
      const inkLiquid = this.solid("ink_wet", "#0a0c16", 0.05, 0.04, 0.92);
      this.add(
        CreateDisc(`${prefix}_meniscus`, { radius: 0.013, tessellation: 16 }, this.scene),
        root,
        [0, 0.073, 0],
        inkLiquid,
        [Math.PI / 2, 0, 0],
      );
    }
  }

  /** Creates a detailed hexagonal drawing pencil with cedar cone, graphite tip, ferrule & eraser. */
  private buildPencil(
    name: string,
    parent: TransformNode,
    pos: [number, number, number],
    rot: [number, number, number],
    barrelHex: string,
    length = 0.165,
  ): void {
    const p = new TransformNode(name, this.scene);
    p.parent = parent;
    p.position.set(pos[0], pos[1], pos[2]);
    p.rotation.set(rot[0], rot[1], rot[2]);

    const barrel = this.solid(`pencil_${barrelHex}`, barrelHex, 0.38, 0.05, 0.35);
    const cedar = this.solid("pencil_cedar", "#b78c5d", 0.82);
    const lead = this.solid("pencil_graphite", "#222326", 0.34, 0.35);
    const brass = this.solid("pencil_brass", "#8c723c", 0.34, 0.82);
    const pink = this.solid("pencil_eraser", "#b46c64", 0.88);

    const shaftLen = length - 0.04;
    this.add(
      CreateCylinder(
        `${name}_shaft`,
        { diameter: 0.0072, height: shaftLen, tessellation: 6 },
        this.scene,
      ),
      p,
      [0, 0, 0],
      barrel,
    );
    this.add(
      CreateCylinder(
        `${name}_cone`,
        { diameterBottom: 0.0072, diameterTop: 0.0018, height: 0.018, tessellation: 10 },
        this.scene,
      ),
      p,
      [0, shaftLen / 2 + 0.009, 0],
      cedar,
    );
    this.add(
      CreateCylinder(
        `${name}_lead`,
        { diameterBottom: 0.0018, diameterTop: 0.0004, height: 0.0055, tessellation: 8 },
        this.scene,
      ),
      p,
      [0, shaftLen / 2 + 0.0205, 0],
      lead,
    );
    this.add(
      CreateCylinder(
        `${name}_ferrule`,
        { diameter: 0.0076, height: 0.012, tessellation: 12 },
        this.scene,
      ),
      p,
      [0, -shaftLen / 2 - 0.006, 0],
      brass,
    );
    this.add(
      CreateCylinder(
        `${name}_eraser`,
        { diameter: 0.0068, height: 0.008, tessellation: 12 },
        this.scene,
      ),
      p,
      [0, -shaftLen / 2 - 0.015, 0],
      pink,
    );
  }

  /** Creates a wooden artist paintbrush with tapered lacquered handle, metal ferrule & sable bristles. */
  private buildPaintbrush(
    name: string,
    parent: TransformNode,
    pos: [number, number, number],
    rot: [number, number, number],
    handleHex: string,
    length = 0.185,
  ): void {
    const p = new TransformNode(name, this.scene);
    p.parent = parent;
    p.position.set(pos[0], pos[1], pos[2]);
    p.rotation.set(rot[0], rot[1], rot[2]);

    const handle = this.solid(`brush_${handleHex}`, handleHex, 0.36, 0.04, 0.42);
    const ferrule = this.solid("brush_ferrule", "#a8aaac", 0.26, 0.88);
    const bristle = this.solid("brush_bristle", "#251c16", 0.78);
    const inkTip = this.solid("brush_ink_tip", "#14141c", 0.44);

    const hLen = length - 0.044;
    this.add(
      CreateCylinder(
        `${name}_handle`,
        { diameterBottom: 0.0038, diameterTop: 0.0074, height: hLen, tessellation: 10 },
        this.scene,
      ),
      p,
      [0, -0.012, 0],
      handle,
    );
    this.add(
      CreateCylinder(
        `${name}_ferrule`,
        { diameterBottom: 0.0076, diameterTop: 0.0068, height: 0.022, tessellation: 12 },
        this.scene,
      ),
      p,
      [0, hLen / 2 - 0.002, 0],
      ferrule,
    );
    this.add(
      CreateCylinder(
        `${name}_bristle_base`,
        { diameterBottom: 0.0064, diameterTop: 0.004, height: 0.012, tessellation: 10 },
        this.scene,
      ),
      p,
      [0, hLen / 2 + 0.015, 0],
      bristle,
    );
    this.add(
      CreateCylinder(
        `${name}_bristle_tip`,
        { diameterBottom: 0.004, diameterTop: 0.0005, height: 0.012, tessellation: 10 },
        this.scene,
      ),
      p,
      [0, hLen / 2 + 0.027, 0],
      inkTip,
    );
  }

  /** Creates a weathered Pelikan BR 40 classic rubber eraser (muted dusty rubber, never neon). */
  private buildPelikanEraser(name: string, pos: [number, number, number], yaw: number): void {
    const root = this.group(name, pos, yaw);
    const mat = this.brandMat("pelikan_eraser", { roughness: 0.94, tint: "#b8afa2" });
    this.add(
      CreateBox(
        `${name}_body`,
        { width: 0.048, height: 0.01, depth: 0.019, wrap: true },
        this.scene,
      ),
      root,
      [0, 0.005, 0],
      mat,
    );
  }

  /** Creates an iconic miniature hexagonal Tiger Balm Red Ointment glass jar with gold lid. */
  private buildTigerBalmJar(name: string, pos: [number, number, number], yaw: number): void {
    const root = this.group(name, pos, yaw);
    const glass = this.solid("tiger_glass", "#52321b", 0.14, 0.05, 0.8);
    const goldLid = this.solid("tiger_gold_lid", "#b98e35", 0.28, 0.84, 0.35);
    const label = this.brandMat("tiger_balm_label");

    this.add(
      CreateCylinder(
        `${name}_glass`,
        { diameter: 0.028, height: 0.023, tessellation: 6 },
        this.scene,
      ),
      root,
      [0, 0.0115, 0],
      glass,
    );
    this.sleeve(`${name}_label`, 0.0144, 0.0144, 0.0155, 0.0115, root, label, 18);
    this.add(
      CreateCylinder(
        `${name}_lid`,
        { diameter: 0.0285, height: 0.0075, tessellation: 20 },
        this.scene,
      ),
      root,
      [0, 0.0265, 0],
      goldLid,
    );
  }

  // ---------------------------------------------------------------------------
  // Zone 1: Front Studio — Writing Desk & Corner (Screenshot 1)
  // ---------------------------------------------------------------------------

  private buildWritingDeskProps(): void {
    // 1. Hero 202 ink bottle (replaces desk_ink_bottle at (-0.550, 0.780, -1.950))
    this.buildHeroInkBottle("khprop_desk_hero_ink", [-0.55, 0.78, -1.95], -Math.PI * 0.34, false);

    // Pelikan BR 40 eraser & brass sharpener tucked beside the ink bottle
    this.buildPelikanEraser("khprop_desk_eraser", [-0.47, 0.78, -2.01], 0.42);
    const sharpRoot = this.group("khprop_desk_sharpener", [-0.42, 0.78, -1.94], -0.35);
    const sharpBrass = this.solid("sharpener_brass", "#9e8544", 0.32, 0.84);
    const sharpBlade = this.solid("sharpener_blade", "#b8bcc0", 0.22, 0.9);
    this.add(
      CreateBox("sharpener_body", { width: 0.024, height: 0.011, depth: 0.016 }, this.scene),
      sharpRoot,
      [0, 0.0055, 0],
      sharpBrass,
    );
    this.add(
      CreateBox("sharpener_blade", { width: 0.018, height: 0.0014, depth: 0.008 }, this.scene),
      sharpRoot,
      [0, 0.0114, 0.002],
      sharpBlade,
      [0, 0.14, 0],
    );

    // 2. Ceramic Rooster Mug (replaces desk_brush_cup & desk_dip_pen_0..3 at (-0.220, 0.780, -1.920))
    const cupRoot = this.group("khprop_desk_rooster_cup", [-0.22, 0.78, -1.92], -Math.PI * 0.42);
    const creamCeramic = this.pbr("rooster_ceramic", {
      map: "al_porcelain",
      worn: true,
      tint: "#cfc5ae",
      roughness: 0.3,
      relief: 0.45,
      clearCoat: 0.5,
    });
    const darkInterior = this.pbr("rooster_interior", {
      map: "al_porcelain",
      worn: true,
      tint: "#585042",
      roughness: 0.52,
      relief: 0.4,
    });
    const roosterWrap = this.brandMat("rooster_mug");

    // Turned stoneware mug with recessed foot ring and thick glazed lip (prevents harsh white glow)
    this.lathe(
      "desk_rooster_cup_body",
      [
        [0.0, 0.002],
        [0.025, 0.0],
        [0.029, 0.007],
        [0.0345, 0.082],
        [0.0365, 0.088],
        [0.0345, 0.091],
        [0.031, 0.088],
        [0.028, 0.015],
        [0.0, 0.014],
      ],
      cupRoot,
      creamCeramic,
      28,
    );
    this.sleeve("desk_rooster_cup_art", 0.0308, 0.0349, 0.068, 0.045, cupRoot, roosterWrap, 28);
    // Shaded recessed bottom inside cup so rim looks convincingly hollow
    this.add(
      CreateDisc("desk_rooster_cup_inner", { radius: 0.0285, tessellation: 20 }, this.scene),
      cupRoot,
      [0, 0.024, 0],
      darkInterior,
      [Math.PI / 2, 0, 0],
    );

    // 6 detailed artist tools leaning organically inside the mug
    this.buildPaintbrush(
      "desk_brush_0",
      cupRoot,
      [-0.012, 0.102, 0.008],
      [0.16, 0.3, 0.14],
      "#5c2418",
      0.19,
    );
    this.buildPaintbrush(
      "desk_brush_1",
      cupRoot,
      [0.013, 0.098, -0.009],
      [-0.14, 1.1, -0.15],
      "#233c2e",
      0.175,
    );
    this.buildPencil(
      "desk_pencil_staedtler",
      cupRoot,
      [-0.004, 0.096, -0.011],
      [-0.17, 0.4, 0.08],
      "#214b82",
      0.17,
    );
    this.buildPencil(
      "desk_pencil_yellow",
      cupRoot,
      [0.011, 0.094, 0.011],
      [0.15, -0.5, -0.12],
      "#c79a26",
      0.165,
    );

    // Dip pen with split steel calligraphy nib
    const dipRoot = new TransformNode("desk_calligraphy_pen", this.scene);
    dipRoot.parent = cupRoot;
    dipRoot.position.set(0.002, 0.104, 0.0);
    dipRoot.rotation.set(0.08, 0.8, -0.14);
    const rosewood = this.solid("dip_rosewood", "#472017", 0.34, 0.04, 0.45);
    const steelNib = this.solid("dip_steel", "#b6bac0", 0.24, 0.9);
    this.add(
      CreateCylinder(
        "dip_pen_handle",
        { diameterBottom: 0.004, diameterTop: 0.0084, height: 0.145, tessellation: 12 },
        this.scene,
      ),
      dipRoot,
      [0, -0.012, 0],
      rosewood,
    );
    this.add(
      CreateCylinder(
        "dip_pen_nib",
        { diameterBottom: 0.0055, diameterTop: 0.0005, height: 0.028, tessellation: 10 },
        this.scene,
      ),
      dipRoot,
      [0, 0.072, 0],
      steelNib,
      undefined,
      [1.0, 1.0, 0.38],
    );

    // Vintage blue ballpoint pen with pocket clip
    const ballRoot = new TransformNode("desk_ballpoint_pen", this.scene);
    ballRoot.parent = cupRoot;
    ballRoot.position.set(-0.013, 0.088, -0.006);
    ballRoot.rotation.set(-0.12, -0.4, 0.18);
    const penBlue = this.solid("ballpoint_blue", "#25467c", 0.28, 0.05, 0.48);
    const penCream = this.solid("ballpoint_cream", "#d5ccb6", 0.34, 0.02, 0.32);
    this.add(
      CreateCylinder(
        "ballpoint_barrel",
        { diameter: 0.0076, height: 0.128, tessellation: 6 },
        this.scene,
      ),
      ballRoot,
      [0, 0, 0],
      penCream,
    );
    this.add(
      CreateCylinder(
        "ballpoint_cap",
        { diameter: 0.0086, height: 0.036, tessellation: 10 },
        this.scene,
      ),
      ballRoot,
      [0, 0.052, 0],
      penBlue,
    );
    this.add(
      CreateBox("ballpoint_clip", { width: 0.0018, height: 0.028, depth: 0.0032 }, this.scene),
      ballRoot,
      [0.005, 0.044, 0],
      penBlue,
    );

    // 3. Beveled 30cm Wooden Metric Ruler (replaces desk_ruler at (-0.405, 0.786, -3.093))
    const rulerRoot = this.group("khprop_desk_ruler", [-0.405, 0.786, -3.093], 0.14);
    const rulerWood = this.solid("ruler_wood_side", "#8b6334", 0.62);
    const rulerTopMat = this.texMat(
      "ruler_metric_top",
      this.brands.rulerMetric(),
      0.54,
      0.02,
      0.18,
    );
    const brassEdge = this.solid("ruler_brass_inlay", "#a58842", 0.3, 0.86);
    this.add(
      CreateBox("desk_ruler_base", { width: 0.312, height: 0.0044, depth: 0.029 }, this.scene),
      rulerRoot,
      [0, 0.0022, 0],
      rulerWood,
    );
    this.add(
      CreatePlane("desk_ruler_scale", { width: 0.308, height: 0.027 }, this.scene),
      rulerRoot,
      [0, 0.0046, 0],
      rulerTopMat,
      [Math.PI / 2, 0, 0],
    );
    this.add(
      CreateBox(
        "desk_ruler_brass_edge",
        { width: 0.312, height: 0.0022, depth: 0.0026 },
        this.scene,
      ),
      rulerRoot,
      [0, 0.0034, 0.0145],
      brassEdge,
    );

    // 4. Aged Cambodia Post Airmail Envelopes (replaces desk_envelope_0..3 at (-0.240, 0.786, -2.826))
    const envBase = this.group("khprop_desk_envelopes", [-0.24, 0.786, -2.826], -0.08);
    const envPaper = this.solid("env_paper_edge", "#c4b491", 0.92);
    const stampMat = this.brandMat("cambodia_stamp");
    for (let k = 0; k < 4; k++) {
      const eNode = new TransformNode(`desk_env_${k}`, this.scene);
      eNode.parent = envBase;
      eNode.position.set((k - 1.5) * 0.004, 0.001 + k * 0.0024, (k - 1.5) * 0.005);
      eNode.rotation.y = (k - 1.5) * 0.055;
      this.add(
        CreateBox(`desk_env_body_${k}`, { width: 0.128, height: 0.0019, depth: 0.086 }, this.scene),
        eNode,
        [0, 0, 0],
        envPaper,
      );
      if (k === 3) {
        const frontMat = this.texMat(`airmail_env_${k}`, this.brands.airmailEnvelope(0), 0.88);
        this.add(
          CreatePlane("desk_env_top_front", { width: 0.126, height: 0.084 }, this.scene),
          eNode,
          [0, 0.00115, 0],
          frontMat,
          [Math.PI / 2, Math.PI / 2, 0],
        );
        // Real weathered Cambodia Post stamp mesh on top-right corner
        this.add(
          CreatePlane("desk_env_cambodia_stamp", { width: 0.024, height: 0.018 }, this.scene),
          eNode,
          [0.026, 0.0014, -0.044],
          stampMat,
          [Math.PI / 2, Math.PI / 2, 0],
        );
      }
    }
  }

  /** Replaces 6 low-poly solid paper cylinders in wicker_basket_01 with textured spiral-ended drawing rolls. */
  private buildWickerBasketPaperRolls(): void {
    const basketRoot = this.group("khprop_paper_rolls", [-0.35, 0.04, -1.45], 0);
    const spiralMat = this.texMat("paper_spiral_end", this.brands.paperSpiralEnd(), 0.9);
    const twineMat = this.pbr("roll_twine", {
      map: "vd_rope",
      worn: true,
      tint: "#987650",
      roughness: 0.94,
      relief: 0.95,
    });
    const tones = ["#c8bea4", "#baae92", "#cec3aa", "#beb296", "#c6baa0", "#b3a78c"];

    const configs: readonly {
      dx: number;
      dz: number;
      h: number;
      r: number;
      rx: number;
      rz: number;
      tied: boolean;
    }[] = [
      { dx: -0.052, dz: -0.028, h: 0.78, r: 0.023, rx: 0.08, rz: -0.09, tied: true },
      { dx: 0.048, dz: -0.036, h: 0.83, r: 0.025, rx: 0.11, rz: 0.08, tied: false },
      { dx: -0.028, dz: 0.046, h: 0.67, r: 0.021, rx: -0.1, rz: -0.07, tied: false },
      { dx: 0.056, dz: 0.034, h: 0.74, r: 0.022, rx: -0.08, rz: 0.11, tied: true },
      { dx: -0.006, dz: -0.004, h: 0.86, r: 0.026, rx: 0.04, rz: -0.03, tied: false },
      { dx: 0.018, dz: 0.052, h: 0.63, r: 0.019, rx: -0.12, rz: 0.04, tied: false },
    ];

    configs.forEach((cfg, i) => {
      const rNode = new TransformNode(`khprop_roll_${i}`, this.scene);
      rNode.parent = basketRoot;
      rNode.position.set(cfg.dx, 0, cfg.dz);
      rNode.rotation.set(cfg.rx, i * 0.9, cfg.rz);

      const paperMat = this.pbr(`roll_paper_${i}`, {
        map: "vd_card",
        worn: true,
        tint: tones[i],
        roughness: 0.93,
        relief: 0.65,
        scale: 2,
      });
      // Smooth 24-sided outer cylinder
      this.add(
        CreateCylinder(
          `khprop_roll_tube_${i}`,
          { diameter: cfg.r * 2, height: cfg.h, tessellation: 24, hasRings: false },
          this.scene,
        ),
        rNode,
        [0, cfg.h / 2, 0],
        paperMat,
      );
      // Subtle overlapping outer sheet seam ridge running down the roll
      this.add(
        CreateBox(
          `khprop_roll_seam_${i}`,
          { width: 0.0014, height: cfg.h - 0.006, depth: 0.0024 },
          this.scene,
        ),
        rNode,
        [cfg.r, cfg.h / 2, 0],
        this.solid(`roll_seam_${i}`, "#9d9179", 0.94),
      );
      // Concentric spiral coiled-paper top end cap
      this.add(
        CreateDisc(
          `khprop_roll_spiral_${i}`,
          { radius: cfg.r * 0.98, tessellation: 24 },
          this.scene,
        ),
        rNode,
        [0, cfg.h + 0.0006, 0],
        spiralMat,
        [Math.PI / 2, 0, 0],
      );
      // Cotton twine tie band around selected rolls
      if (cfg.tied) {
        this.add(
          CreateCylinder(
            `khprop_roll_tie_${i}`,
            { diameter: cfg.r * 2 + 0.0022, height: 0.007, tessellation: 24 },
            this.scene,
          ),
          rNode,
          [0, cfg.h * 0.56, 0],
          twineMat,
        );
      }
    });
  }

  // ---------------------------------------------------------------------------
  // Zone 2: Drafting Table, Floor Newspapers, Tea Table, Lamp Stand
  // ---------------------------------------------------------------------------

  private buildDraftingTableProps(): void {
    // 1. Open Hero 202 ink bottle on drafting ledge (replaces ink_jar at (-3.450, 0.858, -1.130))
    this.buildHeroInkBottle("khprop_draft_hero_ink", [-3.45, 0.858, -1.13], Math.PI * 0.95, true);

    // 2. Reused Nescafé Classic translucent glass rinse jar with dark murky inky water & brush
    const jarRoot = this.group("khprop_draft_nescafe_jar", [-2.58, 0.858, -1.13], Math.PI * 0.94);
    const clearGlass = this.solid("nescafe_glass", "#7e8d86", 0.07, 0.02, 0.95, 0.24);
    clearGlass.useRadianceOverAlpha = true;
    clearGlass.useSpecularOverAlpha = true;
    const murkyWater = this.solid("nescafe_rinse_water", "#111920", 0.08, 0.02, 0.9, 0.78);
    const nescafeLabel = this.brandMat("nescafe_label", { tint: "#d6cfc2" });

    // Sculpted Nescafé glass coffee jar silhouette
    this.lathe(
      "draft_nescafe_glass",
      [
        [0.0, 0.0],
        [0.034, 0.0],
        [0.038, 0.008],
        [0.039, 0.078],
        [0.035, 0.09],
        [0.032, 0.098],
        [0.034, 0.102],
        [0.0305, 0.103],
        [0.0305, 0.008],
        [0.0, 0.008],
      ],
      jarRoot,
      clearGlass,
      24,
    );
    // Murky blue-black rinse water filling ~65% of the jar
    this.add(
      CreateCylinder(
        "draft_nescafe_water",
        { diameter: 0.071, height: 0.062, tessellation: 20 },
        this.scene,
      ),
      jarRoot,
      [0, 0.039, 0],
      murkyWater,
    );
    // Weathered Nescafé Classic label sleeve wrapped around the outside
    this.sleeve("draft_nescafe_label", 0.0395, 0.0395, 0.056, 0.046, jarRoot, nescafeLabel, 24);
    // Resting wash brush soaking inside the rinse jar
    this.buildPaintbrush(
      "draft_rinse_brush",
      jarRoot,
      [0.008, 0.095, 0.004],
      [0.14, 0.2, -0.22],
      "#634124",
      0.18,
    );

    // 3. Detailed drafting pencil & Pelikan BR 40 eraser (replaces drafting_pencil)
    const pencilRoot = this.group("khprop_draft_pencil", [-3.165, 0.8618, -1.132], 0.12);
    this.buildPencil(
      "draft_hex_pencil",
      pencilRoot,
      [0, 0, 0],
      [0, 0, Math.PI / 2],
      "#1f5a3f",
      0.17,
    );
    this.buildPelikanEraser("khprop_draft_eraser", [-2.97, 0.858, -1.132], -0.22);
  }

  /** Replaces plain newspaper_0..6 stack with real Rasmei Kampuchea & Koh Santepheap Cambodian papers. */
  private buildNewspaperStack(): void {
    const stackRoot = this.group("khprop_newspapers", [-4.175, 0.0, -1.325], -Math.PI * 0.36);
    const pageEdge = this.solid("newsprint_edge", "#b5a687", 0.95);
    const rasmeiMat = this.brandMat("rasmei_newspaper");
    const kohMat = this.brandMat("koh_newspaper");

    const offsets: readonly [number, number, number][] = [
      [-0.006, 0.005, -0.09],
      [0.004, -0.008, 0.06],
      [-0.002, 0.004, -0.04],
      [0.008, -0.002, 0.11],
      [-0.005, 0.006, -0.07],
      [0.012, 0.009, 0.14],
      [0.0, 0.0, -0.03],
    ];
    offsets.forEach(([dx, dz, rotY], k) => {
      const y = 0.002 + k * 0.0042;
      const nNode = new TransformNode(`khprop_news_${k}`, this.scene);
      nNode.parent = stackRoot;
      nNode.position.set(dx, y, dz);
      nNode.rotation.y = rotY;
      this.add(
        CreateBox(
          `khprop_news_body_${k}`,
          { width: 0.265, height: 0.0036, depth: 0.355 },
          this.scene,
        ),
        nNode,
        [0, 0, 0],
        pageEdge,
      );
      if (k === 5 || k === 6) {
        this.add(
          CreatePlane(`khprop_news_front_${k}`, { width: 0.261, height: 0.351 }, this.scene),
          nNode,
          [0, 0.002, 0],
          k === 6 ? rasmeiMat : kohMat,
          [Math.PI / 2, Math.PI, 0],
        );
      }
    });
  }

  /**
   * Replaces the plain celadon teapot & cups on the lacquer tea tray with the Village shop's
   * detailed cobalt-and-white hand-thrown porcelain teapot (with cane-bound bail handle) and
   * matching teacups, and places the Sunflower Brand Jasmine Tea tin beside the tray.
   */
  private buildTeaTableProps(): void {
    const teaMats = createPorcelainTeaMaterials(this.scene, "M_studio_tea_set", 8);
    const trayY = 0.512;
    const teaSet = buildPorcelainTeaSetMeshes(this.scene, "khprop_porcelain_tea", teaMats, {
      potAt: new Vector3(-3.45, trayY, -2.8),
      potHeading: Math.PI - 0.18,
      potScale: 0.96,
      seed: 1.7,
      cups: [
        { at: new Vector3(-3.58, trayY, -2.72), filled: true, scale: 0.92 },
        { at: new Vector3(-3.64, trayY, -2.83), filled: false, scale: 0.92 },
        { at: new Vector3(-3.64, trayY, -2.73), filled: false, scale: 0.92 },
        { at: new Vector3(-3.55, trayY, -2.85), filled: false, scale: 0.92 },
      ],
    });
    for (const m of teaSet) {
      m.parent = this.root;
      this.staticMeshes.push(m);
    }

    // Sunflower Brand Jasmine Tea yellow metal caddy on free spot of Chinese tea table (-3.98, 0.500, -2.74)
    const tinRoot = this.group("khprop_jasmine_tea_tin", [-3.98, 0.5, -2.74], Math.PI * 0.42);
    const goldTin = this.solid("jasmine_gold_tin", "#c28c1e", 0.32, 0.68, 0.35);
    const rawRim = this.solid("jasmine_rim", "#a89d84", 0.3, 0.82);
    const teaWrap = this.brandMat("jasmine_tea_tin");

    this.add(
      CreateCylinder(
        "jasmine_body",
        { diameter: 0.078, height: 0.112, tessellation: 28 },
        this.scene,
      ),
      tinRoot,
      [0, 0.056, 0],
      goldTin,
    );
    this.sleeve("jasmine_label", 0.0394, 0.0394, 0.104, 0.056, tinRoot, teaWrap, 28);
    // Rolled bottom & top tin rims + stepped friction-fit lid
    this.add(
      CreateCylinder(
        "jasmine_rim_bot",
        { diameter: 0.081, height: 0.004, tessellation: 28 },
        this.scene,
      ),
      tinRoot,
      [0, 0.002, 0],
      rawRim,
    );
    this.add(
      CreateCylinder(
        "jasmine_lid",
        { diameter: 0.082, height: 0.015, tessellation: 28 },
        this.scene,
      ),
      tinRoot,
      [0, 0.114, 0],
      goldTin,
    );
    this.add(
      CreateCylinder(
        "jasmine_lid_knob",
        { diameter: 0.052, height: 0.004, tessellation: 24 },
        this.scene,
      ),
      tinRoot,
      [0, 0.123, 0],
      goldTin,
    );
  }

  /** Adds a weathered Baygon mosquito coil box + dark compressed-herb coil on tarnished tin saucer. */
  private buildLampStandProps(): void {
    const shelfRoot = this.group("khprop_mosquito_coil_set", [-2.05, 0.27, -0.77], Math.PI * 0.92);
    const coilBoxMat = this.brandMat("mosquito_coil_box", { tint: "#c8c4bc" });
    const coilSide = this.pbr("coil_box_side", {
      map: "vd_card",
      worn: true,
      tint: "#164b2e",
      roughness: 0.78,
      relief: 0.65,
    });

    // Baygon mosquito coil cardboard box (0.126 x 0.044 x 0.126)
    this.add(
      CreateBox("mosquito_coil_body", { width: 0.126, height: 0.042, depth: 0.126 }, this.scene),
      shelfRoot,
      [-0.04, 0.021, 0],
      coilSide,
    );
    this.add(
      CreatePlane("mosquito_coil_top", { width: 0.124, height: 0.124 }, this.scene),
      shelfRoot,
      [-0.04, 0.0425, 0],
      coilBoxMat,
      [Math.PI / 2, 0, 0],
    );

    // Muted dark-herb spiral mosquito coil resting on tarnished stamped tin saucer beside the box
    const spiralRoot = new TransformNode("mosquito_spiral_holder", this.scene);
    spiralRoot.parent = shelfRoot;
    spiralRoot.position.set(0.085, 0, 0.02);
    const tinHolder = this.pbr("coil_tin_holder", {
      map: "vd_tin",
      worn: true,
      tint: "#8c8b84",
      roughness: 0.46,
      metallic: 0.78,
      relief: 0.7,
    });
    const coilPaste = this.pbr("coil_herb_paste", {
      map: "al_ash",
      tint: "#34442e",
      roughness: 0.95,
      relief: 0.9,
    });
    const ashTip = this.pbr("coil_ash_tip", {
      map: "al_ash",
      tint: "#989288",
      roughness: 0.98,
      relief: 0.85,
    });
    // Dish-shaped stamped tin ash saucer with rolled rim
    this.lathe(
      "coil_saucer",
      [
        [0.0, 0.0],
        [0.042, 0.0],
        [0.049, 0.0065],
        [0.048, 0.008],
        [0.04, 0.002],
        [0.0, 0.002],
      ],
      spiralRoot,
      tinHolder,
      28,
    );
    this.add(
      CreateCylinder("coil_pin", { diameter: 0.0036, height: 0.018, tessellation: 8 }, this.scene),
      spiralRoot,
      [0, 0.01, 0],
      tinHolder,
    );
    const path: Vector3[] = [];
    const turns = 3.1;
    const steps = 64;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = t * turns * Math.PI * 2;
      const r = 0.006 + t * 0.036;
      path.push(new Vector3(Math.cos(a) * r, 0.019, Math.sin(a) * r));
    }
    this.add(
      CreateTube("mosquito_spiral_tube", { path, radius: 0.0024, tessellation: 6 }, this.scene),
      spiralRoot,
      [0, 0, 0],
      coilPaste,
      undefined,
      [1, 0.58, 1],
    );
    const tip = path[path.length - 1];
    this.add(
      CreateSphere("mosquito_coil_ash", { diameter: 0.0052, segments: 8 }, this.scene),
      spiralRoot,
      [tip.x, tip.y * 0.58, tip.z],
      ashTip,
    );
  }

  // ---------------------------------------------------------------------------
  // Zone 3: Rear Bathroom (Screenshots 2 & 3)
  // ---------------------------------------------------------------------------

  private buildBathSinkShelfProps(): void {
    // 1. Sculpted oval glazed porcelain soap dish + carved LUX soap bar at (-1.540, 1.068, -16.675)
    const soapRoot = this.group("khprop_bath_soap_set", [-1.54, 1.068, -16.675], 0);
    const porcelain = this.pbr("bath_porcelain_dish", {
      map: "al_porcelain",
      worn: true,
      tint: "#d8d2c2",
      roughness: 0.28,
      relief: 0.45,
      clearCoat: 0.62,
    });
    const soapBase = this.pbr("lux_soap_body", {
      map: "st_soap_ivory",
      worn: true,
      tint: "#d8d0bc",
      roughness: 0.56,
      relief: 0.75,
      clearCoat: 0.12,
    });
    const luxTop = this.brandMat("lux_soap", { roughness: 0.54, clearCoat: 0.12, tint: "#dbd4c4" });

    // Sculpted concave oval vintage French porcelain dish (turned lathe scaled oval, zero flat boxes)
    this.lathe(
      "bath_dish_oval",
      [
        [0.0, 0.002],
        [0.034, 0.0],
        [0.044, 0.004],
        [0.048, 0.011],
        [0.049, 0.0145],
        [0.045, 0.015],
        [0.041, 0.011],
        [0.032, 0.0065],
        [0.0, 0.0055],
      ],
      soapRoot,
      porcelain,
      32,
      [0, 0, 0],
      [1.32, 1.0, 0.84],
    );
    // Subtle molded inner draining ridges
    for (let i = -2; i <= 2; i++) {
      this.add(
        CreateCylinder(
          `bath_dish_rib_${i}`,
          { diameter: 0.0032, height: 0.048, tessellation: 8 },
          this.scene,
        ),
        soapRoot,
        [i * 0.015, 0.0072, 0],
        porcelain,
        [Math.PI / 2, 0, 0],
      );
    }
    // Contoured rounded LUX soap bar resting organically on the draining ribs
    const barNode = new TransformNode("bath_lux_bar", this.scene);
    barNode.parent = soapRoot;
    barNode.position.set(0, 0.02, 0);
    barNode.rotation.y = 0.08;
    this.add(
      CreateSphere(
        "bath_lux_pillow",
        { diameterX: 0.084, diameterY: 0.024, diameterZ: 0.052, segments: 22 },
        this.scene,
      ),
      barNode,
      [0, 0, 0],
      soapBase,
    );
    this.add(
      CreateDisc("bath_lux_stamp", { radius: 0.032, tessellation: 20 }, this.scene),
      barNode,
      [0, 0.0118, 0],
      luxTop,
      [Math.PI / 2, 0, 0],
      [1.14, 0.68, 1],
    );

    // 2. Vintage enamel tumbler + 2 contoured toothbrushes + Colgate red toothpaste tube
    const cupRoot = this.group("khprop_bath_tumbler_set", [-1.68, 1.068, -16.672], 0);
    const enamel = this.pbr("bath_enamel_cream", {
      map: "al_porcelain",
      worn: true,
      tint: "#d2cbb8",
      roughness: 0.3,
      relief: 0.45,
      clearCoat: 0.58,
    });
    const enamelRim = this.pbr("bath_enamel_navy", {
      map: "vd_enamel",
      worn: true,
      tint: "#203652",
      roughness: 0.32,
      relief: 0.5,
      clearCoat: 0.54,
    });
    const cupInside = this.pbr("bath_cup_shadow", {
      map: "al_porcelain",
      worn: true,
      tint: "#58544b",
      roughness: 0.52,
      relief: 0.4,
    });

    this.lathe(
      "bath_enamel_cup",
      [
        [0.0, 0.002],
        [0.024, 0.0],
        [0.026, 0.007],
        [0.0325, 0.086],
        [0.0345, 0.092],
        [0.032, 0.094],
        [0.0295, 0.088],
        [0.024, 0.012],
        [0.0, 0.012],
      ],
      cupRoot,
      enamel,
      28,
    );
    // Classic navy-blue enamel rim band
    this.sleeve("bath_cup_navy_rim", 0.0324, 0.0344, 0.009, 0.088, cupRoot, enamelRim, 28);
    this.add(
      CreateDisc("bath_cup_inner_base", { radius: 0.025, tessellation: 20 }, this.scene),
      cupRoot,
      [0, 0.022, 0],
      cupInside,
      [Math.PI / 2, 0, 0],
    );

    // 2 detailed toothbrushes (crimson & sea-green handles, narrowed necks, multi-row white bristles)
    this.buildToothbrush(
      "bath_tb_0",
      cupRoot,
      [-0.011, 0.092, -0.005],
      [0.11, 0.35, 0.16],
      "#9e2929",
    );
    this.buildToothbrush(
      "bath_tb_1",
      cupRoot,
      [0.009, 0.09, -0.008],
      [0.09, -0.5, -0.13],
      "#246e66",
    );

    // Colgate Great Regular Flavor red toothpaste tube standing inside the tumbler facing +Z!
    const pasteNode = new TransformNode("bath_colgate_tube", this.scene);
    pasteNode.parent = cupRoot;
    pasteNode.position.set(0.004, 0.094, 0.008);
    pasteNode.rotation.set(0.14, 0.06, -0.12);
    const colgateMat = this.brandMat("colgate_tube");
    const whiteCap = this.solid("colgate_white_cap", "#d6d4cc", 0.34, 0.02, 0.35);
    const redCrimp = this.solid("colgate_red_crimp", "#a81d22", 0.42);
    const tubeBody = CreateBox(
      "colgate_tube_body",
      { width: 0.032, height: 0.096, depth: 0.016, wrap: true },
      this.scene,
    );
    // Rotate UVs 90 deg CW so the red "Colgate" logo sits clearly at the upper visible half of the tube
    const uvData = tubeBody.getVerticesData("uv");
    if (uvData) {
      for (let i = 0; i < uvData.length; i += 2) {
        const u = uvData[i];
        const v = uvData[i + 1];
        uvData[i] = 1 - v;
        uvData[i + 1] = u;
      }
      tubeBody.setVerticesData("uv", uvData);
    }
    this.add(tubeBody, pasteNode, [0, 0.006, 0], colgateMat);
    // Flattened crimped metal/laminate tail at top of inverted tube
    this.add(
      CreateBox("colgate_tail_crimp", { width: 0.036, height: 0.01, depth: 0.0035 }, this.scene),
      pasteNode,
      [0, 0.058, 0],
      redCrimp,
    );
    // White threaded shoulder & screw cap at bottom (inside cup)
    this.add(
      CreateCylinder(
        "colgate_shoulder",
        { diameterBottom: 0.013, diameterTop: 0.022, height: 0.01, tessellation: 14 },
        this.scene,
      ),
      pasteNode,
      [0, -0.046, 0],
      whiteCap,
    );
    this.add(
      CreateCylinder(
        "colgate_cap",
        { diameter: 0.013, height: 0.013, tessellation: 14 },
        this.scene,
      ),
      pasteNode,
      [0, -0.056, 0],
      whiteCap,
    );

    // 3. Carved hardwood / horn dressing comb replacing flat black bath_comb at (-1.762, 1.068, -16.648)
    const combRoot = this.group("khprop_bath_comb", [-1.762, 1.068, -16.648], 0.18);
    const combMat = this.pbr("bath_comb_wood", {
      map: "comb_wood",
      tint: "#7a5338",
      roughness: 0.42,
      relief: 0.85,
      clearCoat: 0.32,
    });
    // Rounded ergonomic arched spine
    this.add(
      CreateCylinder(
        "comb_spine",
        { diameter: 0.0085, height: 0.118, tessellation: 14 },
        this.scene,
      ),
      combRoot,
      [0, 0.0022, -0.012],
      combMat,
      [0, 0, Math.PI / 2],
      [0.48, 1.0, 1.0],
    );
    // Tapered fine teeth on left half + coarse teeth on right half
    for (let i = 0; i < 12; i++) {
      this.add(
        CreateCylinder(
          `comb_fine_${i}`,
          { diameterBottom: 0.0011, diameterTop: 0.002, height: 0.022, tessellation: 6 },
          this.scene,
        ),
        combRoot,
        [-0.052 + i * 0.0045, 0.0014, 0.002],
        combMat,
        [Math.PI / 2, 0, 0],
      );
    }
    for (let i = 0; i < 8; i++) {
      this.add(
        CreateCylinder(
          `comb_coarse_${i}`,
          { diameterBottom: 0.0014, diameterTop: 0.0026, height: 0.022, tessellation: 6 },
          this.scene,
        ),
        combRoot,
        [0.006 + i * 0.007, 0.0015, 0.002],
        combMat,
        [Math.PI / 2, 0, 0],
      );
    }

    // Miniature Tiger Balm Red Ointment hexagonal jar tucked cleanly behind comb at (-1.758, 1.068, -16.698)
    this.buildTigerBalmJar("khprop_bath_tiger_balm", [-1.758, 1.068, -16.698], 0.12);

    // 4. Sculpted Dettol Antiseptic Liquid amber bottle replacing bath_amber_bottle at (-1.820, 1.068, -16.675)
    const dettolRoot = this.group("khprop_bath_dettol", [-1.82, 1.068, -16.675], 0.08);
    const amberGlass = this.solid("dettol_amber_glass", "#4a2007", 0.09, 0.03, 0.92);
    const dettolCap = this.pbr("dettol_cap", {
      map: "vd_plastic",
      worn: true,
      tint: "#beb9ab",
      roughness: 0.42,
      relief: 0.45,
      clearCoat: 0.25,
    });
    const dettolLabel = this.brandMat("dettol_label", { tint: "#d8d2c6" });

    this.lathe(
      "bath_dettol_body",
      [
        [0.0, 0.0],
        [0.02, 0.0],
        [0.024, 0.008],
        [0.024, 0.086],
        [0.021, 0.102],
        [0.011, 0.114],
        [0.011, 0.124],
        [0.0, 0.124],
      ],
      dettolRoot,
      amberGlass,
      24,
      [0, 0, 0],
      [1.06, 1.0, 0.82],
    );
    this.sleeve(
      "bath_dettol_label",
      0.0244,
      0.0244,
      0.068,
      0.048,
      dettolRoot,
      dettolLabel,
      24,
      0,
      [1.06, 1.0, 0.82],
    );
    this.add(
      CreateCylinder(
        "bath_dettol_cap",
        { diameter: 0.024, height: 0.02, tessellation: 20 },
        this.scene,
      ),
      dettolRoot,
      [0, 0.132, 0],
      dettolCap,
    );

    // 5. Sculpted Eagle Brand Medicated Oil deep emerald glass bottle replacing bath_green_bottle
    const eagleRoot = this.group("khprop_bath_eagle_oil", [-1.895, 1.068, -16.668], 0.04);
    const emeraldGlass = this.solid("eagle_emerald_glass", "#0a3b1e", 0.08, 0.03, 0.94);
    const eagleCap = this.pbr("eagle_cap", {
      map: "vd_plastic",
      worn: true,
      tint: "#c2bdb0",
      roughness: 0.42,
      relief: 0.45,
      clearCoat: 0.25,
    });
    const eagleLabel = this.brandMat("eagle_oil_label", { tint: "#d8d3c8" });

    this.lathe(
      "bath_eagle_body",
      [
        [0.0, 0.0],
        [0.022, 0.0],
        [0.025, 0.008],
        [0.025, 0.072],
        [0.02, 0.086],
        [0.0105, 0.095],
        [0.0105, 0.104],
        [0.0, 0.104],
      ],
      eagleRoot,
      emeraldGlass,
      24,
      [0, 0, 0],
      [1.08, 1.0, 0.78],
    );
    this.sleeve(
      "bath_eagle_label",
      0.0254,
      0.0254,
      0.056,
      0.041,
      eagleRoot,
      eagleLabel,
      24,
      0,
      [1.08, 1.0, 0.78],
    );
    this.add(
      CreateCylinder(
        "bath_eagle_cap",
        { diameter: 0.021, height: 0.017, tessellation: 18 },
        this.scene,
      ),
      eagleRoot,
      [0, 0.111, 0],
      eagleCap,
    );

    // 6. Chrome Double-Edge Safety Razor + Super Gillette Blue Blades tuck box replacing bath_razor
    const razorRoot = this.group("khprop_bath_razor", [-1.958, 1.068, -16.644], 0.38);
    const chrome = this.solid("razor_chrome", "#b8bcc0", 0.22, 0.92, 0.35);
    const knurl = this.solid("razor_knurl", "#8d9298", 0.38, 0.88);
    const bladeSteel = this.solid("razor_blade", "#cfd4d8", 0.18, 0.94);

    // Handle lying flat on shelf
    this.add(
      CreateCylinder(
        "razor_handle",
        { diameter: 0.0095, height: 0.078, tessellation: 16 },
        this.scene,
      ),
      razorRoot,
      [-0.008, 0.006, 0],
      knurl,
      [0, 0, Math.PI / 2],
    );
    for (const dx of [-0.044, 0.026]) {
      this.add(
        CreateCylinder(
          `razor_ring_${dx}`,
          { diameter: 0.0112, height: 0.006, tessellation: 16 },
          this.scene,
        ),
        razorRoot,
        [dx, 0.006, 0],
        chrome,
        [0, 0, Math.PI / 2],
      );
    }
    // Curved double-edge razor head + safety comb guard + steel blade edge
    this.add(
      CreateBox("razor_head_cap", { width: 0.018, height: 0.007, depth: 0.039 }, this.scene),
      razorRoot,
      [0.034, 0.008, 0],
      chrome,
    );
    this.add(
      CreateBox("razor_blade_peeking", { width: 0.021, height: 0.0012, depth: 0.037 }, this.scene),
      razorRoot,
      [0.034, 0.0058, 0],
      bladeSteel,
    );

    // Super Gillette Blue Blades tuck box behind the safety razor
    const gilletteRoot = this.group("khprop_bath_gillette_box", [-1.96, 1.068, -16.695], -0.06);
    const gilletteMat = this.brandMat("gillette_blades");
    const gilletteEdge = this.solid("gillette_edge", "#275378", 0.62);
    this.add(
      CreateBox("gillette_tuck_body", { width: 0.048, height: 0.011, depth: 0.028 }, this.scene),
      gilletteRoot,
      [0, 0.0055, 0],
      gilletteEdge,
    );
    this.add(
      CreatePlane("gillette_tuck_top", { width: 0.046, height: 0.026 }, this.scene),
      gilletteRoot,
      [0, 0.0113, 0],
      gilletteMat,
      [Math.PI / 2, 0, 0],
    );
  }

  /** Builds a sculpted contoured vintage celluloid toothbrush with rounded grip & textured bristle tufts. */
  private buildToothbrush(
    name: string,
    parent: TransformNode,
    pos: [number, number, number],
    rot: [number, number, number],
    handleHex: string,
  ): void {
    const tb = new TransformNode(name, this.scene);
    tb.parent = parent;
    tb.position.set(pos[0], pos[1], pos[2]);
    tb.rotation.set(rot[0], rot[1], rot[2]);

    const plastic = this.pbr(`tb_${handleHex}`, {
      map: "vd_plastic",
      worn: true,
      tint: handleHex,
      roughness: 0.32,
      relief: 0.35,
      clearCoat: 0.48,
    });
    const bristle = this.pbr("tb_bristles", {
      map: "vd_husk",
      worn: true,
      tint: "#d6d0c0",
      roughness: 0.9,
      relief: 0.75,
    });

    // Sculpted lathed & flattened vintage celluloid handle -> slender neck -> rounded head
    this.lathe(
      `${name}_handle_sculpt`,
      [
        [0.0, -0.078],
        [0.0038, -0.075],
        [0.0052, -0.048],
        [0.0046, 0.008],
        [0.0028, 0.026],
        [0.0029, 0.044],
        [0.0052, 0.052],
        [0.0052, 0.068],
        [0.0032, 0.074],
        [0.0, 0.075],
      ],
      tb,
      plastic,
      14,
      [0, 0, 0],
      [1.0, 1.0, 0.56],
    );
    // 5 rows × 2 columns of tapered organic bristle tufts
    for (let row = 0; row < 5; row++) {
      for (const col of [-0.0022, 0.0022]) {
        this.add(
          CreateCylinder(
            `${name}_tuft_${row}_${col}`,
            { diameterBottom: 0.0028, diameterTop: 0.0034, height: 0.0084, tessellation: 8 },
            this.scene,
          ),
          tb,
          [col, 0.05 + row * 0.0046, 0.0058],
          bristle,
          [Math.PI / 2, 0, 0],
        );
      }
    }
  }

  /** East bathroom ledge (Screenshot 3): Agnesia Antiseptic Red Powder + Cussons Imperial Leather wrapped soap. */
  private buildBathEastLedgeProps(): void {
    // 1. Agnesia Antiseptic Hygiene Care Powder (replaces bath_tin_powder at (-3.270, 0.940, -15.650), faces +X)
    const powRoot = this.group("khprop_bath_agnesia", [-3.27, 0.94, -15.65], Math.PI * 0.44);
    const agnesiaRed = this.solid("agnesia_red_body", "#a82124", 0.34, 0.04, 0.36);
    const sifterCap = this.solid("agnesia_sifter_cap", "#d6d1c6", 0.36, 0.02, 0.32);
    const agnesiaWrap = this.brandMat("agnesia_powder");

    this.lathe(
      "bath_agnesia_body",
      [
        [0.0, 0.0],
        [0.024, 0.0],
        [0.027, 0.012],
        [0.028, 0.095],
        [0.024, 0.112],
        [0.016, 0.12],
        [0.0, 0.12],
      ],
      powRoot,
      agnesiaRed,
      24,
      [0, 0, 0],
      [1.08, 1.0, 0.78],
    );
    this.sleeve(
      "bath_agnesia_label",
      0.0276,
      0.0282,
      0.088,
      0.056,
      powRoot,
      agnesiaWrap,
      24,
      0,
      [1.08, 1.0, 0.78],
    );
    // Twist sprinkler top cap
    this.add(
      CreateCylinder(
        "bath_agnesia_cap",
        { diameter: 0.032, height: 0.015, tessellation: 20 },
        this.scene,
      ),
      powRoot,
      [0, 0.127, 0],
      sifterCap,
    );

    // 2. Cussons Imperial Leather wrapped spare soap (replaces bath_spare_soap at (-3.275, 0.940, -15.525), faces +X)
    const spareRoot = this.group(
      "khprop_bath_imperial_soap",
      [-3.275, 0.94, -15.525],
      Math.PI * 0.5,
    );
    const wrapMat = this.brandMat("imperial_leather");
    const pleatMat = this.solid("imperial_pleat", "#d8ccb0", 0.64);
    this.add(
      CreateBox(
        "bath_imperial_bar",
        { width: 0.088, height: 0.029, depth: 0.056, wrap: true },
        this.scene,
      ),
      spareRoot,
      [0, 0.0145, 0],
      wrapMat,
    );
    // Crisp folded paper end-tucks on both ends of the wrapped soap
    for (const sx of [-0.0445, 0.0445]) {
      this.add(
        CreateBox(
          `bath_imperial_tuck_${sx}`,
          { width: 0.002, height: 0.024, depth: 0.048 },
          this.scene,
        ),
        spareRoot,
        [sx, 0.0145, 0],
        pleatMat,
      );
    }
  }

  /** Hollow cardboard-core toilet paper roll with hanging perforated paper tail (replaces bath_tp_roll). */
  private buildBathToiletRoll(): void {
    const tpRoot = this.group("khprop_bath_tp_roll", [-3.255, 0.68, -15.63], 0);
    const paperMat = this.texMat("bath_tp_quilted", this.brands.toiletPaper(), 0.94);
    const coreMat = this.solid("bath_tp_core", "#6b543c", 0.92);
    const darkHole = this.solid("bath_tp_hole", "#1b1714", 0.98);

    // Hollow thick-walled roll oriented along Z axis (matches bath_tp_wire spindle)
    const rollNode = new TransformNode("bath_tp_axis", this.scene);
    rollNode.parent = tpRoot;
    rollNode.rotation.x = Math.PI / 2;
    this.lathe(
      "bath_tp_hollow_cylinder",
      [
        [0.021, -0.054],
        [0.051, -0.054],
        [0.052, -0.051],
        [0.052, 0.051],
        [0.051, 0.054],
        [0.021, 0.054],
        [0.021, -0.054],
      ],
      rollNode,
      paperMat,
      28,
    );
    // Visible cardboard inner tube sleeve protruding 1.5mm on each end
    this.add(
      CreateCylinder(
        "bath_tp_cardboard",
        { diameter: 0.041, height: 0.112, tessellation: 20 },
        this.scene,
      ),
      rollNode,
      [0, 0, 0],
      coreMat,
    );
    // Dark hollow center caps so the tube reads as open cardboard
    for (const dy of [-0.0565, 0.0565]) {
      this.add(
        CreateDisc(`bath_tp_hollow_${dy}`, { radius: 0.0185, tessellation: 18 }, this.scene),
        rollNode,
        [0, dy, 0],
        darkHole,
        [dy > 0 ? Math.PI / 2 : -Math.PI / 2, 0, 0],
      );
    }

    // Draping perforated paper tail cascading down the room-facing (+X) side of the roll
    const tailSegs = [
      { x: 0.052, y: -0.022, rx: 0, rz: 0.05, h: 0.048 },
      { x: 0.055, y: -0.068, rx: 0, rz: -0.06, h: 0.048 },
      { x: 0.052, y: -0.112, rx: 0, rz: 0.08, h: 0.042 },
    ];
    tailSegs.forEach((seg, i) => {
      this.add(
        CreateBox(
          `bath_tp_tail_${i}`,
          { width: 0.0016, height: seg.h, depth: 0.106, wrap: true },
          this.scene,
        ),
        tpRoot,
        [seg.x, seg.y, 0],
        paperMat,
        [seg.rx, 0, seg.rz],
      );
    });
  }

  /** Sunsilk Black Shine shampoo on water cistern coping + OMO washing powder & tufted scrub brush on floor. */
  private buildBathCisternAndFloorProps(): void {
    // 1. Sunsilk Black Shine Shampoo on bath_tank_rim_e coping (-0.928, 0.866, -16.12, facing -X/+Z)
    const shamRoot = this.group("khprop_bath_sunsilk", [-0.928, 0.866, -16.12], -Math.PI * 0.34);
    const blackPlastic = this.solid("sunsilk_black_plastic", "#17151c", 0.24, 0.05, 0.56);
    const sunsilkWrap = this.brandMat("sunsilk_shampoo");

    this.lathe(
      "bath_sunsilk_body",
      [
        [0.0, 0.0],
        [0.025, 0.0],
        [0.029, 0.015],
        [0.032, 0.125],
        [0.027, 0.155],
        [0.018, 0.168],
        [0.018, 0.186],
        [0.0, 0.186],
      ],
      shamRoot,
      blackPlastic,
      24,
      [0, 0, 0],
      [1.12, 1.0, 0.66],
    );
    this.sleeve(
      "bath_sunsilk_label",
      0.0305,
      0.0315,
      0.116,
      0.078,
      shamRoot,
      sunsilkWrap,
      24,
      0,
      [1.12, 1.0, 0.66],
    );

    // 2. Weathered Classic OMO Washing Powder Box beside bath_wash_bucket (-0.22, -0.020, -14.27)
    const omoRoot = this.group("khprop_bath_omo", [-0.22, -0.02, -14.27], -Math.PI * 0.72);
    const omoFace = this.brandMat("omo_detergent", { tint: "#d2cac0" });
    const omoSide = this.pbr("omo_box_side", {
      map: "vd_card",
      worn: true,
      tint: "#1c428a",
      roughness: 0.84,
      relief: 0.7,
    });
    this.add(
      CreateBox("bath_omo_box", { width: 0.15, height: 0.215, depth: 0.066 }, this.scene),
      omoRoot,
      [0, 0.1075, 0],
      omoSide,
    );
    // Slight folded top-lid cardboard seam strip so the box reads as real folded carton
    this.add(
      CreateBox("bath_omo_top_flap", { width: 0.149, height: 0.0024, depth: 0.032 }, this.scene),
      omoRoot,
      [0, 0.2156, 0.016],
      omoSide,
    );
    for (const sz of [0.0334, -0.0334]) {
      this.add(
        CreatePlane(`bath_omo_face_${sz}`, { width: 0.148, height: 0.212 }, this.scene),
        omoRoot,
        [0, 0.1075, sz],
        omoFace,
        [0, sz > 0 ? Math.PI : 0, 0],
      );
    }

    // 3. Ergonomic waisted hardwood laundry scrub brush with dense splayed coir bristles
    const scrubRoot = this.group("khprop_bath_scrub_brush", [-0.575, -0.02, -14.475], 0.22);
    const scrubWood = this.pbr("scrub_wood", {
      map: "prop_teak_aged",
      tint: "#8c6945",
      roughness: 0.74,
      relief: 0.9,
      scale: 2,
    });
    const scrubBristle = this.pbr("scrub_coir", {
      map: "vd_husk",
      worn: true,
      tint: "#987c4f",
      roughness: 0.96,
      relief: 1.0,
      scale: 3,
    });
    // Rounded figure-8 wooden grip back (two rounded ends + sculpted center waist + beveled crown)
    this.add(
      CreateCylinder(
        "bath_scrub_end_l",
        { diameter: 0.056, height: 0.018, tessellation: 18 },
        this.scene,
      ),
      scrubRoot,
      [-0.044, 0.031, 0],
      scrubWood,
    );
    this.add(
      CreateCylinder(
        "bath_scrub_end_r",
        { diameter: 0.056, height: 0.018, tessellation: 18 },
        this.scene,
      ),
      scrubRoot,
      [0.044, 0.031, 0],
      scrubWood,
    );
    this.add(
      CreateBox("bath_scrub_waist", { width: 0.088, height: 0.018, depth: 0.044 }, this.scene),
      scrubRoot,
      [0, 0.031, 0],
      scrubWood,
    );
    this.add(
      CreateSphere(
        "bath_scrub_crown",
        { diameterX: 0.136, diameterY: 0.018, diameterZ: 0.046, segments: 16 },
        this.scene,
      ),
      scrubRoot,
      [0, 0.038, 0],
      scrubWood,
    );
    // Dense organic coir bristle pad + subtly splayed perimeter bristle tufts
    this.add(
      CreateCylinder(
        "bath_scrub_pad_l",
        { diameterBottom: 0.058, diameterTop: 0.05, height: 0.024, tessellation: 18 },
        this.scene,
      ),
      scrubRoot,
      [-0.042, 0.012, 0],
      scrubBristle,
    );
    this.add(
      CreateCylinder(
        "bath_scrub_pad_r",
        { diameterBottom: 0.058, diameterTop: 0.05, height: 0.024, tessellation: 18 },
        this.scene,
      ),
      scrubRoot,
      [0.042, 0.012, 0],
      scrubBristle,
    );
    this.add(
      CreateBox("bath_scrub_pad_mid", { width: 0.084, height: 0.024, depth: 0.048 }, this.scene),
      scrubRoot,
      [0, 0.012, 0],
      scrubBristle,
    );
    for (let ix = 0; ix < 9; ix++) {
      for (const side of [-1, 1]) {
        this.add(
          CreateCylinder(
            `bath_scrub_fringe_${ix}_${side}`,
            { diameterBottom: 0.01, diameterTop: 0.007, height: 0.024, tessellation: 7 },
            this.scene,
          ),
          scrubRoot,
          [-0.056 + ix * 0.014, 0.012, side * 0.022],
          scrubBristle,
          [side * 0.14, 0, (ix - 4) * 0.025],
        );
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Zone 4: Hall / Kitchen & Back Bedroom
  // ---------------------------------------------------------------------------

  private buildHallAndKitchenProps(): void {
    // === A. Dining Table (wooden_table_02, top y = 0.799) ===
    // 1. Ngov Heng Kampot Fish Sauce (Cambodia — ទឹកត្រីកំពត) at (-1.62, 0.799, -7.78)
    this.buildTallSauceBottle(
      "khprop_table_kampot_sauce",
      [-1.62, 0.799, -7.78],
      Math.PI * 0.28,
      "kampot_fish_sauce",
      "#321709",
      "#1f6a38",
      0.245,
      0.033,
    );

    // 2. Maggi Seasoning Sauce (deep amber-brown glass bottle + worn yellow ribbed cap)
    const maggiRoot = this.group("khprop_table_maggi", [-1.71, 0.799, -7.75], Math.PI * 0.14);
    const maggiGlass = this.solid("maggi_dark_glass", "#140d08", 0.09, 0.03, 0.94);
    const maggiYellow = this.pbr("maggi_yellow_cap", {
      map: "vd_plastic",
      worn: true,
      tint: "#b88f1e",
      roughness: 0.42,
      relief: 0.45,
      clearCoat: 0.28,
    });
    const maggiLabel = this.brandMat("maggi_seasoning", { tint: "#d8d1c2" });
    this.lathe(
      "maggi_body",
      [
        [0.0, 0.0],
        [0.025, 0.0],
        [0.027, 0.01],
        [0.026, 0.095],
        [0.012, 0.132],
        [0.011, 0.165],
        [0.0, 0.165],
      ],
      maggiRoot,
      maggiGlass,
      20,
    );
    this.sleeve("maggi_label", 0.0272, 0.0264, 0.072, 0.052, maggiRoot, maggiLabel, 20);
    this.add(
      CreateCylinder("maggi_cap", { diameter: 0.023, height: 0.026, tessellation: 18 }, this.scene),
      maggiRoot,
      [0, 0.176, 0],
      maggiYellow,
    );

    // 3. Vintage 1970s Cambodian/Chinese Lacquered Tinplate Vacuum Thermos Flask at (-1.65, 0.799, -7.96)
    const thermosRoot = this.group("khprop_table_thermos", [-1.65, 0.799, -7.96], Math.PI * 0.35);
    const thermosBody = this.pbr("thermos_red_enamel", {
      map: "st_thermos_red",
      worn: true,
      tint: "#eae0d4",
      roughness: 0.3,
      metallic: 0.08,
      relief: 0.58,
      clearCoat: 0.52,
    });
    const thermosChrome = this.pbr("thermos_tin_chrome", {
      map: "vp_chrome",
      worn: true,
      tint: "#d2ccc0",
      roughness: 0.24,
      metallic: 0.9,
      relief: 0.48,
    });
    const thermosBakelite = this.pbr("thermos_bakelite", {
      map: "st_ebonite",
      worn: true,
      tint: "#6e625a",
      roughness: 0.36,
      metallic: 0.05,
      relief: 0.55,
      clearCoat: 0.36,
    });
    const thermosBrass = this.pbr("thermos_gold_trim", {
      map: "al_brass",
      worn: true,
      tint: "#c49c52",
      roughness: 0.36,
      metallic: 0.84,
      relief: 0.55,
    });
    // Beaded rolled tinplate foot collar
    this.lathe(
      "thermos_base_collar",
      [
        [0.0, 0.0],
        [0.051, 0.0],
        [0.054, 0.008],
        [0.053, 0.022],
        [0.05, 0.024],
      ],
      thermosRoot,
      thermosChrome,
      32,
    );
    // Main floral-lacquered tinplate vacuum barrel (open cylinder sleeve so UVs wrap cleanly!)
    this.sleeve("thermos_barrel", 0.0525, 0.0525, 0.172, 0.109, thermosRoot, thermosBody, 32);
    // Stepped spun-aluminum tapered shoulder collar & spout neck
    this.lathe(
      "thermos_shoulder",
      [
        [0.0528, 0.194],
        [0.054, 0.198],
        [0.051, 0.205],
        [0.041, 0.226],
        [0.032, 0.236],
        [0.032, 0.244],
        [0.0, 0.244],
      ],
      thermosRoot,
      thermosChrome,
      32,
    );
    // Pressed antique brass trim rings & clamping straps
    for (const bandY of [0.024, 0.088, 0.186, 0.196]) {
      this.add(
        CreateCylinder(
          `thermos_band_${bandY}`,
          { diameter: 0.108, height: 0.0045, tessellation: 32 },
          this.scene,
        ),
        thermosRoot,
        [0, bandY, 0],
        bandY === 0.088 || bandY === 0.186 ? thermosChrome : thermosBrass,
      );
    }
    // Moulded ribbed dark Bakelite drinking cup lid (turned silhouette)
    this.lathe(
      "thermos_cup_lid",
      [
        [0.0335, 0.235],
        [0.0355, 0.238],
        [0.033, 0.275],
        [0.0295, 0.281],
        [0.0, 0.281],
      ],
      thermosRoot,
      thermosBakelite,
      28,
    );
    // Moulded Bakelite D-handle anchored to the upper and lower metal strap clamps
    this.add(
      CreateTube(
        "thermos_handle",
        {
          path: [
            new Vector3(0.053, 0.186, 0),
            new Vector3(0.078, 0.18, 0),
            new Vector3(0.083, 0.145, 0),
            new Vector3(0.079, 0.102, 0),
            new Vector3(0.053, 0.088, 0),
          ],
          radius: 0.0062,
          tessellation: 10,
        },
        this.scene,
      ),
      thermosRoot,
      [0, 0, 0],
      thermosBakelite,
      undefined,
      [1.0, 1.0, 0.62],
    );

    // === B. Kitchen Plank Shelves (x = -0.145, facing -X) ===
    // Lower shelf y = 1.328: Longevity Condensed Milk can + pillowed Ajinomoto MSG pouch
    this.buildCondensedMilkCan("khprop_shelf_longevity", [-0.145, 1.328, -7.51], -Math.PI * 0.52);

    const ajiRoot = this.group("khprop_shelf_ajinomoto", [-0.145, 1.328, -7.86], -Math.PI * 0.46);
    const ajiMat = this.brandMat("ajinomoto_msg", { tint: "#dcd6ca" });
    const ajiCrimp = this.pbr("aji_crimp", {
      map: "vd_plastic",
      worn: true,
      tint: "#8e2422",
      roughness: 0.46,
      relief: 0.4,
    });
    // Standing foil-lined plastic MSG sachet (crisp front/back brand faces + soft pinched edges)
    const ajiBack = this.pbr("aji_pouch_backing", {
      map: "vd_plastic",
      worn: true,
      tint: "#c8c2b4",
      roughness: 0.38,
      relief: 0.45,
      clearCoat: 0.28,
    });
    this.add(
      CreateBox("aji_pouch_core", { width: 0.088, height: 0.118, depth: 0.018 }, this.scene),
      ajiRoot,
      [0, 0.065, 0],
      ajiBack,
    );
    // Upright front & back printed Ajinomoto sachet panels
    this.add(
      CreatePlane("aji_pouch_front", { width: 0.087, height: 0.116 }, this.scene),
      ajiRoot,
      [0, 0.065, 0.0094],
      ajiMat,
      [0, Math.PI, 0],
    );
    this.add(
      CreatePlane("aji_pouch_back", { width: 0.087, height: 0.116 }, this.scene),
      ajiRoot,
      [0, 0.065, -0.0094],
      ajiMat,
    );
    for (const cy of [0.004, 0.128]) {
      this.add(
        CreateBox(`aji_crimp_${cy}`, { width: 0.09, height: 0.008, depth: 0.0036 }, this.scene),
        ajiRoot,
        [0, cy, 0],
        ajiCrimp,
      );
    }

    // Upper shelf y = 1.708: Viet Huong Three Crabs Fish Sauce bottle
    this.buildTallSauceBottle(
      "khprop_shelf_three_crabs",
      [-0.145, 1.708, -7.48],
      -Math.PI * 0.48,
      "three_crabs_sauce",
      "#471a07",
      "#b5241e",
      0.235,
      0.032,
    );

    // === C. Food Safe Top (y = 1.590, clear east half x = -1.74..-1.48, facing +Z) ===
    // 1. Stacked real-branded Ayam Brand™ Sardines in Tomato Sauce oval tins at (-1.58, 1.590, -8.83)
    const tinPlate = this.solid("sardine_rim", "#b2b6ba", 0.24, 0.9);
    const tinPullTab = this.solid("sardine_pull_tab", "#c6cacd", 0.22, 0.92);
    const ayamSide = this.brandMat("ayam_sardines_side");
    const ayamTop = this.brandMat("ayam_sardines");
    for (let s = 0; s < 2; s++) {
      const sNode = this.group(
        `khprop_foodsafe_ayam_${s}`,
        [-1.58 + s * 0.005, 1.59 + s * 0.04, -8.83 + s * 0.004],
        0.1 - s * 0.24,
      );
      // Inner steel tinplate body + wrap-around lithographed Ayam Brand Sardines side label
      this.add(
        CreateCylinder(
          `ayam_body_${s}`,
          { diameter: 0.072, height: 0.039, tessellation: 32 },
          this.scene,
        ),
        sNode,
        [0, 0.0195, 0],
        tinPlate,
        undefined,
        [1.58, 1.0, 1.0],
      );
      this.sleeve(
        `ayam_side_label_${s}`,
        0.0364,
        0.0364,
        0.0348,
        0.0196,
        sNode,
        ayamSide,
        32,
        0,
        [1.58, 1.0, 1.0],
      );
      // Rolled steel double-seam rims at both bottom and top edges
      for (const [rIdx, ry] of [0.002, 0.0382].entries()) {
        this.add(
          CreateCylinder(
            `ayam_rim_${s}_${rIdx}`,
            { diameter: 0.0752, height: 0.0038, tessellation: 32 },
            this.scene,
          ),
          sNode,
          [0, ry, 0],
          tinPlate,
          undefined,
          [1.58, 1.0, 1.0],
        );
      }
      // Subtle pressed expansion bead near mid-height for authentic canned-tin silhouette
      this.add(
        CreateCylinder(
          `ayam_seam_bead_${s}`,
          { diameter: 0.0734, height: 0.0018, tessellation: 32 },
          this.scene,
        ),
        sNode,
        [0, 0.0056, 0],
        tinPlate,
        undefined,
        [1.58, 1.0, 1.0],
      );
      // Recessed lithographed Ayam Brand top lid
      this.add(
        CreateDisc(`ayam_lid_${s}`, { radius: 0.0354, tessellation: 32 }, this.scene),
        sNode,
        [0, 0.0392, 0],
        ayamTop,
        [Math.PI / 2, 0, 0],
        [1.55, 0.98, 1.0],
      );
      // Authentic stamped aluminum easy-open pull-tab ring + rivet on the top tin
      if (s === 1) {
        this.add(
          CreateTorus(
            "ayam_pull_ring",
            { diameter: 0.018, thickness: 0.0024, tessellation: 16 },
            this.scene,
          ),
          sNode,
          [0.031, 0.0406, 0.002],
          tinPullTab,
          undefined,
          [1.18, 0.45, 0.88],
        );
        this.add(
          CreateCylinder(
            "ayam_pull_rivet",
            { diameter: 0.0046, height: 0.0016, tessellation: 12 },
            this.scene,
          ),
          sNode,
          [0.042, 0.0402, 0.002],
          tinPlate,
        );
      }
    }

    // 2. Stacked Acecook Hao Hao Instant Noodle pillow packets at (-1.75, 1.590, -8.84)
    const noodleMat = this.brandMat("haohao_noodles", { tint: "#dcd6ca" });
    const noodleCrimp = this.pbr("haohao_crimp", {
      map: "vd_plastic",
      worn: true,
      tint: "#922230",
      roughness: 0.46,
      relief: 0.4,
    });
    const noodlePackBase = this.pbr("haohao_pack_base", {
      map: "vd_plastic",
      worn: true,
      tint: "#9e2b36",
      roughness: 0.42,
      relief: 0.45,
      clearCoat: 0.25,
    });
    for (let s = 0; s < 2; s++) {
      const nNode = this.group(
        `khprop_foodsafe_haohao_${s}`,
        [-1.75 + s * 0.008, 1.59 + s * 0.032, -8.84 + s * 0.006],
        -0.14 + s * 0.22,
      );
      this.add(
        CreateBox(`haohao_pack_${s}`, { width: 0.128, height: 0.028, depth: 0.098 }, this.scene),
        nNode,
        [0, 0.014, 0],
        noodlePackBase,
      );
      this.add(
        CreatePlane(`haohao_top_${s}`, { width: 0.126, height: 0.096 }, this.scene),
        nNode,
        [0, 0.0284, 0],
        noodleMat,
        [Math.PI / 2, 0, 0],
      );
      for (const sx of [-0.068, 0.068]) {
        this.add(
          CreateBox(
            `haohao_seal_${s}_${sx}`,
            { width: 0.009, height: 0.003, depth: 0.098 },
            this.scene,
          ),
          nNode,
          [sx, 0.014, 0],
          noodleCrimp,
        );
      }
    }

    // 3. Second Longevity Condensed Milk can at (-1.49, 1.590, -8.94)
    this.buildCondensedMilkCan("khprop_foodsafe_longevity", [-1.49, 1.59, -8.94], 0.18);
  }

  private buildTallSauceBottle(
    prefix: string,
    pos: [number, number, number],
    yaw: number,
    brand: StudioBrandId,
    liquidHex: string,
    capHex: string,
    height: number,
    radius: number,
  ): void {
    const root = this.group(prefix, pos, yaw);
    const glass = this.solid(`sauce_glass_${liquidHex}`, liquidHex, 0.09, 0.03, 0.94);
    const cap = this.pbr(`sauce_cap_${capHex}`, {
      map: "vd_plastic",
      worn: true,
      tint: capHex,
      roughness: 0.44,
      relief: 0.45,
      clearCoat: 0.26,
    });
    const label = this.brandMat(brand, { tint: "#d8d1c2" });

    this.lathe(
      `${prefix}_body`,
      [
        [0.0, 0.0],
        [radius * 0.92, 0.0],
        [radius, 0.012],
        [radius, height * 0.56],
        [radius * 0.46, height * 0.76],
        [radius * 0.36, height * 0.87],
        [radius * 0.41, height * 0.9],
        [radius * 0.37, height * 0.92],
        [0.0, height * 0.92],
      ],
      root,
      glass,
      24,
    );
    this.sleeve(
      `${prefix}_label`,
      radius + 0.0005,
      radius + 0.0005,
      height * 0.44,
      height * 0.3,
      root,
      label,
      24,
    );
    this.add(
      CreateCylinder(
        `${prefix}_cap`,
        { diameter: radius * 0.84, height: height * 0.095, tessellation: 18 },
        this.scene,
      ),
      root,
      [0, height * 0.952, 0],
      cap,
    );
  }

  private buildCondensedMilkCan(prefix: string, pos: [number, number, number], yaw: number): void {
    const root = this.group(prefix, pos, yaw);
    const tin = this.solid("milk_can_tin", "#a6a9ac", 0.28, 0.86);
    const label = this.brandMat("longevity_milk");
    this.add(
      CreateCylinder(
        `${prefix}_body`,
        { diameter: 0.074, height: 0.084, tessellation: 28 },
        this.scene,
      ),
      root,
      [0, 0.042, 0],
      tin,
    );
    this.sleeve(`${prefix}_label`, 0.0374, 0.0374, 0.076, 0.042, root, label, 28);
    for (const ry of [0.002, 0.082]) {
      this.add(
        CreateCylinder(
          `${prefix}_rim_${ry}`,
          { diameter: 0.077, height: 0.004, tessellation: 28 },
          this.scene,
        ),
        root,
        [0, ry, 0],
        tin,
      );
    }
  }

  /** Back bedroom washstand cabinet (painted_wooden_cabinet, top y = 0.886). Toiletries tucked along the back-right edge so the front-right corner stays clear for the stair-gate key. */
  private buildBedroomWashstandProps(): void {
    // 1. Axe Brand Universal Oil (Singapore — iconic green/white bottle) at (-0.18, 0.886, -12.92)
    const axeRoot = this.group("khprop_bed_axe_oil", [-0.18, 0.886, -12.92], -Math.PI * 0.54);
    const axeGlass = this.solid("axe_clear_glass", "#cfd6cc", 0.1, 0.04, 0.92, 0.55);
    const axeCap = this.solid("axe_white_cap", "#d4d2c8", 0.34, 0.02, 0.36);
    const axeLabel = this.brandMat("axe_oil_label");
    this.lathe(
      "bed_axe_body",
      [
        [0.0, 0.0],
        [0.017, 0.0],
        [0.019, 0.006],
        [0.019, 0.068],
        [0.015, 0.078],
        [0.0085, 0.086],
        [0.0, 0.086],
      ],
      axeRoot,
      axeGlass,
      20,
      [0, 0, 0],
      [1.15, 1.0, 0.72],
    );
    this.sleeve(
      "bed_axe_label",
      0.0194,
      0.0194,
      0.056,
      0.037,
      axeRoot,
      axeLabel,
      20,
      0,
      [1.15, 1.0, 0.72],
    );
    this.add(
      CreateCylinder(
        "bed_axe_cap",
        { diameter: 0.017, height: 0.014, tessellation: 16 },
        this.scene,
      ),
      axeRoot,
      [0, 0.092, 0],
      axeCap,
    );

    // 2. Vintage Johnson's Baby Powder Bottle at (-0.24, 0.886, -12.97)
    const jbpRoot = this.group("khprop_bed_johnsons", [-0.24, 0.886, -12.97], -Math.PI * 0.44);
    const jbpWhite = this.solid("jbp_white_plastic", "#c8c5bc", 0.36, 0.02, 0.28);
    const jbpLabel = this.brandMat("johnsons_powder");
    this.lathe(
      "bed_jbp_body",
      [
        [0.0, 0.0],
        [0.024, 0.0],
        [0.027, 0.01],
        [0.027, 0.114],
        [0.022, 0.128],
        [0.015, 0.134],
        [0.0, 0.134],
      ],
      jbpRoot,
      jbpWhite,
      24,
      [0, 0, 0],
      [1.12, 1.0, 0.74],
    );
    this.sleeve(
      "bed_jbp_label",
      0.0274,
      0.0274,
      0.096,
      0.062,
      jbpRoot,
      jbpLabel,
      24,
      0,
      [1.12, 1.0, 0.74],
    );
    this.add(
      CreateCylinder(
        "bed_jbp_cap",
        { diameter: 0.03, height: 0.014, tessellation: 20 },
        this.scene,
      ),
      jbpRoot,
      [0, 0.141, 0],
      jbpWhite,
    );

    // 3. Tiger Balm Red Ointment jar tucked behind the right corner at (-0.24, 0.886, -12.81)
    this.buildTigerBalmJar("khprop_bed_tiger_balm", [-0.24, 0.886, -12.81], -Math.PI * 0.48);
  }
}
