import { TurnedWork } from "@/shared/TurnedWork";
import type { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Area } from "@/core/areaLoader";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import { JossBundle, jossMaterial } from "@/shared/JossSticks";
import { seededRandom } from "@/audio/synth";
import { OFFERINGS, type Offering } from "../data/betel";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";

type Prop = Offering | "betel_tray";

/** Canonical, life-size photorealistic Khmer offering props with real PBR normal maps. */
export class OfferingModels {
  readonly pickupIds = new Set<string>();
  private readonly wood: PBRMaterial;
  private readonly rim: PBRMaterial;
  private readonly leaves: PBRMaterial;
  private readonly husk: PBRMaterial;
  private readonly cut: PBRMaterial;
  private readonly brass: PBRMaterial;
  private readonly lime: PBRMaterial;
  private readonly wax: PBRMaterial;
  private readonly wick: PBRMaterial;
  private readonly collar: PBRMaterial;
  private serial = 0;

  constructor(private readonly scene: Scene) {
    this.wood = this.pbrTex("lacquer", "al_tray_bc", "al_tray_n", {
      albedoHex: "#e6dcd6",
      roughness: 0.46,
      metallic: 0.02,
      clearCoat: 0.3,
      bumpLevel: 0.7,
    });
    this.rim = this.pbrTex("gilt_lacquer_rim", "prop_antique_brass_bc", "prop_antique_brass_n", {
      albedoHex: "#dfc68b",
      roughness: 0.36,
      metallic: 0.82,
      bumpLevel: 0.85,
      scale: 2.2,
    });
    this.rim.emissiveColor = new Color3(0.08, 0.06, 0.02);
    this.leaves = this.pbrTex("betel_leaf", "prop_betel_leaf_bc", "prop_betel_leaf_n", {
      albedoHex: "#d4e0c8",
      roughness: 0.4,
      metallic: 0.01,
      clearCoat: 0.3,
      bumpLevel: 1.25,
      clamp: true,
      doubleSided: true,
    });
    this.leaves.emissiveColor = new Color3(0.045, 0.07, 0.03);
    this.husk = this.pbrTex("areca_husk", "weathered_terracotta_bc", "weathered_terracotta_n", {
      albedoHex: "#96653d",
      roughness: 0.8,
      metallic: 0.0,
      bumpLevel: 1.15,
      scale: 2.4,
    });
    this.husk.emissiveColor = new Color3(0.05, 0.032, 0.016);
    this.cut = this.material("areca_cut", "#ffffff", 0.82);
    this.cut.emissiveColor = new Color3(0.08, 0.065, 0.042);
    this.brass = this.pbrTex("lime_brass", "prop_antique_brass_bc", "prop_antique_brass_n", {
      albedoHex: "#e5cf99",
      roughness: 0.32,
      metallic: 0.86,
      bumpLevel: 1.0,
      scale: 1.8,
    });
    this.brass.emissiveColor = new Color3(0.09, 0.068, 0.022);
    this.lime = this.pbrTex("lime_paste", "hearth_ash_bc", "hearth_ash_n", {
      albedoHex: "#ede4d0",
      roughness: 0.9,
      metallic: 0.0,
      bumpLevel: 0.85,
      scale: 3.0,
    });
    this.lime.emissiveColor = new Color3(0.085, 0.078, 0.064);
    this.wax = this.pbrTex("candle_wax", "aged_cotton_linen_bc", "paper_fiber_n", {
      albedoHex: "#e0be7c",
      roughness: 0.56,
      metallic: 0.0,
      clearCoat: 0.18,
      bumpLevel: 0.45,
      scale: 2.0,
    });
    this.wax.emissiveColor = new Color3(0.09, 0.07, 0.03);
    this.wick = this.material("unlit_wick", "#221a14", 0.96);
    this.collar = this.pbrTex("incense_collar", "incense_collar_khmer_bc", "paper_fiber_n", {
      albedoHex: "#e8dac0",
      roughness: 0.8,
      metallic: 0.04,
      bumpLevel: 0.5,
      clamp: true,
    });
    this.collar.emissiveColor = new Color3(0.08, 0.045, 0.02);
    this.paintCut();
  }

