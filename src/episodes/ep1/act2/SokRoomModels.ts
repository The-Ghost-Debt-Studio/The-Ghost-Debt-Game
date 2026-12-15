import type { Scene } from "@babylonjs/core/scene";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Area } from "@/core/areaLoader";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import { SOK_WALL_CLUES, type SokWallClueSpec } from "../data/investigation";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";

export interface SokWallClueProp {
  readonly spec: SokWallClueSpec;
  readonly mesh: Mesh;
}

/** Close-up Study Props: 1928 His Master's Voice acoustic gramophone & Sok's hidden wall journal. */
export class SokRoomModels {
  readonly gramophone: TransformNode;
  readonly journal: TransformNode;
  readonly plank: TransformNode;
  readonly papers: TransformNode;
  readonly record: TransformNode;
  readonly governor: TransformNode;
  readonly tonearm: TransformNode;
  readonly meshes: Mesh[] = [];
  readonly gramophoneMeshes: Mesh[] = [];
  readonly wallClues: SokWallClueProp[] = [];
  private readonly wood: PBRMaterial;
  private readonly edge: PBRMaterial;
  private readonly plankWood: PBRMaterial;
  private readonly brass: PBRMaterial;
  private readonly dark: PBRMaterial;
  private readonly steel: PBRMaterial;
  private readonly felt: PBRMaterial;
  private readonly paper: PBRMaterial;
  private readonly ink: PBRMaterial;
  private open = 0;

