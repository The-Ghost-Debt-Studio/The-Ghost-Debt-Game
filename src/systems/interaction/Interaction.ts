import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { Material } from "@babylonjs/core/Materials/material";
import { MultiMaterial } from "@babylonjs/core/Materials/multiMaterial";
import { InteractionHint } from "./InteractionHint";
import type { Node } from "@babylonjs/core/node";
import { Ray } from "@babylonjs/core/Culling/ray";
import { Color4 } from "@babylonjs/core/Maths/math.color";
import "@babylonjs/core/Rendering/edgesRenderer";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { EventBus } from "@/core/EventBus";
import type { GameEvents } from "@/core/events";

/** How far Sora can reach to use something, in metres (covers floor & low-table pickups while standing). */
const REACH = 2.2;
/**
 * Small things need not sit exactly under the centre of the view: anything whose outline is
 * within this angle of it, in reach and in plain sight, can be focused.
 */
const SLACK = (5 * Math.PI) / 180;
/** Things smaller than this (as seen, half-angle) get the wider slack below. */
const TINY = (2.5 * Math.PI) / 180;
const SLACK_TINY = (7 * Math.PI) / 180;

/** Warm ivory complements the lamp and remains legible on dark wood. */
const OUTLINE = new Color4(0.82, 0.74, 0.57, 0);
/** Faces meeting at more than this angle's cosine apart draw a line (0.95: about 18°). */
const EDGE_EPSILON = 0.95;
const EDGE_PIXELS = 1.35;
const FADE_SECONDS = 0.14;

interface Target {
  id: string;
  meshes: AbstractMesh[];
  hintMeshes: AbstractMesh[];
  /** How much of the warm light its faces take (0–1); the contour is always whole. */
  glow: number;
}

/** Every mesh under `node`, and the node itself if it is one. */
export function meshesOf(node: Node): AbstractMesh[] {
  const own = "getTotalVertices" in node ? [node as AbstractMesh] : [];
  return [...own, ...node.getChildMeshes(false)].filter((m) => m.getTotalVertices() > 0);
}

/** Excludes contact-shadow planes, invisible pickup boxes, and unpickable overlay decals from focus outlines. */
function isHintableMesh(mesh: AbstractMesh): boolean {
  if (mesh.isDisposed() || !mesh.isEnabled() || !mesh.isVisible || mesh.visibility <= 0)
    return false;
  if (mesh.name.endsWith("_contact_shadow")) return false;
  const mat = mesh.material;
  if (mat && (mat.alpha === 0 || (mat.disableDepthWrite && !mesh.isPickable))) return false;
  return true;
}

/**
 * The object at the centre of the view, within reach and not hidden behind a
 * wall, is focused: it gets a warm rim and ivory contour and `interact:focus`. E uses
 * it (`interact:use`). There is no crosshair (Controls and Interface, section 3).
 */
export class Interaction {
  /** Off while a scripted moment, the satchel or the sketchbook has the player's hands. */
  active = true;
  /** Which targets can be focused right now (P02: only the illustration). */
  allow: (id: string) => boolean = () => true;
  /**
   * Is something the ray cannot pick between the eye and this point? The village's house
   * walls are drawn in merged batches, which rays pass through.
   */
  obstructed: (from: Vector3, to: Vector3) => boolean = () => false;
  /** Wraps the announcement of a new focus, so the prompts it brings up are known as such. */
  announce: (id: string, emit: () => void) => void = (_id, emit) => emit();
  /** How far the nearest solid thing straight ahead is (m), or Infinity beyond reach. */
  distance = Infinity;
  /**
   * When E is pressed with nothing in focus, use the nearest usable thing within this
   * many degrees of the centre of the view instead (0: off). Areas where every press
   * should count (the studio's packing) turn it on.
   */
  pressAssistDegrees = 0;

