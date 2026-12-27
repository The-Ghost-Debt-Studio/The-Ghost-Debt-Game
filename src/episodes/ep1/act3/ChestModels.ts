import type { Scene } from "@babylonjs/core/scene";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import type { Area } from "@/core/areaLoader";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import { sawOut } from "@/render/sawOut";
import { useSoftFalloff } from "@/render/softLampFalloff";
import { RelicCraft } from "@/shared/RelicCraft";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";
import { CHEST_ITEMS, type ChestItem } from "./ChestProgress";

/**
 * Under four boards of Sok's study floor, between the window and the desk: where the story,
 * the journal and the hints put it. The recess takes one joist's middle out.
 */
const CHEST_AT = [6.3, 2.16, -25.36] as const;
/** What is sawn out of the floor for it (m): four whole boards wide. */
const RECESS = { minX: 5.82, maxX: 6.77, minZ: -25.78, maxZ: -24.94 } as const;

/**
 * A shallow heirloom rosewood & forged-iron coffer between the joists holding Sok's sculpted
 * Angkorian Khmer cast-bronze seal token, 1931 Service Géographique de l'Indochine Kampong Speu
 * seal map, and wax-sealed slip.
 */
export class ChestModels {
  readonly craft: RelicCraft;
  readonly root: TransformNode;
  readonly planks: TransformNode;
  readonly chest: TransformNode;
  readonly lid: TransformNode;
  readonly padlock: TransformNode;
  readonly token: TransformNode;
  readonly map: TransformNode;
  readonly slip: TransformNode;
  readonly pickups: Record<ChestItem, TransformNode>;
  private readonly subfloorLight: PointLight;
  private boards = 0;
  private opening = 0;

