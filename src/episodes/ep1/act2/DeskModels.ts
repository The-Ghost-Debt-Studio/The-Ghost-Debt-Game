import type { Scene } from "@babylonjs/core/scene";
import type { Area } from "@/core/areaLoader";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Axis, Space } from "@babylonjs/core/Maths/math.axis";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Ray } from "@babylonjs/core/Culling/ray";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import { seededRandom } from "@/audio/synth";
import { HALL, inHall } from "../data/funeral";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";

/** The house's floor over the funeral (tools/areas/stilt_house.py FLOOR). */
const HOUSE_FLOOR = 2.5;

/** Beside the gramophone, clear of both the study's doorways (Babylon x, z). */
const LISTENING_SEAT = { x: 3.05, z: -26.75 };
/** West of the wardrobe, under the dancer's print. */
const STUDY_SHELVES = { x: 5.3, z: -23.46, books: -0.08 };

/** The protective thread's corners round the coffin (Blender x, y), just outside the four
 * corner incense sticks (interact_incense_0..3) and clear of the stilts at (0, 18), (3, 18). */
const RING: readonly (readonly [number, number])[] = [
  [0.22, 16.8],
  [2.78, 16.8],
  [2.78, 18.6],
  [0.22, 18.6],
];
/** Knee high, as the monks' thread (m over the mats). */
const THREAD_HEIGHT = 0.8;

function centreOnFloor(meshes: readonly AbstractMesh[]): Vector3 {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const mesh of meshes) {
    mesh.computeWorldMatrix(true);
    const box = mesh.getBoundingInfo().boundingBox;
    min.minimizeInPlace(box.minimumWorld);
    max.maximizeInPlace(box.maximumWorld);
  }
  return new Vector3((min.x + max.x) / 2, HOUSE_FLOOR, (min.z + max.z) / 2);
}

/**
 * The key panel sits in the front of the altar cabinet, on the plain board above the
 * offering stand. At the cabinet's foot the tray the player had placed covered it, and
 * it took a dozen tries to aim at.
 */
const KEY_PANEL_RAISE = 0.46;

/** Period props at real scale with Poly Haven PBR maps, Hero 202 ink bottle & aged Khmer Journal B. */
/**
 * The painted shelves make room for Sok's wardrobe beside the desk (WARDROBES, H1). They
 * stood with their back to the room: turned round, his books come with them. Before the
 * village's upgrades, which put real books where the plain ones stand.
 */
export function moveStudyShelves(scene: Scene, meshes: readonly AbstractMesh[]): void {
  const shelves = scene.getTransformNodeByName("study_shelves");
  if (!shelves) return;
  const at = shelves.getAbsolutePosition().clone();
  shelves.rotate(Axis.Y, Math.PI, Space.WORLD);
  shelves.setAbsolutePosition(new Vector3(STUDY_SHELVES.x, at.y, STUDY_SHELVES.z));
  shelves.computeWorldMatrix(true);
  for (const mesh of meshes)
    if (mesh.name.startsWith("study_books")) {
      const books = mesh.getAbsolutePosition();
      mesh.setAbsolutePosition(
        books.add(new Vector3(STUDY_SHELVES.x - at.x, 0, STUDY_SHELVES.books)),
      );
      mesh.computeWorldMatrix(true);
    }
}

export class DeskModels {
  readonly compartment: TransformNode;
  readonly panel: TransformNode;
  readonly key: TransformNode;
  readonly recessMeshes: Mesh[] = [];
  readonly desk: TransformNode;
  readonly drawer: TransformNode;
  readonly journal: TransformNode;
  readonly portrait: TransformNode;
  readonly meshes: Mesh[] = [];
  readonly threadMeshes: Mesh[] = [];
  readonly intactThreadMeshes: Mesh[] = [];
  private readonly wood: PBRMaterial;
  private readonly edge: PBRMaterial;
  private readonly leather: PBRMaterial;
  private readonly brass: PBRMaterial;
  private readonly iron: PBRMaterial;
  private readonly eyes: TransformNode[] = [];
  private readonly lids: Mesh[] = [];
  private readonly northThread: AbstractMesh[] = [];
  private threadEnds: [Vector3, Vector3] = [inHall(-1, 0.8, -6), inHall(1, 0.8, -6)];
  private threadFloor = HALL.floor + 0.03;
  private readonly cords: Mesh[] = [];
  private readonly frays: TransformNode[] = [];
  private panelAmount = 0;
  private drawerAmount = 0;
  private eyeAmount = 0;
  private snapTime = 3;
  private broken = false;