  private readonly targets = new Map<string, Target>();
  private readonly byMesh = new Map<number, Target>();
  private focused: Target | null = null;
  private readonly hintStrength = new Map<AbstractMesh, number>();
  private readonly hintedMaterials = new WeakSet<Material>();
  private readonly viewPosition = Vector3.Zero();
  private readonly scratchTo = Vector3.Zero();
  private readonly reducedMotion =
    typeof matchMedia === "function" ? matchMedia("(prefers-reduced-motion: reduce)") : null;
  private readonly ray = new Ray(Vector3.Zero(), Vector3.Forward(), REACH);
  private readonly sight = new Ray(Vector3.Zero(), Vector3.Forward(), REACH);
  private cssHeight = 0;
  private resizeObserver: ResizeObserver | null = null;
  private readonly candidates: {
    target: Target;
    score: number;
    centre: Vector3;
    distance: number;
    radius: number;
  }[] = [];
  /** Solid things: what the ray can see and be stopped by. Pickup volumes are not solid. */
  private readonly solidPredicate = (m: AbstractMesh) => {
    if (!m.isPickable || !m.isVisible || m.renderingGroupId !== 0 || !m.isEnabled()) return false;
    if ((m.visibility <= 0.01 || m.material?.alpha === 0) && this.byMesh.has(m.uniqueId))
      return false;
    const s = m.getBoundingInfo().boundingSphere;
    const o = this.ray.origin;
    const dx = s.centerWorld.x - o.x;
    const dy = s.centerWorld.y - o.y;
    const dz = s.centerWorld.z - o.z;
    const maxR = this.ray.length + s.radiusWorld;
    return dx * dx + dy * dy + dz * dz <= maxR * maxR;
  };
  constructor(
    private readonly scene: Scene,
    private readonly camera: Camera,
    private readonly bus: EventBus<GameEvents>,
  ) {
    const canvas = scene.getEngine().getRenderingCanvas();
    if (canvas) {
      this.cssHeight = canvas.clientHeight;
      if (typeof ResizeObserver !== "undefined") {
        this.resizeObserver = new ResizeObserver((entries) => {
          const box = entries[entries.length - 1]?.contentRect;
          this.cssHeight = box ? box.height : canvas.clientHeight;
        });
        this.resizeObserver.observe(canvas);
        scene.onDisposeObservable.addOnce(() => {
          this.resizeObserver?.disconnect();
          this.resizeObserver = null;
        });
      }
    }
  }

  get focus(): string | null {
    return this.focused?.id ?? null;
  }

  /** Makes the whole node usable. Large props may limit the visual cue to a
   * small detail without narrowing their reach or interaction ray, or take less of its
   * light (`glow`): in a dark room it would bleach a whole cabinet white. */
  add(
    id: string,
    node: Node | AbstractMesh[],
    hintMeshes?: readonly AbstractMesh[],
    glow = 1,
  ): void {
    this.remove(id);
    const meshes = Array.isArray(node) ? node : meshesOf(node);
    const visualMeshes = meshes.filter(
      (m) =>
        !m.name.endsWith("_contact_shadow") && !(m.material?.disableDepthWrite && !m.isPickable),
    );
    const target: Target = {
      id,
      meshes,
      glow,
      hintMeshes: hintMeshes ? visualMeshes.filter((m) => hintMeshes.includes(m)) : visualMeshes,
    };
    this.targets.set(id, target);
    for (const mesh of meshes) {
      this.byMesh.set(mesh.uniqueId, target);
    }
    for (const mesh of target.hintMeshes) this.prepareMaterial(mesh.material);
  }

  remove(id: string): void {
    const target = this.targets.get(id);
    if (!target) return;
    if (this.focused === target) this.setFocus(null);
    for (const mesh of target.meshes) {
      if (this.byMesh.get(mesh.uniqueId) === target) {
        this.byMesh.delete(mesh.uniqueId);
        this.clearHint(mesh);
      }
    }
    this.targets.delete(id);
  }

