import type { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";

/** Shared contract implemented by both `CarvedWardrobe` (house) and `SlattedLocker` (barn / stilts). */
export interface HidingBody {
  readonly root: TransformNode;
  readonly doors: readonly [TransformNode, TransformNode];
  readonly meshes: readonly Mesh[];
  readonly handles: readonly Mesh[];
  open: number;
  target: number;
  readonly isOpen: boolean;
  update(dt: number, tremor?: number): void;
  pushBack(feet: Vector3, dt: number): Vector3 | null;
  fling(): void;
}

const HINGE = { x: 0.44, z: 0.4 } as const;
const WIDE = 1.85;
const OPEN_SECONDS = 0.55;
const SHUT_SECONDS = 0.5;
const CLEAR_OF_DOORS = 1.04;

const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * Weathered Cambodian slatted-teak hiding locker for the Rice Barn and under the stilt house.
 * Features double louvered doors with eye-level viewing slats (`y = 1.40..1.74 m`), iron strap
 * hinges, and pull rings so Sora can climb inside, douse her lamp, and peer out at approaching ghosts.
 */
export class SlattedLocker implements HidingBody {
  readonly root: TransformNode;
  readonly doors: readonly [TransformNode, TransformNode];
  readonly meshes: readonly Mesh[];
  readonly handles: readonly Mesh[];
  open = 0;
  target = 0;

  constructor(scene: Scene, name: string, at: Vector3, yaw: number) {
    const root = (this.root = new TransformNode(name, scene));
    const meshes: Mesh[] = [];
    const handles: Mesh[] = [];

    const teak = this.pbr(scene, `${name}_teak`, "prop_teak_aged_bc", "prop_teak_aged_n", {
      hex: "#6e563f",
      roughness: 0.86,
      metallic: 0.02,
      bump: 1.25,
    });
    const darkWood = this.pbr(scene, `${name}_dark`, "prop_teak_aged_bc", "prop_teak_aged_n", {
      hex: "#2d2118",
      roughness: 0.94,
      metallic: 0.0,
      bump: 1.1,
    });
    const iron = this.pbr(scene, `${name}_iron`, "prop_dark_iron_bc", "prop_dark_iron_n", {
      hex: "#4a4642",
      roughness: 0.58,
      metallic: 0.78,
      bump: 1.1,
    });

    const addBox = (
      parent: TransformNode,
      id: string,
      size: [number, number, number],
      pos: [number, number, number],
      mat: PBRMaterial,
      rotX = 0,
    ): Mesh => {
      const m = CreateBox(
        `${name}_${id}`,
        { width: size[0], height: size[1], depth: size[2] },
        scene,
      );
      m.parent = parent;
      m.position.set(pos[0], pos[1], pos[2]);
      m.rotation.x = rotX;
      m.material = mat;
      m.receiveShadows = true;
      meshes.push(m);
      return m;
    };

    // Carcase: floor plinth, roof cap, back board, left & right side panels, corner posts
    addBox(root, "floor", [0.94, 0.06, 0.8], [0, 0.03, 0], darkWood);
    addBox(root, "roof", [0.98, 0.07, 0.86], [0, 2.08, 0.01], teak);
    addBox(root, "back", [0.92, 2.06, 0.04], [0, 1.04, -0.38], darkWood);
    addBox(root, "side_l", [0.05, 2.06, 0.78], [-0.45, 1.04, 0], teak);
    addBox(root, "side_r", [0.05, 2.06, 0.78], [0.45, 1.04, 0], teak);
    for (const sx of [-0.455, 0.455]) {
      for (const sz of [-0.38, 0.38]) {
        addBox(root, `post_${sx}_${sz}`, [0.065, 2.1, 0.065], [sx, 1.05, sz], teak);
      }
    }
    // Top cross-header frame above doors
    addBox(root, "header", [0.92, 0.08, 0.05], [0, 2.02, 0.39], teak);

    // Double louvered doors hinged at -X (left) and +X (right)
    const doorNodes: [TransformNode, TransformNode] = [
      new TransformNode(`${name}_hinge_a`, scene),
      new TransformNode(`${name}_hinge_b`, scene),
    ];
    doorNodes[0].parent = root;
    doorNodes[0].position.set(-HINGE.x, 0, HINGE.z);
    doorNodes[1].parent = root;
    doorNodes[1].position.set(HINGE.x, 0, HINGE.z);
    this.doors = doorNodes;

    for (let side = 0; side < 2; side++) {
      const door = doorNodes[side];
      const inward = side === 0 ? 1 : -1;
      const cx = inward * 0.215;

      // Outer vertical stiles & lower solid plank panel (y = 0.06..1.34)
      addBox(door, `stile_out_${side}`, [0.048, 1.94, 0.032], [inward * 0.024, 1.03, 0], teak);
      addBox(door, `stile_in_${side}`, [0.048, 1.94, 0.032], [inward * 0.405, 1.03, 0], teak);
      addBox(door, `rail_bot_${side}`, [0.36, 0.08, 0.03], [cx, 0.1, 0], teak);
      addBox(door, `rail_mid_${side}`, [0.36, 0.07, 0.03], [cx, 1.32, 0], teak);
      addBox(door, `rail_top_${side}`, [0.36, 0.08, 0.03], [cx, 1.96, 0], teak);
      addBox(door, `panel_low_${side}`, [0.34, 1.18, 0.018], [cx, 0.71, -0.002], darkWood);
      addBox(door, `panel_hi_${side}`, [0.34, 0.16, 0.018], [cx, 1.84, -0.002], darkWood);

      // Angled wooden peep louvers at eye level (y = 1.38..1.74) with genuine slim sight gaps
      for (let slat = 0; slat < 6; slat++) {
        const sy = 1.4 + slat * 0.062;
        addBox(door, `slat_${side}_${slat}`, [0.34, 0.038, 0.012], [cx, sy, 0], teak, 0.42);
      }

      // Iron strap hinges
      for (const hy of [0.34, 1.72]) {
        addBox(door, `hinge_${side}_${hy}`, [0.14, 0.035, 0.01], [inward * 0.07, hy, 0.018], iron);
      }

      // Iron pull handle (highlighted by the interaction outline)
      const handle = CreateCylinder(
        `${name}_handle_${side}`,
        { diameter: 0.016, height: 0.16, tessellation: 10 },
        scene,
      );
      handle.parent = door;
      handle.position.set(inward * 0.375, 1.12, 0.034);
      handle.material = iron;
      handle.receiveShadows = true;
      meshes.push(handle);
      handles.push(handle);
    }

    this.meshes = meshes;
    this.handles = handles;

    root.position.copyFrom(at);
    root.rotation.y = yaw;
    root.computeWorldMatrix(true);
    this.swing(0);
  }

  get isOpen(): boolean {
    return this.target > 0.5;
  }

  update(dt: number, tremor = 0): void {
    if (this.open !== this.target) {
      const rate = dt / (this.target > this.open ? OPEN_SECONDS : SHUT_SECONDS);
      this.open =
        this.target > this.open
          ? Math.min(this.target, this.open + rate)
          : Math.max(this.target, this.open - rate);
    }
    this.swing(this.open < 0.1 ? Math.abs(tremor) : 0);
  }

  pushBack(feet: Vector3, dt: number): Vector3 | null {
    if (this.open === this.target) return null;
    const { position: at, rotation } = this.root;
    if (Math.abs(feet.y - at.y) > 0.5) return null;
    const sin = Math.sin(rotation.y);
    const cos = Math.cos(rotation.y);
    const dx = feet.x - at.x;
    const dz = feet.z - at.z;
    const before = dx * sin + dz * cos;
    const aside = dx * cos - dz * sin;
    const half = HINGE.x + 0.3;
    if (before < 0.3 || before >= CLEAR_OF_DOORS || Math.abs(aside) > half) return null;
    const step = Math.min(CLEAR_OF_DOORS - before, dt * 2.2);
    return feet.add(new Vector3(sin * step, 0, cos * step));
  }

  fling(): void {
    this.open = this.target = 1;
    this.swing(0.12);
  }

  private swing(extra: number): void {
    const angle = ease(this.open) * WIDE + extra;
    this.doors[0].rotation.y = -angle;
    this.doors[1].rotation.y = angle;
  }

  private pbr(
    scene: Scene,
    name: string,
    bc: VillageBrandId,
    norm: VillageBrandId,
    opt: { hex: string; roughness: number; metallic: number; bump: number },
  ): PBRMaterial {
    const m = new PBRMaterial(`M_${name}`, scene);
    m.albedoColor = Color3.FromHexString(opt.hex).toLinearSpace();
    m.roughness = opt.roughness;
    m.metallic = opt.metallic;
    m.backFaceCulling = true;
    m.maxSimultaneousLights = 8;
    const al = new Texture(villageBrandTextureUrl(bc), scene, false, true);
    al.uScale = 1.5;
    al.vScale = 1.5;
    al.anisotropicFilteringLevel = 8;
    m.albedoTexture = al;
    const nm = new Texture(villageBrandTextureUrl(norm), scene, false, true);
    nm.uScale = 1.5;
    nm.vScale = 1.5;
    nm.anisotropicFilteringLevel = 8;
    m.bumpTexture = nm;
    m.bumpTexture.level = opt.bump;
    return m;
  }
}