  constructor(
    private readonly scene: Scene,
    area: Area,
  ) {
    this.wood = this.pbrTex("rosewood", "prop_rosewood_lacquer_bc", "prop_rosewood_lacquer_n", {
      albedoHex: "#d6c0aa",
      roughness: 0.44,
      metallic: 0.02,
      clearCoat: 0.34,
      bumpLevel: 1.15,
    });
    this.edge = this.pbrTex("teak_trim", "prop_teak_aged_bc", "prop_teak_aged_n", {
      albedoHex: "#8c6e54",
      roughness: 0.56,
      metallic: 0.02,
      clearCoat: 0.18,
      bumpLevel: 1.25,
    });
    // One whole painted board: sage paint over grey teak, peeled, nail-holed and rust-streaked.
    this.plankWood = this.pbrTex("wall_plank", "vp_board_bc", "vp_board_n", {
      albedoHex: "#e6e0d6",
      roughness: 0.84,
      metallic: 0.0,
      bumpLevel: 1.1,
      clamp: true,
    });
    this.brass = this.pbrTex("brass", "prop_antique_brass_bc", "prop_antique_brass_n", {
      albedoHex: "#dec68c",
      roughness: 0.38,
      metallic: 0.84,
      bumpLevel: 1.0,
      scale: 1.6,
    });
    this.dark = this.pbrTex("iron", "prop_dark_iron_bc", "prop_dark_iron_n", {
      albedoHex: "#54504c",
      roughness: 0.56,
      metallic: 0.78,
      bumpLevel: 1.15,
      scale: 1.8,
    });
    this.steel = this.pbrTex("steel", "brushed_steel_bc", "brushed_steel_n", {
      albedoHex: "#c2c6ca",
      roughness: 0.28,
      metallic: 0.9,
      bumpLevel: 0.7,
      scale: 2.0,
    });
    this.felt = this.pbrTex("baize_felt", "aged_cotton_linen_bc", "aged_cotton_linen_n", {
      albedoHex: "#1d422a",
      roughness: 0.96,
      metallic: 0.0,
      bumpLevel: 1.1,
      scale: 3.0,
    });
    this.paper = this.pbrTex("paper", "aged_cotton_linen_bc", "paper_fiber_n", {
      albedoHex: "#bfa87e",
      roughness: 0.94,
      metallic: 0.0,
      bumpLevel: 0.8,
      scale: 1.4,
    });
    this.ink = this.pbrTex("cord", "hemp_rope_bc", "hemp_rope_n", {
      albedoHex: "#7e684e",
      roughness: 0.95,
      metallic: 0.0,
      bumpLevel: 1.15,
      scale: 3.0,
    });

    const marker = area.level.interactables.find((m) => m.name === "interact_gramophone");
    if (!marker) throw new Error("[Sok room] missing gramophone anchor");
    for (const mesh of marker.node.getChildMeshes(false)) mesh.setEnabled(false);
    this.gramophone = new TransformNode("sok_gramophone", scene);
    this.gramophone.position.copyFrom(marker.position);
    this.gramophone.position.y -= 0.9;
    this.gramophone.rotation.y = 0.35;
    this.buildCabinet();

    this.record = new TransformNode("sok_record_spinning", scene);
    this.record.parent = this.gramophone;
    this.record.position.set(0, 0.818, 0.015);
    this.buildRecord();

    this.tonearm = new TransformNode("sok_tonearm", scene);
    this.tonearm.parent = this.gramophone;
    this.tonearm.position.set(0.158, 0.84, -0.12);
    this.tube(
      this.tonearm,
      "tonearm_tube",
      [
        [0, 0, 0],
        [0.008, 0.072, 0.025],
        [-0.018, 0.08, 0.09],
        [-0.07, 0.06, 0.16],
      ],
      0.0085,
      this.brass,
    );
    // Detailed HMV Exhibition reproducer soundbox with machined steel bezel, mica diaphragm & needle chuck
    const head = this.cylinder(
      this.tonearm,
      "soundbox",
      0.044,
      0.016,
      [-0.07, 0.05, 0.16],
      this.steel,
    );
    head.rotation.x = Math.PI / 2;
    const mica = this.cylinder(
      this.tonearm,
      "soundbox_mica",
      0.036,
      0.003,
      [-0.07, 0.05, 0.169],
      this.material("mica_diaphragm", "#b8aa8e", 0.24, 0.12),
    );
    mica.rotation.x = Math.PI / 2;
    this.cylinder(this.tonearm, "soundbox_chuck", 0.012, 0.014, [-0.07, 0.026, 0.165], this.brass);
    this.tube(
      this.tonearm,
      "needle",
      [
        [-0.07, 0.026, 0.16],
        [-0.07, -0.014, 0.16],
      ],
      0.0014,
      this.steel,
    );

    this.buildHorn();
    this.governor = new TransformNode("sok_speed_pointer", scene);
    this.governor.parent = this.gramophone;
    this.governor.position.set(0, 0.705, 0.247);
    this.buildDial();
    mergeRigidHierarchy(this.record);
    mergeRigidHierarchy(this.tonearm);
    mergeRigidHierarchy(this.governor);
    mergeRigidHierarchy(this.gramophone, {
      skip: (m) =>
        m.isDescendantOf(this.record) ||
        m.isDescendantOf(this.tonearm) ||
        m.isDescendantOf(this.governor),
    });
    this.gramophoneMeshes.push(
      ...this.gramophone.getChildMeshes(false).filter((m): m is Mesh => m instanceof Mesh),
    );

    // Wall hiding place beside the study desk holding Sok's Journal A
    this.journal = new TransformNode("interact_sok_wall_plank", scene);
    const plankSpot = area.level.markers.get("sok_wall_plank");
    if (plankSpot) this.journal.position.copyFrom(plankSpot.position);
    else
      this.journal.position.set(
        marker.position.x - 0.47,
        marker.position.y + 0.25,
        marker.position.z - 1.12,
      );
    this.journal.rotation.y = Math.PI / 2;
    this.box(this.journal, "recess", [0.29, 0.62, 0.012], [0, 0, -0.025], this.dark);
    for (const x of [-0.153, 0.153])
      this.uvBox(this.journal, "rebate", [0.018, 0.65, 0.035], [x, 0, -0.005], this.edge, 0.4);
    for (const y of [-0.325, 0.325])
      this.uvBox(this.journal, "rebate", [0.324, 0.018, 0.035], [0, y, -0.005], this.edge, 0.4);

    this.papers = new TransformNode("interact_sok_journal", scene);
    this.papers.parent = this.journal;
    for (let k = 0; k < 7; k++) {
      const sheet = this.sheet(k);
      sheet.parent = this.papers;
      sheet.position.set(((k % 3) - 1) * 0.002, -0.05, -0.006 + k * 0.0012);
    }
    const script = this.pbrTex("journal_ink", "sok_journal_a_bc", "paper_fiber_n", {
      albedoHex: "#cfc4ae",
      roughness: 0.94,
      metallic: 0.0,
      bumpLevel: 0.85,
      clamp: true,
    });
    const face = CreatePlane("sok_journal_handwriting", { width: 0.214, height: 0.327 }, scene);
    face.parent = this.papers;
    face.position.set(0, -0.05, 0.008);
    face.rotation.y = Math.PI;
    face.material = script;
    this.meshes.push(face);
    this.tube(
      this.papers,
      "journal_tie",
      [
        [-0.112, -0.15, 0.015],
        [0, -0.16, 0.018],
        [0.112, -0.15, 0.015],
      ],
      0.0024,
      this.ink,
    );

    this.plank = new TransformNode("sok_plank_moving", scene);
    this.plank.parent = this.journal;
    const board = this.box(
      this.plank,
      "loose_wall_board",
      [0.296, 0.64, 0.024],
      [0, 0, 0.032],
      this.plankWood,
    );
    // The faces show the whole board; its edges and ends a sliver of its bare edge, not a
    // stretched corner of paint.
    const uvs = board.getVerticesData(VertexBuffer.UVKind);
    if (uvs && uvs.length >= 48) {
      for (let f = 2; f < 6; f++)
        for (let v = 0; v < 4; v++) {
          const i = (f * 4 + v) * 2;
          if (f < 4) uvs[i] = 0.012 + uvs[i] * 0.03;
          else uvs[i + 1] = 0.004 + uvs[i + 1] * 0.02;
        }
      board.setVerticesData(VertexBuffer.UVKind, uvs);
    }
    for (const y of [-0.27, 0.27]) {
      const nail = CreateSphere("sok_plank_nail", { diameter: 0.011, segments: 8 }, scene);
      nail.parent = this.plank;
      // In the holes the board's map has for them (u 0.32, v 0.08 and 0.92).
      nail.position.set(-0.053, y, 0.046);
      nail.scaling.z = 0.28;
      nail.material = this.dark;
      this.meshes.push(nail);
    }
    mergeRigidHierarchy(this.plank);
    mergeRigidHierarchy(this.papers);
    mergeRigidHierarchy(this.journal, {
      skip: (m) => m.isDescendantOf(this.plank) || m.isDescendantOf(this.papers),
    });
    this.buildWallClues();
    this.meshes.length = 0;
    this.meshes.push(
      ...this.gramophoneMeshes,
      ...this.journal.getChildMeshes(false).filter((m): m is Mesh => m instanceof Mesh),
      ...this.wallClues.map((c) => c.mesh),
    );
    area.container.meshes.push(...this.meshes);
    area.container.transformNodes.push(
      this.gramophone,
      this.record,
      this.tonearm,
      this.governor,
      this.journal,
      this.papers,
      this.plank,
    );
  }