  constructor(
    private readonly scene: Scene,
    area: Area,
  ) {
    this.wood = this.pbrTex("teak", "prop_teak_aged_bc", "prop_teak_aged_n", {
      albedoHex: "#b8a690",
      roughness: 0.62,
      metallic: 0.02,
      clearCoat: 0.16,
      bumpLevel: 1.25,
    });
    this.edge = this.pbrTex(
      "rosewood_trim",
      "prop_rosewood_lacquer_bc",
      "prop_rosewood_lacquer_n",
      {
        albedoHex: "#a28a78",
        roughness: 0.52,
        metallic: 0.02,
        clearCoat: 0.24,
        bumpLevel: 1.2,
      },
    );
    this.leather = this.pbrTex("desk_blotter", "prop_leather_ledger_bc", "prop_leather_ledger_n", {
      albedoHex: "#6e4e44",
      roughness: 0.72,
      metallic: 0.03,
      bumpLevel: 1.25,
      scale: 2.0,
    });
    this.brass = this.pbrTex("aged_brass", "prop_antique_brass_bc", "prop_antique_brass_n", {
      albedoHex: "#d6be86",
      roughness: 0.42,
      metallic: 0.82,
      bumpLevel: 1.0,
      scale: 1.8,
    });
    this.iron = this.pbrTex("lock_iron", "prop_dark_iron_bc", "prop_dark_iron_n", {
      albedoHex: "#6a645e",
      roughness: 0.64,
      metallic: 0.74,
      bumpLevel: 1.15,
      scale: 1.8,
    });

    const altar = area.level.interactables.find((m) => m.name === "interact_altar");
    this.compartment = this.root(
      "altar_key_recess",
      altar
        ? new Vector3(altar.position.x, HOUSE_FLOOR + KEY_PANEL_RAISE, altar.position.z)
        : new Vector3(0, 2.5, -21.365),
    );
    this.panel = this.root(
      "altar_hinged_panel",
      new Vector3(-0.235, 0.26, 0.028),
      this.compartment,
    );
    this.key = this.root("sok_desk_key", new Vector3(0, 0.26, 0.034), this.compartment);
    this.buildCompartment();

    const placeholder = area.container.meshes.filter((mesh) =>
      /^sok_desk(?:$|_|\.)/.test(mesh.name),
    );
    const spot = placeholder.length ? centreOnFloor(placeholder) : null;
    for (const mesh of placeholder) mesh.setEnabled(false);
    this.desk = this.root("sok_investigation_desk", spot ?? new Vector3(-5.2, 2.5, -17.1));
    if (spot) this.desk.rotation.y = Math.PI / 2;
    this.drawer = this.root("sok_locking_drawer", Vector3.Zero(), this.desk);
    this.journal = this.root("sok_journal_b", new Vector3(0.01, 0.608, 0.285), this.drawer);
    this.buildDesk();
    this.buildJournal();

    // His armchair is the gramophone's listening seat, across the room from the desk: by
    // the desk it stood in the study's doorway (December 2026).
    const chair = scene.getTransformNodeByName("prop_chinese_armchair");
    if (chair) {
      const at = chair.getAbsolutePosition();
      chair.setAbsolutePosition(new Vector3(LISTENING_SEAT.x, at.y, LISTENING_SEAT.z));
    }

    const photo = area.level.interactables.find((m) => m.name === "interact_portrait");
    if (!photo) throw new Error("[Desk investigation] missing funeral portrait");
    this.portrait = this.root("sok_animated_portrait", photo.position.clone());
    const old = scene.getTransformNodeByName("portrait_sok");
    const authoredFrame = !!old
      ?.getDescendants()
      .some((node) => node.name.startsWith("portrait_floral_surround"));
    if (authoredFrame) {
      photo.node.setEnabled(false);
      // Upgrade the flat salmon-orange authored portrait border (`portrait_floral_surround_wreath`)
      // to carved dark lacquered Cambodian rosewood with subtle sheen!
      for (const m of old?.getChildMeshes(false) ?? []) {
        if (m.name.startsWith("portrait_floral_surround") && m.name.includes("wreath")) {
          m.material = this.edge;
        }
      }
    } else if (old) old.setEnabled(false);
    else photo.node.setEnabled(false);
    this.buildPortrait(authoredFrame);

    const cotton = this.pbrTex("cotton", "prop_cotton_skein_bc", "prop_cotton_skein_n", {
      albedoHex: "#cfc6b0",
      roughness: 0.96,
      metallic: 0.0,
      bumpLevel: 1.0,
      scale: 2.5,
    });
    const importedThread = area.level.interactables.find((m) => m.name === "interact_thread");
    importedThread?.node.getChildMeshes().forEach((mesh) => mesh.setEnabled(false));
    const stake = this.pbrTex("stake", "bamboo_culm_bc", "bamboo_culm_n", {
      albedoHex: "#8c7a5c",
      roughness: 0.86,
      metallic: 0.0,
      bumpLevel: 1.15,
      scale: 1.4,
    });
    const floorAt = (x: number, z: number): number => {
      const ray = new Ray(new Vector3(x, HALL.floor + 0.3, z), Vector3.Down(), 1);
      const hit = scene.pickWithRay(
        ray,
        (m) => m.isVisible && m.isEnabled() && !/thread|flame|candle|incense/.test(m.name),
      );
      return hit?.pickedPoint?.y ?? HALL.floor;
    };
    const ring = RING.map(([bx, by]) => {
      const x = -bx;
      const z = -by;
      const y = floorAt(x, z);
      const post = CreateCylinder(
        `protective_thread_stake_${bx}_${by}`,
        { height: THREAD_HEIGHT + 0.1, diameterTop: 0.016, diameterBottom: 0.024, tessellation: 8 },
        scene,
      );
      post.position.set(x, y + (THREAD_HEIGHT + 0.1) / 2 - 0.02, z);
      post.rotation.set((by - 17.7) * 0.02, 0, (bx - 1.5) * 0.015);
      post.material = stake;
      this.meshes.push(post);
      return new Vector3(x, y + THREAD_HEIGHT, z);
    });
    this.threadFloor = Math.min(...ring.map((p) => p.y)) - THREAD_HEIGHT + 0.012;
    for (let i = 0; i < 4; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % 4];
      const path = Array.from({ length: 33 }, (_, k) => {
        const t = k / 32;
        const point = Vector3.Lerp(a, b, t);
        point.y -= Vector3.Distance(a, b) * 0.03 * Math.sin(t * Math.PI);
        return point;
      });
      const cord = CreateTube(
        `protective_thread_side_${i}`,
        { path, radius: 0.003, tessellation: 8 },
        scene,
      );
      cord.material = cotton;
      this.intactThreadMeshes.push(cord);
      if (i === 2) this.northThread.push(cord);
    }
    this.threadEnds = [ring[3], ring[2]];
    for (const side of [-1, 1]) {
      const cord = CreateTube(
        `broken_thread_${side}`,
        {
          path: this.cordPath(side, 0),
          radius: 0.004,
          tessellation: 8,
          updatable: true,
        },
        scene,
      );
      cord.material = cotton;
      cord.setEnabled(false);
      this.cords.push(cord);
      this.threadMeshes.push(cord);
      const end = this.root(`thread_frayed_end_${side}`, Vector3.Zero());
      this.frays.push(end);
      for (let k = 0; k < 5; k++) {
        const fibre = CreateTube(
          `thread_fibre_${side}_${k}`,
          {
            path: [Vector3.Zero(), new Vector3((k - 2) * 0.004, -0.018 - k * 0.005, k * 0.002)],
            radius: 0.0007,
            tessellation: 4,
          },
          scene,
        );
        fibre.parent = end;
        fibre.material = cotton;
        fibre.isPickable = false;
      }
      end.setEnabled(false);
    }

