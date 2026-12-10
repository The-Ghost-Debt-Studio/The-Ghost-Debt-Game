import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { Area } from "@/core/areaLoader";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import { JARS } from "../data/hunt";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Preay, PREAY_EYE_HEIGHT } from "../entities/Preay";
import { createLabelSleeve } from "../prologue/StudioKhmerProps";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";

export interface SearchJar {
  id: string;
  root: TransformNode;
  lid: TransformNode;
  contents: TransformNode;
  opening: number;
  /** Level direction the lid slides off in. */
  away: Vector3;
}

/** Photorealistic glazed Cambodian Martaban stoneware jars, damp lids, brass key pieces & real-branded oil bottle. */
export class HuntModels {
  readonly jars: SearchJar[] = [];
  readonly roamer: TransformNode;
  readonly meshes: Mesh[] = [];
  private form!: Preay;
  private lastSeconds = 0;
  /** Her heel strikes, for her steps in the dirt. */
  onStep: ((at: Vector3) => void) | null = null;
  private readonly brass: PBRMaterial;
  private readonly iron: PBRMaterial;
  private readonly dark: PBRMaterial;
  private readonly wood: PBRMaterial;
  private readonly rattan: PBRMaterial;
  private readonly cloth: PBRMaterial;
  private readonly rope: PBRMaterial;
  private preview: TransformNode | null = null;
  private previewPieces: TransformNode[] = [];
  private previewLight: PointLight | null = null;
  private chaseLight!: PointLight;

