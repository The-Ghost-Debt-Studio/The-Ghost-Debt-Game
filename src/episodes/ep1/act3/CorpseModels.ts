import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { Area } from "@/core/areaLoader";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { MorphTargetManager } from "@babylonjs/core/Morph/morphTargetManager";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Plane } from "@babylonjs/core/Maths/math.plane";
import { BoundingBox } from "@babylonjs/core/Culling/boundingBox";
import { Frustum } from "@babylonjs/core/Maths/math.frustum";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Ray } from "@babylonjs/core/Culling/ray";
import { extrasOf } from "@/core/levelBuilder";
import { RelicCraft } from "@/shared/RelicCraft";
import { COFFIN, hallAt, inHall } from "../data/funeral";
import { villageBrandTextureUrl } from "../village/VillageBrandLibrary";

/** How far the krama is lifted off the lid it was cut to (m). */
const LIFT = 0.004;

/**
 * The krama was cut to the level's plain lid: it lies just clear of the rosewood one,
 * and its drop hangs in behind the garland instead of through it.
 *
 * Returns what to call as the lid turns about `hinge`: the end behind the coffin goes on
 * hanging straight down there, where the lid would swing it in through the rim.
 */
function layOverLid(cloth: AbstractMesh, hinge: Vector3): (angle: number) => void {
  const points = cloth.getVerticesData(VertexBuffer.PositionKind);
  const normals = cloth.getVerticesData(VertexBuffer.NormalKind);
  if (!points || !normals) return () => undefined;
  const behind: { at: number; point: Vector3; normal: Vector3; over: number }[] = [];
  const world = cloth.computeWorldMatrix(true).clone();
  const back = world.clone().invert();
  const p = new Vector3();
  for (let i = 0; i < points.length; i += 3) {
    Vector3.TransformCoordinatesFromFloatsToRef(points[i], points[i + 1], points[i + 2], world, p);
    const aside = p.z - COFFIN.z;
    // 0 on the hanging ends, 1 from the lid's lip up.
    const over = Math.max(0, Math.min(1, (p.y - 0.87) / 0.05));
    const from = Math.hypot(aside, p.y - 0.55);
    p.z += (aside / from) * LIFT * over - Math.sign(aside) * 0.008 * (1 - over);
    p.y += ((p.y - 0.55) / from) * LIFT * over;
    if (aside < 0 && over < 1)
      behind.push({
        at: i,
        point: p.clone(),
        normal: Vector3.TransformNormal(Vector3.FromArray(normals, i), world),
        over,
      });
    Vector3.TransformCoordinatesToRef(p, back, p);
    p.toArray(points, i);
  }
  cloth.setVerticesData(VertexBuffer.PositionKind, points, true);
  cloth.setVerticesData(VertexBuffer.NormalKind, normals, true);
  let last = 0;
  return (angle) => {
    if (angle === last) return;
    last = angle;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (const { at, point, normal, over } of behind) {
      // Undo the lid's turn, all of it at the hem and none at the lip.
      const dy = point.y - hinge.y;
      const dz = point.z - hinge.z;
      p.set(point.x, hinge.y + dy * cos + dz * sin, hinge.z + dz * cos - dy * sin);
      Vector3.LerpToRef(p, point, over, p);
      Vector3.TransformCoordinatesToRef(p, back, p);
      p.toArray(points, at);
      p.set(normal.x, normal.y * cos + normal.z * sin, normal.z * cos - normal.y * sin);
      Vector3.LerpToRef(p, normal, over, p);
      Vector3.TransformNormalToRef(p, back, p);
      p.normalize().toArray(normals, at);
    }
    cloth.updateVerticesData(VertexBuffer.PositionKind, points);
    cloth.updateVerticesData(VertexBuffer.NormalKind, normals);
  };
}

/**
 * Sok in his coffin: the old rosewood coffin (tools/areas/build-old-coffin.py), and under its
 * lid a body beneath a stained sheet (tools/characters/build-coffin-corpse.py), with five
 * baked poses that only ever change while nobody looks.
 */
export class CorpseModels {
  readonly root: TransformNode;
  readonly lid: TransformNode;
  readonly closeGrip: TransformNode;
  private readonly scene: Scene;
  private current = -1;
  /** Keeps the krama's far end hanging as the lid turns. */
  private drape: (angle: number) => void = () => undefined;
  private readonly managers: MorphTargetManager[] = [];
  // Covers every baked pose, including the last, sitting up.
  // Conservative visibility prevents a change even at the edge of the screen.
  private readonly bounds: Vector3[] = [];
  private readonly frustumPlanes: Plane[] = Array.from({ length: 6 }, () => new Plane(0, 0, 0, 0));
  /** Sok's head in the coffin, under the krama end of the lid. */
  private readonly head: Vector3;

