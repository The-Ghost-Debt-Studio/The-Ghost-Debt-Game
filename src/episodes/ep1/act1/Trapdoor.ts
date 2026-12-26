import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsShapeBox } from "@babylonjs/core/Physics/v2/physicsShape";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { Game } from "@/core/Game";
import type { Area } from "@/core/areaLoader";
import { orientedBox } from "@/core/levelBuilder";
import type { Surface } from "@/core/physics";
import { applySkyShelter } from "@/render/skyShelter";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import { HOUSE_SHELTER } from "../data/shelter";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";

/** Every legacy GLB trapdoor & ladder piece kept separate from static batches so none float. */
export const TRAPDOOR_MESH = /^trapdoor_(lid|batten|ring|staple|ladder)/;

/** Exact Babylon opening bounds from stilt_house.TRAP = (-2.75, -1.95, 11.85, 12.65). */
const HOLE_X0 = 1.95;
const HOLE_X1 = 2.75;
const HOLE_Z0 = -12.65; // north edge (ladder rests against this edge)
const HOLE_Z1 = -11.85; // south edge (hinge axis)
const HOLE_CX = (HOLE_X0 + HOLE_X1) * 0.5; // 2.35
const HOLE_W = HOLE_X1 - HOLE_X0; // 0.80
const HOLE_D = HOLE_Z1 - HOLE_Z0; // 0.80

/** Swung up and back, past upright, to rest solidly on the hall floor south of the opening. */
const OPEN = Math.PI * 0.56;

/**
 * O6, the hidden floor trapdoor and hand-crafted Cambodian hardwood ladder connecting the
 * upstairs ancestral altar hall to the funeral floor below:
 * - Replaces the bare legacy GLB lid, floating staple, and plain stick ladder with detailed
 *   Poly Haven PBR weathered teak planks, mortised coaming frame, forged-iron strap hinges,
 *   recessed lift ring attached to the swinging lid, and an aged-hardwood rattan-lashed ladder
 *   footed solidly on timber ground chocks with zero floating props.
 */
export class Trapdoor {
  private readonly hinge: TransformNode;
  private readonly staticRoot: TransformNode;
  private readonly lidColliderSpec: {
    center: Vector3;
    rotation: Quaternion;
    extents: Vector3;
    surface: Surface;
  };
  private opened = false;
  private swing = 0;