  constructor(
    private readonly scene: Scene,
    area: Area,
    private readonly preay: AssetContainer,
    private readonly groundAt: (x: number, z: number) => number = () => 0,
  ) {
    this.brass = this.pbrTex("aged_cut_brass", "prop_antique_brass_bc", "prop_antique_brass_n", {
      albedoHex: "#d8be84",
      roughness: 0.4,
      metallic: 0.84,
      bumpLevel: 1.05,
      scale: 2.0,
    });
    this.iron = this.pbrTex("barn_key_iron", "prop_dark_iron_bc", "prop_dark_iron_n", {
      albedoHex: "#6e6862",
      roughness: 0.62,
      metallic: 0.76,
      bumpLevel: 1.2,
      scale: 2.0,
    });
    this.dark = this.mat("charcoal", "#141310", 0.96);
    this.wood = this.pbrTex("lid_teak", "gate_aged_hardwood_bc", "gate_aged_hardwood_n", {
      albedoHex: "#8c7a66",
      roughness: 0.86,
      metallic: 0.0,
      bumpLevel: 1.35,
      scale: 1.6,
    });
    this.rattan = this.pbrTex("lid_rattan", "woven_rattan_bc", "woven_rattan_n", {
      albedoHex: "#9e8868",
      roughness: 0.92,
      metallic: 0.0,
      bumpLevel: 1.25,
      scale: 2.6,
    });
    this.cloth = this.pbrTex("worn_cotton", "aged_cotton_linen_bc", "aged_cotton_linen_n", {
      albedoHex: "#8d826c",
      roughness: 0.96,
      metallic: 0.0,
      bumpLevel: 1.1,
      scale: 2.2,
    });
    this.rope = this.pbrTex("jar_cord", "hemp_rope_bc", "hemp_rope_n", {
      albedoHex: "#8a765a",
      roughness: 0.95,
      metallic: 0.0,
      bumpLevel: 1.2,
      scale: 2.5,
    });
    const ceramic = this.pbrTex("jar_glaze", "peang_glaze_bc", "peang_glaze_n", {
      albedoHex: "#b8a898",
      roughness: 0.44,
      metallic: 0.02,
      clearCoat: 0.22,
      bumpLevel: 1.25,
      scale: 1.0,
      doubleSided: true,
    });
    const foot = this.pbrTex(
      "jar_unglazed_foot",
      "weathered_terracotta_bc",
      "weathered_terracotta_n",
      {
        albedoHex: "#9c7c62",
        roughness: 0.94,
        metallic: 0.0,
        bumpLevel: 1.25,
        scale: 1.6,
      },
    );
    const oilGlass = this.mat("caltex_oil_glass", "#361c08", 0.14, 0.04);
    oilGlass.alpha = 0.72;
    oilGlass.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    oilGlass.clearCoat.isEnabled = true;
    oilGlass.clearCoat.intensity = 0.65;
    oilGlass.clearCoat.roughness = 0.12;
    const oilLabel = this.pbrTex(
      "caltex_oil_label",
      "caltex_oil_bottle_label_bc",
      "paper_fiber_n",
      {
        albedoHex: "#d6cab2",
        roughness: 0.86,
        metallic: 0.0,
        bumpLevel: 0.65,
        clamp: true,
      },
    );
    const paperMat = this.pbrTex("jar_journal_paper", "old_document_real", "paper_fiber_n", {
      albedoHex: "#c2b498",
      roughness: 0.94,
      metallic: 0.0,
      bumpLevel: 0.8,
      clamp: true,
    });

    for (const [index, spec] of JARS.entries()) {
      const marker = area.level.interactables.find((m) => m.name === `interact_jar_${spec.id}`);
      if (!marker) throw new Error(`[Under-house] missing jar ${spec.id}`);
      marker.node.setEnabled(false);
      const at = spec.at.clone();
      if (at.y < 0.5) at.y = groundAt(at.x, at.z) - 0.01;
      const root = this.root(`hunt_jar_${spec.id}`, at);
      const profile = [
        [0, 0.025],
        [0.22, 0.025],
        [0.29, 0.1],
        [0.35, 0.32],
        [0.34, 0.56],
        [0.26, 0.74],
        [0.208, 0.82],
        [0.208, 0.855],
        [0.23, 0.86],
        [0.239, 0.842],
        [0.225, 0.812],
        [0.226, 0.78],
        [0.314, 0.55],
        [0.324, 0.32],
        [0.265, 0.12],
        [0.17, 0.085],
        [0, 0.085],
      ];
      const body = CreateLathe(
        `${spec.id}_hollow_jar`,
        {
          shape: profile.map(([r, y]) => new Vector3(r, y, 0)),
          tessellation: 32,
          sideOrientation: Mesh.DOUBLESIDE,
        },
        scene,
      );
      this.finish(body, root, [0, 0, 0], ceramic);
      this.cylinder(root, `${spec.id}_foot_ring`, 0.45, 0.028, [0, 0.025, 0], foot);
      for (const y of [0.72, 0.75, 0.805]) {
        const band = CreateTorus(
          `${spec.id}_thrown_ridge`,
          { diameter: y < 0.8 ? 0.53 : 0.438, thickness: 0.0055, tessellation: 32 },
          scene,
        );
        this.finish(band, root, [0, y, 0], ceramic);
      }
      // Four small sculpted stoneware lug ears on the Martaban jar shoulder
      for (let k = 0; k < 4; k++) {
        const a = (k * Math.PI) / 2 + 0.4;
        const lug = CreateTorus(
          `${spec.id}_shoulder_lug_${k}`,
          { diameter: 0.042, thickness: 0.011, tessellation: 12 },
          scene,
        );
        this.finish(lug, root, [Math.cos(a) * 0.275, 0.71, Math.sin(a) * 0.275], ceramic);
        lug.rotation.set(0, -a, Math.PI / 2);
      }
      for (let k = 0; k < 3; k++)
        this.box(
          root,
          `${spec.id}_potters_stamp`,
          [0.018, 0.005, 0.003],
          [-0.023 + k * 0.022, 0.5, 0.341],
          foot,
        );

      // Damp aged hardwood jar lid with forged iron batten nails & braided rattan lift loop
      const lid = this.root(`${spec.id}_removable_lid`, new Vector3(0, 0.87, 0), root);
      this.cylinder(lid, `${spec.id}_lid_disc`, 0.445, 0.025, [0, 0, 0], this.wood);
      this.cylinder(lid, `${spec.id}_lid_lip`, 0.395, 0.014, [0, -0.018, 0], this.wood);
      for (const x of [-0.095, 0.095]) {
        this.box(lid, `${spec.id}_lid_batten`, [0.018, 0.012, 0.36], [x, 0.017, 0], this.wood);
        for (const z of [-0.13, 0.13]) {
          this.cylinder(lid, `${spec.id}_batten_nail`, 0.009, 0.004, [x, 0.024, z], this.iron);
        }
      }
      this.tube(
        lid,
        `${spec.id}_rattan_lift`,
        [
          [-0.055, 0.02, 0],
          [-0.05, 0.06, 0],
          [0, 0.085, 0],
          [0.05, 0.06, 0],
          [0.055, 0.02, 0],
        ],
        0.0068,
        this.rattan,
      );

      const contents = this.root(`${spec.id}_contents`, new Vector3(0, 0.665, 0), root);
      this.cylinder(contents, `${spec.id}_cloth_pad`, 0.34, 0.012, [0, -0.013, 0], this.cloth);
      if (spec.contents === "key") {
        const piece = this.keyPiece(contents, spec.piece);
        piece.rotation.x = Math.PI / 2;
        piece.rotation.z = index * 0.13;
      } else if (spec.contents === "gate") {
        // Forged blackened iron warded barn gate key on a braided hemp cord loop
        const key = this.root(`${spec.id}_barn_key`, new Vector3(0, 0.006, 0), contents);
        key.rotation.y = 0.5;
        const bow = CreateTorus(
          `${spec.id}_barn_key_bow`,
          { diameter: 0.052, thickness: 0.008, tessellation: 20 },
          scene,
        );
        this.finish(bow, key, [-0.075, 0, 0], this.iron);
        const shank = this.cylinder(key, "barn_key_shank", 0.01, 0.125, [0.01, 0, 0], this.iron);
        shank.rotation.z = Math.PI / 2;
        const collar = this.cylinder(
          key,
          "barn_key_collar",
          0.015,
          0.012,
          [-0.042, 0, 0],
          this.iron,
        );
        collar.rotation.z = Math.PI / 2;
        this.box(key, "barn_key_bit", [0.024, 0.009, 0.032], [0.062, 0, 0.018], this.iron);
        this.box(key, "barn_key_ward_notch", [0.008, 0.01, 0.012], [0.062, 0, 0.026], this.dark);
        this.tube(
          key,
          "barn_key_cord",
          [
            [-0.1, 0.002, 0],
            [-0.13, 0.004, 0.032],
            [-0.162, 0.002, 0.0],
            [-0.13, 0.004, -0.032],
            [-0.1, 0.002, 0],
          ],
          0.0036,
          this.rope,
        );
      } else if (spec.contents === "oil") {
        // Real-branded vintage amber-glass CALTEX Lamp Oil bottle with natural cork stopper
        const bottleMesh = CreateLathe(
          `${spec.id}_oil_bottle`,
          {
            shape: [
              new Vector3(0, 0, 0),
              new Vector3(0.038, 0, 0),
              new Vector3(0.04, 0.012, 0),
              new Vector3(0.04, 0.095, 0),
              new Vector3(0.024, 0.122, 0),
              new Vector3(0.015, 0.138, 0),
              new Vector3(0.016, 0.156, 0),
              new Vector3(0.019, 0.162, 0),
              new Vector3(0.014, 0.164, 0),
              new Vector3(0, 0.164, 0),
            ],
            tessellation: 24,
            closed: true,
          },
          scene,
        );
        this.finish(bottleMesh, contents, [0, -0.005, 0], oilGlass);
        const sleeve = createLabelSleeve(
          `${spec.id}_caltex_oil_sleeve`,
          0.0408,
          0.0408,
          0.064,
          24,
          scene,
        );
        this.finish(sleeve, contents, [0, 0.048, 0], oilLabel);
        this.cylinder(contents, `${spec.id}_bottle_cork`, 0.024, 0.018, [0, 0.165, 0], this.rattan);
      } else {
        // Weathered folded Khmer document stack bound with hemp twine
        for (let k = 0; k < 4; k++) {
          const note = this.box(
            contents,
            "jar_journal_fold",
            [0.145, 0.0024, 0.094],
            [0, k * 0.003, 0],
            paperMat,
          );
          note.rotation.y = 0.12 + (k - 1.5) * 0.018;
        }
        this.box(
          contents,
          "jar_journal_tie",
          [0.009, 0.015, 0.106],
          [0, 0.006, 0],
          this.rope,
        ).rotation.y = 0.12;
      }
      mergeRigidHierarchy(lid);
      mergeRigidHierarchy(contents);
      mergeRigidHierarchy(root, {
        skip: (m) => m.isDescendantOf(lid) || m.isDescendantOf(contents),
      });
      this.jars.push({ id: spec.id, root, lid, contents, opening: 0, away: new Vector3(1, 0, 0) });
    }
    const jarLive = new Set<Mesh>(this.meshes.filter((m) => !m.isDisposed()));
    for (const j of this.jars) {
      for (const m of j.root.getChildMeshes(false)) {
        if (m instanceof Mesh && !m.isDisposed()) jarLive.add(m);
      }
    }
    this.meshes.length = 0;
    this.meshes.push(...jarLive);
    this.roamer = this.root("under_house_roamer", Vector3.Zero());
    this.buildRoamer();
    this.roamer.setEnabled(false);
    area.container.meshes.push(...this.meshes);
  }

