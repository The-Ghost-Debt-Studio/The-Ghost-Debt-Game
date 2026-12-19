import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import { TurnedWork, type Turn } from "@/shared/TurnedWork";
import type { WardStationId } from "../data/villagePuzzles";
import { createLabelSleeve } from "../prologue/StudioKhmerProps";
import { buildCompoundGate, type GateRigHandles } from "./CompoundGateModel";
import { buildSideFenceWard, type SideFenceWardRig } from "./SideFenceWardModel";
import { buildHallClock, createClockMaterials, type HallClock } from "./HallClock";
import { createLampReflection, softenReflection } from "./lampReflection";
import { villageBrandTextureUrl, type VillageBrandId } from "./VillageBrandLibrary";

export type { GateRigHandles, SideFenceWardRig };

/** What glows on a valve radio: its tuning scale and its pilot jewel. */
export interface RadioLamps {
  dialMat: PBRMaterial;
  jewelMat: PBRMaterial;
}

export interface BarberRadioRig {
  dialMat: PBRMaterial;
  dialLight: PointLight;
}

export interface WellRigHandles {
  sweepNode: TransformNode;
  bucketNode: TransformNode;
  ropeMesh: Mesh;
  attachedWeightNode: TransformNode;
  attachedHookNode: TransformNode;
  pickup: Mesh;
  wetHairNode: TransformNode;
  dripDrops: Mesh[];
}

export interface WardStationHandles {
  flameMesh: Mesh;
  light: PointLight;
  solvedGroup: TransformNode;
}

/** Metres to one unit of the clock's model: a dial 40 cm across. */
const CLOCK_SCALE = 0.2;
/** How much of the lamp it mirrors when nobody holds a lamp to it. */
const CLOCK_GLINT = 0.3;

/**
 * Photorealistic PBR 3D puzzle props & real 1930s–1998 non-Thai Cambodian/regional branded
 * objects for all interconnected Episode 1 Village puzzles (backed by CC0 Poly Haven albedo
 * + normal WebP scans & real product photography in `public/assets/ep1/village-brands/`).
 */
export class VillagePuzzleModels {
  private readonly mats = new Map<string, PBRMaterial>();
  private readonly textures: DynamicTexture[] = [];
  private readonly externalTextures: BaseTexture[] = [];
  private serial = 0;

  constructor(private readonly scene: Scene) {}

  private mat(
    name: string,
    hex: string,
    roughness: number,
    metallic = 0,
    emissiveHex?: string,
  ): PBRMaterial {
    const existing = this.mats.get(name);
    if (existing) return existing;
    const m = new PBRMaterial(`M_vp_${name}`, this.scene);
    m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
    m.roughness = roughness;
    m.metallic = metallic;
    m.maxSimultaneousLights = 8;
    if (emissiveHex) m.emissiveColor = Color3.FromHexString(emissiveHex).toLinearSpace();
    this.mats.set(name, m);
    return m;
  }

