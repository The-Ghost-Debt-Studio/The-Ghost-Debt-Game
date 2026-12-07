import type { Scene } from "@babylonjs/core/scene";
import type { Area } from "@/core/areaLoader";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import { RelicCraft } from "@/shared/RelicCraft";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";
import { CHEST_ITEMS, type ChestItem } from "./ChestProgress";

const CHEST_AT = [-4.5, 2.16, -12.52] as const;

/**
 * A shallow iron-strapped hardwood coffer between the joists holding Sok's sculpted
 * Angkorian Khmer cast-bronze seal token, 1931 Service Géographique de l'Indochine Battambang
 * seal map, and wax-sealed slip.
 */
export class ChestModels {
  readonly craft: RelicCraft;
  readonly root: TransformNode;
  readonly planks: TransformNode;
  readonly chest: TransformNode;
  readonly lid: TransformNode;
  readonly token: TransformNode;
  readonly map: TransformNode;
  readonly slip: TransformNode;
  readonly pickups: Record<ChestItem, TransformNode>;
  private boards = 0;
  private opening = 0;

  constructor(scene: Scene, area: Area) {
    const b = (this.craft = new RelicCraft(scene));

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
      bc.anisotropicFilteringLevel = 4;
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
      if (opts.clearCoat && opts.clearCoat > 0) {
        m.clearCoat.isEnabled = true;
        m.clearCoat.intensity = opts.clearCoat;
        m.clearCoat.roughness = 0.24;
      }
      if (opts.doubleSided) {
        m.backFaceCulling = false;
        m.twoSidedLighting = true;
      }
      return m;
    };