  jarState(id: string, opened: boolean, taken: boolean, instant = false): void {
    const jar = this.jars.find((j) => j.id === id)!;
    if (instant) jar.opening = Number(opened);
    jar.contents.setEnabled(opened && !taken);
    jar.lid.metadata = { opened };
  }

  /** The lid comes off on the far side of the jar, never between her and what is inside. */
  slideLidFrom(id: string, feet: Vector3): void {
    const jar = this.jars.find((j) => j.id === id)!;
    const away = new Vector3(jar.root.position.x - feet.x, 0, jar.root.position.z - feet.z);
    if (away.lengthSquared() > 0.01) jar.away = away.normalize();
  }

  updateJars(dt: number): void {
    for (const jar of this.jars) {
      const target = Number((jar.lid.metadata as { opened: boolean } | null)?.opened ?? false);
      jar.opening += (target - jar.opening) * (1 - Math.exp(-dt * 6));
      jar.lid.position.set(
        jar.opening * 0.35 * jar.away.x,
        0.87 + Math.sin((jar.opening * Math.PI) / 2) * 0.15,
        jar.opening * 0.35 * jar.away.z,
      );
      jar.lid.rotationQuaternion = Quaternion.RotationAxis(
        Vector3.Cross(Vector3.UpReadOnly, jar.away),
        jar.opening * 0.85,
      );
    }
  }