  /** Replace only the placeholder render children; keep Blender's interaction anchors and flags. */
  replacePickups(area: Area): void {
    const offsets: Record<Prop, number> = {
      betel_tray: -0.05,
      betel: -0.05,
      areca: -0.05,
      lime: -0.06,
      candle: -0.02,
      incense: -0.018,
    };
    // Hero-prop readability scaling so small offerings stand out clearly in candlelit dark rooms
    // while keeping the lacquer tray true to its 40 cm stand geometry.
    const pickupScale: Record<Prop, number> = {
      betel_tray: 1.04,
      betel: 1.55,
      areca: 1.72,
      lime: 1.72,
      candle: 1.62,
      incense: 1.48,
    };
    // Generous invisible pickup volumes keep every offering effortless to target with E
    // without drawing box outlines (Interaction excludes visibility === 0 from hints).
    const hitVolumes: Record<Prop, [number, number, number]> = {
      betel_tray: [0.52, 0.22, 0.52],
      betel: [0.36, 0.26, 0.36],
      areca: [0.36, 0.26, 0.36],
      lime: [0.34, 0.28, 0.34],
      candle: [0.34, 0.28, 0.34],
      incense: [0.36, 0.26, 0.36],
    };
    for (const marker of area.level.interactables) {
      const prop = marker.extras.item as Prop | undefined;
      if (!prop || !(prop === "betel_tray" || OFFERINGS.includes(prop))) continue;
      this.pickupIds.add(marker.name);
      for (const mesh of marker.node.getChildMeshes(false)) mesh.setEnabled(false);
      const model = this.make(prop);
      model.parent = marker.node;
      model.position.y = offsets[prop];
      const sc = pickupScale[prop];
      model.scaling.setAll(sc);
      // The marker stands where the altar's rice bowl is: the bundle lies before it.
      if (prop === "incense") {
        model.position.z = 0.092;
        model.rotation.y = 0.12;
      }
      const [w, h, d] = hitVolumes[prop];
      const hit = CreateBox(
        `${marker.name}_pickup_hit`,
        { width: w / sc, height: h / sc, depth: d / sc },
        this.scene,
      );
      hit.position.y = h / (2 * sc);
      hit.visibility = 0;
      hit.isPickable = true;
      hit.parent = model;
      area.container.meshes.push(...model.getChildMeshes<Mesh>());
      area.container.transformNodes.push(model);
    }
  }

  make(prop: Prop): TransformNode {
    const root = new TransformNode(`offering_${prop}_${this.serial++}`, this.scene);
    if (prop === "betel_tray") this.tray(root);
    if (prop === "betel") this.betel(root);
    if (prop === "areca") this.areca(root);
    if (prop === "lime") this.limePot(root);
    if (prop === "candle") this.candle(root);
    if (prop === "incense") this.sticks(root);
    mergeRigidHierarchy(root);
    return root;
  }

