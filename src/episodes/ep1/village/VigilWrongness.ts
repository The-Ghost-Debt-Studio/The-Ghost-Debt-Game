import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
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
import type { Game } from "@/core/Game";
import { seededRandom } from "@/audio/synth";
import type { VillageLights } from "../act1/VillageLights";
import { wisp } from "../act1/FuneralRoom";
import { ep1AudioUrls } from "../audio/VillageAudio";
import { villageBrandTextureUrl } from "./VillageBrandLibrary";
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
 * - The loudspeakers lose their power with the bulb (POWER): the horns hum and fall
 *   quiet, and the bulb stays weak for the rest of the night. (No chant plays in Episode 1.)
 */
export class VigilWrongness {
  private time = 0;
  private hum: StaticSound | null = null;
  private powerAt = -1;
  private threadMesh: Mesh | null = null;
  private threadBase: Float32Array | null = null;
  private threadOut: Float32Array | null = null;
  private threadWorld: Vector3[] = [];
  private threadAt = -1;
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
  private shadowRetreat = -1;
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
    for (const mesh of scene.meshes)
      if (/^fu_bulb/.test(mesh.name) && mesh.material instanceof PBRMaterial) {
        const own = mesh.material.clone(`${mesh.material.name}_${mesh.name}_sag`);
        mesh.material = own;
        this.bulbMeshes.push({
          mesh,
          base: own.emissiveColor.clone(),
          intensity: own.emissiveIntensity,
        });
      }
    try {
      const container = await LoadAssetContainerAsync(
        `${import.meta.env.BASE_URL}assets/shared/shared_lamp.glb`,
        scene,
      );
      this.hangOutsideLamp(container);
    } catch (err) {
      console.warn("[VigilWrongness] the yard lamp is unavailable", err);
    }
    const dead = this.game.flags.get("ep1.haunt.speakers", false);
    if (dead) this.setBulb(POWER.level);
    const audio = this.game.audio;
    if (!audio) return;
    const hum = await audio.load(ep1AudioUrls("amb_ep1_village_shop_buzz"));
    if (hum)
      this.hum = await audio.spatialSound("funeral_speakers_hum", hum, "sfx", SPEAKERS, {
        loop: true,
        minDistance: 6,
        maxDistance: 60,
        volume: 0,
      });
  }

  /** The loudspeakers are dead for the night with the power. */
  get speakersDead(): boolean {
    return this.powerAt >= 0 || this.game.flags.get("ep1.haunt.speakers", false);
  }

  update(dt: number, sora: Vector3): void {
    this.time += dt;
    const t = this.time;
    const near = Math.hypot(sora.x - COFFIN.x, sora.z - COFFIN.z) < 22;
    this.steam.emitRate = near ? 5 : 0;
    if (!near && this.steam.isStarted() && this.steam.getActiveCount() === 0) this.steam.stop();
    else if (near && !this.steam.isStarted()) this.steam.start();
    this.stepThread(t);
    if (this.cushionAt >= 0) {
      const risen = cushionRise(t - this.cushionAt);
      this.dentCushion(1 - risen);
      if (risen >= 1) this.cushionAt = -1;
    }
    this.stepShadow(t, dt, sora);
    this.stepPower(t);
    // The yard lamp's flame, alive.
    if (this.outsideLamp) {
      const flicker = 0.9 + 0.06 * Math.sin(t * 7.9) + 0.04 * Math.sin(t * 17.3);
      this.outsideLamp.intensity = 1.25 * flicker;
      const glow = this.clothMaterial.emissiveTexture;
      if (glow) glow.level = 0.85 + 0.08 * Math.sin(t * 7.9) + 0.04 * Math.sin(t * 17.3);
    }
  }

  // ------------------------------------------------------------------ the thread
  /** The thread is drawn in towards the coffin and trembles. */
  pullThread(): void {
    this.threadAt = this.time;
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
      p.set(w.x, w.y - 0.07 * pull * kink + tremble, w.z - 0.1 * pull * kink);
      Vector3.TransformCoordinatesToRef(p, inv, l);
      out[i] = l.x;
      out[i + 1] = l.y;
      out[i + 2] = l.z;
    }
    mesh.updateVerticesData("position", out);
    if (since > 3.2) {
      mesh.updateVerticesData("position", base);
      this.threadAt = -1;
    }
  }

  // ------------------------------------------------------------------ the monks' place
  /** The cushion begins to rise out of its dent. */
  riseCushion(): void {
    if (this.cushionAt < 0) this.cushionAt = this.time;
  }

  private cup(scene: Scene): void {
    const enamel = new PBRMaterial("M_monks_cup_enamel", scene);
    enamel.albedoColor = new Color3(0.86, 0.86, 0.82);
    enamel.roughness = 0.22;
    enamel.maxSimultaneousLights = 8;
    const rim = new PBRMaterial("M_monks_cup_rim", scene);
    rim.albedoColor = new Color3(0.05, 0.12, 0.3);
    rim.roughness = 0.25;
    rim.maxSimultaneousLights = 8;
    const tea = new PBRMaterial("M_monks_cup_tea", scene);
    tea.albedoColor = new Color3(0.16, 0.07, 0.02);
    tea.roughness = 0.05;
    tea.maxSimultaneousLights = 8;
    const at = MONKS.cup;
    const body = CreateCylinder(
      "monks_cup",
      { height: 0.075, diameterTop: 0.078, diameterBottom: 0.068, tessellation: 28 },
      scene,
    );
    body.position.set(at.x, at.y + 0.0375, at.z);
    body.material = enamel;
    const lip = CreateTorus(
      "monks_cup_rim",
      { diameter: 0.078, thickness: 0.004, tessellation: 28 },
      scene,
    );
    lip.position.set(at.x, at.y + 0.075, at.z);
    lip.material = rim;
    const handle = CreateTorus(
      "monks_cup_handle",
      { diameter: 0.04, thickness: 0.006, tessellation: 16 },
      scene,
    );
    handle.rotation.x = Math.PI / 2;
    handle.position.set(at.x + 0.045, at.y + 0.04, at.z);
    handle.material = enamel;
    const surface = CreateDisc("monks_cup_tea", { radius: 0.036, tessellation: 24 }, scene);
    surface.rotation.x = Math.PI / 2;
    surface.position.set(at.x, at.y + 0.062, at.z);
    surface.material = tea;
    for (const m of [body, lip, handle, surface]) m.isPickable = false;
  }

  private cupSteam(scene: Scene): ParticleSystem {
    const ps = new ParticleSystem("monks_cup_steam", 50, scene);
    ps.particleTexture = wisp(scene);
    ps.emitter = MONKS.cup.add(new Vector3(0, 0.07, 0));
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

  /** A square kapok cushion in faded maroon cotton, plump, on the mat behind the table. */
  private makeCushion(scene: Scene): Mesh {
    const cotton = new PBRMaterial("M_monks_cushion", scene);
    cotton.albedoColor = new Color3(0.2, 0.035, 0.03);
    cotton.roughness = 0.92;
    cotton.maxSimultaneousLights = 8;
    cotton.albedoTexture = weave(scene);
    const c = CreateSphere("monks_cushion", { segments: 20, diameter: 1, updatable: true }, scene);
    c.scaling.set(0.52, 0.1, 0.5);
    c.position.set(MONKS.cushion.x, MONKS.cushion.y + 0.05, MONKS.cushion.z);
    // Squared off: a cushion, not a ball.
    const pos = c.getVerticesData("position")!;
    for (let i = 0; i < pos.length; i += 3) {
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
    }
    c.updateVerticesData("position", pos);
    c.material = cotton;
    c.isPickable = false;
    c.rotation.y = 0.08;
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
    // Physically calibrated warm lantern backlight through the cotton (zero blown-out white sheet!)
    mat.emissiveTexture = clothGlow(scene);
    mat.emissiveColor = Color3.White();
    mat.emissiveIntensity = 0.24;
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
    const rattanMat = new PBRMaterial("M_yard_lamp_rattan", scene);
    rattanMat.albedoColor = Color3.FromHexString("#4b3922").toLinearSpace();
    rattanMat.roughness = 0.94;
    rattanMat.metallic = 0.0;
    rattanMat.maxSimultaneousLights = 6;

    const rustedIron = new PBRMaterial("M_yard_lamp_iron", scene);
    rustedIron.albedoColor = Color3.FromHexString("#2b221c").toLinearSpace();
    rustedIron.roughness = 0.76;
    rustedIron.metallic = 0.62;
    rustedIron.maxSimultaneousLights = 6;

    const tinHoodMat = new PBRMaterial("M_yard_lamp_tin_hood", scene);
    tinHoodMat.albedoColor = Color3.FromHexString("#38342f").toLinearSpace();
    tinHoodMat.roughness = 0.64;
    tinHoodMat.metallic = 0.55;
    tinHoodMat.backFaceCulling = false;
    tinHoodMat.maxSimultaneousLights = 6;

    const stoneMat = new PBRMaterial("M_yard_lamp_base_stone", scene);
    stoneMat.albedoColor = Color3.FromHexString("#463529").toLinearSpace();
    stoneMat.roughness = 0.95;
    stoneMat.metallic = 0.0;
    stoneMat.maxSimultaneousLights = 6;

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
      x = 0.32 + (1.05 - 0.32) * k * k;
      if (k >= 1) return this.endShadow();
    } else if (since < comeIn) {
      const k = since / comeIn;
      x = 1.05 - 0.73 * (1 - (1 - k) * (1 - k));
    } else if (since < comeIn + lean) {
      const k = (since - comeIn) / lean;
      x = 0.32 - 0.2 * k * k * (3 - 2 * k);
      breath = k;
    } else if (since < comeIn + lean + stay) {
      x = 0.12;
      breath = 1;
    } else {
      const k = Math.min(1, (since - comeIn - lean - stay) / goOut);
      x = 0.12 + 0.93 * k * k;
      breath = 1 - k;
      if (k >= 1) return this.endShadow();
    }
    // Where she stands: on the line from the lamp through the cloth's middle. The lamp
    // throws her shadow onto the cloth grown by `f`, from the lamp's own height.
    const lamp = CLOTH.lamp;
    const standX = CLOTH.x + x;
    const f = (lamp.x - CLOTH.x) / Math.max(0.05, lamp.x - standX);
    const sway = 0.012 * Math.sin(t * 0.7) + 0.006 * Math.sin(t * 1.9);
    // Faint and spread out far from the cloth, dark and sharp against it.
    const dark = Math.max(0, Math.min(1, (1.15 - x) / 1.0));
    this.paintCloth({
      feetY: lamp.y + (0 - lamp.y) * f,
      z: lamp.z + (CLOTH.stand.z - lamp.z) * f + sway * f,
      f,
      lift: 1 + 0.006 * Math.sin(t * 1.6) * breath,
      alpha: 0.18 + 0.74 * dark ** 1.3,
    });
    // The cloth bellies out towards Sora where her face is, breathing.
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
    g.addColorStop(0, "rgb(185,124,62)");
    g.addColorStop(0.28, "rgb(112,72,34)");
    g.addColorStop(0.62, "rgb(36,22,10)");
    g.addColorStop(1, "rgb(6,4,2)");
    c.globalAlpha = 1;
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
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
      // Her face on the cloth: the lamp's line through her face (1.62 m up, at her z).
      const fy = lamp.y + (1.62 - lamp.y) * f;
      const fz = lamp.z + (CLOTH.stand.z - lamp.z) * f;
      const press = amount * (0.05 + 0.012 * Math.sin(t * 1.6));
      for (let i = 0; i < out.length; i += 3) {
        const d2 = ((out[i + 1] - fy) / 0.13) ** 2 + ((out[i + 2] - fz) / 0.11) ** 2;
        out[i] -= press * Math.exp(-d2);
      }
    }
    this.cloth.updateVerticesData("position", out);
  }

  // ------------------------------------------------------------------ the power
  /** The power sags: the horns hum, the bulb stays weak. */
  cutPower(): void {
    if (this.powerAt >= 0) return;
    this.powerAt = this.time;
    const hum = this.hum;
    if (hum) {
      hum.volume = 0.32;
      hum.play();
      hum.setVolume(0, { duration: POWER.hum });
    }
  }

  private stepPower(t: number): void {
    if (this.powerAt < 0) return;
    const since = t - this.powerAt;
    this.setBulb(bulbSag(since));
    if (since > POWER.hum + 0.5) this.hum?.stop();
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

  /** Away from the funeral for good (dawn). */
  stop(): void {
    this.hum?.stop();
    this.steam.stop();
  }
}