  pose(
    at: Vector3,
    direction: Vector3,
    seconds: number,
    visibility: number,
    chasing = false,
    surging = false,
    eye?: Vector3,
  ): void {
    const dt = Math.max(0, Math.min(0.1, seconds - this.lastSeconds));
    this.lastSeconds = seconds;
    const feet = at.y < 0.5 ? new Vector3(at.x, this.groundAt(at.x, at.z), at.z) : at;
    this.roamer.position.copyFrom(feet);
    this.roamer.rotation.y = 0;
    this.roamer.setEnabled(visibility > 0);
    if (chasing) {
      this.form.setHorror({
        neckTilt: surging ? -0.26 : -0.16,
        hunch: surging ? 0.14 : 0.08,
        twitch: surging ? 0.42 : 0.16,
      });
      if (eye) this.form.watch(eye);
      const strobe = surging
        ? 0.65 + 0.35 * Math.sin(seconds * 58)
        : 0.45 + 0.28 * Math.sin(seconds * 28);
      this.chaseLight.position.set(
        feet.x + direction.x * 1.15,
        feet.y + 1.55,
        feet.z + direction.z * 1.15,
      );
      this.chaseLight.intensity = visibility * (surging ? 3.2 : 1.75) * Math.max(0.2, strobe);
    } else {
      this.form.setHorror({ neckTilt: 0, hunch: 0.04, twitch: 0 });
      this.form.watch(null);
      this.chaseLight.intensity = 0;
    }
    this.form.follow(dt, feet, direction, false);
  }

  confront(eye: Vector3, forward: Vector3, distance: number): void {
    const flat = new Vector3(forward.x, 0, forward.z).normalize();
    this.roamer.position.copyFrom(eye.add(flat.scale(distance)));
    this.roamer.position.y = eye.y - PREAY_EYE_HEIGHT;
    this.roamer.rotation.y = 0;
    this.roamer.setEnabled(true);
    this.chaseLight.position.set(eye.x - flat.x * 0.25, eye.y + 0.1, eye.z - flat.z * 0.25);
    this.chaseLight.intensity = 4.2;
    this.form.place(Vector3.Zero(), Math.atan2(-flat.x, -flat.z));
    this.form.setHorror({ neckTilt: -0.26, hunch: 0.1, twitch: 0.5 });
    this.form.watch(eye);
    this.form.standStill(0);
  }

