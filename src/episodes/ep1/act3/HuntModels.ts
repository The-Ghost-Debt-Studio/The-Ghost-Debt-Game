import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { Area } from "@/core/areaLoader";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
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
import { buildKhmerJar, JAR_WARES } from "@/shared/KhmerJars";
import { BARN_ARENA, HOUSE_ARENA, JARS } from "../data/hunt";
import { LID_REST_OUT, LID_SEATED, LID_SECONDS, lidDirection, lidPose } from "./jarLid";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { gutter } from "@/shared/motion/flicker";
import { Preay } from "../entities/Preay";
import { seize } from "../entities/seize";
import { createLabelSleeve } from "../prologue/StudioKhmerProps";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";

export interface SearchJar {
  id: string;
  root: TransformNode;
  lid: TransformNode;
  contents: TransformNode;
  opening: number;
  /** Level direction the lid comes off in. */
  away: Vector3;
  /** The ground under the resting lid, over the jar's foot. */
  ground: number;
}

/**
 * An old krama pushed down into a jar: flat in the middle, where things lie on it, gathered
 * in folds to the wall and tucked down out of sight there. 0.25 m to the wall at that height.
 */
function rumpledCloth(name: string, radius: number, seed: number, scene: Scene): Mesh {
  const rings = 26;
  const spokes = 120;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  // A fold is a sharp crest between soft hollows.
  const crest = (x: number) => 1 - Math.abs(Math.sin(x)) ** 0.7;
  for (let i = 0; i <= rings; i++)
    for (let k = 0; k <= spokes; k++) {
      const t = i / rings;
      const a = (k / spokes) * Math.PI * 2;
      const gather = Math.max(0, Math.min(1, (t - 0.34) / 0.5));
      const swirl = a + Math.sin(a * 2 + seed) * 0.3 + t * 0.35;
      const fold =
        crest(swirl * 4.5 + seed * 1.7) * 0.62 + crest(swirl * 7 - seed * 2.3 + t) * 0.38;
      const tuck = Math.max(0, (t - 0.9) / 0.1);
      const y = gather ** 1.6 * 0.02 + fold * gather * 0.026 - tuck * tuck * 0.06;
      positions.push(Math.cos(a) * t * radius, y, Math.sin(a) * t * radius);
      // The folds take up cloth, so the checks run closer together towards the wall.
      const pull = t * (1 + gather * 0.14);
      uvs.push(0.5 + Math.cos(a) * pull * 0.5, 0.5 + Math.sin(a) * pull * 0.5);
      const light = (1 - gather * 0.62 * (1 - fold)) * (1 - 0.35 * t * t) * (1 - tuck * 0.7);
      colors.push(light, light, light, 1);
    }
  const row = spokes + 1;
  for (let i = 0; i < rings; i++)
    for (let k = 0; k < spokes; k++) {
      const a = i * row + k;
      indices.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
    }
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const data = new VertexData();
  Object.assign(data, { positions, indices, normals, uvs, colors });
  const mesh = new Mesh(name, scene);
  data.applyToMesh(mesh);
  return mesh;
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
  /** The krama stuffed into each jar, under what is hidden there. */
  readonly krama: PBRMaterial;
  private readonly rope: PBRMaterial;
  private preview: TransformNode | null = null;
  private previewPieces: TransformNode[] = [];
  private previewLight: PointLight | null = null;
  private chaseLight!: PointLight;
  private letGo: (() => void) | null = null;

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
    this.krama = this.pbrTex("jar_krama", "krama_check_red", "aged_cotton_linen_n", {
      albedoHex: "#a3988a",
      roughness: 0.97,
      metallic: 0.0,
      bumpLevel: 1.2,
      scale: 1.7,
    });
    this.rope = this.pbrTex("jar_cord", "hemp_rope_bc", "hemp_rope_n", {
      albedoHex: "#8a765a",
      roughness: 0.95,
      metallic: 0.0,
      bumpLevel: 1.2,
      scale: 2.5,
    });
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
      const body = buildKhmerJar(scene, `${spec.id}_hollow_jar`, {
        height: 0.86,
        radius: 0.35,
        ware: JAR_WARES[index % JAR_WARES.length],
        seed: index + 1,
        segments: 56,
      });
      this.finish(body, root, [0, 0, 0], body.material as PBRMaterial);

      // Damp aged hardwood jar lid with forged iron batten nails & braided rattan lift loop
      const lid = this.root(`${spec.id}_removable_lid`, new Vector3(0, LID_SEATED, 0), root);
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
      this.finish(
        rumpledCloth(`${spec.id}_cloth_pad`, 0.243, index + 1, scene),
        contents,
        [0, -0.007, 0],
        this.krama,
      );
      if (spec.contents === "key") {
        const piece = this.keyPiece(contents, spec.piece);
        piece.rotation.x = Math.PI / 2;
        piece.rotation.z = index * 0.13;
      } else if (spec.contents === "gate") {
        // Forged blackened iron warded barn gate key on a braided hemp cord loop
        const key = this.root(`${spec.id}_barn_key`, new Vector3(0.05, 0.006, -0.027), contents);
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
          Array.from({ length: 21 }, (_, k): [number, number, number] => {
            const a = (k / 20) * Math.PI * 2;
            const slack = 1 + Math.sin(a * 2 + 0.6) * 0.14;
            const x = -0.136 + Math.cos(a) * 0.036;
            // Up over the folds, which begin about there.
            return [x, 0.004 + Math.max(0, -0.1 - x) * 0.55, Math.sin(a) * 0.027 * slack];
          }),
          0.0032,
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
      const jar: SearchJar = {
        id: spec.id,
        root,
        lid,
        contents,
        opening: 0,
        away: new Vector3(1, 0, 0),
        ground: 0,
      };
      this.jars.push(jar);
      this.aimLid(jar, null);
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
    this.aimLid(
      this.jars.find((j) => j.id === id)!,
      feet,
    );
  }

  private aimLid(jar: SearchJar, feet: Vector3 | null): void {
    const at = jar.root.position;
    const arena = at.y > 0.7 ? BARN_ARENA : HOUSE_ARENA;
    const way = lidDirection(at, feet, arena.obstacles, arena.area);
    jar.away.set(way.x, 0, way.z);
    jar.ground =
      arena === BARN_ARENA
        ? 0
        : this.groundAt(at.x + way.x * LID_REST_OUT, at.z + way.z * LID_REST_OUT) - at.y;
  }

  updateJars(dt: number): void {
    for (const jar of this.jars) {
      const target = Number((jar.lid.metadata as { opened: boolean } | null)?.opened ?? false);
      const step = dt / LID_SECONDS;
      jar.opening += Math.max(-step, Math.min(step, target - jar.opening));
      const { out, up, lean } = lidPose(jar.opening, jar.ground);
      jar.lid.position.set(out * jar.away.x, up, out * jar.away.z);
      jar.lid.rotationQuaternion = Quaternion.RotationAxis(
        Vector3.Cross(Vector3.UpReadOnly, jar.away),
        lean,
      );
    }
  }

  /** Silky zero-recompile C2 dissolve presence (`0` hidden .. `1` solid) + shadow-mist veil. */
  setPresence(amount: number, mistOverride?: number): void {
    this.form.setPresence(amount, mistOverride);
    const active = this.form.isEnabled();
    if (this.roamer.isEnabled() !== active) this.roamer.setEnabled(active);
    if (!active && this.chaseLight) this.chaseLight.intensity = 0;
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
    const dLen = Math.hypot(direction.x, direction.z);
    const fx = dLen > 1e-4 ? direction.x / dLen : 0;
    const fz = dLen > 1e-4 ? direction.z / dLen : 1;
    if (chasing) {
      this.form.setHorror({
        neckTilt: surging ? -0.26 : -0.16,
        hunch: surging ? 0.14 : 0.08,
        twitch: surging ? 0.42 : 0.16,
      });
      if (eye) this.form.watch(eye);
      this.chaseLight.position.set(feet.x + fx * 1.15, feet.y + 1.55, feet.z + fz * 1.15);
      const goal = visibility * (surging ? 2.6 : 1.5) * (0.75 + 0.25 * gutter(seconds, 5));
      this.chaseLight.intensity += (goal - this.chaseLight.intensity) * (1 - Math.exp(-7 * dt));
    } else {
      // Keep a subtle eerie moonlight silhouette light while patrolling/investigating under the
      // stilt house so she remains physically visible even with Sora's lamp extinguished.
      this.form.setHorror({ neckTilt: 0, hunch: 0.04, twitch: 0 });
      this.form.watch(null);
      this.chaseLight.position.set(feet.x + fx * 0.85, feet.y + 1.55, feet.z + fz * 0.85);
      const patrolGoal = visibility * 0.82;
      this.chaseLight.intensity +=
        (patrolGoal - this.chaseLight.intensity) * (1 - Math.exp(-5 * dt));
    }
    this.form.follow(dt, feet, direction, false);
    this.setPresence(visibility);
  }

  /** Pre-warms both solid and fading dissolve pipelines during scene warmup without leaving stale state. */
  prepareWarm(): () => void {
    const pos = this.roamer.position.clone();
    const rot = this.roamer.rotation.clone();
    const wasEnabled = this.roamer.isEnabled();
    this.roamer.position.set(2.6, this.groundAt(2.6, -26.5), -26.5);
    this.roamer.rotation.set(0, 0, 0);
    this.roamer.setEnabled(true);
    this.form.place(Vector3.Zero(), 0);
    this.form.setWarmMode("solid");
    let frame = 0;
    const obs = this.scene.onBeforeRenderObservable.add(() => {
      this.form.setWarmMode(Math.floor(frame++ / 3) % 2 ? "solid" : "fading");
    });
    return () => {
      this.scene.onBeforeRenderObservable.remove(obs);
      this.roamer.position.copyFrom(pos);
      this.roamer.rotation.copyFrom(rot);
      if (wasEnabled) {
        this.form.setWarmMode("solid");
        this.roamer.setEnabled(true);
      } else {
        this.form.setWarmMode("hidden");
        this.roamer.setEnabled(false);
        this.chaseLight.intensity = 0;
      }
    };
  }

  /** She has Sora (entities/seize.ts), until `unlight`. */
  confront(eye: Vector3, forward: Vector3, distance: number): void {
    this.letGo?.();
    const seizer = { root: this.roamer, form: this.form, light: this.chaseLight };
    this.letGo = seize(this.scene, seizer, eye, forward, distance);
  }

  unlight(): void {
    this.letGo?.();
    this.letGo = null;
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
    const thread = this.pbrTex("linen_stitch", "prop_cotton_skein_bc", "prop_cotton_skein_n", {
      albedoHex: "#b4a480",
      roughness: 0.94,
      metallic: 0,
      bumpLevel: 0.9,
      scale: 3,
    });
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
    this.chaseLight.renderPriority = 10;
    this.chaseLight.shadowEnabled = false;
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