    const wood = pbrTex("chest_teak", "gate_aged_hardwood_bc", "gate_aged_hardwood_n", {
      albedoHex: "#7c6a58",
      roughness: 0.86,
      metallic: 0.0,
      bumpLevel: 1.35,
      scale: 1.4,
    });
    const plankWood = pbrTex("chest_loose_wood", "prop_teak_aged_bc", "prop_teak_aged_n", {
      albedoHex: "#746250",
      roughness: 0.82,
      metallic: 0.0,
      bumpLevel: 1.3,
      scale: 1.6,
    });
    const iron = pbrTex("hammered_iron", "prop_dark_iron_bc", "prop_dark_iron_n", {
      albedoHex: "#625c56",
      roughness: 0.62,
      metallic: 0.78,
      bumpLevel: 1.25,
      scale: 1.8,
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
    const dark = b.mat("keyhole", "#100f0c", 1);
    const paper = pbrTex("old_paper", "old_document_real", "paper_fiber_n", {
      albedoHex: "#b8aa8c",
      roughness: 0.94,
      metallic: 0.0,
      bumpLevel: 0.8,
      clamp: true,
    });
    const linen = pbrTex("chest_linen", "aged_cotton_linen_bc", "aged_cotton_linen_n", {
      albedoHex: "#6e6452",
      roughness: 0.96,
      metallic: 0.0,
      bumpLevel: 1.1,
      scale: 2.2,
    });
    const cordMat = pbrTex("token_cord", "hemp_rope_bc", "hemp_rope_n", {
      albedoHex: "#76644c",
      roughness: 0.95,
      metallic: 0.0,
      bumpLevel: 1.2,
      scale: 2.5,
    });

    this.root = b.root("sok_floor_recess", CHEST_AT);
    this.planks = b.root("sok_lifted_floorboards", [0, 0, 0]);
    area.level.interactables
      .find((m) => m.name === "interact_loose_planks")
      ?.node.setEnabled(false);
    this.cutFloor(area, wood);

    b.box(this.root, "recess_bottom", [0.96, 0.025, 0.84], [0, -0.055, 0], dark);
    for (const x of [-0.47, 0.47])
      b.box(this.root, "recess_endgrain", [0.025, 0.4, 0.84], [x, 0.15, 0], wood);
    for (const z of [-0.41, 0.41])
      b.box(this.root, "recess_joist_face", [0.96, 0.4, 0.02], [0, 0.15, z], wood);
    for (let k = 0; k < 4; k++) {
      const plank = b.root(
        `chest_loose_board_${k}`,
        [-4.5, 2.505, -12.205 - k * 0.21],
        this.planks,
      );
      b.box(plank, "split_floor_plank", [0.94, 0.045, 0.199], [0, 0, 0], plankWood);
      for (const x of [-0.4, 0.4]) {
        b.cylinder(plank, "old_floor_nail", 0.009, 0.0035, [x, 0.024, 0.01], iron);
        b.box(plank, "nail_slot", [0.006, 0.001, 0.001], [x, 0.026, 0.01], dark);
      }
      b.tube(
        plank,
        "floor_splinter",
        [
          [-0.46, 0.025, 0.07],
          [-0.22, 0.026, 0.076],
          [-0.14, 0.025, 0.069],
        ],
        0.0012,
        dark,
      );
    }

    this.chest = b.root("sok_iron_chest", [0, 0, 0], this.root);
    b.box(this.chest, "chest_hollow_bottom", [0.77, 0.035, 0.56], [0, 0.018, 0], wood);
    for (const x of [-0.38, 0.38])
      b.box(this.chest, "chest_end_wall", [0.025, 0.27, 0.56], [x, 0.15, 0], wood);
    for (const z of [-0.27, 0.27]) {
      for (let k = 0; k < 3; k++)
        b.box(
          this.chest,
          "chest_teak_stave",
          [0.76, 0.085, 0.026],
          [0, 0.065 + k * 0.086, z],
          wood,
        );
      for (const x of [-0.28, 0.28]) {
        b.box(
          this.chest,
          "forged_iron_strap",
          [0.036, 0.29, 0.01],
          [x, 0.15, z + Math.sign(z) * 0.016],
          iron,
        );
        for (const y of [0.04, 0.12, 0.25])
          b.sphere(
            this.chest,
            "hand_set_rivet",
            [0.012, 0.012, 0.006],
            [x, y, z + Math.sign(z) * 0.022],
            iron,
          );
      }
    }
    for (const x of [-0.39, 0.39]) {
      b.box(this.chest, "chest_iron_corner", [0.012, 0.27, 0.035], [x, 0.15, 0.25], iron);
      const handle = b.ring(this.chest, "chest_drop_handle", 0.085, 0.009, [x, 0.145, 0], iron);
      handle.rotation.z = Math.PI / 2;
      for (const z of [-0.03, 0.03])
        b.sphere(this.chest, "handle_pivot", [0.016, 0.016, 0.016], [x, 0.19, z], iron);
    }
    b.box(this.chest, "chest_linen_lining", [0.69, 0.006, 0.46], [0, 0.042, 0], linen);
    b.box(this.chest, "warded_lock_plate", [0.088, 0.114, 0.014], [0, 0.19, 0.291], iron);
    const keyhole = b.cylinder(
      this.chest,
      "chest_keyhole_round",
      0.016,
      0.003,
      [0, 0.212, 0.3],
      dark,
    );
    keyhole.rotation.x = Math.PI / 2;
    b.box(this.chest, "chest_keyhole_ward", [0.01, 0.024, 0.003], [0, 0.196, 0.303], dark);
    for (const x of [-0.033, 0.033])
      for (const y of [0.15, 0.23])
        b.sphere(this.chest, "lock_rivet", [0.009, 0.009, 0.005], [x, y, 0.3], bronze);

    this.lid = b.root("chest_back_hinge", [0, 0.29, -0.29], this.chest);
    b.box(this.lid, "chest_lid_frame", [0.8, 0.035, 0.59], [0, 0.01, 0.29], wood);
    for (const x of [-0.28, 0.28]) {
      b.box(this.lid, "lid_iron_strap", [0.036, 0.01, 0.6], [x, 0.032, 0.29], iron);
      for (const z of [0.04, 0.25, 0.52])
        b.sphere(this.lid, "lid_rivet", [0.012, 0.006, 0.012], [x, 0.04, z], iron);
      const hinge = b.cylinder(
        this.chest,
        "chest_hinge_barrel",
        0.024,
        0.068,
        [x, 0.29, -0.286],
        iron,
      );
      hinge.rotation.z = Math.PI / 2;
    }
    b.box(this.lid, "lid_inner_stretcher", [0.7, 0.018, 0.025], [0, -0.018, 0.3], wood);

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
    // 1024×1024 sculpted Angkorian bas-relief top face (`kbach` scrollwork + 16-petal lotus + raised `ត្រា`)
    const sealTop = CreateDisc(
      "bronze_token_relief_face",
      { radius: 0.0535, tessellation: 44, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    sealTop.rotation.x = Math.PI / 2;
    b.finish(sealTop, this.token, [0, 0.0055, 0], bronzeFace);
    // Integral cast-bronze suspension lug + forged split bail ring + braided cotton/hemp neck cord
    b.cylinder(this.token, "token_cast_lug", 0.018, 0.009, [0, 0.0, -0.061], bronze);
    b.ring(this.token, "token_pendant_eye", 0.018, 0.0035, [0, 0.002, -0.068], bronze);
    b.tube(
      this.token,
      "token_old_cord",
      [
        [0, 0.005, -0.072],
        [-0.048, 0.005, -0.1],
        [-0.072, 0.004, -0.032],
        [-0.064, 0.004, 0.048],
        [-0.028, 0.004, 0.086],
      ],
      0.0026,
      cordMat,
    );

    // 1931 Service Géographique de l'Indochine — Battambang folded topographical seal map
    this.map = b.root("sok_folded_map", [0.08, 0.047, -0.03], this.chest);
    const mapMat = pbrTex("hand_drawn_map", "sok_seal_map_bc", "paper_fiber_n", {
      albedoHex: "#cdc2ac",
      roughness: 0.94,
      metallic: 0.0,
      bumpLevel: 0.85,
      clamp: true,
    });
    for (let k = 0; k < 3; k++)
      b.box(this.map, "map_paper_layers", [0.255, 0.002, 0.19], [0, k * 0.002, 0], paper);
    b.box(this.map, "map_ink_face", [0.252, 0.001, 0.188], [0, 0.007, 0], mapMat);
    for (const x of [-0.042, 0.042])
      b.box(this.map, "map_fold_ridge", [0.0018, 0.0018, 0.182], [x, 0.008, 0], paper);
    this.map.rotation.y = -0.16;

    // Folded wax-sealed slip with glossy pressed crimson beeswax stamp & red silk cord
    this.slip = b.root("sok_sealed_slip", [0.22, 0.05, 0.13], this.chest);
    for (let k = 0; k < 3; k++)
      b.box(this.slip, "unread_folded_paper", [0.13, 0.002, 0.072], [0, k * 0.002, 0], paper);
    const wax = b.mat("slip_wax", "#5e1812", 0.36, 0.02);
    wax.clearCoat.isEnabled = true;
    wax.clearCoat.intensity = 0.45;
    wax.clearCoat.roughness = 0.22;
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
      wax,
    );
    this.slip.rotation.y = 0.18;

    this.pickups = { bronze_token: this.token, seal_map: this.map, folded_slip: this.slip };
    for (const child of this.planks.getChildTransformNodes(true)) {
      mergeRigidHierarchy(child);
    }
    mergeRigidHierarchy(this.lid);
    mergeRigidHierarchy(this.token);
    mergeRigidHierarchy(this.map);
    mergeRigidHierarchy(this.slip);
    mergeRigidHierarchy(this.chest, {
      skip: (m) =>
        m.isDescendantOf(this.lid) ||
        m.isDescendantOf(this.token) ||
        m.isDescendantOf(this.map) ||
        m.isDescendantOf(this.slip),
    });
    mergeRigidHierarchy(this.root, { skip: (m) => m.isDescendantOf(this.chest) });
    const live = new Set<Mesh>(b.meshes.filter((m) => !m.isDisposed()));
    for (const container of [this.root, this.planks]) {
      for (const m of container.getChildMeshes(false)) {
        if (m instanceof Mesh && !m.isDisposed()) live.add(m);
      }
    }
    b.meshes.length = 0;
    b.meshes.push(...live);
    area.container.meshes.push(...b.meshes);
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
      board.position.x = -4.5 - this.boards * 0.98;
      board.position.y = 2.505 + this.boards * (0.045 + i * 0.048);
      board.rotation.z = this.boards * 0.07;
    });
    this.lid.rotation.x = -this.opening * 1.82;
    for (const item of CHEST_ITEMS) this.pickups[item].setEnabled(unlocked && !taken(item));
  }