  update(): void {
    if (!this.active) {
      this.setFocus(null);
      this.distance = Infinity;
      // Menus, books and cutscenes take over immediately, without a lingering cue.
      for (const mesh of this.hintStrength.keys()) this.clearHint(mesh);
      return;
    }
    this.camera.getForwardRayToRef(this.ray, REACH);
    // Pick everything solid, so a wall between Sora and an object hides it. Invisible pickup
    // volumes are not solid: they would catch the ray in front of what she is looking at.
    const hit = this.scene.pickWithRay(this.ray, this.solidPredicate);
    this.distance = hit?.pickedMesh ? hit.distance : Infinity;
    const hitMesh = hit?.pickedMesh ?? null;
    const behindWall = !!hit?.pickedPoint && this.obstructed(this.ray.origin, hit.pickedPoint);
    const target = hitMesh && !behindWall ? this.byMesh.get(hitMesh.uniqueId) : undefined;
    let resolved: Target | null;
    if (target && this.allow(target.id)) {
      // If a small foreground pickup sits on or directly in front of a large target
      // (such as the candle/incense on the ancestral altar cabinet), let aim-assist
      // prefer the closer small item instead of letting the cabinet steal focus.
      const hitRadius = hitMesh ? hitMesh.getBoundingInfo().boundingSphere.radiusWorld : 0;
      const foreground =
        hitRadius > 0.35 ? this.nearMiss(this.distance, target, hitRadius * 0.65, 0.6) : null;
      resolved = foreground ?? target;
    } else {
      resolved = this.nearMiss(this.distance);
    }
    this.setFocus(resolved);
    if (this.hintStrength.size > 0) this.updateHints();
  }

  /**
   * The usable thing the view is aimed at best, in reach, not behind whatever the ray hit
   * (`blocked` metres away) and not hidden behind anything else. Each thing is judged by how
   * far the aim is from its outline as seen, for its size: a pinch of incense needs the
   * aim on it or just beside it, a cabinet takes it anywhere over its face, and of two
   * things side by side the one the aim is nearer the middle of wins. Tiny things get a
   * little more slack, and the thing already in focus keeps it until another is clearly
   * better, so the prompt does not flicker between neighbours.
   */
  private nearMiss(
    blocked: number,
    exclude: Target | null = null,
    maxRadius = Infinity,
    slackScale = 1,
  ): Target | null {
    const eye = this.ray.origin,
      forward = this.ray.direction;
    const reachSq = (REACH + 0.25) * (REACH + 0.25);
    const found = this.candidates;
    found.length = 0;
    for (const target of this.targets.values()) {
      if (target === exclude || !this.allow(target.id)) continue;
      // Judge a thing by what can be seen of it; a bare pickup volume stands in for nothing.
      let seen = false;
      for (const mesh of target.meshes) if (this.isSeenMesh(mesh)) seen = true;
      let bestScore = Infinity;
      let bestDistance = 0;
      let bestRadius = 0;
      let bestCentre: Vector3 | null = null;
      for (const mesh of target.meshes) {
        if (!mesh.isEnabled() || mesh.isDisposed()) continue;
        if (seen && !this.isSeenMesh(mesh)) continue;
        const sphere = mesh.getBoundingInfo().boundingSphere;
        const r = sphere.radiusWorld;
        if (r > maxRadius) continue;
        const c = sphere.centerWorld;
        const dx = c.x - eye.x;
        const dy = c.y - eye.y;
        const dz = c.z - eye.z;
        const distSq = dx * dx + dy * dy + dz * dz;
        if (distSq > reachSq || distSq < 1e-8) continue;
        const distance = Math.sqrt(distSq);
        if (distance - r > REACH || distance - r > blocked + 0.05) continue;
        const cos = (dx * forward.x + dy * forward.y + dz * forward.z) / distance;
        if (cos <= 0) continue;
        const off = Math.acos(Math.min(1, cos));
        const size = Math.asin(Math.min(1, r / distance));
        const slack = (size < TINY ? SLACK_TINY : SLACK) * slackScale;
        const outside = off - size;
        if (outside > slack) continue;
        // 0 at the middle, about 1 at the outline, 2 at the edge of the slack.
        const score =
          outside <= 0 ? off / Math.max(size, 1e-4) : 1 + outside / Math.max(slack, 1e-4);
        if (score < bestScore) {
          bestScore = score;
          bestDistance = distance;
          bestRadius = r;
          bestCentre = c;
        }
      }
      if (!bestCentre) continue;
      // The one already in focus holds it against a near tie.
      if (target === this.focused) bestScore = bestScore * 0.8 - 0.1;
      found.push({
        target,
        score: bestScore,
        centre: bestCentre,
        distance: bestDistance,
        radius: bestRadius,
      });
    }
    found.sort((a, b) => a.score - b.score);
    for (const { target, centre, distance, radius } of found) {
      if (this.obstructed(eye, centre)) continue;
      this.sight.origin.copyFrom(eye);
      this.scratchTo
        .copyFrom(centre)
        .subtractInPlace(eye)
        .scaleInPlace(1 / distance);
      this.sight.direction.copyFrom(this.scratchTo);
      this.sight.length = distance;
      const view = this.scene.pickWithRay(this.sight, this.solidPredicate);
      const first = view?.pickedMesh ? this.byMesh.get(view.pickedMesh.uniqueId) : undefined;
      if (
        view?.pickedMesh &&
        first !== target &&
        first !== exclude &&
        view.distance < distance - radius
      )
        continue;
      return target;
    }
    return null;
  }