  update(dt: number, rpm: number, playing: boolean, opened: boolean, instant = false): void {
    this.open += ((opened ? 1 : 0) - this.open) * (instant ? 1 : 1 - Math.exp(-dt * 7));
    // The loose board is pried straight out of its rebate, then set down on the floor beside the
    // hiding place, leaning back against the wall: never left hanging in the air.
    const pull = Math.min(1, this.open / 0.35);
    const down = Math.max(0, (this.open - 0.35) / 0.65);
    const ease = down * down * (3 - 2 * down);
    // Marker sits 1.15 m above the floor boards; a 0.64 m board leaning back stands 0.317 m tall at its middle.
    this.plank.position.set(-0.44 * ease, -0.833 * ease, 0.06 * pull - 0.01 * ease);
    this.plank.rotation.set(-0.14 * ease, 0, 0);
    if (playing) this.record.rotation.y -= (dt * rpm * Math.PI) / 30;
    this.governor.rotation.z = (-(rpm - 75) / 15) * 0.95;
    const target = playing ? 0 : -0.45;
    this.tonearm.rotation.y += (target - this.tonearm.rotation.y) * Math.min(1, dt * 4);
  }

  private material(name: string, hex: string, roughness: number, metallic = 0): PBRMaterial {
    const m = new PBRMaterial(`M_sok_${name}`, this.scene);
    m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
    m.roughness = roughness;
    m.metallic = metallic;
    m.maxSimultaneousLights = 8;
    return m;
  }