    mergeRigidHierarchy(this.panel);
    mergeRigidHierarchy(this.key);
    mergeRigidHierarchy(this.compartment, {
      skip: (m) => m.isDescendantOf(this.panel) || m.isDescendantOf(this.key),
    });
    for (const m of this.compartment.getChildMeshes(false)) {
      if (
        m instanceof Mesh &&
        !m.isDisposed() &&
        m.getTotalVertices() > 0 &&
        !m.isDescendantOf(this.panel) &&
        !m.isDescendantOf(this.key)
      ) {
        this.recessMeshes.push(m);
      }
    }
    mergeRigidHierarchy(this.journal);
    mergeRigidHierarchy(this.drawer, { skip: (m) => m.isDescendantOf(this.journal) });
    mergeRigidHierarchy(this.desk, { skip: (m) => m.isDescendantOf(this.drawer) });
    const lidSet = new Set<Mesh>(this.lids);
    mergeRigidHierarchy(this.portrait, {
      skip: (m) => lidSet.has(m) || this.eyes.some((e) => m.isDescendantOf(e)),
    });
    for (const end of this.frays) mergeRigidHierarchy(end);
    const live = new Set<Mesh>(this.meshes.filter((m) => !m.isDisposed()));
    for (const root of [this.compartment, this.desk, this.portrait]) {
      for (const m of root.getChildMeshes(false)) {
        if (m instanceof Mesh && !m.isDisposed()) live.add(m);
      }
    }
    this.meshes.length = 0;
    this.meshes.push(...live);
  }

  get drawerReady(): boolean {
    return this.drawerAmount > 0.98;
  }

  restore(compartment: boolean, drawer: boolean, awake: boolean, broken: boolean): void {
    this.panelAmount = Number(compartment);
    this.drawerAmount = Number(drawer);
    this.eyeAmount = Number(awake);
    this.setBroken(broken, true);
    this.update(0, compartment, drawer, awake);
  }

  update(dt: number, compartment: boolean, drawer: boolean, awake: boolean): void {
    const ease = Math.min(1, dt * 5);
    this.panelAmount += (Number(compartment) - this.panelAmount) * ease;
    this.drawerAmount += (Number(drawer) - this.drawerAmount) * ease;
    this.eyeAmount += (Number(awake) - this.eyeAmount) * Math.min(1, dt * 1.8);
    this.panel.rotation.y = -2.45 * this.panelAmount;
    this.drawer.position.z = this.drawerAmount * 0.43;
    for (let k = 0; k < this.eyes.length; k++) {
      this.eyes[k].scaling.y = 0.08 + this.eyeAmount * 0.92;
      this.lids[k].scaling.y = 0.007 * Math.max(0.02, 1 - this.eyeAmount);
      this.lids[k].position.y = 0.0025 * this.eyeAmount;
    }
    if (this.broken && this.snapTime < 3) {
      this.snapTime = Math.min(3, this.snapTime + dt);
      this.poseThread();
    }
  }

  setBroken(broken: boolean, instant = false): void {
    this.broken = broken;
    this.snapTime = instant ? 3 : 0;
    this.northThread.forEach((mesh) => mesh.setEnabled(!broken));
    this.cords.forEach((mesh) => mesh.setEnabled(broken));
    this.frays.forEach((node) => node.setEnabled(broken));
    if (broken) this.poseThread();
  }

  private poseThread(): void {
    for (const [i, side] of [-1, 1].entries()) {
      const path = this.cordPath(side, Math.min(1, this.snapTime / 1.3));
      CreateTube(this.cords[i].name, { path, instance: this.cords[i] }, this.scene);
      this.frays[i].position.copyFrom(path.at(-1)!);
    }
  }

  private cordPath(side: number, drop: number): Vector3[] {
    const [a, b] = this.threadEnds;
    const from = side < 0 ? a : b;
    const to = side < 0 ? b : a;
    const floor = this.threadFloor;
    return Array.from({ length: 25 }, (_, k) => {
      const t = k / 24;
      const p = Vector3.Lerp(from, to, t * (0.49 - drop * 0.12));
      const sag = 0.04 * Math.sin(t * Math.PI) + drop * (p.y - floor) * t ** 1.5;
      p.y = Math.max(floor, p.y - sag);
      p.x += Math.sin(t * 3) * drop * 0.05 * side;
      return p;
    });
  }

  private root(name: string, at: Vector3, parent?: TransformNode): TransformNode {
    const root = new TransformNode(name, this.scene);
    root.position.copyFrom(at);
    if (parent) root.parent = parent;
    return root;
  }

  private mat(name: string, hex: string, roughness: number, metallic = 0): PBRMaterial {
    const mat = new PBRMaterial(`M_desk_${name}`, this.scene);
    mat.albedoColor = Color3.FromHexString(hex).toLinearSpace();
    mat.roughness = roughness;
    mat.metallic = metallic;
    mat.maxSimultaneousLights = 8;
    return mat;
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
      m.clearCoat.roughness = 0.28;
    }
    return m;
  }

  private finish(mesh: Mesh, root: TransformNode, at: number[], mat: PBRMaterial): Mesh {
    mesh.parent = root;
    mesh.position.set(at[0], at[1], at[2]);
    mesh.material = mat;
    this.meshes.push(mesh);
    return mesh;
  }

  private box(
    root: TransformNode,
    name: string,
    size: number[],
    at: number[],
    mat = this.wood,
  ): Mesh {
    return this.finish(
      CreateBox(name, { width: size[0], height: size[1], depth: size[2] }, this.scene),
      root,
      at,
      mat,
    );
  }

  private uvBox(
    root: TransformNode,
    name: string,
    size: number[],
    at: number[],
    mat = this.wood,
    tile = 0.55,
    rotateGrain = false,
  ): Mesh {
    const m = this.box(root, name, size, at, mat);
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
    mat = this.brass,
  ): Mesh {
    return this.finish(
      CreateCylinder(name, { diameter, height, tessellation: 24 }, this.scene),
      root,
      at,
      mat,
    );
  }

  private ring(root: TransformNode, name: string, diameter: number, at: number[]): Mesh {
    const ring = this.finish(
      CreateTorus(name, { diameter, thickness: 0.0042, tessellation: 32 }, this.scene),
      root,
      at,
      this.brass,
    );
    ring.rotation.x = Math.PI / 2;
    return ring;
  }

  private screw(root: TransformNode, at: number[]): void {
    const head = this.cylinder(root, "slotted_screw", 0.007, 0.002, at);
    head.rotation.x = Math.PI / 2;
    this.box(
      root,
      "screw_slot",
      [0.004, 0.0008, 0.0008],
      [at[0], at[1], at[2] + 0.0013],
      this.iron,
    );
  }

  private buildCompartment(): void {
    // Cut into the altar, so it is the altar's own teak and rosewood (village/HallAltar.ts).
    const wood = this.pbrTex("altar_teak", "al_teak_bc", "al_teak_n", {
      albedoHex: "#dcd2c6",
      roughness: 0.6,
      metallic: 0,
      bumpLevel: 0.2,
    });
    const edge = this.pbrTex("altar_rosewood", "al_rosewood_bc", "al_rosewood_n", {
      albedoHex: "#e6dcd4",
      roughness: 0.5,
      metallic: 0,
      bumpLevel: 0.14,
    });
    this.box(
      this.compartment,
      "key_recess_shadow",
      [0.46, 0.18, 0.004],
      [0, 0.26, 0.0115],
      this.iron,
    );
    for (const x of [-0.245, 0.245])
      this.uvBox(
        this.compartment,
        "altar_recess_stile",
        [0.024, 0.23, 0.055],
        [x, 0.26, 0.012],
        edge,
        0.35,
        true,
      );
    for (const y of [0.15, 0.37])
      this.uvBox(
        this.compartment,
        "altar_recess_rail",
        [0.51, 0.024, 0.055],
        [0, y, 0.012],
        edge,
        0.35,
      );
    this.uvBox(this.panel, "altar_sliding_inset", [0.463, 0.184, 0.025], [0.235, 0, 0], wood, 0.4);
    this.uvBox(this.panel, "altar_raised_panel", [0.39, 0.12, 0.012], [0.235, 0, 0.017], edge, 0.4);
    for (const y of [-0.059, 0.059]) {
      this.box(this.panel, "panel_hinge", [0.033, 0.028, 0.004], [0.012, y, 0.016], this.brass);
      this.screw(this.panel, [0.012, y, 0.019]);
    }
    this.ring(this.panel, "altar_pull_ring", 0.027, [0.418, -0.008, 0.029]);
    this.ring(this.key, "key_bow", 0.045, [-0.052, 0, 0]);
    const shaft = this.cylinder(this.key, "key_hollow_shaft", 0.006, 0.095, [0.007, 0, 0]);
    shaft.rotation.z = Math.PI / 2;
    for (const [x, y] of [
      [0.03, -0.01],
      [0.045, -0.014],
      [0.052, -0.008],
    ])
      this.box(this.key, "key_cut_ward", [0.008, Math.abs(y) * 2, 0.006], [x, y, 0], this.brass);
    this.cylinder(
      this.key,
      "key_hanging_peg",
      0.004,
      0.022,
      [-0.052, 0.018, -0.01],
      this.iron,
    ).rotation.x = Math.PI / 2;
  }

  private buildDesk(): void {
    this.uvBox(this.desk, "desk_top_edge", [1.26, 0.044, 1.05], [0, 0.725, 0], this.edge, 0.55);
    this.uvBox(this.desk, "desk_top_inset", [1.2, 0.018, 0.99], [0, 0.756, 0], this.wood, 0.55);
    // Inlaid weathered oxblood leather writing blotter pad with subtle antique brass corner clips
    this.uvBox(
      this.desk,
      "desk_leather_blotter",
      [0.64, 0.004, 0.44],
      [-0.04, 0.766, 0.16],
      this.leather,
      0.35,
    );
    for (const bx of [-0.35, 0.27]) {
      for (const bz of [-0.05, 0.37]) {
        this.box(
          this.desk,
          "desk_blotter_corner",
          [0.024, 0.0055, 0.024],
          [bx, 0.7665, bz],
          this.brass,
        );
      }
    }

    // Classic rosewood & brass dip pen resting cleanly on the front teak edge in front of the blotter
    // (100% clear of the silk-wrapped palm-leaf scroll, Brylcreem jar, and Hero 202 ink bottle)
    const pen = this.root("desk_dip_pen", new Vector3(0.14, 0.77, 0.34), this.desk);
    pen.rotation.y = 0.08;
    const penBarrel = this.cylinder(pen, "dip_pen_barrel", 0.0085, 0.145, [0, 0, 0], this.edge);
    penBarrel.rotation.z = Math.PI / 2;
    const penNib = this.cylinder(pen, "dip_pen_nib", 0.007, 0.026, [-0.084, 0, 0], this.brass);
    penNib.rotation.z = Math.PI / 2;

    for (const x of [-0.545, 0.545]) {
      for (const z of [-0.43, 0.43]) {
        this.uvBox(
          this.desk,
          "desk_tapered_leg",
          [0.06, 0.61, 0.06],
          [x, 0.33, z],
          this.wood,
          0.45,
          true,
        );
        this.uvBox(
          this.desk,
          "desk_leg_collar",
          [0.075, 0.04, 0.075],
          [x, 0.57, z],
          this.edge,
          0.35,
        );
        this.uvBox(this.desk, "desk_foot", [0.068, 0.055, 0.068], [x, 0.0275, z], this.edge, 0.35);
      }
      this.uvBox(this.desk, "desk_side_apron", [0.04, 0.16, 0.9], [x, 0.63, 0], this.wood, 0.5);
      this.uvBox(
        this.desk,
        "desk_side_stretcher",
        [0.035, 0.04, 0.85],
        [x, 0.23, 0],
        this.wood,
        0.5,
      );
    }
    this.uvBox(
      this.desk,
      "desk_back_apron",
      [1.06, 0.16, 0.028],
      [0, 0.63, -0.44],
      this.wood,
      0.55,
    );
    for (const x of [-0.435, 0.435])
      this.uvBox(
        this.desk,
        "drawer_face_surround",
        [0.18, 0.15, 0.03],
        [x, 0.63, 0.49],
        this.edge,
        0.4,
      );
    for (const x of [-0.335, 0.335])
      this.uvBox(this.desk, "drawer_runner", [0.025, 0.025, 0.87], [x, 0.543, 0], this.wood, 0.5);

    this.uvBox(this.drawer, "drawer_base", [0.64, 0.012, 0.66], [0, 0.565, 0.17], this.wood, 0.5);
    for (const x of [-0.315, 0.315])
      this.uvBox(this.drawer, "drawer_side", [0.018, 0.13, 0.66], [x, 0.623, 0.17], this.wood, 0.5);
    this.uvBox(this.drawer, "drawer_back", [0.62, 0.13, 0.018], [0, 0.623, -0.15], this.wood, 0.5);
    this.uvBox(
      this.drawer,
      "drawer_front_moulding",
      [0.68, 0.15, 0.035],
      [0, 0.633, 0.51],
      this.edge,
      0.45,
    );
    this.uvBox(
      this.drawer,
      "drawer_front_inset",
      [0.614, 0.104, 0.016],
      [0, 0.633, 0.535],
      this.wood,
      0.45,
    );
    for (const x of [-0.3, 0.3])
      for (let k = 0; k < 4; k++)
        this.box(
          this.drawer,
          "drawer_dovetail",
          [0.02, 0.014, 0.004],
          [x, 0.59 + k * 0.024, 0.545],
          this.edge,
        );
    this.box(this.drawer, "lock_escutcheon", [0.034, 0.049, 0.003], [0, 0.642, 0.547], this.brass);
    this.box(this.drawer, "keyhole_stem", [0.004, 0.014, 0.002], [0, 0.639, 0.55], this.iron);
    const hole = this.cylinder(
      this.drawer,
      "keyhole_round",
      0.009,
      0.002,
      [0, 0.648, 0.55],
      this.iron,
    );
    hole.rotation.x = Math.PI / 2;
    for (const x of [-0.18, 0.18]) {
      this.ring(this.drawer, "brass_drop_handle", 0.045, [x, 0.618, 0.56]);
      this.screw(this.drawer, [x, 0.641, 0.553]);
    }
    this.screw(this.drawer, [0, 0.661, 0.551]);
  }

  private buildJournal(): void {
    const paper = this.pbrTex("journal_paper", "aged_cotton_linen_bc", "paper_fiber_n", {
      albedoHex: "#ae9972",
      roughness: 0.95,
      metallic: 0.0,
      bumpLevel: 0.75,
      scale: 1.4,
    });
    const rand = seededRandom(1030);
    for (let k = 0; k < 9; k++) {
      const sheet = this.box(
        this.journal,
        "journal_b_sheet",
        [0.23, 0.001, 0.3],
        [(rand() - 0.5) * 0.008, k * 0.0011, 0],
        paper,
      );
      sheet.rotation.y = (rand() - 0.5) * 0.06;
    }
    const ink = this.pbrTex("journal_b_ink", "sok_journal_b_bc", "paper_fiber_n", {
      albedoHex: "#c8bca6",
      roughness: 0.94,
      metallic: 0.0,
      bumpLevel: 0.85,
      clamp: true,
    });
    const page = CreatePlane(
      "journal_b_written_page",
      { width: 0.226, height: 0.296, sideOrientation: Mesh.DOUBLESIDE },
      this.scene,
    );
    this.finish(page, this.journal, [0, 0.0105, 0], ink);
    page.rotation.x = Math.PI / 2;
    const cordMat = this.pbrTex("journal_bind_cord", "hemp_rope_bc", "hemp_rope_n", {
      albedoHex: "#7c654a",
      roughness: 0.94,
      metallic: 0.0,
      bumpLevel: 1.1,
      scale: 2.5,
    });
    const cord = this.box(
      this.journal,
      "paper_binding",
      [0.0038, 0.014, 0.255],
      [-0.095, 0.007, 0],
      cordMat,
    );
    cord.rotation.y = 0.05;
  }

  private buildPortrait(authoredFrame: boolean): void {
    const photoMat = this.mat("framed_photograph", authoredFrame ? "#b2a996" : "#c8c0ae", 0.72);
    photoMat.albedoTexture = new Texture(
      `${import.meta.env.BASE_URL}assets/ep1/T_ep1_photo_sok_BC.webp`,
      this.scene,
    );
    const photo = CreatePlane(
      "sok_portrait_photograph",
      { width: 0.3, height: 0.4, sideOrientation: Mesh.DOUBLESIDE },
      this.scene,
    );
    const faceDepth = authoredFrame ? 0.002 : 0.015;
    this.finish(photo, this.portrait, [0, 0, faceDepth], photoMat);
    photo.rotation.y = Math.PI;

    // Carved dark rosewood & tarnished gold inner mourning frame + black silk corner ribbon
    const giltTrim = this.brass;
    for (const [w, h, thickness, depth, offset, mat] of [
      [0.365, 0.465, 0.032, 0.022, faceDepth + 0.004, this.edge],
      [0.312, 0.412, 0.009, 0.012, faceDepth + 0.011, giltTrim],
    ] as const) {
      for (const x of [-w / 2, w / 2])
        this.box(
          this.portrait,
          "portrait_carved_stile",
          [thickness, h + thickness, depth],
          [x, 0, offset],
          mat,
        );
      for (const y of [-h / 2, h / 2])
        this.box(
          this.portrait,
          "portrait_carved_rail",
          [w + thickness, thickness, depth],
          [0, y, offset],
          mat,
        );
    }
    // Traditional Cambodian black mourning ribbon draped diagonally across the upper-left corner
    const ribbonMat = this.pbrTex(
      "portrait_mourning_ribbon",
      "aged_cotton_linen_bc",
      "aged_cotton_linen_n",
      {
        albedoHex: "#1c1a18",
        roughness: 0.86,
        metallic: 0.0,
        bumpLevel: 0.9,
        scale: 3,
      },
    );
    const ribbon = this.box(
      this.portrait,
      "portrait_black_ribbon",
      [0.145, 0.024, 0.004],
      [-0.125, 0.178, faceDepth + 0.017],
      ribbonMat,
    );
    ribbon.rotation.z = 0.78;

    // Protective glass pane with realistic clearcoat reflections over the portrait & recessed eyes
    const glassMat = this.mat("portrait_cover_glass", "#cfd6d8", 0.06, 0.04);
    glassMat.alpha = 0.1;
    glassMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    glassMat.clearCoat.isEnabled = true;
    glassMat.clearCoat.intensity = 0.96;
    glassMat.clearCoat.roughness = 0.04;
    const glass = CreatePlane(
      "sok_portrait_glass",
      { width: 0.304, height: 0.404, sideOrientation: Mesh.DOUBLESIDE },
      this.scene,
    );
    this.finish(glass, this.portrait, [0, 0, faceDepth + 0.014], glassMat);
    glass.rotation.y = Math.PI;

    if (!authoredFrame) {
      this.box(
        this.portrait,
        "portrait_backboard",
        [0.385, 0.485, 0.025],
        [0, 0, -0.009],
        this.edge,
      );
      for (const x of [-0.18, 0.18])
        for (const y of [-0.23, 0.23]) {
          this.box(
            this.portrait,
            "portrait_brass_corner",
            [0.035, 0.004, 0.002],
            [x, y, 0.023],
            this.brass,
          );
          this.screw(this.portrait, [x, y, 0.025]);
        }
      const flower = this.mat("dried_jasmine", "#c5bda3", 1);
      const garland: Mesh[] = [];
      for (let k = 0; k < 44; k++) {
        const a = (k / 43) * Math.PI;
        const bead = CreateSphere(
          "portrait_jasmine_floret",
          { diameter: 0.018, segments: 6 },
          this.scene,
        );
        this.finish(
          bead,
          this.portrait,
          [-Math.cos(a) * 0.213, -0.14 + Math.sin(a) * 0.39, 0.042],
          flower,
        );
        bead.scaling.set(1, 0.75, 0.7);
        garland.push(bead);
      }
      const merged = Mesh.MergeMeshes(garland, true, true);
      if (merged) {
        merged.name = "portrait_jasmine_garland";
        merged.setParent(this.portrait, true);
        this.meshes.push(merged);
      }
    }
    // Uncanny sepia-matched sunken photographic eyes behind glass (never bright cartoon ovals!)
    const socket = this.mat("portrait_eye_socket", "#32271e", 0.96);
    const sclera = this.mat("portrait_eyes", "#6d604c", 0.78);
    const iris = this.mat("portrait_iris", "#16110d", 0.14);
    iris.clearCoat.isEnabled = true;
    iris.clearCoat.intensity = 0.85;
    iris.clearCoat.roughness = 0.06;
    const skin = this.mat("portrait_eyelid", "#705d46", 0.96);
    for (const u of [0.451, 0.583]) {
      const eye = this.root(
        "sok_portrait_eye",
        new Vector3((0.5 - u) * 0.3, 0.061, faceDepth + 0.0012),
        this.portrait,
      );
      this.eyes.push(eye);
      const recess = CreateSphere("portrait_eye_shadow", { diameter: 1, segments: 12 }, this.scene);
      this.finish(recess, eye, [0, 0.0006, -0.0003], socket);
      recess.scaling.set(0.0165, 0.0068, 0.0008);
      const white = CreateSphere("portrait_eye_inset", { diameter: 1, segments: 16 }, this.scene);
      this.finish(white, eye, [0, 0, 0.0002], sclera);
      white.scaling.set(0.0138, 0.0048, 0.0011);
      const pupil = CreateSphere("portrait_dark_pupil", { diameter: 1, segments: 12 }, this.scene);
      this.finish(pupil, eye, [0, 0, 0.0012], iris);
      pupil.scaling.set(0.0052, 0.0052, 0.0009);
      const lid = CreateSphere("portrait_closed_lid", { diameter: 1, segments: 16 }, this.scene);
      this.finish(lid, eye, [0, 0, 0.0021], skin);
      lid.scaling.set(0.0156, 0.0062, 0.0009);
      const lidRoot = this.root("portrait_upper_lid", Vector3.Zero(), this.portrait);
      lidRoot.position.copyFrom(eye.position);
      lid.parent = lidRoot;
      this.lids.push(lid);
    }
    this.portrait.rotation.x = authoredFrame ? 0 : -0.12;
  }
}