/** Unbleached cotton weave: an off-white with the threads' faint grid and slubs. */
function weave(scene: Scene, light = false): DynamicTexture {
  const size = 256;
  const tex = new DynamicTexture(
    light ? "T_cotton_weave_white" : "T_cotton_weave",
    { width: size, height: size },
    scene,
    true,
  );
  const c = tex.getContext() as unknown as CanvasRenderingContext2D;
  const rand = seededRandom(light ? 1933_06 : 1933_07);
  c.fillStyle = light ? "rgb(236,232,222)" : "rgb(200,190,182)";
  c.fillRect(0, 0, size, size);
  for (let i = 0; i < size; i += 2) {
    c.fillStyle = `rgba(0,0,0,${0.03 + rand() * 0.04})`;
    c.fillRect(0, i, size, 1);
    c.fillStyle = `rgba(0,0,0,${0.02 + rand() * 0.03})`;
    c.fillRect(i, 0, 1, size);
  }
  for (let i = 0; i < 90; i++) {
    c.fillStyle = `rgba(${light ? "120,110,95" : "60,40,35"},${0.05 + rand() * 0.08})`;
    c.fillRect(rand() * size, rand() * size, 2 + rand() * 18, 1);
  }
  tex.update();
  tex.wrapU = tex.wrapV = 1;
  tex.uScale = 6;
  tex.vScale = 6;
  return tex;
}