  constructor(
    private readonly game: Game,
    area: Area,
    groundAt?: (x: number, z: number) => number,
  ) {
    const scene = game.scene;
    let floorY = 2.5;
    let groundY = groundAt ? groundAt(HOLE_CX, HOLE_Z1 - 0.25) : 0;

    // Inspect legacy GLB trapdoor/ladder bounds before hiding them cleanly so nothing ever floats.
    const legacy = area.container.meshes.filter((m) => TRAPDOOR_MESH.test(m.name));
    let lidTop = -Infinity;
    let ladderFoot = Infinity;
    for (const mesh of legacy) {
      mesh.computeWorldMatrix(true);
      const box = mesh.getBoundingInfo().boundingBox;
      if (/^trapdoor_lid/.test(mesh.name)) lidTop = Math.max(lidTop, box.maximumWorld.y);
      if (/^trapdoor_ladder/.test(mesh.name)) ladderFoot = Math.min(ladderFoot, box.minimumWorld.y);
      mesh.isVisible = false;
      mesh.isPickable = false;
      mesh.setEnabled(false);
    }
    if (Number.isFinite(lidTop) && lidTop > 2.0 && lidTop < 3.0) floorY = lidTop;
    if (!groundAt && Number.isFinite(ladderFoot) && ladderFoot > -0.5 && ladderFoot < 0.8) {
      groundY = ladderFoot;
    }

    // Sweep any stray small props inside the trapdoor opening shaft so zero objects float in midair.
    for (const mesh of area.container.meshes) {
      if (!mesh.isEnabled() || !mesh.isVisible) continue;
      if (
        /^(house_|back_|wall_|pillar_|ceiling|roof|col_|ladder_|trapdoor|funeral|coffin|altar|offering_stand)/i.test(
          mesh.name,
        )
      ) {
        continue;
      }
      mesh.computeWorldMatrix(true);
      const b = mesh.getBoundingInfo().boundingBox;
      const c = b.centerWorld;
      const sz = b.maximumWorld.subtract(b.minimumWorld);
      if (
        c.x > HOLE_X0 - 0.04 &&
        c.x < HOLE_X1 + 0.04 &&
        c.z > HOLE_Z0 - 0.04 &&
        c.z < HOLE_Z1 + 0.04 &&
        c.y > groundY + 0.12 &&
        c.y < floorY + 0.12 &&
        Math.max(sz.x, sz.y, sz.z) < 0.85
      ) {
        mesh.isVisible = false;
        mesh.isPickable = false;
        mesh.setEnabled(false);
      }
    }

    const mats = this.createMaterials(scene);
    applySkyShelter(Object.values(mats), HOUSE_SHELTER);

    this.staticRoot = new TransformNode("trapdoor_structure_detailed", scene);
    this.hinge = new TransformNode("interact_trapdoor", scene);
    this.hinge.position.set(HOLE_CX, floorY, HOLE_Z1);

    this.buildCoamingFrame(scene, this.staticRoot, floorY, mats);
    this.buildDetailedLadder(scene, this.staticRoot, floorY, groundY, mats);
    this.buildDetailedLid(scene, this.hinge, mats);

    mergeRigidHierarchy(this.staticRoot);
    mergeRigidHierarchy(this.hinge, { skip: (m) => m.name === "trapdoor_lid_hit" });

    area.container.transformNodes.push(this.staticRoot, this.hinge);
    area.container.meshes.push(
      ...this.staticRoot.getChildMeshes<Mesh>(),
      ...this.hinge.getChildMeshes<Mesh>(),
    );

    const anchor = scene.getTransformNodeByName("col_trapdoor_lid_body");
    const surface = (anchor?.metadata as { surface?: Surface } | null)?.surface ?? "teak";
    const colMesh = scene.getMeshByName("col_trapdoor_lid");
    if (colMesh) {
      colMesh.computeWorldMatrix(true);
      const { minimum, maximum } = colMesh.getBoundingInfo().boundingBox;
      const [center, rotation, extents] = orientedBox(minimum, maximum, colMesh.getWorldMatrix());
      this.lidColliderSpec = { center, rotation, extents, surface };
    } else {
      this.lidColliderSpec = {
        center: new Vector3(HOLE_CX, floorY - 0.03, (HOLE_Z0 + HOLE_Z1) * 0.5),
        rotation: Quaternion.Identity(),
        extents: new Vector3(HOLE_W, 0.08, HOLE_D),
        surface,
      };
    }

    if (game.flags.get("ep1.trapdoor.open", false)) this.open(true);
    else game.interaction.add("interact_trapdoor", this.hinge);

    game.bus.on("interact:use", ({ id }) => {
      if (id !== "interact_trapdoor" || this.opened) return;
      this.open();
      game.flags.set("ep1.trapdoor.open", true);
    });
  }

  open(immediate = false): void {
    if (this.opened) return;
    this.opened = true;
    const anchor = this.game.scene.getTransformNodeByName("col_trapdoor_lid_body");
    const shape = anchor?.physicsBody?.shape;
    anchor?.physicsBody?.dispose();
    shape?.dispose();
    anchor?.dispose();
    this.game.interaction.remove("interact_trapdoor");
    if (immediate) {
      this.swing = 1;
      this.hinge.rotation.x = OPEN;
    }
  }

  /** Re-syncs lid pose, interaction, and lid collider to `ep1.trapdoor.open` on retry. */
  resetForRetry(): void {
    if (this.game.flags.get("ep1.trapdoor.open", false)) {
      this.open(true);
      return;
    }
    this.opened = false;
    this.swing = 0;
    this.hinge.rotation.x = 0;
    const scene = this.game.scene;
    if (!scene.getTransformNodeByName("col_trapdoor_lid_body") && scene.getPhysicsEngine()) {
      const { center, rotation, extents, surface } = this.lidColliderSpec;
      const anchor = new TransformNode("col_trapdoor_lid_body", scene);
      anchor.metadata = { surface };
      const body = new PhysicsBody(anchor, PhysicsMotionType.STATIC, false, scene);
      const shape = new PhysicsShapeBox(center, rotation, extents, scene);
      shape.material = { friction: 0.8 };
      body.shape = shape;
    }
    this.game.interaction.remove("interact_trapdoor");
    this.game.interaction.add("interact_trapdoor", this.hinge);
  }

