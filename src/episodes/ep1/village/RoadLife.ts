import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox, CreateBoxVertexData } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import { PhysicsMotionType } from "@babylonjs/core/Physics/v2/IPhysicsEnginePlugin";
import { PhysicsBody } from "@babylonjs/core/Physics/v2/physicsBody";
import { PhysicsShapeBox } from "@babylonjs/core/Physics/v2/physicsShape";
import type { Scene } from "@babylonjs/core/scene";
import type { Game } from "@/core/Game";
import { seededRandom } from "@/audio/synth";
import type { VillageLights } from "../act1/VillageLights";
import { wisp } from "../act1/FuneralRoom";
import { ep1AudioUrls } from "../audio/VillageAudio";
import type { VillageVoice } from "../audio/VillageVoice";
import {
  CLOSING,
  MOTO_ENGINE,
  NOODLE,
  SHOP_CLOSINGS,
  gateTravel,
  shopCloseDue,
  type ShopClosing,
} from "../data/villageHaunts";

/** The closed shops, saved: a shop that closed stays closed. */
const closedFlag = (shop: number) => `ep1.road.closed.${shop}`;

const GATE_HEIGHT = 2.04;
const BARS = 13;
/** The heights of the crossed links. */
const LINK_LEVELS = [0.42, 1.08, 1.74] as const;

/**
 * A folding iron scissor gate across a shop's doorway, hauled shut from inside: flat
 * pickets carried on a top and bottom track, joined by crossed links at three heights that
 * fold up as the pickets close together and open into X's as they spread. Packed against
 * the doorway's left jamb when open (with the gate the shop already has folded there).
 */
/** A unit box's 24 corners (four to a face, for flat normals), its normals and triangles. */
const UNIT_BOX = (() => {
  const box = CreateBoxData();
  return {
    positions: Float32Array.from(box.positions ?? []),
    normals: Float32Array.from(box.normals ?? []),
    indices: Array.from(box.indices ?? []),
  };
})();

function CreateBoxData(): VertexData {
  return CreateBoxVertexData({ size: 1 });
}

/**
 * A folding iron scissor gate across a shop's doorway, hauled shut from inside: flat
 * pickets carried on a top and bottom track, joined by crossed links at three heights that
 * fold up as the pickets close together and open into X's as they spread. Packed against
 * the doorway's left jamb when open (with the gate the shop already has folded there).
 * One mesh whose corners are moved as it closes (so the motion-blur pass sees an
 * ordinary mesh, not thin instances without their previous matrices).
 */
class FoldingGate {
  private readonly mesh: Mesh;
  private readonly root: TransformNode;
  private readonly width: number;
  private body: PhysicsBody | null = null;
  private readonly parts = BARS + LINK_LEVELS.length * (BARS - 1) * 2;
  private readonly positions: Float32Array;
  private readonly normals: Float32Array;
  private readonly scratch = new Matrix();
  private readonly turn = new Quaternion();
  private readonly at = new Vector3();
  private readonly size = new Vector3();
  private readonly p = new Vector3();
  travel = 0;

  constructor(
    private readonly scene: Scene,
    name: string,
    /** The doorway's two jambs on the deck, left (where it packs) then right. */
    left: Vector3,
    right: Vector3,
    iron: PBRMaterial,
  ) {
    this.root = new TransformNode(`${name}_gate`, scene);
    const along = right.subtract(left);
    along.y = 0;
    this.width = along.length();
    this.root.position.copyFrom(left);
    // Local x runs along the doorway, y up, z through it.
    this.root.rotation.y = Math.atan2(-along.z, along.x);
    const count = UNIT_BOX.positions.length;
    this.positions = new Float32Array(count * this.parts);
    this.normals = new Float32Array(count * this.parts);
    const indices: number[] = [];
    const corners = count / 3;
    for (let k = 0; k < this.parts; k++)
      for (const i of UNIT_BOX.indices) indices.push(i + k * corners);
    const data = new VertexData();
    data.positions = this.positions;
    data.normals = this.normals;
    data.indices = indices;
    this.mesh = new Mesh(`${name}_gate_iron`, scene);
    data.applyToMesh(this.mesh, true);
    this.mesh.parent = this.root;
    this.mesh.material = iron;
    this.mesh.isPickable = false;
    this.mesh.receiveShadows = true;
    // The track it runs in, top and bottom, across the whole doorway.
    for (const [k, y] of [0.025, GATE_HEIGHT + 0.03].entries()) {
      const rail = CreateBox(
        `${name}_gate_track_${k}`,
        { width: this.width + 0.04, height: 0.035, depth: 0.045 },
        scene,
      );
      rail.parent = this.root;
      rail.position.set(this.width / 2, y, 0);
      rail.material = iron;
      rail.isPickable = false;
    }
    this.pose(0);
  }

