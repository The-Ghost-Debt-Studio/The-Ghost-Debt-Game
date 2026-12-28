import type { Scene } from "@babylonjs/core/scene";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { RelicCraft } from "@/shared/RelicCraft";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import { TelephoneCord } from "@/player/TelephoneCord";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";
import type { Vector3 } from "@babylonjs/core/Maths/math.vector";

/** Where a {@link WallTelephone} hangs, and what its parts are called. */
export interface WallTelephoneMount {
  /** Root name; also the prefix of the cord's nodes. */
  name: string;
  position: [number, number, number];
  /** Turn about Y; at 0 the front faces negative X. */
  turn?: number;
  /** Name of the receiver's node, which the story hides while it is in Sora's hand. */
  receiverName?: string;
}

const HALL_MOUNT: WallTelephoneMount = { name: "arrival_phone", position: [2.768, 3.7, -17.2] };

/**
 * Wall-mounted rotary phone: the village house's hall telephone, and the same
 * instrument on the studio wall in Phnom Penh. The front faces along negative X
 * before `turn`.
 */
export class WallTelephone {
  readonly root: TransformNode;
  readonly receiver: TransformNode;
  private readonly receiverCord: TelephoneCord;

  constructor(scene: Scene, mount: WallTelephoneMount = HALL_MOUNT) {
    const c = new RelicCraft(scene);
    const makeTelPbr = (
      name: string,
      bcId: VillageBrandId | null,
      nId: VillageBrandId,
      hex: string,
      roughness: number,
      metallic: number,
      bumpLevel = 1.0,
      scale = 2,
      clearCoat = 0,
    ): PBRMaterial => {
      const m = new PBRMaterial(`M_relic_${name}`, scene);
      if (bcId) {
        const bc = new Texture(
          villageBrandTextureUrl(bcId),
          scene,
          false,
          true,
          Texture.TRILINEAR_SAMPLINGMODE,
        );
        bc.wrapU = Texture.WRAP_ADDRESSMODE;
        bc.wrapV = Texture.WRAP_ADDRESSMODE;
        bc.uScale = scale;
        bc.vScale = scale;
        bc.anisotropicFilteringLevel = 4;
        m.albedoTexture = bc;
      }
      const nt = new Texture(
        villageBrandTextureUrl(nId),
        scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      nt.wrapU = Texture.WRAP_ADDRESSMODE;
      nt.wrapV = Texture.WRAP_ADDRESSMODE;
      nt.uScale = scale;
      nt.vScale = scale;
      nt.level = bumpLevel;
      m.bumpTexture = nt;
      m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
      m.roughness = roughness;
      m.metallic = metallic;
      if (clearCoat > 0) {
        m.clearCoat.isEnabled = true;
        m.clearCoat.intensity = clearCoat;
        m.clearCoat.roughness = 0.24;
      }
      m.maxSimultaneousLights = 8;
      return m;
    };
    const black = makeTelPbr(
      "telephone_bakelite",
      null,
      "prop_dark_iron_n",
      "#221e1a",
      0.28,
      0.04,
      0.32,
      3.5,
      0.35,
    );
    const brass = makeTelPbr(
      "telephone_aged_brass",
      "prop_antique_brass_bc",
      "prop_antique_brass_n",
      "#c8ae74",
      0.4,
      0.82,
      0.95,
      2.2,
    );
    const edge = makeTelPbr(
      "telephone_brass_edges",
      "prop_antique_brass_bc",
      "prop_antique_brass_n",
      "#e0c688",
      0.32,
      0.86,
      0.8,
      2.5,
    );
    const dark = c.mat("telephone_recesses", "#070806", 0.9);
    const cord = makeTelPbr(
      "telephone_braided_cord",
      "hemp_rope_bc",
      "hemp_rope_n",
      "#2b231b",
      0.94,
      0,
      1.3,
      4,
    );
    cord.environmentIntensity = 0.35;
    const wood = makeTelPbr(
      "telephone_mounting_board",
      "al_rosewood_bc",
      "al_rosewood_n",
      "#5c3e2c",
      0.56,
      0.02,
      1.2,
      1.8,
      0.16,
    );
    const numberCard = makeTelPbr(
      "telephone_card",
      "aged_cotton_linen_bc",
      "paper_fiber_n",
      "#cfc09a",
      0.94,
      0,
      0.65,
      1.5,
    );
    this.root = c.root(mount.name, mount.position);
    this.root.rotation.y = mount.turn ?? 0;
    this.housing(c, this.root, "telephone_mounting_board", 0.166, 0.048, 0.46, 0.31, 0.018, wood);
    this.housing(c, this.root, "telephone_case_seam", 0.091, 0.11, 0.39, 0.275, 0.025, dark);
    this.housing(c, this.root, "telephone_bakelite_case", 0.025, 0.105, 0.375, 0.264, 0.03, black);

    const faceCylinder = (
      name: string,
      diameter: number,
      depth: number,
      x: number,
      y: number,
      z: number,
      material: PBRMaterial,
      parent = this.root,
    ) => {
      const mesh = c.cylinder(parent, name, diameter, depth, [x, y, z], material);
      mesh.rotation.z = Math.PI / 2;
      return mesh;
    };
    const faceRing = (
      name: string,
      diameter: number,
      thickness: number,
      x: number,
      y: number,
      z: number,
      material: PBRMaterial,
      parent = this.root,
    ) => {
      const mesh = c.ring(parent, name, diameter, thickness, [x, y, z], material);
      mesh.rotation.z = Math.PI / 2;
      return mesh;
    };
    for (const y of [-0.204, 0.204]) {
      faceCylinder("telephone_mount_screw", 0.013, 0.003, 0.139, y, 0, brass);
      c.box(this.root, "telephone_mount_screw_slot", [0.001, 0.002, 0.009], [0.137, y, 0], dark);
    }
    for (const z of [-0.105, 0.105]) {
      faceCylinder("telephone_case_screw", 0.008, 0.003, -0.031, -0.15, z, edge);
      c.box(
        this.root,
        "telephone_case_screw_slot",
        [0.001, 0.0015, 0.005],
        [-0.033, -0.15, z],
        dark,
      );
    }
    faceCylinder("arrival_phone_dial", 0.229, 0.022, -0.039, -0.025, 0, brass);
    faceRing("telephone_dial_outer_bezel", 0.221, 0.005, -0.052, -0.025, 0, edge);
    faceCylinder("telephone_rotary_wheel", 0.174, 0.008, -0.056, -0.025, 0, black);
    faceRing("telephone_wheel_edge", 0.17, 0.003, -0.061, -0.025, 0, edge);
    faceCylinder("telephone_number_card_rim", 0.072, 0.007, -0.064, -0.025, 0, edge);
    faceCylinder("telephone_number_card", 0.064, 0.003, -0.069, -0.025, 0, numberCard);

    // Cutouts read as deep black wells below raised, worn brass lips.
    for (let k = 0; k < 10; k++) {
      const angle = ((-55 + k * 28) * Math.PI) / 180;
      const y = -0.025 + Math.sin(angle) * 0.065;
      const z = -Math.cos(angle) * 0.065;
      faceCylinder("telephone_finger_well", 0.023, 0.002, -0.061, y, z, dark);
      faceRing("telephone_finger_well_lip", 0.024, 0.002, -0.064, y, z, edge);
    }
    c.tube(
      this.root,
      "telephone_finger_stop",
      [
        [-0.048, -0.124, -0.049],
        [-0.078, -0.113, -0.049],
        [-0.078, -0.103, -0.038],
      ],
      0.004,
      edge,
    );

    const markings = c.mat("telephone_dial_print", "#ffffff", 0.92);
    const texture = c.painted("telephone_dial_print", (ctx) => {
      ctx.clearRect(0, 0, 512, 512);
      ctx.fillStyle = "#e1ce9e";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 31px Georgia, serif";
      for (let k = 0; k < 10; k++) {
        const angle = ((-55 + k * 28) * Math.PI) / 180;
        ctx.fillText(
          String((k + 1) % 10),
          256 + Math.cos(angle) * 206,
          256 - Math.sin(angle) * 206,
        );
      }
      ctx.fillStyle = "#352e23";
      ctx.font = "19px Georgia, serif";
      ctx.fillText("No. 17", 256, 256);
    });
    texture.hasAlpha = true;
    markings.albedoTexture = texture;
    markings.useAlphaFromAlbedoTexture = true;
    const print = CreatePlane("telephone_dial_numbers", { size: 0.23 }, scene);
    c.finish(print, this.root, [-0.073, -0.025, 0], markings);
    print.rotation.y = Math.PI / 2;

    for (const z of [-0.108, 0.108]) {
      c.tube(
        this.root,
        "telephone_cradle_hook",
        [
          [0.008, 0.122, z],
          [-0.075, 0.122, z],
          [-0.088, 0.145, z],
        ],
        0.007,
        brass,
      );
      c.cylinder(this.root, "telephone_switch_plunger", 0.009, 0.025, [-0.055, 0.137, z], edge);
    }
    this.receiver = c.root(mount.receiverName ?? "arrival_receiver", [-0.103, 0.16, 0], this.root);
    c.tube(
      this.receiver,
      "telephone_receiver_handle",
      [
        [0, 0, -0.131],
        [-0.018, 0.023, -0.08],
        [-0.025, 0.03, 0],
        [-0.018, 0.023, 0.08],
        [0, 0, 0.131],
      ],
      0.022,
      black,
    );
    for (const z of [-0.14, 0.14]) {
      c.sphere(this.receiver, "telephone_receiver_bell", [0.081, 0.071, 0.085], [0, 0, z], black);
      faceCylinder("telephone_receiver_cap", 0.076, 0.012, -0.035, 0, z, black, this.receiver);
      faceRing("telephone_receiver_cap_seam", 0.073, 0.002, -0.041, 0, z, brass, this.receiver);
      faceCylinder("telephone_receiver_grille", 0.052, 0.002, -0.043, 0, z, dark, this.receiver);
      for (let k = 0; k < 7; k++) {
        const angle = (k * Math.PI) / 3;
        faceCylinder(
          "telephone_receiver_perforation",
          0.004,
          0.001,
          -0.045,
          k === 6 ? 0 : Math.sin(angle) * 0.016,
          z + (k === 6 ? 0 : Math.cos(angle) * 0.016),
          brass,
          this.receiver,
        );
      }
    }
    faceCylinder("telephone_cord_grommet", 0.023, 0.016, -0.005, -0.149, 0.092, black);
    c.tube(
      this.root,
      "telephone_line_wire",
      [
        [0.148, -0.22, -0.08],
        [0.168, -0.26, -0.08],
        [0.168, -1.2, -0.08],
      ],
      0.0025,
      cord,
    );
    mergeRigidHierarchy(this.receiver);
    mergeRigidHierarchy(this.root, {
      skip: (m) => m.isDescendantOf(this.receiver) || /_cord/.test(m.name),
    });
    // Create cord anchors AFTER merging static parts so terminal/rest stay parented to the wall phone.
    const terminal = c.root(`${mount.name}_cord_terminal`, [-0.005, -0.149, 0.092], this.root);
    const rest = c.root(`${mount.name}_cord_rest`, [0, 0, 0.17], this.receiver);
    this.root.computeWorldMatrix(true);
    this.receiver.computeWorldMatrix(true);
    this.receiverCord = new TelephoneCord(
      scene,
      `${mount.name}_cord`,
      terminal,
      rest,
      cord,
      0.0038,
    );
  }

  updateTelephoneCord(heldEnd: Vector3 | null = null): void {
    this.receiverCord.update(heldEnd);
  }

  private housing(
    c: RelicCraft,
    parent: TransformNode,
    name: string,
    x: number,
    depth: number,
    height: number,
    width: number,
    radius: number,
    material: PBRMaterial,
  ): void {
    const positions: number[] = [],
      indices: number[] = [];
    const rings = [
      [x - depth / 2, 0.006],
      [x - depth / 2 + 0.009, 0],
      [x + depth / 2 - 0.009, 0],
      [x + depth / 2, 0.006],
    ];
    const outline: [number, number][] = [];
    for (let corner = 0; corner < 4; corner++) {
      const angle = (corner * Math.PI) / 2;
      for (let k = 0; k <= 6; k++) {
        const a = angle + (k * Math.PI) / 12;
        outline.push([
          (height / 2 - radius) * (corner < 2 ? 1 : -1) + Math.sin(a) * radius,
          (width / 2 - radius) * (corner === 0 || corner === 3 ? 1 : -1) + Math.cos(a) * radius,
        ]);
      }
    }
    for (const [at, inset] of rings)
      for (const [y, z] of outline)
        positions.push(at, y - Math.sign(y) * inset, z - Math.sign(z) * inset);
    const n = outline.length;
    for (let r = 0; r < rings.length - 1; r++)
      for (let i = 0; i < n; i++) {
        const a = r * n + i,
          b = r * n + ((i + 1) % n);
        indices.push(a, b + n, b, a, a + n, b + n);
      }
    positions.push(rings[0][0], 0, 0, rings.at(-1)![0], 0, 0);
    for (let i = 0; i < n; i++) {
      indices.push(n * 4, i, (i + 1) % n);
      indices.push(n * 4 + 1, n * 3 + ((i + 1) % n), n * 3 + i);
    }
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    const data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    data.normals = normals;
    data.uvs = positions.flatMap((_, i) =>
      i % 3 === 0 ? [positions[i + 2] / width + 0.5, positions[i + 1] / height + 0.5] : [],
    );
    const mesh = new Mesh(name, c.scene);
    data.applyToMesh(mesh);
    c.finish(mesh, parent, [0, 0, 0], material);
  }
}