  /** Drawn and opaque enough to be seen: not a pickup volume, a shadow pad or a hidden part. */
  private isSeenMesh(mesh: AbstractMesh): boolean {
    if (!mesh.isEnabled() || mesh.isDisposed() || !mesh.isVisible || mesh.visibility <= 0.01)
      return false;
    if (mesh.name.endsWith("_contact_shadow")) return false;
    return (mesh.material?.alpha ?? 1) > 0.01;
  }

  /** E: uses the focused object. Returns its id, or null if nothing is in focus. */
  use(): string | null {
    if (!this.active) return null;
    const target =
      this.focused ??
      (this.pressAssistDegrees > 0
        ? this.nearMiss(
            this.distance,
            null,
            Infinity,
            Math.max(1, (this.pressAssistDegrees * Math.PI) / 180 / SLACK),
          )
        : null);
    if (!target) return null;
    const id = target.id;
    this.bus.emit("interact:use", { id });
    return id;
  }

  private prepareMaterial(material: Material | null): void {
    if (!material || this.hintedMaterials.has(material)) return;
    this.hintedMaterials.add(material);
    if (material instanceof MultiMaterial) {
      material.subMaterials.forEach((part) => this.prepareMaterial(part));
    } else if (
      material.getClassName().startsWith("PBR") ||
      material.getClassName() === "StandardMaterial"
    ) {
      new InteractionHint(material, (mesh) => {
        const strength = this.hintStrength.get(mesh);
        return strength ? strength * (this.byMesh.get(mesh.uniqueId)?.glow ?? 1) : 0;
      });
      material.markAsDirty(Material.MiscDirtyFlag);
    }
  }

  private clearHint(mesh: AbstractMesh): void {
    if (mesh.edgesRenderer) mesh.edgesRenderer.isEnabled = false;
    this.hintStrength.delete(mesh);
  }