  constructor(scene: Scene, area: Area) {
    const b = (this.craft = new RelicCraft(scene));

    const uvBox = (
      parent: TransformNode,
      name: string,
      size: readonly [number, number, number],
      at: readonly [number, number, number],
      mat: PBRMaterial,
      tileMeters = 0.45,
      uvOffset: readonly [number, number] = [0, 0],
    ): Mesh => {
      const m = CreateBox(name, { width: size[0], height: size[1], depth: size[2] }, scene);
      const uvs = m.getVerticesData(VertexBuffer.UVKind);
      if (uvs) {
        const [sx, sy, sz] = size;
        // Babylon BoxBuilder emits 6 faces × 4 verts in order: front(+Z), back(-Z), right(+X), left(-X), top(+Y), bottom(-Y)
        const faceScale: readonly [number, number][] = [
          [sx / tileMeters, sy / tileMeters],
          [sx / tileMeters, sy / tileMeters],
          [sz / tileMeters, sy / tileMeters],
          [sz / tileMeters, sy / tileMeters],
          [sx / tileMeters, sz / tileMeters],
          [sx / tileMeters, sz / tileMeters],
        ];
        for (let f = 0; f < 6; f++) {
          const [su, sv] = faceScale[f];
          for (let v = 0; v < 4; v++) {
            const idx = (f * 4 + v) * 2;
            uvs[idx] = uvs[idx] * su + uvOffset[0];
            uvs[idx + 1] = uvs[idx + 1] * sv + uvOffset[1];
          }
        }
        m.setVerticesData(VertexBuffer.UVKind, uvs);
      }
      return b.finish(m, parent, at, mat);
    };

    const pbrTex = (
      name: string,
      bcId: VillageBrandId,
      nId: VillageBrandId | null,
      opts: {
        albedoHex: string;
        roughness: number;
        metallic: number;
        bumpLevel?: number;
        clearCoat?: number;
        clearCoatRoughness?: number;
        scale?: number;
        clamp?: boolean;
        doubleSided?: boolean;
      },
    ): PBRMaterial => {
      const m = b.mat(name, opts.albedoHex, opts.roughness, opts.metallic);
      const wrap = opts.clamp ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
      const sc = opts.scale ?? 1;
      const bc = new Texture(
        villageBrandTextureUrl(bcId),
        scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      bc.wrapU = wrap;
      bc.wrapV = wrap;
      bc.uScale = sc;
      bc.vScale = sc;
      bc.anisotropicFilteringLevel = 8;
      m.albedoTexture = bc;
      if (nId) {
        const nt = new Texture(
          villageBrandTextureUrl(nId),
          scene,
          false,
          true,
          Texture.TRILINEAR_SAMPLINGMODE,
        );
        nt.wrapU = wrap;
        nt.wrapV = wrap;
        nt.uScale = sc;
        nt.vScale = sc;
        nt.level = opts.bumpLevel ?? 1.0;
        m.bumpTexture = nt;
      }
      m.environmentIntensity = 0.55;
      m.metallicF0Factor = opts.metallic > 0.3 ? 0.85 : 0.25;
      if (opts.clearCoat && opts.clearCoat > 0) {
        m.clearCoat.isEnabled = true;
        m.clearCoat.intensity = opts.clearCoat;
        m.clearCoat.roughness = opts.clearCoatRoughness ?? 0.26;
      }
      if (opts.doubleSided) {
        m.backFaceCulling = false;
        m.twoSidedLighting = true;
      }
      return m;
    };

    const recessWood = pbrTex(
      "chest_recess_teak",
      "gate_aged_hardwood_bc",
      "gate_aged_hardwood_n",
      {
        albedoHex: "#4e392a",
        roughness: 0.86,
        metallic: 0.0,
        bumpLevel: 1.55,
      },
    );
    const plankWood = pbrTex("chest_loose_wood", "prop_teak_aged_bc", "prop_teak_aged_n", {
      albedoHex: "#4a301f",
      roughness: 0.66,
      metallic: 0.0,
      bumpLevel: 1.55,
      clearCoat: 0.14,
      clearCoatRoughness: 0.42,
    });
    const rosewood = pbrTex(
      "chest_rosewood",
      "prop_rosewood_lacquer_bc",
      "prop_rosewood_lacquer_n",
      {
        albedoHex: "#6e3824",
        roughness: 0.44,
        metallic: 0.0,
        bumpLevel: 1.3,
        clearCoat: 0.32,
        clearCoatRoughness: 0.28,
      },
    );
    const interiorWood = pbrTex("chest_interior_teak", "prop_teak_aged_bc", "prop_teak_aged_n", {
      albedoHex: "#553927",
      roughness: 0.78,
      metallic: 0.0,
      bumpLevel: 1.15,
    });
    const iron = pbrTex("hammered_iron", "prop_dark_iron_bc", "prop_dark_iron_n", {
      albedoHex: "#47413c",
      roughness: 0.48,
      metallic: 0.84,
      bumpLevel: 1.4,
    });
    const brass = pbrTex("antique_brass_trim", "prop_antique_brass_bc", "prop_antique_brass_n", {
      albedoHex: "#c9a55e",
      roughness: 0.34,
      metallic: 0.88,
      clearCoat: 0.16,
      bumpLevel: 1.3,
    });
    const bronze = pbrTex("bronze_token_body", "prop_antique_brass_bc", "prop_antique_brass_n", {
      albedoHex: "#c8ae72",
      roughness: 0.36,
      metallic: 0.86,
      clearCoat: 0.14,
      bumpLevel: 1.15,
      scale: 1.8,
    });
    const bronzeFace = pbrTex(
      "khmer_bronze_seal_face",
      "khmer_bronze_token_bc",
      "khmer_bronze_token_n",
      {
        albedoHex: "#beae8e",
        roughness: 0.34,
        metallic: 0.86,
        clearCoat: 0.16,
        bumpLevel: 1.75,
        clamp: true,
        doubleSided: true,
      },
    );
    const dark = b.mat("keyhole", "#0e0c0a", 1);
    const paper = pbrTex("old_paper", "old_document_real", "paper_fiber_n", {
      albedoHex: "#b8aa8c",
      roughness: 0.94,
      metallic: 0.0,
      bumpLevel: 0.8,
      clamp: true,
    });
    const linen = pbrTex("chest_crimson_lining", "aged_cotton_linen_bc", "aged_cotton_linen_n", {
      albedoHex: "#6a241f",
      roughness: 0.92,
      metallic: 0.0,
      bumpLevel: 1.35,
    });

    this.root = b.root("sok_floor_recess", CHEST_AT);
    this.planks = b.root("sok_lifted_floorboards", [0, 0, 0]);
    area.level.interactables
      .find((m) => m.name === "interact_loose_planks")
      ?.node.setEnabled(false);

    // Timber-lined subfloor cavity
    uvBox(this.root, "recess_bottom", [0.96, 0.025, 0.84], [0, -0.055, 0], recessWood, 0.4);
    for (const x of [-0.47, 0.47])
      uvBox(this.root, "recess_endgrain", [0.028, 0.4, 0.84], [x, 0.15, 0], recessWood, 0.4);
    for (const z of [-0.41, 0.41])
      uvBox(this.root, "recess_joist_face", [0.96, 0.4, 0.024], [0, 0.15, z], recessWood, 0.4);

    // Four loose dark oiled-teak floorboards with world-scale grain UVs & rusted forged nails (no white wireframe tubes!)
    for (let k = 0; k < 4; k++) {
      const plank = b.root(
        `chest_loose_board_${k}`,
        [CHEST_AT[0], 2.505, CHEST_AT[2] + 0.315 - k * 0.21],
        this.planks,
      );
      uvBox(plank, "split_floor_plank", [0.94, 0.044, 0.197], [0, 0, 0], plankWood, 0.52, [
        k * 0.19,
        k * 0.31,
      ]);
      // Thin dark tongue-and-groove shadow lip along each side seam
      uvBox(plank, "plank_lip", [0.936, 0.014, 0.203], [0, -0.015, 0], dark, 0.5);
      for (const x of [-0.4, 0.4]) {
        b.cylinder(
          plank,
          "old_floor_nail",
          0.0095,
          0.0038,
          [x, 0.0235, 0.008 * (k % 2 ? 1 : -1)],
          iron,
        );
        b.box(
          plank,
          "nail_slot",
          [0.006, 0.001, 0.001],
          [x, 0.0258, 0.008 * (k % 2 ? 1 : -1)],
          dark,
        );
      }
    }

    // Heirloom rosewood lacquer coffer with forged iron straps, chased antique brass corners & crimson lining
    this.chest = b.root("sok_iron_chest", [0, 0, 0], this.root);
    uvBox(
      this.chest,
      "chest_hollow_bottom",
      [0.77, 0.036, 0.56],
      [0, 0.018, 0],
      interiorWood,
      0.35,
    );
    // Low bevelled plinth feet lifting the chest subtly off the dusty subfloor
    for (const x of [-0.355, 0.355])
      for (const z of [-0.245, 0.245])
        uvBox(this.chest, "chest_foot", [0.075, 0.018, 0.075], [x, -0.009, z], iron, 0.25);

    for (const x of [-0.38, 0.38])
      uvBox(this.chest, "chest_end_wall", [0.028, 0.27, 0.56], [x, 0.15, 0], rosewood, 0.36);
    // Front & back panelled stave faces
    for (const z of [-0.27, 0.27]) {
      for (let k = 0; k < 3; k++)
        uvBox(
          this.chest,
          "chest_teak_stave",
          [0.76, 0.083, 0.026],
          [0, 0.065 + k * 0.086, z],
          rosewood,
          0.38,
          [k * 0.14, k * 0.22],
        );
      // Moulded lower & upper trim rails
      uvBox(
        this.chest,
        "chest_mould_rail_bot",
        [0.79, 0.024, 0.016],
        [0, 0.036, z + Math.sign(z) * 0.013],
        rosewood,
        0.35,
      );
      uvBox(
        this.chest,
        "chest_mould_rail_top",
        [0.79, 0.022, 0.016],
        [0, 0.272, z + Math.sign(z) * 0.013],
        rosewood,
        0.35,
      );
      // Forged iron straps & domed brass-ringed rivets
      for (const x of [-0.275, 0.275]) {
        uvBox(
          this.chest,
          "forged_iron_strap",
          [0.038, 0.292, 0.011],
          [x, 0.152, z + Math.sign(z) * 0.018],
          iron,
          0.22,
        );
        for (const y of [0.045, 0.125, 0.205, 0.262])
          b.sphere(
            this.chest,
            "hand_set_rivet",
            [0.013, 0.013, 0.007],
            [x, y, z + Math.sign(z) * 0.025],
            brass,
          );
      }
      // Chased brass corner L-guards
      for (const x of [-0.365, 0.365]) {
        uvBox(
          this.chest,
          "brass_corner_front",
          [0.056, 0.042, 0.008],
          [x, 0.26, z + Math.sign(z) * 0.018],
          brass,
          0.16,
        );
        uvBox(
          this.chest,
          "brass_corner_base",
          [0.056, 0.042, 0.008],
          [x, 0.045, z + Math.sign(z) * 0.018],
          brass,
          0.16,
        );
      }
    }
    for (const x of [-0.39, 0.39]) {
      uvBox(this.chest, "chest_iron_corner", [0.014, 0.274, 0.04], [x, 0.152, 0.252], iron, 0.2);
      uvBox(this.chest, "chest_iron_corner_b", [0.014, 0.274, 0.04], [x, 0.152, -0.252], iron, 0.2);
      // Brass side drop-handle & escutcheon rosette
      const plate = b.cylinder(
        this.chest,
        "handle_rosette",
        0.064,
        0.006,
        [x + Math.sign(x) * 0.006, 0.175, 0],
        brass,
      );
      plate.rotation.z = Math.PI / 2;
      const handle = b.ring(
        this.chest,
        "chest_drop_handle",
        0.088,
        0.01,
        [x + Math.sign(x) * 0.011, 0.145, 0],
        brass,
      );
      handle.rotation.z = Math.PI / 2;
      for (const z of [-0.032, 0.032])
        b.sphere(
          this.chest,
          "handle_pivot",
          [0.016, 0.016, 0.016],
          [x + Math.sign(x) * 0.009, 0.188, z],
          iron,
        );
    }
    // Deep crimson woven silk interior lining (floor + low walls) so the relics pop cleanly
    uvBox(this.chest, "chest_linen_lining", [0.72, 0.008, 0.5], [0, 0.041, 0], linen, 0.28);
    for (const z of [-0.252, 0.252])
      uvBox(this.chest, "chest_linen_wall_z", [0.72, 0.22, 0.008], [0, 0.15, z], linen, 0.28);
    for (const x of [-0.362, 0.362])
      uvBox(this.chest, "chest_linen_wall_x", [0.008, 0.22, 0.5], [x, 0.15, 0], linen, 0.28);

    // Chased antique brass front lock escutcheon
    uvBox(this.chest, "warded_lock_plate", [0.104, 0.124, 0.012], [0, 0.19, 0.292], brass, 0.18);
    uvBox(this.chest, "lock_inner_plate", [0.072, 0.092, 0.006], [0, 0.19, 0.299], iron, 0.18);
    const keyhole = b.cylinder(
      this.chest,
      "chest_keyhole_round",
      0.016,
      0.003,
      [0, 0.212, 0.303],
      dark,
    );
    keyhole.rotation.x = Math.PI / 2;
    b.box(this.chest, "chest_keyhole_ward", [0.01, 0.024, 0.003], [0, 0.196, 0.304], dark);
    for (const x of [-0.042, 0.042])
      for (const y of [0.142, 0.238])
        b.sphere(this.chest, "lock_rivet", [0.01, 0.01, 0.006], [x, y, 0.302], brass);

    // Removable forged-iron & brass heirloom padlock hanging on the clasp while locked
    this.padlock = b.root("chest_padlock", [0, 0.148, 0.312], this.chest);
    uvBox(this.padlock, "padlock_body", [0.048, 0.056, 0.022], [0, -0.026, 0], iron, 0.12);
    uvBox(this.padlock, "padlock_band", [0.05, 0.014, 0.024], [0, -0.012, 0], brass, 0.12);
    const shackle = b.ring(this.padlock, "padlock_shackle", 0.032, 0.0065, [0, 0.006, 0], brass);
    shackle.scaling.set(0.9, 1.15, 0.9);
    const pHole = b.cylinder(
      this.padlock,
      "padlock_keyhole",
      0.009,
      0.003,
      [0, -0.032, 0.012],
      dark,
    );
    pHole.rotation.x = Math.PI / 2;

    // Stepped coffered rosewood lid
    this.lid = b.root("chest_back_hinge", [0, 0.29, -0.29], this.chest);
    uvBox(this.lid, "chest_lid_frame", [0.806, 0.036, 0.594], [0, 0.01, 0.29], rosewood, 0.38);
    // Coffered stepped top crown
    uvBox(this.lid, "chest_lid_step", [0.71, 0.022, 0.49], [0, 0.036, 0.29], rosewood, 0.36);
    uvBox(this.lid, "chest_lid_panel", [0.58, 0.01, 0.36], [0, 0.05, 0.29], interiorWood, 0.34);
    for (const x of [-0.275, 0.275]) {
      uvBox(this.lid, "lid_iron_strap", [0.038, 0.012, 0.606], [x, 0.038, 0.29], iron, 0.22);
      for (const z of [0.05, 0.29, 0.53])
        b.sphere(this.lid, "lid_rivet", [0.013, 0.007, 0.013], [x, 0.048, z], brass);
      const hinge = b.cylinder(
        this.chest,
        "chest_hinge_barrel",
        0.026,
        0.072,
        [x, 0.29, -0.286],
        brass,
      );
      hinge.rotation.z = Math.PI / 2;
    }
    uvBox(
      this.lid,
      "lid_inner_stretcher",
      [0.71, 0.018, 0.026],
      [0, -0.016, 0.29],
      interiorWood,
      0.32,
    );
    uvBox(this.lid, "lid_inner_lining", [0.72, 0.007, 0.5], [0, -0.006, 0.29], linen, 0.28);

    // Sculpted, museum-grade antique cast-bronze Khmer sacred seal token (`ត្រាសំរឹទ្ធ`)
    this.token = b.root("bronze_token_pickup", [-0.235, 0.052, 0.075], this.chest);
    const coinProfile: [number, number][] = [
      [0, -0.0048],
      [0.053, -0.0048],
      [0.058, -0.0022],
      [0.0585, 0.0022],
      [0.055, 0.0056],
      [0.051, 0.0058],
      [0.049, 0.0038],
      [0, 0.0038],
    ];
    const tokenBody = CreateLathe(
      "bronze_token_cast_disc",
      { shape: coinProfile.map(([r, y]) => new Vector3(r, y, 0)), tessellation: 44, closed: true },
      scene,
    );
    b.finish(tokenBody, this.token, [0, 0, 0], bronze);
    const sealTop = CreateDisc(
      "bronze_token_relief_face",
      { radius: 0.0535, tessellation: 44, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    sealTop.rotation.x = Math.PI / 2;
    b.finish(sealTop, this.token, [0, 0.0055, 0], bronzeFace);
    b.cylinder(this.token, "token_cast_lug", 0.018, 0.009, [0, 0.0, -0.061], bronze);
    b.ring(this.token, "token_pendant_eye", 0.018, 0.0035, [0, 0.002, -0.068], bronze);

    // 1931 Service Géographique de l'Indochine — Kampong Speu folded topographical seal map
    this.map = b.root("sok_folded_map", [0.08, 0.047, -0.03], this.chest);
    const mapMat = pbrTex("hand_drawn_map", "sok_seal_map_bc", "sok_seal_map_n", {
      albedoHex: "#e6dece",
      roughness: 0.92,
      metallic: 0.0,
      bumpLevel: 1.05,
      clamp: true,
    });
    for (let k = 0; k < 3; k++)
      b.box(this.map, "map_paper_layers", [0.255, 0.002, 0.19], [0, k * 0.002, 0], paper);
    b.box(this.map, "map_ink_face", [0.252, 0.001, 0.188], [0, 0.007, 0], mapMat);
    for (const x of [-0.063, 0.063])
      b.box(this.map, "map_fold_ridge", [0.0018, 0.0018, 0.182], [x, 0.008, 0], paper);
    this.map.rotation.y = -0.16;

    // Folded wax-sealed slip with glossy pressed crimson beeswax stamp & red silk cord
    this.slip = b.root("sok_sealed_slip", [0.22, 0.05, 0.13], this.chest);
    for (let k = 0; k < 3; k++)
      b.box(this.slip, "unread_folded_paper", [0.13, 0.002, 0.072], [0, k * 0.002, 0], paper);
    const wax = pbrTex("slip_wax", "ep2_wax_crimson_bc", "ep2_wax_crimson_n", {
      albedoHex: "#8a2018",
      roughness: 0.34,
      metallic: 0.02,
      clearCoat: 0.48,
      clearCoatRoughness: 0.2,
      bumpLevel: 1.15,
    });
    const slipCord = pbrTex("slip_cord", "prop_cotton_skein_bc", "prop_cotton_skein_n", {
      albedoHex: "#761a16",
      roughness: 0.9,
      metallic: 0,
      bumpLevel: 1.1,
    });
    b.box(
      this.slip,
      "closed_paper_flap",
      [0.12, 0.002, 0.033],
      [0, 0.007, -0.012],
      paper,
    ).rotation.y = 0.025;
    b.cylinder(this.slip, "blank_wax_seal", 0.022, 0.0035, [0.015, 0.009, -0.004], wax);
    b.ring(this.slip, "wax_seal_lip", 0.021, 0.003, [0.015, 0.0108, -0.004], wax);
    b.tube(
      this.slip,
      "slip_red_thread",
      [
        [-0.064, 0.009, 0.013],
        [0, 0.01, 0.013],
        [0.064, 0.008, 0.013],
      ],
      0.0012,
      slipCord,
    );
    this.slip.rotation.y = 0.18;

    this.pickups = { bronze_token: this.token, seal_map: this.map, folded_slip: this.slip };
    for (const child of this.planks.getChildTransformNodes(true)) {
      mergeRigidHierarchy(child);
    }
    mergeRigidHierarchy(this.lid);
    mergeRigidHierarchy(this.padlock);
    mergeRigidHierarchy(this.token);
    mergeRigidHierarchy(this.map);
    mergeRigidHierarchy(this.slip);
    mergeRigidHierarchy(this.chest, {
      skip: (m) =>
        m.isDescendantOf(this.lid) ||
        m.isDescendantOf(this.padlock) ||
        m.isDescendantOf(this.token) ||
        m.isDescendantOf(this.map) ||
        m.isDescendantOf(this.slip),
    });
    mergeRigidHierarchy(this.root, { skip: (m) => m.isDescendantOf(this.chest) });
    const live = new Set<Mesh>(b.meshes.filter((m) => !m.isDisposed()));
    for (const container of [this.root, this.planks]) {
      for (const m of container.getChildMeshes(false)) {
        if (m instanceof Mesh && !m.isDisposed()) {
          // Glow-only focus cue: avoids harsh white wireframe edges around floorboards & chest hardware
          m.metadata = { ...(m.metadata as object | null), glowOnly: true };
          live.add(m);
        }
      }
    }
    b.meshes.length = 0;
    b.meshes.push(...live);
    area.container.meshes.push(...b.meshes);

    // Tightly scoped warm subfloor bounce light so the brass, rosewood & relics read cleanly inside the cavity
    this.subfloorLight = new PointLight(
      "sok_subfloor_chest_light",
      new Vector3(CHEST_AT[0], CHEST_AT[1] + 0.56, CHEST_AT[2]),
      scene,
    );
    this.subfloorLight.diffuse.set(1.0, 0.78, 0.5);
    this.subfloorLight.specular.set(0.85, 0.68, 0.44);
    this.subfloorLight.range = 2.2;
    this.subfloorLight.intensity = 0;
    useSoftFalloff(this.subfloorLight);
    this.subfloorLight.includedOnlyMeshes = this.root.getChildMeshes(false);
  }

  get planksReady(): boolean {
    return this.boards > 0.98;
  }
  get lidReady(): boolean {
    return this.opening > 0.95;
  }

  restore(planks: boolean, unlocked: boolean, taken: (item: ChestItem) => boolean): void {
    this.boards = Number(planks);
    this.opening = Number(unlocked);
    this.update(0, planks, unlocked, taken);
  }

  update(
    dt: number,
    planks: boolean,
    unlocked: boolean,
    taken: (item: ChestItem) => boolean,
  ): void {
    const ease = 1 - Math.exp(-dt * 4);
    this.boards += (Number(planks) - this.boards) * ease;
    this.opening += (Number(unlocked) - this.opening) * ease;
    this.planks.getChildren().forEach((node, i) => {
      const board = node as TransformNode;
      board.position.x = CHEST_AT[0] - this.boards * 0.98;
      board.position.y = 2.505 + this.boards * (0.045 + i * 0.048);
      board.rotation.z = this.boards * 0.07;
    });
    this.lid.rotation.x = -this.opening * 1.82;
    this.padlock.setEnabled(!unlocked);
    this.subfloorLight.intensity = this.boards * 0.55;
    for (const item of CHEST_ITEMS) this.pickups[item].setEnabled(unlocked && !taken(item));
  }
}

/**
 * Saws the recess out of the study's floor. The boards and joists are one mesh each and
 * are about to be merged with the rest of the house, so this runs before the batching.
 */
export function cutChestRecess(container: AssetContainer): void {
  for (const mesh of container.meshes) {
    if (!(mesh instanceof Mesh)) continue;
    if (mesh.name === "back_floor_boards") sawOut(mesh, "x", RECESS);
    else if (mesh.name === "back_floor_joists") sawOut(mesh, "z", RECESS);
  }
}