  /** Lays the pickets and links out for `travel` (0 packed .. 1 across the doorway). */
  pose(travel: number): void {
    this.travel = travel;
    const packed = 0.16;
    const span = packed + (this.width - 0.02 - packed) * travel;
    const gap = span / (BARS - 1);
    const reach = (this.width / (BARS - 1)) * 1.08;
    let part = 0;
    for (let i = 0; i < BARS; i++) {
      Matrix.ComposeToRef(
        this.size.set(0.022, GATE_HEIGHT, 0.012),
        this.turn.set(0, 0, 0, 1),
        this.at.set(0.011 + i * gap, GATE_HEIGHT / 2 + 0.03, 0),
        this.scratch,
      );
      this.place(part++);
    }
    // The crossed links between each pair of pickets, at three heights.
    const rise = Math.sqrt(Math.max(1e-4, reach * reach - gap * gap));
    const tilt = Math.atan2(rise, gap);
    for (const level of LINK_LEVELS)
      for (let i = 0; i < BARS - 1; i++)
        for (const sign of [-1, 1]) {
          Quaternion.RotationAxisToRef(Vector3.Forward(), sign * tilt, this.turn);
          Matrix.ComposeToRef(
            this.size.set(reach, 0.016, 0.006),
            this.turn,
            this.at.set(0.011 + (i + 0.5) * gap, level, sign * 0.008),
            this.scratch,
          );
          this.place(part++);
        }
    this.mesh.updateVerticesData("position", this.positions);
    this.mesh.updateVerticesData("normal", this.normals);
    this.mesh.refreshBoundingInfo();
  }

  /** Writes the unit box, moved by `scratch`, into part `k` of the mesh. */
  private place(k: number): void {
    const src = UNIT_BOX.positions,
      nrm = UNIT_BOX.normals;
    const base = k * src.length;
    const m = this.scratch;
    for (let i = 0; i < src.length; i += 3) {
      Vector3.TransformCoordinatesFromFloatsToRef(src[i], src[i + 1], src[i + 2], m, this.p);
      this.positions[base + i] = this.p.x;
      this.positions[base + i + 1] = this.p.y;
      this.positions[base + i + 2] = this.p.z;
      Vector3.TransformNormalFromFloatsToRef(nrm[i], nrm[i + 1], nrm[i + 2], m, this.p);
      this.p.normalize();
      this.normals[base + i] = this.p.x;
      this.normals[base + i + 1] = this.p.y;
      this.normals[base + i + 2] = this.p.z;
    }
  }

  /** Across and fastened: it now stops anyone going in. */
  lock(): void {
    if (this.body) return;
    this.root.computeWorldMatrix(true);
    const world = new TransformNode(`${this.root.name}_body`, this.scene);
    Vector3.TransformCoordinatesFromFloatsToRef(
      this.width / 2,
      GATE_HEIGHT / 2,
      0,
      this.root.getWorldMatrix(),
      world.position,
    );
    world.rotationQuaternion = Quaternion.FromEulerAngles(0, this.root.rotation.y, 0);
    world.metadata = { surface: "metal" };
    const body = new PhysicsBody(world, PhysicsMotionType.STATIC, false, this.scene);
    body.shape = new PhysicsShapeBox(
      Vector3.Zero(),
      Quaternion.Identity(),
      new Vector3(this.width, GATE_HEIGHT, 0.12),
      this.scene,
    );
    this.body = body;
  }
}

interface Closing {
  spec: ShopClosing;
  gate: FoldingGate | null;
  started: number;
  done: boolean;
  glows: AbstractMesh[];
}