  unlight(): void {
    if (this.chaseLight) this.chaseLight.intensity = 0;
  }

  createPreview(camera: Camera): void {
    this.preview = this.root("satchel_key_workspace", new Vector3(0.22, 0.04, 0.62));
    this.preview.parent = camera;
    this.preview.rotation.z = -0.05;
    const first = this.meshes.length;
    this.box(this.preview, "key_work_cloth", [0.3, 0.19, 0.007], [0, 0, 0.012], this.cloth);
    for (const y of [-0.087, 0.087])
      this.box(this.preview, "cloth_hem", [0.29, 0.003, 0.002], [0, y, 0.006], this.wood);
    this.previewPieces = [0, 1, 2].map((k) => this.keyPiece(this.preview!, k));
    for (const x of [-0.143, 0.143])
      this.box(this.preview, "cloth_side_hem", [0.003, 0.174, 0.002], [x, 0, 0.006], this.cloth);
    const thread = this.mat("linen_stitch", "#ad9c78", 1);
    for (const y of [-0.079, 0.079])
      this.tube(
        this.preview,
        "cloth_running_stitch",
        Array.from({ length: 57 }, (_, i) => [
          -0.135 + i * 0.0048,
          y + (i % 2) * 0.001,
          0.006 - (i % 2) * 0.002,
        ]),
        0.0005,
        thread,
      );
    const meshes = this.meshes.slice(first);
    meshes.forEach((m) => {
      m.renderingGroupId = 1;
      m.isPickable = false;
    });
    for (const light of this.scene.lights) light.excludedMeshes.push(...meshes);
    this.previewLight = new PointLight(
      "key_workspace_light",
      new Vector3(0.1, 0.2, 0.2),
      this.scene,
    );
    this.previewLight.parent = camera;
    this.previewLight.intensity = 0.35;
    this.previewLight.diffuse = new Color3(1, 0.83, 0.62);
    this.previewLight.includedOnlyMeshes = meshes;
    this.preview.setEnabled(false);
  }

  showPreview(visible: boolean, pieces: boolean[], assembled: boolean, blend = 0): void {
    if (!this.preview) return;
    this.preview.setEnabled(visible);
    if (this.previewLight) this.previewLight.setEnabled(visible);
    const separated = [
      new Vector3(-0.025, 0.036, 0),
      new Vector3(0, -0.025, 0),
      new Vector3(0.035, 0.025, 0),
    ];
    this.previewPieces.forEach((root, i) => {
      root.setEnabled(pieces[i] || assembled);
      root.position.copyFrom(separated[i].scale(assembled ? 0 : 1 - blend));
      root.position.z = -0.008;
      root.rotation.z = (i - 1) * 0.18 * (assembled ? 0 : 1 - blend);
    });
  }

