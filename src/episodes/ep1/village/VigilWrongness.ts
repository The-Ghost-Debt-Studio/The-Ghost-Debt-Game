import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import type { Scene } from "@babylonjs/core/scene";
import { Lean } from "@/shared/motion/lean";
import { approach, easeBetween } from "@/shared/motion/spring";
import { dropTransmission } from "@/core/areaLoader";
import type { Game } from "@/core/Game";
import { seededRandom } from "@/audio/synth";
import type { VillageLights } from "../act1/VillageLights";
import { wisp } from "../act1/FuneralRoom";
import { villageBrandTextureUrl, type VillageBrandId } from "./VillageBrandLibrary";
import { WREATH_LEAN } from "../data/funeralProps";
import {
  CLOTH,
  COFFIN,
  MONKS,
  POWER,
  SHADOW,
  SPEAKERS,
  bulbSag,
  cushionRise,
  threadPull,
} from "../data/villageHaunts";

/** Columns and rows of the cloth's grid. */
const CLOTH_GRID = { u: 34, v: 30 } as const;
/** The drawn shadow's size at 1:1 (m): a woman 1.62 m tall, with room round her. */
const SHADOW_SIZE = { width: 1.1, height: 2.2 } as const;

/** The wooden retaining cleat on the easel where Sok's picture hangs (FuneralProps.ts). */
const PORTRAIT_TOP = new Vector3(-1.5, 1.7, -16.115);
/** Easel face normal so skewed frame & marigold wreath stay 100% flush with the leaning wood slats. */
const PORTRAIT_AXIS = new Vector3(0, -Math.sin(WREATH_LEAN), Math.cos(WREATH_LEAN)).normalize();
const PORTRAIT_SKEW_BASE = 0.12;
const PORTRAIT_SKEW_SLIP = 0.145;
/** How strongly the lamp outside shows through the side cloth. */
const CLOTH_GLOW = 0.36;
/** The two vases on the monks' table: their feet, and how they tip (s, radians). */
const VASES = {
  y: 0.61,
  z: -15.95,
  foot: 0.06,
  lean: 0.34,
  out: 0.7,
  hangs: 0.9,
  falls: 0.2,
} as const;
/** The monks' cup (s): it rattles, slides across the table (MONKS); then the cushion rises. */
const CUP = { rattles: 0.9, slides: 1.1, rises: 2.3 } as const;

/**
 * Beat 3: the vigil's small wrong things, at the funeral under the house.
 * - The protective thread in front of the coffin is drawn in towards it and trembles, as
 *   though a hand pressed it from the coffin's side, while Sora looks at it; then hangs
 *   slack again.
 * - At the monks' empty places a cup of tea is still steaming, and the cushion behind
 *   their table rises slowly out of its dent, as if someone has just got up from it.
 * - A white cloth hangs between the west stilts, a hurricane lamp left burning on a pole
 *   in the yard beyond it. Once, a woman's shadow comes onto the cloth from the lamp side:
 *   huge and faint as she comes, sharper as she nears it; she stands there, then leans in,
 *   and the cloth bellies out towards Sora where her face is, breathing. Go near and the
 *   shadow draws back off it. Go round: nobody, the lamp, the grass.
 * - The loudspeakers lose their power with the bulb (POWER): the funeral Smot chanting from
 *   the courtyard horns sags and falls quiet, and the bulb stays weak for the rest of the night.
 */
export class VigilWrongness {
  private time = 0;
  private powerAt = -1;
  private threadMesh: Mesh | null = null;
  private threadBase: Float32Array | null = null;
  private threadOut: Float32Array | null = null;
  private threadWorld: Vector3[] = [];
  private threadAt = -1;
  private threadLoose = false;
  private cupNode!: TransformNode;
  private cupAt = -1;
  private cupTicks = 0;
  private leaning: {
    lean: Lean;
    start: number;
    seconds: number;
    angle: (since: number) => number;
    step: (since: number) => void;
  } | null = null;
  /** A sound of the vigil's own (VillageHorrorDirector). */
  sound: (
    kind: "woodCreak" | "panelTap" | "lockClick" | "doorPound" | "powerCut",
    at: Vector3,
    volume: number,
  ) => void = () => {};
  /** Subtle dread-score sting hook wired by VillageHorrorDirector. */
  onImpact: (kind: "drop" | "shock" | "rise", volume: number) => void = () => {};
  /** Subtle Act II/III skew on Uncle Sok's portrait once Sora leaves upstairs and returns. */
  private portraitSkew: Lean | null = null;
  private portraitSkewAngle = 0;
  private portraitSlipAt = -1;
  private portraitNoticed = false;
  private readonly portraitGaze = new Vector3();
  private readonly threadInv = new Matrix();
  private readonly threadP = new Vector3();
  private readonly threadL = new Vector3();
  private readonly cushion: Mesh;
  private readonly cushionBase: Float32Array;
  private readonly cushionOut: Float32Array;
  private cushionAt = -1;
  private readonly steam: ParticleSystem;
  private readonly cloth: Mesh;
  private readonly clothBase: Float32Array;
  private readonly clothMaterial: PBRMaterial;
  private readonly shadowShape: HTMLCanvasElement;
  private readonly clothLight: DynamicTexture;
  private shadowAt = -1;
  /** 0–1: how far the light through the cloth has taken over from the light on it. */
  private backlit = 0;
  private clothAlbedo: Color3 | null = null;
  private shadowRetreat = -1;
  /** How far out she was, and how far into the cloth, when she began to draw back. */
  private shadowFrom = 0.32;
  private shadowBreath = 0;
  private outsideLamp: PointLight | null = null;
  private bulbMeshes: { mesh: AbstractMesh; base: Color3; intensity: number }[] = [];

  constructor(
    private readonly game: Game,
    private readonly lights: VillageLights,
  ) {
    const scene = game.scene;
    // The near side of the protective thread round the coffin (the wreath's side).
    const thread = scene.getMeshByName("protective_thread_side_0");
    if (thread instanceof Mesh) this.prepareThread(thread);

    // The monks' cup, still steaming; the cushion behind their table.
    this.cup(scene);
    this.steam = this.cupSteam(scene);
    this.cushion = this.makeCushion(scene);
    this.cushionBase = Float32Array.from(this.cushion.getVerticesData("position") ?? []);
    this.cushionOut = new Float32Array(this.cushionBase.length);
    this.dentCushion(game.flags.get("ep1.haunt.monks", false) ? 1 : 0);

    // The white cotton funeral curtain between the west stilts, and the shadow that comes onto it.
    // Must be PBRMaterial (never StandardMaterial!) so physical HDR lighting & nightSight never blow it out to neon white!
    this.clothMaterial = new PBRMaterial("M_funeral_side_cloth", scene);
    this.cloth = this.makeCloth(scene, this.clothMaterial);
    this.clothBase = Float32Array.from(this.cloth.getVerticesData("position") ?? []);
    // Her shadow: painted into the lamp's light through the cotton, so it lies on the
    // cloth and follows its folds (and the bulge where her face presses).
    this.shadowShape = shadowOfAWoman();
    this.clothLight = this.clothMaterial.emissiveTexture as DynamicTexture;
    this.paintCloth(null);
  }