  private pbrTex(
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
  ): PBRMaterial {
    const m = this.material(name, opts.albedoHex, opts.roughness, opts.metallic);
    const wrap = opts.clamp ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
    const sc = opts.scale ?? 1;
    const bc = new Texture(
      villageBrandTextureUrl(bcId),
      this.scene,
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
        this.scene,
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
      m.clearCoat.roughness = 0.28;
    }
    if (opts.doubleSided) {
      m.backFaceCulling = false;
      m.twoSidedLighting = true;
    }
    return m;
  }

  private box(
    root: TransformNode,
    name: string,
    size: number[],
    at: number[],
    material: PBRMaterial,
  ): Mesh {
    const m = CreateBox(
      `sok_${name}`,
      { width: size[0], height: size[1], depth: size[2] },
      this.scene,
    );
    m.parent = root;
    m.position.copyFromFloats(at[0], at[1], at[2]);
    m.material = material;
    this.meshes.push(m);
    return m;
  }

  private uvBox(
    root: TransformNode,
    name: string,
    size: number[],
    at: number[],
    material: PBRMaterial,
    tile = 0.45,
    rotateGrain = false,
  ): Mesh {
    const m = this.box(root, name, size, at, material);
    const uvs = m.getVerticesData(VertexBuffer.UVKind);
    if (uvs && uvs.length >= 48) {
      const [w, h, d] = size;
      const scales: [number, number][] = [
        [w / tile, h / tile],
        [w / tile, h / tile],
        [d / tile, h / tile],
        [d / tile, h / tile],
        [w / tile, d / tile],
        [w / tile, d / tile],
      ];
      for (let f = 0; f < 6; f++) {
        const [su, sv] = scales[f];
        for (let v = 0; v < 4; v++) {
          const idx = (f * 4 + v) * 2;
          const u = uvs[idx];
          const vv = uvs[idx + 1];
          if (rotateGrain) {
            uvs[idx] = vv * sv;
            uvs[idx + 1] = u * su;
          } else {
            uvs[idx] = u * su;
            uvs[idx + 1] = vv * sv;
          }
        }
      }
      m.setVerticesData(VertexBuffer.UVKind, uvs);
    }
    return m;
  }

  private cylinder(
    root: TransformNode,
    name: string,
    diameter: number,
    height: number,
    at: number[],
    material: PBRMaterial,
  ): Mesh {
    const m = CreateCylinder(`sok_${name}`, { diameter, height, tessellation: 24 }, this.scene);
    m.parent = root;
    m.position.copyFromFloats(at[0], at[1], at[2]);
    m.material = material;
    this.meshes.push(m);
    return m;
  }

  private tube(
    root: TransformNode,
    name: string,
    path: number[][],
    radius: number,
    material: PBRMaterial,
  ): Mesh {
    const m = CreateTube(
      `sok_${name}`,
      { path: path.map((p) => new Vector3(...p)), radius, tessellation: 12, cap: Mesh.CAP_ALL },
      this.scene,
    );
    m.parent = root;
    m.material = material;
    this.meshes.push(m);
    return m;
  }

