import { LETTERS, grandmothersLetter, type Letter } from "@/episodes/ep1/data/letters";
import { paperFace, paperSheet, paperWidth } from "@/ui/diegetic/paperProp";
import type { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { OfferingModels } from "@/episodes/ep1/act1/OfferingModels";
import type { Offering } from "@/episodes/ep1/data/betel";
import {
  studioBrandTextureUrl,
  villageBrandTextureUrl,
  type StudioBrandId,
  type VillageBrandId,
} from "@/shared/brandTextures";

export interface BuiltInspectItem {
  readonly root: TransformNode;
  readonly meshes: AbstractMesh[];
  /** Hero starting yaw (rad) so labels, faces, or carvings face Sora immediately. */
  readonly initialYaw: number;
  /** Hero starting pitch (rad). */
  readonly initialPitch: number;
}

export interface InspectPreset {
  readonly yaw: number;
  readonly pitch: number;
  readonly targetSize?: number;
}

/** Per-item hero framing angles and target size inside the close-up stage. */
export const INSPECT_PRESETS: Readonly<Record<string, InspectPreset>> = {
  lamp: { yaw: 0.35, pitch: 0.14, targetSize: 2.25 },
  matches: { yaw: -0.35, pitch: 0.28, targetSize: 2.0 },
  blessed_matches: { yaw: -0.35, pitch: 0.28, targetSize: 2.05 },
  oil: { yaw: 0.25, pitch: 0.12, targetSize: 2.25 },
  sketchbook: { yaw: -0.28, pitch: 0.24, targetSize: 2.15 },
  // Papers lying flat are tipped towards her (minus), or she would see their underside.
  letters: { yaw: -0.12, pitch: -0.95, targetSize: 2.15 },
  sok_journal: { yaw: -0.18, pitch: 0.28, targetSize: 2.15 },
  sok_journal_b: { yaw: -0.18, pitch: 0.28, targetSize: 2.15 },
  family_record: { yaw: -0.18, pitch: 0.28, targetSize: 2.15 },
  torn_drawing_half: { yaw: 0.08, pitch: 0.12, targetSize: 2.2 },
  seal_map: { yaw: 0.05, pitch: 0.12, targetSize: 2.3 },
  folded_slip: { yaw: -0.22, pitch: -0.95, targetSize: 2.0 },
  bronze_token: { yaw: 0.16, pitch: 0.12, targetSize: 2.15 },
  clock_pendulum: { yaw: 0.2, pitch: 0.08, targetSize: 2.35 },
  shed_key: { yaw: 0.2, pitch: 0.18, targetSize: 2.1 },
  barn_gate_key: { yaw: 0.2, pitch: 0.18, targetSize: 2.2 },
  drawer_key: { yaw: 0.2, pitch: 0.18, targetSize: 2.1 },
  sok_study_key: { yaw: 0.2, pitch: 0.18, targetSize: 2.1 },
  brass_key: { yaw: 0.2, pitch: 0.18, targetSize: 2.2 },
  brass_key_bow: { yaw: 0.2, pitch: 0.18, targetSize: 1.9 },
  brass_key_shaft: { yaw: 0.2, pitch: 0.18, targetSize: 1.9 },
  brass_key_bit: { yaw: 0.2, pitch: 0.18, targetSize: 1.9 },
  caretaker_key: { yaw: 0.2, pitch: 0.18, targetSize: 2.2 },
  iron_crowbar: { yaw: 0.25, pitch: 0.14, targetSize: 2.35 },
  crowbar: { yaw: 0.25, pitch: 0.14, targetSize: 2.35 },
  well_weight: { yaw: 0.38, pitch: 0.22, targetSize: 2.0 },
  well_hook: { yaw: 0.32, pitch: 0.18, targetSize: 2.2 },
  thorny_bamboo: { yaw: 0.3, pitch: 0.18, targetSize: 2.35 },
  betel_tray: { yaw: 0.25, pitch: 0.42, targetSize: 2.25 },
  betel: { yaw: 0.2, pitch: 0.45, targetSize: 2.1 },
  areca: { yaw: 0.35, pitch: 0.32, targetSize: 2.0 },
  lime: { yaw: 0.25, pitch: 0.24, targetSize: 2.05 },
  candle: { yaw: 0.25, pitch: 0.16, targetSize: 2.2 },
  yellow_candle: { yaw: 0.25, pitch: 0.16, targetSize: 2.2 },
  incense: { yaw: 0.28, pitch: 0.24, targetSize: 2.25 },
  well_water: { yaw: 0.22, pitch: 0.42, targetSize: 2.1 },
  water: { yaw: 0.22, pitch: 0.42, targetSize: 2.1 },
  rice: { yaw: 0.22, pitch: 0.42, targetSize: 2.1 },
  clay_bowl: { yaw: 0.25, pitch: 0.38, targetSize: 2.1 },
  sacred_thread: { yaw: 0.3, pitch: 0.28, targetSize: 2.05 },
  blessed_thread: { yaw: 0.3, pitch: 0.28, targetSize: 2.05 },
  ward_marigold: { yaw: 0.25, pitch: 0.42, targetSize: 2.15 },
  lotus: { yaw: 0.25, pitch: 0.34, targetSize: 2.1 },
  silver_betel_box: { yaw: 0.38, pitch: 0.28, targetSize: 2.05 },
  silver_inlay: { yaw: 0.18, pitch: 0.16, targetSize: 2.05 },
  clinic_photo: { yaw: -0.14, pitch: 0.12, targetSize: 2.2 },
  brass_compass: { yaw: 0.18, pitch: 0.46, targetSize: 2.05 },
  brass_fuse: { yaw: 0.35, pitch: 0.2, targetSize: 2.1 },
  terracotta_jar: { yaw: 0.28, pitch: 0.2, targetSize: 2.2 },
  shrine_soil: { yaw: 0.28, pitch: 0.24, targetSize: 2.1 },
  clinic_supplies: { yaw: 0.36, pitch: 0.24, targetSize: 2.2 },
  burnt_rubber: { yaw: 0.34, pitch: 0.26, targetSize: 2.05 },
  tailor_slip: { yaw: -0.1, pitch: 0.14, targetSize: 2.25 },
  white_silk_sash: { yaw: 0.24, pitch: 0.38, targetSize: 2.2 },
  yaymey_cabinet_key: { yaw: 0.22, pitch: 0.22, targetSize: 2.05 },
  household_tally: { yaw: -0.1, pitch: 0.16, targetSize: 2.3 },
  servant_hairpin: { yaw: 0.24, pitch: 0.18, targetSize: 2.25 },
  wooden_comb: { yaw: 0.18, pitch: 0.28, targetSize: 2.2 },
};

const DEFAULT_PRESET: InspectPreset = { yaw: 0.32, pitch: 0.22, targetSize: 2.1 };

/**
 * Pure normalization math: computes the offset and uniform scale needed to center a bounding box
 * at the origin and fit its longest diagonal/axis cleanly inside `targetSize`.
 */
export function normalizeInspectBounds(
  min: readonly [number, number, number],
  max: readonly [number, number, number],
  targetSize = 2.1,
): { offset: [number, number, number]; scale: number } {
  const cx = (min[0] + max[0]) * 0.5;
  const cy = (min[1] + max[1]) * 0.5;
  const cz = (min[2] + max[2]) * 0.5;
  const dx = Math.max(0, max[0] - min[0]);
  const dy = Math.max(0, max[1] - min[1]);
  const dz = Math.max(0, max[2] - min[2]);
  const span = Math.max(dx, dy, dz, 1e-4);
  const scale = targetSize / span;
  return { offset: [-cx * scale, -cy * scale, -cz * scale], scale };
}

/**
 * Builds a centered, reflection-lit PBR 3D inspection prop for any inventory item across
 * Episodes 1–3, reusing project PBR textures and OfferingModels geometry where available.
 */
export function buildInspectItem(
  scene: Scene,
  itemId: string,
  reflection: BaseTexture,
): BuiltInspectItem {
  const preset = INSPECT_PRESETS[itemId] ?? DEFAULT_PRESET;
  const root = new TransformNode(`inspect_root_${itemId}`, scene);
  const holder = new TransformNode(`inspect_model_${itemId}`, scene);
  holder.parent = root;

  const ctx = new PropBuilder(scene, reflection, holder);
  const offeringId = OFFERING_MAP[itemId];
  if (offeringId) {
    const offerings = new OfferingModels(scene);
    const model = offerings.make(offeringId);
    model.parent = holder;
  } else {
    ctx.build(itemId);
  }

  // Normalize position & uniform scale so every prop fills the close-up stage cleanly.
  holder.computeWorldMatrix(true);
  const meshes = holder.getChildMeshes(false);
  for (const m of meshes) {
    m.computeWorldMatrix(true);
    m.isPickable = false;
    const mat = m.material;
    if (mat instanceof PBRMaterial && !mat.reflectionTexture) {
      mat.reflectionTexture = reflection;
      mat.maxSimultaneousLights = 4;
    }
  }

  const bounds = holder.getHierarchyBoundingVectors(true);
  if (
    Number.isFinite(bounds.min.x) &&
    Number.isFinite(bounds.max.x) &&
    bounds.max.subtract(bounds.min).lengthSquared() > 1e-8
  ) {
    const { offset, scale } = normalizeInspectBounds(
      [bounds.min.x, bounds.min.y, bounds.min.z],
      [bounds.max.x, bounds.max.y, bounds.max.z],
      preset.targetSize ?? 2.1,
    );
    holder.scaling.setAll(scale);
    holder.position.set(offset[0], offset[1], offset[2]);
  }

  return {
    root,
    meshes,
    initialYaw: preset.yaw,
    initialPitch: preset.pitch,
  };
}

const OFFERING_MAP: Readonly<Record<string, Offering | "betel_tray">> = {
  betel_tray: "betel_tray",
  betel: "betel",
  areca: "areca",
  lime: "lime",
  candle: "candle",
  incense: "incense",
};

class PropBuilder {
  private serial = 0;

  constructor(
    private readonly scene: Scene,
    private readonly reflection: BaseTexture,
    private readonly parent: TransformNode,
  ) {}

  build(id: string): void {
    switch (id) {
      case "bronze_token":
        return this.buildBronzeToken();
      case "lamp":
        return this.buildHurricaneLamp();
      case "matches":
        return this.buildMatchbox(false);
      case "blessed_matches":
        return this.buildMatchbox(true);
      case "oil":
        return this.buildOilBottle();
      case "sketchbook":
        return this.buildSketchbook();
      case "letters":
        return this.buildLetters();
      case "sok_journal":
        return this.buildJournal(LETTERS.journalWall);
      case "sok_journal_b":
        return this.buildJournal(LETTERS.journalDesk);
      case "family_record":
        return this.buildJournal("old_document_real");
      case "torn_drawing_half":
        return this.buildLetterSheet(LETTERS.tornDrawing, 0.21);
      case "seal_map":
        return this.buildFlatPaper("sok_seal_map_bc", 0.25, 0.1875, false, "sok_seal_map_n");
      case "folded_slip":
        return this.buildFoldedSlip();
      case "shed_key":
        return this.buildKey("iron", 0.085);
      case "barn_gate_key":
        return this.buildKey("iron", 0.125);
      case "drawer_key":
        return this.buildKey("brass", 0.075);
      case "sok_study_key":
        return this.buildKey("iron", 0.1);
      case "brass_key":
        return this.buildKey("brass", 0.115);
      case "caretaker_key":
        // Matches the world prop in ep2_world.py: an old Chinese padlock key in brass.
        return this.buildKey("brass", 0.11);
      case "brass_key_bow":
        return this.buildKeyFragment("bow");
      case "brass_key_shaft":
        return this.buildKeyFragment("shaft");
      case "brass_key_bit":
        return this.buildKeyFragment("bit");
      case "clock_pendulum":
        return this.buildClockPendulum();
      case "iron_crowbar":
      case "crowbar":
        return this.buildCrowbar();
      case "well_weight":
        return this.buildWellWeight();
      case "well_hook":
        return this.buildWellHook();
      case "well_water":
      case "water":
        return this.buildBowl("water");
      case "rice":
        return this.buildBowl("rice");
      case "clay_bowl":
        return this.buildBowl("empty");
      case "sacred_thread":
      case "blessed_thread":
        return this.buildSacredThread();
      case "ward_marigold":
        return this.buildWardMarigold();
      case "thorny_bamboo":
        return this.buildThornyBamboo();
      case "yellow_candle":
        return this.buildYellowCandleBundle();
      case "lotus":
        return this.buildLotus();
      case "silver_betel_box":
        return this.buildSilverBetelBox();
      case "silver_inlay":
        return this.buildSilverInlay();
      case "clinic_photo":
        return this.buildClinicPhoto();
      case "brass_compass":
        return this.buildCompass();
      case "brass_fuse":
        return this.buildFuse();
      case "terracotta_jar":
        return this.buildTerracottaJar(true);
      case "shrine_soil":
        return this.buildTerracottaJar(false);
      case "clinic_supplies":
        return this.buildPlanksBundle();
      case "burnt_rubber":
        return this.buildParcel("#2c241d");
      case "tailor_slip":
        return this.buildTailorSlip();
      case "white_silk_sash":
        return this.buildWhiteSilkSash();
      case "yaymey_cabinet_key":
        return this.buildCabinetKey();
      case "household_tally":
        return this.buildHouseholdTally();
      case "servant_hairpin":
        return this.buildServantHairpin();
      case "wooden_comb":
        return this.buildWoodenComb();
      default:
        return this.buildParcel("#6b5642");
    }
  }

  // ------------------------------------------------------------------ PBR material helpers

  private villageMat(
    name: string,
    bcId: VillageBrandId,
    nId: VillageBrandId | null,
    opts: {
      hex?: string;
      roughness?: number;
      metallic?: number;
      bump?: number;
      scale?: number;
      clearCoat?: number;
      clamp?: boolean;
      doubleSided?: boolean;
    } = {},
  ): PBRMaterial {
    return this.texMat(
      name,
      villageBrandTextureUrl(bcId),
      nId ? villageBrandTextureUrl(nId) : null,
      opts,
    );
  }

  private studioMat(
    name: string,
    bcId: StudioBrandId,
    nId: VillageBrandId | null,
    opts: {
      hex?: string;
      roughness?: number;
      metallic?: number;
      bump?: number;
      scale?: number;
      clearCoat?: number;
      clamp?: boolean;
      doubleSided?: boolean;
    } = {},
  ): PBRMaterial {
    return this.texMat(
      name,
      studioBrandTextureUrl(bcId),
      nId ? villageBrandTextureUrl(nId) : null,
      opts,
    );
  }

  private texMat(
    name: string,
    bcUrl: string,
    nUrl: string | null,
    opts: {
      hex?: string;
      roughness?: number;
      metallic?: number;
      bump?: number;
      scale?: number;
      clearCoat?: number;
      clamp?: boolean;
      doubleSided?: boolean;
    },
  ): PBRMaterial {
    const m = new PBRMaterial(`M_insp_${name}_${this.serial++}`, this.scene);
    const wrap = opts.clamp ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
    const sc = opts.scale ?? 1;
    const bc = new Texture(bcUrl, this.scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
    bc.wrapU = wrap;
    bc.wrapV = wrap;
    bc.uScale = sc;
    bc.vScale = sc;
    bc.anisotropicFilteringLevel = 8;
    m.albedoTexture = bc;
    if (nUrl) {
      const nt = new Texture(nUrl, this.scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
      nt.wrapU = wrap;
      nt.wrapV = wrap;
      nt.uScale = sc;
      nt.vScale = sc;
      nt.level = opts.bump ?? 1.0;
      m.bumpTexture = nt;
    }
    m.albedoColor = Color3.FromHexString(opts.hex ?? "#ffffff").toLinearSpace();
    m.roughness = opts.roughness ?? 0.72;
    m.metallic = opts.metallic ?? 0;
    m.reflectionTexture = this.reflection;
    m.maxSimultaneousLights = 4;
    if (opts.clearCoat) {
      m.clearCoat.isEnabled = true;
      m.clearCoat.intensity = opts.clearCoat;
      m.clearCoat.roughness = 0.22;
    }
    if (opts.doubleSided) {
      m.backFaceCulling = false;
      m.twoSidedLighting = true;
    }
    return m;
  }

  private plainMat(
    name: string,
    hex: string,
    roughness: number,
    metallic = 0,
    alpha = 1,
  ): PBRMaterial {
    const m = new PBRMaterial(`M_insp_${name}_${this.serial++}`, this.scene);
    m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
    m.roughness = roughness;
    m.metallic = metallic;
    m.reflectionTexture = this.reflection;
    m.maxSimultaneousLights = 4;
    if (alpha < 1) {
      m.alpha = alpha;
      m.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      m.clearCoat.isEnabled = true;
      m.clearCoat.intensity = 0.9;
      m.clearCoat.roughness = 0.06;
    }
    return m;
  }

  private brassMat(): PBRMaterial {
    return this.villageMat("brass", "prop_antique_brass_bc", "prop_antique_brass_n", {
      hex: "#dec894",
      roughness: 0.36,
      metallic: 0.86,
      bump: 1.05,
      scale: 1.6,
      clearCoat: 0.14,
    });
  }

  private ironMat(): PBRMaterial {
    return this.villageMat("iron", "prop_dark_iron_bc", "prop_dark_iron_n", {
      hex: "#8e8880",
      roughness: 0.56,
      metallic: 0.78,
      bump: 1.25,
      scale: 1.8,
    });
  }

  private redCordMat(): PBRMaterial {
    return this.villageMat("red_cord", "aged_cotton_linen_bc", "aged_cotton_linen_n", {
      hex: "#8b1d17",
      roughness: 0.88,
      metallic: 0,
      bump: 1.1,
      scale: 3,
    });
  }

  private ropeMat(): PBRMaterial {
    return this.villageMat("rope", "hemp_rope_bc", "hemp_rope_n", {
      hex: "#9b8868",
      roughness: 0.94,
      metallic: 0,
      bump: 1.3,
      scale: 2.5,
    });
  }

  private add(
    mesh: Mesh,
    pos: [number, number, number],
    mat: PBRMaterial,
    rot?: [number, number, number],
  ): Mesh {
    mesh.parent = this.parent;
    mesh.position.set(pos[0], pos[1], pos[2]);
    if (rot) mesh.rotation.set(rot[0], rot[1], rot[2]);
    mesh.material = mat;
    return mesh;
  }

  private lathe(
    profile: [number, number][],
    pos: [number, number, number],
    mat: PBRMaterial,
    tess = 40,
  ): Mesh {
    const m = CreateLathe(
      `insp_lathe_${this.serial++}`,
      { shape: profile.map(([r, y]) => new Vector3(r, y, 0)), tessellation: tess, closed: true },
      this.scene,
    );
    return this.add(m, pos, mat);
  }

  // ------------------------------------------------------------------ Item builders

  /** Sculpted Angkorian cast-bronze pendant (First Seal) with front & back relief faces. */
  private buildBronzeToken(): void {
    const brass = this.brassMat();
    const face = this.villageMat("token_face", "khmer_bronze_token_bc", "khmer_bronze_token_n", {
      hex: "#e6d8ba",
      roughness: 0.34,
      metallic: 0.86,
      bump: 1.9,
      clearCoat: 0.18,
      clamp: true,
      doubleSided: true,
    });
    const rim = this.lathe(
      [
        [0, -0.008],
        [0.068, -0.008],
        [0.075, -0.004],
        [0.076, 0.004],
        [0.071, 0.0085],
        [0.064, 0.009],
        [0.06, 0.006],
        [0, 0.006],
      ],
      [0, 0, 0],
      brass,
      48,
    );
    rim.rotation.x = Math.PI / 2;

    const front = CreateDisc("insp_token_front", { radius: 0.066, tessellation: 48 }, this.scene);
    this.add(front, [0, 0, -0.0086], face);

    const back = CreateDisc("insp_token_back", { radius: 0.066, tessellation: 48 }, this.scene);
    this.add(back, [0, 0, 0.0086], face, [0, Math.PI, 0]);

    this.add(
      CreateCylinder(
        "insp_token_lug",
        { diameter: 0.022, height: 0.014, tessellation: 20 },
        this.scene,
      ),
      [0, 0.078, 0],
      brass,
      [Math.PI / 2, 0, 0],
    );
    this.add(
      CreateTorus(
        "insp_token_ring",
        { diameter: 0.028, thickness: 0.0055, tessellation: 28 },
        this.scene,
      ),
      [0, 0.094, 0],
      brass,
    );
  }

  /** Vintage golden-brass hurricane lantern matching Sora's handheld lamp (`shared_lamp.glb`). */
  private buildHurricaneLamp(): void {
    const body = this.villageMat("lamp_body", "al_brass_bc", "al_brass_n", {
      hex: "#d2ad68",
      roughness: 0.36,
      metallic: 0.86,
      bump: 0.85,
      clearCoat: 0.22,
    });
    const brass = this.brassMat();
    const glass = this.plainMat("lamp_glass", "#d8e0d8", 0.06, 0.04, 0.28);
    const wick = this.plainMat("lamp_wick", "#d8c8a2", 0.94, 0);

    // Oil fount base
    this.lathe(
      [
        [0, 0],
        [0.072, 0],
        [0.078, 0.012],
        [0.074, 0.042],
        [0.055, 0.062],
        [0.036, 0.068],
        [0.036, 0.076],
        [0, 0.076],
      ],
      [0, 0, 0],
      body,
      36,
    );
    // Brass burner collar & filler cap
    this.lathe(
      [
        [0, 0.074],
        [0.034, 0.074],
        [0.036, 0.088],
        [0.026, 0.098],
        [0.018, 0.105],
        [0, 0.105],
      ],
      [0, 0, 0],
      brass,
      30,
    );
    this.add(
      CreateCylinder(
        "insp_lamp_cap",
        { diameter: 0.016, height: 0.014, tessellation: 16 },
        this.scene,
      ),
      [0.048, 0.056, 0.018],
      brass,
      [0, 0, -0.45],
    );
    this.add(
      CreateBox("insp_lamp_wick", { width: 0.016, height: 0.018, depth: 0.003 }, this.scene),
      [0, 0.112, 0],
      wick,
    );
    // Bulbous glass chimney globe
    this.lathe(
      [
        [0.028, 0.095],
        [0.042, 0.115],
        [0.056, 0.15],
        [0.055, 0.185],
        [0.038, 0.215],
        [0.028, 0.226],
      ],
      [0, 0, 0],
      glass,
      32,
    );
    // Upper chimney hood & cap
    this.lathe(
      [
        [0.027, 0.224],
        [0.042, 0.232],
        [0.036, 0.258],
        [0.048, 0.268],
        [0.024, 0.285],
        [0.01, 0.295],
        [0, 0.295],
      ],
      [0, 0, 0],
      body,
      32,
    );
    // Twin side air-draft tubes
    for (const side of [-1, 1]) {
      const path = [
        new Vector3(side * 0.068, 0.042, 0),
        new Vector3(side * 0.086, 0.09, 0),
        new Vector3(side * 0.086, 0.2, 0),
        new Vector3(side * 0.068, 0.25, 0),
        new Vector3(side * 0.034, 0.262, 0),
      ];
      this.add(
        CreateTube(
          `insp_lamp_tube_${side}`,
          { path, radius: 0.0075, tessellation: 14, cap: Mesh.CAP_ALL },
          this.scene,
        ),
        [0, 0, 0],
        body,
      );
    }
    // Wire bail handle
    const bail: Vector3[] = [];
    for (let i = 0; i <= 18; i++) {
      const a = (i / 18) * Math.PI;
      bail.push(new Vector3(Math.cos(a) * 0.086, 0.245 + Math.sin(a) * 0.095, 0));
    }
    this.add(
      CreateTube(
        "insp_lamp_bail",
        { path: bail, radius: 0.0032, tessellation: 10, cap: Mesh.CAP_ALL },
        this.scene,
      ),
      [0, 0, 0],
      brass,
    );
  }

  /** Vintage Elephant safety matchbox (standard or red-corded blessed matches). */
  private buildMatchbox(blessed: boolean): void {
    const sleeve = this.villageMat("match_sleeve", "aged_cotton_linen_bc", "paper_fiber_n", {
      hex: "#c4b698",
      roughness: 0.88,
      bump: 0.7,
    });
    const label = this.studioMat("match_label", "matchbox_label", "paper_fiber_n", {
      hex: "#e8dfc8",
      roughness: 0.82,
      bump: 0.55,
      clamp: true,
    });
    const striker = this.villageMat("match_striker", "prop_dark_iron_bc", "prop_dark_iron_n", {
      hex: "#6e3c2c",
      roughness: 0.94,
      bump: 1.4,
    });
    const trayWood = this.villageMat("match_tray", "bamboo_culm_bc", "bamboo_culm_n", {
      hex: "#cdb98e",
      roughness: 0.86,
      bump: 0.85,
    });
    const tip = this.plainMat("match_tip", blessed ? "#9c221a" : "#7c261c", 0.78, 0);

    // Outer sleeve
    this.add(
      CreateBox("insp_mb_sleeve", { width: 0.056, height: 0.018, depth: 0.038 }, this.scene),
      [0, 0, 0],
      sleeve,
    );
    // Top & bottom art labels
    this.add(
      CreatePlane("insp_mb_top", { width: 0.052, height: 0.034 }, this.scene),
      [0, 0.0094, 0],
      label,
      [Math.PI / 2, 0, 0],
    );
    this.add(
      CreatePlane("insp_mb_bot", { width: 0.052, height: 0.034 }, this.scene),
      [0, -0.0094, 0],
      label,
      [-Math.PI / 2, Math.PI, 0],
    );
    // Striker strips on both long sides
    for (const s of [-1, 1]) {
      this.add(
        CreateBox(
          `insp_mb_striker_${s}`,
          { width: 0.055, height: 0.015, depth: 0.0012 },
          this.scene,
        ),
        [0, 0, s * 0.0194],
        striker,
      );
    }
    // Slightly slid-open inner wood tray with matchsticks inside
    this.add(
      CreateBox("insp_mb_tray", { width: 0.052, height: 0.014, depth: 0.033 }, this.scene),
      [0.018, 0, 0],
      trayWood,
    );
    for (let i = -3; i <= 3; i++) {
      const z = i * 0.0042;
      this.add(
        CreateBox(
          `insp_match_stick_${i}`,
          { width: 0.044, height: 0.0024, depth: 0.0024 },
          this.scene,
        ),
        [0.019, 0.005, z],
        trayWood,
      );
      this.add(
        CreateSphere(`insp_match_head_${i}`, { diameter: 0.0044, segments: 10 }, this.scene),
        [0.041, 0.005, z],
        tip,
      );
    }
    if (blessed) {
      const cord = this.redCordMat();
      this.add(
        CreateBox("insp_mb_cord_x", { width: 0.06, height: 0.021, depth: 0.004 }, this.scene),
        [0, 0, 0],
        cord,
      );
      this.add(
        CreateBox("insp_mb_cord_z", { width: 0.004, height: 0.021, depth: 0.042 }, this.scene),
        [0, 0, 0],
        cord,
      );
      this.add(
        CreateSphere("insp_mb_knot", { diameter: 0.009, segments: 12 }, this.scene),
        [0, 0.0115, 0],
        cord,
      );
    }
  }

  /** Dark amber glass kerosene bottle with real Caltex vintage label & cork stopper. */
  private buildOilBottle(): void {
    const glass = this.plainMat("oil_glass", "#543214", 0.1, 0.05, 0.72);
    const fuel = this.plainMat("oil_fuel", "#c88e32", 0.14, 0, 0.6);
    const cork = this.villageMat("oil_cork", "prop_teak_aged_bc", "prop_teak_aged_n", {
      hex: "#a8845c",
      roughness: 0.92,
      bump: 1.2,
    });
    const label = this.villageMat("oil_label", "caltex_oil_bottle_label_bc", "paper_fiber_n", {
      hex: "#e4d8c0",
      roughness: 0.84,
      bump: 0.5,
      clamp: true,
    });
    if (label.albedoTexture instanceof Texture) {
      label.albedoTexture.uScale = -1;
      label.albedoTexture.uOffset = 1;
    }

    this.lathe(
      [
        [0, 0],
        [0.04, 0],
        [0.043, 0.012],
        [0.043, 0.135],
        [0.036, 0.165],
        [0.017, 0.188],
        [0.016, 0.228],
        [0.02, 0.234],
        [0.018, 0.242],
        [0.013, 0.242],
      ],
      [0, 0, 0],
      glass,
      36,
    );
    this.add(
      CreateCylinder(
        "insp_oil_fuel",
        { diameter: 0.076, height: 0.115, tessellation: 28 },
        this.scene,
      ),
      [0, 0.062, 0],
      fuel,
    );
    this.add(
      CreateCylinder(
        "insp_oil_label",
        { diameter: 0.087, height: 0.088, tessellation: 32, hasRings: false },
        this.scene,
      ),
      [0, 0.075, 0],
      label,
    );
    this.add(
      CreateCylinder(
        "insp_oil_cork",
        { diameterTop: 0.026, diameterBottom: 0.02, height: 0.026, tessellation: 20 },
        this.scene,
      ),
      [0, 0.248, 0],
      cork,
    );
  }

  /** Leather-bound artist sketchbook with brass corner guards and cream pages. */
  private buildSketchbook(): void {
    const leather = this.villageMat(
      "sb_leather",
      "prop_leather_ledger_bc",
      "prop_leather_ledger_n",
      {
        hex: "#6e4630",
        roughness: 0.66,
        bump: 1.2,
        clearCoat: 0.14,
      },
    );
    const pages = this.villageMat("sb_pages", "real_book_pages", "paper_fiber_n", {
      hex: "#dfd3b8",
      roughness: 0.92,
      bump: 0.8,
    });
    const brass = this.brassMat();
    const ribbon = this.redCordMat();

    // Front & back covers + spine
    this.add(
      CreateBox("insp_sb_front", { width: 0.16, height: 0.22, depth: 0.005 }, this.scene),
      [0, 0, -0.013],
      leather,
    );
    this.add(
      CreateBox("insp_sb_back", { width: 0.16, height: 0.22, depth: 0.005 }, this.scene),
      [0, 0, 0.013],
      leather,
    );
    this.add(
      CreateBox("insp_sb_spine", { width: 0.012, height: 0.222, depth: 0.032 }, this.scene),
      [-0.078, 0, 0],
      leather,
    );
    // Page block
    this.add(
      CreateBox("insp_sb_pages", { width: 0.148, height: 0.208, depth: 0.022 }, this.scene),
      [0.003, 0, 0],
      pages,
    );
    // Spine ribs & brass corners
    for (let i = -2; i <= 2; i++) {
      this.add(
        CreateBox(`insp_sb_rib_${i}`, { width: 0.015, height: 0.006, depth: 0.034 }, this.scene),
        [-0.079, i * 0.04, 0],
        leather,
      );
    }
    for (const sy of [-1, 1]) {
      this.add(
        CreateBox(
          `insp_sb_corner_${sy}`,
          { width: 0.022, height: 0.022, depth: 0.008 },
          this.scene,
        ),
        [0.07, sy * 0.099, -0.013],
        brass,
      );
    }
    this.add(
      CreateBox("insp_sb_clasp", { width: 0.016, height: 0.028, depth: 0.032 }, this.scene),
      [0.081, 0, 0],
      brass,
    );
    this.add(
      CreateBox("insp_sb_ribbon", { width: 0.01, height: 0.045, depth: 0.002 }, this.scene),
      [0.02, -0.125, 0],
      ribbon,
    );
  }

  /** Bundle of airmail letters from Yay Mey tied with red twine and vintage postage stamp. */
  private buildLetters(): void {
    const env = this.villageMat("let_env", "aged_cotton_linen_bc", "paper_fiber_n", {
      hex: "#d9ccb0",
      roughness: 0.9,
      bump: 0.75,
    });
    const stamp = this.studioMat("let_stamp", "cambodia_stamp", "paper_fiber_n", {
      hex: "#f0e8d4",
      roughness: 0.85,
      bump: 0.4,
      clamp: true,
    });
    const cord = this.redCordMat();

    for (let i = 0; i < 4; i++) {
      this.add(
        CreateBox(`insp_let_${i}`, { width: 0.175, height: 0.0045, depth: 0.112 }, this.scene),
        [(i - 1.5) * 0.003, i * 0.0052, (i % 2) * 0.004 - 0.002],
        env,
        [0, (i - 1.5) * 0.045, 0],
      );
    }
    this.add(
      CreatePlane("insp_let_stamp", { width: 0.026, height: 0.032 }, this.scene),
      [0.062, 0.0185, 0.032],
      stamp,
      [Math.PI / 2, 0.06, 0],
    );
    // Her last letter on top, under the twine.
    const letter = paperSheet(this.scene, "insp_let_written", grandmothersLetter(), {
      height: 0.108,
      relief: 0.5,
    });
    this.add(
      letter,
      [-0.022, 0.0182, 0],
      this.lampLit(letter.material as PBRMaterial),
      [0, 0.05, 0],
    );
    // Red twine wrap + knot
    this.add(
      CreateBox("insp_let_twine_x", { width: 0.182, height: 0.028, depth: 0.004 }, this.scene),
      [0, 0.0085, 0],
      cord,
    );
    this.add(
      CreateBox("insp_let_twine_z", { width: 0.004, height: 0.028, depth: 0.12 }, this.scene),
      [0, 0.0085, 0],
      cord,
    );
    this.add(
      CreateSphere("insp_let_knot", { diameter: 0.011, segments: 12 }, this.scene),
      [0, 0.0235, 0],
      cord,
    );
  }

  /** Stacked handwritten pages of Uncle Sok's journal tied with hemp string. */
  private buildJournal(written: Letter | VillageBrandId): void {
    const back = this.villageMat("jrn_back", "old_document_real", "paper_fiber_n", {
      hex: "#c4b496",
      roughness: 0.94,
      bump: 0.7,
      clamp: true,
    });
    const rope = this.ropeMat();
    // Tied below the sketch on his own pages, as they are where she finds them.
    const tieY = typeof written === "string" ? -0.03 : -0.083;

    this.add(
      CreateBox("insp_jrn_stack", { width: 0.165, height: 0.225, depth: 0.012 }, this.scene),
      [0, 0, 0],
      back,
    );
    if (typeof written === "string") {
      const page = this.villageMat("jrn_page", written, "paper_fiber_n", {
        hex: "#dcd0b4",
        roughness: 0.9,
        bump: 0.65,
        clamp: true,
      });
      this.add(
        CreatePlane("insp_jrn_front", { width: 0.16, height: 0.22 }, this.scene),
        [0, 0, -0.0064],
        page,
      );
    } else {
      this.addLetter(written, 0.218, [0, 0, -0.0064], 0.35);
    }
    this.add(
      CreatePlane("insp_jrn_rear", { width: 0.16, height: 0.22 }, this.scene),
      [0, 0, 0.0064],
      back,
      [0, Math.PI, 0],
    );
    this.add(
      CreateBox("insp_jrn_tie", { width: 0.17, height: 0.0045, depth: 0.0195 }, this.scene),
      [0, tieY, -0.002],
      rope,
    );
  }

  /** A letter's own sheet, facing the viewer: the one she found and the one she reads. */
  private addLetter(
    letter: Letter,
    height: number,
    at: [number, number, number],
    relief = 0.8,
  ): Mesh {
    const sheet = paperSheet(this.scene, "insp_letter", letter, { height, relief });
    const face = this.lampLit(sheet.material as PBRMaterial);
    return this.add(sheet, at, face, [-Math.PI / 2, 0, 0]);
  }

  /** Old paper under the bag's strong lamp: toned down so the pencil is not bleached out. */
  private lampLit(face: PBRMaterial): PBRMaterial {
    face.albedoColor = new Color3(0.68, 0.57, 0.39);
    return face;
  }

  /** A single loose sheet, with the bare back of its paper. */
  private buildLetterSheet(letter: Letter, height: number): void {
    this.addLetter(letter, height, [0, 0, 0], 1.4);
  }

  /** Flat printed/drawn paper artifact (Sok's seal map, clinic photograph). */
  private buildFlatPaper(
    texId: VillageBrandId,
    width: number,
    height: number,
    photo = false,
    normalId?: VillageBrandId,
  ): void {
    const front = this.villageMat(
      "paper_front",
      texId,
      photo ? null : (normalId ?? "paper_fiber_n"),
      {
        hex: photo ? "#e8e2d4" : "#f0e8d8",
        roughness: photo ? 0.38 : 0.92,
        bump: normalId ? 1.05 : 0.6,
        clearCoat: photo ? 0.35 : 0,
        clamp: true,
      },
    );
    const back = this.villageMat("paper_back", "aged_cotton_linen_bc", "paper_fiber_n", {
      hex: "#c8ba9e",
      roughness: 0.94,
      bump: 0.75,
    });
    const depth = photo ? 0.003 : 0.0018;
    this.add(CreateBox("insp_sheet_base", { width, height, depth }, this.scene), [0, 0, 0], back);
    this.add(
      CreatePlane("insp_sheet_front", { width: width * 0.96, height: height * 0.96 }, this.scene),
      [0, 0, -depth * 0.58],
      front,
    );
  }

  /** Sok's wax-sealed folded slip bound with red cord. */
  private buildFoldedSlip(): void {
    const paper = this.villageMat("slip_paper", "old_document_real", "paper_fiber_n", {
      hex: "#d2c4a4",
      roughness: 0.92,
      bump: 0.75,
      clamp: true,
    });
    const wax = this.plainMat("slip_wax", "#7a1414", 0.36, 0.05);
    const cord = this.redCordMat();

    this.add(
      CreateBox("insp_slip_body", { width: 0.125, height: 0.007, depth: 0.072 }, this.scene),
      [0, 0, 0],
      paper,
    );
    this.add(
      CreateBox("insp_slip_flap", { width: 0.123, height: 0.003, depth: 0.04 }, this.scene),
      [0, 0.0045, -0.012],
      paper,
    );
    this.add(
      CreateBox("insp_slip_cord", { width: 0.004, height: 0.01, depth: 0.076 }, this.scene),
      [0, 0, 0],
      cord,
    );
    this.add(
      CreateCylinder(
        "insp_slip_wax",
        { diameter: 0.022, height: 0.0055, tessellation: 24 },
        this.scene,
      ),
      [0, 0.0072, 0.006],
      wax,
    );
    this.add(
      CreateTorus(
        "insp_slip_wax_rim",
        { diameter: 0.02, thickness: 0.0032, tessellation: 24 },
        this.scene,
      ),
      [0, 0.0094, 0.006],
      wax,
    );
  }

  /** Sculpted antique warded key (forged iron or aged brass). */
  private buildKey(metal: "iron" | "brass", length: number): void {
    const mat = metal === "brass" ? this.brassMat() : this.ironMat();
    const s = length / 0.11;
    // Ornate bow ring
    this.add(
      CreateTorus(
        "insp_key_bow",
        { diameter: 0.036 * s, thickness: 0.0065 * s, tessellation: 28 },
        this.scene,
      ),
      [-0.044 * s, 0, 0],
      mat,
      [Math.PI / 2, 0, 0],
    );
    this.add(
      CreateTorus(
        "insp_key_bow_in",
        { diameter: 0.016 * s, thickness: 0.004 * s, tessellation: 20 },
        this.scene,
      ),
      [-0.044 * s, 0, 0],
      mat,
      [Math.PI / 2, 0, 0],
    );
    // Decorative neck collar
    this.add(
      CreateCylinder(
        "insp_key_collar",
        { diameter: 0.014 * s, height: 0.009 * s, tessellation: 20 },
        this.scene,
      ),
      [-0.022 * s, 0, 0],
      mat,
      [0, 0, Math.PI / 2],
    );
    // Main barrel shaft
    this.add(
      CreateCylinder(
        "insp_key_shaft",
        { diameter: 0.0085 * s, height: 0.076 * s, tessellation: 20 },
        this.scene,
      ),
      [0.018 * s, 0, 0],
      mat,
      [0, 0, Math.PI / 2],
    );
    this.add(
      CreateSphere("insp_key_tip", { diameter: 0.009 * s, segments: 14 }, this.scene),
      [0.056 * s, 0, 0],
      mat,
    );
    // Stepped warded bit teeth
    this.add(
      CreateBox(
        "insp_key_bit_1",
        { width: 0.007 * s, height: 0.024 * s, depth: 0.0045 * s },
        this.scene,
      ),
      [0.048 * s, -0.014 * s, 0],
      mat,
    );
    this.add(
      CreateBox(
        "insp_key_bit_2",
        { width: 0.006 * s, height: 0.016 * s, depth: 0.0045 * s },
        this.scene,
      ),
      [0.038 * s, -0.01 * s, 0],
      mat,
    );
    this.add(
      CreateBox(
        "insp_key_bit_3",
        { width: 0.007 * s, height: 0.022 * s, depth: 0.0045 * s },
        this.scene,
      ),
      [0.029 * s, -0.013 * s, 0],
      mat,
    );
  }

  /** Jagged fractured piece of Uncle Sok's 3-part brass chest key. */
  private buildKeyFragment(part: "bow" | "shaft" | "bit"): void {
    const brass = this.brassMat();
    const breakFace = this.plainMat("brass_break", "#e4c986", 0.22, 0.92);
    if (part === "bow") {
      this.add(
        CreateTorus(
          "insp_kb_ring",
          { diameter: 0.038, thickness: 0.007, tessellation: 28 },
          this.scene,
        ),
        [-0.012, 0, 0],
        brass,
        [Math.PI / 2, 0, 0],
      );
      this.add(
        CreateCylinder(
          "insp_kb_collar",
          { diameter: 0.015, height: 0.01, tessellation: 20 },
          this.scene,
        ),
        [0.011, 0, 0],
        brass,
        [0, 0, Math.PI / 2],
      );
      this.add(
        CreateCylinder(
          "insp_kb_stub",
          { diameter: 0.009, height: 0.014, tessellation: 16 },
          this.scene,
        ),
        [0.022, 0, 0],
        brass,
        [0, 0, Math.PI / 2],
      );
      this.add(
        CreateBox("insp_kb_jag", { width: 0.006, height: 0.008, depth: 0.008 }, this.scene),
        [0.03, 0.001, 0],
        breakFace,
        [0.4, 0.3, 0.5],
      );
    } else if (part === "shaft") {
      this.add(
        CreateCylinder(
          "insp_ks_bar",
          { diameter: 0.009, height: 0.052, tessellation: 20 },
          this.scene,
        ),
        [0, 0, 0],
        brass,
        [0, 0, Math.PI / 2],
      );
      this.add(
        CreateBox("insp_ks_jag_l", { width: 0.007, height: 0.0085, depth: 0.008 }, this.scene),
        [-0.027, 0, 0],
        breakFace,
        [0.5, 0.2, 0.4],
      );
      this.add(
        CreateBox("insp_ks_jag_r", { width: 0.007, height: 0.0085, depth: 0.008 }, this.scene),
        [0.027, 0, 0],
        breakFace,
        [-0.4, 0.3, -0.5],
      );
    } else {
      this.add(
        CreateCylinder(
          "insp_kbt_bar",
          { diameter: 0.009, height: 0.036, tessellation: 20 },
          this.scene,
        ),
        [0.006, 0, 0],
        brass,
        [0, 0, Math.PI / 2],
      );
      this.add(
        CreateBox("insp_kbt_jag", { width: 0.006, height: 0.008, depth: 0.008 }, this.scene),
        [-0.013, 0, 0],
        breakFace,
        [0.4, 0.4, 0.5],
      );
      this.add(
        CreateBox("insp_kbt_t1", { width: 0.007, height: 0.024, depth: 0.0045 }, this.scene),
        [0.018, -0.014, 0],
        brass,
      );
      this.add(
        CreateBox("insp_kbt_t2", { width: 0.006, height: 0.016, depth: 0.0045 }, this.scene),
        [0.008, -0.01, 0],
        brass,
      );
      this.add(
        CreateBox("insp_kbt_t3", { width: 0.007, height: 0.022, depth: 0.0045 }, this.scene),
        [-0.001, -0.013, 0],
        brass,
      );
    }
  }

  /** Ornate brass lyre pendulum hauled from the brick village well. */
  private buildClockPendulum(): void {
    const brass = this.brassMat();
    // Suspension hook & rod
    this.add(
      CreateTorus(
        "insp_pend_hook",
        { diameter: 0.022, thickness: 0.0045, tessellation: 22 },
        this.scene,
      ),
      [0, 0.165, 0],
      brass,
    );
    for (const sx of [-0.008, 0.008]) {
      this.add(
        CreateCylinder(
          `insp_pend_rod_${sx}`,
          { diameter: 0.0045, height: 0.24, tessellation: 14 },
          this.scene,
        ),
        [sx, 0.04, 0],
        brass,
      );
    }
    this.add(
      CreateBox("insp_pend_cross", { width: 0.03, height: 0.012, depth: 0.01 }, this.scene),
      [0, 0.08, 0],
      brass,
    );
    // Heavy beveled brass bob disc
    const bob = this.lathe(
      [
        [0, -0.014],
        [0.036, -0.012],
        [0.056, -0.005],
        [0.06, 0],
        [0.056, 0.005],
        [0.036, 0.012],
        [0, 0.014],
      ],
      [0, -0.1, 0],
      brass,
      44,
    );
    bob.rotation.x = Math.PI / 2;
    this.add(
      CreateCylinder(
        "insp_pend_nut",
        { diameter: 0.012, height: 0.016, tessellation: 16 },
        this.scene,
      ),
      [0, -0.166, 0],
      brass,
    );
  }

  /** Forged iron pry-bar with forked curved claw & beveled flat chisel tip. */
  private buildCrowbar(): void {
    const iron = this.ironMat();
    const path = [
      new Vector3(0, -0.24, 0),
      new Vector3(0, 0.14, 0),
      new Vector3(0.016, 0.2, 0),
      new Vector3(0.056, 0.23, 0),
      new Vector3(0.095, 0.215, 0),
    ];
    this.add(
      CreateTube(
        "insp_crow_bar",
        { path, radius: 0.011, tessellation: 6, cap: Mesh.CAP_ALL },
        this.scene,
      ),
      [0, 0, 0],
      iron,
    );
    this.add(
      CreateBox("insp_crow_chisel", { width: 0.026, height: 0.042, depth: 0.007 }, this.scene),
      [0, -0.255, 0],
      iron,
    );
    for (const sz of [-0.008, 0.008]) {
      this.add(
        CreateBox(
          `insp_crow_claw_${sz}`,
          { width: 0.034, height: 0.008, depth: 0.007 },
          this.scene,
        ),
        [0.106, 0.205, sz],
        iron,
        [0, 0, -0.45],
      );
    }
  }

  /** Porous laterite counterweight stone cross-lashed in thick hemp rope. */
  private buildWellWeight(): void {
    const stone = this.villageMat("ww_stone", "prop_laterite_rock_bc", "prop_laterite_rock_n", {
      hex: "#b69884",
      roughness: 0.94,
      bump: 1.5,
      scale: 1.6,
    });
    const rope = this.ropeMat();
    const main = CreateSphere("insp_ww_rock", { diameter: 0.18, segments: 16 }, this.scene);
    main.scaling.set(1.18, 0.88, 0.96);
    this.add(main, [0, 0, 0], stone);
    this.add(
      CreateTorus(
        "insp_ww_rope1",
        { diameter: 0.195, thickness: 0.018, tessellation: 28 },
        this.scene,
      ),
      [0, 0, 0],
      rope,
      [0, 0, Math.PI / 2],
    );
    this.add(
      CreateTorus(
        "insp_ww_rope2",
        { diameter: 0.185, thickness: 0.018, tessellation: 28 },
        this.scene,
      ),
      [0, 0, 0],
      rope,
      [Math.PI / 2, 0, 0],
    );
    this.add(
      CreateTorus(
        "insp_ww_loop",
        { diameter: 0.072, thickness: 0.014, tessellation: 22 },
        this.scene,
      ),
      [0, 0.115, 0],
      rope,
    );
  }

  /** Forged iron three-prong grapple hook with coiled rope. */
  private buildWellHook(): void {
    const iron = this.ironMat();
    const rope = this.ropeMat();
    this.add(
      CreateCylinder(
        "insp_wh_stem",
        { diameter: 0.014, height: 0.15, tessellation: 16 },
        this.scene,
      ),
      [0, 0.02, 0],
      iron,
    );
    this.add(
      CreateTorus(
        "insp_wh_eye",
        { diameter: 0.032, thickness: 0.008, tessellation: 22 },
        this.scene,
      ),
      [0, 0.106, 0],
      iron,
    );
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const pts = [
        new Vector3(0, -0.055, 0),
        new Vector3(ca * 0.035, -0.078, sa * 0.035),
        new Vector3(ca * 0.072, -0.058, sa * 0.072),
        new Vector3(ca * 0.082, -0.018, sa * 0.082),
      ];
      this.add(
        CreateTube(
          `insp_wh_prong_${i}`,
          { path: pts, radius: 0.006, tessellation: 12, cap: Mesh.CAP_ALL },
          this.scene,
        ),
        [0, 0, 0],
        iron,
      );
    }
    this.add(
      CreateTorus(
        "insp_wh_coil",
        { diameter: 0.052, thickness: 0.011, tessellation: 22 },
        this.scene,
      ),
      [0, 0.112, 0],
      rope,
      [0.4, 0, 0.5],
    );
  }

  /** Glazed stoneware or terracotta bowl (well water, rice offering, or empty clay distraction bowl). */
  private buildBowl(fill: "water" | "rice" | "empty"): void {
    const mat =
      fill === "empty"
        ? this.villageMat("clay_bowl", "khmer_terracotta_bc", "khmer_terracotta_n", {
            hex: "#a86c48",
            roughness: 0.86,
            bump: 1.25,
          })
        : this.villageMat("stone_bowl", "stoneware_bowl_bc", "stoneware_bowl_n", {
            hex: "#c4bab0",
            roughness: 0.36,
            metallic: 0.05,
            clearCoat: 0.45,
            bump: 0.8,
          });
    this.lathe(
      [
        [0, 0],
        [0.048, 0],
        [0.054, 0.014],
        [0.088, 0.048],
        [0.096, 0.078],
        [0.09, 0.078],
        [0.082, 0.05],
        [0.05, 0.018],
        [0, 0.014],
      ],
      [0, 0, 0],
      mat,
      40,
    );
    if (fill === "water") {
      const water = this.plainMat("bowl_water", "#18282c", 0.04, 0.06, 0.86);
      const disc = CreateDisc("insp_bowl_water", { radius: 0.086, tessellation: 36 }, this.scene);
      this.add(disc, [0, 0.064, 0], water, [Math.PI / 2, 0, 0]);
    } else if (fill === "rice") {
      const rice = this.villageMat("bowl_rice", "aged_cotton_linen_bc", "hearth_ash_n", {
        hex: "#ede6d6",
        roughness: 0.9,
        bump: 1.35,
        scale: 3,
      });
      const mound = CreateSphere("insp_bowl_rice", { diameter: 0.165, segments: 20 }, this.scene);
      mound.scaling.set(1, 0.36, 1);
      this.add(mound, [0, 0.062, 0], rice);
    }
  }

  /** Coiled undyed white cotton sai sin thread skein. */
  private buildSacredThread(): void {
    const cotton = this.villageMat("sai_sin", "prop_cotton_skein_bc", "prop_cotton_skein_n", {
      hex: "#e8e2d2",
      roughness: 0.92,
      bump: 1.35,
      scale: 2.4,
    });
    for (let i = -2; i <= 2; i++) {
      this.add(
        CreateTorus(
          `insp_st_coil_${i}`,
          { diameter: 0.125 + Math.abs(i) * 0.008, thickness: 0.018, tessellation: 32 },
          this.scene,
        ),
        [0, i * 0.006, 0],
        cotton,
        [i * 0.07, 0, i * 0.04],
      );
    }
    this.add(
      CreateTorus(
        "insp_st_tie",
        { diameter: 0.058, thickness: 0.0085, tessellation: 22 },
        this.scene,
      ),
      [0.062, 0, 0],
      this.redCordMat(),
      [Math.PI / 2, 0, 0],
    );
  }

  /** Brass phan saucer lined with banana leaf and heaped with ruffled golden Khmer marigolds. */
  private buildWardMarigold(): void {
    const brass = this.brassMat();
    const leaf = this.villageMat("mg_leaf_pad", "al_leaf_bc", "al_leaf_n", {
      hex: "#78945e",
      roughness: 0.62,
      bump: 1.0,
    });
    const gold = this.villageMat("mg_gold", "prop_marigold_petal_bc", "prop_marigold_petal_n", {
      hex: "#ffe06a",
      roughness: 0.68,
      bump: 1.35,
    });
    const deep = this.villageMat("mg_deep", "prop_marigold_petal_bc", "prop_marigold_petal_n", {
      hex: "#f2ae32",
      roughness: 0.72,
      bump: 1.35,
    });
    const jasmine = this.plainMat("mg_jasmine", "#ece4d0", 0.62, 0);
    this.lathe(
      [
        [0, 0],
        [0.045, 0],
        [0.036, 0.012],
        [0.022, 0.028],
        [0.026, 0.045],
        [0.095, 0.062],
        [0.104, 0.074],
        [0.096, 0.075],
        [0.086, 0.062],
        [0, 0.054],
      ],
      [0, 0, 0],
      brass,
      40,
    );
    const pad = CreateCylinder(
      "insp_mg_leaf_pad",
      { diameter: 0.168, height: 0.004, tessellation: 24 },
      this.scene,
    );
    this.add(pad, [0, 0.058, 0], leaf);
    const spots: [number, number, number, number][] = [
      [0, 0.086, 0, 1.08],
      [0.044, 0.073, 0.024, 0.94],
      [-0.044, 0.073, 0.022, 0.94],
      [0.028, 0.073, -0.04, 0.94],
      [-0.036, 0.073, -0.034, 0.9],
      [0.052, 0.069, -0.012, 0.84],
      [-0.012, 0.075, 0.048, 0.88],
    ];
    spots.forEach(([x, y, z, sc], idx) => {
      const mOuter = idx % 2 === 0 ? gold : deep;
      const mInner = idx % 2 === 0 ? deep : gold;
      for (let tier = 0; tier < 3; tier++) {
        const count = 8 - tier * 2;
        const rad = (0.014 - tier * 0.004) * sc;
        const ty = y + (tier - 0.5) * 0.007 * sc;
        for (let k = 0; k < count; k++) {
          const a = (k / count) * Math.PI * 2 + tier * 0.45 + idx;
          const p = CreateSphere(
            `insp_mg_p_${idx}_${tier}_${k}`,
            { diameter: 1, segments: 6 },
            this.scene,
          );
          p.scaling.set(0.014 * sc, 0.018 * sc, 0.005 * sc);
          this.add(
            p,
            [x + Math.cos(a) * rad, ty, z + Math.sin(a) * rad],
            tier === 1 ? mInner : mOuter,
            [0.95 - tier * 0.3, -a + Math.PI / 2, 0],
          );
        }
      }
    });
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.3;
      const bud = CreateCylinder(
        `insp_mg_jas_${i}`,
        { diameter: 0.009, height: 0.018, tessellation: 8 },
        this.scene,
      );
      this.add(bud, [Math.cos(a) * 0.072, 0.069, Math.sin(a) * 0.072], jasmine, [0.45, a, 0.2]);
    }
  }

  /** Authentic 1920 sepia photograph outside the Tonle Sap floating clinic (`clinic_photo.webp`). */
  private buildClinicPhoto(): void {
    const face = this.texMat(
      "clinic_photo_face",
      `${import.meta.env.BASE_URL}assets/ep2/clinic_photo.webp`,
      villageBrandTextureUrl("paper_fiber_n"),
      { hex: "#f2ece0", roughness: 0.72, bump: 0.45, clamp: true },
    );
    const back = this.villageMat("clinic_photo_back", "aged_cotton_linen_bc", "paper_fiber_n", {
      hex: "#c4b496",
      roughness: 0.9,
      bump: 0.65,
    });
    const border = this.add(
      CreateBox("insp_clinic_frame", { width: 0.228, height: 0.168, depth: 0.003 }, this.scene),
      [0, 0, 0],
      back,
    );
    void border;
    this.add(
      CreatePlane("insp_clinic_front", { width: 0.212, height: 0.152 }, this.scene),
      [0, 0, -0.002],
      face,
    );
  }

  /** Bundled thorny Khmer bamboo branches (បន្លាឫស្សី) for warding off the Krasue. */
  private buildThornyBamboo(): void {
    const culm = this.villageMat(
      "tb_culm",
      "haunt_thorny_bamboo_culm_bc",
      "haunt_thorny_bamboo_culm_n",
      {
        hex: "#869062",
        roughness: 0.64,
        bump: 1.2,
        scale: 2,
      },
    );
    const thorn = this.plainMat("tb_thorn", "#4a3e28", 0.72, 0);
    const rope = this.ropeMat();

    for (let i = -1; i <= 1; i++) {
      this.add(
        CreateCylinder(
          `insp_tb_cane_${i}`,
          { diameter: 0.022, height: 0.34, tessellation: 14 },
          this.scene,
        ),
        [i * 0.02, 0, (i % 2) * 0.012],
        culm,
        [0, 0, i * 0.09],
      );
      for (const ny of [-0.1, 0, 0.1]) {
        this.add(
          CreateTorus(
            `insp_tb_node_${i}_${ny}`,
            { diameter: 0.025, thickness: 0.004, tessellation: 14 },
            this.scene,
          ),
          [i * 0.02, ny, (i % 2) * 0.012],
          culm,
        );
        for (const side of [-1, 1]) {
          this.add(
            CreateCylinder(
              `insp_tb_spine_${i}_${ny}_${side}`,
              { diameterTop: 0.001, diameterBottom: 0.006, height: 0.042, tessellation: 8 },
              this.scene,
            ),
            [i * 0.02 + side * 0.022, ny + 0.01, (i % 2) * 0.012],
            thorn,
            [0, 0, -side * 1.15],
          );
        }
      }
    }
    this.add(
      CreateTorus(
        "insp_tb_lash",
        { diameter: 0.068, thickness: 0.009, tessellation: 22 },
        this.scene,
      ),
      [0, -0.02, 0],
      rope,
    );
  }

  /** Bundled yellow beeswax ritual candles (Episode 3). */
  private buildYellowCandleBundle(): void {
    const wax = this.villageMat("yc_wax", "fu_wax_bc", "fu_wax_n", {
      hex: "#e6b83e",
      roughness: 0.56,
      clearCoat: 0.18,
    });
    const wick = this.plainMat("yc_wick", "#221a12", 0.95);
    const rope = this.ropeMat();
    for (let i = 0; i < 3; i++) {
      const a = (i * Math.PI * 2) / 3;
      const x = Math.cos(a) * 0.014;
      const z = Math.sin(a) * 0.014;
      this.add(
        CreateCylinder(
          `insp_yc_${i}`,
          { diameter: 0.022, height: 0.19, tessellation: 18 },
          this.scene,
        ),
        [x, 0, z],
        wax,
      );
      this.add(
        CreateCylinder(
          `insp_yc_w_${i}`,
          { diameter: 0.003, height: 0.018, tessellation: 8 },
          this.scene,
        ),
        [x, 0.102, z],
        wick,
      );
    }
    this.add(
      CreateTorus(
        "insp_yc_tie",
        { diameter: 0.052, thickness: 0.006, tessellation: 20 },
        this.scene,
      ),
      [0, -0.01, 0],
      rope,
    );
  }

  /** Sculpted lotus blossom offering (Episode 2). */
  private buildLotus(): void {
    const petal = this.villageMat("lotus_p", "lotus_petal_bc", "lotus_petal_n", {
      hex: "#f2c4cf",
      roughness: 0.52,
      bump: 0.9,
      doubleSided: true,
    });
    const heart = this.plainMat("lotus_h", "#e6b93d", 0.65);
    const stem = this.plainMat("lotus_s", "#4d6e3e", 0.72);
    this.add(
      CreateCylinder(
        "insp_lot_stem",
        { diameter: 0.012, height: 0.11, tessellation: 12 },
        this.scene,
      ),
      [0, -0.055, 0],
      stem,
    );
    this.add(
      CreateSphere("insp_lot_core", { diameter: 0.036, segments: 14 }, this.scene),
      [0, 0.014, 0],
      heart,
    );
    for (let ring = 0; ring < 2; ring++) {
      const count = ring === 0 ? 6 : 8;
      for (let i = 0; i < count; i++) {
        const a = (i / count) * Math.PI * 2 + ring * 0.3;
        const p = CreateSphere(
          `insp_lot_p_${ring}_${i}`,
          { diameter: 0.06, segments: 12 },
          this.scene,
        );
        p.scaling.set(0.55, 1.05, 0.22);
        const r = ring === 0 ? 0.026 : 0.044;
        this.add(p, [Math.cos(a) * r, 0.022 - ring * 0.008, Math.sin(a) * r], petal, [
          0.45 + ring * 0.35,
          -a + Math.PI / 2,
          0,
        ]);
      }
    }
  }

  /** Chased antique silver Khmer betel box (Second Seal). */
  private buildSilverBetelBox(): void {
    const silver = this.villageMat("silver_box", "brushed_steel_bc", "haunt_brass_chased_n", {
      hex: "#d8dce0",
      roughness: 0.28,
      metallic: 0.92,
      bump: 1.3,
      clearCoat: 0.2,
    });
    this.lathe(
      [
        [0, 0],
        [0.052, 0],
        [0.066, 0.018],
        [0.07, 0.052],
        [0.064, 0.064],
        [0.072, 0.072],
        [0.058, 0.098],
        [0.018, 0.112],
        [0.008, 0.128],
        [0, 0.132],
      ],
      [0, 0, 0],
      silver,
      44,
    );
  }

  /** Broken silver seal inlay remnant. */
  private buildSilverInlay(): void {
    const silver = this.villageMat("silver_inlay", "brushed_steel_bc", "haunt_brass_chased_n", {
      hex: "#dce0e4",
      roughness: 0.26,
      metallic: 0.92,
      bump: 1.5,
    });
    this.add(
      CreateBox("insp_si_main", { width: 0.085, height: 0.008, depth: 0.062 }, this.scene),
      [0, 0, 0],
      silver,
      [0, 0.2, 0],
    );
    this.add(
      CreateDisc("insp_si_med", { radius: 0.024, tessellation: 28 }, this.scene),
      [0.006, 0.0046, 0],
      silver,
      [Math.PI / 2, 0, 0],
    );
  }

  /** Pa Lok's hinged antique brass pocket compass. */
  private buildCompass(): void {
    const brass = this.brassMat();
    const dial = this.villageMat("comp_dial", "hall_clock_dial_bc", "paper_fiber_n", {
      hex: "#ebe2cc",
      roughness: 0.65,
      clamp: true,
    });
    const glass = this.plainMat("comp_glass", "#d4e0de", 0.05, 0.04, 0.25);
    const needleRed = this.plainMat("comp_n", "#a8241e", 0.35, 0.4);
    const needleDark = this.plainMat("comp_s", "#2b2b2e", 0.35, 0.6);

    this.add(
      CreateCylinder(
        "insp_comp_case",
        { diameter: 0.082, height: 0.018, tessellation: 40 },
        this.scene,
      ),
      [0, 0, 0],
      brass,
    );
    this.add(
      CreateTorus(
        "insp_comp_bezel",
        { diameter: 0.082, thickness: 0.008, tessellation: 40 },
        this.scene,
      ),
      [0, 0.009, 0],
      brass,
    );
    this.add(
      CreateTorus(
        "insp_comp_loop",
        { diameter: 0.022, thickness: 0.0045, tessellation: 20 },
        this.scene,
      ),
      [0, 0.004, -0.052],
      brass,
      [Math.PI / 2, 0, 0],
    );
    this.add(
      CreateDisc("insp_comp_face", { radius: 0.036, tessellation: 36 }, this.scene),
      [0, 0.0094, 0],
      dial,
      [Math.PI / 2, 0, 0],
    );
    this.add(
      CreateBox("insp_comp_nr", { width: 0.0045, height: 0.002, depth: 0.028 }, this.scene),
      [0, 0.0112, -0.012],
      needleRed,
    );
    this.add(
      CreateBox("insp_comp_ns", { width: 0.0045, height: 0.002, depth: 0.028 }, this.scene),
      [0, 0.0112, 0.012],
      needleDark,
    );
    this.add(
      CreateDisc("insp_comp_glass", { radius: 0.038, tessellation: 36 }, this.scene),
      [0, 0.0135, 0],
      glass,
      [Math.PI / 2, 0, 0],
    );
  }

  /** Vintage glass-and-brass cartridge pump fuse (Episode 3). */
  private buildFuse(): void {
    const brass = this.brassMat();
    const glass = this.plainMat("fuse_glass", "#d6e0dc", 0.06, 0.04, 0.32);
    const wire = this.plainMat("fuse_wire", "#c87a42", 0.3, 0.9);
    this.add(
      CreateCylinder(
        "insp_fuse_tube",
        { diameter: 0.024, height: 0.072, tessellation: 28 },
        this.scene,
      ),
      [0, 0, 0],
      glass,
    );
    this.add(
      CreateCylinder(
        "insp_fuse_wire",
        { diameter: 0.003, height: 0.07, tessellation: 10 },
        this.scene,
      ),
      [0, 0, 0],
      wire,
    );
    for (const sy of [-1, 1]) {
      this.add(
        CreateCylinder(
          `insp_fuse_cap_${sy}`,
          { diameter: 0.028, height: 0.022, tessellation: 28 },
          this.scene,
        ),
        [0, sy * 0.042, 0],
        brass,
      );
    }
  }

  /** Khmer terracotta jar (Third Seal or shrine soil vessel). */
  private buildTerracottaJar(sealed: boolean): void {
    const clay = this.villageMat("tj_clay", "khmer_terracotta_bc", "khmer_terracotta_n", {
      hex: "#9e6644",
      roughness: 0.84,
      bump: 1.35,
    });
    const soil = this.villageMat("tj_soil", "hearth_ash_bc", "hearth_ash_n", {
      hex: "#3a2e22",
      roughness: 0.96,
      bump: 1.5,
    });
    this.lathe(
      [
        [0, 0],
        [0.046, 0],
        [0.072, 0.048],
        [0.078, 0.105],
        [0.062, 0.148],
        [0.044, 0.165],
        [0.052, 0.178],
        [0.042, 0.178],
        [0.036, 0.155],
      ],
      [0, 0, 0],
      clay,
      36,
    );
    const fill = CreateSphere("insp_tj_soil", { diameter: 0.074, segments: 14 }, this.scene);
    fill.scaling.set(1, 0.4, 1);
    this.add(fill, [0, 0.162, 0], soil);
    if (sealed) {
      const cloth = this.redCordMat();
      this.add(
        CreateCylinder(
          "insp_tj_cap",
          { diameter: 0.106, height: 0.018, tessellation: 24 },
          this.scene,
        ),
        [0, 0.18, 0],
        cloth,
      );
    }
  }

  /** Bundled repair planks & canvas tarp. */
  private buildPlanksBundle(): void {
    const wood = this.villageMat("pl_wood", "prop_teak_aged_bc", "prop_teak_aged_n", {
      hex: "#a88f72",
      roughness: 0.86,
      bump: 1.3,
    });
    const rope = this.ropeMat();
    for (let i = -1; i <= 1; i++) {
      this.add(
        CreateBox(`insp_pl_${i}`, { width: 0.28, height: 0.018, depth: 0.068 }, this.scene),
        [0, i * 0.02, 0],
        wood,
      );
    }
    for (const sx of [-0.08, 0.08]) {
      this.add(
        CreateBox(`insp_pl_tie_${sx}`, { width: 0.01, height: 0.066, depth: 0.074 }, this.scene),
        [sx, 0, 0],
        rope,
      );
    }
  }

  /** 1920 Kampong Speu tailor's alteration slip pinned to a folded white raw-silk hem swatch. */
  private buildTailorSlip(): void {
    const silk = this.villageMat("ts_silk", "chanthou_silk_sash_bc", "chanthou_silk_sash_n", {
      hex: "#eae2d0",
      roughness: 0.64,
      bump: 1.15,
      clamp: true,
      doubleSided: true,
    });
    const steel = this.plainMat("ts_steel", "#b8bcc2", 0.24, 0.92);
    const bead = this.plainMat("ts_bead", "#7e1914", 0.14, 0.05);

    this.addLetter(LETTERS.tailorSlip, 0.2, [0.012, 0, 0]);
    this.add(
      CreateBox("insp_ts_swatch", { width: 0.062, height: 0.05, depth: 0.006 }, this.scene),
      [-0.078, 0.078, -0.006],
      silk,
      [0, 0, 0.14],
    );
    this.add(
      CreateCylinder(
        "insp_ts_pin",
        { diameter: 0.0024, height: 0.055, tessellation: 10 },
        this.scene,
      ),
      [-0.062, 0.078, -0.011],
      steel,
      [0.2, 0.25, 1.15],
    );
    this.add(
      CreateSphere("insp_ts_bead", { diameter: 0.009, segments: 12 }, this.scene),
      [-0.087, 0.088, -0.013],
      bead,
    );
  }

  /** Softly folded & draped damp raw-ivory Khmer silk sash with mud/rust hem & stitched ច. */
  private buildWhiteSilkSash(): void {
    const silk = this.villageMat("ws_silk", "chanthou_silk_sash_bc", "chanthou_silk_sash_n", {
      hex: "#ede6d6",
      roughness: 0.56,
      bump: 1.35,
      clearCoat: 0.22,
      clamp: true,
      doubleSided: true,
    });
    // One continuous parametric S-folded supple cloth ribbon (zero rigid box edges or open cylinder caps!)
    const segU = 72;
    const segV = 16;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    for (let j = 0; j <= segV; j++) {
      const v = j / segV; // 0..1 across sash width
      const vc = (v - 0.5) * 2; // -1..1
      for (let i = 0; i <= segU; i++) {
        const u = i / segU; // 0..1 along sash length (3 smooth folds + loosely draped tail)
        let x: number;
        let y: number;
        let zOffset = 0;
        if (u < 0.3) {
          const t = u / 0.3;
          x = -0.085 + t * 0.165;
          y = 0.004 + 0.004 * Math.sin(t * Math.PI);
        } else if (u < 0.36) {
          const a = ((u - 0.3) / 0.06) * Math.PI;
          x = 0.08 + Math.sin(a) * 0.011;
          y = 0.015 - Math.cos(a) * 0.011;
        } else if (u < 0.66) {
          const t = (u - 0.36) / 0.3;
          x = 0.08 - t * 0.155;
          y = 0.026 + 0.006 * Math.sin(t * Math.PI);
          zOffset = 0.004 * Math.sin(t * Math.PI);
        } else if (u < 0.72) {
          const a = ((u - 0.66) / 0.06) * Math.PI;
          x = -0.075 - Math.sin(a) * 0.011;
          y = 0.037 - Math.cos(a) * 0.011;
        } else {
          const t = (u - 0.72) / 0.28;
          x = -0.075 + t * 0.185;
          y = 0.048 + 0.008 * Math.sin(t * Math.PI) - Math.max(0, t - 0.72) * 0.055;
          zOffset = -0.005 + t * 0.018;
        }
        const wave = 0.0035 * Math.sin(vc * 4.2 + u * 16.0);
        const halfWidth = 0.052 * (1 - 0.06 * Math.abs(Math.sin(u * 9.0)));
        const z = vc * halfWidth + zOffset;
        positions.push(x, y + wave, z);
        uvs.push(u * 1.15, v);
      }
    }
    const stride = segU + 1;
    for (let j = 0; j < segV; j++) {
      for (let i = 0; i < segU; i++) {
        const a = j * stride + i;
        const b = a + 1;
        const c = (j + 1) * stride + i;
        const d = c + 1;
        indices.push(a, c, b, b, c, d);
      }
    }
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    const sashMesh = new Mesh("insp_ws_sash_ribbon", this.scene);
    const vd = new VertexData();
    vd.positions = positions;
    vd.indices = indices;
    vd.normals = normals;
    vd.uvs = uvs;
    vd.applyToMesh(sashMesh);
    this.add(sashMesh, [0, -0.02, 0], silk);
  }

  /** Miniature ornate antique chased-brass Khmer dowry-cabinet key with coplanar lotus trefoil bow & crimson cord. */
  private buildCabinetKey(): void {
    const brass = this.brassMat();
    const cord = this.redCordMat();
    // All bow rings strictly coplanar in the XZ plane so the ornate trefoil bow welds cleanly
    this.add(
      CreateTorus(
        "insp_ck_bow_main",
        { diameter: 0.042, thickness: 0.0075, tessellation: 24 },
        this.scene,
      ),
      [-0.058, 0, 0],
      brass,
    );
    for (const [ox, oz] of [
      [-0.082, 0],
      [-0.066, 0.02],
      [-0.066, -0.02],
    ]) {
      this.add(
        CreateTorus(
          `insp_ck_lobe_${ox}_${oz}`,
          { diameter: 0.02, thickness: 0.006, tessellation: 18 },
          this.scene,
        ),
        [ox, 0, oz],
        brass,
      );
    }
    this.add(
      CreateCylinder(
        "insp_ck_collar",
        { diameter: 0.015, height: 0.013, tessellation: 16 },
        this.scene,
      ),
      [-0.032, 0, 0],
      brass,
      [0, 0, Math.PI / 2],
    );
    this.add(
      CreateCylinder(
        "insp_ck_stem",
        { diameter: 0.0085, height: 0.105, tessellation: 16 },
        this.scene,
      ),
      [0.022, 0, 0],
      brass,
      [0, 0, Math.PI / 2],
    );
    // Warded notches on the brass bit
    this.add(
      CreateBox("insp_ck_bit_a", { width: 0.01, height: 0.024, depth: 0.006 }, this.scene),
      [0.052, -0.013, 0],
      brass,
    );
    this.add(
      CreateBox("insp_ck_bit_b", { width: 0.009, height: 0.018, depth: 0.006 }, this.scene),
      [0.065, -0.01, 0],
      brass,
    );
    this.add(
      CreateTorus(
        "insp_ck_cord",
        { diameter: 0.03, thickness: 0.0045, tessellation: 18 },
        this.scene,
      ),
      [-0.094, 0, 0],
      cord,
      [0.7, 0.25, 0],
    );
  }

  /** Open 1920 household account book from Yay Mey's lacquered keepsake box. */
  private buildHouseholdTally(): void {
    const height = 0.16;
    const width = paperWidth(height) * 2;
    const pages = this.plainMat("ht_pages", "#c9b78f", 0.95, 0);
    const face = this.lampLit(paperFace(this.scene, LETTERS.diary, { spread: true }));
    const cover = this.villageMat("ht_cover", "chanthou_lacquer_box_bc", "chanthou_lacquer_box_n", {
      hex: "#8a4236",
      roughness: 0.62,
      bump: 1.1,
    });
    this.add(
      CreateBox(
        "insp_ht_cov",
        { width: width + 0.014, height: height + 0.012, depth: 0.007 },
        this.scene,
      ),
      [0, 0, 0.005],
      cover,
    );
    this.add(
      CreateBox("insp_ht_blk", { width, height, depth: 0.008 }, this.scene),
      [0, 0, 0],
      pages,
    );
    this.add(CreatePlane("insp_ht_face", { width, height }, this.scene), [0, 0, -0.0046], face);
  }

  /** Tarnished antique chased-silver Khmer lotus-bud hairpin (`ស្នៀតសក់`). */
  private buildServantHairpin(): void {
    const silver = this.villageMat("sh_silver", "brushed_steel_bc", "haunt_brass_chased_n", {
      hex: "#e2e6ea",
      roughness: 0.24,
      metallic: 0.92,
      bump: 1.35,
      clearCoat: 0.22,
    });
    this.add(
      CreateCylinder(
        "insp_hp_shaft",
        { diameterTop: 0.0105, diameterBottom: 0.0026, height: 0.21, tessellation: 18 },
        this.scene,
      ),
      [0, -0.025, 0],
      silver,
    );
    // Double chased Khmer collar rings beneath the lotus bud
    for (const [ry, diam] of [
      [0.072, 0.015],
      [0.08, 0.02],
    ]) {
      this.add(
        CreateTorus(
          `insp_hp_ring_${ry}`,
          { diameter: diam, thickness: 0.0042, tessellation: 24 },
          this.scene,
        ),
        [0, ry, 0],
        silver,
      );
    }
    // Smoothly sculpted organic Khmer lotus-bud finial (12 profile rings)
    this.lathe(
      [
        [0, 0.078],
        [0.011, 0.082],
        [0.017, 0.089],
        [0.022, 0.098],
        [0.023, 0.108],
        [0.021, 0.118],
        [0.017, 0.128],
        [0.012, 0.138],
        [0.007, 0.147],
        [0.003, 0.155],
        [0, 0.161],
      ],
      [0, 0, 0],
      silver,
      36,
    );
  }

  /** Hand-carved smoothly arched dark-teak toothed Khmer wooden comb scratched with ច. */
  private buildWoodenComb(): void {
    const wood = this.villageMat("wc_wood", "comb_wood_bc", "comb_wood_n", {
      hex: "#d2b08a",
      roughness: 0.54,
      bump: 1.35,
      clamp: true,
    });
    // Single continuous curved hand-carved wooden comb spine (smooth arch, continuous UV grain + ច!)
    const segs = 24;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const halfD = 0.0062;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs; // 0..1 left to right
      const x = (u - 0.5) * 0.168;
      const arch = 0.022 * Math.sin(u * Math.PI);
      const yBot = 0.012;
      const yTop = 0.034 + arch;
      const dTop = halfD * 0.72;
      // 4 ring vertices around cross-section: front-bot, front-top, back-top, back-bot
      positions.push(x, yBot, -halfD, x, yTop, -dTop, x, yTop, dTop, x, yBot, halfD);
      uvs.push(u, 0.15, u, 0.88, u, 0.88, u, 0.15);
    }
    for (let i = 0; i < segs; i++) {
      const a = i * 4;
      const b = (i + 1) * 4;
      // Front face (0,1), Top face (1,2), Back face (2,3), Bottom face (3,0)
      for (let k = 0; k < 4; k++) {
        const kn = (k + 1) % 4;
        indices.push(a + k, b + k, b + kn, a + k, b + kn, a + kn);
      }
    }
    // End caps
    indices.push(0, 3, 2, 0, 2, 1);
    const last = segs * 4;
    indices.push(last, last + 1, last + 2, last, last + 2, last + 3);
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    const spine = new Mesh("insp_wc_spine_smooth", this.scene);
    const vd = new VertexData();
    vd.positions = positions;
    vd.indices = indices;
    vd.normals = normals;
    vd.uvs = uvs;
    vd.applyToMesh(spine);
    this.add(spine, [0, 0, 0], wood);

    // 15 finely tapered carved teak comb teeth
    for (let i = 0; i < 15; i++) {
      const tx = -0.074 + (i / 14) * 0.148;
      this.add(
        CreateCylinder(
          `insp_wc_tooth_${i}`,
          { diameterTop: 0.0062, diameterBottom: 0.0028, height: 0.054, tessellation: 8 },
          this.scene,
        ),
        [tx, -0.014, 0],
        wood,
      );
    }
  }

  /** Wrapped archival parcel fallback. */
  private buildParcel(tint: string): void {
    const cloth = this.villageMat("parcel", "aged_cotton_linen_bc", "aged_cotton_linen_n", {
      hex: tint,
      roughness: 0.92,
      bump: 1.2,
    });
    const rope = this.ropeMat();
    this.add(
      CreateBox("insp_par_box", { width: 0.15, height: 0.075, depth: 0.11 }, this.scene),
      [0, 0, 0],
      cloth,
    );
    this.add(
      CreateBox("insp_par_r1", { width: 0.156, height: 0.081, depth: 0.008 }, this.scene),
      [0, 0, 0],
      rope,
    );
    this.add(
      CreateBox("insp_par_r2", { width: 0.008, height: 0.081, depth: 0.116 }, this.scene),
      [0, 0, 0],
      rope,
    );
  }
}