  private cutFloor(area: Area, wood: PBRMaterial): void {
    const b = this.craft;
    for (const mesh of area.container.meshes) {
      if (!/^floor_board_(10|11|12|13)(\.|$)/.test(mesh.name) && !/^joist_13(\.|$)/.test(mesh.name))
        continue;
      mesh.computeWorldMatrix(true);
      const bounds = mesh.getBoundingInfo().boundingBox;
      const min = bounds.minimumWorld;
      const max = bounds.maximumWorld;
      if (/^floor_board_/.test(mesh.name)) {
        const material = mesh.material as PBRMaterial | null;
        for (const [a, z] of [
          [min.x, -4.98],
          [-4.03, max.x],
        ])
          b.box(
            this.root,
            "floor_board_trim",
            [z - a, max.y - min.y, max.z - min.z],
            [
              (a + z) / 2 - CHEST_AT[0],
              (min.y + max.y) / 2 - CHEST_AT[1],
              (min.z + max.z) / 2 - CHEST_AT[2],
            ],
            material ?? wood,
          );
      } else {
        for (const [a, z] of [
          [min.z, -12.94],
          [-12.1, max.z],
        ])
          b.box(
            this.root,
            "joist_trim",
            [max.x - min.x, max.y - min.y, z - a],
            [
              (min.x + max.x) / 2 - CHEST_AT[0],
              (min.y + max.y) / 2 - CHEST_AT[1],
              (a + z) / 2 - CHEST_AT[2],
            ],
            wood,
          );
      }
      mesh.setEnabled(false);
    }
  }
}