/**
 * Beat 1: the road. Every shop open and lit and nobody in any of them, everything left
 * as it was: the noodle stall's pot steaming on its stove, a cigarette burning down in a
 * tin ashtray on the table by the lamp, an engine on the moto shop's bench ticking as it
 * cools. As Sora walks the road, the keepers close up ahead of her, never seen: a light
 * goes off inside, an iron gate is dragged shut across the doorway.
 * Far off over the fields, the funeral's loudspeakers carry the monks' chanting.
 */
export class RoadLife {
  private readonly closings: Closing[] = [];
  private readonly iron: PBRMaterial;
  private time = 0;
  private lastClosed = -Infinity;
  private shutter: StaticSound | null = null;
  private engine: StaticSound | null = null;
  private engineHeard = false;
  private readonly ember: StandardMaterial;
  private readonly forward = new Vector3();
  private readonly steam: ParticleSystem;
  private readonly smoke: ParticleSystem;
  private readonly rand = seededRandom(19330);

  constructor(
    private readonly game: Game,
    private readonly lights: VillageLights,
    private readonly voice: VillageVoice | null = null,
  ) {
    const scene = game.scene;
    this.iron = new PBRMaterial("M_road_gate_iron", scene);
    // Black paint gone to rust along the edges: dark, dull, hardly a gleam.
    this.iron.albedoColor = new Color3(0.05, 0.034, 0.024);
    this.iron.metallic = 0.3;
    this.iron.roughness = 0.78;
    this.iron.environmentIntensity = 0.35;
    this.iron.maxSimultaneousLights = 8;
    for (const spec of SHOP_CLOSINGS) {
      const glows = scene.meshes.filter((m) =>
        new RegExp(`^vroad_shop_${spec.shop}_(win_glow|bulb)`).test(m.name),
      );
      const gate = spec.gate ? this.makeGate(spec) : null;
      const closing: Closing = { spec, gate, started: -1, done: false, glows };
      this.closings.push(closing);
      if (game.flags.get(closedFlag(spec.shop), false)) this.closeAtOnce(closing);
    }

    const texture = wisp(scene);
    this.steam = this.vapour(scene, "road_noodle_steam", texture, NOODLE.pot, false);
    // The cigarette on the ashtray's rim, the ember at its tip, the smoke a thin thread.
    this.ember = new StandardMaterial("M_road_cigarette_ember", scene);
    this.ember.disableLighting = true;
    this.ember.emissiveColor = new Color3(1, 0.32, 0.08);
    const tip = this.cigarette(scene, this.ember);
    this.smoke = this.vapour(scene, "road_cigarette_smoke", texture, tip, true);
  }

  async load(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    const [shutter, engine] = await Promise.all([
      audio.load(ep1AudioUrls("sfx_ep1_village_shutter")),
      audio.load(ep1AudioUrls("sfx_ep1_village_engine_tick")),
    ]);
    if (shutter)
      this.shutter = await audio.spatialSound("road_shutter", shutter, "sfx", Vector3.Zero(), {
        minDistance: 3,
        maxDistance: 60,
        volume: 0.75,
      });
    if (engine)
      this.engine = await audio.spatialSound("road_engine_tick", engine, "sfx", MOTO_ENGINE, {
        minDistance: 1.2,
        maxDistance: 16,
        volume: 0.55,
      });
  }

  update(dt: number): void {
    this.time += dt;
    const g = this.game;
    const feet = g.player.feet;
    const near = feet.z > 30;
    this.steam.emitRate = near ? 11 : 0;
    this.smoke.emitRate = near ? 7 : 0;
    // The ember breathes as a cigarette does left alone: a slow glow, now and then brighter.
    const breath = 0.72 + 0.18 * Math.sin(this.time * 1.7) + 0.1 * Math.sin(this.time * 4.3);
    this.ember.emissiveColor.set(breath, 0.24 * breath, 0.05 * breath);

    if (!this.engineHeard && Vector3.Distance(feet, MOTO_ENGINE) < 13) {
      this.engineHeard = true;
      this.engine?.play();
    }

    g.camera.getDirectionToRef(Vector3.Forward(), this.forward);
    for (const closing of this.closings) {
      if (closing.done) continue;
      if (closing.started < 0) {
        if (
          !g.cutscene &&
          shopCloseDue(
            feet,
            this.forward,
            closing.spec.door,
            this.time,
            this.time - this.lastClosed,
          )
        ) {
          closing.started = this.time;
          this.lastClosed = this.time;
          // Only one keeper at a time.
          break;
        }
        continue;
      }
      this.step(closing, this.time - closing.started);
    }
  }