  private keyPiece(parent: TransformNode, index: number): TransformNode {
    const root = this.root(`brass_key_piece_${index}`, Vector3.Zero(), parent);
    if (index === 0) {
      const bow = CreateTorus(
        "key_bow_forged_ring",
        { diameter: 0.048, thickness: 0.0065, tessellation: 24 },
        this.scene,
      );
      this.finish(bow, root, [-0.055, 0, 0], this.brass);
      bow.rotation.x = Math.PI / 2;
      const collar = this.cylinder(
        root,
        "key_bow_collar",
        0.014,
        0.009,
        [-0.031, 0, 0],
        this.brass,
      );
      collar.rotation.z = Math.PI / 2;
      this.shaft(root, -0.032, 0.024);
      for (const y of [-0.011, 0.011])
        this.box(
          root,
          "key_bow_engraving",
          [0.012, 0.0012, 0.0012],
          [-0.055, y, -0.0038],
          this.dark,
        );
    } else if (index === 1) {
      this.shaft(root, 0.004, 0.047);
      const ring = this.cylinder(root, "key_mid_ring", 0.012, 0.005, [0.002, 0, 0], this.brass);
      ring.rotation.z = Math.PI / 2;
      for (const x of [-0.006, 0.009])
        this.box(root, "key_shaft_etch", [0.0012, 0.005, 0.0012], [x, 0, -0.004], this.dark);
    } else {
      this.shaft(root, 0.047, 0.039);
      this.box(root, "key_bit_shoulder", [0.033, 0.012, 0.007], [0.048, -0.006, 0], this.brass);
      for (const [x, h] of [
        [0.035, 0.014],
        [0.05, 0.021],
        [0.063, 0.011],
      ])
        this.box(root, "key_cut_tooth", [0.007, h, 0.006], [x, -0.009 - h / 2, 0], this.brass);
    }
    for (const x of index === 0 ? [-0.019] : index === 1 ? [-0.019, 0.027] : [0.027])
      for (let k = 0; k < 3; k++)
        this.box(
          root,
          "key_broken_grain",
          [0.003, 0.0015, 0.002],
          [x + (k % 2) * 0.001, (k - 1) * 0.002, 0],
          this.brass,
        );
    return root;
  }

  private shaft(root: TransformNode, x: number, length: number): void {
    const shaft = this.cylinder(
      root,
      "hollow_brass_key_shaft",
      0.0085,
      length,
      [x, 0, 0],
      this.brass,
    );
    shaft.rotation.z = Math.PI / 2;
  }

  private buildRoamer(): void {
    this.form = new Preay(this.preay, "roamer", 2.6);
    this.form.root.parent = this.roamer;
    this.form.onStep = (at) => this.onStep?.(at);
    this.meshes.push(...(this.form.figure.meshes as Mesh[]));
    this.chaseLight = new PointLight("roamer_chase_key", Vector3.Zero(), this.scene);
    this.chaseLight.diffuse.set(0.68, 0.78, 0.96);
    this.chaseLight.specular.set(0.5, 0.58, 0.72);
    this.chaseLight.range = 6.5;
    this.chaseLight.intensity = 0;
    this.chaseLight.includedOnlyMeshes = this.form.figure.meshes;
  }

  private root(name: string, at: Vector3, parent?: TransformNode): TransformNode {
    const root = new TransformNode(name, this.scene);
    root.position.copyFrom(at);
    if (parent) root.parent = parent;
    return root;
  }

  private mat(name: string, hex: string, roughness: number, metallic = 0): PBRMaterial {
    const m = new PBRMaterial(`M_hunt_${name}`, this.scene);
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
    const m = this.mat(name, opts.albedoHex, opts.roughness, opts.metallic);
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
      m.clearCoat.roughness = 0.34;
    }
    if (opts.doubleSided) {
      m.backFaceCulling = false;
      m.twoSidedLighting = true;
    }
    return m;
  }

  private finish(mesh: Mesh, parent: TransformNode, at: number[], material: PBRMaterial): Mesh {
    mesh.parent = parent;
    mesh.position.set(at[0], at[1], at[2]);
    mesh.material = material;
    this.meshes.push(mesh);
    return mesh;
  }

  private box(
    root: TransformNode,
    name: string,
    size: number[],
    at: number[],
    mat: PBRMaterial,
  ): Mesh {
    return this.finish(
      CreateBox(name, { width: size[0], height: size[1], depth: size[2] }, this.scene),
      root,
      at,
      mat,
    );
  }

  private cylinder(
    root: TransformNode,
    name: string,
    diameter: number,
    height: number,
    at: number[],
    mat: PBRMaterial,
  ): Mesh {
    return this.finish(
      CreateCylinder(name, { diameter, height, tessellation: 20 }, this.scene),
      root,
      at,
      mat,
    );
  }

  private tube(
    root: TransformNode,
    name: string,
    path: number[][],
    radius: number,
    mat: PBRMaterial,
  ): Mesh {
    return this.finish(
      CreateTube(
        name,
        { path: path.map((p) => new Vector3(...p)), radius, tessellation: 10, cap: Mesh.CAP_ALL },
        this.scene,
      ),
      root,
      [0, 0, 0],
      mat,
    );
  }
}
