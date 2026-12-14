import type { AbstractEngine } from "@babylonjs/core/Engines/abstractEngine";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { OFFERINGS, SLOT_OFFSETS, SLOTS, type Offering, type Slot, type Tray } from "../data/betel";
import { CLOSE_UP_FOV as FOV, CloseUpStage } from "../village/CloseUpStage";
import { villageBrandTextureUrl } from "../village/VillageBrandLibrary";
import { OfferingModels } from "./OfferingModels";

/** Close-up world units per metre: a 40 cm lacquer tray spans 4.0 units (matching HallClockCloseUp). */
const SCALE = 10;
/** Centre of the lacquer tray on the altar table. */
const TRAY_Z = 0.72;
/** Tray inner surface Y at radius r (scaled from OfferingModels.tray). */
const traySurfaceY = (r: number) => (0.018 + 0.014 * Math.min(1, r / 0.2) ** 5 + 0.002) * SCALE;

/** Visual proportion for each real 3D offering in the close-up view. */
const CLOSE_ITEM_SCALE: Record<Offering, number> = {
  betel: 1.24,
  areca: 1.48,
  lime: 1.48,
  candle: 1.38,
  incense: 1.18,
};

/** Front altar mat resting positions for unplaced offerings (left to right). */
const MAT_Z = -2.18;
const MAT_X: Record<Offering, number> = {
  betel: -2.6,
  areca: -1.3,
  lime: 0,
  candle: 1.3,
  incense: 2.6,
};

export type BetelPickTarget =
  | { kind: "offering"; offering: Offering }
  | { kind: "slot"; slot: Slot }
  | { kind: "mat" }
  | null;

interface Vec3Like {
  x: number;
  y: number;
  z: number;
}

/**
 * Pure occlusion-free ray-plane picker for the 3D Betel Tray close-up:
 * intersects the camera ray with the front resting mat plane (for unplaced offerings) and the
 * lacquer tray surface plane (partitioned cleanly across all 5 slots), so tall offerings in front
 * (such as the centre lime pot) can NEVER block clicking the back/north slot behind them.
 */
export function pickBetelTarget(
  origin: Vec3Like,
  direction: Vec3Like,
  unplacedVisible: ReadonlySet<Offering>,
): BetelPickTarget {
  if (direction.y >= -1e-4) return null;
  const atY = (planeY: number) => {
    const t = (planeY - origin.y) / direction.y;
    if (t <= 0) return null;
    return { x: origin.x + direction.x * t, z: origin.z + direction.z * t };
  };

  // 1. Check unplaced offerings resting on the front mat (mid-height plane so tall candles pick cleanly).
  const matMid = atY(0.32);
  if (matMid && Math.abs(matMid.z - MAT_Z) <= 0.88) {
    let bestOffering: Offering | null = null;
    let bestDist = 0.64;
    for (const offering of unplacedVisible) {
      const dx = matMid.x - MAT_X[offering];
      const dz = matMid.z - MAT_Z;
      const d = Math.hypot(dx, dz * 0.72);
      if (d < bestDist) {
        bestDist = d;
        bestOffering = offering;
      }
    }
    if (bestOffering) return { kind: "offering", offering: bestOffering };
  }

  // 2. Check the 5 spatial spots on the lacquer tray surface plane (Voronoi nearest-slot partition).
  const trayHit = atY(traySurfaceY(0.06));
  if (trayHit) {
    const rFromTray = Math.hypot(trayHit.x, trayHit.z - TRAY_Z);
    if (rFromTray <= 1.98) {
      let bestSlot: Slot | null = null;
      let bestDist = 0.92;
      for (const slot of SLOTS) {
        const [ox, oy] = SLOT_OFFSETS[slot];
        const sx = ox * SCALE;
        const sz = TRAY_Z + oy * SCALE;
        const d = Math.hypot(trayHit.x - sx, trayHit.z - sz);
        if (d < bestDist) {
          bestDist = d;
          bestSlot = slot;
        }
      }
      if (bestSlot) return { kind: "slot", slot: bestSlot };
    }
  }

  // 3. Check empty space on the front resting mat (to return a held offering off the tray).
  const matFloor = atY(0.03);
  if (matFloor && Math.abs(matFloor.x) <= 3.85 && Math.abs(matFloor.z - MAT_Z) <= 0.9) {
    return { kind: "mat" };
  }
  return null;
}