  /** How many shops have closed for the night. */
  get closedCount(): number {
    return this.closings.filter((c) => c.done).length;
  }

  /** Development review: a shop starts closing now, wherever Sora is. */
  closeNow(shop: number): void {
    const closing = this.closings.find((c) => c.spec.shop === shop);
    if (!closing || closing.started >= 0) return;
    closing.started = this.time;
    this.lastClosed = this.time;
  }

  private step(closing: Closing, t: number): void {
    const { spec } = closing;
    const inside = `vroad_shop_in_${spec.shop}`;
    if (t >= CLOSING.lightIn) {
      this.lights.practicalLevels.set(inside, 0);
      for (const m of closing.glows) if (/win_glow/.test(m.name)) m.isVisible = false;
    }
    if (closing.gate) {
      const since = t - CLOSING.gateFrom;
      if (since >= 0 && closing.gate.travel === 0 && this.shutter) {
        this.shutter.spatial.position = spec.door.add(new Vector3(0, 1.1, 0));
        this.shutter.playbackRate = 0.94 + this.rand() * 0.1;
        this.shutter.play();
      }
      if (
        since >= 0.5 &&
        !this.game.flags.get("ep1.voice.firstShopGate", false) &&
        !this.game.cutscene
      ) {
        this.game.flags.set("ep1.voice.firstShopGate", true);
        void this.voice?.say("E1-V01-SHOP", { yieldIfActive: true });
      }
      if (since >= 0) closing.gate.pose(Math.max(0.0001, gateTravel(since)));
      if (since >= CLOSING.gateTakes) closing.gate.lock();
    }
    // The porch lamp over the step stays on, as shop lamps do all night.
    if (t >= CLOSING.done) {
      for (const m of closing.glows) m.isVisible = false;
      closing.done = true;
      this.game.flags.set(closedFlag(spec.shop), true);
    }
  }

  private closeAtOnce(closing: Closing): void {
    closing.done = true;
    closing.started = 0;
    this.lights.practicalLevels.set(`vroad_shop_in_${closing.spec.shop}`, 0);
    for (const m of closing.glows) m.isVisible = false;
    closing.gate?.pose(1);
    closing.gate?.lock();
  }

  /** The gate from the shop's own front-wall colliders: its doorway between their ends. */
  private makeGate(spec: ShopClosing): FoldingGate | null {
    const scene = this.game.scene;
    const a = scene.getMeshByName(`col_vroad_shop_${spec.shop}_front_a`);
    const b = scene.getMeshByName(`col_vroad_shop_${spec.shop}_front_b`);
    if (!a || !b) return null;
    a.computeWorldMatrix(true);
    b.computeWorldMatrix(true);
    const ba = a.getBoundingInfo().boundingBox;
    const bb = b.getBoundingInfo().boundingBox;
    // Each piece's end nearest the other is the doorway's jamb.
    const ends = (box: typeof ba, other: Vector3) => {
      const c = box.centerWorld;
      const e = box.extendSizeWorld;
      const dir = Math.sign(other.x - c.x);
      return new Vector3(
        c.x + dir * e.x,
        0,
        c.z + (other.z - c.z) * (e.x / Math.abs(other.x - c.x || 1)),
      );
    };
    const ja = ends(ba, bb.centerWorld);
    const jb = ends(bb, ba.centerWorld);
    const floor = spec.door.y;
    ja.y = jb.y = floor;
    // It packs against the jamb nearer the shop's own folded gate: the lower x.
    const [left, right] = ja.x < jb.x ? [ja, jb] : [jb, ja];
    return new FoldingGate(scene, `road_shop_${spec.shop}`, left, right, this.iron);
  }