/** The lamp's glow through the cotton, as seen from inside (painted by VigilWrongness). */
function clothGlow(scene: Scene): DynamicTexture {
  const tex = new DynamicTexture("T_funeral_cloth_glow", { width: 512, height: 512 }, scene, true);
  tex.level = 1.0;
  return tex;
}

/**
 * The shadow a lamp behind her throws through the cloth, drawn: a woman standing with
 * her head bowed and her long hair down over her face and breast, her right hand at her
 * breast, her left arm hanging, her dress to mid-shin and her bare feet a little apart.
 * Soft at the edges, as cotton softens a shadow; feet at the bottom of the texture.
 */
function shadowOfAWoman(): HTMLCanvasElement {
  const w = 256,
    h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const c = canvas.getContext("2d") as CanvasRenderingContext2D;
  c.clearRect(0, 0, w, h);
  const k = h / SHADOW_SIZE.height;
  const X = (m: number) => w / 2 + m * k;
  const Y = (m: number) => h - m * k;
  const body = () => {
    c.fillStyle = "black";
    c.beginPath();
    // The dress: shoulders down to the hem, the right shoulder a little lower.
    c.moveTo(X(-0.2), Y(1.33));
    c.quadraticCurveTo(X(0.0), Y(1.37), X(0.19), Y(1.31));
    c.lineTo(X(0.17), Y(1.02));
    c.lineTo(X(0.25), Y(0.36));
    c.quadraticCurveTo(X(0.02), Y(0.33), X(-0.24), Y(0.37));
    c.lineTo(X(-0.17), Y(1.02));
    c.closePath();
    c.fill();
    // Her legs below the hem, bare, a little apart.
    c.fillRect(X(-0.1), Y(0.37), 0.06 * k, 0.33 * k);
    c.fillRect(X(0.045), Y(0.37), 0.06 * k, 0.33 * k);
    // Her left arm hanging (to the right on the cloth), the hand by her thigh.
    c.beginPath();
    c.moveTo(X(0.17), Y(1.3));
    c.quadraticCurveTo(X(0.27), Y(1.05), X(0.25), Y(0.74));
    c.lineTo(X(0.2), Y(0.73));
    c.quadraticCurveTo(X(0.2), Y(1.0), X(0.14), Y(1.2));
    c.fill();
    // Her right arm bent, the hand at her breast.
    c.beginPath();
    c.moveTo(X(-0.19), Y(1.3));
    c.quadraticCurveTo(X(-0.27), Y(1.1), X(-0.2), Y(1.02));
    c.quadraticCurveTo(X(-0.08), Y(1.08), X(-0.02), Y(1.17));
    c.lineTo(X(-0.05), Y(1.22));
    c.quadraticCurveTo(X(-0.12), Y(1.14), X(-0.16), Y(1.16));
    c.fill();
    // Neck, and the head bowed forward and a little to her right.
    c.fillRect(X(-0.035), Y(1.42), 0.07 * k, 0.1 * k);
    c.save();
    c.translate(X(-0.015), Y(1.47));
    c.rotate(-0.12);
    c.beginPath();
    c.ellipse(0, 0, 0.088 * k, 0.11 * k, 0, 0, Math.PI * 2);
    c.fill();
    c.restore();
    // Long hair, down over her face and breast and her shoulders, ragged at the ends.
    c.beginPath();
    c.moveTo(X(-0.1), Y(1.56));
    c.bezierCurveTo(X(-0.16), Y(1.45), X(-0.15), Y(1.22), X(-0.13), Y(0.98));
    for (let i = 0; i <= 10; i++) {
      const xm = -0.13 + (0.25 * i) / 10;
      const yEnd = 0.95 + 0.06 * Math.sin(i * 2.3) + 0.03 * Math.sin(i * 5.1);
      c.lineTo(X(xm), Y(yEnd));
    }
    c.bezierCurveTo(X(0.14), Y(1.2), X(0.13), Y(1.44), X(0.08), Y(1.57));
    c.quadraticCurveTo(X(-0.01), Y(1.62), X(-0.1), Y(1.56));
    c.fill();
  };
  // Cotton scatters the lamp's light: the shadow's edge softened, its middle full.
  c.filter = "blur(5px)";
  body();
  c.filter = "blur(1.5px)";
  body();
  c.filter = "none";
  return canvas;
}
