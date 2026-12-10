import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import type { WardStationId } from "../data/villagePuzzles";
import { createLabelSleeve } from "../prologue/StudioKhmerProps";
import { buildCompoundGate, type GateRigHandles } from "./CompoundGateModel";
import { buildSideFenceWard, type SideFenceWardRig } from "./SideFenceWardModel";
import { villageBrandTextureUrl, type VillageBrandId } from "./VillageBrandLibrary";

export type { GateRigHandles, SideFenceWardRig };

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
}

export interface WardStationHandles {
  flameMesh: Mesh;
  light: PointLight;
  solvedGroup: TransformNode;
}

export interface HallClockHandles {
  hourHand: TransformNode;
  minuteHand: TransformNode;
  pendulumPivot: TransformNode;
}

/**
 * Photorealistic PBR 3D puzzle props & real 1930s–1998 non-Thai Cambodian/regional branded
 * objects for all interconnected Episode 1 Village puzzles (backed by CC0 Poly Haven albedo
 * + normal WebP scans & real product photography in `public/assets/ep1/village-brands/`).
 */
export class VillagePuzzleModels {
  private readonly mats = new Map<string, PBRMaterial>();
  private readonly textures: DynamicTexture[] = [];
  private readonly externalTextures: Texture[] = [];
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
    return buildCompoundGate(this.scene, root, this.textures, this.externalTextures);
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