  update(dt: number): void {
    if (!this.opened || this.swing >= 1) return;
    // Heavy iron-strapped teak boards: a slow lift, then settling solidly past upright on the floor.
    this.swing = Math.min(1, this.swing + dt * 0.9);
    const eased =
      this.swing < 0.7
        ? (this.swing / 0.7) ** 1.6 * 0.82
        : 0.82 + 0.18 * Math.sin(((this.swing - 0.7) / 0.3) * (Math.PI / 2));
    this.hinge.rotation.x = eased * OPEN;
  }

  get isOpen(): boolean {
    return this.opened;
  }

  private createMaterials(scene: Scene): TrapdoorMaterials {
    const tex = (id: VillageBrandId) => {
      const t = new Texture(
        villageBrandTextureUrl(id),
        scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      t.wrapU = Texture.WRAP_ADDRESSMODE;
      t.wrapV = Texture.WRAP_ADDRESSMODE;
      t.anisotropicFilteringLevel = 8;
      return t;
    };

    const makeWood = (
      name: string,
      bcId: VillageBrandId,
      nId: VillageBrandId,
      hex: string,
      roughness: number,
      bumpLevel: number,
    ): PBRMaterial => {
      const m = new PBRMaterial(name, scene);
      m.albedoTexture = tex(bcId);
      const n = tex(nId);
      n.level = bumpLevel;
      m.bumpTexture = n;
      m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
      m.roughness = roughness;
      m.metallic = 0.02;
      m.maxSimultaneousLights = 8;
      return m;
    };

    const planks = makeWood(
      "M_trapdoor_teak_planks",
      "al_teak_bc",
      "al_teak_n",
      "#6e5540",
      0.74,
      1.25,
    );
    const darkTimber = makeWood(
      "M_trapdoor_dark_hardwood",
      "gate_aged_hardwood_bc",
      "gate_aged_hardwood_n",
      "#5b4534",
      0.78,
      1.35,
    );
    const wornRung = makeWood(
      "M_trapdoor_rung_worn",
      "al_teak_bc",
      "al_teak_n",
      "#8c6f52",
      0.66,
      1.15,
    );

    const iron = new PBRMaterial("M_trapdoor_forged_iron", scene);
    iron.albedoTexture = tex("prop_dark_iron_bc");
    const ironN = tex("prop_dark_iron_n");
    ironN.level = 1.25;
    iron.bumpTexture = ironN;
    iron.albedoColor = Color3.FromHexString("#3a3734").toLinearSpace();
    iron.roughness = 0.52;
    iron.metallic = 0.84;
    iron.maxSimultaneousLights = 8;

    const rope = new PBRMaterial("M_trapdoor_rattan_lash", scene);
    rope.albedoTexture = tex("hemp_rope_bc");
    const ropeN = tex("hemp_rope_n");
    ropeN.level = 1.4;
    rope.bumpTexture = ropeN;
    rope.albedoColor = Color3.FromHexString("#9d7e55").toLinearSpace();
    rope.roughness = 0.9;
    rope.metallic = 0;
    rope.maxSimultaneousLights = 8;

    return { planks, darkTimber, wornRung, iron, rope };
  }

  /** Flush mortised teak coaming trim, underside rebate ledge, corner iron brackets, and fixed hinge leaves. */
  private buildCoamingFrame(
    scene: Scene,
    parent: TransformNode,
    floorY: number,
    mats: TrapdoorMaterials,
  ): void {
    const curbW = 0.068;
    const curbH = 0.115;
    const curbCenterY = floorY - curbH * 0.5 + 0.008;

    // 4 perimeter hardwood coaming beams framing the floor opening cleanly from top to underside
    uvBox(
      scene,
      parent,
      "trapdoor_curb_n",
      [HOLE_W + curbW * 2, curbH, curbW],
      [HOLE_CX, curbCenterY, HOLE_Z0 - curbW * 0.5],
      mats.darkTimber,
      0.55,
      [0.12, 0.08],
    );
    uvBox(
      scene,
      parent,
      "trapdoor_curb_s",
      [HOLE_W + curbW * 2, curbH, curbW],
      [HOLE_CX, curbCenterY, HOLE_Z1 + curbW * 0.5],
      mats.darkTimber,
      0.55,
      [0.44, 0.21],
    );
    uvBox(
      scene,
      parent,
      "trapdoor_curb_w",
      [curbW, curbH, HOLE_D],
      [HOLE_X0 - curbW * 0.5, curbCenterY, (HOLE_Z0 + HOLE_Z1) * 0.5],
      mats.darkTimber,
      0.55,
      [0.27, 0.35],
    );
    uvBox(
      scene,
      parent,
      "trapdoor_curb_e",
      [curbW, curbH, HOLE_D],
      [HOLE_X1 + curbW * 0.5, curbCenterY, (HOLE_Z0 + HOLE_Z1) * 0.5],
      mats.darkTimber,
      0.55,
      [0.61, 0.19],
    );

    // Inner recessed timber rebate ledges (north, east, west) that the closed lid rests on
    uvBox(
      scene,
      parent,
      "trapdoor_rebate_n",
      [HOLE_W, 0.036, 0.032],
      [HOLE_CX, floorY - 0.068, HOLE_Z0 + 0.016],
      mats.darkTimber,
      0.4,
    );
    for (const [tag, x] of [
      ["w", HOLE_X0 + 0.016],
      ["e", HOLE_X1 - 0.016],
    ] as const) {
      uvBox(
        scene,
        parent,
        `trapdoor_rebate_${tag}`,
        [0.032, 0.036, HOLE_D - 0.032],
        [x, floorY - 0.068, (HOLE_Z0 + HOLE_Z1) * 0.5],
        mats.darkTimber,
        0.4,
      );
    }

    // 4 forged-iron flush corner reinforcement straps + dome rivets on the top coaming
    for (const [cx, cz] of [
      [HOLE_X0 - 0.028, HOLE_Z0 - 0.028],
      [HOLE_X1 + 0.028, HOLE_Z0 - 0.028],
      [HOLE_X0 - 0.028, HOLE_Z1 + 0.028],
      [HOLE_X1 + 0.028, HOLE_Z1 + 0.028],
    ]) {
      box(
        scene,
        parent,
        "trapdoor_corner_plate",
        [0.064, 0.008, 0.064],
        [cx, floorY + 0.009, cz],
        mats.iron,
      );
    }

    // Two stationary forged-iron hinge leaves + knuckle barrels bolted to the south curb
    for (const hx of [HOLE_CX - 0.23, HOLE_CX + 0.23]) {
      box(
        scene,
        parent,
        "trapdoor_hinge_fixed",
        [0.044, 0.008, 0.072],
        [hx, floorY + 0.009, HOLE_Z1 + 0.038],
        mats.iron,
      );
      const barrel = CreateCylinder(
        `trapdoor_hinge_knuckle_${hx.toFixed(2)}`,
        { diameter: 0.022, height: 0.052, tessellation: 12 },
        scene,
      );
      barrel.rotation.z = Math.PI / 2;
      barrel.position.set(hx, floorY + 0.008, HOLE_Z1);
      barrel.material = mats.iron;
      barrel.parent = parent;
    }
  }

  /** Beveled 4-plank teak swinging lid with underside cross-battens, iron strap hinges, and attached pull ring. */
  private buildDetailedLid(scene: Scene, hinge: TransformNode, mats: TrapdoorMaterials): void {
    const innerW = HOLE_W - 0.016;
    const innerD = HOLE_D - 0.016;
    const plankCount = 4;
    const plankW = innerW / plankCount;
    const plankThick = 0.044;

    // 4 hand-planed teak boards (local Z runs from -0.008 to -innerD-0.008, north of the south hinge)
    for (let k = 0; k < plankCount; k++) {
      const lx = -innerW * 0.5 + (k + 0.5) * plankW;
      uvBox(
        scene,
        hinge,
        `trapdoor_plank_${k}`,
        [plankW - 0.0045, plankThick, innerD],
        [lx, -plankThick * 0.5, -HOLE_D * 0.5],
        mats.planks,
        0.52,
        [k * 0.23, k * 0.17],
      );
    }

    // 3 robust chamfered hardwood battens underneath + forged clench nail heads
    for (const lz of [-0.14, -0.4, -0.66]) {
      uvBox(
        scene,
        hinge,
        "trapdoor_batten",
        [innerW - 0.075, 0.046, 0.068],
        [0, -plankThick - 0.023, lz],
        mats.darkTimber,
        0.48,
        [0.31, lz],
      );
      for (let k = 0; k < plankCount; k++) {
        const nx = -innerW * 0.5 + (k + 0.5) * plankW;
        box(scene, hinge, "trapdoor_nail", [0.012, 0.005, 0.012], [nx, 0.0025, lz], mats.iron);
      }
    }

    // Diagonal underside bracing cleat for true traditional joinery
    const brace = uvBox(
      scene,
      hinge,
      "trapdoor_brace",
      [0.056, 0.038, 0.62],
      [0, -plankThick - 0.019, -0.4],
      mats.darkTimber,
      0.48,
    );
    brace.rotation.y = 0.66;

    // Two swinging forged-iron strap hinges riveted onto the lid boards (pivoting with the lid)
    for (const hx of [-0.23, 0.23]) {
      box(
        scene,
        hinge,
        "trapdoor_hinge_strap",
        [0.04, 0.007, 0.26],
        [hx, 0.004, -0.135],
        mats.iron,
      );
      for (const rz of [-0.07, -0.16, -0.23]) {
        const rivet = CreateCylinder(
          `trapdoor_hinge_rivet_${hx}_${rz}`,
          { diameter: 0.014, height: 0.009, tessellation: 10 },
          scene,
        );
        rivet.position.set(hx, 0.006, rz);
        rivet.material = mats.iron;
        rivet.parent = hinge;
      }
    }

    // Forged-iron recessed pull-ring assembly mounted directly onto the lid (NEVER floats!)
    const ringX = 0.0;
    const ringZ = -HOLE_D + 0.14;
    box(
      scene,
      hinge,
      "trapdoor_ring_plate",
      [0.088, 0.009, 0.088],
      [ringX, 0.0045, ringZ],
      mats.iron,
    );
    const staple = CreateTorus(
      "trapdoor_ring_staple",
      { diameter: 0.028, thickness: 0.008, tessellation: 12 },
      scene,
    );
    staple.rotation.x = Math.PI / 2;
    staple.position.set(ringX, 0.012, ringZ + 0.022);
    staple.material = mats.iron;
    staple.parent = hinge;

    const ring = CreateTorus(
      "trapdoor_pull_ring",
      { diameter: 0.076, thickness: 0.011, tessellation: 20 },
      scene,
    );
    ring.position.set(ringX, 0.013, ringZ - 0.012);
    ring.material = mats.iron;
    ring.parent = hinge;

    // Generous invisible interactable collider on the lid (works from above and climbing up from below)
    const hit = CreateBox(
      "trapdoor_lid_hit",
      { width: HOLE_W, height: 0.24, depth: HOLE_D },
      scene,
    );
    hit.position.set(0, -0.04, -HOLE_D * 0.5);
    hit.visibility = 0;
    hit.isPickable = true;
    hit.parent = hinge;
  }

  /**
   * Hand-crafted traditional Khmer aged-teak & rattan-lashed ladder anchored between the earth
   * floor footing chocks below and the north coaming beam above (matches `ladder_trapdoor` volume).
   */
  private buildDetailedLadder(
    scene: Scene,
    parent: TransformNode,
    floorY: number,
    groundY: number,
    mats: TrapdoorMaterials,
  ): void {
    const footPos = new Vector3(HOLE_CX, groundY - 0.02, HOLE_Z1 - 0.25); // (2.35, ~0, -12.10)
    const topPos = new Vector3(HOLE_CX, floorY - 0.03, HOLE_Z0 + 0.05); // (2.35, 2.47, -12.60)
    const span = topPos.subtract(footPos);
    const length = span.length();
    const leanPitch = Math.atan2(span.z, span.y); // tilts smoothly toward -Z as it climbs
    const railHalfW = 0.22;

    const ladderNode = new TransformNode("trapdoor_ladder_detailed", scene);
    ladderNode.parent = parent;
    ladderNode.position.copyFrom(footPos);
    ladderNode.rotation.x = leanPitch;

    // Ground-level hardwood footing chocks sunk cleanly into the funeral earth floor (zero floating!)
    for (const [side, sx] of [
      ["w", -railHalfW],
      ["e", railHalfW],
    ] as const) {
      uvBox(
        scene,
        parent,
        `trapdoor_ladder_foot_${side}`,
        [0.11, 0.06, 0.14],
        [HOLE_CX + sx, groundY + 0.01, footPos.z],
        mats.darkTimber,
        0.35,
      );
    }

    // Twin solid aged-hardwood side stringers
    for (const [side, sx] of [
      ["w", -railHalfW],
      ["e", railHalfW],
    ] as const) {
      uvBox(
        scene,
        ladderNode,
        `trapdoor_ladder_rail_${side}`,
        [0.052, length + 0.04, 0.076],
        [sx, length * 0.5, 0],
        mats.darkTimber,
        0.65,
        [side === "w" ? 0.15 : 0.62, 0.2],
      );
      // Forged-iron upper anchor strap & bolts tying the rail head firmly into the north coaming beam
      box(
        scene,
        ladderNode,
        `trapdoor_ladder_bracket_${side}`,
        [0.062, 0.095, 0.088],
        [sx, length - 0.05, -0.008],
        mats.iron,
      );
    }

    // 9 hand-adzed hardwood rungs mortised through both stringers with wedged tenons & rattan lashings
    const rungCount = 9;
    const step = (length - 0.28) / (rungCount - 1);
    for (let i = 0; i < rungCount; i++) {
      const ry = 0.18 + i * step;
      // Flattened oval hardwood tread (protruding slightly outside the rails as mortised tenons)
      const rung = CreateCylinder(
        `trapdoor_ladder_rung_${i}`,
        { diameter: 0.04, height: railHalfW * 2 + 0.082, tessellation: 10 },
        scene,
      );
      rung.rotation.z = Math.PI / 2;
      rung.scaling.set(0.84, 1, 1.18);
      rung.position.set(0, ry, 0.004);
      rung.material = i % 2 === 0 ? mats.wornRung : mats.planks;
      rung.parent = ladderNode;

      // Exterior wedged hardwood pegs pinning each mortised rung tenon
      for (const sx of [-railHalfW - 0.036, railHalfW + 0.036]) {
        box(
          scene,
          ladderNode,
          `trapdoor_ladder_peg_${i}_${sx > 0 ? "e" : "w"}`,
          [0.014, 0.022, 0.014],
          [sx, ry, 0.004],
          mats.darkTimber,
        );
      }

      // Traditional cross-wrapped hemp/rattan lashings at both rail joints
      for (const sx of [-railHalfW, railHalfW]) {
        for (const tilt of [-0.52, 0.52]) {
          const lash = CreateTorus(
            `trapdoor_ladder_lash_${i}_${sx > 0 ? "e" : "w"}_${tilt > 0 ? "a" : "b"}`,
            { diameter: 0.088, thickness: 0.011, tessellation: 14 },
            scene,
          );
          lash.position.set(sx, ry, 0);
          lash.rotation.set(Math.PI / 2 + tilt * 0.45, 0, tilt);
          lash.material = mats.rope;
          lash.parent = ladderNode;
        }
      }
    }
  }
}

interface TrapdoorMaterials {
  planks: PBRMaterial;
  darkTimber: PBRMaterial;
  wornRung: PBRMaterial;
  iron: PBRMaterial;
  rope: PBRMaterial;
}

function box(
  scene: Scene,
  parent: TransformNode,
  name: string,
  size: [number, number, number],
  pos: [number, number, number],
  mat: PBRMaterial,
): Mesh {
  const m = CreateBox(name, { width: size[0], height: size[1], depth: size[2] }, scene);
  m.position.set(pos[0], pos[1], pos[2]);
  m.material = mat;
  m.parent = parent;
  return m;
}

function uvBox(
  scene: Scene,
  parent: TransformNode,
  name: string,
  size: [number, number, number],
  pos: [number, number, number],
  mat: PBRMaterial,
  tile = 0.5,
  uvOffset: [number, number] = [0, 0],
): Mesh {
  const m = box(scene, parent, name, size, pos, mat);
  const uvs = m.getVerticesData(VertexBuffer.UVKind);
  if (uvs && uvs.length >= 48) {
    const [w, h, d] = size;
    const faces: [number, number][] = [
      [w / tile, h / tile],
      [w / tile, h / tile],
      [d / tile, h / tile],
      [d / tile, h / tile],
      [w / tile, d / tile],
      [w / tile, d / tile],
    ];
    for (let f = 0; f < 6; f++) {
      const [su, sv] = faces[f];
      for (let v = 0; v < 4; v++) {
        const idx = (f * 4 + v) * 2;
        uvs[idx] = uvs[idx] * su + uvOffset[0];
        uvs[idx + 1] = uvs[idx + 1] * sv + uvOffset[1];
      }
    }
    m.setVerticesData(VertexBuffer.UVKind, uvs);
  }
  return m;
}