  private buildCabinet(): void {
    const root = this.gramophone;
    for (const x of [-0.24, 0.24])
      for (const z of [-0.24, 0.24]) {
        this.cylinder(root, "stand_foot", 0.064, 0.044, [x, 0.022, z], this.edge);
        this.cylinder(root, "stand_brass_cap", 0.052, 0.016, [x, 0.048, z], this.brass);
        this.uvBox(root, "stand_leg", [0.046, 0.56, 0.046], [x, 0.33, z], this.wood, 0.45, true);
      }
    this.uvBox(root, "stand_lower_shelf", [0.55, 0.026, 0.55], [0, 0.22, 0], this.wood, 0.5);
    this.uvBox(root, "stand_top", [0.61, 0.036, 0.61], [0, 0.61, 0], this.edge, 0.5);
    // Main French-polished rosewood gramophone cabinet with stepped antique moldings
    this.uvBox(root, "cabinet", [0.405, 0.148, 0.405], [0, 0.714, 0], this.wood, 0.42);
    for (const [y, w, h] of [
      [0.64, 0.452, 0.025],
      [0.666, 0.426, 0.014],
      [0.79, 0.442, 0.025],
      [0.807, 0.462, 0.012],
    ])
      this.uvBox(root, "cabinet_moulding", [w, h, w], [0, y, 0], this.edge, 0.42);

    // Turned antique brass corner pilasters with capitals & plinth rings
    for (const x of [-0.194, 0.194])
      for (const z of [-0.194, 0.194]) {
        this.cylinder(root, "cabinet_corner", 0.022, 0.122, [x, 0.719, z], this.brass);
        this.cylinder(root, "cabinet_corner_cap", 0.03, 0.012, [x, 0.778, z], this.brass);
        this.cylinder(root, "cabinet_corner_base", 0.03, 0.012, [x, 0.66, z], this.brass);
      }
    this.uvBox(root, "front_inset", [0.31, 0.088, 0.005], [0, 0.722, 0.205], this.edge, 0.35);

    // Authentic riveted brass manufacturer's nameplate: "THE GRAMOPHONE CO. LTD. · His Master's Voice"
    const plaqueMat = this.pbrTex(
      "hmv_plaque",
      "gramophone_hmv_plaque_bc",
      "prop_antique_brass_n",
      {
        albedoHex: "#e6d8b4",
        roughness: 0.38,
        metallic: 0.76,
        bumpLevel: 0.55,
        clamp: true,
      },
    );
    const plaque = CreatePlane("sok_hmv_plaque", { width: 0.128, height: 0.064 }, this.scene);
    plaque.parent = root;
    plaque.position.set(0, 0.722, -0.206);
    plaque.material = plaqueMat;
    this.meshes.push(plaque);
    // Also mount a matching brass nameplate on the right (+X) visible side panel above the crank
    const plaqueSide = CreatePlane(
      "sok_hmv_plaque_side",
      { width: 0.128, height: 0.064 },
      this.scene,
    );
    plaqueSide.parent = root;
    plaqueSide.position.set(0.205, 0.722, 0.05);
    plaqueSide.rotation.y = -Math.PI / 2;
    plaqueSide.material = plaqueMat;
    this.meshes.push(plaqueSide);

    // Brass winding escutcheon collar + bent winding crank + turned rosewood hand grip
    const esc = this.cylinder(
      root,
      "crank_escutcheon",
      0.034,
      0.008,
      [0.205, 0.722, -0.08],
      this.brass,
    );
    esc.rotation.z = Math.PI / 2;
    this.tube(
      root,
      "winding_crank",
      [
        [0.205, 0.722, -0.08],
        [0.3, 0.722, -0.08],
        [0.3, 0.665, -0.08],
        [0.35, 0.665, -0.08],
      ],
      0.0062,
      this.brass,
    );
    const handle = this.cylinder(
      root,
      "crank_wood_grip",
      0.022,
      0.064,
      [0.365, 0.665, -0.08],
      this.wood,
    );
    handle.rotation.z = Math.PI / 2;
    this.cylinder(root, "tonearm_base", 0.05, 0.018, [0.158, 0.825, -0.12], this.brass);
  }