  private constructor(scene: Scene, area: Area) {
    this.scene = scene;
    const b = new RelicCraft(scene);
    // The coffin under the house (funeral_under.coffin, Nov 22, 2026) is hollow and lined:
    // its body's meshes say so (`hollow`), and everything is placed from their bounds. The
    // old tent's solid coffin got a shell of plain boards, at the tent's numbers.
    const body = area.container.meshes.filter((mesh) => /^coffin_body/.test(mesh.name));
    const authoredShell = body.some((mesh) => extrasOf(mesh).hollow === true);
    const coffin = authoredShell ? worldBounds(body) : null;
    const centre = coffin
      ? new Vector3(
          (coffin.min.x + coffin.max.x) / 2,
          coffin.min.y,
          (coffin.min.z + coffin.max.z) / 2,
        )
      : inHall(0, 0, -5.9);
    const top = coffin ? coffin.max.y : 1.12;
    // The lid hinges along the coffin's back (north) edge, away from the wreath.
    const lid = (this.lid = b.root(
      "coffin_lid_hinge",
      coffin ? xyz(new Vector3(centre.x, top, coffin.min.z)) : hallAt([0, 1.12, -6.25]),
    ));
    const original = area.container.meshes.find((mesh) => mesh.name === "coffin_body");
    const timber =
      original?.material instanceof PBRMaterial
        ? original.material
        : b.surface("coffin_teak", "#3b2119", "wood");
    for (const mesh of area.container.meshes) {
      // The lid with its crest and finials, and the krama and the garlands that lie on
      // it and hang from its edge, lift together.
      const onLid = authoredShell
        ? /^coffin_(lid|ridge|finial|cloth|garland)/.test(mesh.name)
        : /^coffin_(lid|ridge|finial)/.test(mesh.name);
      if (onLid) {
        mesh.computeWorldMatrix(true);
        mesh.setParent(lid, true);
        const material = mesh.material?.clone(`${mesh.name}_propped_lid`);
        if (material) {
          material.backFaceCulling = false;
          mesh.material = material;
        }
        continue;
      }
      if (!authoredShell && /^coffin_(cloth|garland)/.test(mesh.name)) mesh.setEnabled(false);
      if (!authoredShell && /^coffin_(body|band)/.test(mesh.name)) mesh.setEnabled(false);
    }
    // Four separate walls and a low bed leave a genuine open cavity.
    const shell = b.root("coffin_open_shell", authoredShell ? xyz(centre) : hallAt([0, 0, -5.9]));
    if (!authoredShell) {
      b.box(shell, "coffin_bed", [1.96, 0.045, 0.66], [0, 0.7, 0], timber);
      for (const z of [-0.335, 0.335])
        b.box(shell, "coffin_side_wall", [2, 0.48, 0.03], [0, 0.88, z], timber);
      for (const x of [-0.985, 0.985])
        b.box(shell, "coffin_end_wall", [0.03, 0.48, 0.7], [x, 0.88, 0], timber);
    }
    const gilt = b.mat("coffin_rim_brass", "#bfa054", 0.44, 0.82);
    const bronzeBc = new Texture(
      villageBrandTextureUrl("ep2_hammered_bronze_bc"),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    bronzeBc.uScale = 2.2;
    bronzeBc.vScale = 1.4;
    const bronzeN = new Texture(
      villageBrandTextureUrl("ep2_hammered_bronze_n"),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    bronzeN.uScale = 2.2;
    bronzeN.vScale = 1.4;
    bronzeN.level = 1.1;
    gilt.albedoTexture = bronzeBc;
    gilt.bumpTexture = bronzeN;
    if (!authoredShell) {
      for (const z of [-0.34, 0.34])
        b.box(shell, "coffin_rim_rail", [2.02, 0.025, 0.035], [0, 1.115, z], gilt);
      for (const x of [-1, 1])
        b.box(shell, "coffin_end_rail", [0.035, 0.025, 0.7], [x, 1.115, 0], gilt);
    }
    // Bare sawn boards inside: only the outside was ever polished.
    const underside = b.surface("coffin_lid_inner", "#5c4636", "wood");
    const lidWoodBc = new Texture(
      villageBrandTextureUrl("prop_teak_aged_bc"),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    lidWoodBc.uScale = 2.2;
    lidWoodBc.vScale = 1.2;
    const lidWoodN = new Texture(
      villageBrandTextureUrl("prop_teak_aged_n"),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    lidWoodN.uScale = 2.2;
    lidWoodN.vScale = 1.2;
    lidWoodN.level = 1.2;
    underside.albedoTexture = lidWoodBc;
    underside.bumpTexture = lidWoodN;
    // The boards run the lid's length.
    lidWoodBc.wAng = lidWoodN.wAng = Math.PI / 2;
    // The scan is warm new teak: greyed down to boards as old and as dry as the box.
    underside.albedoColor = Color3.FromHexString("#6b6056").toLinearSpace();
    underside.roughness = 0.97;
    const length = coffin ? coffin.max.x - coffin.min.x : 2.0;
    const width = coffin ? coffin.max.z - coffin.min.z : 0.7;
    b.box(
      lid,
      "coffin_lid_inner_board",
      // Sunk inside the rim, so the lid sits down on the walls and nothing shows below it.
      coffin ? [length - 0.15, 0.025, width - 0.15] : [length + 0.06, 0.025, width + 0.04],
      [0, -0.016, width / 2],
      underside,
    );
    for (const x of [-0.35, 0.35])
      b.box(
        lid,
        "coffin_lid_inner_brace",
        [0.045, 0.035, coffin ? width - 0.16 : width],
        [x * length, -0.045, width / 2],
        underside,
      );
    // Where Sora takes hold of the lid to close it: the front edge, towards the foot.
    this.closeGrip = b.root(
      "coffin_close_grip",
      coffin
        ? xyz(new Vector3(centre.x + 0.65, top + 0.01, coffin.max.z + 0.02))
        : hallAt([0.65, 1.13, -5.53]),
    );
    // Sculpted Khmer bail handle: beveled antique-brass backplate with rivets, twin lugs & arched bail
    b.box(this.closeGrip, "coffin_close_plate", [0.26, 0.044, 0.012], [0, 0, -0.012], gilt);
    for (const sx of [-0.112, 0.112]) {
      b.sphere(this.closeGrip, "coffin_close_rivet", [0.012, 0.012, 0.008], [sx, 0, -0.005], gilt);
      b.cylinder(
        this.closeGrip,
        "coffin_close_lug",
        0.018,
        0.028,
        [sx * 0.85, 0, 0.004],
        gilt,
      ).rotation.x = Math.PI / 2;
    }
    b.tube(
      this.closeGrip,
      "coffin_close_bail",
      [
        [-0.1, 0, 0.01],
        [-0.085, -0.008, 0.032],
        [0, -0.012, 0.04],
        [0.085, -0.008, 0.032],
        [0.1, 0, 0.01],
      ],
      0.0085,
      gilt,
    );
    area.container.transformNodes.push(shell, this.closeGrip);
    // Sok lies on the padding: 3 cm of floor and 2 cm of cotton over the coffin's bottom.
    this.root = b.root(
      "sok_funeral_body",
      coffin ? xyz(new Vector3(centre.x, coffin.min.y + 0.05, centre.z)) : hallAt([0, 0.725, -5.9]),
    );
    const authoredLining = area.container.materials.find(
      (material) => material.name === "M_funeral_lining",
    );
    const liningBc = new Texture(
      villageBrandTextureUrl("aged_cotton_linen_bc"),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    liningBc.uScale = 3.2;
    liningBc.vScale = 2.2;
    const liningN = new Texture(
      villageBrandTextureUrl("aged_cotton_linen_n"),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    liningN.uScale = 3.2;
    liningN.vScale = 2.2;
    liningN.level = 1.35;
    // Upgrade the flat untextured grey coffin interior lining to woven off-white funeral cotton!
    if (authoredLining instanceof PBRMaterial) {
      authoredLining.albedoTexture = liningBc;
      authoredLining.bumpTexture = liningN;
      authoredLining.albedoColor = Color3.FromHexString("#b8b0a0").toLinearSpace();
      authoredLining.roughness = 0.94;
      authoredLining.metallic = 0.0;
    }
    const dark =
      authoredLining instanceof PBRMaterial
        ? authoredLining
        : b.mat("coffin_lining", "#b8b0a0", 0.94);
    if (!(authoredLining instanceof PBRMaterial)) {
      dark.albedoTexture = liningBc;
      dark.bumpTexture = liningN;
    }
    if (!authoredShell) {
      b.box(this.root, "coffin_inner_padding", [1.88, 0.018, 0.61], [0, 0, 0], dark);
      for (const z of [-0.305, 0.305])
        b.box(this.root, "coffin_inner_rim", [1.96, 0.035, 0.017], [0, 0.015, z], dark);
    }
    // Softly puffed sculpted linen funeral pillow under his head (10×10 VertexData grid with pinched corners).
    const pSegs = 10;
    const pPos: number[] = [];
    const pUvs: number[] = [];
    const pIdx: number[] = [];
    const pw = 0.24;
    const pd = 0.38;
    const ph = 0.068;
    for (const side of [1, -1]) {
      const base = pPos.length / 3;
      for (let j = 0; j <= pSegs; j++) {
        const v = j / pSegs;
        const vn = v * 2 - 1;
        for (let i = 0; i <= pSegs; i++) {
          const u = i / pSegs;
          const un = u * 2 - 1;
          const dome = Math.max(0, 1 - un * un) * Math.max(0, 1 - vn * vn);
          const puff = Math.pow(dome, 0.58) * (side > 0 ? ph * 0.72 : ph * 0.28) * side;
          const pinch = 1 + 0.05 * Math.abs(un * vn);
          pPos.push(un * (pw * 0.5) * pinch, puff, vn * (pd * 0.5) * pinch);
          pUvs.push(u * 1.4, v * 1.8);
        }
      }
      const row = pSegs + 1;
      for (let j = 0; j < pSegs; j++) {
        for (let i = 0; i < pSegs; i++) {
          const a = base + j * row + i;
          if (side > 0) pIdx.push(a, a + row, a + 1, a + 1, a + row, a + row + 1);
          else pIdx.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
        }
      }
    }
    const pNorm: number[] = [];
    VertexData.ComputeNormals(pPos, pIdx, pNorm);
    const pVd = new VertexData();
    pVd.positions = pPos;
    pVd.indices = pIdx;
    pVd.normals = pNorm;
    pVd.uvs = pUvs;
    const pillow = new Mesh("coffin_head_pillow", scene);
    pVd.applyToMesh(pillow);
    b.finish(pillow, this.root, [0.64, 0.022, 0], dark);
    pillow.rotation.z = 0.05;
    // Everything a pose can reach: the cavity and what rises out of it, up to the head of him sitting.
    const lo = coffin ? coffin.min : inHall(-1.04, 0.69, -0.5);
    const hi = coffin ? coffin.max.add(new Vector3(0, 0.98, 0)) : inHall(1.04, 2.1, 0.65);
    for (const x of [lo.x - 0.04, hi.x + 0.04])
      for (const y of [lo.y, hi.y])
        for (const z of [lo.z - 0.04, hi.z + 0.04]) this.bounds.push(new Vector3(x, y, z));
    this.head = coffin
      ? new Vector3(centre.x + 0.58, top - 0.12, centre.z)
      : inHall(0.72, 1.0, -5.9);
    area.container.meshes.push(...b.meshes);
    area.container.transformNodes.push(this.root, lid);
  }

  /**
   * The old rosewood coffin in place of the level's plain one: same size, same place, so the
   * lining, the cloths, the garlands and the thread stay as they are.
   */
  private async replaceShell(area: Area): Promise<void> {
    const shell = area.container.meshes.filter((mesh) =>
      /^coffin_(body|lid)_fu_(brass|coffin_)/.test(mesh.name),
    );
    if (!shell.length) return;
    const asset = await LoadAssetContainerAsync(
      `${import.meta.env.BASE_URL}assets/ep1/old_coffin.glb`,
      this.scene,
    );
    asset.addAllToScene();
    const root = new TransformNode("coffin_old", this.scene);
    root.position.set(COFFIN.x, 0, COFFIN.z);
    for (const node of asset.rootNodes) node.parent = root;
    for (const mesh of asset.meshes) {
      mesh.receiveShadows = true;
      if (mesh.material instanceof PBRMaterial) {
        mesh.material.backFaceCulling = true;
        for (const texture of mesh.material.getActiveTextures())
          if (texture instanceof Texture) texture.anisotropicFilteringLevel = 8;
      }
      if (/coffin_lid/.test(mesh.name)) {
        mesh.name = "coffin_lid_rosewood";
        mesh.computeWorldMatrix(true);
        mesh.setParent(this.lid, true);
      } else if (/coffin_body/.test(mesh.name)) mesh.name = "coffin_body_rosewood";
    }
    for (const mesh of shell) mesh.setEnabled(false);
    for (const mesh of area.container.meshes)
      if (/^coffin_cloth_krama/.test(mesh.name))
        this.drape = layOverLid(mesh, this.lid.getAbsolutePosition().clone());
    area.container.meshes.push(...asset.meshes);
    area.container.transformNodes.push(root, ...asset.transformNodes);
    area.container.materials.push(...asset.materials);
    area.container.textures.push(...asset.textures);
    area.container.geometries.push(...asset.geometries);
  }

  static async load(scene: Scene, area: Area): Promise<CorpseModels> {
    const body = new CorpseModels(scene, area);
    const [asset] = await Promise.all([
      LoadAssetContainerAsync(`${import.meta.env.BASE_URL}assets/ep1/sok_shrouded.glb`, scene),
      body.replaceShell(area),
    ]);
    for (const node of asset.rootNodes) node.parent = body.root;
    for (const mesh of asset.meshes) {
      mesh.isPickable = false;
      mesh.receiveShadows = true;
      const manager = mesh.morphTargetManager;
      if (manager && !body.managers.includes(manager)) {
        manager.numMaxInfluencers = Math.max(manager.numMaxInfluencers, manager.numTargets);
        body.managers.push(manager);
      }
    }
    if (!body.managers.some((manager) => manager.numTargets === 4)) {
      asset.dispose();
      throw new Error("Sok's shrouded body is missing its four saved encounter poses");
    }
    asset.addAllToScene();
    // Transfer ownership to the area so restarting / unloading releases the asset too.
    area.container.meshes.push(...asset.meshes);
    area.container.transformNodes.push(...asset.transformNodes);
    area.container.materials.push(...asset.materials);
    area.container.textures.push(...asset.textures);
    area.container.geometries.push(...asset.geometries);
    area.container.morphTargetManagers.push(...asset.morphTargetManagers);
    body.pose(0);
    return body;
  }

  setLid(open: number): void {
    const clamped = Math.max(0, Math.min(1, open));
    this.lid.rotation.x = -1.75 * clamped;
    this.drape(this.lid.rotation.x);
    this.root.setEnabled(clamped > 0.005);
  }

  /** Enables Sok's morphed body during scene warmup so opening the lid never hitches. */
  prepareWarm(): () => void {
    const was = this.root.isEnabled();
    if (!was) this.root.setEnabled(true);
    return () => {
      if (!was) this.root.setEnabled(false);
    };
  }

  headCovered(camera: Camera): boolean {
    const target = this.head;
    const from = camera.globalPosition;
    const direction = target.subtract(from);
    const ray = new Ray(from, direction.normalize(), Vector3.Distance(from, target));
    const hit = this.scene.pickWithRay(ray, (mesh) => mesh.isDescendantOf(this.lid));
    return !!hit?.hit;
  }

  observed(camera: Camera): boolean {
    Frustum.GetPlanesToRef(camera.getTransformationMatrix(), this.frustumPlanes);
    return BoundingBox.IsInFrustum(this.bounds, this.frustumPlanes);
  }

  pose(index: number): void {
    const next = Math.max(0, Math.min(4, Math.trunc(index)));
    if (this.current === next) return;
    this.current = next;
    for (const manager of this.managers)
      for (let i = 0; i < manager.numTargets; i++)
        manager.getTarget(i).influence = manager.getTarget(i).name === `Sok_pose_${next}` ? 1 : 0;
    // He rises well beyond his resting bounds. Refresh once per
    // pose so render culling and shadows follow the actual held geometry.
    for (const mesh of this.root.getChildMeshes()) mesh.refreshBoundingInfo({ applyMorph: true });
  }
}

/** The world-space box round `meshes`. */
function worldBounds(meshes: readonly AbstractMesh[]): { min: Vector3; max: Vector3 } {
  const min = new Vector3(Infinity, Infinity, Infinity),
    max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const mesh of meshes) {
    mesh.computeWorldMatrix(true);
    const box = mesh.getBoundingInfo().boundingBox;
    min.minimizeInPlace(box.minimumWorld);
    max.maximizeInPlace(box.maximumWorld);
  }
  return { min, max };
}

function xyz(v: Vector3): [number, number, number] {
  return [v.x, v.y, v.z];
}