  private material(name: string, hex: string, roughness: number, metallic = 0): PBRMaterial {
    const material = new PBRMaterial(`M_offering_${name}`, this.scene);
    material.albedoColor = Color3.FromHexString(hex).toLinearSpace();
    material.roughness = roughness;
    material.metallic = metallic;
    material.maxSimultaneousLights = 8;
    return material;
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

  private lathe(
    root: TransformNode,
    name: string,
    profile: [number, number][],
    material: PBRMaterial,
    segments = 28,
  ): Mesh {
    const mesh = CreateLathe(
      `${root.name}_${name}`,
      {
        shape: profile.map(([r, y]) => new Vector3(r, y, 0)),
        tessellation: segments,
        closed: true,
      },
      this.scene,
    );
    mesh.material = material;
    mesh.parent = root;
    return mesh;
  }

  private tray(root: TransformNode): void {
    // Traditional Cambodian turned dark-vermilion & black tree-sap lacquer offering tray (`ជើងពាន`)
    const tray = new TurnedWork(true).lathe(
      [
        [0, 0],
        [0.132, 0],
        [0.148, 0.005],
        [0.152, 0.009],
        [0.182, 0.014],
        [0.198, 0.026],
        [0.203, 0.032],
        [0.203, 0.036],
        [0.198, 0.038],
        [0.192, 0.034],
        [0.183, 0.026],
        [0.15, 0.019],
        [0, 0.018],
      ],
      Vector3.Zero(),
      { segments: 72, flat: 0.42 },
    );
    const turned = tray.build(`${root.name}_turned_tray`, this.scene);
    turned.material = this.wood;
    turned.parent = root;
    // Tarnished antique gold-brass inlaid rim fillets catching warm altar candle light
    for (const [r, y, thick] of [
      [0.199, 0.0365, 0.0032],
      [0.183, 0.0265, 0.0022],
      [0.146, 0.0195, 0.002],
    ]) {
      const fillet = CreateTorus(
        `${root.name}_rim_${r}`,
        { diameter: r * 2, thickness: thick, tessellation: 72 },
        this.scene,
      );
      fillet.position.y = y;
      fillet.material = this.rim;
      fillet.parent = root;
    }
  }

  private betel(root: TransformNode): void {
    // Fan of 4 sculpted heart-shaped Cambodian Piper betle leaves with realistic vein relief
    for (let k = 0; k < 4; k++) {
      const mesh = new Mesh(`${root.name}_leaf_${k}`, this.scene);
      const positions: number[] = [];
      const indices: number[] = [];
      const uvs: number[] = [];
      const rows = 20;
      const columns = 12;
      for (let row = 0; row <= rows; row++)
        for (let col = 0; col <= columns; col++) {
          const t = row / rows;
          const s = (col / columns) * 2 - 1;
          const half = 0.038 * Math.sin(Math.PI * t) ** 0.65 * (1 - 0.62 * t);
          positions.push(
            s * half,
            0.0015 + 0.0022 * (1 - Math.abs(s)) + 0.003 * s * s * Math.sin(Math.PI * t),
            (t - 0.45) * 0.092,
          );
          uvs.push(col / columns, t);
          if (row < rows && col < columns) {
            const a = row * (columns + 1) + col;
            const b = a + columns + 1;
            indices.push(a, a + 1, b, a + 1, b + 1, b);
          }
        }
      const data = new VertexData();
      data.positions = positions;
      data.indices = indices;
      data.uvs = uvs;
      data.normals = [];
      VertexData.ComputeNormals(positions, indices, data.normals);
      data.applyToMesh(mesh);
      mesh.material = this.leaves;
      mesh.parent = root;
      mesh.rotation.y = (k - 1.5) * 0.3;
      mesh.position.set((k - 1.5) * 0.005, k * 0.0014, (k - 1.5) * 0.002);
      const stem = CreateTube(
        `${root.name}_leaf_stem_${k}`,
        {
          path: [new Vector3(0, 0.002, -0.041), new Vector3(0.002, 0.001, -0.052)],
          radius: 0.0008,
          tessellation: 6,
        },
        this.scene,
      );
      stem.parent = mesh;
      stem.material = this.leaves;
    }
  }

  private areca(root: TransformNode): void {
    // Two fibrous dried whole areca nuts + 3 marbled cross-cut slices (`ស្លា`)
    for (let k = 0; k < 2; k++) {
      const nut = CreateSphere(
        `${root.name}_whole_${k}`,
        { diameter: 0.03, segments: 18 },
        this.scene,
      );
      nut.scaling.set(0.92, 1.18, 0.88);
      nut.position.set(-0.014 + k * 0.028, 0.017, 0.01);
      nut.rotation.set(0.15, k * 0.9, -0.1);
      nut.material = this.husk;
      nut.parent = root;
    }
    for (let k = 0; k < 3; k++) {
      const slice = this.lathe(
        root,
        `slice_${k}`,
        [
          [0, 0],
          [0.0125, 0],
          [0.0148, 0.0018],
          [0.0138, 0.0044],
          [0, 0.0044],
        ],
        this.husk,
        22,
      );
      slice.position.set(-0.018 + k * 0.018, k * 0.0022, -0.016);
      slice.rotation.z = (k - 1) * 0.12;
      const face = CreateDisc(
        `${root.name}_marbled_cut_${k}`,
        { radius: 0.0132, tessellation: 22 },
        this.scene,
      );
      face.rotation.x = Math.PI / 2;
      face.position.y = 0.0046;
      face.parent = slice;
      face.material = this.cut;
    }
  }

  private limePot(root: TransformNode): void {
    // Traditional hammered antique Khmer brass slaked-lime container (`ប្រអប់កំបោរ`) + brass spatula
    this.lathe(
      root,
      "brass_pot",
      [
        [0, 0],
        [0.016, 0],
        [0.023, 0.005],
        [0.027, 0.015],
        [0.025, 0.029],
        [0.023, 0.037],
        [0.02, 0.038],
        [0.018, 0.033],
        [0.018, 0.01],
        [0, 0.006],
      ],
      this.brass,
      28,
    );
    // Decorative chased belly ring on the lime pot
    const band = CreateTorus(
      `${root.name}_pot_band`,
      { diameter: 0.053, thickness: 0.0022, tessellation: 24 },
      this.scene,
    );
    band.position.y = 0.017;
    band.material = this.brass;
    band.parent = root;

    this.lathe(
      root,
      "chalky_lime",
      [
        [0, 0.029],
        [0.0175, 0.03],
        [0.0185, 0.033],
        [0.016, 0.0315],
        [0.01, 0.033],
        [0, 0.032],
      ],
      this.lime,
      20,
    );
    // Tiny antique brass lime spatula resting across the pot rim
    const spat = CreateTube(
      `${root.name}_lime_spatula`,
      {
        path: [
          new Vector3(-0.022, 0.039, 0.004),
          new Vector3(0.0, 0.036, 0.002),
          new Vector3(0.026, 0.043, -0.003),
        ],
        radius: 0.0014,
        tessellation: 8,
        cap: Mesh.CAP_ALL,
      },
      this.scene,
    );
    spat.material = this.brass;
    spat.parent = root;

    const lid = this.lathe(
      root,
      "lid",
      [
        [0, 0],
        [0.02, 0],
        [0.023, 0.0015],
        [0.023, 0.0035],
        [0.019, 0.0055],
        [0.006, 0.008],
        [0.0045, 0.0115],
        [0, 0.0125],
      ],
      this.brass,
      24,
    );
    lid.position.set(0.029, 0.012, 0.004);
    lid.rotation.z = -0.9;
  }

  private candle(root: TransformNode): void {
    // Antique brass saucer + hand-rolled Cambodian beeswax taper (`ទៀនឃ្មុំ`) + melted wax tears
    this.lathe(
      root,
      "saucer",
      [
        [0, 0],
        [0.019, 0],
        [0.024, 0.0035],
        [0.025, 0.007],
        [0.0225, 0.008],
        [0.017, 0.0038],
        [0, 0.0032],
      ],
      this.brass,
      24,
    );
    this.lathe(
      root,
      "wax",
      [
        [0, 0.0032],
        [0.0095, 0.0032],
        [0.0092, 0.022],
        [0.0086, 0.05],
        [0.0082, 0.074],
        [0.006, 0.075],
        [0.0032, 0.071],
        [0, 0.071],
      ],
      this.wax,
      22,
    );
    for (let k = 0; k < 4; k++) {
      const a = k * 1.7;
      const drip = CreateTube(
        `${root.name}_wax_drip_${k}`,
        {
          path: [
            new Vector3(Math.cos(a) * 0.008, 0.072, Math.sin(a) * 0.008),
            new Vector3(Math.cos(a) * 0.0094, 0.06, Math.sin(a) * 0.0094),
            new Vector3(Math.cos(a) * 0.009, 0.041 + k * 0.005, Math.sin(a) * 0.009),
          ],
          radius: 0.0012,
          tessellation: 6,
          cap: Mesh.CAP_ALL,
        },
        this.scene,
      );
      drip.parent = root;
      drip.material = this.wax;
    }
    const wick = CreateTube(
      `${root.name}_wick`,
      {
        path: [new Vector3(0, 0.071, 0), new Vector3(0.0012, 0.079, 0.0012)],
        radius: 0.0007,
        tessellation: 6,
      },
      this.scene,
    );
    wick.material = this.wick;
    wick.parent = root;
  }

  private sticks(root: TransformNode): void {
    // A bundle of sandalwood Khmer incense sticks bound with a tiny traditional red-and-gold Khmer paper collar
    const bundle = new JossBundle(77);
    const random = seededRandom(78);
    // Five side by side and four lying in the hollows between them.
    for (const [row, count] of [5, 4].entries())
      for (let k = 0; k < count; k++)
        bundle.add({
          foot: new Vector3(
            -0.075 + (random() - 0.5) * 0.006,
            0.0015 + row * 0.0026,
            (k - (count - 1) / 2) * 0.003,
          ),
          way: new Vector3(1, 0, (random() - 0.5) * 0.02).normalize(),
          stem: 0.03,
          coat: 0.108,
          state: "fresh",
          radius: 0.0015,
        });
    bundle.mesh(`${root.name}_sticks`, this.scene, jossMaterial(this.scene)).parent = root;
    // Red-and-gold printed `ធូបក្រអូប · PHNOM PENH` paper collar wrap around the bundle
    const wrap = CreateCylinder(
      `${root.name}_incense_collar`,
      { diameter: 0.011, height: 0.024, tessellation: 14 },
      this.scene,
    );
    wrap.rotation.z = Math.PI / 2;
    wrap.scaling.set(0.62, 1.0, 1.45);
    wrap.position.set(-0.012, 0.0029, 0);
    wrap.material = this.collar;
    wrap.parent = root;
  }

  private paintCut(): void {
    const texture = new DynamicTexture("T_offering_areca_cut", 256, this.scene, true);
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
    ctx.fillStyle = "#b89668";
    ctx.fillRect(0, 0, 256, 256);
    const rand = seededRandom(410);
    for (let k = 0; k < 240; k++) {
      const angle = rand() * Math.PI * 2;
      const r = rand() * 124;
      const x = 128 + Math.cos(angle) * r;
      const y = 128 + Math.sin(angle) * r;
      ctx.strokeStyle = rand() > 0.45 ? "rgba(74,36,18,0.72)" : "rgba(226,204,164,0.72)";
      ctx.lineWidth = 1 + rand() * 3.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(x + (rand() - 0.5) * 24, y + 12, x + (rand() - 0.5) * 17, y + 26);
      ctx.stroke();
    }
    texture.update();
    this.cut.albedoTexture = texture;
  }
}