  private buildRecord(): void {
    // Stepped spun-brass turntable platter + dark green wool baize mat + 78 RPM shellac disc
    this.cylinder(this.record, "turntable", 0.344, 0.014, [0, 0, 0], this.brass);
    this.cylinder(this.record, "turntable_baize", 0.332, 0.003, [0, 0.0075, 0], this.felt);
    this.cylinder(this.record, "shellac", 0.314, 0.004, [0, 0.01, 0], this.dark);

    const mat = this.pbrTex("record_grooves", "gramophone_record_bc", "gramophone_record_n", {
      albedoHex: "#e6e2da",
      roughness: 0.24,
      metallic: 0.06,
      clearCoat: 0.45,
      bumpLevel: 0.95,
      clamp: true,
      doubleSided: true,
    });
    const face = CreateDisc(
      "sok_record_face",
      { radius: 0.157, tessellation: 44, sideOrientation: Mesh.DOUBLESIDE },
      this.scene,
    );
    face.rotation.x = Math.PI / 2;
    face.position.y = 0.0125;
    face.parent = this.record;
    face.material = mat;
    this.meshes.push(face);
    this.cylinder(this.record, "spindle", 0.007, 0.022, [0, 0.02, 0], this.brass);
  }

  private buildHorn(): void {
    const root = this.gramophone;
    this.tube(
      root,
      "horn_elbow",
      [
        [-0.145, 0.82, -0.13],
        [-0.145, 0.94, -0.16],
        [-0.145, 1.04, -0.14],
      ],
      0.023,
      this.brass,
    );
    // Ornamental cast-iron & brass elbow collar flange
    const flange = CreateTorus(
      "sok_horn_collar",
      { diameter: 0.064, thickness: 0.012, tessellation: 20 },
      this.scene,
    );
    flange.position.set(-0.145, 0.822, -0.13);
    flange.material = this.dark;
    flange.parent = root;
    this.meshes.push(flange);

    const positions: number[] = [];
    const indices: number[] = [];
    const uvs: number[] = [];
    const rings = 18;
    const sides = 44;
    for (let i = 0; i <= rings; i++) {
      const t = i / rings;
      for (let j = 0; j <= sides; j++) {
        const a = (j / sides) * Math.PI * 2;
        const r = (0.023 + 0.228 * t ** 2.2) * (1 + 0.028 * Math.cos(a * 12) * t);
        positions.push(
          -0.145 + Math.cos(a) * r,
          1.04 + 0.22 * t + Math.sin(a) * r * 0.88,
          -0.14 + 0.39 * t - Math.sin(a) * r * 0.48,
        );
        uvs.push((j / sides) * 2.5, t * 1.8);
        if (i < rings && j < sides) {
          const k = i * (sides + 1) + j;
          indices.push(k, k + 1, k + sides + 1, k + 1, k + sides + 2, k + sides + 1);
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
    const horn = new Mesh("sok_fluted_horn", this.scene);
    data.applyToMesh(horn);
    const hornMat = this.brass.clone("M_sok_horn");
    hornMat.backFaceCulling = false;
    hornMat.twoSidedLighting = true;
    horn.material = hornMat;
    horn.parent = root;
    this.meshes.push(horn);

    const lip: number[][] = [];
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const r = 0.251 * (1 + 0.028 * Math.cos(a * 12));
      lip.push([
        -0.145 + Math.cos(a) * r,
        1.26 + Math.sin(a) * r * 0.88,
        0.25 - Math.sin(a) * r * 0.48,
      ]);
    }
    this.tube(root, "rolled_horn_lip", lip, 0.005, this.brass);
    // Decorative black-enamel cast-iron swan-neck support arm bracing the horn
    this.tube(
      root,
      "horn_cast_bracket",
      [
        [-0.145, 0.82, -0.195],
        [-0.145, 0.91, -0.225],
        [-0.145, 1.0, -0.185],
        [-0.145, 1.035, -0.14],
      ],
      0.011,
      this.dark,
    );
  }

  private buildDial(): void {
    const mat = this.pbrTex("dial", "gramophone_governor_bc", "gramophone_governor_n", {
      albedoHex: "#e6d9bc",
      roughness: 0.42,
      metallic: 0.72,
      bumpLevel: 1.0,
      clamp: true,
    });
    const plate = CreatePlane("sok_governor_plate", { width: 0.144, height: 0.144 }, this.scene);
    plate.parent = this.gramophone;
    plate.rotation.y = Math.PI;
    plate.position.set(0, 0.705, 0.245);
    plate.material = mat;
    this.meshes.push(plate);
    // Backing brass mounting block so the dial plate has physical depth
    this.box(
      this.gramophone,
      "governor_plate_back",
      [0.148, 0.148, 0.006],
      [0, 0.705, 0.241],
      this.brass,
    );
    this.box(
      this.governor,
      "governor_needle",
      [0.0032, 0.052, 0.003],
      [0, 0.025, 0.003],
      this.dark,
    );
    const knob = this.cylinder(
      this.governor,
      "governor_knob",
      0.024,
      0.013,
      [0, 0, 0.009],
      this.brass,
    );
    knob.rotation.x = Math.PI / 2;
  }

  private sheet(layer: number): Mesh {
    const p: number[] = [];
    const ix: number[] = [];
    const uv: number[] = [];
    const normals: number[] = [];
    const nx = 12;
    const ny = 16;
    for (let y = 0; y <= ny; y++)
      for (let x = 0; x <= nx; x++) {
        const u = x / nx;
        const v = y / ny;
        const edge = Math.abs(u - 0.5) * 2;
        p.push(
          (u - 0.5) * 0.22,
          (v - 0.5) * 0.34,
          0.002 * edge ** 3 * Math.sin(v * 9 + layer) + 0.001 * Math.sin(u * 6),
        );
        uv.push(u, 1 - v);
        if (x < nx && y < ny) {
          const k = y * (nx + 1) + x;
          ix.push(k, k + nx + 1, k + 1, k + 1, k + nx + 1, k + nx + 2);
        }
      }
    VertexData.ComputeNormals(p, ix, normals);
    const d = new VertexData();
    d.positions = p;
    d.indices = ix;
    d.uvs = uv;
    d.normals = normals;
    const sheet = new Mesh(`sok_journal_sheet_${layer}`, this.scene);
    d.applyToMesh(sheet);
    sheet.material = this.paper;
    this.meshes.push(sheet);
    return sheet;
  }

  /**
   * Hand-drawn pale chalk / charcoal password marks placed on the four open wall panels
   * of Uncle Sok's study (`I · II · III · IV` -> `4 7 1 5`). Alpha-blended directly onto
   * the aged room boards so the real wood grain shows behind every chalk stroke.
   */
  private buildWallClues(): void {
    for (const spec of SOK_WALL_CLUES) {
      const plane = CreatePlane(
        `sok_wall_clue_${spec.index}`,
        { width: 0.62, height: 0.62 },
        this.scene,
      );
      plane.position.set(spec.position[0], spec.position[1], spec.position[2]);
      plane.rotation.y = spec.yaw;
      plane.receiveShadows = true;

      const mat = new PBRMaterial(`M_sok_wall_clue_${spec.index}`, this.scene);
      mat.roughness = 0.96;
      mat.metallic = 0;
      mat.backFaceCulling = true;
      mat.maxSimultaneousLights = 8;
      mat.zOffset = -2;
      mat.albedoColor = Color3.FromHexString("#f1e8d6").toLinearSpace();
      mat.emissiveColor = new Color3(0.085, 0.078, 0.064);

      if (typeof document !== "undefined") {
        const tex = new DynamicTexture(`T_sok_wall_clue_${spec.index}`, 512, this.scene, true);
        tex.hasAlpha = true;
        this.paintWallClue(tex, spec);
        tex.anisotropicFilteringLevel = 8;
        mat.albedoTexture = tex;
        mat.useAlphaFromAlbedoTexture = true;
        mat.transparencyMode = PBRMaterial.MATERIAL_ALPHABLEND;
      }

      plane.material = mat;
      this.wallClues.push({ spec, mesh: plane });
    }
  }

  private paintWallClue(tex: DynamicTexture, spec: SokWallClueSpec): void {
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, 512, 512);

    // Subtle charcoal smudge wash behind the chalk so it pops over light or dark boards
    const bg = ctx.createRadialGradient(256, 256, 30, 256, 256, 232);
    bg.addColorStop(0, "rgba(18, 14, 11, 0.44)");
    bg.addColorStop(0.7, "rgba(18, 14, 11, 0.24)");
    bg.addColorStop(1, "rgba(18, 14, 11, 0)");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 512);

    const chalk = "rgba(244, 234, 210, 0.92)";
    const dimChalk = "rgba(226, 210, 178, 0.72)";
    ctx.strokeStyle = chalk;
    ctx.fillStyle = chalk;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";

    // Hand-scratched rough chalk border ring
    ctx.lineWidth = 4;
    for (let pass = 0; pass < 2; pass++) {
      ctx.beginPath();
      const r = 216 + pass * 5;
      for (let a = 0; a <= 48; a++) {
        const t = (a / 48) * Math.PI * 2;
        const wob = Math.sin(t * 7 + spec.index * 2.1 + pass) * 4.5;
        const px = 256 + Math.cos(t) * (r + wob);
        const py = 256 + Math.sin(t) * (r - wob * 0.7);
        if (a === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.stroke();
    }

    // Roman numeral order badge at top
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "bold 54px Georgia, serif";
    ctx.fillText(spec.roman, 256, 98);

    // Scratchy underline under Roman numeral
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(188, 134);
    ctx.lineTo(324, 132);
    ctx.stroke();

    // Thematic chalk symbol for each clue in Uncle Sok's pact
    ctx.lineWidth = 7;
    if (spec.motif === "lives") {
      // Four tally strokes for the four lives in the pact
      for (let i = 0; i < 4; i++) {
        const x = 184 + i * 48;
        ctx.beginPath();
        ctx.moveTo(x - 4, 168);
        ctx.lineTo(x + 4, 248);
        ctx.stroke();
      }
    } else if (spec.motif === "nights") {
      // Waning crescent moon + 7 chalk stars
      ctx.beginPath();
      ctx.arc(176, 208, 30, 0.45 * Math.PI, 1.55 * Math.PI);
      ctx.arc(192, 208, 24, 1.4 * Math.PI, 0.6 * Math.PI, true);
      ctx.fill();
      const stars = [
        [232, 182],
        [268, 174],
        [306, 184],
        [340, 198],
        [244, 224],
        [284, 228],
        [324, 232],
      ];
      for (const [sx, sy] of stars) {
        ctx.beginPath();
        ctx.arc(sx, sy, 6.5, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (spec.motif === "heir") {
      // Single burning lamp flame with rays
      ctx.beginPath();
      ctx.moveTo(256, 164);
      ctx.quadraticCurveTo(286, 204, 256, 234);
      ctx.quadraticCurveTo(226, 204, 256, 164);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(226, 246);
      ctx.lineTo(286, 246);
      ctx.stroke();
    } else {
      // Wavy river line + 5 circular seals
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(132, 214);
      ctx.bezierCurveTo(190, 182, 322, 244, 380, 204);
      ctx.stroke();
      for (let i = 0; i < 5; i++) {
        const rx = 158 + i * 49;
        const ry = 208 + Math.sin(i * 1.3) * 10;
        ctx.beginPath();
        ctx.arc(rx, ry, 14, 0, Math.PI * 2);
        ctx.stroke();
      }
    }

    // Large circled chalk password digit
    ctx.fillStyle = chalk;
    ctx.font = "bold 126px Georgia, serif";
    ctx.fillText(spec.digit, 256, 344);

    ctx.strokeStyle = dimChalk;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.ellipse(256, 342, 62, 66, -0.08, 0, Math.PI * 2);
    ctx.stroke();

    // Small chalk label beneath
    ctx.fillStyle = dimChalk;
    ctx.font = "600 22px Georgia, serif";
    ctx.fillText(spec.caption, 256, 434);

    tex.update();
  }
}