  private pbrWebpMat(
    name: string,
    bcBrand: VillageBrandId,
    nBrand: VillageBrandId | null,
    opts: {
      uScale?: number;
      vScale?: number;
      albedoHex?: string;
      roughness: number;
      metallic: number;
      bumpLevel?: number;
      clearCoat?: number;
      clearCoatRough?: number;
      doubleSided?: boolean;
      clamp?: boolean;
      boxFrontFlip?: boolean;
      emissiveScale?: number;
      hasAlpha?: boolean;
    },
  ): PBRMaterial {
    const existing = this.mats.get(name);
    if (existing) return existing;
    const m = new PBRMaterial(`M_vp_${name}`, this.scene);
    const us = opts.boxFrontFlip ? -1 : (opts.uScale ?? 1);
    const vs = opts.boxFrontFlip ? -1 : (opts.vScale ?? 1);
    const wrap =
      opts.clamp || opts.boxFrontFlip ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
    const bc = new Texture(
      villageBrandTextureUrl(bcBrand),
      this.scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    bc.wrapU = wrap;
    bc.wrapV = wrap;
    bc.uScale = us;
    bc.vScale = vs;
    if (opts.boxFrontFlip) {
      bc.uOffset = 1;
      bc.vOffset = 1;
    }
    if (opts.hasAlpha) bc.hasAlpha = true;
    bc.anisotropicFilteringLevel = 4;
    this.externalTextures.push(bc);
    m.albedoTexture = bc;
    if (nBrand) {
      const nt = new Texture(
        villageBrandTextureUrl(nBrand),
        this.scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      nt.wrapU = wrap;
      nt.wrapV = wrap;
      nt.uScale = us;
      nt.vScale = vs;
      if (opts.boxFrontFlip) {
        nt.uOffset = 1;
        nt.vOffset = 1;
      }
      nt.anisotropicFilteringLevel = 4;
      nt.level = opts.bumpLevel ?? 1.05;
      this.externalTextures.push(nt);
      m.bumpTexture = nt;
    }
    m.albedoColor = opts.albedoHex
      ? Color3.FromHexString(opts.albedoHex).toLinearSpace()
      : new Color3(0.92, 0.9, 0.86);
    m.roughness = opts.roughness;
    m.metallic = opts.metallic;
    m.maxSimultaneousLights = 8;
    if (opts.clearCoat && opts.clearCoat > 0) {
      m.clearCoat.isEnabled = true;
      m.clearCoat.intensity = opts.clearCoat;
      m.clearCoat.roughness = opts.clearCoatRough ?? 0.26;
    }
    if (opts.doubleSided) {
      m.backFaceCulling = false;
      m.twoSidedLighting = true;
    }
    if (opts.hasAlpha) {
      m.useAlphaFromAlbedoTexture = true;
      m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    }
    if (opts.emissiveScale && opts.emissiveScale > 0) {
      m.emissiveTexture = bc;
      m.emissiveColor = new Color3(
        opts.emissiveScale,
        opts.emissiveScale * 0.88,
        opts.emissiveScale * 0.68,
      );
    }
    this.mats.set(name, m);
    return m;
  }

  private box(
    parent: TransformNode,
    name: string,
    size: [number, number, number],
    pos: [number, number, number],
    mat: PBRMaterial,
    rot?: [number, number, number],
  ): Mesh {
    const m = CreateBox(
      `${name}_${this.serial++}`,
      { width: size[0], height: size[1], depth: size[2] },
      this.scene,
    );
    m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.material = mat;
    m.parent = parent;
    return m;
  }

  /** Box with real-world metric UV tiling so Poly Haven wood/metal grain never stretches. */
  private uvBox(
    parent: TransformNode,
    name: string,
    size: [number, number, number],
    pos: [number, number, number],
    mat: PBRMaterial,
    rot?: [number, number, number],
    tile = 0.45,
    uvOffset: [number, number] = [0, 0],
    rotateGrain = false,
  ): Mesh {
    const m = this.box(parent, name, size, pos, mat, rot);
    const uvs = m.getVerticesData(VertexBuffer.UVKind);
    if (uvs && uvs.length >= 48) {
      const [w, h, d] = size;
      const faceScales: [number, number][] = [
        [w / tile, h / tile],
        [w / tile, h / tile],
        [d / tile, h / tile],
        [d / tile, h / tile],
        [w / tile, d / tile],
        [w / tile, d / tile],
      ];
      for (let f = 0; f < 6; f++) {
        const [su, sv] = faceScales[f];
        for (let v = 0; v < 4; v++) {
          const idx = (f * 4 + v) * 2;
          const u = uvs[idx];
          const vv = uvs[idx + 1];
          if (rotateGrain) {
            uvs[idx] = vv * sv + uvOffset[0];
            uvs[idx + 1] = u * su + uvOffset[1];
          } else {
            uvs[idx] = u * su + uvOffset[0];
            uvs[idx + 1] = vv * sv + uvOffset[1];
          }
        }
      }
      m.setVerticesData(VertexBuffer.UVKind, uvs);
    }
    return m;
  }

  private cyl(
    parent: TransformNode,
    name: string,
    diameter: number,
    height: number,
    pos: [number, number, number],
    mat: PBRMaterial,
    rot?: [number, number, number],
    tessellation = 20,
  ): Mesh {
    const m = CreateCylinder(
      `${name}_${this.serial++}`,
      { diameter, height, tessellation },
      this.scene,
    );
    m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.material = mat;
    m.parent = parent;
    return m;
  }

  private lathe(
    parent: TransformNode,
    name: string,
    profile: [number, number][],
    pos: [number, number, number],
    mat: PBRMaterial,
    tessellation = 32,
  ): Mesh {
    const m = CreateLathe(
      `${name}_${this.serial++}`,
      {
        shape: profile.map(([r, y]) => new Vector3(r, y, 0)),
        tessellation,
        closed: true,
      },
      this.scene,
    );
    m.position.set(pos[0], pos[1], pos[2]);
    m.material = mat;
    m.parent = parent;
    return m;
  }

  private tube(
    parent: TransformNode,
    name: string,
    pts: [number, number, number][],
    radius: number,
    mat: PBRMaterial,
    tessellation = 12,
  ): Mesh {
    const m = CreateTube(
      `${name}_${this.serial++}`,
      {
        path: pts.map(([x, y, z]) => new Vector3(x, y, z)),
        radius,
        tessellation,
        cap: 3,
      },
      this.scene,
    );
    m.material = mat;
    m.parent = parent;
    return m;
  }

  // ------------------------------------------------------------------ Shared Photorealistic PBR Materials
  private teakMat(): PBRMaterial {
    return this.pbrWebpMat("teak_weathered", "prop_teak_aged_bc", "prop_teak_aged_n", {
      albedoHex: "#c9baa4",
      roughness: 0.78,
      metallic: 0.02,
      bumpLevel: 1.25,
    });
  }

  private darkHardwoodMat(): PBRMaterial {
    return this.pbrWebpMat("hardwood_weathered", "gate_aged_hardwood_bc", "gate_aged_hardwood_n", {
      albedoHex: "#a2907a",
      roughness: 0.88,
      metallic: 0.0,
      bumpLevel: 1.35,
    });
  }

  private mahoganyMat(): PBRMaterial {
    return this.pbrWebpMat(
      "mahogany_lacquer",
      "prop_rosewood_lacquer_bc",
      "prop_rosewood_lacquer_n",
      {
        albedoHex: "#d8c4b0",
        roughness: 0.44,
        metallic: 0.02,
        clearCoat: 0.34,
        clearCoatRough: 0.28,
        bumpLevel: 1.15,
      },
    );
  }

  private brassAgedMat(): PBRMaterial {
    return this.pbrWebpMat("brass_aged", "prop_antique_brass_bc", "prop_antique_brass_n", {
      uScale: 1.5,
      vScale: 1.5,
      albedoHex: "#dec894",
      roughness: 0.42,
      metallic: 0.82,
      bumpLevel: 0.95,
    });
  }

  private ironForgedMat(): PBRMaterial {
    return this.pbrWebpMat("iron_forged", "prop_dark_iron_bc", "prop_dark_iron_n", {
      uScale: 1.6,
      vScale: 1.6,
      albedoHex: "#9e9890",
      roughness: 0.64,
      metallic: 0.74,
      bumpLevel: 1.2,
    });
  }

  private steelBrushedMat(): PBRMaterial {
    return this.pbrWebpMat("steel_brushed", "brushed_steel_bc", "brushed_steel_n", {
      uScale: 2,
      vScale: 2,
      albedoHex: "#c2c6ca",
      roughness: 0.28,
      metallic: 0.9,
      bumpLevel: 0.75,
    });
  }

  private ropeMat(): PBRMaterial {
    return this.pbrWebpMat("hemp_rope", "hemp_rope_bc", "hemp_rope_n", {
      uScale: 2.4,
      vScale: 6.0,
      albedoHex: "#8d7c60",
      roughness: 0.96,
      metallic: 0.0,
      bumpLevel: 1.25,
    });
  }

  private redCordMat(): PBRMaterial {
    return this.pbrWebpMat("red_ward_cord", "aged_cotton_linen_bc", "aged_cotton_linen_n", {
      uScale: 3,
      vScale: 3,
      albedoHex: "#7c1a14",
      roughness: 0.92,
      metallic: 0.0,
      bumpLevel: 1.0,
    });
  }

  private lateriteMat(): PBRMaterial {
    return this.pbrWebpMat("laterite_rock", "prop_laterite_rock_bc", "prop_laterite_rock_n", {
      uScale: 1.8,
      vScale: 1.8,
      albedoHex: "#c4b0a2",
      roughness: 0.94,
      metallic: 0.0,
      bumpLevel: 1.4,
    });
  }

  private repousseBrassMat(): PBRMaterial {
    return this.pbrWebpMat("repousse_brass", "aged_brass_patina_bc", "aged_brass_patina_n", {
      uScale: 2.0,
      vScale: 2.0,
      albedoHex: "#d4bc84",
      roughness: 0.44,
      metallic: 0.8,
      bumpLevel: 1.15,
    });
  }

  private bananaLeafMat(): PBRMaterial {
    return this.pbrWebpMat("banana_leaf_veined", "banana_leaf_bc", "banana_leaf_n", {
      uScale: 1.3,
      vScale: 1.3,
      albedoHex: "#92a87e",
      roughness: 0.56,
      metallic: 0.01,
      clearCoat: 0.16,
      clearCoatRough: 0.36,
      bumpLevel: 1.15,
      doubleSided: true,
    });
  }

  private marigoldPetalMat(variant: "deep" | "golden"): PBRMaterial {
    const key = variant === "deep" ? "marigold_petal_deep" : "marigold_petal_gold";
    return this.pbrWebpMat(key, "prop_marigold_petal_bc", "prop_marigold_petal_n", {
      albedoHex: variant === "deep" ? "#d47c2e" : "#ecaa3a",
      roughness: 0.68,
      metallic: 0.0,
      bumpLevel: 1.05,
      doubleSided: true,
    });
  }

  private glassClearMat(name: string, alpha = 0.24): PBRMaterial {
    const existing = this.mats.get(name);
    if (existing) return existing;
    const m = new PBRMaterial(`M_vp_${name}`, this.scene);
    m.albedoColor = Color3.FromHexString("#161d1c").toLinearSpace();
    m.roughness = 0.08;
    m.metallic = 0.05;
    m.alpha = alpha;
    m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    m.clearCoat.isEnabled = true;
    m.clearCoat.intensity = 0.85;
    m.clearCoat.roughness = 0.06;
    m.maxSimultaneousLights = 8;
    this.mats.set(name, m);
    return m;
  }

  // ------------------------------------------------------------------ 1. Compound Gate (Photorealistic Khmer Gateway)
  buildGateLock(root: TransformNode): GateRigHandles {
    return buildCompoundGate(this.scene, root, this.externalTextures);
  }

  // ------------------------------------------------------------------ 1b. Side Fence Red-Cord Ward
  buildSideFenceWard(root: TransformNode): SideFenceWardRig {
    return buildSideFenceWard(this.scene, root, this.textures);
  }

  // ------------------------------------------------------------------ 1c. Noodle Stall Angkor Beer May 1998 Calendar (Digit 7)
  buildNoodleCalendar(root: TransformNode): void {
    const teak = this.teakMat();
    const brass = this.brassAgedMat();
    const pagesEdge = this.pbrWebpMat("cal_pages_edge", "real_book_pages", "paper_fiber_n", {
      albedoHex: "#b8a888",
      roughness: 0.94,
      metallic: 0,
      bumpLevel: 0.6,
    });

    const pitch = -Math.PI * 0.42;
    // Aged seasoned teak hanging clipboard with chamfered top bar & lower support cleat
    this.uvBox(
      root,
      "cal_back_board",
      [0.224, 0.286, 0.009],
      [0, 0.04, 0],
      teak,
      [pitch, 0, 0],
      0.35,
    );
    this.uvBox(root, "cal_cleat", [0.165, 0.056, 0.018], [0, 0.028, -0.11], teak, undefined, 0.35);
    // Crimped tarnished brass top wall-calendar binding strip + hanging eyelet ring + twin rivets
    this.uvBox(
      root,
      "cal_clip_bar",
      [0.208, 0.014, 0.01],
      [0, 0.079, -0.132],
      brass,
      [pitch, 0, 0],
      0.2,
    );
    this.box(root, "cal_clip_jaw", [0.068, 0.024, 0.014], [0, 0.082, -0.136], brass, [pitch, 0, 0]);
    const hangLoop = CreateTorus(
      `cal_hang_loop_${this.serial++}`,
      { diameter: 0.022, thickness: 0.0032, tessellation: 14 },
      this.scene,
    );
    hangLoop.position.set(0, 0.09, -0.148);
    hangLoop.rotation.set(pitch + Math.PI / 2, 0, 0);
    hangLoop.material = brass;
    hangLoop.parent = root;
    // Stack of remaining June–December 1998 calendar sheets underneath May page
    this.box(root, "cal_sheet_stack", [0.206, 0.264, 0.005], [0, 0.044, 0.001], pagesEdge, [
      pitch,
      0,
      0,
    ]);

    // Authentic May 1998 Angkor Beer (SKD Sihanoukville) Cambodian wall calendar with paper fiber normal!
    const calMat = this.pbrWebpMat(
      "noodle_calendar_page",
      "cambodia_calendar_noodle",
      "paper_fiber_n",
      {
        albedoHex: "#cbc2b0",
        roughness: 0.93,
        metallic: 0.0,
        bumpLevel: 0.78,
        boxFrontFlip: true,
      },
    );
    this.box(root, "cal_paper", [0.206, 0.266, 0.0024], [0, 0.048, 0.0025], calMat, [pitch, 0, 0]);

    const hit = this.box(root, "noodle_clue_hit", [0.36, 0.28, 0.36], [0, 0.1, 0], teak);
    hit.visibility = 0;
    mergeRigidHierarchy(root);
  }

  // ------------------------------------------------------------------ 1d. Vintage NATIONAL Valve Radio
  /** The set itself, facing local +Z with its feet at y = 0 (also Sora's: StudioRadioProp.ts). */
  buildRadioSet(root: TransformNode, initiallyOn: boolean): RadioLamps {
    const rosewood = this.mahoganyMat();
    const darkTrim = this.darkHardwoodMat();
    const brass = this.brassAgedMat();
    const bakelite = this.pbrWebpMat("bakelite_black", "prop_dark_iron_bc", "prop_dark_iron_n", {
      uScale: 3,
      vScale: 3,
      albedoHex: "#1e1a16",
      roughness: 0.26,
      metallic: 0.06,
      clearCoat: 0.45,
      clearCoatRough: 0.18,
      bumpLevel: 0.3,
    });
    const chrome = this.steelBrushedMat();
    const grilleMat = this.pbrWebpMat(
      "radio_grille",
      "prop_radio_grille_bc",
      "prop_radio_grille_n",
      {
        albedoHex: "#d6cab0",
        roughness: 0.88,
        metallic: 0.08,
        bumpLevel: 1.25,
        clamp: true,
      },
    );
    const badgeMat = this.pbrWebpMat("radio_national_badge", "radio_national_badge_bc", null, {
      albedoHex: "#e6dbc0",
      roughness: 0.32,
      metallic: 0.65,
      clearCoat: 0.35,
      boxFrontFlip: true,
    });
    const backMat = this.pbrWebpMat("radio_backpanel", "radio_backpanel_bc", "paper_fiber_n", {
      albedoHex: "#b6aa98",
      roughness: 0.9,
      metallic: 0.02,
      bumpLevel: 0.65,
      clamp: true,
    });
    const cordMat = this.pbrWebpMat(
      "radio_ac_cord",
      "aged_cotton_linen_bc",
      "aged_cotton_linen_n",
      {
        uScale: 2,
        vScale: 8,
        albedoHex: "#302820",
        roughness: 0.92,
        metallic: 0.0,
        bumpLevel: 0.9,
      },
    );

    // Molded rubber isolation feet
    for (const [fx, fz] of [
      [-0.19, -0.088],
      [0.19, -0.088],
      [-0.19, 0.088],
      [0.19, 0.088],
    ]) {
      this.cyl(root, "radio_foot", 0.036, 0.018, [fx, 0.009, fz], bakelite, undefined, 16);
    }

    // Stepped French-polished rosewood cabinet with real Poly Haven veneer grain & chamfered moldings
    this.uvBox(
      root,
      "radio_cabinet",
      [0.46, 0.286, 0.236],
      [0, 0.16, 0],
      rosewood,
      undefined,
      0.42,
    );
    this.uvBox(
      root,
      "radio_crown",
      [0.478, 0.024, 0.254],
      [0, 0.312, 0],
      rosewood,
      undefined,
      0.42,
    );
    this.uvBox(
      root,
      "radio_crown_lip",
      [0.468, 0.01, 0.244],
      [0, 0.326, 0],
      darkTrim,
      undefined,
      0.42,
    );
    this.uvBox(
      root,
      "radio_plinth",
      [0.478, 0.022, 0.252],
      [0, 0.022, 0],
      darkTrim,
      undefined,
      0.42,
    );
    // Rounded vertical front corner half-columns
    for (const sx of [-0.228, 0.228]) {
      this.cyl(root, "radio_corner_col", 0.026, 0.286, [sx, 0.16, 0.114], rosewood, undefined, 14);
    }
    // Perforated Masonite rear panel with MATSUSHITA ELECTRIC · OSAKA spec plate
    this.box(root, "radio_rear_panel", [0.42, 0.245, 0.008], [0, 0.16, -0.118], backMat);

    // Recessed dark-ebony front baffle + antique brass mitered trim frame rails (never a flat yellow slab!)
    this.box(root, "radio_baffle_back", [0.415, 0.236, 0.008], [0, 0.165, 0.118], bakelite);
    this.uvBox(
      root,
      "radio_trim_t",
      [0.426, 0.012, 0.018],
      [0, 0.282, 0.123],
      brass,
      undefined,
      0.25,
    );
    this.uvBox(
      root,
      "radio_trim_b",
      [0.426, 0.012, 0.018],
      [0, 0.048, 0.123],
      brass,
      undefined,
      0.25,
    );
    this.uvBox(
      root,
      "radio_trim_l",
      [0.012, 0.244, 0.018],
      [-0.208, 0.165, 0.123],
      brass,
      undefined,
      0.25,
    );
    this.uvBox(
      root,
      "radio_trim_r",
      [0.012, 0.244, 0.018],
      [0.208, 0.165, 0.123],
      brass,
      undefined,
      0.25,
    );
    // Vertical brass divider mullion separating speaker grille from dial/controls
    this.uvBox(
      root,
      "radio_trim_mid",
      [0.01, 0.228, 0.016],
      [0.028, 0.165, 0.124],
      brass,
      undefined,
      0.25,
    );

    // Woven jacquard champagne-gold acoustic speaker cloth + tapered rosewood/brass horizontal bars
    this.box(root, "radio_speaker_cloth", [0.214, 0.214, 0.008], [-0.088, 0.165, 0.122], grilleMat);
    for (let i = -2; i <= 2; i++) {
      this.uvBox(
        root,
        `radio_slat_${i}`,
        [0.214, 0.009, 0.014],
        [-0.088, 0.165 + i * 0.04, 0.128],
        rosewood,
        undefined,
        0.35,
      );
      this.box(
        root,
        `radio_slat_inlay_${i}`,
        [0.212, 0.0026, 0.003],
        [-0.088, 0.165 + i * 0.04, 0.1355],
        brass,
      );
    }
    // Authentic stamped brass & crimson enamel "National" badge mounted on the speaker grille!
    this.box(root, "radio_brand_badge", [0.086, 0.027, 0.005], [-0.088, 0.245, 0.135], badgeMat);

    // Backlit amber glass NATIONAL ALL WAVE 5-Tube Superheterodyne tuning scale
    const dialMat = this.pbrWebpMat("radio_tuning_dial", "radio_national_dial_bc", null, {
      albedoHex: "#dfd4be",
      roughness: 0.24,
      metallic: 0.04,
      emissiveScale: initiallyOn ? 0.58 : 0.04,
      boxFrontFlip: true,
    });
    // Recessed brass dial bezel + illuminated printed glass scale + clear specular protective cover glass
    this.uvBox(
      root,
      "radio_dial_frame",
      [0.168, 0.106, 0.012],
      [0.118, 0.212, 0.124],
      brass,
      undefined,
      0.2,
    );
    this.box(root, "radio_dial_scale", [0.156, 0.094, 0.006], [0.118, 0.212, 0.128], dialMat);
    const dialGlass = this.box(
      root,
      "radio_dial_cover",
      [0.158, 0.096, 0.003],
      [0.118, 0.212, 0.133],
      this.glassClearMat("radio_glass", 0.2),
    );
    dialGlass.isPickable = false;

    // Tiny vintage red-jewel power pilot lamp beside the tuning scale
    const jewelMat = this.mat(
      "radio_pilot_jewel",
      "#8c1810",
      0.16,
      0.1,
      initiallyOn ? "#c82c14" : undefined,
    );
    this.cyl(
      root,
      "radio_jewel_bezel",
      0.014,
      0.008,
      [0.184, 0.142, 0.127],
      brass,
      [Math.PI / 2, 0, 0],
      12,
    );
    const jewel = CreateSphere(
      `radio_jewel_${this.serial++}`,
      { diameter: 0.009, segments: 10 },
      this.scene,
    );
    jewel.position.set(0.184, 0.142, 0.131);
    jewel.material = jewelMat;
    jewel.parent = root;

    // Three stepped Bakelite rotary control knobs with brass indicator skirt plates & spun brass inlays
    for (const [kx, label] of [
      [0.062, "vol"],
      [0.118, "tune"],
      [0.174, "band"],
    ] as const) {
      this.cyl(
        root,
        `radio_knob_skirt_${label}`,
        0.042,
        0.004,
        [kx, 0.094, 0.124],
        brass,
        [Math.PI / 2, 0, 0],
        18,
      );
      this.cyl(
        root,
        `radio_knob_${label}`,
        0.032,
        0.022,
        [kx, 0.094, 0.135],
        bakelite,
        [Math.PI / 2, 0, 0],
        18,
      );
      this.cyl(
        root,
        `radio_knob_flange_${label}`,
        0.024,
        0.026,
        [kx, 0.094, 0.138],
        bakelite,
        [Math.PI / 2, 0, 0],
        14,
      );
      this.cyl(
        root,
        `radio_knob_cap_${label}`,
        0.015,
        0.029,
        [kx, 0.094, 0.14],
        brass,
        [Math.PI / 2, 0, 0],
        14,
      );
      this.box(root, `radio_knob_ptr_${label}`, [0.0026, 0.011, 0.004], [kx, 0.101, 0.154], brass);
    }

    // Continuous collinear multi-stage brushed-chrome telescopic antenna on a swivel pivot
    this.cyl(root, "radio_ant_base", 0.024, 0.026, [-0.18, 0.332, -0.08], chrome, undefined, 14);
    this.cyl(root, "radio_ant_collar", 0.018, 0.014, [-0.18, 0.348, -0.08], brass, undefined, 12);
    const antPivot = new TransformNode(`radio_ant_pivot_${this.serial++}`, this.scene);
    antPivot.parent = root;
    antPivot.position.set(-0.18, 0.348, -0.08);
    // Tilt cleanly outward along a single shared local +Y axis so every segment stays coaxial
    antPivot.rotation.set(-0.04, 0, 0.14);
    this.cyl(antPivot, "radio_ant_s1", 0.0105, 0.21, [0, 0.102, 0], chrome, undefined, 12);
    this.cyl(antPivot, "radio_ant_ring_1", 0.0125, 0.008, [0, 0.205, 0], chrome, undefined, 12);
    this.cyl(antPivot, "radio_ant_s2", 0.0074, 0.2, [0, 0.298, 0], chrome, undefined, 10);
    this.cyl(antPivot, "radio_ant_ring_2", 0.0092, 0.007, [0, 0.396, 0], chrome, undefined, 10);
    this.cyl(antPivot, "radio_ant_s3", 0.0048, 0.16, [0, 0.47, 0], chrome, undefined, 8);
    const tip = CreateSphere(
      `radio_ant_tip_${this.serial++}`,
      { diameter: 0.014, segments: 12 },
      this.scene,
    );
    tip.position.set(0, 0.553, 0);
    tip.material = chrome;
    tip.parent = antPivot;

    // Braided vintage cloth AC power cord curling neatly off the back edge of the bench
    this.tube(
      root,
      "radio_power_cord",
      [
        [0.12, 0.075, -0.122],
        [0.14, 0.032, -0.165],
        [0.2, 0.012, -0.19],
        [0.27, 0.008, -0.16],
        [0.31, -0.04, -0.18],
      ],
      0.0045,
      cordMat,
      8,
    );

    return { dialMat, jewelMat };
  }

  /** The barber's radio on his veranda bench. */
  buildBarberRadio(root: TransformNode, worldPos: Vector3, initiallyOn: boolean): BarberRadioRig {
    const { dialMat } = this.buildRadioSet(root, initiallyOn);

    // Warm amber backlight glowing gently on the Barber Shop veranda bench
    const dialLight = new PointLight(
      `barber_radio_glow_${this.serial++}`,
      new Vector3(worldPos.x, worldPos.y + 0.25, worldPos.z + 0.22),
      this.scene,
    );
    dialLight.diffuse.set(1.0, 0.68, 0.28);
    dialLight.range = 2.6;
    dialLight.intensity = initiallyOn ? 1.05 : 0;
    dialLight.shadowEnabled = false;

    const hit = this.box(
      root,
      "radio_pickup_hit",
      [0.68, 0.58, 0.52],
      [0, 0.24, 0.08],
      this.teakMat(),
    );
    hit.visibility = 0;
    mergeRigidHierarchy(root);

    return { dialMat, dialLight };
  }

  // ------------------------------------------------------------------ 1e. Moto Shop Workbench, CALTEX/CASTROL Tins & Kerosene Ledger (Digit 2)
  buildMotoLedgerBench(root: TransformNode): void {
    const teak = this.teakMat();
    const darkWood = this.darkHardwoodMat();
    const iron = this.ironForgedMat();
    const brass = this.brassAgedMat();
    const steel = this.steelBrushedMat();
    const leatherMat = this.pbrWebpMat(
      "ledger_leather_cover",
      "prop_leather_ledger_bc",
      "prop_leather_ledger_n",
      {
        uScale: 1.5,
        vScale: 1.5,
        albedoHex: "#b89c92",
        roughness: 0.68,
        metallic: 0.04,
        bumpLevel: 1.25,
      },
    );
    const pageEdgeMat = this.pbrWebpMat("ledger_page_edges", "real_book_pages", "paper_fiber_n", {
      uScale: 1.6,
      vScale: 1.2,
      albedoHex: "#c2b08e",
      roughness: 0.92,
      metallic: 0.0,
      bumpLevel: 0.65,
    });
    const ragMat = this.pbrWebpMat(
      "moto_grease_rag",
      "aged_cotton_linen_bc",
      "aged_cotton_linen_n",
      {
        uScale: 2,
        vScale: 2,
        albedoHex: "#483f35",
        roughness: 0.95,
        metallic: 0,
        bumpLevel: 1.0,
      },
    );

    // Oil-stained planked mechanic's timber workbench with real Poly Haven wood grain (ZERO zebra stripes!)
    for (let i = 0; i < 4; i++) {
      const pz = -0.21 + i * 0.14;
      this.uvBox(
        root,
        `moto_bench_plank_${i}`,
        [0.84, 0.048, 0.132],
        [0, 0.754, pz],
        i % 2 === 0 ? teak : darkWood,
        undefined,
        0.58,
        [i * 0.23, i * 0.17],
      );
    }
    this.uvBox(
      root,
      "moto_bench_apron_f",
      [0.76, 0.075, 0.028],
      [0, 0.695, 0.23],
      darkWood,
      undefined,
      0.52,
    );
    this.uvBox(
      root,
      "moto_bench_apron_b",
      [0.76, 0.075, 0.028],
      [0, 0.695, -0.23],
      darkWood,
      undefined,
      0.52,
    );
    this.uvBox(
      root,
      "moto_bench_apron_l",
      [0.028, 0.075, 0.46],
      [-0.36, 0.695, 0],
      darkWood,
      undefined,
      0.52,
    );
    this.uvBox(
      root,
      "moto_bench_apron_r",
      [0.028, 0.075, 0.46],
      [0.36, 0.695, 0],
      darkWood,
      undefined,
      0.52,
    );

    // Slatted lower storage shelf (3 wooden boards)
    for (let i = 0; i < 3; i++) {
      const sz = -0.15 + i * 0.15;
      this.uvBox(
        root,
        `moto_bench_shelf_${i}`,
        [0.74, 0.028, 0.136],
        [0, 0.235, sz],
        teak,
        undefined,
        0.55,
        [i * 0.31, 0.12],
      );
    }
    for (const [lx, lz] of [
      [-0.36, -0.23],
      [0.36, -0.23],
      [-0.36, 0.23],
      [0.36, 0.23],
    ]) {
      this.uvBox(
        root,
        "moto_bench_leg",
        [0.062, 0.735, 0.062],
        [lx, 0.368, lz],
        darkWood,
        undefined,
        0.55,
        [0, 0],
        true,
      );
      this.uvBox(
        root,
        "moto_bench_bracket",
        [0.072, 0.052, 0.072],
        [lx, 0.7, lz],
        iron,
        undefined,
        0.25,
      );
      // Forged hex carriage bolts on corner L-brackets
      this.cyl(root, "moto_bench_bolt", 0.012, 0.08, [lx, 0.7, lz], iron, [Math.PI / 2, 0, 0], 6);
    }

    // Folded oil-stained mechanic's shop rag tucked on the rear-left corner of the bench
    this.uvBox(
      root,
      "moto_rag_a",
      [0.16, 0.012, 0.12],
      [-0.31, 0.784, -0.17],
      ragMat,
      [0, 0.35, 0],
      0.3,
    );
    this.uvBox(
      root,
      "moto_rag_b",
      [0.13, 0.01, 0.1],
      [-0.3, 0.793, -0.165],
      ragMat,
      [0.04, 0.62, -0.02],
      0.3,
    );

    // Open stitched oxblood-leather hardcover Kerosene Account Ledger at waist height (Y = 0.78)
    const bookRoot = new TransformNode(`moto_ledger_book_${this.serial++}`, this.scene);
    bookRoot.parent = root;
    bookRoot.position.set(-0.04, 0.78, 0.02);
    bookRoot.rotation.y = 0.14;

    this.uvBox(
      bookRoot,
      "ledger_cover_l",
      [0.228, 0.012, 0.348],
      [-0.116, 0.006, 0],
      leatherMat,
      undefined,
      0.35,
    );
    this.uvBox(
      bookRoot,
      "ledger_cover_r",
      [0.228, 0.012, 0.348],
      [0.116, 0.006, 0],
      leatherMat,
      undefined,
      0.35,
    );
    this.uvBox(
      bookRoot,
      "ledger_spine",
      [0.044, 0.017, 0.352],
      [0, 0.0085, 0],
      leatherMat,
      undefined,
      0.35,
    );
    // Tarnished brass bookbinding corner protectors on the four outer corners
    for (const cx of [-0.222, 0.222]) {
      for (const cz of [-0.166, 0.166]) {
        this.box(bookRoot, "ledger_corner_guard", [0.022, 0.015, 0.022], [cx, 0.007, cz], brass);
      }
    }
    this.uvBox(
      bookRoot,
      "ledger_pages_block_l",
      [0.198, 0.022, 0.318],
      [-0.103, 0.02, 0],
      pageEdgeMat,
      undefined,
      0.25,
    );
    this.uvBox(
      bookRoot,
      "ledger_pages_block_r",
      [0.198, 0.022, 0.318],
      [0.103, 0.02, 0],
      pageEdgeMat,
      undefined,
      0.25,
    );
    // Crimson cloth ribbon bookmark trailing cleanly off the bottom edge
    this.box(
      bookRoot,
      "ledger_ribbon",
      [0.013, 0.0028, 0.23],
      [0.01, 0.032, 0.125],
      this.redCordMat(),
      [0, 0.18, 0],
    );

    const spreadMat = this.pbrWebpMat(
      "moto_ledger_spread",
      "ledger_kerosene_spread_bc",
      "prop_paper_fiber_n",
      {
        albedoHex: "#cdc2ac",
        roughness: 0.93,
        metallic: 0.0,
        bumpLevel: 0.65,
        clamp: true,
      },
    );
    this.box(bookRoot, "ledger_pages", [0.398, 0.007, 0.314], [0, 0.03, 0], spreadMat);

    // Real-branded STAEDTLER NORIS HB yellow-and-black striped hexagonal pencil beside the ledger
    const pencilMat = this.pbrWebpMat("pencil_staedtler", "pencil_staedtler_bc", null, {
      albedoHex: "#dcd4c4",
      roughness: 0.56,
      metallic: 0.02,
      clamp: true,
    });
    const cedarMat = this.mat("pencil_cedar_cone", "#a87a4e", 0.86, 0.0);
    const eraserMat = this.mat("pencil_eraser_worn", "#a66460", 0.86, 0.0);
    const penRoot = new TransformNode(`moto_pencil_${this.serial++}`, this.scene);
    penRoot.parent = root;
    penRoot.position.set(0.26, 0.784, 0.07);
    penRoot.rotation.set(0, 0.42, 0);
    this.cyl(
      penRoot,
      "moto_pencil_shaft",
      0.0095,
      0.145,
      [0, 0, 0],
      pencilMat,
      [Math.PI / 2, 0, 0],
      6,
    );
    this.cyl(
      penRoot,
      "moto_pencil_ferrule",
      0.01,
      0.018,
      [0, 0, -0.079],
      brass,
      [Math.PI / 2, 0, 0],
      12,
    );
    this.cyl(
      penRoot,
      "moto_pencil_eraser",
      0.009,
      0.012,
      [0, 0, -0.092],
      eraserMat,
      [Math.PI / 2, 0, 0],
      12,
    );
    const woodCone = CreateCylinder(
      `moto_pencil_cone_${this.serial++}`,
      { diameterBottom: 0.009, diameterTop: 0.0024, height: 0.02, tessellation: 10 },
      this.scene,
    );
    woodCone.position.set(0, 0, 0.082);
    woodCone.rotation.x = Math.PI / 2;
    woodCone.material = cedarMat;
    woodCone.parent = penRoot;
    const leadTip = CreateCylinder(
      `moto_pencil_lead_${this.serial++}`,
      { diameterBottom: 0.0024, diameterTop: 0.0005, height: 0.007, tessellation: 8 },
      this.scene,
    );
    leadTip.position.set(0, 0, 0.095);
    leadTip.rotation.x = Math.PI / 2;
    leadTip.material = iron;
    leadTip.parent = penRoot;

    // Real-branded 4L Square CALTEX Home Kerosene metal tin on the lower shelf!
    const caltexMat = this.pbrWebpMat(
      "caltex_kerosene_tin",
      "caltex_kerosene_tin_bc",
      "caltex_kerosene_tin_n",
      {
        albedoHex: "#d8d0c0",
        roughness: 0.5,
        metallic: 0.58,
        bumpLevel: 1.05,
        boxFrontFlip: true,
      },
    );
    const tinShell = this.pbrWebpMat("caltex_tin_shell", "prop_dark_iron_bc", "prop_dark_iron_n", {
      uScale: 1.5,
      vScale: 1.5,
      albedoHex: "#b89f4c",
      roughness: 0.52,
      metallic: 0.65,
      bumpLevel: 0.9,
    });
    const tinRoot = new TransformNode(`moto_caltex_tin_${this.serial++}`, this.scene);
    tinRoot.parent = root;
    tinRoot.position.set(-0.2, 0.249, 0.01);
    tinRoot.rotation.y = 0.18;
    this.uvBox(
      tinRoot,
      "caltex_tin_body",
      [0.165, 0.242, 0.165],
      [0, 0.121, 0],
      tinShell,
      undefined,
      0.35,
    );
    // Crisp real CALTEX Home Kerosine faces on front (+Z) and back (-Z)
    this.box(tinRoot, "caltex_label_f", [0.16, 0.232, 0.002], [0, 0.121, 0.0832], caltexMat);
    this.box(tinRoot, "caltex_label_b", [0.16, 0.232, 0.002], [0, 0.121, -0.0832], caltexMat, [
      0,
      Math.PI,
      0,
    ]);
    // Crimped metal top lip + corner pour neck + knurled brass screw cap + folding steel wire bail handle
    this.box(tinRoot, "caltex_top_seam", [0.172, 0.008, 0.172], [0, 0.243, 0], steel);
    this.cyl(tinRoot, "caltex_neck", 0.028, 0.016, [0.044, 0.252, 0.042], steel, undefined, 14);
    this.cyl(tinRoot, "caltex_cap", 0.034, 0.015, [0.044, 0.264, 0.042], brass, undefined, 16);
    this.tube(
      tinRoot,
      "caltex_wire_handle",
      [
        [-0.046, 0.248, 0],
        [-0.044, 0.285, 0],
        [0.0, 0.292, 0],
        [0.044, 0.285, 0],
        [0.046, 0.248, 0],
      ],
      0.0032,
      steel,
      8,
    );

    // Real-branded vintage CASTROL 2T cylindrical motor-oil tin beside the Caltex kerosene tin!
    const castrolMat = this.pbrWebpMat("castrol_2t_wrap", "castrol_2t_tin", null, {
      albedoHex: "#dad2c4",
      roughness: 0.44,
      metallic: 0.45,
      clamp: true,
    });
    const castrolRoot = new TransformNode(`moto_castrol_tin_${this.serial++}`, this.scene);
    castrolRoot.parent = root;
    castrolRoot.position.set(0.01, 0.249, -0.04);
    castrolRoot.rotation.y = -0.35;
    this.cyl(castrolRoot, "castrol_body", 0.1, 0.165, [0, 0.0825, 0], steel, undefined, 20);
    const castrolSleeve = createLabelSleeve(
      "moto_castrol_sleeve",
      0.0512,
      0.0512,
      0.148,
      22,
      this.scene,
    );
    castrolSleeve.parent = castrolRoot;
    castrolSleeve.position.y = 0.0825;
    castrolSleeve.material = castrolMat;
    this.cyl(castrolRoot, "castrol_rim_t", 0.105, 0.007, [0, 0.165, 0], steel, undefined, 20);
    this.cyl(castrolRoot, "castrol_rim_b", 0.105, 0.007, [0, 0.0035, 0], steel, undefined, 20);
    this.cyl(
      castrolRoot,
      "castrol_cap",
      0.026,
      0.016,
      [0.022, 0.174, 0.012],
      this.mat("castrol_red_cap", "#961a14", 0.42, 0.05),
      undefined,
      14,
    );

    // Detailed antique spun-brass mechanic's pump oil can with domed body, thumb lever & bent spout
    const oilerRoot = new TransformNode(`moto_brass_oiler_${this.serial++}`, this.scene);
    oilerRoot.parent = root;
    oilerRoot.position.set(0.18, 0.249, 0.05);
    oilerRoot.rotation.y = -0.45;
    this.lathe(
      oilerRoot,
      "oiler_dome",
      [
        [0, 0],
        [0.048, 0],
        [0.05, 0.008],
        [0.048, 0.045],
        [0.036, 0.072],
        [0.016, 0.084],
        [0.018, 0.094],
        [0.011, 0.096],
        [0, 0.096],
      ],
      [0, 0, 0],
      brass,
      24,
    );
    this.tube(
      oilerRoot,
      "oiler_spout",
      [
        [0, 0.092, 0],
        [0.006, 0.155, 0],
        [0.022, 0.215, 0],
        [0.044, 0.242, 0],
      ],
      0.0045,
      brass,
      10,
    );
    this.tube(
      oilerRoot,
      "oiler_handle",
      [
        [-0.036, 0.068, 0],
        [-0.078, 0.064, 0],
        [-0.082, 0.028, 0],
        [-0.046, 0.018, 0],
      ],
      0.0045,
      brass,
      8,
    );

    // Over the open book only: as wide as the bench it swallowed the crowbar leaning beside it.
    const hit = this.box(root, "moto_ledger_hit", [0.5, 0.3, 0.42], [-0.04, 0.88, 0.02], teak);
    hit.visibility = 0;
    mergeRigidHierarchy(root);
  }

  // ------------------------------------------------------------------ 1f. Moto Shop Forged Gooseneck Wrecking Crowbar
  buildMotoCrowbar(root: TransformNode): void {
    const iron = this.ironForgedMat();
    const steelEdge = this.steelBrushedMat();
    const paintedShaft = this.pbrWebpMat(
      "crowbar_red_enamel",
      "moto_red_metal_bc",
      "moto_red_metal_n",
      {
        uScale: 2,
        vScale: 4,
        albedoHex: "#a84438",
        roughness: 0.54,
        metallic: 0.45,
        bumpLevel: 1.0,
      },
    );

    // Forged hexagonal gooseneck upper bend & lower foot in blackened iron
    this.tube(
      root,
      "crowbar_lower",
      [
        [-0.14, 0.018, 0.028],
        [-0.095, 0.17, 0.021],
      ],
      0.0145,
      iron,
      6,
    );
    // Scratched red-oxide enamel midsection (classic industrial wrecking bar finish)
    this.tube(
      root,
      "crowbar_painted_mid",
      [
        [-0.095, 0.17, 0.021],
        [-0.01, 0.48, 0.008],
        [0.042, 0.675, 0.002],
      ],
      0.0152,
      paintedShaft,
      6,
    );
    // Forged gooseneck hook curve
    this.tube(
      root,
      "crowbar_gooseneck",
      [
        [0.042, 0.675, 0.002],
        [0.062, 0.745, -0.001],
        [0.098, 0.802, -0.004],
        [0.152, 0.806, -0.008],
        [0.188, 0.788, -0.01],
      ],
      0.0145,
      iron,
      6,
    );
    // Ground bright-steel split nail-puller claws & beveled chisel foot
    this.box(
      root,
      "crowbar_claw_l",
      [0.052, 0.011, 0.015],
      [0.2, 0.784, -0.021],
      steelEdge,
      [0, 0, -0.45],
    );
    this.box(
      root,
      "crowbar_claw_r",
      [0.052, 0.011, 0.015],
      [0.2, 0.784, 0.001],
      steelEdge,
      [0, 0, -0.45],
    );
    this.box(
      root,
      "crowbar_chisel",
      [0.05, 0.012, 0.036],
      [-0.152, 0.012, 0.03],
      steelEdge,
      [0, 0, 0.35],
    );

    const hit = this.box(root, "crowbar_hit", [0.46, 0.88, 0.34], [0.02, 0.42, 0], iron);
    hit.visibility = 0;
    mergeRigidHierarchy(root);
  }

  // ------------------------------------------------------------------ 2. Brick Well Bucket Rig, Craggy Laterite Boulder & Grapple Hook
  buildWellRig(
    root: TransformNode,
    ropeTopLocal = 3.23,
    basketOffsetLocal: readonly [number, number, number] = [-2.67, 1.18, 0.96],
  ): WellRigHandles {
    const wetWood = this.darkHardwoodMat();
    const iron = this.ironForgedMat();
    const rope = this.ropeMat();
    const water = this.mat("well_dark_water", "#0b1416", 0.06, 0.14);

    const sweepNode = new TransformNode(`well_sweep_pivot_${this.serial++}`, this.scene);
    sweepNode.parent = root;
    sweepNode.position.set(basketOffsetLocal[0], basketOffsetLocal[1], basketOffsetLocal[2]);

    const attachedWeightNode = new TransformNode(
      `well_attached_weight_${this.serial++}`,
      this.scene,
    );
    attachedWeightNode.parent = sweepNode;
    attachedWeightNode.position.set(0, 0.04, 0);
    this.buildLateriteBoulder(attachedWeightNode, 0.78);

    const bucketNode = new TransformNode(`well_bucket_rig_${this.serial++}`, this.scene);
    bucketNode.parent = root;
    bucketNode.position.set(0, 0.34, 0);

    // Tapered waterlogged Cambodian hardwood stave bucket + vertical stave seams
    this.lathe(
      bucketNode,
      "well_bucket_body",
      [
        [0.0, -0.17],
        [0.14, -0.17],
        [0.176, 0.17],
        [0.16, 0.17],
        [0.125, -0.14],
        [0.0, -0.14],
      ],
      [0, 0, 0],
      wetWood,
      24,
    );
    // Dark glistening well water inside bucket
    this.cyl(bucketNode, "well_bucket_water", 0.3, 0.015, [0, 0.09, 0], water, undefined, 20);
    // Twin hand-riveted forged iron barrel hoops + bolted ear lugs + arched iron bail handle
    for (const [hy, rad] of [
      [-0.085, 0.155],
      [0.095, 0.173],
    ]) {
      const hoop = CreateTorus(
        `well_hoop_${this.serial++}`,
        { diameter: rad * 2, thickness: 0.016, tessellation: 24 },
        this.scene,
      );
      hoop.position.y = hy;
      hoop.scaling.y = 1.65;
      hoop.material = iron;
      hoop.parent = bucketNode;
      // Rivet overlap boss
      this.box(bucketNode, "well_hoop_rivet", [0.016, 0.022, 0.012], [0, hy, rad + 0.004], iron);
    }
    for (const sx of [-0.172, 0.172]) {
      this.box(bucketNode, "well_bail_ear", [0.014, 0.065, 0.032], [sx, 0.16, 0], iron);
      this.cyl(
        bucketNode,
        "well_bail_rivet",
        0.012,
        0.024,
        [sx, 0.15, 0],
        iron,
        [0, 0, Math.PI / 2],
        8,
      );
    }
    this.tube(
      bucketNode,
      "well_bail",
      [
        [-0.172, 0.175, 0],
        [-0.145, 0.285, 0],
        [0.0, 0.335, 0],
        [0.145, 0.285, 0],
        [0.172, 0.175, 0],
      ],
      0.01,
      iron,
      10,
    );
    // Twisted hemp whipping knot anchoring haul rope to bail
    const bailKnot = CreateTorus(
      `well_bail_knot_${this.serial++}`,
      { diameter: 0.042, thickness: 0.018, tessellation: 14 },
      this.scene,
    );
    bailKnot.position.set(0, 0.34, 0);
    bailKnot.rotation.x = Math.PI / 2;
    bailKnot.material = rope;
    bailKnot.parent = bucketNode;

    const attachedHookNode = new TransformNode(`well_attached_hook_${this.serial++}`, this.scene);
    attachedHookNode.parent = bucketNode;
    attachedHookNode.position.set(0, 0.36, 0);
    this.buildGrappleMetal(attachedHookNode, 0.65);

    // Empty anchor kept for WellRigHandles compatibility (wet hair strands removed from inside bucket).
    const wetHairNode = new TransformNode(`well_bucket_wet_hair_${this.serial++}`, this.scene);
    wetHairNode.parent = bucketNode;
    wetHairNode.setEnabled(false);

    // Glossy water droplets dripping off the raised bucket bottom back into the well shaft
    const dropMat = this.mat("well_water_drop", "#7aa0a8", 0.05, 0.1, "#1c3035");
    dropMat.alpha = 0.68;
    dropMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    const dripDrops: Mesh[] = [];
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const r = 0.05 + (i % 2) * 0.055;
      const drop = CreateSphere(
        `well_drip_${this.serial++}`,
        { diameter: 1, segments: 6 },
        this.scene,
      );
      drop.scaling.set(0.011, 0.032, 0.011);
      drop.position.set(Math.cos(a) * r, -0.22, Math.sin(a) * r);
      drop.material = dropMat;
      drop.isPickable = false;
      drop.parent = bucketNode;
      drop.setEnabled(false);
      dripDrops.push(drop);
    }

    this.cyl(root, "well_rope_lashing", 0.054, 0.082, [0, ropeTopLocal, 0], rope, undefined, 14);

    const initialLen = Math.max(0.25, ropeTopLocal - 0.64);
    const ropeMesh = this.cyl(
      root,
      "well_haul_rope",
      0.022,
      1.4,
      [0, 0.64 + initialLen * 0.5, 0],
      rope,
      undefined,
      12,
    );
    ropeMesh.scaling.y = initialLen / 1.4;

    const pickup = this.cyl(
      root,
      "well_rim_pickup",
      3.4,
      1.7,
      [0, 0.95, 0],
      wetWood,
      undefined,
      16,
    );
    pickup.visibility = 0;
    mergeRigidHierarchy(attachedWeightNode);
    mergeRigidHierarchy(attachedHookNode);
    mergeRigidHierarchy(wetHairNode);
    mergeRigidHierarchy(bucketNode, {
      skip: (m) =>
        m.isDescendantOf(attachedHookNode) ||
        m.isDescendantOf(wetHairNode) ||
        dripDrops.includes(m),
    });

    return {
      sweepNode,
      bucketNode,
      ropeMesh,
      attachedWeightNode,
      attachedHookNode,
      pickup,
      wetHairNode,
      dripDrops,
    };
  }

  /**
   * 1932 colonial rosewood & turned-brass regulator wall-clock pendulum recovered from the well:
   * real CC0 scanned antique brass patina, rosewood central spine, forged steel suspension hook,
   * lathe-turned double-convex brass bob with stepped bezel, and threaded bottom rating nut.
   */
  buildWellPendulumPickup(root: TransformNode): void {
    const brass = this.pbrWebpMat(
      "well_pendulum_brass_pbr",
      "aged_brass_patina_bc",
      "aged_brass_patina_n",
      {
        uScale: 2.0,
        vScale: 2.0,
        albedoHex: "#cfa95c",
        roughness: 0.25,
        metallic: 0.9,
        bumpLevel: 1.05,
        clearCoat: 0.28,
        clearCoatRough: 0.22,
      },
    );
    const darkBronze = this.pbrWebpMat(
      "well_pendulum_bronze_pbr",
      "aged_brass_patina_bc",
      "aged_brass_patina_n",
      {
        uScale: 2.4,
        vScale: 2.4,
        albedoHex: "#7c5f32",
        roughness: 0.42,
        metallic: 0.84,
        bumpLevel: 1.25,
        clearCoat: 0.16,
        clearCoatRough: 0.34,
      },
    );
    const rosewood = this.pbrWebpMat(
      "well_pendulum_rosewood_pbr",
      "prop_teak_aged_bc",
      "prop_teak_aged_n",
      {
        uScale: 1.5,
        vScale: 1.5,
        albedoHex: "#5d3b27",
        roughness: 0.58,
        metallic: 0.02,
        bumpLevel: 1.15,
        clearCoat: 0.24,
        clearCoatRough: 0.32,
      },
    );
    const forgedSteel = this.pbrWebpMat(
      "well_pendulum_steel_pbr",
      "forged_iron_bc",
      "forged_iron_n",
      {
        uScale: 2.0,
        vScale: 2.0,
        albedoHex: "#52504e",
        roughness: 0.44,
        metallic: 0.88,
        bumpLevel: 1.1,
      },
    );

    const prop = new TransformNode(`well_pendulum_mesh_${this.serial++}`, this.scene);
    prop.parent = root;
    // Seated cleanly flush on the brick coping (lenticular bob half-thickness ~0.019 m)
    prop.position.set(0, 0.019, 0);
    prop.rotation.set(0.015, 0.22, -0.015);

    // Central colonial rosewood shaft spine (matching the upstairs rosewood wall clock)
    this.box(prop, "well_pendulum_spine", [0.011, 0.008, 0.255], [0, 0.001, -0.028], rosewood);

    // Slender flanking turned-brass lyre rods
    for (const sx of [-0.017, 0.017]) {
      this.cyl(
        prop,
        "well_pendulum_lyre_rod",
        0.0052,
        0.225,
        [sx, 0, -0.032],
        brass,
        [Math.PI / 2, 0, 0],
        14,
      );
      // Tiny decorative end collars where each lyre rod meets the bridges
      for (const cz of [-0.142, 0.056]) {
        this.cyl(
          prop,
          "well_pendulum_rod_collar",
          0.0085,
          0.008,
          [sx, 0, cz],
          darkBronze,
          [Math.PI / 2, 0, 0],
          12,
        );
      }
    }

    // Two sculpted bronze lyre cross-bridges + upper regulation collar
    for (const [bz, w] of [
      [-0.142, 0.044],
      [-0.042, 0.046],
      [0.056, 0.048],
    ] as const) {
      this.box(prop, "well_pendulum_bridge", [w, 0.0095, 0.011], [0, 0.001, bz], darkBronze);
      this.box(prop, "well_pendulum_bridge_trim", [w * 0.82, 0.0115, 0.005], [0, 0.001, bz], brass);
    }

    // Forged steel upper suspension spring bar + crisp mounting eyelet loop
    this.box(
      prop,
      "well_pendulum_spring_tab",
      [0.008, 0.003, 0.028],
      [0, 0.001, -0.165],
      forgedSteel,
    );
    const eyelet = CreateTorus(
      `well_pendulum_eyelet_${this.serial++}`,
      { diameter: 0.022, thickness: 0.0042, tessellation: 20 },
      this.scene,
    );
    eyelet.position.set(0, 0.001, -0.184);
    eyelet.material = forgedSteel;
    eyelet.parent = prop;

    // Lathe-turned double-convex lenticular antique brass bob (clean 40-segment profile)
    const bob = this.lathe(
      prop,
      "well_pendulum_bob",
      [
        [0.0, -0.018],
        [0.026, -0.017],
        [0.05, -0.0135],
        [0.066, -0.0075],
        [0.072, -0.0025],
        [0.072, 0.0025],
        [0.066, 0.0075],
        [0.05, 0.0135],
        [0.026, 0.017],
        [0.0, 0.018],
      ],
      [0, 0.001, 0.116],
      brass,
      40,
    );
    bob.isPickable = true;

    // Outer stepped antique bronze bezel lip + subtle concentric center medallion ring
    const bobBezel = CreateTorus(
      `well_pendulum_bezel_${this.serial++}`,
      { diameter: 0.143, thickness: 0.0068, tessellation: 36 },
      this.scene,
    );
    bobBezel.position.set(0, 0.001, 0.116);
    bobBezel.material = darkBronze;
    bobBezel.parent = prop;

    const bobInnerRing = CreateTorus(
      `well_pendulum_medallion_${this.serial++}`,
      { diameter: 0.092, thickness: 0.0032, tessellation: 32 },
      this.scene,
    );
    bobInnerRing.position.set(0, 0.0125, 0.116);
    bobInnerRing.material = darkBronze;
    bobInnerRing.parent = prop;

    // Threaded steel rating spindle + knurled brass rating nut + turned finial tip
    this.cyl(
      prop,
      "well_pendulum_spindle",
      0.0055,
      0.036,
      [0, 0.001, 0.194],
      forgedSteel,
      [Math.PI / 2, 0, 0],
      12,
    );
    this.cyl(
      prop,
      "well_pendulum_rating_nut",
      0.017,
      0.013,
      [0, 0.001, 0.195],
      brass,
      [Math.PI / 2, 0, 0],
      18,
    );
    this.cyl(
      prop,
      "well_pendulum_finial",
      0.009,
      0.012,
      [0, 0.001, 0.21],
      darkBronze,
      [Math.PI / 2, 0, 0],
      14,
    );

    const hit = this.box(root, "well_pendulum_hit", [0.42, 0.32, 0.44], [0, 0.12, 0], brass);
    hit.visibility = 0;
    mergeRigidHierarchy(prop);
  }

  /**
   * Handcrafted antique Khmer hammered bronze/brass offering bowl (`ផ្តិល`) brimming with
   * deep, still, mirror-dark well water (real scanned aged-brass patina PBR + subtle procedural
   * liquid depth & micro-ripple surface, zero cartoon painted rings).
   */
  buildWellWaterBowlPickup(root: TransformNode): void {
    const bowlBrass = this.pbrWebpMat(
      "well_bowl_brass_pbr",
      "aged_brass_patina_bc",
      "aged_brass_patina_n",
      {
        uScale: 2.4,
        vScale: 2.4,
        albedoHex: "#ba914d",
        roughness: 0.34,
        metallic: 0.86,
        bumpLevel: 1.3,
        clearCoat: 0.24,
        clearCoatRough: 0.26,
      },
    );
    const bowlTrim = this.pbrWebpMat(
      "well_bowl_trim_pbr",
      "aged_brass_patina_bc",
      "aged_brass_patina_n",
      {
        uScale: 3.0,
        vScale: 3.0,
        albedoHex: "#7b5e30",
        roughness: 0.44,
        metallic: 0.82,
        bumpLevel: 1.4,
      },
    );
    const wetInnerBrass = this.pbrWebpMat(
      "well_bowl_wet_inner_pbr",
      "aged_brass_patina_bc",
      "aged_brass_patina_n",
      {
        uScale: 2.2,
        vScale: 2.2,
        albedoHex: "#5d4624",
        roughness: 0.16,
        metallic: 0.84,
        bumpLevel: 0.9,
        clearCoat: 0.72,
        clearCoatRough: 0.08,
      },
    );

    // Photorealistic still dark well water with subtle radial depth gradient & fine micro-ripples
    let darkWater = this.mats.get("well_bowl_water_real");
    if (!darkWater) {
      darkWater = new PBRMaterial("M_vp_well_bowl_water_real", this.scene);
      const tex = new DynamicTexture("T_vp_well_water_bc", 256, this.scene, true);
      const ctx = tex.getContext();
      const grad = ctx.createRadialGradient(128, 128, 12, 128, 128, 126);
      grad.addColorStop(0.0, "#030709");
      grad.addColorStop(0.58, "#060e12");
      grad.addColorStop(0.86, "#0b171b");
      grad.addColorStop(0.96, "#16262a");
      grad.addColorStop(1.0, "#0a1112");
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 256, 256);
      // Very faint natural specular micro-disturbance (barely perceptible stillness, never a cartoon ring)
      ctx.strokeStyle = "rgba(180, 210, 215, 0.045)";
      ctx.lineWidth = 1.5;
      for (const r of [42, 74, 102]) {
        ctx.beginPath();
        ctx.arc(128, 128, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      tex.update();
      this.textures.push(tex);
      darkWater.albedoTexture = tex;
      darkWater.albedoColor = new Color3(0.85, 0.92, 0.96);
      darkWater.roughness = 0.03;
      darkWater.metallic = 0.08;
      darkWater.clearCoat.isEnabled = true;
      darkWater.clearCoat.intensity = 1.0;
      darkWater.clearCoat.roughness = 0.02;
      darkWater.maxSimultaneousLights = 8;
      this.mats.set("well_bowl_water_real", darkWater);
    }

    const prop = new TransformNode(`well_water_bowl_mesh_${this.serial++}`, this.scene);
    prop.parent = root;

    // 40-segment authentic Khmer footed bronze `Phtel` outer profile with stepped foot & graceful belly
    this.lathe(
      prop,
      "well_water_bowl_outer",
      [
        [0.0, 0.0],
        [0.058, 0.0],
        [0.062, 0.008],
        [0.056, 0.015],
        [0.047, 0.022],
        [0.068, 0.035],
        [0.094, 0.058],
        [0.106, 0.082],
        [0.111, 0.099],
        [0.106, 0.105],
        [0.099, 0.101],
      ],
      [0, 0, 0],
      bowlBrass,
      40,
    );

    // Darkened wet interior wall lining above and below the water meniscus
    this.lathe(
      prop,
      "well_water_bowl_inner",
      [
        [0.099, 0.101],
        [0.094, 0.086],
        [0.084, 0.056],
        [0.05, 0.024],
        [0.0, 0.022],
      ],
      [0, 0, 0],
      wetInnerBrass,
      40,
    );

    // Subtle antique patinated bronze waist bead & turned rim beading
    const footBand = CreateTorus(
      `well_water_bowl_foot_band_${this.serial++}`,
      { diameter: 0.096, thickness: 0.006, tessellation: 32 },
      this.scene,
    );
    footBand.position.y = 0.022;
    footBand.material = bowlTrim;
    footBand.parent = prop;

    const shoulderBand = CreateTorus(
      `well_water_bowl_shoulder_band_${this.serial++}`,
      { diameter: 0.21, thickness: 0.0055, tessellation: 36 },
      this.scene,
    );
    shoulderBand.position.y = 0.083;
    shoulderBand.material = bowlTrim;
    shoulderBand.parent = prop;

    const rim = CreateTorus(
      `well_water_bowl_rim_${this.serial++}`,
      { diameter: 0.214, thickness: 0.0085, tessellation: 40 },
      this.scene,
    );
    rim.position.y = 0.102;
    rim.material = bowlBrass;
    rim.parent = prop;

    // Still, mirror-dark well water disc tucked flush against the wet interior wall
    this.cyl(prop, "well_water_bowl_liquid", 0.191, 0.004, [0, 0.087, 0], darkWater, undefined, 40);

    const hit = this.box(root, "well_water_bowl_hit", [0.42, 0.34, 0.42], [0, 0.14, 0], bowlBrass);
    hit.visibility = 0;
    mergeRigidHierarchy(prop);
  }

  buildWellWeight(root: TransformNode): void {
    this.buildLateriteBoulder(root, 1.0);
    const hit = this.box(
      root,
      "well_weight_hit",
      [0.6, 0.55, 0.6],
      [0, 0.24, 0],
      this.lateriteMat(),
    );
    hit.visibility = 0;
    mergeRigidHierarchy(root);
  }

  /**
   * A block of laterite the size of a pumpkin, rust-red and pitted, bound in a cross sling and a
   * belly band of three-strand hemp that lie on its skin wherever they go (no rope floats off it
   * or sinks into it), knotted on the crown under an iron lifting ring.
   */
  private buildLateriteBoulder(parent: TransformNode, scale: number): void {
    const stone = this.pbrWebpMat("laterite_block", "sh_laterite_bc", "sh_laterite_n", {
      uScale: 1,
      vScale: 1,
      albedoHex: "#d8c4b4",
      roughness: 0.95,
      metallic: 0.0,
      bumpLevel: 1.1,
    });
    const rope = this.pbrWebpMat("hemp_three_strand", "vd_rope_bc", "vd_rope_n", {
      uScale: 1,
      vScale: 30,
      albedoHex: "#a8977c",
      roughness: 0.96,
      metallic: 0.0,
      bumpLevel: 1.2,
    });
    const iron = this.ironForgedMat();

    // The block's skin, as a radius in any direction from its heart: broad facets, chisel
    // hollows and pits, a flat seat where it rests on the ground.
    const heart = 0.135 * scale;
    const crag = (nx: number, ny: number, nz: number): number =>
      1.0 +
      0.12 * Math.sin(nx * 3.7 + ny * 2.1 + 0.6) * Math.cos(nz * 3.4 - 0.5) +
      0.06 * Math.sin(nx * 7.2 - nz * 6.5 + ny * 4.3) +
      0.03 * Math.cos(ny * 11.4 + Math.atan2(nz, nx) * 5.0);
    const seat = 0.008 * scale;
    const skin = (nx: number, ny: number, nz: number): Vector3 => {
      const c = crag(nx, ny, nz);
      const p = new Vector3(
        nx * 0.21 * c * scale,
        ny * 0.145 * c * scale + heart,
        nz * 0.185 * c * scale,
      );
      if (p.y < seat) p.y = seat + (p.y - seat) * 0.15;
      return p;
    };

    const latSegs = 20;
    const lonSegs = 28;
    const positions: number[] = [];
    const indices: number[] = [];
    const uvs: number[] = [];
    for (let i = 0; i <= latSegs; i++) {
      const v = i / latSegs;
      const phi = v * Math.PI;
      for (let j = 0; j <= lonSegs; j++) {
        const u = j / lonSegs;
        const theta = u * Math.PI * 2;
        const p = skin(
          Math.sin(phi) * Math.cos(theta),
          Math.cos(phi),
          Math.sin(phi) * Math.sin(theta),
        );
        positions.push(p.x, p.y, p.z);
        // About a 0.3 m repeat round the waist; the pinch at the crown is under the knot.
        uvs.push(u * 4.0 * scale, v * 2.0 * scale);
        if (i < latSegs && j < lonSegs) {
          const a = i * (lonSegs + 1) + j;
          const b = a + lonSegs + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    const data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    data.normals = normals;
    data.uvs = uvs;
    const rock = new Mesh(`laterite_boulder_${this.serial++}`, this.scene);
    data.applyToMesh(rock);
    rock.material = stone;
    rock.parent = parent;

    // A rope round the block along a great circle through `a` and `b` (unit directions),
    // laid on its skin: each point is the skin under it pushed out by the rope's own radius.
    const ropeR = 0.0105 * scale;
    const wrap = (name: string, a: Vector3, b: Vector3, radius: number, steps = 40): void => {
      const pts: [number, number, number][] = [];
      for (let k = 0; k <= steps; k++) {
        const t = (k / steps) * Math.PI * 2;
        const n = a
          .scale(Math.cos(t))
          .addInPlace(b.scale(Math.sin(t)))
          .normalize();
        const p = skin(n.x, n.y, n.z);
        const out = p.subtract(new Vector3(0, heart, 0));
        const len = out.length();
        const at = len > 1e-4 ? p.add(out.scale((radius * 0.92) / len)) : p;
        pts.push([at.x, Math.max(radius * 0.6, at.y), at.z]);
      }
      this.tube(parent, name, pts, radius, rope, 8);
    };
    // The sling: two loops crossing under the block and over its crown, a quarter turn apart.
    for (const yaw of [0.12, Math.PI / 2 + 0.15])
      wrap(
        "weight_rope_sling",
        new Vector3(Math.cos(yaw), 0, Math.sin(yaw)),
        new Vector3(0, 1, 0),
        ropeR,
      );
    // The belly band holds the sling's loops where they cross the waist.
    wrap("weight_rope_waist", new Vector3(1, 0, 0), new Vector3(0, 0, 1), ropeR * 1.15, 48);

    // The knot on the crown, sitting on the skin, and the iron ring tied into it.
    const crown = skin(0, 1, 0);
    const knot = CreateSphere(
      `weight_knot_${this.serial++}`,
      { diameter: 0.064 * scale, segments: 10 },
      this.scene,
    );
    knot.scaling.set(1.15, 0.7, 1.05);
    knot.position.set(crown.x, crown.y + 0.012 * scale, crown.z);
    knot.material = rope;
    knot.parent = parent;

    const ring = CreateTorus(
      `weight_iron_ring_${this.serial++}`,
      { diameter: 0.11 * scale, thickness: 0.016 * scale, tessellation: 18 },
      this.scene,
    );
    ring.position.set(crown.x, crown.y + 0.012 * scale + 0.055 * scale, crown.z);
    ring.rotation.set(Math.PI / 2, 0.3, 0);
    ring.material = iron;
    ring.parent = parent;
  }

  private buildGrappleMetal(parent: TransformNode, scale: number): void {
    const iron = this.ironForgedMat();
    const steel = this.steelBrushedMat();
    // Forged octagonal shank + lower weld collar + shackle ring
    this.cyl(
      parent,
      "grapple_shank",
      0.026 * scale,
      0.31 * scale,
      [0, 0.155 * scale, 0],
      iron,
      undefined,
      8,
    );
    this.cyl(
      parent,
      "grapple_collar",
      0.044 * scale,
      0.036 * scale,
      [0, 0.035 * scale, 0],
      iron,
      undefined,
      10,
    );
    const eye = CreateTorus(
      `grapple_eye_${this.serial++}`,
      { diameter: 0.072 * scale, thickness: 0.015 * scale, tessellation: 16 },
      this.scene,
    );
    eye.position.set(0, 0.325 * scale, 0);
    eye.rotation.x = Math.PI / 2;
    eye.material = iron;
    eye.parent = parent;
    // Three sweeping forged grappling flukes with barbed triangular anchor palms
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      this.tube(
        parent,
        `grapple_fluke_${i}`,
        [
          [0, 0.025 * scale, 0],
          [ca * 0.068 * scale, -0.012 * scale, sa * 0.068 * scale],
          [ca * 0.132 * scale, 0.028 * scale, sa * 0.132 * scale],
          [ca * 0.148 * scale, 0.102 * scale, sa * 0.148 * scale],
        ],
        0.0115 * scale,
        iron,
        8,
      );
      // Sharpened steel arrow-barb fluke tip
      const barb = CreateCylinder(
        `grapple_barb_${i}_${this.serial++}`,
        {
          diameterBottom: 0.034 * scale,
          diameterTop: 0.002 * scale,
          height: 0.052 * scale,
          tessellation: 4,
        },
        this.scene,
      );
      barb.position.set(ca * 0.148 * scale, 0.115 * scale, sa * 0.148 * scale);
      barb.rotation.set(sa * 0.25, -a, -ca * 0.25);
      barb.material = steel;
      barb.parent = parent;
    }
  }

  buildWellHook(root: TransformNode): void {
    const rope = this.ropeMat();
    // Realistic continuous multi-turn spiral hemp rope coil with natural loose tail end (NOT 3 donuts!)
    const coilPts: [number, number, number][] = [];
    const totalSteps = 84;
    for (let i = 0; i <= totalSteps; i++) {
      const t = i / totalSteps;
      const turns = 3.85;
      const ang = t * turns * Math.PI * 2;
      const layer = Math.floor(t * 2.2);
      const rad = 0.185 - ((t * 2.2) % 1) * 0.072 + Math.sin(ang * 2) * 0.005;
      const y = 0.018 + layer * 0.026 + Math.sin(ang * 3 + layer) * 0.0025;
      coilPts.push([Math.cos(ang) * rad, y, Math.sin(ang) * rad]);
    }
    // Trailing loose whipped rope end resting out on the floorboards
    coilPts.push([0.19, 0.022, 0.14], [0.25, 0.018, 0.18], [0.29, 0.016, 0.15]);
    this.tube(root, "hook_spiral_rope", coilPts, 0.0155, rope, 10);

    // Hemp lashing collar tying the coil together on one side
    const tie = CreateTorus(
      `hook_coil_tie_${this.serial++}`,
      { diameter: 0.088, thickness: 0.014, tessellation: 14 },
      this.scene,
    );
    tie.position.set(-0.155, 0.038, 0.0);
    tie.rotation.y = Math.PI / 2;
    tie.material = rope;
    tie.parent = root;

    const hookHolder = new TransformNode(`hook_metal_tilt_${this.serial++}`, this.scene);
    hookHolder.parent = root;
    hookHolder.position.set(0.02, 0.085, 0.01);
    hookHolder.rotation.set(0.42, 0.55, 0.25);
    this.buildGrappleMetal(hookHolder, 1.0);

    const hit = this.box(root, "well_hook_hit", [0.65, 0.55, 0.65], [0, 0.22, 0], rope);
    hit.visibility = 0;
    mergeRigidHierarchy(root);
  }

  // ------------------------------------------------------------------ 3. Curled Torn Betel Diagram, Sacred Thread, Marigold Dish & 3 Ward Stations
  buildTornDrawing(root: TransformNode): void {
    const teak = this.teakMat();
    const realCrate = this.scene.getMeshByName("r6_servants_torn_crate");
    let pageY = 0.343;
    if (realCrate) {
      realCrate.computeWorldMatrix(true);
      const crateTopWorld = realCrate.getBoundingInfo().boundingBox.maximumWorld.y;
      pageY = Math.max(0.28, crateTopWorld - root.position.y + 0.004);
    } else {
      this.uvBox(root, "torn_crate", [0.54, 0.34, 0.44], [0, 0.17, 0], teak, undefined, 0.45);
    }

    const pageMat = new PBRMaterial(`M_vp_torn_betel_half_${this.serial++}`, this.scene);
    const pageTex = new Texture(
      villageBrandTextureUrl("kanha_torn_half_real"),
      this.scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    pageTex.wrapU = Texture.CLAMP_ADDRESSMODE;
    pageTex.wrapV = Texture.CLAMP_ADDRESSMODE;
    pageTex.anisotropicFilteringLevel = 4;
    const bumpTex = new Texture(
      villageBrandTextureUrl("paper_fiber_n"),
      this.scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    bumpTex.level = 0.85;
    this.externalTextures.push(pageTex, bumpTex);
    pageMat.albedoTexture = pageTex;
    pageMat.bumpTexture = bumpTex;
    pageMat.albedoColor = new Color3(0.84, 0.81, 0.76);
    pageMat.roughness = 0.94;
    pageMat.metallic = 0.0;
    pageMat.backFaceCulling = false;
    pageMat.twoSidedLighting = true;
    pageMat.maxSimultaneousLights = 8;
    this.mats.set(`torn_betel_half_${this.serial}`, pageMat);

    // Sculpted creased paper mesh with subtly curled damp corners resting naturally on the crate
    const nx = 10;
    const nz = 12;
    const w = 0.28;
    const d = 0.34;
    const positions: number[] = [];
    const indices: number[] = [];
    const uvs: number[] = [];
    for (let iz = 0; iz <= nz; iz++) {
      const v = iz / nz;
      for (let ix = 0; ix <= nx; ix++) {
        const u = ix / nx;
        const x = (u - 0.5) * w;
        const z = (v - 0.5) * d;
        const edgeX = Math.abs(u - 0.5) * 2;
        const edgeZ = Math.abs(v - 0.5) * 2;
        const cornerCurl = Math.pow(edgeX * edgeZ, 2.2) * 0.008;
        const foldCrease = Math.exp(-Math.pow((v - 0.52) / 0.07, 2)) * 0.0028;
        const ripple = Math.sin(u * 9 + v * 5) * 0.0009;
        positions.push(x, cornerCurl + foldCrease + ripple, z);
        uvs.push(u, 1 - v);
        if (ix < nx && iz < nz) {
          const k = iz * (nx + 1) + ix;
          indices.push(k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1);
        }
      }
    }
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    const vd = new VertexData();
    vd.positions = positions;
    vd.indices = indices;
    vd.normals = normals;
    vd.uvs = uvs;
    const sheet = new Mesh(`torn_kanha_page_${this.serial++}`, this.scene);
    vd.applyToMesh(sheet);
    sheet.position.set(0, pageY, 0);
    sheet.rotation.y = -0.22;
    sheet.material = pageMat;
    sheet.parent = root;

    const hit = this.box(root, "torn_drawing_hit", [0.6, 0.55, 0.5], [0, pageY, 0], teak);
    hit.visibility = 0;
    mergeRigidHierarchy(root);
  }

  /** Realistic aged handmade Khmer temple offering note left by the monks on the funeral table. */
  buildWardGuideNote(root: TransformNode): void {
    const W = 1024;
    const H = 1280;
    const tex = new DynamicTexture(
      `T_vp_ward_guide_note_${this.serial++}`,
      { width: W, height: H },
      this.scene,
      true,
    );
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;

    // 1. Aged handmade Cambodian mulberry-bark temple paper with warm organic patina
    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#eadab4");
    bg.addColorStop(0.45, "#dfd0a6");
    bg.addColorStop(0.82, "#d1bc8d");
    bg.addColorStop(1, "#bfa574");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Deterministic mulberry fibers, subtle age foxing spots, & warm incense-ash speckles
    let seed = 884217;
    const nextRand = () => {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 1100; i++) {
      const fx = nextRand() * W;
      const fy = nextRand() * H;
      const fl = 14 + nextRand() * 44;
      const fa = (nextRand() - 0.5) * 0.55;
      ctx.strokeStyle = nextRand() > 0.45 ? "rgba(128, 96, 56, 0.10)" : "rgba(255, 248, 228, 0.14)";
      ctx.lineWidth = 1 + nextRand() * 1.4;
      ctx.beginPath();
      ctx.moveTo(fx, fy);
      ctx.lineTo(fx + Math.cos(fa) * fl, fy + Math.sin(fa) * fl);
      ctx.stroke();
    }
    for (let i = 0; i < 140; i++) {
      ctx.fillStyle = `rgba(${95 + Math.floor(nextRand() * 40)}, ${64 + Math.floor(nextRand() * 28)}, 32, ${0.05 + nextRand() * 0.12})`;
      ctx.beginPath();
      ctx.arc(nextRand() * W, nextRand() * H, 2 + nextRand() * 9, 0, Math.PI * 2);
      ctx.fill();
    }
    // Warm aged edge vignette & subtle beeswax stain in the bottom-left corner
    const edgeVig = ctx.createRadialGradient(
      W * 0.5,
      H * 0.5,
      W * 0.34,
      W * 0.5,
      H * 0.5,
      H * 0.72,
    );
    edgeVig.addColorStop(0, "rgba(105, 72, 34, 0)");
    edgeVig.addColorStop(1, "rgba(96, 62, 28, 0.28)");
    ctx.fillStyle = edgeVig;
    ctx.fillRect(0, 0, W, H);
    const wax = ctx.createRadialGradient(185, 1085, 8, 185, 1085, 86);
    wax.addColorStop(0, "rgba(164, 118, 52, 0.28)");
    wax.addColorStop(1, "rgba(164, 118, 52, 0)");
    ctx.fillStyle = wax;
    ctx.fillRect(90, 990, 190, 190);

    // 2. Crisp traditional Khmer double-ruled frame with subtle diamond corner ornaments (no circles)
    ctx.strokeStyle = "rgba(86, 54, 28, 0.55)";
    ctx.lineWidth = 6;
    ctx.strokeRect(48, 48, W - 96, H - 96);
    ctx.lineWidth = 2;
    ctx.strokeRect(66, 66, W - 132, H - 132);
    ctx.fillStyle = "rgba(116, 48, 30, 0.65)";
    for (const [dx, dy] of [
      [66, 66],
      [W - 66, 66],
      [66, H - 66],
      [W - 66, H - 66],
    ] as const) {
      ctx.beginPath();
      ctx.moveTo(dx, dy - 12);
      ctx.lineTo(dx + 12, dy);
      ctx.lineTo(dx, dy + 12);
      ctx.lineTo(dx - 12, dy);
      ctx.closePath();
      ctx.fill();
    }

    // 3. Soft 3D-shaded horizontal fold crease across the middle of the paper
    const fold = ctx.createLinearGradient(0, H * 0.485, 0, H * 0.515);
    fold.addColorStop(0, "rgba(62, 38, 18, 0)");
    fold.addColorStop(0.45, "rgba(62, 38, 18, 0.24)");
    fold.addColorStop(0.55, "rgba(255, 246, 224, 0.28)");
    fold.addColorStop(1, "rgba(62, 38, 18, 0)");
    ctx.fillStyle = fold;
    ctx.fillRect(32, H * 0.485, W - 64, H * 0.03);

    // 4. Temple calligraphy header (Khmer + simple English subtitle) with ornate rule
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(128, 38, 28, 0.88)";
    ctx.font = "bold 46px Georgia, serif";
    ctx.fillText("កំណត់ត្រាតង្វាយ · លោកសង្ឃ", W * 0.5, 160);
    ctx.fillStyle = "rgba(44, 28, 16, 0.9)";
    ctx.font = "bold 42px Georgia, serif";
    ctx.fillText("YARD SHRINE OFFERINGS", W * 0.5, 226);

    ctx.strokeStyle = "rgba(92, 56, 30, 0.48)";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(120, 266);
    ctx.lineTo(W - 120, 266);
    ctx.stroke();

    // 5. Neat three-row shrine offering ledger with delicate ink dividers and vermilion incense sticks
    ctx.textAlign = "left";
    const rows: [string, string, string, number][] = [
      ["1. Neak Ta Shrine", "Offer: Well Water", "3 incense sticks", 3],
      ["2. Family Stupas", "Offer: White Thread", "3 incense sticks", 3],
      ["3. Old Burnt Stove", "Offer: Marigold Flowers", "1 incense stick", 1],
    ];
    rows.forEach(([place, offering, countLabel, sticks], i) => {
      const y = 374 + i * 246;
      if (i > 0) {
        ctx.strokeStyle = "rgba(96, 62, 34, 0.26)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(116, y - 82);
        ctx.lineTo(W - 116, y - 82);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(34, 21, 12, 0.92)";
      ctx.font = "bold 44px Georgia, serif";
      ctx.fillText(place, 120, y);

      ctx.fillStyle = "rgba(62, 40, 22, 0.86)";
      ctx.font = "36px Georgia, serif";
      ctx.fillText(offering, 152, y + 58);

      ctx.fillStyle = "rgba(132, 40, 28, 0.82)";
      ctx.font = "italic 30px Georgia, serif";
      ctx.fillText(countLabel, 152, y + 108);

      // Crisp hand-drawn incense sticks with bamboo stems & glowing tips on the right
      for (let s = 0; s < sticks; s++) {
        const sx = 768 + s * 34;
        // Dark sandalwood coat
        ctx.strokeStyle = "rgba(64, 38, 22, 0.88)";
        ctx.lineWidth = 8;
        ctx.beginPath();
        ctx.moveTo(sx, y - 26);
        ctx.lineTo(sx, y + 66);
        ctx.stroke();
        // Vermilion bamboo lower stem
        ctx.strokeStyle = "rgba(154, 42, 30, 0.88)";
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(sx, y + 66);
        ctx.lineTo(sx, y + 108);
        ctx.stroke();
        // Faint ash tip mark
        ctx.fillStyle = "rgba(176, 64, 36, 0.9)";
        ctx.fillRect(sx - 4, y - 34, 8, 10);
      }
    });

    // Footer monk reminder line
    ctx.textAlign = "center";
    ctx.fillStyle = "rgba(72, 46, 26, 0.74)";
    ctx.font = "italic 30px Georgia, serif";
    ctx.fillText(
      "Light the right count at all three shrines to keep the yard calm.",
      W * 0.5,
      1152,
    );

    tex.update();
    this.externalTextures.push(tex);

    const pageMat = new PBRMaterial(`M_vp_ward_guide_note_${this.serial++}`, this.scene);
    const bumpTex = new Texture(
      villageBrandTextureUrl("paper_fiber_n"),
      this.scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    bumpTex.level = 1.05;
    this.externalTextures.push(bumpTex);
    pageMat.albedoTexture = tex;
    pageMat.bumpTexture = bumpTex;
    pageMat.albedoColor = new Color3(0.95, 0.91, 0.84);
    pageMat.roughness = 0.9;
    pageMat.metallic = 0.0;
    pageMat.backFaceCulling = false;
    pageMat.twoSidedLighting = true;
    pageMat.maxSimultaneousLights = 8;
    this.mats.set(`ward_guide_note_${this.serial}`, pageMat);

    // Gently creased folded temple sheet resting cleanly on the red silk monks' table
    const nx = 8;
    const nz = 10;
    const w = 0.2;
    const d = 0.25;
    const positions: number[] = [];
    const indices: number[] = [];
    const uvs: number[] = [];
    for (let iz = 0; iz <= nz; iz++) {
      const v = iz / nz;
      for (let ix = 0; ix <= nx; ix++) {
        const u = ix / nx;
        const x = (u - 0.5) * w;
        const z = (v - 0.5) * d;
        const edgeX = Math.abs(u - 0.5) * 2;
        const edgeZ = Math.abs(v - 0.5) * 2;
        const cornerCurl = Math.pow(edgeX * edgeZ, 2.2) * 0.0045;
        const foldCrease = Math.exp(-Math.pow((v - 0.5) / 0.07, 2)) * 0.0022;
        positions.push(x, cornerCurl + foldCrease, z);
        uvs.push(u, 1 - v);
        if (ix < nx && iz < nz) {
          const k = iz * (nx + 1) + ix;
          indices.push(k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1);
        }
      }
    }
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    const vd = new VertexData();
    vd.positions = positions;
    vd.indices = indices;
    vd.normals = normals;
    vd.uvs = uvs;
    const sheet = new Mesh(`ward_guide_note_sheet_${this.serial++}`, this.scene);
    vd.applyToMesh(sheet);
    sheet.position.set(0, 0.002, 0);
    sheet.material = pageMat;
    sheet.parent = root;

    const hit = this.box(root, "ward_guide_note_hit", [0.36, 0.26, 0.38], [0, 0.08, 0], pageMat);
    hit.visibility = 0;
    mergeRigidHierarchy(root);
  }

  buildSacredThread(root: TransformNode): void {
    const lacquer = this.pbrWebpMat("thread_tray_lacquer", "khmer_lacquer_bc", "khmer_lacquer_n", {
      uScale: 1.8,
      vScale: 1.8,
      albedoHex: "#ba9e90",
      roughness: 0.46,
      metallic: 0.02,
      clearCoat: 0.24,
      clearCoatRough: 0.34,
      bumpLevel: 0.9,
    });
    const rattan = this.pbrWebpMat("thread_tray_rattan", "woven_rattan_bc", "woven_rattan_n", {
      uScale: 3.5,
      vScale: 1.4,
      albedoHex: "#b8a280",
      roughness: 0.9,
      metallic: 0.0,
      bumpLevel: 1.3,
    });
    const cotton = this.pbrWebpMat(
      "sai_sin_cotton",
      "prop_cotton_skein_bc",
      "prop_cotton_skein_n",
      {
        uScale: 8.0,
        vScale: 4.0,
        albedoHex: "#b8ab92",
        roughness: 0.95,
        metallic: 0.0,
        bumpLevel: 1.75,
      },
    );
    const bamboo = this.pbrWebpMat("thread_bamboo_spindle", "bamboo_culm_bc", "bamboo_culm_n", {
      uScale: 1.5,
      vScale: 2.2,
      albedoHex: "#b6a278",
      roughness: 0.68,
      metallic: 0.0,
      bumpLevel: 1.0,
    });
    const leaf = this.bananaLeafMat();
    const red = this.redCordMat();
    const jasmine = this.mat("thread_jasmine_bud", "#ddd4bc", 0.64, 0.0);

    // Turned Cambodian dark lacquer offering dish with woven rattan accent rim
    this.lathe(
      root,
      "thread_tray",
      [
        [0, 0],
        [0.168, 0],
        [0.184, 0.01],
        [0.215, 0.032],
        [0.218, 0.039],
        [0.202, 0.041],
        [0.162, 0.015],
        [0, 0.014],
      ],
      [0, 0, 0],
      lacquer,
      32,
    );
    const rimRing = CreateTorus(
      `thread_tray_rattan_rim_${this.serial++}`,
      { diameter: 0.424, thickness: 0.011, tessellation: 32 },
      this.scene,
    );
    rimRing.position.y = 0.039;
    rimRing.material = rattan;
    rimRing.parent = root;

    // Folded ribbed banana-leaf base liner + 6 pleated Khmer banana-leaf points (`kantong`)
    this.cyl(root, "thread_leaf_pad", 0.31, 0.005, [0, 0.017, 0], leaf, undefined, 24);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.35;
      const lp = new TransformNode(`thread_leaf_fold_${this.serial++}`, this.scene);
      lp.parent = root;
      lp.position.set(Math.cos(a) * 0.135, 0.024, Math.sin(a) * 0.135);
      lp.rotation.set(0, -a + Math.PI * 0.5, 0);
      this.box(
        lp,
        "thread_leaf_flap",
        [0.095, 0.003, 0.082],
        [0, 0.003, 0.012],
        leaf,
        [0.18, 0, 0],
      );
    }

    // Turned bamboo bobbin spindle + organically stacked multi-strand twisted white cotton `sai sin` skein
    this.cyl(
      root,
      "thread_spindle",
      0.024,
      0.21,
      [0, 0.044, 0],
      bamboo,
      [0, 0.32, Math.PI / 2],
      14,
    );
    for (const sgn of [-1, 1]) {
      this.cyl(
        root,
        "thread_spindle_node",
        0.029,
        0.012,
        [sgn * 0.072 * Math.cos(0.32), 0.044, -sgn * 0.072 * Math.sin(0.32)],
        bamboo,
        [0, 0.32, Math.PI / 2],
        12,
      );
    }
    // 7 organic overlapping cotton thread coil rings + loose trailing blessed cotton strand
    for (let i = 0; i < 7; i++) {
      const a = i * 0.45;
      const skein = CreateTorus(
        `cotton_skein_${this.serial++}`,
        {
          diameter: 0.155 - (i % 3) * 0.014,
          thickness: 0.022 + (i % 2) * 0.005,
          tessellation: 22,
        },
        this.scene,
      );
      skein.position.set(Math.cos(a) * 0.008, 0.036 + i * 0.0085, Math.sin(a) * 0.008);
      skein.rotation.set(((i % 3) - 1) * 0.1, a * 0.4, ((i % 2) * 2 - 1) * 0.09);
      skein.scaling.set(1.12, 0.9, 0.92);
      skein.material = cotton;
      skein.parent = root;
    }
    this.tube(
      root,
      "cotton_tail",
      [
        [0.068, 0.046, 0.025],
        [0.115, 0.028, 0.048],
        [0.148, 0.022, 0.015],
        [0.165, 0.02, -0.022],
      ],
      0.0038,
      cotton,
      8,
    );
    // Crimson ritual cord waist binding + tiny ivory jasmine buds
    for (const dx of [0.056, 0.064]) {
      const tie = CreateTorus(
        `thread_red_tie_${this.serial++}`,
        { diameter: 0.052, thickness: 0.007, tessellation: 14 },
        this.scene,
      );
      tie.position.set(dx, 0.056, 0.008);
      tie.rotation.y = Math.PI / 2 + 0.2;
      tie.material = red;
      tie.parent = root;
    }
    for (const [jx, jz] of [
      [-0.095, 0.065],
      [-0.072, 0.088],
      [0.082, -0.072],
    ]) {
      this.cyl(
        root,
        "thread_jasmine",
        0.01,
        0.018,
        [jx, 0.026, jz],
        jasmine,
        [0.45, jx * 9, 0.2],
        8,
      );
    }

    const hit = this.box(root, "thread_hit", [0.55, 0.38, 0.55], [0, 0.16, 0], lacquer);
    hit.visibility = 0;
    mergeRigidHierarchy(root);
  }

  private buildMarigoldBlossom(
    parent: TransformNode,
    pos: [number, number, number],
    scale: number,
    rot: [number, number, number],
    variant: "deep" | "golden",
  ): void {
    const flower = new TransformNode(`marigold_head_${this.serial++}`, this.scene);
    flower.parent = parent;
    flower.position.set(pos[0], pos[1], pos[2]);
    flower.rotation.set(rot[0], rot[1], rot[2]);

    const calyxMat = this.mat("marigold_calyx", "#223916", 0.78, 0.01);
    const outerMat = this.marigoldPetalMat(variant);
    const innerMat = this.marigoldPetalMat(variant === "deep" ? "golden" : "deep");
    const coreMat = this.mat("marigold_core", "#882a05", 0.84, 0.0);

    const calyx = CreateCylinder(
      `mg_calyx_${this.serial++}`,
      {
        diameterTop: 0.022 * scale,
        diameterBottom: 0.008 * scale,
        height: 0.016 * scale,
        tessellation: 8,
      },
      this.scene,
    );
    calyx.position.y = -0.006 * scale;
    calyx.material = calyxMat;
    calyx.parent = flower;

    const tiers: readonly {
      count: number;
      rad: number;
      y: number;
      tilt: number;
      pw: number;
      ph: number;
      mat: PBRMaterial;
      phase: number;
    }[] = [
      {
        count: 10,
        rad: 0.024 * scale,
        y: 0.006 * scale,
        tilt: 1.15,
        pw: 0.016 * scale,
        ph: 0.022 * scale,
        mat: outerMat,
        phase: 0.0,
      },
      {
        count: 8,
        rad: 0.017 * scale,
        y: 0.014 * scale,
        tilt: 0.72,
        pw: 0.014 * scale,
        ph: 0.02 * scale,
        mat: innerMat,
        phase: 0.35,
      },
      {
        count: 6,
        rad: 0.009 * scale,
        y: 0.02 * scale,
        tilt: 0.34,
        pw: 0.011 * scale,
        ph: 0.016 * scale,
        mat: outerMat,
        phase: 0.7,
      },
    ];

    for (const tier of tiers) {
      for (let i = 0; i < tier.count; i++) {
        const a = (i / tier.count) * Math.PI * 2 + tier.phase;
        const jitter = (((i * 7) % 5) - 2) * 0.05;
        const pPivot = new TransformNode(`mg_pp_${this.serial++}`, this.scene);
        pPivot.parent = flower;
        pPivot.position.set(
          Math.cos(a) * tier.rad,
          tier.y + Math.abs(jitter) * 0.004 * scale,
          Math.sin(a) * tier.rad,
        );
        pPivot.rotation.set(0, -a + Math.PI * 0.5, 0);
        const petal = CreateSphere(
          `mg_pet_${this.serial++}`,
          { diameter: 1, segments: 6 },
          this.scene,
        );
        petal.scaling.set(tier.pw * 1.16, tier.ph * 1.05, 0.0042 * scale);
        petal.parent = pPivot;
        petal.position.set(0, tier.ph * 0.36, 0);
        petal.rotation.set(tier.tilt + jitter, ((i % 3) - 1) * 0.16, ((i % 2) * 2 - 1) * 0.12);
        petal.material = tier.mat;
      }
    }

    this.cyl(
      flower,
      "mg_core",
      0.014 * scale,
      0.012 * scale,
      [0, 0.021 * scale, 0],
      coreMat,
      undefined,
      8,
    );
  }

  buildMarigoldDish(root: TransformNode): void {
    const brass = this.repousseBrassMat();
    const leaf = this.bananaLeafMat();
    const jasmine = this.mat("jasmine_bud", "#ddd4be", 0.62, 0.01);
    const stemGreen = this.mat("marigold_stem", "#243d19", 0.8, 0.01);

    // Repoussé antique Khmer hammered brass phan pedestal dish with stepped base & lotus waist
    this.lathe(
      root,
      "marigold_phan",
      [
        [0, 0],
        [0.112, 0],
        [0.115, 0.009],
        [0.092, 0.022],
        [0.068, 0.036],
        [0.044, 0.054],
        [0.054, 0.068],
        [0.046, 0.082],
        [0.095, 0.098],
        [0.175, 0.114],
        [0.205, 0.142],
        [0.212, 0.148],
        [0.2, 0.152],
        [0.186, 0.142],
        [0.156, 0.116],
        [0.08, 0.106],
        [0, 0.104],
      ],
      [0, 0, 0],
      brass,
      36,
    );
    for (const [ry, rd, rt] of [
      [0.148, 0.412, 0.0095],
      [0.068, 0.108, 0.007],
      [0.01, 0.224, 0.007],
    ]) {
      const bead = CreateTorus(
        `marigold_bead_${this.serial++}`,
        { diameter: rd, thickness: rt, tessellation: 32 },
        this.scene,
      );
      bead.position.y = ry;
      bead.material = brass;
      bead.parent = root;
    }

    // Ribbed banana-leaf base liner + 6 pleated overhanging Khmer banana-leaf points (`kantong`)
    this.cyl(root, "marigold_leaf_pad", 0.31, 0.006, [0, 0.112, 0], leaf, undefined, 24);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.2;
      const lp = new TransformNode(`mg_leaf_fold_${this.serial++}`, this.scene);
      lp.parent = root;
      lp.position.set(Math.cos(a) * 0.132, 0.122, Math.sin(a) * 0.132);
      lp.rotation.set(0, -a + Math.PI * 0.5, 0);
      this.box(lp, "mg_leaf_flap", [0.102, 0.0035, 0.09], [0, 0.004, 0.018], leaf, [0.22, 0, 0]);
    }

    const blossoms: readonly [
      number,
      number,
      number,
      number,
      [number, number, number],
      "deep" | "golden",
    ][] = [
      [0.0, 0.148, 0.0, 1.32, [0.04, 0.2, -0.05], "golden"],
      [-0.072, 0.132, 0.032, 1.18, [0.16, 0.9, 0.24], "deep"],
      [0.074, 0.131, -0.024, 1.2, [-0.14, 1.8, -0.22], "golden"],
      [0.016, 0.134, 0.076, 1.15, [0.26, 2.5, -0.08], "deep"],
      [-0.026, 0.133, -0.074, 1.16, [-0.24, 3.3, 0.1], "golden"],
      [-0.086, 0.122, -0.052, 1.05, [-0.22, 4.1, 0.3], "deep"],
      [0.084, 0.123, 0.058, 1.08, [0.24, 5.0, -0.28], "deep"],
      [0.042, 0.146, 0.028, 1.04, [0.12, 0.7, -0.14], "golden"],
      [-0.044, 0.144, -0.026, 1.02, [-0.12, 2.1, 0.15], "deep"],
    ];
    for (const [bx, by, bz, sc, rot, variant] of blossoms) {
      this.buildMarigoldBlossom(root, [bx, by, bz], sc, rot, variant);
    }

    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.52;
      this.box(
        root,
        "mg_sprig",
        [0.044, 0.004, 0.022],
        [Math.cos(a) * 0.118, 0.124, Math.sin(a) * 0.118],
        stemGreen,
        [0.18 * Math.sin(a), -a, -0.18 * Math.cos(a)],
      );
      const jx = Math.cos(a + 0.22) * 0.096;
      const jz = Math.sin(a + 0.22) * 0.096;
      this.cyl(
        root,
        "mg_jasmine",
        0.012,
        0.02,
        [jx, 0.135, jz],
        jasmine,
        [0.4 * Math.sin(a), a, -0.4 * Math.cos(a)],
        8,
      );
    }

    const hit = this.box(root, "marigold_hit", [0.55, 0.42, 0.55], [0, 0.18, 0], brass);
    hit.visibility = 0;
    mergeRigidHierarchy(root);
  }

  /**
   * High-detail photorealistic Cambodian offering dish for the Ruin ward station:
   * - Turned chased antique Khmer brass pedestal dish (`phan`) using `al_brass` & `al_chased`
   * - Organic split banana-leaf liner (`al_leaf`) draping subtly inside & over the rim
   * - Neatly laid 6-finger curved hand of ripe golden Khmer bananas (`chek nam va`) with
   *   pentagonal ribs, fibrous crown stalk (`al_stalk`) & realistic spotted peel (`ruin_banana_peel`)
   * - Lush clustered multi-tier saffron/golden marigold blossoms (`pka sbai roeung`), green
   *   leaves, and creamy-white jasmine buds (`pka mleah`) calibrated to never wash out under lamps.
   */
  private buildRuinOfferingDish(parent: TransformNode, anchor: Vector3): void {
    const dishRoot = new TransformNode(`ruin_offering_dish_${this.serial++}`, this.scene);
    dishRoot.parent = parent;
    dishRoot.position.copyFrom(anchor);

    const pbrSet = (
      key: string,
      bcId: VillageBrandId,
      nId: VillageBrandId,
      rId: VillageBrandId,
      opts: {
        hex: string;
        metallic: number;
        roughness: number;
        bump: number;
        directIntensity?: number;
        alphaTest?: boolean;
        doubleSided?: boolean;
      },
    ): PBRMaterial => {
      const existing = this.mats.get(key);
      if (existing) return existing;
      const m = new PBRMaterial(`M_vp_${key}`, this.scene);
      const bc = new Texture(
        villageBrandTextureUrl(bcId),
        this.scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      bc.anisotropicFilteringLevel = 8;
      if (opts.alphaTest) bc.hasAlpha = true;
      const nt = new Texture(
        villageBrandTextureUrl(nId),
        this.scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      nt.level = opts.bump;
      const rt = new Texture(
        villageBrandTextureUrl(rId),
        this.scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      this.externalTextures.push(bc, nt, rt);
      m.albedoTexture = bc;
      m.bumpTexture = nt;
      m.metallicTexture = rt;
      m.useRoughnessFromMetallicTextureAlpha = false;
      m.useRoughnessFromMetallicTextureGreen = true;
      m.useMetallnessFromMetallicTextureBlue = false;
      m.useAmbientOcclusionFromMetallicTextureRed = false;
      m.albedoColor = Color3.FromHexString(opts.hex).toLinearSpace();
      m.metallic = opts.metallic;
      m.roughness = opts.roughness;
      m.metallicF0Factor = opts.metallic > 0.2 ? 0.85 : 0.22;
      m.environmentIntensity = 0.65;
      m.directIntensity = opts.directIntensity ?? 0.82;
      if (opts.alphaTest) {
        m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
        m.alphaCutOff = 0.45;
      }
      if (opts.doubleSided) {
        m.backFaceCulling = false;
        m.twoSidedLighting = true;
      }
      m.maxSimultaneousLights = 8;
      this.mats.set(key, m);
      return m;
    };

    const plainBrass = pbrSet("ruin_dish_brass", "al_brass_bc", "al_brass_n", "al_brass_r", {
      hex: "#a88b59",
      metallic: 0.86,
      roughness: 0.92,
      bump: 0.65,
      directIntensity: 0.8,
    });
    const chasedBrass = pbrSet("ruin_dish_chased", "al_chased_bc", "al_chased_n", "al_chased_r", {
      hex: "#b59660",
      metallic: 0.86,
      roughness: 0.92,
      bump: 0.78,
      directIntensity: 0.82,
    });
    const leafLiner = pbrSet("ruin_dish_leaf", "al_leaf_bc", "al_leaf_n", "al_leaf_r", {
      hex: "#8ea072",
      metallic: 0,
      roughness: 0.95,
      bump: 0.7,
      directIntensity: 0.72,
      alphaTest: true,
      doubleSided: true,
    });
    const bananaPeel = pbrSet(
      "ruin_banana_peel",
      "ruin_banana_peel_bc",
      "ruin_banana_peel_n",
      "ruin_banana_peel_r",
      {
        hex: "#e0d0a0",
        metallic: 0,
        roughness: 0.95,
        bump: 0.9,
        directIntensity: 0.78,
      },
    );
    const bananaStalk = pbrSet("ruin_banana_stalk", "al_stalk_bc", "al_stalk_n", "al_stalk_r", {
      hex: "#6e683e",
      metallic: 0,
      roughness: 0.96,
      bump: 0.9,
      directIntensity: 0.76,
    });
    const marigoldDeep = this.pbrWebpMat(
      "ruin_mg_deep",
      "prop_marigold_petal_bc",
      "prop_marigold_petal_n",
      {
        albedoHex: "#f2a92c",
        roughness: 0.76,
        metallic: 0,
        bumpLevel: 1.1,
        doubleSided: true,
      },
    );
    marigoldDeep.directIntensity = 0.72;
    const marigoldGold = this.pbrWebpMat(
      "ruin_mg_gold",
      "prop_marigold_petal_bc",
      "prop_marigold_petal_n",
      {
        albedoHex: "#ffe05a",
        roughness: 0.72,
        metallic: 0,
        bumpLevel: 1.1,
        doubleSided: true,
      },
    );
    marigoldGold.directIntensity = 0.74;
    const stemGreen = this.mat("ruin_mg_stem", "#223b16", 0.84, 0);
    const jasmineBud = this.mat("ruin_jasmine_bud", "#e8e0cc", 0.64, 0);
    jasmineBud.directIntensity = 0.76;

    // 1. Turned antique Khmer hammered & chased brass offering dish (`phan`, ~22.4 cm diameter)
    const plainProfileFoot: readonly Turn[] = [
      [0.0, 0.0],
      [0.068, 0.0],
      [0.072, 0.004],
      [0.066, 0.009],
      [0.052, 0.014],
      [0.056, 0.017],
    ];
    const chasedBand: readonly Turn[] = [
      [0.056, 0.017, 0.0],
      [0.074, 0.022, 0.28],
      [0.094, 0.029, 0.62],
      [0.108, 0.037, 1.0],
    ];
    const plainProfileRim: readonly Turn[] = [
      [0.108, 0.037],
      [0.114, 0.041],
      [0.111, 0.044],
      [0.102, 0.041],
      [0.088, 0.027],
      [0.056, 0.019],
      [0.0, 0.018],
    ];
    const plainWork = new TurnedWork(false);
    plainWork.lathe(plainProfileFoot, Vector3.Zero(), { segments: 48, metres: 0.14, grime: 0.55 });
    plainWork.lathe(plainProfileRim, Vector3.Zero(), { segments: 48, metres: 0.14, grime: 0.55 });
    const plainMesh = plainWork.build(`ruin_phan_brass_${this.serial++}`, this.scene);
    plainMesh.material = plainBrass;
    plainMesh.parent = dishRoot;

    const chasedWork = new TurnedWork(false);
    chasedWork.lathe(chasedBand, Vector3.Zero(), { segments: 48, repeats: 2, grime: 0.45 });
    const chasedMesh = chasedWork.build(`ruin_phan_chased_${this.serial++}`, this.scene);
    chasedMesh.material = chasedBrass;
    chasedMesh.parent = dishRoot;

    // 2. Fresh banana-leaf liner resting naturally inside the dish with slight organic curl
    const linerWork = new TurnedWork(true).sheet(22, 16, (u, v) => {
      const lx = (u - 0.5) * 0.21;
      const lz = (v - 0.5) * 0.185;
      const r = Math.hypot(lx, lz);
      const cup = Math.min(0.026, (r / 0.104) ** 2 * 0.024);
      const wave = 0.0028 * Math.sin(u * Math.PI * 3 + v * 2.2) * Math.min(1, r / 0.07);
      return new Vector3(lx, 0.021 + cup + wave, lz);
    });
    const linerMesh = linerWork.build(`ruin_dish_liner_${this.serial++}`, this.scene);
    linerMesh.material = leafLiner;
    linerMesh.rotation.y = 0.28;
    linerMesh.parent = dishRoot;

    // 3. Sculpted 6-finger hand of ripe golden Cambodian lady-finger bananas (`chek nam va`)
    //    laid horizontally & naturally across the rear-left side of the brass dish!
    const bananaGroup = new TransformNode(`ruin_bananas_${this.serial++}`, this.scene);
    bananaGroup.parent = dishRoot;
    bananaGroup.position.set(-0.016, 0.027, -0.024);
    bananaGroup.rotation.set(0.04, 0.42, 0.02);

    const bananaWork = new TurnedWork(true);
    const stalkWork = new TurnedWork(true);

    // Helper: builds one botanically ribbed curved Cambodian lady-finger banana finger
    const addBananaFinger = (
      base: Vector3,
      dirYaw: number,
      liftPitch: number,
      length: number,
      maxRad: number,
      bowUp: number,
      sideBend: number,
      rollOffset: number,
    ): void => {
      const slices = 16;
      const sides = 15; // multiple of 5 for clean 5-ribbed pentagonal banana cross-section
      const cy = Math.cos(dirYaw);
      const sy = Math.sin(dirYaw);
      const fwd = new Vector3(sy, 0, cy);
      const right = new Vector3(cy, 0, -sy);
      const spine: Vector3[] = [];
      for (let i = 0; i <= slices; i++) {
        const t = i / slices;
        const along = t * length;
        // Graceful upward-and-inward banana curve resting belly-down on the dish
        const y =
          Math.sin(t * Math.PI) * bowUp + t * length * liftPitch + (t * t - 0.5 * t) * 0.014;
        const sw = Math.sin(t * Math.PI) * sideBend;
        spine.push(
          base
            .add(fwd.scale(along))
            .addInPlace(right.scale(sw))
            .addInPlace(new Vector3(0, y, 0)),
        );
      }

      const rings: number[][] = [];
      for (let i = 0; i <= slices; i++) {
        const t = i / slices;
        const p = spine[i];
        const prev = spine[Math.max(0, i - 1)];
        const next = spine[Math.min(slices, i + 1)];
        const tangent = next.subtract(prev).normalize();
        const refUp = Math.abs(tangent.y) < 0.92 ? Vector3.UpReadOnly : Vector3.RightReadOnly;
        const binorm = Vector3.Cross(refUp, tangent).normalize();
        const up = Vector3.Cross(tangent, binorm).normalize();

        // Botanical banana profile: thin green neck -> plump belly -> tapered dark blossom tip
        let rad: number;
        if (t < 0.14) {
          const u = t / 0.14;
          rad = maxRad * (0.28 + 0.44 * (u * u * (3 - 2 * u)));
        } else if (t < 0.84) {
          const u = (t - 0.14) / 0.7;
          rad = maxRad * (0.72 + 0.28 * Math.sin(u * Math.PI * 0.88 + 0.16));
        } else {
          const u = (t - 0.84) / 0.16;
          rad = maxRad * Math.max(0.05, 0.76 * (1 - u * u));
        }
        const ribStrength = 0.068 * Math.sin(Math.min(1, t / 0.88) * Math.PI);

        const ring: number[] = [];
        for (let k = 0; k <= sides; k++) {
          const u = k / sides;
          const a = u * Math.PI * 2 + rollOffset;
          const rib = 1 + ribStrength * Math.cos(a * 5);
          const rr = rad * rib;
          const out = binorm.scale(Math.cos(a)).addInPlace(up.scale(Math.sin(a)));
          const vPos = p.add(out.scale(rr));
          ring.push(bananaWork.vertex(vPos, out, u, t));
        }
        rings.push(ring);
      }
      for (let i = 1; i < rings.length; i++) {
        for (let k = 1; k < rings[i].length; k++) {
          const [a, b] = [rings[i - 1][k - 1], rings[i - 1][k]];
          const [c, d] = [rings[i][k - 1], rings[i][k]];
          bananaWork.face(a, b, c);
          bananaWork.face(b, d, c);
        }
      }
      // Close stem and blossom tips cleanly so there are zero open pinholes
      const tipStart = bananaWork.vertex(spine[0], spine[0].subtract(spine[1]).normalize(), 0.5, 0);
      const tipEnd = bananaWork.vertex(
        spine[slices],
        spine[slices].subtract(spine[slices - 1]).normalize(),
        0.5,
        1,
      );
      for (let k = 1; k < rings[0].length; k++) {
        bananaWork.face(tipStart, rings[0][k], rings[0][k - 1]);
        bananaWork.face(tipEnd, rings[slices][k - 1], rings[slices][k]);
      }
    };

    // Lower tier: 4 plump lady-finger bananas fanned out naturally from the shared crown stalk
    const crownPoints: Vector3[] = [];
    const lowerSpecs: readonly [number, number, number, number, number, number, number, number][] =
      [
        [-0.038, 0.015, -0.022, -0.34, 0.05, 0.106, 0.0142, 0.015],
        [-0.013, 0.016, -0.028, -0.11, 0.06, 0.114, 0.015, 0.017],
        [0.014, 0.016, -0.027, 0.13, 0.06, 0.112, 0.0148, 0.016],
        [0.038, 0.015, -0.02, 0.36, 0.05, 0.104, 0.014, 0.014],
      ];
    lowerSpecs.forEach(([bx, by, bz, yaw, pitch, len, rad, bow], idx) => {
      const base = new Vector3(bx, by, bz);
      crownPoints.push(base.add(new Vector3(0, 0.002, -0.004)));
      addBananaFinger(base, yaw, pitch, len, rad, bow, (idx - 1.5) * 0.004, idx * 0.35);
    });
    // Upper tier: 2 snug top-row bananas nestled cleanly into the saddle above the lower row
    addBananaFinger(
      new Vector3(-0.022, 0.032, -0.024),
      -0.18,
      0.12,
      0.102,
      0.0142,
      0.02,
      -0.003,
      0.5,
    );
    addBananaFinger(new Vector3(0.016, 0.032, -0.023), 0.18, 0.12, 0.104, 0.0144, 0.02, 0.003, 0.9);

    // Fibrous arched woody banana crown stalk binding all 6 necks together
    stalkWork.rod(crownPoints, (t) => 0.0115 * (0.76 + 0.24 * Math.sin(t * Math.PI)), 0.045, 10);
    stalkWork.rod(
      [
        new Vector3(0.0, 0.019, -0.028),
        new Vector3(0.0, 0.023, -0.044),
        new Vector3(0.002, 0.027, -0.056),
      ],
      (t) => 0.0095 * (1 - 0.18 * t),
      0.04,
      10,
    );

    const bananaMesh = bananaWork.build(`ruin_banana_fingers_${this.serial++}`, this.scene);
    bananaMesh.material = bananaPeel;
    bananaMesh.parent = bananaGroup;

    const stalkMesh = stalkWork.build(`ruin_banana_crown_${this.serial++}`, this.scene);
    stalkMesh.material = bananaStalk;
    stalkMesh.parent = bananaGroup;

    // 4. Lush vibrant cluster of 7 sculpted multi-tier Cambodian marigold blossoms (`pka sbai roeung`)
    //    cradled along the front & right of the dish beside the golden bananas!
    const buildRichMarigold = (
      pos: [number, number, number],
      scale: number,
      rot: [number, number, number],
      deepPrimary: boolean,
    ): void => {
      const head = new TransformNode(`ruin_mg_${this.serial++}`, this.scene);
      head.parent = dishRoot;
      head.position.set(pos[0], pos[1], pos[2]);
      head.rotation.set(rot[0], rot[1], rot[2]);

      const outerMat = deepPrimary ? marigoldDeep : marigoldGold;
      const innerMat = deepPrimary ? marigoldGold : marigoldDeep;
      const coreMat = this.mat("ruin_mg_core", "#6b2104", 0.88, 0);

      const calyx = CreateCylinder(
        `ruin_mg_calyx_${this.serial++}`,
        {
          diameterTop: 0.022 * scale,
          diameterBottom: 0.009 * scale,
          height: 0.014 * scale,
          tessellation: 8,
        },
        this.scene,
      );
      calyx.position.y = -0.005 * scale;
      calyx.material = stemGreen;
      calyx.isPickable = false;
      calyx.parent = head;

      const tiers: readonly {
        count: number;
        rad: number;
        y: number;
        tilt: number;
        pw: number;
        ph: number;
        mat: PBRMaterial;
        phase: number;
      }[] = [
        {
          count: 11,
          rad: 0.023 * scale,
          y: 0.005 * scale,
          tilt: 1.18,
          pw: 0.015 * scale,
          ph: 0.021 * scale,
          mat: outerMat,
          phase: 0.0,
        },
        {
          count: 9,
          rad: 0.017 * scale,
          y: 0.012 * scale,
          tilt: 0.78,
          pw: 0.0135 * scale,
          ph: 0.019 * scale,
          mat: innerMat,
          phase: 0.32,
        },
        {
          count: 7,
          rad: 0.011 * scale,
          y: 0.018 * scale,
          tilt: 0.44,
          pw: 0.011 * scale,
          ph: 0.016 * scale,
          mat: outerMat,
          phase: 0.65,
        },
        {
          count: 5,
          rad: 0.005 * scale,
          y: 0.022 * scale,
          tilt: 0.22,
          pw: 0.0085 * scale,
          ph: 0.012 * scale,
          mat: innerMat,
          phase: 0.95,
        },
      ];
      for (const tier of tiers) {
        for (let i = 0; i < tier.count; i++) {
          const a = (i / tier.count) * Math.PI * 2 + tier.phase;
          const jitter = (((i * 7) % 5) - 2) * 0.05;
          const piv = new TransformNode(`ruin_mg_p_${this.serial++}`, this.scene);
          piv.parent = head;
          piv.position.set(
            Math.cos(a) * tier.rad,
            tier.y + Math.abs(jitter) * 0.003 * scale,
            Math.sin(a) * tier.rad,
          );
          piv.rotation.set(0, -a + Math.PI * 0.5, 0);
          const petal = CreateSphere(
            `ruin_mg_pet_${this.serial++}`,
            { diameter: 1, segments: 6 },
            this.scene,
          );
          petal.scaling.set(tier.pw * 1.15, tier.ph * 1.04, 0.004 * scale);
          petal.position.set(0, tier.ph * 0.34, 0);
          petal.rotation.set(tier.tilt + jitter, ((i % 3) - 1) * 0.16, ((i % 2) * 2 - 1) * 0.12);
          petal.material = tier.mat;
          petal.isPickable = false;
          petal.parent = piv;
        }
      }
      this.cyl(
        head,
        "ruin_mg_core",
        0.012 * scale,
        0.01 * scale,
        [0, 0.021 * scale, 0],
        coreMat,
        undefined,
        8,
      );
    };

    const blossomSpecs: readonly [
      [number, number, number],
      number,
      [number, number, number],
      boolean,
    ][] = [
      [[0.044, 0.036, 0.044], 1.14, [0.16, 0.3, -0.18], false],
      [[0.068, 0.038, 0.004], 1.06, [0.06, 1.2, -0.24], true],
      [[0.004, 0.035, 0.064], 1.08, [0.22, 2.1, -0.04], true],
      [[-0.042, 0.036, 0.054], 1.02, [0.2, 3.0, 0.18], false],
      [[0.048, 0.039, -0.042], 0.98, [-0.14, 4.0, -0.22], false],
      [[0.026, 0.048, 0.018], 1.18, [0.08, 0.9, -0.1], true],
      [[-0.014, 0.043, 0.032], 0.96, [0.14, 2.6, 0.08], false],
    ];
    for (const [pos, sc, rot, deep] of blossomSpecs) {
      buildRichMarigold(pos, sc, rot, deep);
    }

    // 5. Dark-green leafy sprigs & creamy-ivory Cambodian jasmine buds (`pka mleah`)
    const foliageSpecs: readonly [number, number, number][] = [
      [0.072, 0.036, 0.4],
      [0.026, 0.078, 1.25],
      [-0.028, 0.074, 2.0],
      [0.078, -0.022, -0.35],
      [0.062, -0.056, -0.85],
      [-0.068, 0.044, 2.65],
    ];
    for (const [fx, fz, fyaw] of foliageSpecs) {
      this.box(dishRoot, "ruin_mg_leaf", [0.038, 0.003, 0.018], [fx, 0.034, fz], stemGreen, [
        0.14,
        fyaw,
        -0.1,
      ]);
    }
    const jasmineSpots: readonly [number, number, number, number][] = [
      [0.066, 0.042, 0.036, 0.4],
      [0.028, 0.04, 0.076, 1.3],
      [-0.022, 0.04, 0.074, 2.1],
      [-0.062, 0.042, 0.038, 2.7],
      [0.074, 0.044, -0.022, -0.3],
      [0.052, 0.044, -0.06, -1.0],
      [0.012, 0.056, 0.044, 0.9],
      [0.048, 0.054, -0.008, -0.5],
    ];
    for (const [jx, jy, jz, jyaw] of jasmineSpots) {
      this.cyl(
        dishRoot,
        "ruin_jasmine",
        0.011,
        0.022,
        [jx, jy + 0.006, jz],
        jasmineBud,
        [0.48, jyaw, 0.16],
        8,
      );
    }

    mergeRigidHierarchy(dishRoot);
  }

  /** Sculpted teardrop beeswax candle flame mesh (replaces crude smooth ellipsoid). */
  private buildTeardropFlame(parent: TransformNode, name: string, pos: Vector3): Mesh {
    const flameMat = this.mat("ward_candle_flame", "#ffb84d", 0.15, 0, "#ff9922");
    const flame = CreateLathe(
      `${name}_${this.serial++}`,
      {
        shape: [
          new Vector3(0, 0, 0),
          new Vector3(0.007, 0.006, 0),
          new Vector3(0.0105, 0.018, 0),
          new Vector3(0.0085, 0.033, 0),
          new Vector3(0.0042, 0.048, 0),
          new Vector3(0.0012, 0.058, 0),
          new Vector3(0, 0.062, 0),
        ],
        tessellation: 12,
        closed: true,
      },
      this.scene,
    );
    flame.position.set(pos.x, pos.y - 0.022, pos.z);
    flame.material = flameMat;
    flame.isPickable = false;
    flame.parent = parent;
    return flame;
  }

  buildWardStation(
    root: TransformNode,
    stationId: WardStationId,
    worldPos: Vector3,
  ): WardStationHandles {
    const emberMat = this.mat("incense_ember", "#ff4a18", 0.2, 0, "#ff3b10");

    const glbPrefix = `ward_altar_${stationId}_`;
    const solvedPrefix = `ward_solved_${stationId}_`;
    const glbAltarMeshes = this.scene.meshes.filter((m) => m.name.startsWith(glbPrefix));
    if (glbAltarMeshes.length > 0) {
      root.computeWorldMatrix(true);
      const wickMesh = glbAltarMeshes.find((m) => m.name.includes("_wick"));
      let flameLocal = new Vector3(-0.21, 0.382, 0.12);
      if (wickMesh) {
        wickMesh.computeWorldMatrix(true);
        const wb = wickMesh.getBoundingInfo().boundingBox;
        flameLocal = new Vector3(
          wb.centerWorld.x - root.position.x,
          wb.maximumWorld.y - root.position.y + 0.016,
          wb.centerWorld.z - root.position.z,
        );
      }

      const flameMesh = this.buildTeardropFlame(root, `ward_flame_${stationId}`, flameLocal);

      const solvedGroup = new TransformNode(
        `ward_solved_${stationId}_${this.serial++}`,
        this.scene,
      );
      solvedGroup.parent = root;

      const glbSolvedMeshes = this.scene.meshes.filter((m) => m.name.startsWith(solvedPrefix));
      let ruinPlateAnchor: Vector3 | null = null;
      if (stationId === "ruin") {
        const oldPlate = glbSolvedMeshes.find((m) => m.name === "ward_solved_ruin_offering_plate");
        if (oldPlate) {
          oldPlate.computeWorldMatrix(true);
          const pb = oldPlate.getBoundingInfo().boundingBox;
          ruinPlateAnchor = new Vector3(
            pb.centerWorld.x - root.position.x,
            pb.minimumWorld.y - root.position.y,
            pb.centerWorld.z - root.position.z,
          );
        }
      }
      for (const sm of glbSolvedMeshes) {
        sm.isPickable = false;
        if (stationId === "ruin" && sm.name.includes("_offering_")) {
          // Replace the legacy washed-out wooden plate & grey upright banana scan with our
          // chased-brass Khmer offering dish holding ripe golden bananas, marigolds & jasmine.
          sm.setEnabled(false);
          sm.isVisible = false;
          continue;
        }
        sm.setParent(solvedGroup);
      }
      if (stationId === "ruin") {
        this.buildRuinOfferingDish(solvedGroup, ruinPlateAnchor ?? new Vector3(0.2, 0.22, 0.08));
      }

      const light = new PointLight(
        `ward_light_${stationId}`,
        new Vector3(
          root.position.x + flameLocal.x,
          root.position.y + flameLocal.y + 0.14,
          root.position.z + flameLocal.z,
        ),
        this.scene,
      );
      light.diffuse.set(1.0, 0.64, 0.24);
      light.range = 4.8;
      light.intensity = 0;
      light.shadowEnabled = false;

      const hit = this.box(
        root,
        `ward_hit_${stationId}`,
        [0.84, 0.72, 0.76],
        [0, 0.34, 0],
        this.teakMat(),
      );
      hit.visibility = 0;
      return { flameMesh, light, solvedGroup };
    }

    // Fallback (headless unit tests without the village GLB loaded)
    const sandstone = this.pbrWebpMat(
      "ward_sandstone",
      "weathered_sandstone_bc",
      "weathered_sandstone_n",
      {
        uScale: 1.5,
        vScale: 1.5,
        albedoHex: "#b8b0a0",
        roughness: 0.94,
        metallic: 0,
        bumpLevel: 1.3,
      },
    );
    const darkStone = this.pbrWebpMat("ward_granite", "carved_granite_bc", "carved_granite_n", {
      uScale: 1.6,
      vScale: 1.6,
      albedoHex: "#8d877e",
      roughness: 0.92,
      metallic: 0,
      bumpLevel: 1.2,
    });
    const brass = this.brassAgedMat();
    const ash = this.pbrWebpMat("ward_hearth_ash", "hearth_ash_bc", "hearth_ash_n", {
      uScale: 1.8,
      vScale: 1.8,
      albedoHex: "#c6beb2",
      roughness: 0.98,
      metallic: 0,
      bumpLevel: 1.25,
    });
    const clay = this.pbrWebpMat(
      "ward_clay_vessel",
      "weathered_terracotta_bc",
      "weathered_terracotta_n",
      {
        uScale: 1.4,
        vScale: 1.4,
        albedoHex: "#d8cec2",
        roughness: 0.9,
        metallic: 0,
        bumpLevel: 1.2,
      },
    );
    const cottonMat = this.pbrWebpMat(
      "ward_sai_sin",
      "prop_cotton_skein_bc",
      "prop_cotton_skein_n",
      {
        uScale: 2.2,
        vScale: 2.2,
        albedoHex: "#dfd6c0",
        roughness: 0.95,
        metallic: 0,
        bumpLevel: 1.0,
      },
    );
    const leafMat = this.bananaLeafMat();
    const wax = this.mat("beeswax_candle", "#c7ab6a", 0.62, 0.0);
    const waxDrip = this.mat("beeswax_drip", "#b89c5e", 0.56, 0.0);
    const charMat = this.mat("ward_char_wick", "#171412", 0.96, 0.0);
    const stickMat = this.mat("incense_stick_body", "#6d4829", 0.94, 0);
    const stickBase = this.mat("incense_stick_red", "#7d2219", 0.88, 0);
    const burntAsh = this.mat("ward_burnt_tip", "#8e8980", 0.98, 0);

    this.box(root, `ward_footing_${stationId}`, [0.74, 0.18, 0.66], [0, -0.03, 0], darkStone);
    this.box(root, `ward_waist_${stationId}`, [0.62, 0.09, 0.54], [0, 0.105, 0], sandstone);
    this.box(root, `ward_slab_${stationId}`, [0.68, 0.065, 0.6], [0, 0.1825, 0], sandstone);
    for (const cx of [-0.31, 0.31]) {
      for (const cz of [-0.27, 0.27]) {
        this.box(root, `ward_corner_${stationId}`, [0.07, 0.11, 0.07], [cx, 0.115, cz], darkStone);
      }
    }
    const altarTop = 0.215;

    this.box(
      root,
      `ward_leaf_mat_${stationId}`,
      [0.54, 0.005, 0.44],
      [0, altarTop + 0.0025, 0],
      leafMat,
      [0, 0.04, 0],
    );

    this.lathe(
      root,
      `ward_censer_${stationId}`,
      [
        [0, 0.014],
        [0.088, 0.014],
        [0.096, 0.024],
        [0.072, 0.045],
        [0.125, 0.095],
        [0.142, 0.152],
        [0.132, 0.174],
        [0.152, 0.194],
        [0.14, 0.2],
        [0.118, 0.16],
        [0.105, 0.125],
        [0, 0.125],
      ],
      [0, altarTop, -0.02],
      brass,
      28,
    );
    for (let k = 0; k < 3; k++) {
      const a = (k * Math.PI * 2) / 3 + 0.5;
      this.cyl(
        root,
        `ward_foot_${stationId}`,
        0.026,
        0.036,
        [Math.cos(a) * 0.082, altarTop + 0.018, -0.02 + Math.sin(a) * 0.082],
        brass,
        [Math.sin(a) * 0.18, 0, -Math.cos(a) * 0.18],
        10,
      );
    }
    const bellyRing = CreateTorus(
      `ward_censer_band_${stationId}_${this.serial++}`,
      { diameter: 0.278, thickness: 0.011, tessellation: 24 },
      this.scene,
    );
    bellyRing.position.set(0, altarTop + 0.148, -0.02);
    bellyRing.material = brass;
    bellyRing.isPickable = false;
    bellyRing.parent = root;
    for (const sgn of [-1, 1]) {
      const ear = CreateTorus(
        `ward_censer_ear_${stationId}_${this.serial++}`,
        { diameter: 0.052, thickness: 0.011, tessellation: 14 },
        this.scene,
      );
      ear.position.set(sgn * 0.145, altarTop + 0.152, -0.02);
      ear.rotation.y = Math.PI / 2;
      ear.material = brass;
      ear.isPickable = false;
      ear.parent = root;
    }

    this.lathe(
      root,
      `ward_ash_mound_${stationId}`,
      [
        [0, 0.032],
        [0.055, 0.028],
        [0.095, 0.016],
        [0.118, 0.002],
        [0, 0.0],
      ],
      [0, altarTop + 0.158, -0.02],
      ash,
      20,
    );
    const oldStubs: readonly [number, number, number, number][] = [
      [-0.048, -0.025, 0.046, -0.22],
      [0.052, -0.038, 0.038, 0.18],
      [-0.028, 0.042, 0.052, -0.14],
      [0.042, 0.032, 0.032, 0.25],
    ];
    for (const [ox, oz, len, tilt] of oldStubs) {
      this.cyl(
        root,
        `ward_old_stub_${stationId}`,
        0.0055,
        len,
        [ox, altarTop + 0.175 + len * 0.4, -0.02 + oz],
        charMat,
        [tilt * 0.5, 0, tilt],
        6,
      );
      this.cyl(
        root,
        `ward_old_stub_ash_${stationId}`,
        0.006,
        0.012,
        [ox - tilt * len * 0.45, altarTop + 0.175 + len * 0.88, -0.02 + oz],
        burntAsh,
        [tilt * 0.5, 0, tilt],
        6,
      );
    }

    const cx = -0.21;
    const cz = 0.12;
    this.lathe(
      root,
      `ward_saucer_${stationId}`,
      [
        [0, 0],
        [0.046, 0],
        [0.064, 0.014],
        [0.058, 0.016],
        [0.04, 0.004],
        [0, 0.004],
      ],
      [cx, altarTop + 0.004, cz],
      brass,
      18,
    );
    this.cyl(
      root,
      `ward_wax_pool_${stationId}`,
      0.072,
      0.007,
      [cx, altarTop + 0.012, cz],
      waxDrip,
      undefined,
      14,
    );
    this.lathe(
      root,
      `ward_candle_${stationId}`,
      [
        [0, 0],
        [0.018, 0],
        [0.0165, 0.045],
        [0.0145, 0.105],
        [0.0135, 0.132],
        [0.011, 0.138],
        [0.007, 0.128],
        [0, 0.126],
      ],
      [cx, altarTop + 0.014, cz],
      wax,
      14,
    );
    for (let k = 0; k < 3; k++) {
      const a = k * 2.1 + 0.4;
      const dh = 0.036 + k * 0.014;
      this.cyl(
        root,
        `ward_drip_${stationId}`,
        0.0055,
        dh,
        [cx + Math.cos(a) * 0.014, altarTop + 0.14 - dh * 0.5, cz + Math.sin(a) * 0.014],
        waxDrip,
        undefined,
        6,
      );
    }
    this.cyl(
      root,
      `ward_wick_${stationId}`,
      0.0028,
      0.016,
      [cx, altarTop + 0.148, cz],
      charMat,
      [0.08, 0, -0.06],
      6,
    );

    const flameMesh = this.buildTeardropFlame(
      root,
      `ward_flame_${stationId}`,
      new Vector3(cx, altarTop + 0.176, cz),
    );

    const solvedGroup = new TransformNode(`ward_solved_${stationId}_${this.serial++}`, this.scene);
    solvedGroup.parent = root;

    const stickCount = stationId === "ruin" ? 1 : 3;
    const stickOffsets =
      stickCount === 1
        ? [[0, -0.02]]
        : [
            [-0.032, -0.01],
            [0, -0.035],
            [0.032, -0.01],
          ];
    stickOffsets.forEach(([sx, sz], i) => {
      const tilt = stickCount === 1 ? 0.06 : (i - 1) * 0.11;
      this.cyl(
        solvedGroup,
        `inc_red_${i}`,
        0.006,
        0.075,
        [sx, altarTop + 0.21, sz],
        stickBase,
        [0, 0, tilt],
        8,
      );
      this.cyl(
        solvedGroup,
        `inc_body_${i}`,
        0.008,
        0.175,
        [sx - tilt * 0.12, altarTop + 0.325, sz],
        stickMat,
        [0, 0, tilt],
        8,
      );
      const tip = CreateSphere(
        `inc_ember_${this.serial++}`,
        { diameter: 0.013, segments: 8 },
        this.scene,
      );
      tip.position.set(sx - tilt * 0.21, altarTop + 0.415, sz);
      tip.material = emberMat;
      tip.isPickable = false;
      tip.parent = solvedGroup;
    });

    const offAnchor = new TransformNode(
      `ward_offering_placed_${stationId}_${this.serial++}`,
      this.scene,
    );
    offAnchor.parent = solvedGroup;
    offAnchor.position.set(0.2, altarTop + 0.006, 0.08);
    if (stationId === "neakta") {
      this.lathe(
        offAnchor,
        "placed_water_bowl",
        [
          [0, 0],
          [0.056, 0],
          [0.088, 0.035],
          [0.098, 0.072],
          [0.102, 0.082],
          [0.09, 0.084],
          [0.078, 0.038],
          [0.05, 0.014],
          [0, 0.014],
        ],
        [0, 0, 0],
        clay,
        22,
      );
      this.cyl(
        offAnchor,
        "placed_water_fill",
        0.172,
        0.008,
        [0, 0.068, 0],
        this.mat("bowl_water", "#182b2e", 0.06, 0.14),
        undefined,
        18,
      );
    } else if (stationId === "stupas") {
      this.lathe(
        offAnchor,
        "placed_thread_dish",
        [
          [0, 0],
          [0.072, 0],
          [0.092, 0.018],
          [0.084, 0.02],
          [0.066, 0.005],
          [0, 0.005],
        ],
        [0, 0, 0],
        brass,
        20,
      );
      for (let k = 0; k < 3; k++) {
        const s = CreateTorus(
          `placed_thread_${k}_${this.serial++}`,
          { diameter: 0.11 - k * 0.016, thickness: 0.022, tessellation: 18 },
          this.scene,
        );
        s.position.set((k - 1) * 0.004, 0.016 + k * 0.015, (k % 2) * 0.005);
        s.rotation.set(0.06 * k, k * 0.7, -0.05 * k);
        s.material = cottonMat;
        s.isPickable = false;
        s.parent = offAnchor;
      }
    } else {
      this.buildRuinOfferingDish(solvedGroup, new Vector3(0.2, altarTop + 0.006, 0.08));
    }

    const light = new PointLight(
      `ward_light_${stationId}`,
      new Vector3(worldPos.x, worldPos.y + altarTop + 0.28, worldPos.z),
      this.scene,
    );
    light.diffuse.set(1.0, 0.64, 0.24);
    light.range = 4.8;
    light.intensity = 0;
    light.shadowEnabled = false;

    const hit = this.box(root, `ward_hit_${stationId}`, [0.8, 0.72, 0.74], [0, 0.34, 0], darkStone);
    hit.visibility = 0;
    mergeRigidHierarchy(solvedGroup);
    mergeRigidHierarchy(root, {
      skip: (m) => m === flameMesh || m.isDescendantOf(solvedGroup),
    });

    return { flameMesh, light, solvedGroup };
  }

  // ------------------------------------------------------------------ 4. 1932 SEIKOSHA · TOKYO Colonial Regulator Wall Clock
  buildHallPendulumClock(root: TransformNode): HallClock {
    // The clock Sora sets in her hands, at its real size, its back against the wall.
    const reflection = createLampReflection(this.scene);
    reflection.rotationY = Math.PI;
    void softenReflection(this.scene, reflection);
    const materials = createClockMaterials(this.scene, "world", reflection);
    for (const material of materials.all) material.environmentIntensity = CLOCK_GLINT;
    // The hall's light is whiter and comes straight on: deeper wood and less glare look the same.
    const { wood, brass, glass, dial } = materials;
    wood.albedoColor = Color3.FromHexString("#ff9a62").toLinearSpace();
    wood.roughness = 0.62;
    wood.metallicF0Factor = 0.45;
    brass.albedoColor = Color3.FromHexString("#f0bd62").toLinearSpace();
    brass.roughness = 0.38;
    glass.roughness = 0.22;
    glass.metallicF0Factor = 0.35;
    dial.albedoColor = Color3.FromHexString("#b59a6c").toLinearSpace();
    this.externalTextures.push(...materials.textures);
    const hanger = new TransformNode(`hall_clock_hanger_${this.serial++}`, this.scene);
    hanger.parent = root;
    hanger.position.set(0, 0.2, -0.085);
    hanger.rotation.y = Math.PI;
    hanger.scaling.setAll(CLOCK_SCALE);
    const clock = buildHallClock(this.scene, hanger, materials, "world");
    // Mouldings and figures would be all contour when Sora looks at it: the warm light marks it.
    for (const mesh of clock.meshes) mesh.metadata = { glowOnly: true };
    clock.glass.isPickable = false;

    const hit = this.box(root, "hall_clock_hit", [0.65, 1.25, 0.4], [0, 0.05, 0.1], materials.wood);
    hit.visibility = 0;
    return clock;
  }

  dispose(): void {
    for (const t of this.textures) t.dispose();
    for (const t of this.externalTextures) t.dispose();
    for (const m of this.mats.values()) m.dispose();
    this.textures.length = 0;
    this.externalTextures.length = 0;
    this.mats.clear();
  }
}
