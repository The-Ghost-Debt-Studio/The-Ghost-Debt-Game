import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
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
 * - The loudspeakers lose their power with the bulb (POWER): the chant stops mid-phrase,
 *   the horns hum and fall quiet, and the bulb stays weak for the rest of the night.
 */
export class VigilWrongness {
  private time = 0;
  private chant: StaticSound | null = null;
  private hum: StaticSound | null = null;
  private powerAt = -1;
  private threadMesh: Mesh | null = null;
  private threadBase: Float32Array | null = null;
  private threadWorld: Vector3[] = [];
  private threadAt = -1;
  private readonly cushion: Mesh;
  private readonly cushionBase: Float32Array;
  private cushionAt = -1;
  private readonly steam: ParticleSystem;
  private readonly cloth: Mesh;
  private readonly clothBase: Float32Array;
  private readonly clothMaterial: StandardMaterial;
  private readonly shadowShape: HTMLCanvasElement;
  private readonly clothLight: DynamicTexture;
  private shadowAt = -1;
  private shadowRetreat = -1;
  private outsideLamp: PointLight | null = null;
  private bulbMeshes: { mesh: AbstractMesh; base: Color3; intensity: number }[] = [];
  private chantStopped = false;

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
    this.dentCushion(game.flags.get("ep1.haunt.monks", false) ? 1 : 0);