  // ------------------------------------------------------------------ 1d. Barber Shop Vintage NATIONAL Valve Radio
  buildBarberRadio(root: TransformNode, worldPos: Vector3, initiallyOn: boolean): BarberRadioRig {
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

    const hit = this.box(root, "radio_pickup_hit", [0.68, 0.58, 0.52], [0, 0.24, 0.08], bakelite);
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
    mergeRigidHierarchy(bucketNode, { skip: (m) => m.isDescendantOf(attachedHookNode) });

    return { sweepNode, bucketNode, ropeMesh, attachedWeightNode, attachedHookNode };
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

  /** Sculpted craggy porous Cambodian laterite boulder bound in braided hemp rope + iron lifting ring. */
  private buildLateriteBoulder(parent: TransformNode, scale: number): void {
    const stone = this.lateriteMat();
    const rope = this.ropeMat();
    const iron = this.ironForgedMat();

    // Procedurally displaced multi-facet organic rock mesh (ZERO smooth Easter-egg spheres!)
    const latSegs = 16;
    const lonSegs = 22;
    const positions: number[] = [];
    const indices: number[] = [];
    const uvs: number[] = [];
    for (let i = 0; i <= latSegs; i++) {
      const v = i / latSegs;
      const phi = v * Math.PI;
      const sinP = Math.sin(phi);
      const cosP = Math.cos(phi);
      for (let j = 0; j <= lonSegs; j++) {
        const u = j / lonSegs;
        const theta = u * Math.PI * 2;
        const nx = sinP * Math.cos(theta);
        const ny = cosP;
        const nz = sinP * Math.sin(theta);
        // Deterministic multi-octave rock facets & chisel hollows
        const crag =
          1.0 +
          0.14 * Math.sin(nx * 3.7 + ny * 2.1 + 0.6) * Math.cos(nz * 3.4 - 0.5) +
          0.08 * Math.sin(nx * 7.2 - nz * 6.5 + ny * 4.3) +
          0.045 * Math.cos(ny * 11.4 + theta * 5.0);
        const px = nx * 0.21 * crag * scale;
        let py = (ny * 0.145 * crag + 0.135) * scale;
        const pz = nz * 0.185 * crag * scale;
        // Flat weathered bottom seating so boulder rests heavily on the damp dirt
        if (py < 0.008 * scale) py = 0.008 * scale + (py - 0.008 * scale) * 0.15;
        positions.push(px, py, pz);
        uvs.push(u * 2.0, v * 1.4);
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

    // Hand-lashed hemp rope sling wrapping tightly around the boulder's waist & cross-ribs
    const slingY = 0.14 * scale;
    const addRopeSling = (rotY: number) => {
      const pts: [number, number, number][] = [];
      for (let k = 0; k <= 20; k++) {
        const a = (k / 20) * Math.PI * 2;
        const rx = Math.cos(a) * 0.215 * scale;
        const ry = slingY + Math.sin(a) * 0.152 * scale;
        const rz = Math.sin(a * 2) * 0.012 * scale;
        pts.push([
          rx * Math.cos(rotY) - rz * Math.sin(rotY),
          Math.max(0.012 * scale, ry),
          rx * Math.sin(rotY) + rz * Math.cos(rotY),
        ]);
      }
      this.tube(parent, "weight_rope_sling", pts, 0.014 * scale, rope, 8);
    };
    addRopeSling(0.12);
    addRopeSling(Math.PI / 2 + 0.15);
    // Horizontal belly cinch collar
    const waist = CreateTorus(
      `weight_rope_waist_${this.serial++}`,
      { diameter: 0.4 * scale, thickness: 0.022 * scale, tessellation: 22 },
      this.scene,
    );
    waist.position.set(0, 0.135 * scale, 0);
    waist.scaling.set(1.06, 1.0, 0.94);
    waist.material = rope;
    waist.parent = parent;

    // Crown lashing knot + forged rusted iron hoisting ring on top
    const knot = CreateSphere(
      `weight_knot_${this.serial++}`,
      { diameter: 0.068 * scale, segments: 10 },
      this.scene,
    );
    knot.scaling.set(1.1, 0.72, 1.05);
    knot.position.set(0, 0.285 * scale, 0);
    knot.material = rope;
    knot.parent = parent;

    const ring = CreateTorus(
      `weight_iron_ring_${this.serial++}`,
      { diameter: 0.11 * scale, thickness: 0.017 * scale, tessellation: 16 },
      this.scene,
    );
    ring.position.set(0, 0.34 * scale, 0);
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
      for (const sm of glbSolvedMeshes) {
        sm.isPickable = false;
        sm.setParent(solvedGroup);
      }

      const stickCount = stationId === "ruin" ? 1 : 3;
      const incenseMesh = glbSolvedMeshes.find((m) => m.name.includes("_incense"));
      let emberBaseY = 0.54;
      let emberBaseX = 0;
      let emberBaseZ = -0.02;
      if (incenseMesh) {
        incenseMesh.computeWorldMatrix(true);
        const ib = incenseMesh.getBoundingInfo().boundingBox;
        emberBaseY = ib.maximumWorld.y - root.position.y;
        emberBaseX = ib.centerWorld.x - root.position.x;
        emberBaseZ = ib.centerWorld.z - root.position.z;
      }
      const emberOffsets =
        stickCount === 1
          ? [[0, 0]]
          : [
              [-0.048, -0.008],
              [0, 0.018],
              [0.048, -0.008],
            ];
      for (const [ex, ez] of emberOffsets) {
        const tip = CreateSphere(
          `inc_ember_${this.serial++}`,
          { diameter: 0.011, segments: 8 },
          this.scene,
        );
        tip.position.set(emberBaseX + ex, emberBaseY, emberBaseZ + ez);
        tip.material = emberMat;
        tip.isPickable = false;
        tip.parent = solvedGroup;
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
      const repBrass = this.repousseBrassMat();
      this.lathe(
        offAnchor,
        "placed_m_dish",
        [
          [0, 0],
          [0.065, 0],
          [0.095, 0.022],
          [0.102, 0.028],
          [0.092, 0.03],
          [0.062, 0.006],
          [0, 0.006],
        ],
        [0, 0, 0],
        repBrass,
        22,
      );
      this.cyl(offAnchor, "placed_m_leaf", 0.155, 0.005, [0, 0.018, 0], leafMat, undefined, 16);
      const placedSpecs: readonly [number, number, "deep" | "golden"][] = [
        [-0.032, 0.022, "golden"],
        [0.036, -0.014, "deep"],
        [0.0, 0.036, "golden"],
        [-0.012, -0.034, "deep"],
        [0.022, 0.024, "golden"],
      ];
      for (const [mx, mz, variant] of placedSpecs) {
        this.buildMarigoldBlossom(offAnchor, [mx, 0.026, mz], 0.85, [0.1, mx * 8, -0.1], variant);
      }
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
  buildHallPendulumClock(root: TransformNode): HallClockHandles {
    const rosewood = this.mahoganyMat();
    const darkWood = this.darkHardwoodMat();
    const brass = this.brassAgedMat();
    const feltBack = this.pbrWebpMat(
      "clock_felt_back",
      "aged_cotton_linen_bc",
      "aged_cotton_linen_n",
      {
        uScale: 2,
        vScale: 2,
        albedoHex: "#1b1612",
        roughness: 0.96,
        metallic: 0.0,
        bumpLevel: 0.65,
      },
    );
    const bluedSteel = this.mat("clock_hand_blued_steel", "#131924", 0.28, 0.88);
    const dialMat = this.pbrWebpMat(
      "hall_clock_seikosha_dial",
      "clock_seikosha_dial_bc",
      "clock_seikosha_dial_n",
      {
        albedoHex: "#d6cab4",
        roughness: 0.38,
        metallic: 0.02,
        clearCoat: 0.28,
        clearCoatRough: 0.22,
        bumpLevel: 0.85,
        boxFrontFlip: true,
      },
    );
    const pendulumGlassMat = this.pbrWebpMat("clock_pend_glass", "clock_pendulum_glass_bc", null, {
      albedoHex: "#e6dbc2",
      roughness: 0.12,
      metallic: 0.06,
      clearCoat: 0.8,
      clearCoatRough: 0.08,
      hasAlpha: true,
      clamp: true,
    });

    // Deep French-polished rosewood regulator body (proper metric UVs — ZERO cartoon red stripes!)
    this.uvBox(root, "clock_body_main", [0.45, 0.94, 0.16], [0, 0, 0], rosewood, undefined, 0.45);
    // Stepped pediment crown & cornice moldings
    this.uvBox(
      root,
      "clock_crown_neck",
      [0.49, 0.028, 0.185],
      [0, 0.465, 0.01],
      darkWood,
      undefined,
      0.42,
    );
    this.uvBox(
      root,
      "clock_crown_cornice",
      [0.545, 0.058, 0.215],
      [0, 0.502, 0.018],
      rosewood,
      undefined,
      0.45,
    );
    this.uvBox(
      root,
      "clock_crown_crest",
      [0.35, 0.082, 0.165],
      [0, 0.562, 0.008],
      rosewood,
      undefined,
      0.42,
    );
    // Carved arched pediment crest cap
    this.cyl(
      root,
      "clock_crest_arch",
      0.165,
      0.155,
      [0, 0.585, 0.008],
      rosewood,
      [Math.PI / 2, 0, 0],
      18,
    );
    // Stepped base plinth & lower apron drop
    this.uvBox(
      root,
      "clock_base_neck",
      [0.49, 0.028, 0.185],
      [0, -0.465, 0.01],
      darkWood,
      undefined,
      0.42,
    );
    this.uvBox(
      root,
      "clock_base_mould",
      [0.535, 0.058, 0.208],
      [0, -0.502, 0.015],
      rosewood,
      undefined,
      0.45,
    );

    // Turned rosewood finials with brass collar ferrules (top center, twin sides, bottom drop)
    const finialProfile: [number, number][] = [
      [0.0, 0.0],
      [0.024, 0.0],
      [0.014, 0.024],
      [0.028, 0.056],
      [0.013, 0.09],
      [0.004, 0.128],
      [0.0, 0.134],
    ];
    this.lathe(root, "clock_finial_top", finialProfile, [0, 0.655, 0.01], rosewood, 18);
    this.cyl(root, "clock_finial_ring_t", 0.044, 0.012, [0, 0.658, 0.01], brass, undefined, 14);
    for (const sx of [-0.215, 0.215]) {
      this.lathe(root, "clock_finial_side", finialProfile, [sx, 0.53, 0.024], rosewood, 16);
      this.cyl(root, "clock_finial_ring_s", 0.04, 0.01, [sx, 0.534, 0.024], brass, undefined, 14);
    }
    const dropFinial = this.lathe(
      root,
      "clock_finial_drop",
      finialProfile,
      [0, -0.53, 0.014],
      rosewood,
      14,
    );
    dropFinial.rotation.z = Math.PI;
    dropFinial.scaling.set(0.82, 0.72, 0.82);

    // Turned side half-columns with antique brass capitals & plinth bases
    for (const px of [-0.205, 0.205]) {
      this.cyl(root, "clock_pilaster", 0.036, 0.82, [px, 0, 0.086], rosewood, undefined, 16);
      this.cyl(root, "clock_pilaster_cap", 0.046, 0.032, [px, 0.422, 0.086], brass, undefined, 16);
      this.cyl(
        root,
        "clock_pilaster_base",
        0.046,
        0.032,
        [px, -0.422, 0.086],
        brass,
        undefined,
        16,
      );
    }

    // Recessed dark-felt pendulum chamber + molded rosewood & brass hinged door frame
    this.box(root, "clock_pendulum_recess", [0.285, 0.425, 0.022], [0, -0.21, 0.072], feltBack);
    this.uvBox(
      root,
      "clock_door_l",
      [0.024, 0.452, 0.028],
      [-0.152, -0.21, 0.09],
      rosewood,
      undefined,
      0.3,
    );
    this.uvBox(
      root,
      "clock_door_r",
      [0.024, 0.452, 0.028],
      [0.152, -0.21, 0.09],
      rosewood,
      undefined,
      0.3,
    );
    this.uvBox(
      root,
      "clock_door_t",
      [0.328, 0.024, 0.028],
      [0, 0.004, 0.09],
      rosewood,
      undefined,
      0.3,
    );
    this.uvBox(
      root,
      "clock_door_b",
      [0.328, 0.024, 0.028],
      [0, -0.424, 0.09],
      rosewood,
      undefined,
      0.3,
    );
    // Inner antique brass glass fillet trim + tiny brass door hinges & right latch knob
    this.box(root, "clock_fillet_l", [0.008, 0.415, 0.012], [-0.136, -0.21, 0.096], brass);
    this.box(root, "clock_fillet_r", [0.008, 0.415, 0.012], [0.136, -0.21, 0.096], brass);
    this.box(root, "clock_fillet_t", [0.28, 0.008, 0.012], [0, -0.009, 0.096], brass);
    this.box(root, "clock_fillet_b", [0.28, 0.008, 0.012], [0, -0.41, 0.096], brass);
    for (const hy of [-0.08, -0.34]) {
      this.cyl(root, "clock_door_hinge", 0.009, 0.028, [-0.165, hy, 0.096], brass, undefined, 10);
    }
    this.cyl(
      root,
      "clock_door_latch",
      0.014,
      0.016,
      [0.156, -0.21, 0.108],
      brass,
      [Math.PI / 2, 0, 0],
      12,
    );

    // Translucent reverse-painted gold-filigree REGULATOR pendulum door glass pane!
    const pendGlass = CreatePlane(
      `clock_pendulum_glass_${this.serial++}`,
      { width: 0.272, height: 0.402 },
      this.scene,
    );
    pendGlass.position.set(0, -0.21, 0.104);
    pendGlass.rotation.y = Math.PI;
    pendGlass.material = pendulumGlassMat;
    pendGlass.isPickable = false;
    pendGlass.parent = root;

    // Spun antique-brass round dial bezel + hinge + latch + 1024px crazed SEIKOSHA porcelain dial
    const bezel = CreateTorus(
      `clock_bezel_${this.serial++}`,
      { diameter: 0.354, thickness: 0.026, tessellation: 36 },
      this.scene,
    );
    bezel.position.set(0, 0.24, 0.095);
    bezel.rotation.x = Math.PI / 2;
    bezel.material = brass;
    bezel.parent = root;
    const innerBezel = CreateTorus(
      `clock_bezel_inner_${this.serial++}`,
      { diameter: 0.33, thickness: 0.01, tessellation: 32 },
      this.scene,
    );
    innerBezel.position.set(0, 0.24, 0.104);
    innerBezel.rotation.x = Math.PI / 2;
    innerBezel.material = brass;
    innerBezel.parent = root;
    this.cyl(root, "clock_bezel_hinge", 0.011, 0.032, [-0.186, 0.24, 0.098], brass, undefined, 10);
    this.cyl(
      root,
      "clock_bezel_latch",
      0.012,
      0.016,
      [0.186, 0.24, 0.102],
      brass,
      [0, 0, Math.PI / 2],
      10,
    );

    this.cyl(root, "clock_face", 0.34, 0.014, [0, 0.24, 0.088], dialMat, [Math.PI / 2, 0, 0], 36);
    // Subtle convex glass crystal over dial
    const dialCrystal = CreateCylinder(
      `clock_crystal_${this.serial++}`,
      { diameter: 0.336, height: 0.003, tessellation: 32 },
      this.scene,
    );
    dialCrystal.position.set(0, 0.24, 0.12);
    dialCrystal.rotation.x = Math.PI / 2;
    dialCrystal.material = this.glassClearMat("clock_dial_glass", 0.16);
    dialCrystal.isPickable = false;
    dialCrystal.parent = root;

    // Pierced blued-steel Breguet spade hour hand & lance minute hand
    const hourHand = new TransformNode(`clock_hour_pivot_${this.serial++}`, this.scene);
    hourHand.parent = root;
    hourHand.position.set(0, 0.24, 0.103);
    this.box(hourHand, "clock_hour_stem", [0.011, 0.104, 0.005], [0, 0.034, 0], bluedSteel);
    this.box(hourHand, "clock_hour_spade", [0.024, 0.024, 0.006], [0, 0.068, 0], bluedSteel, [
      0,
      0,
      Math.PI / 4,
    ]);
    this.box(hourHand, "clock_hour_counter", [0.014, 0.022, 0.005], [0, -0.024, 0], bluedSteel);

    const minuteHand = new TransformNode(`clock_min_pivot_${this.serial++}`, this.scene);
    minuteHand.parent = root;
    minuteHand.position.set(0, 0.24, 0.111);
    this.box(minuteHand, "clock_min_stem", [0.0085, 0.152, 0.005], [0, 0.056, 0], bluedSteel);
    this.box(minuteHand, "clock_min_tip", [0.013, 0.013, 0.005], [0, 0.108, 0], bluedSteel, [
      0,
      0,
      Math.PI / 4,
    ]);
    this.box(minuteHand, "clock_min_counter", [0.012, 0.026, 0.005], [0, -0.026, 0], bluedSteel);
    this.cyl(
      root,
      "clock_center_boss",
      0.024,
      0.022,
      [0, 0.24, 0.113],
      brass,
      [Math.PI / 2, 0, 0],
      16,
    );

    // Classic gridiron/lyre antique-brass pendulum with engraved lenticular bob & rating nut
    const pendulumPivot = new TransformNode(`clock_pendulum_pivot_${this.serial++}`, this.scene);
    pendulumPivot.parent = root;
    pendulumPivot.position.set(0, -0.014, 0.088);
    for (const rx of [-0.018, 0, 0.018]) {
      this.cyl(pendulumPivot, "pend_rod", 0.0065, 0.305, [rx, -0.155, 0], brass, undefined, 8);
    }
    this.box(pendulumPivot, "pend_bar_t", [0.048, 0.01, 0.01], [0, -0.05, 0], brass);
    this.box(pendulumPivot, "pend_bar_b", [0.048, 0.01, 0.01], [0, -0.24, 0], brass);
    const bob = CreateSphere(
      `pend_bob_${this.serial++}`,
      { diameter: 0.118, segments: 24 },
      this.scene,
    );
    bob.scaling.set(1.0, 1.0, 0.32);
    bob.position.set(0, -0.315, 0.004);
    bob.material = brass;
    bob.parent = pendulumPivot;
    const bobRim = CreateTorus(
      `pend_bob_rim_${this.serial++}`,
      { diameter: 0.116, thickness: 0.008, tessellation: 24 },
      this.scene,
    );
    bobRim.position.set(0, -0.315, 0.004);
    bobRim.rotation.x = Math.PI / 2;
    bobRim.material = brass;
    bobRim.parent = pendulumPivot;
    // Bottom threaded brass rating adjustment nut
    this.cyl(
      pendulumPivot,
      "pend_rating_nut",
      0.014,
      0.022,
      [0, -0.382, 0.004],
      brass,
      undefined,
      8,
    );

    const hit = this.box(root, "hall_clock_hit", [0.65, 1.25, 0.4], [0, 0.05, 0.1], rosewood);
    hit.visibility = 0;
    mergeRigidHierarchy(hourHand);
    mergeRigidHierarchy(minuteHand);
    mergeRigidHierarchy(pendulumPivot);
    mergeRigidHierarchy(root, {
      skip: (m) =>
        m.isDescendantOf(hourHand) ||
        m.isDescendantOf(minuteHand) ||
        m.isDescendantOf(pendulumPivot) ||
        m === pendGlass ||
        m === dialCrystal,
    });

    return { hourHand, minuteHand, pendulumPivot };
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