/**
 * Photorealistic live 3D close-up of the upstairs ancestral altar lacquer tray and all five
 * real PBR offerings (reusing OfferingModels + CloseUpStage, matching GateLockCloseUp and
 * HallClockCloseUp). Every offering is shown in its true 3D materials under flickering candlelight.
 */
export class BetelTrayCloseUp {
  readonly scene: Scene;
  readonly ready: Promise<void>;
  private readonly stage: CloseUpStage;
  private readonly warmFill: PointLight;
  private readonly items = new Map<Offering, TransformNode>();
  private readonly itemGoals = new Map<Offering, Vector3>();
  private readonly itemVisible = new Map<Offering, boolean>();
  private readonly unplacedVisible = new Set<Offering>();
  private traySnapshot: Readonly<Tray> = {};
  private readonly slotCenters = new Map<Slot, Vector3>();
  private readonly slotRings = new Map<Slot, { mesh: Mesh; mat: StandardMaterial }>();
  private readonly ringTex: DynamicTexture;
  private held: Offering | null = null;
  private hovered: BetelPickTarget = null;
  private focusedSlot: Slot | null = null;
  private wrongSlots = new Set<Slot>();
  private time = 0;

  constructor(
    engine: AbstractEngine,
    private readonly still: boolean,
  ) {
    const stage = (this.stage = new CloseUpStage(engine, "betel", 0.2));
    const scene = (this.scene = stage.scene);

    // Warm overhead altar-candle fill so leaf veins, marbled areca cuts, brass patina, and wax shine clearly
    this.warmFill = new PointLight("betel_altar_fill", new Vector3(1.8, 5.2, -1.6), scene);
    this.warmFill.diffuse = new Color3(1.0, 0.78, 0.48);
    this.warmFill.specular = new Color3(1.0, 0.86, 0.62);
    this.warmFill.intensity = 22;
    this.warmFill.range = 18;

    const models = new OfferingModels(scene);

    // Dark aged Cambodian teak altar stand surface
    const tableMat = new PBRMaterial("M_betel_cu_table", scene);
    const bc = new Texture(villageBrandTextureUrl("al_teak_bc"), scene);
    bc.uScale = 3.2;
    bc.vScale = 3.2;
    bc.anisotropicFilteringLevel = 8;
    const norm = new Texture(villageBrandTextureUrl("al_teak_n"), scene);
    norm.uScale = 3.2;
    norm.vScale = 3.2;
    norm.level = 1.2;
    tableMat.albedoTexture = bc;
    tableMat.bumpTexture = norm;
    tableMat.albedoColor = Color3.FromHexString("#6b533e").toLinearSpace();
    tableMat.roughness = 0.74;
    tableMat.metallic = 0.02;
    tableMat.reflectionTexture = stage.reflection;
    tableMat.maxSimultaneousLights = 4;

    const table = CreateBox("betel_cu_table", { width: 22, height: 0.4, depth: 18 }, scene);
    table.position.set(0, -0.2, 0);
    table.material = tableMat;
    table.receiveShadows = true;
    table.isPickable = false;

    // Subtle dark woven resting runner in front of the lacquer tray for unplaced offerings
    const matRunner = CreateBox("betel_mat_return", { width: 7.4, height: 0.04, depth: 1.55 }, scene);
    matRunner.position.set(0, 0.01, MAT_Z);
    const runnerMat = new PBRMaterial("M_betel_cu_runner", scene);
    runnerMat.albedoColor = Color3.FromHexString("#2b1c15").toLinearSpace();
    runnerMat.roughness = 0.92;
    runnerMat.metallic = 0;
    runnerMat.maxSimultaneousLights = 4;
    matRunner.material = runnerMat;
    matRunner.receiveShadows = true;
    matRunner.isPickable = true;

    // Real 3D turned lacquer tray (`ជើងពាន`)
    const trayNode = models.make("betel_tray");
    trayNode.scaling.setAll(SCALE);
    trayNode.position.set(0, 0, TRAY_Z);
    for (const m of trayNode.getChildMeshes()) {
      m.isPickable = false;
      m.receiveShadows = true;
      stage.castShadows(m);
      if (m.material instanceof PBRMaterial) m.material.reflectionTexture = stage.reflection;
    }

    // Soft circular focus ring texture (hidden by default; softly glows only on hover/focus/wrong)
    this.ringTex = new DynamicTexture("T_betel_cu_ring", 128, scene, true);
    const ctx = this.ringTex.getContext();
    ctx.clearRect(0, 0, 128, 128);
    ctx.strokeStyle = "#f2d699";
    ctx.shadowColor = "rgba(242, 214, 153, 0.75)";
    ctx.shadowBlur = 8;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(64, 64, 54, 0, Math.PI * 2);
    ctx.stroke();
    this.ringTex.hasAlpha = true;
    this.ringTex.update();

    // 5 real spatial spots on the lacquer tray
    for (const slot of SLOTS) {
      const [dx, dy] = SLOT_OFFSETS[slot];
      // Screen-aligned view looking north (+Z = back, -Z = front, -X = left, +X = right)
      const cx = dx * SCALE;
      const cz = TRAY_Z + dy * SCALE;
      const cy = traySurfaceY(Math.hypot(dx, dy));
      this.slotCenters.set(slot, new Vector3(cx, cy, cz));

      const ring = CreateDisc(
        `betel_slot_${slot}`,
        { radius: 0.52, tessellation: 28 },
        scene,
      );
      ring.rotation.x = Math.PI / 2;
      ring.position.set(cx, cy + 0.015, cz);
      const mat = new StandardMaterial(`M_betel_slot_${slot}`, scene);
      mat.disableLighting = true;
      mat.diffuseTexture = this.ringTex;
      mat.useAlphaFromDiffuseTexture = true;
      mat.diffuseColor = Color3.Black();
      mat.emissiveTexture = this.ringTex;
      mat.emissiveColor = new Color3(0.95, 0.8, 0.52);
      mat.alpha = 0;
      ring.material = mat;
      ring.isPickable = true;
      this.slotRings.set(slot, { mesh: ring, mat });
    }

    // Build all 5 real 3D offerings (each moves smoothly between the front mat and any plate spot)
    for (const offering of OFFERINGS) {
      const holder = new TransformNode(`betel_holder_${offering}`, scene);
      const model = models.make(offering);
      model.scaling.setAll(SCALE * CLOSE_ITEM_SCALE[offering]);
      model.parent = holder;
      // Rotate incense & betel leaves gently so their full sculptural craft faces the viewer
      if (offering === "incense") model.rotation.y = 0.22;
      if (offering === "betel") model.rotation.y = 0.18;

      for (const m of model.getChildMeshes()) {
        m.isPickable = false;
        m.receiveShadows = true;
        stage.castShadows(m);
        if (m.material instanceof PBRMaterial) m.material.reflectionTexture = stage.reflection;
      }

      const startPos = new Vector3(MAT_X[offering], 0.03, MAT_Z);
      holder.position.copyFrom(startPos);
      this.items.set(offering, holder);
      this.itemGoals.set(offering, startPos.clone());
      this.itemVisible.set(offering, false);
      holder.setEnabled(false);
    }

    scene.onBeforeRenderObservable.add(() => this.update(engine.getDeltaTime() / 1000));
    this.ready = stage.whenReady();
  }