  /**
   * Builds the contour of every target registered so far and draws it, fully transparent,
   * through the loading warm-up: the first look at a prop then neither compiles the "line"
   * shader and its pipeline (~90 ms) nor builds an edge graph mid-play. Call
   * `endOutlineWarmup` once the warm-up views have drawn. The village's ~460 contours take
   * ~0.4 s to build, so the work yields every few milliseconds to keep the loading screen alive.
   */
  async beginOutlineWarmup(): Promise<void> {
    let sliceStart = performance.now();
    for (const target of [...this.targets.values()]) {
      let edgeCount = 0;
      for (const mesh of target.hintMeshes) {
        if (performance.now() - sliceStart > 8) {
          await new Promise<void>((resolve) => setTimeout(resolve, 0));
          sliceStart = performance.now();
          if (this.scene.isDisposed) return;
        }
        if (mesh.isDisposed() || mesh.name.endsWith("_contact_shadow")) continue;
        const edges = this.ensureEdges(mesh, edgeCount);
        if (!edges) continue;
        edgeCount++;
        if (this.hintStrength.has(mesh)) continue;
        mesh.edgesColor = OUTLINE.clone();
        mesh.edgesColor.a = 0;
        edges.isEnabled = true;
      }
    }
  }

  /** Hides the contours `beginOutlineWarmup` drew; a focused target keeps its own. */
  endOutlineWarmup(): void {
    for (const target of this.targets.values())
      for (const mesh of target.hintMeshes)
        if (mesh.edgesRenderer && !this.hintStrength.has(mesh))
          mesh.edgesRenderer.isEnabled = false;
  }

  /** Cap edge-graph construction on heavily subdivided/multi-part props so first-hover never hitches. */
  private ensureEdges(mesh: AbstractMesh, edgeCount: number): AbstractMesh["edgesRenderer"] {
    // Fine work (a comb's teeth) would be all contour: the warm light alone marks it.
    if ((mesh.metadata as { glowOnly?: boolean } | null)?.glowOnly) return null;
    if (!mesh.edgesRenderer && edgeCount < 16 && mesh.getTotalVertices() <= 12000) {
      mesh.enableEdgesRendering(EDGE_EPSILON);
    }
    const edges = mesh.edgesRenderer;
    if (!edges || edges.linesIndices.length) return edges;
    // No hard edges, no contour: a new renderer starts enabled, and WebGPU warns of the
    // empty draw every frame.
    edges.isEnabled = false;
    return null;
  }

  /** All registered targets share the hint; invisible pickup volumes and shadow pads never draw. */
  private setFocus(target: Target | null): void {
    if (target === this.focused) return;
    this.focused = target;
    let edgeCount = 0;
    for (const mesh of target?.hintMeshes ?? []) {
      if (!isHintableMesh(mesh)) continue;
      this.prepareMaterial(mesh.material);
      const edges = this.ensureEdges(mesh, edgeCount);
      if (edges) {
        edgeCount++;
        mesh.edgesColor = OUTLINE.clone();
        edges.isEnabled = true;
      }
      this.hintStrength.set(mesh, this.hintStrength.get(mesh) ?? 0);
    }
    if (target) this.announce(target.id, () => this.bus.emit("interact:focus", { id: target.id }));
  }

  private updateHints(): void {
    const engine = this.scene.getEngine();
    const step = this.reducedMotion?.matches
      ? 1
      : Math.min(engine.getDeltaTime() / 1000, 0.05) / FADE_SECONDS;
    const height = this.cssHeight || engine.getRenderHeight();
    for (const [mesh, strength] of this.hintStrength) {
      const visible =
        !mesh.isDisposed() && mesh.isEnabled() && mesh.isVisible && mesh.visibility > 0;
      const focused = visible && this.byMesh.get(mesh.uniqueId) === this.focused;
      const next = focused ? Math.min(1, strength + step) : Math.max(0, strength - step);
      if (!visible || (!focused && next === 0)) {
        this.clearHint(mesh);
        continue;
      }
      this.hintStrength.set(mesh, next);
      // Match a CSS-pixel stroke at different distances and render resolutions.
      Vector3.TransformCoordinatesToRef(
        mesh.getBoundingInfo().boundingSphere.centerWorld,
        this.camera.getViewMatrix(),
        this.viewPosition,
      );
      mesh.edgesWidth =
        (EDGE_PIXELS * 100 * Math.max(0.05, Math.abs(this.viewPosition.z))) / height;
      mesh.edgesColor.a = next * 0.85;
    }
  }
}