  /** A tin ashtray on the stall's table, a cigarette laid across its rim, burning down. */
  private cigarette(scene: Scene, ember: StandardMaterial): Vector3 {
    const at = NOODLE.ashtray;
    const tin = new PBRMaterial("M_road_ashtray_tin", scene);
    tin.albedoColor = new Color3(0.34, 0.33, 0.3);
    tin.metallic = 0.85;
    tin.roughness = 0.42;
    tin.maxSimultaneousLights = 8;
    const tray = CreateCylinder(
      "road_ashtray",
      { height: 0.018, diameterTop: 0.11, diameterBottom: 0.09, tessellation: 28 },
      scene,
    );
    tray.position.set(at.x, at.y + 0.009, at.z);
    tray.material = tin;
    const ashMaterial = new PBRMaterial("M_road_ash", scene);
    ashMaterial.albedoColor = new Color3(0.42, 0.4, 0.37);
    ashMaterial.roughness = 1;
    ashMaterial.maxSimultaneousLights = 8;
    const ash = CreateCylinder(
      "road_ashtray_ash",
      { height: 0.004, diameter: 0.07, tessellation: 20 },
      scene,
    );
    ash.position.set(at.x, at.y + 0.016, at.z);
    ash.material = ashMaterial;
    const paper = new PBRMaterial("M_road_cigarette_paper", scene);
    paper.albedoColor = new Color3(0.86, 0.84, 0.78);
    paper.roughness = 0.8;
    paper.maxSimultaneousLights = 8;
    const stick = CreateCylinder(
      "road_cigarette",
      { height: 0.062, diameter: 0.0078, tessellation: 12 },
      scene,
    );
    stick.material = paper;
    // Across the rim, the lit end out over the table, tipped down a little.
    stick.rotation.set(0, 0.6, Math.PI / 2 - 0.12);
    stick.position.set(at.x + 0.05, at.y + 0.022, at.z + 0.02);
    const tipAt = new Vector3(at.x + 0.081, at.y + 0.026, at.z + 0.039);
    const glow = CreateSphere("road_cigarette_ember", { diameter: 0.0082, segments: 8 }, scene);
    glow.position.copyFrom(tipAt);
    glow.scaling.set(1, 1, 0.6);
    glow.material = ember;
    for (const m of [tray, ash, stick, glow]) m.isPickable = false;
    return tipAt.add(new Vector3(0, 0.006, 0));
  }

  /** Steam off the pot, or a cigarette's thread of smoke. */
  private vapour(
    scene: Scene,
    name: string,
    texture: ParticleSystem["particleTexture"],
    at: Vector3,
    thin: boolean,
  ): ParticleSystem {
    const ps = new ParticleSystem(name, thin ? 70 : 90, scene);
    ps.particleTexture = texture;
    ps.emitter = at.clone();
    const r = thin ? 0.002 : 0.09;
    ps.minEmitBox.set(-r, 0, -r);
    ps.maxEmitBox.set(r, 0.01, r);
    ps.direction1 = new Vector3(-0.05, 1, -0.05);
    ps.direction2 = new Vector3(0.05, 1, 0.05);
    ps.minEmitPower = thin ? 0.05 : 0.12;
    ps.maxEmitPower = thin ? 0.09 : 0.22;
    ps.minLifeTime = thin ? 3.5 : 2.2;
    ps.maxLifeTime = thin ? 5.5 : 3.6;
    ps.addSizeGradient(0, thin ? 0.006 : 0.08);
    ps.addSizeGradient(0.4, thin ? 0.035 : 0.22);
    ps.addSizeGradient(1, thin ? 0.16 : 0.5);
    ps.minAngularSpeed = -0.6;
    ps.maxAngularSpeed = 0.6;
    ps.maxInitialRotation = Math.PI * 2;
    const c = thin ? [0.62, 0.62, 0.64] : [0.8, 0.8, 0.8];
    ps.addColorGradient(0, new Color4(c[0], c[1], c[2], 0));
    ps.addColorGradient(0.12, new Color4(c[0], c[1], c[2], thin ? 0.16 : 0.1));
    ps.addColorGradient(0.6, new Color4(c[0], c[1], c[2], thin ? 0.07 : 0.05));
    ps.addColorGradient(1, new Color4(c[0], c[1], c[2], 0));
    ps.addVelocityGradient(0, 1);
    ps.addVelocityGradient(0.5, 0.5);
    ps.addVelocityGradient(1, 0.2);
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.emitRate = 0;
    ps.start();
    return ps;
  }
}