  /** Syncs all 5 real 3D offerings to match current tray placements & satchel ownership. */
  sync(
    tray: Readonly<Tray>,
    hasInSatchel: (o: Offering) => boolean,
    state: {
      held: Offering | null;
      hovered: BetelPickTarget;
      focusedSlot: Slot | null;
      wrongSlots: ReadonlySet<Slot>;
    },
    immediate = false,
  ): void {
    this.held = state.held;
    this.hovered = state.hovered;
    this.focusedSlot = state.focusedSlot;
    this.wrongSlots = new Set(state.wrongSlots);
    this.traySnapshot = tray;
    this.unplacedVisible.clear();

    for (const offering of OFFERINGS) {
      const slot = SLOTS.find((s) => tray[s] === offering);
      const owned = Boolean(slot) || hasInSatchel(offering);
      this.itemVisible.set(offering, owned);
      if (owned && !slot) this.unplacedVisible.add(offering);
      const node = this.items.get(offering)!;
      node.setEnabled(owned);
      if (!owned) continue;

      const base = slot
        ? this.slotCenters.get(slot)!.clone()
        : new Vector3(MAT_X[offering], 0.03, MAT_Z);
      if (this.held === offering) base.y += 0.44;
      this.itemGoals.set(offering, base);
      if (immediate) node.position.copyFrom(base);
    }
  }