    // The white cloth between the west stilts, and the shadow that comes onto it.
    this.clothMaterial = new StandardMaterial("M_funeral_side_cloth", scene);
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
    const [chant, hum] = await Promise.all([
      audio.load(ep1AudioUrls("amb_ep1_village_chant_horns")),
      audio.load(ep1AudioUrls("amb_ep1_village_shop_buzz")),
    ]);
    if (chant) {
      this.chant = await audio.spatialSound("funeral_speakers_chant", chant, "ambience", SPEAKERS, {
        loop: true,
        minDistance: 9,
        maxDistance: 170,
        rolloffFactor: 0.8,
        volume: 0.55,
      });
      if (!dead) this.chant.play();
    }
    if (hum)
      this.hum = await audio.spatialSound("funeral_speakers_hum", hum, "sfx", SPEAKERS, {
        loop: true,
        minDistance: 6,
        maxDistance: 60,
        volume: 0,
      });
  }

  /** The chant stops for the night with the power. */
  get speakersDead(): boolean {
    return this.powerAt >= 0 || this.game.flags.get("ep1.haunt.speakers", false);
  }

  update(dt: number, sora: Vector3): void {
    this.time += dt;
    const t = this.time;
    const near = Math.hypot(sora.x - COFFIN.x, sora.z - COFFIN.z) < 22;
    this.steam.emitRate = near ? 5 : 0;
    this.stepThread(t);
    if (this.cushionAt >= 0) this.dentCushion(1 - cushionRise(t - this.cushionAt));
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
      base = this.threadBase;
    if (!mesh || !base || this.threadAt < 0) return;
    const since = t - this.threadAt;
    const pull = threadPull(since);
    const inv = mesh.getWorldMatrix().clone().invert();
    const out = new Float32Array(base.length);
    const x0 = COFFIN.x - 1.28,
      x1 = COFFIN.x + 1.28;
    const p = new Vector3();
    for (let i = 0, k = 0; i < base.length; i += 3, k++) {
      const w = this.threadWorld[k];
      const u = Math.max(0, Math.min(1, (w.x - x0) / (x1 - x0)));
      // A kink where a finger holds it, a little off the middle: drawn in (north, towards
      // the coffin) and down, the thread straight from there to each stake.
      const kink = u < 0.58 ? u / 0.58 : (1 - u) / 0.42;
      const tremble = pull > 0 ? 0.0045 * Math.sin(since * 47 + u * 7) * kink : 0;
      p.set(w.x, w.y - 0.07 * pull * kink + tremble, w.z - 0.1 * pull * kink);
      const l = Vector3.TransformCoordinates(p, inv);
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
    ps.start();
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
    const out = Float32Array.from(base);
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

  private makeCloth(scene: Scene, mat: StandardMaterial): Mesh {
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
    mat.diffuseTexture = weave(scene, true);
    mat.diffuseColor = new Color3(0.9, 0.88, 0.83);
    mat.specularColor = Color3.Black();
    mat.backFaceCulling = false;
    // The lamp's light through the cotton from the yard side, round where it hangs.
    mat.emissiveTexture = clothGlow(scene);
    mat.emissiveColor = Color3.Black();
    mat.maxSimultaneousLights = 8;
    mesh.material = mat;
    mesh.isPickable = false;
    // The bamboo pole it hangs from, tied to the stilts.
    const pole = CreateTube(
      "funeral_side_cloth_pole",
      {
        path: [
          new Vector3(CLOTH.x, CLOTH.top + 0.015, CLOTH.z0 + 0.12),
          new Vector3(CLOTH.x, CLOTH.top + 0.015, CLOTH.z1 - 0.12),
        ],
        radius: 0.018,
        tessellation: 10,
      },
      scene,
    );
    const bamboo = new PBRMaterial("M_funeral_cloth_pole", scene);
    bamboo.albedoColor = new Color3(0.36, 0.28, 0.14);
    bamboo.roughness = 0.6;
    bamboo.maxSimultaneousLights = 8;
    pole.material = bamboo;
    pole.isPickable = false;
    return mesh;
  }

  /** The lamp on its pole in the yard beyond the cloth, burning low, a light of its own. */
  private hangOutsideLamp(container: AssetContainer): void {
    const scene = this.game.scene;
    // Its own materials, so its glass glows with its own flame, not Sora's.
    const copy = container.instantiateModelsToScene((n) => `yard_lamp_${n}`, true, {
      doNotInstantiate: true,
    });
    const root = new TransformNode("yard_lamp", scene);
    for (const node of copy.rootNodes) node.parent = root;
    let top = -Infinity;
    for (const m of root.getChildMeshes(false)) {
      m.isPickable = false;
      m.computeWorldMatrix(true);
      top = Math.max(top, m.getBoundingInfo().boundingBox.maximumWorld.y);
      if (m.material instanceof PBRMaterial) {
        m.material.subSurface.isRefractionEnabled = false;
        m.material.maxSimultaneousLights = 8;
        if (/glass/i.test(m.material.name)) {
          m.material.alpha = 0.18;
          m.material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
          m.material.emissiveColor = new Color3(0.5, 0.32, 0.12);
        }
      }
    }
    const lamp = CLOTH.lamp;
    root.position.set(lamp.x, lamp.y + 0.12 - top, lamp.z);
    root.rotation.y = 1.2;
    // A bamboo pole stuck in the ground, a hook of wire at its top.
    const pole = CreateTube(
      "yard_lamp_pole",
      {
        path: [
          new Vector3(lamp.x + 0.12, -0.3, lamp.z + 0.05),
          new Vector3(lamp.x + 0.1, lamp.y + 0.28, lamp.z + 0.04),
          new Vector3(lamp.x + 0.02, lamp.y + 0.3, lamp.z + 0.01),
        ],
        radius: 0.016,
        tessellation: 8,
      },
      scene,
    );
    const bamboo = new PBRMaterial("M_yard_lamp_pole", scene);
    bamboo.albedoColor = new Color3(0.3, 0.24, 0.12);
    bamboo.roughness = 0.65;
    bamboo.maxSimultaneousLights = 8;
    pole.material = bamboo;
    pole.isPickable = false;
    const light = new PointLight("yard_lamp_light", lamp.add(new Vector3(0, -0.05, 0)), scene);
    light.diffuse = Color3.FromHexString("#FFC07A");
    light.range = 4.2;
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
    const g = c.createRadialGradient(cx, cy, 0, cx, cy, w * 0.75);
    g.addColorStop(0, "rgb(255,196,120)");
    g.addColorStop(0.25, "rgb(170,118,62)");
    g.addColorStop(0.6, "rgb(60,38,18)");
    g.addColorStop(1, "rgb(10,6,3)");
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
  /** The power sags: the chant stops, the horns hum, the bulb stays weak. */
  cutPower(): void {
    if (this.powerAt >= 0) return;
    this.powerAt = this.time;
    // Mid-phrase, as a loudspeaker does when its power goes.
    this.chant?.setVolume(0, { duration: 0.08 });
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
    if (since > 0.3 && !this.chantStopped) {
      this.chantStopped = true;
      this.chant?.stop();
    }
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
    this.chant?.stop();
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
  tex.level = 0.85;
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