  async load(): Promise<void> {
    const scene = this.game.scene;
    // The bulb's own glowing glass, dimmed with its light.
    // Upgrade the monks' flat red table cloth meshes (`fu_monks_table`, `fu_monks_cloth_*`) to
    // real Poly Haven woven Khmer crimson silk brocade so `h12` reads richly instead of flat red plastic.
    const monkClothMat = new PBRMaterial("M_monks_table_silk_pbr", scene);
    const clothBc = new Texture(
      villageBrandTextureUrl("khmer_hol_silk_bc"),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    clothBc.uScale = 2.6;
    clothBc.vScale = 2.6;
    const clothN = new Texture(
      villageBrandTextureUrl("khmer_hol_silk_n"),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    clothN.uScale = 2.6;
    clothN.vScale = 2.6;
    clothN.level = 1.15;
    monkClothMat.albedoTexture = clothBc;
    monkClothMat.bumpTexture = clothN;
    monkClothMat.albedoColor = Color3.FromHexString("#7e221b").toLinearSpace();
    monkClothMat.roughness = 0.88;
    monkClothMat.sheen.isEnabled = true;
    monkClothMat.sheen.intensity = 0.3;
    monkClothMat.sheen.roughness = 0.72;
    monkClothMat.backFaceCulling = false;
    monkClothMat.twoSidedLighting = true;
    monkClothMat.maxSimultaneousLights = 8;

    for (const mesh of scene.meshes) {
      if (/^fu_monks_(table|cloth_\d+)/.test(mesh.name)) {
        mesh.material = monkClothMat;
      }
      if (/^fu_bulb/.test(mesh.name) && mesh.material instanceof PBRMaterial) {
        const own = mesh.material.clone(`${mesh.material.name}_${mesh.name}_sag`);
        mesh.material = own;
        this.bulbMeshes.push({
          mesh,
          base: own.emissiveColor.clone(),
          intensity: own.emissiveIntensity,
        });
      }
    }
    try {
      const container = await LoadAssetContainerAsync(
        `${import.meta.env.BASE_URL}assets/shared/shared_lamp.glb`,
        scene,
      );
      dropTransmission(scene, container);
      this.hangOutsideLamp(container);
    } catch (err) {
      console.warn("[VigilWrongness] the yard lamp is unavailable", err);
    }
    const dead = this.game.flags.get("ep1.haunt.speakers", false);
    if (dead) this.setBulb(POWER.level);
    if (
      this.game.flags.get("ep1.haunt.portraitSkew", false) &&
      !this.game.flags.get("ep1.seal1.broken", false)
    ) {
      this.applyPortraitSkew(PORTRAIT_SKEW_SLIP);
      this.portraitNoticed = true;
    }
  }

  /** The loudspeakers are dead for the night with the power. */
  get speakersDead(): boolean {
    return this.powerAt >= 0 || this.game.flags.get("ep1.haunt.speakers", false);
  }

  /**
   * Power reaching the courtyard funeral horn loudspeakers (1 = live, fluttering down to 0
   * over `POWER.sag` seconds as the generator fails, 0 = dead for the rest of the night).
   */
  get speakerPower(): number {
    if (this.powerAt >= 0) {
      const since = this.time - this.powerAt;
      if (since >= POWER.sag) return 0;
      const decay = Math.max(0, 1 - since / POWER.sag);
      return Math.max(0, Math.min(1, decay * bulbSag(since)));
    }
    return this.game.flags.get("ep1.haunt.speakers", false) ? 0 : 1;
  }

  update(dt: number, sora: Vector3): void {
    this.time += dt;
    const t = this.time;
    const near = Math.hypot(sora.x - COFFIN.x, sora.z - COFFIN.z) < 22;
    this.steam.emitRate = near ? 5 : 0;
    if (!near && this.steam.isStarted() && this.steam.getActiveCount() === 0) this.steam.stop();
    else if (near && !this.steam.isStarted()) this.steam.start();
    this.stepThread(t);
    this.stepCup(t);
    this.stepLeaning(t);
    this.stepPortraitSkew(dt, sora);
    if (this.cushionAt >= 0) {
      const risen = cushionRise(t - this.cushionAt);
      this.dentCushion(1 - risen);
      if (risen >= 1) this.cushionAt = -1;
    }
    this.stepShadow(t, dt, sora);
    this.stepPower(t);
    // The yard lamp's flame, alive.
    this.lightCloth(dt);
    if (this.outsideLamp) {
      const flicker = 0.9 + 0.06 * Math.sin(t * 7.9) + 0.04 * Math.sin(t * 17.3);
      this.outsideLamp.intensity = 1.25 * flicker * (1 + 0.9 * this.backlit);
      const glow = this.clothMaterial.emissiveTexture;
      if (glow) glow.level = 0.85 + 0.08 * Math.sin(t * 7.9) + 0.04 * Math.sin(t * 17.3);
    }
  }

  // ------------------------------------------------------------------ the thread
  /** The thread is drawn in towards the coffin and trembles. */
  pullThread(): void {
    this.threadAt = this.time;
    this.threadLoose = false;
    this.sound("woodCreak", COFFIN, 0.88);
  }

  private prepareThread(mesh: Mesh): void {
    const local = mesh.getVerticesData("position");
    if (!local) return;
    mesh.makeGeometryUnique();
    mesh.setVerticesData("position", local, true);
    this.threadMesh = mesh;
    this.threadBase = Float32Array.from(local);
    this.threadOut = new Float32Array(this.threadBase.length);
    mesh.computeWorldMatrix(true);
    const world = mesh.getWorldMatrix();
    for (let i = 0; i < local.length; i += 3) {
      const w = new Vector3();
      Vector3.TransformCoordinatesFromFloatsToRef(local[i], local[i + 1], local[i + 2], world, w);
      this.threadWorld.push(w);
    }
  }

  private stepThread(t: number): void {
    const mesh = this.threadMesh,
      base = this.threadBase,
      out = this.threadOut;
    if (!mesh || !base || !out || this.threadAt < 0) return;
    const since = t - this.threadAt;
    const pull = threadPull(since);
    if (since > 2.3 && !this.threadLoose) {
      this.threadLoose = true;
      this.sound("doorPound", COFFIN, 0.9);
      this.swingPortrait(t);
      this.lights.flickerBurst(0.4);
      this.onImpact("drop", 0.4);
    }
    mesh.getWorldMatrix().invertToRef(this.threadInv);
    const inv = this.threadInv;
    const x0 = COFFIN.x - 1.28,
      x1 = COFFIN.x + 1.28;
    const p = this.threadP;
    const l = this.threadL;
    for (let i = 0, k = 0; i < base.length; i += 3, k++) {
      const w = this.threadWorld[k];
      const u = Math.max(0, Math.min(1, (w.x - x0) / (x1 - x0)));
      // A kink where a finger holds it, a little off the middle: drawn in (north, towards
      // the coffin) and down, the thread straight from there to each stake.
      const kink = u < 0.58 ? u / 0.58 : (1 - u) / 0.42;
      const tremble = pull > 0 ? 0.0045 * Math.sin(since * 47 + u * 7) * kink : 0;
      // Let go, it sings like a plucked string until it is still.
      const loose = since - 2.5;
      const twang =
        loose > 0
          ? 0.026 * Math.exp(-loose * 3.2) * Math.sin(loose * 38) * Math.sin(Math.PI * u)
          : 0;
      p.set(w.x, w.y - 0.13 * pull * kink + tremble + twang, w.z - 0.26 * pull * kink);
      Vector3.TransformCoordinatesToRef(p, inv, l);
      out[i] = l.x;
      out[i + 1] = l.y;
      out[i + 2] = l.z;
    }
    mesh.updateVerticesData("position", out);
    if (since > 4.4) {
      mesh.updateVerticesData("position", base);
      this.threadAt = -1;
    }
  }

  // ------------------------------------------------------------------ the monks' place
  /** Whoever sits there pushes the cup away across the table, and gets up off the cushion. */
  riseCushion(): void {
    if (this.cupAt >= 0) return;
    this.cupAt = this.time;
    this.cupTicks = 0;
  }

  /** Resolves Sok's easel portrait and funeral wreath nodes cleanly without nested duplicates. */
  private portraitNodes() {
    const scene = this.game.scene;
    const nodes = [
      "sok_animated_portrait",
      "portrait_sok",
      "fu_wreath_flowers",
      "fu_wreath_bow_l",
      "fu_wreath_bow_r",
      "fu_wreath_bow",
    ]
      .map((name) => scene.getTransformNodeByName(name) ?? scene.getMeshByName(name))
      .filter((node) => !!node);
    return nodes.filter(
      (node) => !nodes.some((other) => other !== node && node.isDescendantOf(other)),
    );
  }

  /** Silently tilts Uncle Sok's portrait askew along the leaning easel plane. */
  private applyPortraitSkew(angle = PORTRAIT_SKEW_BASE): void {
    if (this.leaning) return;
    if (!this.portraitSkew) {
      const own = this.portraitNodes();
      if (!own.length) return;
      this.portraitSkew = new Lean(own, PORTRAIT_TOP, PORTRAIT_AXIS);
    }
    this.portraitSkewAngle = angle;
    this.portraitSkew.turn(angle);
  }

  /**
   * Subtle zero-ghost micro-haunt: once Act II starts and Sora goes upstairs out of sight,
   * Sok's portrait shifts askew along its easel plane; when she later walks back downstairs
   * and locks eyes on it, the crooked frame slips one tiny creaking fraction further with a
   * dry wooden easel knock and damped settle wobble.
   */
  private stepPortraitSkew(dt: number, sora: Vector3): void {
    const flags = this.game.flags;
    if (flags.get("ep1.seal1.broken", false)) return;
    if (!flags.get("ep1.haunt.portraitSkew", false)) {
      if (flags.get("ep1.act2.started", false) && sora.y > 1.8 && !this.leaning) {
        flags.set("ep1.haunt.portraitSkew", true);
        this.portraitNoticed = false;
        this.portraitSlipAt = -1;
        this.applyPortraitSkew(PORTRAIT_SKEW_BASE);
      }
      return;
    }
    if (this.leaning) return;
    const restAngle = this.portraitNoticed ? PORTRAIT_SKEW_SLIP : PORTRAIT_SKEW_BASE;
    if (!this.portraitSkew) {
      // Smoothly ease back into the skew after a thread-pull swing instead of popping in 1 frame.
      this.applyPortraitSkew(0);
    }
    if (this.portraitSlipAt >= 0 && this.portraitSkew) {
      const since = this.time - this.portraitSlipAt;
      if (since < 0.9) {
        const settle =
          PORTRAIT_SKEW_BASE +
          (PORTRAIT_SKEW_SLIP - PORTRAIT_SKEW_BASE) * easeBetween(0, 0.24, since) +
          0.011 * Math.exp(-since * 5.8) * Math.sin(since * 22);
        this.portraitSkewAngle = settle;
        this.portraitSkew.turn(settle);
      } else {
        this.portraitSlipAt = -1;
        this.portraitSkewAngle = PORTRAIT_SKEW_SLIP;
        this.portraitSkew.turn(PORTRAIT_SKEW_SLIP);
      }
    } else if (this.portraitSkew && Math.abs(this.portraitSkewAngle - restAngle) > 0.001) {
      this.portraitSkewAngle += (restAngle - this.portraitSkewAngle) * Math.min(1, dt * 3.5);
      this.portraitSkew.turn(this.portraitSkewAngle);
    }
    if (this.portraitNoticed || !this.portraitSkew || sora.y > 1.2) return;
    const dist = Math.hypot(sora.x - PORTRAIT_TOP.x, sora.z - PORTRAIT_TOP.z);
    if (dist > 4.6 || dist < 0.8) return;
    this.game.camera.getDirectionToRef(Vector3.Forward(), this.portraitGaze);
    const dx = PORTRAIT_TOP.x - sora.x;
    const dz = PORTRAIT_TOP.z - sora.z;
    const flatFwd = Math.hypot(this.portraitGaze.x, this.portraitGaze.z) || 1;
    const dot = (dx * this.portraitGaze.x + dz * this.portraitGaze.z) / (dist * flatFwd);
    if (dot > 0.78) {
      this.portraitNoticed = true;
      this.portraitSlipAt = this.time;
      this.sound("panelTap", PORTRAIT_TOP, 0.44);
      this.onImpact("drop", 0.24);
    }
  }

  /** Let go, the thread's stakes jolt the wreath: Sok's picture swings on its stand till it is still. */
  private swingPortrait(t: number): void {
    this.portraitSkew?.rest();
    this.portraitSkew = null;
    this.portraitSkewAngle = 0;
    this.portraitSlipAt = -1;
    const own = this.portraitNodes();
    this.leaning?.lean.rest();
    const taps = [0.63, 1.26, 1.89, 2.51];
    this.leaning = {
      lean: new Lean(own, PORTRAIT_TOP, PORTRAIT_AXIS),
      start: t,
      seconds: 5,
      angle: (s) => 0.3 * Math.sin(s * 5) * Math.exp(-s * 0.75) * easeBetween(5, 3.6, s),
      step: (s) => {
        while (taps.length && s >= taps[0]) {
          taps.shift();
          this.sound("panelTap", PORTRAIT_TOP, 0.5 + taps.length * 0.22);
        }
      },
    };
  }

  /** Both vases lean out over the table's edge towards Sora, hang there, and drop back with a thud. */
  private tipVases(t: number): void {
    const scene = this.game.scene;
    const nodes = [...scene.meshes, ...scene.transformNodes].filter((node) =>
      /^fu_monks_(flowers_[-.\d]+|things_fu_lacquer_vase)$/.test(node.name),
    );
    const side = this.game.player.feet.z > VASES.z ? 1 : -1;
    const { out, hangs, falls } = VASES;
    const back = out + hangs + falls;
    let thuds = 0;
    this.leaning?.lean.rest();
    this.leaning = {
      lean: new Lean(
        nodes,
        new Vector3(1.5, VASES.y, VASES.z + side * VASES.foot),
        Vector3.Right(),
      ),
      start: t,
      seconds: back + 0.9,
      angle: (s) => {
        if (s < out + hangs)
          return (
            side *
            (VASES.lean * easeBetween(0, out, s) +
              0.018 * Math.sin(s * 11) * easeBetween(0, out, s))
          );
        if (s < back) return side * VASES.lean * (1 - ((s - out - hangs) / falls) ** 2);
        // It rocks on its foot: only ever tipping the same way, for the table is under it.
        const after = s - back;
        return side * 0.07 * Math.exp(-after * 5) * Math.abs(Math.sin(after * 11));
      },
      step: (s) => {
        if (s < back + thuds * 0.286 || thuds > 1) return;
        this.sound(thuds ? "panelTap" : "doorPound", MONKS.cup, thuds ? 0.78 : 0.88);
        if (!thuds) {
          this.lights.flickerBurst(0.45);
          this.onImpact("drop", 0.36);
        }
        thuds++;
      },
    };
  }

  private stepLeaning(t: number): void {
    const run = this.leaning;
    if (!run) return;
    const since = t - run.start;
    run.step(since);
    if (since < run.seconds) return run.lean.turn(run.angle(since));
    run.lean.rest();
    this.leaning = null;
  }

  private stepCup(t: number): void {
    if (this.cupAt < 0) return;
    const { rattles, slides, rises } = CUP;
    const since = t - this.cupAt;
    // It chatters in its saucer, then both go across the cloth and stop dead.
    const shiver =
      easeBetween(0, 0.25, since) *
      (1 - easeBetween(rattles + slides, rattles + slides + 0.2, since));
    MONKS.cupSlide.scaleToRef(easeBetween(rattles, rattles + slides, since), this.cupNode.position);
    (this.steam.emitter as Vector3).x = MONKS.cup.x + this.cupNode.position.x;
    (this.steam.emitter as Vector3).z = MONKS.cup.z + this.cupNode.position.z;
    this.cupNode.position.y = 0.0022 * shiver * Math.abs(Math.sin(since * 31));
    this.cupNode.position.z += 0.0016 * shiver * Math.sin(since * 47);
    if (since < rattles + slides && this.cupTicks < 3 && since >= this.cupTicks * 0.65) {
      this.cupTicks++;
      this.sound("panelTap", MONKS.cup, 0.24 + 0.12 * shiver);
    }
    if (since < rises) return;
    this.cupAt = -1;
    this.cushionAt = t;
    this.sound("woodCreak", MONKS.cushion, 0.88);
    this.tipVases(t);
  }

  private cup(scene: Scene): void {
    const tea = new PBRMaterial("M_monks_cup_tea", scene);
    tea.albedoColor = Color3.FromHexString("#3a1b08").toLinearSpace();
    tea.roughness = 0.04;
    tea.clearCoat.isEnabled = true;
    tea.clearCoat.intensity = 0.92;
    tea.clearCoat.roughness = 0.04;
    tea.maxSimultaneousLights = 8;
    const at = MONKS.cup;
    // The cup and its saucer are one of the funeral's props (FuneralProps.ts).
    const cup = scene.getMeshByName("monks_cup");
    cup?.position.copyFrom(at);
    const surface = CreateDisc("monks_cup_tea", { radius: 0.037, tessellation: 28 }, scene);
    surface.rotation.x = Math.PI / 2;
    surface.position.set(at.x, at.y + 0.065, at.z);
    surface.material = tea;
    this.cupNode = new TransformNode("monks_cup_set", scene);
    surface.isPickable = false;
    for (const m of [cup, surface]) if (m) m.parent = this.cupNode;
    if (this.game.flags.get("ep1.haunt.monks", false))
      this.cupNode.position.copyFrom(MONKS.cupSlide);
  }

  private cupSteam(scene: Scene): ParticleSystem {
    const ps = new ParticleSystem("monks_cup_steam", 50, scene);
    ps.particleTexture = wisp(scene);
    ps.emitter = MONKS.cup.add(this.cupNode.position).addInPlaceFromFloats(0, 0.07, 0);
    ps.minEmitBox.set(-0.025, 0, -0.025);
    ps.maxEmitBox.set(0.025, 0, 0.025);
    ps.direction1 = new Vector3(-0.04, 1, -0.04);
    ps.direction2 = new Vector3(0.04, 1, 0.04);
    ps.minEmitPower = 0.04;
    ps.maxEmitPower = 0.08;
    ps.minLifeTime = 2.2;
    ps.maxLifeTime = 3.4;
    ps.addSizeGradient(0, 0.02);
    ps.addSizeGradient(1, 0.16);
    ps.maxInitialRotation = Math.PI * 2;
    ps.minAngularSpeed = -0.5;
    ps.maxAngularSpeed = 0.5;
    ps.addColorGradient(0, new Color4(0.75, 0.74, 0.72, 0));
    ps.addColorGradient(0.2, new Color4(0.75, 0.74, 0.72, 0.075));
    ps.addColorGradient(1, new Color4(0.75, 0.74, 0.72, 0));
    ps.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    ps.emitRate = 0;
    return ps;
  }

  /** A tufted kapok monk's seat cushion in woven Khmer maroon-saffron silk brocade on the woven mat. */
  private makeCushion(scene: Scene): Mesh {
    const cotton = new PBRMaterial("M_monks_cushion", scene);
    const silkBc = new Texture(
      villageBrandTextureUrl("khmer_hol_silk_bc"),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    silkBc.uScale = 2.0;
    silkBc.vScale = 2.0;
    const silkN = new Texture(
      villageBrandTextureUrl("khmer_hol_silk_n"),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    silkN.uScale = 2.0;
    silkN.vScale = 2.0;
    silkN.level = 1.25;
    cotton.albedoTexture = silkBc;
    cotton.bumpTexture = silkN;
    cotton.albedoColor = Color3.FromHexString("#d8c2a6").toLinearSpace();
    cotton.roughness = 0.84;
    cotton.sheen.isEnabled = true;
    cotton.sheen.intensity = 0.38;
    cotton.sheen.roughness = 0.68;
    cotton.maxSimultaneousLights = 8;
    const c = CreateSphere("monks_cushion", { segments: 24, diameter: 1, updatable: true }, scene);
    c.scaling.set(0.54, 0.115, 0.52);
    c.position.set(MONKS.cushion.x, MONKS.cushion.y + 0.055, MONKS.cushion.z);
    // Squared off with soft quilted edge piping + planar top-down UVs so Khmer hol silk never pinches at the pole
    const pos = c.getVerticesData("position")!;
    const uv = c.getVerticesData("uv");
    for (let i = 0, vi = 0; i < pos.length; i += 3, vi++) {
      const x = pos[i],
        z = pos[i + 2];
      const r = Math.hypot(x, z);
      if (r > 1e-4) {
        const a = Math.atan2(z, x);
        const square = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
        const k = 1 + (Math.min(square, 1.3) - 1) * Math.min(1, r * 2.2);
        pos[i] = x * k;
        pos[i + 2] = z * k;
      }
      if (uv) {
        uv[vi * 2] = pos[i] * 0.95 + 0.5;
        uv[vi * 2 + 1] = pos[i + 2] * 0.95 + 0.5;
      }
    }
    c.updateVerticesData("position", pos);
    if (uv) c.updateVerticesData("uv", uv);
    c.material = cotton;
    c.isPickable = false;
    c.rotation.y = 0.08;

    // Sewn antique saffron-gold piped welt seam & 4 silk corner tassels around the monk's cushion
    const pipingMat = new PBRMaterial("M_monks_cushion_piping", scene);
    pipingMat.albedoColor = Color3.FromHexString("#b88934").toLinearSpace();
    pipingMat.roughness = 0.62;
    pipingMat.sheen.isEnabled = true;
    pipingMat.sheen.intensity = 0.45;
    pipingMat.maxSimultaneousLights = 8;
    const seamPts: Vector3[] = [];
    for (let i = 0; i <= 40; i++) {
      const a = (i / 40) * Math.PI * 2;
      const sq = 1 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
      const rad = 0.5 * Math.min(sq, 1.3);
      seamPts.push(new Vector3(Math.cos(a) * rad * 0.54, 0.0, Math.sin(a) * rad * 0.52));
    }
    const piping = CreateTube(
      "monks_cushion_piping",
      { path: seamPts, radius: 0.007, tessellation: 8 },
      scene,
    );
    piping.position.copyFrom(c.position);
    piping.rotation.y = c.rotation.y;
    piping.material = pipingMat;
    piping.isPickable = false;

    for (const [ci, [sx, sz]] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].entries()) {
      const ca = Math.cos(c.rotation.y);
      const sa = Math.sin(c.rotation.y);
      const lx = sx * 0.246;
      const lz = sz * 0.238;
      const wx = c.position.x + lx * ca + lz * sa;
      const wz = c.position.z - lx * sa + lz * ca;
      const tassel = CreateTube(
        `monks_cushion_tassel_${ci}`,
        {
          path: [
            new Vector3(wx, c.position.y + 0.002, wz),
            new Vector3(wx + sx * 0.018, c.position.y - 0.014, wz + sz * 0.018),
            new Vector3(wx + sx * 0.032, c.position.y - 0.032, wz + sz * 0.032),
          ],
          tessellation: 6,
          radiusFunction: (k) => (k === 0 ? 0.005 : k === 1 ? 0.0095 : 0.013),
        },
        scene,
      );
      tassel.material = pipingMat;
      tassel.isPickable = false;
    }

    return c;
  }

  /** Lowers the cushion's top in the middle (1: sat in, 0: risen). */
  private dentCushion(dent: number): void {
    const base = this.cushionBase;
    if (!base.length) return;
    const out = this.cushionOut;
    out.set(base);
    for (let i = 0; i < out.length; i += 3) {
      if (out[i + 1] <= 0) continue;
      const r = Math.hypot(out[i], out[i + 2]);
      const hollow = Math.exp(-((r / 0.24) ** 2));
      out[i + 1] -= dent * 0.62 * hollow * out[i + 1] * 2;
    }
    this.cushion.updateVerticesData("position", out);
  }

  // ------------------------------------------------------------------ the cloth
  /** Her shadow comes onto the cloth (once). */
  shadowOnCloth(): void {
    if (this.shadowAt >= 0) return;
    this.shadowAt = this.time;
    this.shadowRetreat = -1;
    this.onImpact("rise", 0.44);
  }

  /** One of the vigil's smaller things is going on. */
  get stirring(): boolean {
    return !!this.leaning || this.threadAt >= 0 || this.cupAt >= 0;
  }

  get shadowShowing(): boolean {
    return this.shadowAt >= 0;
  }

  private makeCloth(scene: Scene, mat: PBRMaterial): Mesh {
    const { u: nu, v: nv } = CLOTH_GRID;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const width = CLOTH.z0 - CLOTH.z1;
    const height = CLOTH.top - CLOTH.bottom;
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) {
        const u = i / nu,
          v = j / nv;
        const z = CLOTH.z1 + width * u;
        // Hanging folds from the pole, deeper towards the hem; the hem uneven.
        const fold =
          0.028 * Math.sin(u * 23 + 0.6) * (0.35 + 0.65 * (1 - v)) +
          0.012 * Math.sin(u * 61 + 2.1) * (1 - v);
        const y = CLOTH.top - height * (1 - v) + (v === 0 ? 0.015 * Math.sin(u * 17) : 0);
        positions.push(CLOTH.x + fold, j === nv ? CLOTH.top : y, z);
        uvs.push(u, v);
      }
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        indices.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1);
      }
    const data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    data.uvs = uvs;
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    data.normals = normals;
    const mesh = new Mesh("funeral_side_cloth", scene);
    data.applyToMesh(mesh, true);
    const linenBc = new Texture(
      villageBrandTextureUrl("aged_cotton_linen_bc"),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    linenBc.wrapU = linenBc.wrapV = Texture.WRAP_ADDRESSMODE;
    linenBc.uScale = 3.5;
    linenBc.vScale = 2.5;
    const linenN = new Texture(
      villageBrandTextureUrl("aged_cotton_linen_n"),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    linenN.wrapU = linenN.wrapV = Texture.WRAP_ADDRESSMODE;
    linenN.uScale = 3.5;
    linenN.vScale = 2.5;
    linenN.level = 0.85;
    mat.albedoTexture = linenBc;
    mat.bumpTexture = linenN;
    mat.albedoColor = new Color3(0.54, 0.5, 0.44);
    mat.roughness = 0.94;
    mat.metallic = 0;
    mat.backFaceCulling = false;
    mat.twoSidedLighting = true;
    // Physically calibrated warm lantern backlight through the cotton with crisp silhouette contrast
    mat.emissiveTexture = clothGlow(scene);
    mat.emissiveColor = Color3.White();
    mat.emissiveIntensity = CLOTH_GLOW;
    mat.maxSimultaneousLights = 8;
    mesh.material = mat;
    mesh.isPickable = false;
    // The weathered bamboo pole it hangs from, lashed to the stilts with dark rattan cord.
    const pole = CreateTube(
      "funeral_side_cloth_pole",
      {
        path: [
          new Vector3(CLOTH.x, CLOTH.top + 0.015, CLOTH.z0 + 0.12),
          new Vector3(CLOTH.x, CLOTH.top + 0.015, CLOTH.z1 - 0.12),
        ],
        radius: 0.02,
        tessellation: 12,
      },
      scene,
    );
    const bamboo = this.makeWeatheredWoodMat("M_funeral_cloth_pole", "#4c3d26", "#2a2013", 0.88);
    pole.material = bamboo;
    pole.isPickable = false;
    return mesh;
  }

  /** Procedural matte weathered Cambodian hardwood / seasoned bamboo PBR material (zero plastic shine). */
  private makeWeatheredWoodMat(
    name: string,
    baseHex: string,
    grainHex: string,
    roughness = 0.9,
  ): PBRMaterial {
    const scene = this.game.scene;
    const tex = new DynamicTexture(`T_${name}`, { width: 256, height: 256 }, scene, true);
    const ctx = tex.getContext();
    const rand = seededRandom(name.length * 919 + 37);
    ctx.fillStyle = baseHex;
    ctx.fillRect(0, 0, 256, 256);
    // Longitudinal wood fibers & weathered check cracks
    for (let i = 0; i < 420; i++) {
      const x = rand() * 256;
      const w = 0.6 + rand() * 2.2;
      ctx.fillStyle = i % 3 === 0 ? grainHex : "rgba(18, 13, 8, 0.24)";
      ctx.globalAlpha = 0.14 + rand() * 0.28;
      ctx.fillRect(x, 0, w, 256);
    }
    // Damp moss & rain streaks near the bottom half
    for (let i = 0; i < 90; i++) {
      const x = rand() * 256;
      const y = rand() * 256;
      ctx.fillStyle = i % 4 === 0 ? "rgba(42, 48, 28, 0.22)" : "rgba(14, 11, 8, 0.22)";
      ctx.globalAlpha = 0.25;
      ctx.fillRect(x, y, 4 + rand() * 14, 10 + rand() * 44);
    }
    ctx.globalAlpha = 1;
    tex.update();
    const mat = new PBRMaterial(name, scene);
    mat.albedoTexture = tex;
    mat.roughness = roughness;
    mat.metallic = 0.0;
    mat.maxSimultaneousLights = 6;
    return mat;
  }

  /**
   * The outdoor funeral-yard hurricane lamp hanging from a traditional Cambodian hand-hewn
   * weathered timber lantern post (`បង្គោលចង្កៀង`): planted firmly in damp soil with wedged
   * laterite base stones, chamfered hardwood post, mortised cross-arm, diagonal knee-brace,
   * dark rattan cord lashings, forged iron bracket & linked hanging chain connected physically
   * to the lantern bail, and a weathered dark-tin rain hood above the globe.
   */
  private hangOutsideLamp(container: AssetContainer): void {
    const scene = this.game.scene;
    // Its own materials, so its glass glows softly with its own flame, not Sora's.
    const copy = container.instantiateModelsToScene((n) => `yard_lamp_${n}`, true, {
      doNotInstantiate: true,
    });
    const root = new TransformNode("yard_lamp", scene);
    for (const node of copy.rootNodes) node.parent = root;
    let top = -Infinity;
    let bottom = Infinity;
    for (const m of root.getChildMeshes(false)) {
      m.isPickable = false;
      m.computeWorldMatrix(true);
      const bb = m.getBoundingInfo().boundingBox;
      top = Math.max(top, bb.maximumWorld.y);
      bottom = Math.min(bottom, bb.minimumWorld.y);
      if (m.material instanceof PBRMaterial) {
        m.material.subSurface.isRefractionEnabled = false;
        m.material.maxSimultaneousLights = 6;
        if (/glass/i.test(m.material.name)) {
          m.material.alpha = 0.24;
          m.material.roughness = 0.18;
          m.material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
          m.material.emissiveColor = new Color3(0.42, 0.25, 0.08);
        }
      }
    }
    const lamp = CLOTH.lamp;
    const bailY = lamp.y + 0.14;
    const lampH = Number.isFinite(top - bottom) && top > bottom ? top - bottom : 0.3;
    root.position.set(lamp.x, bailY - top, lamp.z);
    root.rotation.y = 1.2;

    // Warm inner oil-wick flame core seated inside the glass chimney
    const flameMat = new PBRMaterial("M_yard_lamp_wick_flame", scene);
    flameMat.unlit = true;
    flameMat.emissiveColor = new Color3(1.0, 0.68, 0.26);
    flameMat.albedoColor = new Color3(1.0, 0.78, 0.36);
    const flame = CreateSphere(
      "yard_lamp_wick_flame",
      { diameterX: 0.014, diameterY: 0.028, diameterZ: 0.014, segments: 8 },
      scene,
    );
    flame.position.set(lamp.x, bailY - lampH * 0.54, lamp.z);
    flame.material = flameMat;
    flame.isPickable = false;

    // Materials for the realistic timber lantern post (`បង្គោលចង្កៀង`)
    const postWood = this.makeWeatheredWoodMat("M_yard_lamp_post_wood", "#3c2f21", "#1e160e", 0.92);
    const armWood = this.makeWeatheredWoodMat("M_yard_lamp_arm_wood", "#463726", "#231a11", 0.9);
    const makePropPbr = (
      name: string,
      bcId: VillageBrandId,
      nId: VillageBrandId,
      hex: string,
      roughness: number,
      metallic: number,
      bumpLevel = 1.15,
      scale = 2,
      doubleSided = false,
    ): PBRMaterial => {
      const m = new PBRMaterial(name, scene);
      const bc = new Texture(
        villageBrandTextureUrl(bcId),
        scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      bc.wrapU = Texture.WRAP_ADDRESSMODE;
      bc.wrapV = Texture.WRAP_ADDRESSMODE;
      bc.uScale = scale;
      bc.vScale = scale;
      const nt = new Texture(
        villageBrandTextureUrl(nId),
        scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      nt.wrapU = Texture.WRAP_ADDRESSMODE;
      nt.wrapV = Texture.WRAP_ADDRESSMODE;
      nt.uScale = scale;
      nt.vScale = scale;
      nt.level = bumpLevel;
      m.albedoTexture = bc;
      m.bumpTexture = nt;
      m.albedoColor = Color3.FromHexString(hex).toLinearSpace();
      m.roughness = roughness;
      m.metallic = metallic;
      if (doubleSided) {
        m.backFaceCulling = false;
        m.twoSidedLighting = true;
      }
      m.maxSimultaneousLights = 6;
      return m;
    };

    const rattanMat = makePropPbr(
      "M_yard_lamp_rattan",
      "woven_rattan_bc",
      "woven_rattan_n",
      "#8b704c",
      0.92,
      0.0,
      1.35,
      2.5,
    );
    const rustedIron = makePropPbr(
      "M_yard_lamp_iron",
      "forged_iron_bc",
      "forged_iron_n",
      "#5a4e46",
      0.66,
      0.74,
      1.3,
      2,
    );
    const tinHoodMat = makePropPbr(
      "M_yard_lamp_tin_hood",
      "brushed_steel_bc",
      "brushed_steel_n",
      "#6e6961",
      0.48,
      0.72,
      0.9,
      2,
      true,
    );
    const stoneMat = makePropPbr(
      "M_yard_lamp_base_stone",
      "prop_laterite_rock_bc",
      "prop_laterite_rock_n",
      "#887464",
      0.95,
      0.0,
      1.4,
      2,
    );

    // Post sits 0.28 m east-south of lantern center so the lantern hangs freely off the cross-arm
    const postX = lamp.x + 0.28;
    const postZ = lamp.z + 0.04;
    const groundY = -0.02;
    const armY = bailY + 0.26;
    const postTopY = armY + 0.14;
    const postRoot = new TransformNode("yard_lamp_post_assembly", scene);

    const addPart = (m: Mesh, mat: PBRMaterial) => {
      m.material = mat;
      m.isPickable = false;
      m.parent = postRoot;
      return m;
    };

    // 1. Hand-hewn weathered hardwood upright post with slight organic lean & chamfered timber cap
    const postH = postTopY - (groundY - 0.18);
    const post = addPart(
      CreateBox("yard_lamp_pole", { width: 0.074, height: postH, depth: 0.074 }, scene),
      postWood,
    );
    post.position.set(postX, groundY - 0.18 + postH * 0.5, postZ);
    post.rotation.set(0.012, 0.14, -0.018);

    // Beveled timber rain-cap block on top of the post
    const cap = addPart(
      CreateBox("yard_lamp_post_cap", { width: 0.092, height: 0.028, depth: 0.092 }, scene),
      armWood,
    );
    cap.position.set(postX - 0.018, postTopY + 0.01, postZ + 0.012);
    cap.rotation.y = 0.14;

    // 2. Damp earth mound + 3 wedged laterite packing stones anchoring the post base into the mud
    const mound = addPart(
      CreateCylinder(
        "yard_lamp_base_mound",
        { diameterTop: 0.16, diameterBottom: 0.34, height: 0.08, tessellation: 12 },
        scene,
      ),
      stoneMat,
    );
    mound.position.set(postX + 0.008, groundY + 0.03, postZ);

    const stones: [number, number, number, number, number, number][] = [
      [-0.085, 0.045, 0.055, 0.11, 0.085, 0.095],
      [0.085, 0.04, 0.045, 0.1, 0.08, 0.09],
      [-0.01, 0.05, -0.085, 0.115, 0.09, 0.085],
    ];
    stones.forEach(([dx, dy, dz, sx, sy, sz], i) => {
      const st = addPart(
        CreateSphere(
          `yard_lamp_base_stone_${i}`,
          { diameterX: sx, diameterY: sy, diameterZ: sz, segments: 8 },
          scene,
        ),
        stoneMat,
      );
      st.position.set(postX + dx, groundY + dy, postZ + dz);
      st.rotation.set(i * 0.4, i * 1.1, i * 0.3);
    });

    // 3. Mortised horizontal timber cross-arm extending over the lantern center
    const armStart = new Vector3(postX + 0.07, armY, postZ + 0.01);
    const armEnd = new Vector3(lamp.x - 0.08, armY + 0.015, lamp.z - 0.01);
    const armVec = armEnd.subtract(armStart);
    const armLen = armVec.length();
    const arm = addPart(
      CreateBox("yard_lamp_cross_arm", { width: armLen, height: 0.052, depth: 0.048 }, scene),
      armWood,
    );
    arm.position.copyFrom(armStart.add(armEnd).scale(0.5));
    arm.rotation.y = Math.atan2(-armVec.z, armVec.x);
    arm.rotation.z = Math.atan2(armVec.y, Math.hypot(armVec.x, armVec.z));

    // 4. Diagonal timber knee-brace supporting the cross-arm from the upright post
    const braceBot = new Vector3(postX - 0.025, armY - 0.28, postZ);
    const braceTop = new Vector3(lamp.x + 0.07, armY - 0.015, lamp.z + 0.01);
    const braceVec = braceTop.subtract(braceBot);
    const brace = addPart(
      CreateBox(
        "yard_lamp_knee_brace",
        { width: braceVec.length(), height: 0.038, depth: 0.036 },
        scene,
      ),
      armWood,
    );
    brace.position.copyFrom(braceBot.add(braceTop).scale(0.5));
    brace.rotation.y = Math.atan2(-braceVec.z, braceVec.x);
    brace.rotation.z = Math.atan2(braceVec.y, Math.hypot(braceVec.x, braceVec.z));

    // 5. Multi-turn dark rattan cord lashings binding the cross-arm and brace to the post
    for (let k = 0; k < 4; k++) {
      const ring = addPart(
        CreateTorus(
          `yard_lamp_lashing_top_${k}`,
          { diameter: 0.115, thickness: 0.0085, tessellation: 14 },
          scene,
        ),
        rattanMat,
      );
      ring.position.set(postX - 0.015, armY + (k - 1.5) * 0.012, postZ + 0.005);
      ring.rotation.set(0.32 * (k % 2 === 0 ? 1 : -1), 0.2, 0.72);
    }
    for (let k = 0; k < 3; k++) {
      const ring = addPart(
        CreateTorus(
          `yard_lamp_lashing_bot_${k}`,
          { diameter: 0.105, thickness: 0.008, tessellation: 12 },
          scene,
        ),
        rattanMat,
      );
      ring.position.set(postX - 0.01, armY - 0.27 + (k - 1) * 0.012, postZ);
      ring.rotation.x = Math.PI * 0.5;
    }

    // 6. Forged iron collar strap around cross-arm + interlocking iron chain & S-hook directly into bail
    const strap = addPart(
      CreateBox("yard_lamp_iron_strap", { width: 0.034, height: 0.062, depth: 0.056 }, scene),
      rustedIron,
    );
    strap.position.set(lamp.x, armY + 0.01, lamp.z);

    // Three interlocking oval wrought-iron links bridging arm underside down to the lantern bail
    const chainTop = armY - 0.025;
    const chainBot = bailY - 0.005;
    const links = 4;
    for (let i = 0; i < links; i++) {
      const t = (i + 0.5) / links;
      const ly = chainTop + (chainBot - chainTop) * t;
      const link = addPart(
        CreateTorus(
          `yard_lamp_chain_link_${i}`,
          { diameter: 0.032, thickness: 0.0055, tessellation: 12 },
          scene,
        ),
        rustedIron,
      );
      link.position.set(lamp.x, ly, lamp.z);
      link.scaling.set(0.75, 1.38, 0.75);
      link.rotation.y = i % 2 === 0 ? 0.2 : Math.PI * 0.5 + 0.2;
    }

    // 7. Small conical weathered dark-tin rain-shield hood suspended above the lantern cap
    const hood = addPart(
      CreateCylinder(
        "yard_lamp_rain_hood",
        { diameterTop: 0.028, diameterBottom: 0.23, height: 0.06, tessellation: 18 },
        scene,
      ),
      tinHoodMat,
    );
    hood.position.set(lamp.x, bailY + 0.085, lamp.z);

    const light = new PointLight(
      "yard_lamp_light",
      new Vector3(lamp.x, bailY - lampH * 0.52, lamp.z),
      scene,
    );
    light.diffuse = Color3.FromHexString("#FFC07A");
    light.range = 4.4;
    light.intensity = 1.25;
    light.shadowEnabled = false;
    this.outsideLamp = light;
  }

  /**
   * As she comes, the lamp outside flares up and the cloth is lit from behind: by Sora's lantern
   * alone, held in front of it, her shadow would hardly show.
   */
  private lightCloth(dt: number): void {
    const goal = this.shadowAt >= 0 ? 1 : 0;
    if (this.backlit === goal) return;
    this.backlit += (goal - this.backlit) * approach(goal ? 1.6 : 1.1, dt);
    if (Math.abs(goal - this.backlit) < 0.004) this.backlit = goal;
    const mat = this.clothMaterial;
    this.clothAlbedo ??= mat.albedoColor.clone();
    this.clothAlbedo.scaleToRef(1 - 0.84 * this.backlit, mat.albedoColor);
    mat.emissiveIntensity = CLOTH_GLOW * (1 + 2.4 * this.backlit);
  }

  private stepShadow(t: number, dt: number, sora: Vector3): void {
    if (this.shadowAt < 0) return;
    const since = t - this.shadowAt;
    const { comeIn, lean, stay, goOut, withdraw } = SHADOW;
    // Sora too near: she draws back off the cloth at once.
    const near = Math.hypot(sora.x - CLOTH.x, sora.z - (CLOTH.z0 + CLOTH.z1) / 2) < 1.6;
    if (near && this.shadowRetreat < 0) this.shadowRetreat = t;
    let x: number; // her distance out from the cloth, in the yard
    let breath = 0;
    if (this.shadowRetreat >= 0) {
      const k = Math.min(1, (t - this.shadowRetreat) / withdraw);
      breath = this.shadowBreath * (1 - easeBetween(0, 0.35, k));
      x = this.shadowFrom + (1.05 - this.shadowFrom) * easeBetween(0, 1, k);
      if (k >= 1) return this.endShadow();
    } else if (since < comeIn) {
      const k = since / comeIn;
      x = 1.05 - 0.73 * easeBetween(0, 1, k);
    } else if (since < comeIn + lean) {
      const k = (since - comeIn) / lean;
      x = 0.32 - 0.2 * k * k * (3 - 2 * k);
      breath = k;
    } else if (since < comeIn + lean + stay) {
      x = 0.12;
      breath = 1;
    } else {
      const k = Math.min(1, (since - comeIn - lean - stay) / goOut);
      x = 0.12 + 0.93 * easeBetween(0, 1, k);
      breath = 1 - k;
      if (k >= 1) return this.endShadow();
    }
    if (this.shadowRetreat < 0) {
      this.shadowFrom = x;
      this.shadowBreath = breath;
    }
    // Where she stands: on the line from the lamp through the cloth's middle. The lamp
    // throws her shadow onto the cloth grown by `f`, from the lamp's own height.
    const lamp = CLOTH.lamp;
    const standX = CLOTH.x + x;
    const f = (lamp.x - CLOTH.x) / Math.max(0.05, lamp.x - standX);
    const sway = 0.012 * Math.sin(t * 0.7) + 0.006 * Math.sin(t * 1.9);
    // Faint and spread out far from the cloth, dark and sharp against it as her face & hands press in.
    const dark = Math.max(0, Math.min(1, (1.15 - x) / 1.0));
    // Nothing of her at the furthest: she comes up out of the lamplight and goes back into it.
    const drawn = easeBetween(1.05, 0.8, x);
    this.paintCloth({
      feetY: lamp.y + (0 - lamp.y) * f,
      z: lamp.z + (CLOTH.stand.z - lamp.z) * f + sway * f,
      f,
      lift: 1 + 0.006 * Math.sin(t * 1.6) * breath,
      alpha: drawn * (0.26 + 0.7 * dark ** 1.15),
    });
    // The cloth bellies out towards Sora where her face and both palms press in, breathing.
    this.bellyCloth(breath, t, f);
    void dt;
  }

  /** The lamp's light through the cloth, with her shadow in it (or none). */
  private paintCloth(
    shadow: { feetY: number; z: number; f: number; lift: number; alpha: number } | null,
  ): void {
    const tex = this.clothLight;
    const size = tex.getSize();
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    const w = size.width,
      h = size.height;
    const u = (CLOTH.lamp.z - CLOTH.z1) / (CLOTH.z0 - CLOTH.z1);
    const v = (CLOTH.lamp.y - CLOTH.bottom) / (CLOTH.top - CLOTH.bottom);
    const cx = u * w,
      cy = (1 - v) * h;
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, w * 0.72);
    g.addColorStop(0, "rgb(198,136,70)");
    g.addColorStop(0.28, "rgb(118,76,36)");
    g.addColorStop(0.62, "rgb(38,24,11)");
    g.addColorStop(1, "rgb(6,4,2)");
    c.globalAlpha = 1;
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);

    // Subtle vertical woven cotton drapery folds & fabric shading across the hanging sheet
    for (let k = 0; k < 14; k++) {
      const fx = ((k + 0.5) / 14) * w;
      const fw = w / 16;
      const fg = c.createLinearGradient(fx - fw, 0, fx + fw, 0);
      fg.addColorStop(0, "rgba(0,0,0,0)");
      fg.addColorStop(0.5, k % 2 === 0 ? "rgba(0,0,0,0.16)" : "rgba(255,220,175,0.06)");
      fg.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = fg;
      c.fillRect(fx - fw, 0, fw * 2, h);
    }

    if (shadow) {
      const clothW = CLOTH.z0 - CLOTH.z1,
        clothH = CLOTH.top - CLOTH.bottom;
      const pw = ((SHADOW_SIZE.width * shadow.f) / clothW) * w;
      const ph = ((SHADOW_SIZE.height * shadow.f * shadow.lift) / clothH) * h;
      const px = ((shadow.z - CLOTH.z1) / clothW) * w;
      const feet = (1 - (shadow.feetY - CLOTH.bottom) / clothH) * h;
      c.save();
      c.globalAlpha = shadow.alpha;
      // The texture runs with z; seen from inside, z runs right to left: mirror her.
      c.translate(px, 0);
      c.scale(-1, 1);
      c.drawImage(this.shadowShape, -pw / 2, feet - ph, pw, ph);
      c.restore();
    }
    tex.update();
  }

  private endShadow(): void {
    this.paintCloth(null);
    this.bellyCloth(0, 0, 1);
    this.shadowAt = -2;
  }

  private bellyCloth(amount: number, t: number, f: number): void {
    const base = this.clothBase;
    const out = Float32Array.from(base);
    if (amount > 0.001) {
      const lamp = CLOTH.lamp;
      // Her tilted leaning face and single outstretched right palm pressing physically into the backlit linen
      const fy = lamp.y + (1.53 - lamp.y) * f;
      const fz = lamp.z + (CLOTH.stand.z - lamp.z) * f;
      const press = amount * (0.075 + 0.015 * Math.sin(t * 1.6));
      const palmPress = amount * (0.056 + 0.009 * Math.sin(t * 1.6 + 0.7));
      for (let i = 0; i < out.length; i += 3) {
        const py = out[i + 1];
        const pz = out[i + 2];
        const faceD2 = ((py - fy) / 0.115) ** 2 + ((pz - fz) / 0.095) ** 2;
        const handD2 = ((py - (fy - 0.15)) / 0.088) ** 2 + ((pz - (fz - 0.23)) / 0.078) ** 2;
        out[i] -= press * Math.exp(-faceD2) + palmPress * Math.exp(-handD2);
      }
    }
    this.cloth.updateVerticesData("position", out);
  }

  // ------------------------------------------------------------------ the power
  /** The power sags: the hanging funeral bulb dims and the horn loudspeakers die out. */
  cutPower(): void {
    if (this.powerAt >= 0) return;
    this.powerAt = this.time;
    this.sound("powerCut", SPEAKERS, 0.56);
    this.onImpact("drop", 0.46);
  }

  private stepPower(t: number): void {
    if (this.powerAt < 0) return;
    const since = t - this.powerAt;
    this.setBulb(bulbSag(since));
  }

  /** The bulb on a failing supply: dimmer, and redder as a tungsten filament runs cooler. */
  private setBulb(level: number): void {
    this.lights.practicalLevels.set("fu_bulb", level);
    const l = Math.max(0, Math.min(1, level));
    for (const { mesh, base, intensity } of this.bulbMeshes)
      if (mesh.material instanceof PBRMaterial) {
        mesh.material.emissiveColor.set(
          base.r,
          base.g * (0.55 + 0.45 * Math.sqrt(l)),
          base.b * (0.25 + 0.75 * l),
        );
        mesh.material.emissiveIntensity = intensity * l ** 2.2;
      }
  }

  /** Her shadow is gone from the cloth at once, wherever she had got to. */
  dropShadow(): void {
    if (this.shadowShowing) this.endShadow();
  }

  /** Cancels active vigil scares and re-syncs thread, cup, cushion, and bulb state to flags. */
  resetForRetry(): void {
    this.dropShadow();
    this.leaning?.lean.rest();
    this.leaning = null;
    this.portraitSkew?.rest();
    this.portraitSkew = null;
    this.portraitNoticed = false;
    if (
      this.game.flags.get("ep1.haunt.portraitSkew", false) &&
      !this.game.flags.get("ep1.seal1.broken", false)
    ) {
      this.applyPortraitSkew(PORTRAIT_SKEW_SLIP);
      this.portraitNoticed = true;
    }
    this.threadAt = -1;
    this.threadLoose = false;
    if (this.threadMesh && this.threadBase) {
      this.threadMesh.updateVerticesData("position", this.threadBase);
    }
    this.cupAt = -1;
    this.cupTicks = 0;
    this.cushionAt = -1;
    this.powerAt = -1;
    const monksDone = this.game.flags.get("ep1.haunt.monks", false);
    if (monksDone) MONKS.cupSlide.scaleToRef(1, this.cupNode.position);
    else this.cupNode.position.set(0, 0, 0);
    (this.steam.emitter as Vector3).x = MONKS.cup.x + this.cupNode.position.x;
    (this.steam.emitter as Vector3).z = MONKS.cup.z + this.cupNode.position.z;
    this.dentCushion(monksDone ? 1 : 0);
    this.setBulb(this.game.flags.get("ep1.haunt.speakers", false) ? POWER.level : 1);
  }

  /** Away from the funeral for good (dawn). */
  stop(): void {
    this.dropShadow();
    this.portraitSkew?.rest();
    this.portraitSkew = null;
    this.steam.stop();
  }
}

/** The lamp's glow through the cotton, as seen from inside (painted by VigilWrongness). */
function clothGlow(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture(
    "T_funeral_cloth_glow",
    { width: 1024, height: 1024 },
    scene,
    true,
  );
  tex.level = 1.0;
  return tex;
}

/**
 * Photorealistic optical-penumbra shadow of a mourning Cambodian woman standing close behind the
 * backlit funeral linen:
 * - Farther body/shoulders/draped sarong/hanging left arm diffuse into broad, soft optical penumbra.
 * - Her eerily tilted bowed head & wispy stray hair locks lean close toward the cotton.
 * - ONLY her outstretched right palm & five slender, naturally jointed fingers physically pressing
 *   against the cloth sharpen into a chilling high-contrast dark contact silhouette!
 */
function shadowOfAWoman(): HTMLCanvasElement {
  const w = 512,
    h = 1024;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d") as CanvasRenderingContext2D;
  c.clearRect(0, 0, w, h);
  const k = h / SHADOW_SIZE.height;
  const X = (m: number) => w / 2 + m * k;
  const Y = (m: number) => h - m * k;

  // --- Layer 1: Distant figure behind cloth (soft broad optical penumbra, natural asymmetrical stance) ---
  c.save();
  c.filter = "blur(24px)";
  c.fillStyle = "rgba(0,0,0,0.72)";
  c.beginPath();
  // Natural sloping human shoulders, slender waist, long draped funeral sarong/shroud to mid-calf
  c.moveTo(X(-0.19), Y(1.34));
  c.bezierCurveTo(X(-0.08), Y(1.39), X(0.08), Y(1.38), X(0.18), Y(1.3));
  c.bezierCurveTo(X(0.2), Y(1.16), X(0.15), Y(1.04), X(0.16), Y(0.92));
  c.bezierCurveTo(X(0.19), Y(0.68), X(0.24), Y(0.42), X(0.26), Y(0.26));
  c.quadraticCurveTo(X(0.02), Y(0.22), X(-0.25), Y(0.28));
  c.bezierCurveTo(X(-0.22), Y(0.52), X(-0.17), Y(0.78), X(-0.16), Y(0.95));
  c.bezierCurveTo(X(-0.17), Y(1.08), X(-0.22), Y(1.2), X(-0.19), Y(1.34));
  c.closePath();
  c.fill();

  // Bare slender ankles & feet slightly apart beneath the hanging hem
  c.beginPath();
  c.moveTo(X(-0.1), Y(0.29));
  c.lineTo(X(-0.045), Y(0.29));
  c.lineTo(X(-0.06), Y(0.03));
  c.lineTo(X(-0.115), Y(0.03));
  c.closePath();
  c.fill();
  c.beginPath();
  c.moveTo(X(0.035), Y(0.29));
  c.lineTo(X(0.095), Y(0.29));
  c.lineTo(X(0.11), Y(0.02));
  c.lineTo(X(0.05), Y(0.02));
  c.closePath();
  c.fill();

  // Left arm hanging slack & limp down by her side (asymmetrical — NO cartoonish two-hands-up pose!)
  c.beginPath();
  c.moveTo(X(-0.18), Y(1.31));
  c.quadraticCurveTo(X(-0.26), Y(1.12), X(-0.23), Y(0.84));
  c.lineTo(X(-0.17), Y(0.83));
  c.quadraticCurveTo(X(-0.19), Y(1.08), X(-0.14), Y(1.24));
  c.closePath();
  c.fill();

  // Right upper arm reaching organically forward & slightly out toward the cloth
  c.beginPath();
  c.moveTo(X(0.16), Y(1.29));
  c.quadraticCurveTo(X(0.26), Y(1.19), X(0.25), Y(1.32));
  c.lineTo(X(0.18), Y(1.35));
  c.quadraticCurveTo(X(0.18), Y(1.23), X(0.12), Y(1.2));
  c.closePath();
  c.fill();
  c.restore();

  // --- Layer 2: Leaning head, slender neck & heavy wet cascading hair locks (medium penumbra) ---
  c.save();
  c.filter = "blur(9px)";
  c.fillStyle = "rgba(0,0,0,0.85)";
  // Slender neck leaning forward
  c.beginPath();
  c.moveTo(X(-0.04), Y(1.35));
  c.lineTo(X(0.045), Y(1.35));
  c.lineTo(X(0.03), Y(1.47));
  c.lineTo(X(-0.045), Y(1.47));
  c.closePath();
  c.fill();

  // Bowed head tilted eerily 16° to the side
  c.save();
  c.translate(X(-0.015), Y(1.53));
  c.rotate(-0.26);
  c.beginPath();
  c.ellipse(0, 0, 0.078 * k, 0.106 * k, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();

  // Long cascading wet hair falling past her face & shoulders in organic uneven locks
  c.beginPath();
  c.moveTo(X(-0.095), Y(1.61));
  c.bezierCurveTo(X(-0.165), Y(1.48), X(-0.155), Y(1.24), X(-0.14), Y(0.96));
  const strandEnds = [
    [-0.14, 0.96],
    [-0.11, 1.03],
    [-0.08, 0.92],
    [-0.04, 1.01],
    [0.01, 0.9],
    [0.05, 0.99],
    [0.09, 0.93],
    [0.13, 1.02],
  ];
  for (const [sx, sy] of strandEnds) c.lineTo(X(sx), Y(sy));
  c.bezierCurveTo(X(0.145), Y(1.22), X(0.135), Y(1.48), X(0.065), Y(1.61));
  c.quadraticCurveTo(X(-0.015), Y(1.66), X(-0.095), Y(1.61));
  c.fill();

  // Forearm approaching contact point on the cloth (soft taper into crisp wrist)
  c.beginPath();
  c.moveTo(X(0.21), Y(1.23));
  c.quadraticCurveTo(X(0.24), Y(1.3), X(0.225), Y(1.35));
  c.lineTo(X(0.265), Y(1.345));
  c.quadraticCurveTo(X(0.285), Y(1.26), X(0.255), Y(1.2));
  c.closePath();
  c.fill();
  c.restore();

  // --- Layer 3: High-contrast physical contact against the cloth (crisp palm, 5 anatomical splayed fingers & stray hair wisps!) ---
  c.save();
  c.filter = "blur(2.4px)";
  c.fillStyle = "rgba(0,0,0,0.96)";
  c.strokeStyle = "rgba(0,0,0,0.96)";

  // Leaning face contact patch pressing slightly into the illuminated linen
  c.save();
  c.translate(X(-0.015), Y(1.525));
  c.rotate(-0.24);
  c.beginPath();
  c.ellipse(0, 0, 0.052 * k, 0.072 * k, 0, 0, Math.PI * 2);
  c.fill();
  c.restore();

  // Stray fine hair wisps clinging right against the backlit cotton
  c.lineCap = "round";
  for (const [x0, y0, cx1, cy1, x1, y1, lw] of [
    [-0.08, 1.56, -0.14, 1.44, -0.17, 1.32, 2.2],
    [-0.06, 1.59, -0.11, 1.4, -0.125, 1.22, 1.8],
    [0.055, 1.56, 0.115, 1.46, 0.14, 1.34, 2.0],
    [0.04, 1.6, 0.09, 1.42, 0.105, 1.25, 1.6],
  ]) {
    c.lineWidth = lw;
    c.beginPath();
    c.moveTo(X(x0), Y(y0));
    c.quadraticCurveTo(X(cx1), Y(cy1), X(x1), Y(y1));
    c.stroke();
  }

  // Anatomically proportioned outstretched right palm pressed flat against the backlit cotton!
  const px = 0.235;
  const py = 1.385;
  c.beginPath();
  c.moveTo(X(px - 0.02), Y(py - 0.045));
  c.quadraticCurveTo(X(px - 0.036), Y(py - 0.005), X(px - 0.03), Y(py + 0.034));
  c.quadraticCurveTo(X(px + 0.002), Y(py + 0.048), X(px + 0.034), Y(py + 0.028));
  c.quadraticCurveTo(X(px + 0.038), Y(py - 0.015), X(px + 0.02), Y(py - 0.045));
  c.closePath();
  c.fill();

  // Five distinct, realistic, slender slightly crooked human fingers (thumb + index/middle/ring/pinky)
  const fingers: readonly [number, number, number, number, number, number, number][] = [
    // [baseOffX, baseOffY, midOffX, midOffY, tipOffX, tipOffY, widthM]
    [-0.032, -0.008, -0.062, 0.012, -0.084, 0.042, 0.013], // thumb angled inward
    [-0.024, 0.034, -0.036, 0.072, -0.045, 0.108, 0.0115], // index finger
    [-0.004, 0.04, -0.005, 0.084, -0.006, 0.122, 0.0115], // middle finger (longest)
    [0.016, 0.036, 0.025, 0.078, 0.032, 0.112, 0.0108], // ring finger
    [0.032, 0.024, 0.048, 0.056, 0.062, 0.084, 0.0095], // pinky splayed outward
  ];
  for (const [bx, by, mx, my, tx, ty, wm] of fingers) {
    c.lineWidth = Math.max(2.5, wm * k);
    c.beginPath();
    c.moveTo(X(px + bx), Y(py + by));
    c.quadraticCurveTo(X(px + mx), Y(py + my), X(px + tx), Y(py + ty));
    c.stroke();
  }
  c.restore();

  c.filter = "none";
  return canvas;
}