  /** Frames the lacquer tray + front offering row cleanly on any desktop/tablet/phone aspect ratio. */
  frame(aspect: number): void {
    const viewW = aspect < 1.05 ? 7.6 : 8.6;
    const viewH = aspect < 1.05 ? 7.4 : 6.7;
    const span = Math.max(viewH, viewW / Math.max(0.55, aspect));
    const dist = span / (2 * Math.tan(FOV / 2));
    // Elevated 52° view looking gently down onto the lacquer tray and front offering row
    const pitch = (52 * Math.PI) / 180;
    const target = new Vector3(0, 0.12, -0.35);
    this.stage.camera.position.set(
      0,
      target.y + Math.sin(pitch) * dist,
      target.z - Math.cos(pitch) * dist,
    );
    this.stage.camera.setTarget(target);
  }

  /** Raycasts screen coordinates (0..1) into the live 3D offerings, tray spots, or return mat. */
  pick(u: number, v: number): BetelPickTarget {
    const ray = this.stage.ray(u, v);
    return pickBetelTarget(ray.origin, ray.direction, this.unplacedVisible);
  }

  /** Projects a tray slot or offering into viewport pixel coordinates for clean floating labels. */
  projectTarget(target: BetelPickTarget, width: number, height: number): [number, number] | null {
    if (!target || target.kind === "mat") return null;
    const world =
      target.kind === "slot"
        ? this.slotCenters.get(target.slot)
        : this.items.get(target.offering)?.position;
    if (!world) return null;
    const vp = this.stage.camera.viewport.toGlobal(width, height);
    const projected = Vector3.Project(
      world.add(new Vector3(0, target.kind === "offering" ? 0.06 : 0.04, -0.45)),
      Matrix.Identity(),
      this.scene.getTransformMatrix(),
      vp,
    );
    return [projected.x, projected.y];
  }

  /** Projects each of the 5 tray spots so micro-labels can sit unobtrusively beside the real plate. */
  projectSlot(slot: Slot, width: number, height: number): [number, number] | null {
    const center = this.slotCenters.get(slot);
    if (!center) return null;
    const vp = this.stage.camera.viewport.toGlobal(width, height);
    const projected = Vector3.Project(
      center.add(new Vector3(0, 0.04, 0)),
      Matrix.Identity(),
      this.scene.getTransformMatrix(),
      vp,
    );
    return [projected.x, projected.y];
  }

  dispose(): void {
    this.ringTex.dispose();
    this.stage.dispose();
  }

  private update(seconds: number): void {
    const dt = Math.min(seconds, 0.05);
    this.time += dt;
    this.stage.flicker(this.time, this.still ? 0 : 1, 1.05);
    if (!this.still) {
      this.warmFill.intensity =
        22 * (1 + 0.025 * Math.sin(this.time * 6.4) + 0.018 * Math.sin(this.time * 10.7 + 1.4));
    }

    const lerpRate = this.still ? 1 : 1 - Math.exp(-dt * 14);
    for (const offering of OFFERINGS) {
      if (!this.itemVisible.get(offering)) continue;
      const node = this.items.get(offering)!;
      const goal = this.itemGoals.get(offering)!;
      const isHoveredMat =
        this.hovered?.kind === "offering" && this.hovered.offering === offering;
      const isHoveredTray =
        this.hovered?.kind === "slot" && this.traySnapshot[this.hovered.slot] === offering;
      const hoverLift = (isHoveredMat || isHoveredTray) && this.held !== offering ? 0.1 : 0;
      const bob =
        !this.still && this.held === offering ? Math.sin(this.time * 3.6) * 0.035 : 0;
      node.position.x += (goal.x - node.position.x) * lerpRate;
      node.position.y += (goal.y + hoverLift + bob - node.position.y) * lerpRate;
      node.position.z += (goal.z - node.position.z) * lerpRate;
    }

    // Subtle candlelight feedback rings on tray spots (brighter on empty spots while holding an item)
    for (const slot of SLOTS) {
      const ref = this.slotRings.get(slot)!;
      const isWrong = this.wrongSlots.has(slot);
      const isHovered = this.hovered?.kind === "slot" && this.hovered.slot === slot;
      const isFocused = this.focusedSlot === slot;
      const holdingReady = this.held !== null;
      const isEmpty = !this.traySnapshot[slot];
      const targetAlpha = isWrong
        ? 0.94
        : isHovered || isFocused
          ? 0.92
          : holdingReady
            ? isEmpty
              ? 0.56
              : 0.22
            : isEmpty
              ? 0.14
              : 0.06;
      if (isWrong) ref.mat.emissiveColor.set(0.92, 0.28, 0.22);
      else ref.mat.emissiveColor.set(0.95, 0.8, 0.52);
      ref.mat.alpha += (targetAlpha - ref.mat.alpha) * Math.min(1, dt * 14);
    }
  }
}
