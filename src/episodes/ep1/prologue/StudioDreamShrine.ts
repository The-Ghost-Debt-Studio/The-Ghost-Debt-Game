import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Constants } from "@babylonjs/core/Engines/constants";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { ShadowGenerator } from "@babylonjs/core/Lights/Shadows/shadowGenerator";
import "@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import "@babylonjs/core/Meshes/thinInstanceMesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Light } from "@babylonjs/core/Lights/light";
import type { Scene } from "@babylonjs/core/scene";
import { realiseInstances } from "@/core/areaLoader";
import { seededRandom } from "@/audio/synth";
import type { MistPocket } from "@/render/mist";
import { useSoftFalloff } from "@/render/softLampFalloff";
import { villageBrandTextureUrl } from "@/shared/brandTextures";
import { VOTIVES, yawTo } from "../data/oldShrine";
import { DREAM_FOREST_TREES, DREAM_SHRINE_ORIGIN, clamp01 } from "../data/studioDream";
import { layFlames, modelSpace, shrineFlameMaterial, type Burn } from "../village/OldShrineModel";
import { layShrineGrain } from "../village/shrineDetail";
import {
  stringShrine,
  type ForestPost,
  type Hanger,
  type ShrineStrings,
} from "../village/shrineStrings";

/** Where the candles' warm light gathers low before the bound shrine doors. */
const SHRINE_GLOW = new Vector3(0.24, 0.88, 1.12);
/** Written yantra cloth strips hung along the overhead red ritual cords. */
const DREAM_STRIPS = [0, 1, 2, 3, 5, 6, 7, 10] as const;

interface MistWisp {
  readonly mesh: Mesh;
  readonly mat: PBRMaterial;
  readonly baseX: number;
  readonly baseY: number;
  readonly baseZ: number;
  readonly speed: number;
  readonly phase: number;
  readonly baseAlpha: number;
  readonly driftSpan: number;
}

interface RainDrop {
  x: number;
  y: number;
  z: number;
  readonly speed: number;
  readonly length: number;
}

interface EmberMote {
  readonly baseX: number;
  readonly baseZ: number;
  readonly speed: number;
  readonly phase: number;
  readonly height: number;
  readonly sway: number;
  readonly size: number;
}

interface VotiveRow {
  readonly mesh: Mesh;
  readonly own: Matrix;
  readonly sitters: readonly (typeof VOTIVES)[number][];
}

/**
 * Self-contained 3D nocturnal hidden forest shrine staged at `DREAM_SHRINE_ORIGIN`
 * for Episode 1's opening dream sequence:
 *
 * Uses the authentic Episode 1 `old_shrine.glb` (strangler-fig roots, carved gable face,
 * bound doors, 62 clay votives, 40+ live flickering candles, swaying red cords & yantra
 * strips), surrounded by a dark rain-slicked mud clearing, looming jungle trunks,
 * billowing ground mist, falling rain, rising embers, warm shadowed candlelight,
 * cool moonlight rim, and storm lightning — then disposes completely once Sora wakes.
 */
export class StudioDreamShrine {
  readonly root: TransformNode;
  /** Separate parent for dream lights so disabling `root` meshes never triggers Light `_resyncMeshes()`. */
  private readonly lightsRoot: TransformNode;
  readonly candleLight: PointLight;
  readonly shrineFaceLight: PointLight;
  readonly moonlightRim: PointLight;
  readonly lightningLight: PointLight;
  private readonly skyLight: HemisphericLight;
  private readonly shadows: ShadowGenerator | null;
  private asset: AssetContainer | null = null;
  private burn: Burn | null = null;
  private strings: ShrineStrings | null = null;
  private votiveRows: VotiveRow[] = [];
  private readonly allMeshes: Mesh[] = [];
  private readonly dynamicMeshes: AbstractMesh[] = [];
  private readonly ownedMaterials: PBRMaterial[] = [];
  private readonly ownedTextures: Texture[] = [];
  private readonly mists: MistWisp[] = [];
  private readonly rainDrops: RainDrop[] = [];
  private rainMesh: Mesh | null = null;
  private rainMatrices: Float32Array | null = null;
  private readonly embers: EmberMote[] = [];
  private emberMesh: Mesh | null = null;
  private emberMatrices: Float32Array | null = null;
  private readonly excludedFromStudioLights: Light[] = [];
  private readonly dreamLights: Light[];
  private readonly tmpSize = new Vector3();
  private readonly tmpPos = new Vector3();
  private readonly tmpQuat = new Quaternion();
  private readonly tmpMat = new Matrix();
  private lightningLevel = 0;
  private votivesTurned = false;
  private loaded = false;
  private disposed = false;

  constructor(
    private readonly scene: Scene,
    shadowMapSize: number,
  ) {
    this.root = new TransformNode("studio_dream_shrine_root", scene);
    this.root.position.copyFrom(DREAM_SHRINE_ORIGIN);
    this.root.computeWorldMatrix(true);

    this.lightsRoot = new TransformNode("studio_dream_shrine_lights", scene);
    this.lightsRoot.position.copyFrom(DREAM_SHRINE_ORIGIN);
    this.lightsRoot.computeWorldMatrix(true);

    // Pitch-dark nocturnal canopy fill (scoped strictly to dream meshes)
    this.skyLight = new HemisphericLight("dream_shrine_sky", new Vector3(0.1, 1, -0.25), scene);
    this.skyLight.diffuse = new Color3(0.14, 0.2, 0.34);
    this.skyLight.groundColor = new Color3(0.02, 0.018, 0.016);
    this.skyLight.specular = new Color3(0.1, 0.14, 0.22);
    this.skyLight.intensity = 0.24;

    // Warm flickering candlelight calibrated to ActOne's GLOW = 40 across the shrine steps, doors & votives
    this.candleLight = new PointLight("dream_shrine_candle", new Vector3(0.24, 0.92, 1.15), scene);
    this.candleLight.parent = this.lightsRoot;
    this.candleLight.diffuse = new Color3(1.0, 0.49, 0.16);
    this.candleLight.specular = new Color3(0.75, 0.4, 0.14);
    this.candleLight.range = 15;
    this.candleLight.intensity = 42;
    this.candleLight.metadata = { fogScatter: 0.045 };
    useSoftFalloff(this.candleLight);

    // Warm chiaroscuro bounce up across the carved Khmer gable face, weathered wood, and strangler roots
    this.shrineFaceLight = new PointLight(
      "dream_shrine_face_bounce",
      new Vector3(0.0, 2.25, 1.58),
      scene,
    );
    this.shrineFaceLight.parent = this.lightsRoot;
    this.shrineFaceLight.diffuse = new Color3(0.96, 0.52, 0.2);
    this.shrineFaceLight.specular = new Color3(0.45, 0.26, 0.12);
    this.shrineFaceLight.range = 9.5;
    this.shrineFaceLight.intensity = 14;
    this.shrineFaceLight.shadowEnabled = false;
    this.shrineFaceLight.metadata = { fogScatter: 0.015 };
    useSoftFalloff(this.shrineFaceLight);

    // Cold moonlight rim high behind the shrine to carve its roof ridge, roots & dark jungle trunks out of blackness
    this.moonlightRim = new PointLight(
      "dream_shrine_moon_rim",
      new Vector3(0.55, 5.2, -2.5),
      scene,
    );
    this.moonlightRim.parent = this.lightsRoot;
    this.moonlightRim.diffuse = new Color3(0.36, 0.55, 0.9);
    this.moonlightRim.specular = new Color3(0.35, 0.5, 0.8);
    this.moonlightRim.range = 24;
    this.moonlightRim.intensity = 22;
    this.moonlightRim.shadowEnabled = false;
    this.moonlightRim.metadata = { fogScatter: 0.04 };
    useSoftFalloff(this.moonlightRim);

    // Cold blue-white lightning burst behind the dark trees right before the thunderclap wake-up
    this.lightningLight = new PointLight(
      "dream_shrine_lightning",
      new Vector3(-2.4, 6.4, -5.6),
      scene,
    );
    this.lightningLight.parent = this.lightsRoot;
    this.lightningLight.diffuse = new Color3(0.74, 0.84, 1.0);
    this.lightningLight.specular = new Color3(0.65, 0.76, 1.0);
    this.lightningLight.range = 28;
    this.lightningLight.intensity = 0;
    this.lightningLight.shadowEnabled = false;
    this.lightningLight.metadata = { fogScatter: 0.06 };

    this.dreamLights = [
      this.skyLight,
      this.candleLight,
      this.shrineFaceLight,
      this.moonlightRim,
      this.lightningLight,
    ];
    // Outrank Studio priority-0/5/6 lights so shared dynamic dream meshes (e.g. Kanha) always bind
    // all 5 shrine lights within `maxSimultaneousLights = 8` without mutating Studio `excludedMeshes`.
    for (const light of this.dreamLights) light.renderPriority = 8;

    if (shadowMapSize > 0) {
      this.candleLight.shadowMinZ = 0.15;
      this.candleLight.shadowMaxZ = 13.5;
      this.shadows = new ShadowGenerator(Math.min(512, shadowMapSize), this.candleLight);
      this.shadows.usePoissonSampling = true;
      this.shadows.bias = 0.0025;
      this.shadows.normalBias = 0.008;
      this.shadows.darkness = 0.06;
    } else {
      this.candleLight.shadowEnabled = false;
      this.shadows = null;
    }
  }

  get isReady(): boolean {
    return this.loaded && !this.disposed;
  }

  /** Loads `old_shrine.glb`, constructs the dark forest clearing, cords, mist, rain, and embers. */
  async load(): Promise<boolean> {
    if (this.disposed) return false;
    try {
      const container = await LoadAssetContainerAsync(
        `${import.meta.env.BASE_URL}assets/ep1/old_shrine.glb`,
        this.scene,
      );
      if (this.disposed || this.scene.isDisposed) {
        container.dispose();
        return false;
      }
      this.asset = container;
      realiseInstances(container);
      this.styleShrineMaterials(container);
      container.addAllToScene();
      for (const node of container.rootNodes) {
        if (node.name === "__root__") node.parent = this.root;
      }

      const find = (name: string): TransformNode | null => {
        const node = container.getNodes().find((n) => n.name === name);
        return node instanceof TransformNode ? node : null;
      };
      const meshesOf = (node: TransformNode | null): Mesh[] =>
        node
          ? node
              .getChildMeshes(false)
              .filter((m): m is Mesh => m instanceof Mesh && m.getTotalVertices() > 0)
          : [];
      const shape = (name: string): Mesh[] => meshesOf(find(name));

      const shrineShadowCasters: Mesh[] = [];
      for (const name of [
        "front",
        "face",
        "platform",
        "walls",
        "roots",
        "wax",
        "cords",
        "hangings",
      ])
        for (const m of shape(`old_shrine_${name}`)) {
          this.registerMesh(m, true);
          if (name !== "wax") shrineShadowCasters.push(m);
        }
      for (const side of ["left", "right"] as const) {
        for (const m of [
          ...shape(`old_shrine_door_${side}`),
          ...shape(`old_shrine_cloth_${side}`),
        ]) {
          this.registerMesh(m, true);
          shrineShadowCasters.push(m);
        }
        for (const m of shape(`old_shrine_parted_${side}`)) this.hideUnused(m);
      }
      for (const m of [...shape("old_shrine_tied"), ...shape("old_shrine_web")])
        this.registerMesh(m, true);
      for (const name of ["ends", "held", "cut"])
        for (const m of shape(`old_shrine_${name}`)) this.hideUnused(m);

      // Clay votives lined up on the shrine steps and wet earth
      const copied = (name: string): Hanger | null => {
        const node = find(name);
        const [mesh] = meshesOf(node);
        if (!node || !mesh) return null;
        const built = node.computeWorldMatrix(true).clone().invert();
        return { mesh, own: mesh.computeWorldMatrix(true).multiply(built) };
      };
      const clay = modelSpace("dream_shrine_clay", this.root, this.scene);
      for (const kind of [0, 1, 2] as const) {
        const entry = copied(`old_shrine_votive_${kind}`);
        if (!entry) continue;
        entry.mesh.parent = clay;
        entry.mesh.position.setAll(0);
        entry.mesh.rotationQuaternion = Quaternion.Identity();
        entry.mesh.scaling.setAll(1);
        const sitters = VOTIVES.filter((v) => v.kind === kind);
        entry.mesh.thinInstanceSetBuffer(
          "matrix",
          new Float32Array(sitters.length * 16),
          16,
          false,
        );
        this.registerMesh(entry.mesh, true);
        shrineShadowCasters.push(entry.mesh);
        this.votiveRows.push({ mesh: entry.mesh, own: entry.own, sitters });
      }
      this.faceVotives(null);

      // Forest ground, leaf litter, dark looming jungle ring, and pitch-dark backdrop enclosure
      const forestPosts = this.buildDarkForestClearing(shrineShadowCasters);

      // Red ritual cords & swaying yantra cloth strips from the shrine eaves to flanking trees
      const cordMat = shape("old_shrine_cords")[0]?.material ?? null;
      const strips = DREAM_STRIPS.map((k) => copied(`old_shrine_strip_${k}`)).filter(
        (h): h is Hanger => h !== null,
      );
      const dolls = ([0, 1] as const)
        .map((k) => copied(`old_shrine_effigy_${k}`))
        .filter((h): h is Hanger => h !== null);
      if (cordMat && strips.length > 0 && dolls.length > 0 && forestPosts.length > 0) {
        this.root.computeWorldMatrix(true);
        const toLocal = this.root.getWorldMatrix().clone().invert();
        this.strings = stringShrine(this.scene, {
          root: this.root,
          holder: modelSpace("dream_shrine_strung", this.root, this.scene),
          tie: (name) => {
            const node = find(`old_shrine_tie_${name}`);
            if (!node) return new Vector3(0, 2.2, 0.5);
            node.computeWorldMatrix(true);
            return Vector3.TransformCoordinates(node.getAbsolutePosition(), toLocal);
          },
          posts: forestPosts,
          limbs: [],
          strips,
          dolls,
          cord: cordMat,
        });
        for (const m of this.strings.meshes) this.registerMesh(m, true);
      }

      // 40+ live flickering candle flames along the shrine steps
      this.root.computeWorldMatrix(true);
      const invRoot = this.root.getWorldMatrix().clone().invert();
      const wicks = container
        .getNodes()
        .filter((n): n is TransformNode => /^old_shrine_wick_\d+$/.test(n.name))
        .map((n) => {
          n.computeWorldMatrix(true);
          return Vector3.TransformCoordinates(n.getAbsolutePosition(), invRoot);
        });
      if (wicks.length > 0) {
        const flameMat = shrineFlameMaterial(this.scene);
        flameMat.emissiveColor.set(3.4, 2.35, 1.4);
        this.ownedMaterials.push(flameMat);
        if (flameMat.emissiveTexture instanceof Texture) {
          this.ownedTextures.push(flameMat.emissiveTexture);
        }
        this.burn = layFlames(this.scene, "dream_shrine_flame", this.root, wicks, flameMat);
        const flameMesh = this.scene.getMeshByName("dream_shrine_flame");
        if (flameMesh instanceof Mesh) this.registerMesh(flameMesh, false);
      }

      // Hide any unused leaf template meshes from `old_shrine.glb` (e.g. unstrung strips 4/8/9/11)
      // while skipping 0-vertex container nodes like `__root__` so the entire shrine stays visible!
      const registered = new Set<AbstractMesh>(this.allMeshes);
      for (const mesh of container.meshes) {
        if (mesh instanceof Mesh && mesh.getTotalVertices() > 0 && !registered.has(mesh)) {
          this.hideUnused(mesh);
        }
      }

      // Layered drifting ground mist, nocturnal rain streaks, and rising warm candle embers
      this.buildGroundMist();
      this.buildNocturnalRain();
      this.buildCandleEmbers();

      // Bind real close-up bark & pitted stone detail maps onto the shrine roots/platform/votives
      // before warmup so shaders compile once behind the loading screen.
      await layShrineGrain(this.scene, this.allMeshes).catch(() => undefined);
      if (this.disposed || this.scene.isDisposed) return false;

      // Strictly isolate dream lighting <-> Studio lighting
      this.isolateLighting(shrineShadowCasters);

      this.loaded = true;
      return true;
    } catch (error) {
      console.warn("[StudioDreamShrine] failed to load hidden shrine dream stage", error);
      return false;
    }
  }

  /** Three subtle low nocturnal mist pockets for `game.pipeline.fog.setMistPockets` so the shrine stays razor-sharp. */
  getMistPockets(): MistPocket[] {
    const o = DREAM_SHRINE_ORIGIN;
    return [
      // Whisper-thin ankle mist pooling low across the wet mud & votive apron without hiding the shrine
      {
        x: o.x,
        z: o.z + 2.8,
        radiusX: 5.5,
        radiusZ: 4.5,
        baseY: -0.15,
        height: 0.45,
        density: 0.032,
      },
      // Deep cold forest mist swallowing only the outer flanking tree rings
      {
        x: o.x - 4.8,
        z: o.z - 1.2,
        radiusX: 6.5,
        radiusZ: 7.5,
        baseY: -0.15,
        height: 1.15,
        density: 0.055,
      },
      {
        x: o.x + 4.8,
        z: o.z - 1.2,
        radiusX: 6.5,
        radiusZ: 7.5,
        baseY: -0.15,
        height: 1.15,
        density: 0.055,
      },
    ];
  }

  /** Dream lights that scatter through `VolumetricFog`. */
  getFogLights(): PointLight[] {
    return [this.candleLight, this.moonlightRim, this.lightningLight];
  }

  /** Triggers a sudden cold forest wind gust across hanging yantra cloths & red cords. */
  triggerGust(): void {
    this.strings?.gust();
  }

  /** Fires a cold blue-white lightning burst behind the dark forest trees (`0..1` peak). */
  setLightning(level: number): void {
    this.lightningLevel = clamp01(level);
  }

  /** Turns the 62 clay votives subtly toward Sora's dream camera eye for eerie unease. */
  turnVotivesToward(eye: Vector3): void {
    if (this.votivesTurned || this.disposed) return;
    this.votivesTurned = true;
    this.faceVotives({ x: eye.x, z: eye.z });
    this.shadows?.getShadowMap()?.resetRefreshCounter();
  }

  /** Updates candle flames, flickering light, swaying cords, drifting mist, rain, and embers. */
  update(
    dt: number,
    clock: number,
    eye: Vector3,
    candleStrength: number,
    reducedMotion: boolean,
  ): void {
    if (!this.loaded || this.disposed) return;
    const c = clamp01(candleStrength);
    const flicker = reducedMotion
      ? 1
      : 0.86 +
        0.1 * Math.sin(clock * 6.8) +
        0.06 * Math.sin(clock * 15.7 + 1.1) +
        0.04 * Math.cos(clock * 23.4);

    // Warm candlelight sputters dramatically as `candleStrength` dips during Beat 2
    const sputter = c < 0.7 ? 0.55 + 0.45 * Math.sin(clock * 31.0) : 1;
    const level = Math.max(0.08, c * flicker * sputter);
    this.candleLight.intensity = 42 * level;
    this.shrineFaceLight.intensity = 14 * level;
    this.candleLight.position.set(
      SHRINE_GLOW.x + (reducedMotion ? 0 : Math.sin(clock * 5.2) * 0.035),
      SHRINE_GLOW.y + 0.04 + (reducedMotion ? 0 : Math.cos(clock * 7.4) * 0.02),
      SHRINE_GLOW.z + 0.03,
    );

    // Lightning illumination cutting through the dark canopy behind the shrine
    this.lightningLight.intensity = 180 * this.lightningLevel;
    this.skyLight.intensity = 0.24 + 0.66 * this.lightningLevel;

    // Live 40+ candle flames
    if (this.burn) {
      this.burn(
        clock,
        (i) => Math.max(0.08, c * (0.86 + 0.14 * Math.sin(clock * (5.2 + (i % 4)) + i * 1.7))),
        eye,
      );
    }

    // Swaying overhead red cords & yantra strips
    this.strings?.sway(reducedMotion ? 0 : dt, reducedMotion ? 1 : 0.15);

    // Billowing ground mist & incense wisps
    for (const w of this.mists) {
      const dx = reducedMotion ? 0 : Math.sin(clock * w.speed + w.phase) * w.driftSpan;
      const dy = reducedMotion ? 0 : Math.cos(clock * w.speed * 0.7 + w.phase) * 0.06;
      w.mesh.position.set(w.baseX + dx, w.baseY + dy, w.baseZ);
      const yaw =
        Math.atan2(
          eye.x - (DREAM_SHRINE_ORIGIN.x + w.baseX + dx),
          eye.z - (DREAM_SHRINE_ORIGIN.z + w.baseZ),
        ) + Math.PI;
      w.mesh.rotation.y = yaw;
      w.mat.alpha = w.baseAlpha * (0.75 + 0.25 * level + 0.35 * this.lightningLevel);
    }

    // Nocturnal falling rain streaks
    if (this.rainMesh && this.rainMatrices) {
      const move = reducedMotion ? 0 : dt;
      for (let i = 0; i < this.rainDrops.length; i++) {
        const drop = this.rainDrops[i];
        drop.y -= drop.speed * move;
        drop.x -= 0.65 * move;
        if (drop.y < -0.1) {
          drop.y = 6.2 + (i % 7) * 0.38;
          drop.x = ((i * 1.731) % 11.4) - 5.7;
        }
        const yaw =
          Math.atan2(
            eye.x - (DREAM_SHRINE_ORIGIN.x + drop.x),
            eye.z - (DREAM_SHRINE_ORIGIN.z + drop.z),
          ) + Math.PI;
        this.tmpSize.set(0.011, drop.length, 1);
        Quaternion.RotationYawPitchRollToRef(yaw, 0, -0.09, this.tmpQuat);
        this.tmpPos.set(drop.x, drop.y, drop.z);
        Matrix.ComposeToRef(this.tmpSize, this.tmpQuat, this.tmpPos, this.tmpMat);
        this.tmpMat.copyToArray(this.rainMatrices, i * 16);
      }
      this.rainMesh.thinInstanceBufferUpdated("matrix");
    }

    // Rising warm candle embers curling upward into the dark canopy
    if (this.emberMesh && this.emberMatrices) {
      for (let i = 0; i < this.embers.length; i++) {
        const e = this.embers[i];
        const cycle = reducedMotion ? 0.35 : (((clock * e.speed + e.phase) % 1) + 1) % 1;
        const fade = Math.sin(cycle * Math.PI) * c;
        const s = e.size * (0.45 + 0.75 * fade);
        const ex = e.baseX + Math.sin(clock * 1.4 + e.phase * 6.28) * e.sway;
        const ey = 0.25 + cycle * e.height;
        const ez = e.baseZ + Math.cos(clock * 1.1 + e.phase * 4.5) * e.sway * 0.6;
        const yaw =
          Math.atan2(eye.x - (DREAM_SHRINE_ORIGIN.x + ex), eye.z - (DREAM_SHRINE_ORIGIN.z + ez)) +
          Math.PI;
        this.tmpSize.set(s, s, 1);
        Quaternion.RotationYawPitchRollToRef(yaw, 0, 0, this.tmpQuat);
        this.tmpPos.set(ex, ey, ez);
        Matrix.ComposeToRef(this.tmpSize, this.tmpQuat, this.tmpPos, this.tmpMat);
        this.tmpMat.copyToArray(this.emberMatrices, i * 16);
      }
      this.emberMesh.thinInstanceBufferUpdated("matrix");
    }
  }

  /** Instant zero-recompile hide/show for the crisp wake-up blink into the bedroom. */
  setVisible(visible: boolean): void {
    if (this.disposed) return;
    this.root.setEnabled(visible);
    for (const m of this.allMeshes) m.isVisible = visible;
    // Never call `light.setEnabled(false)` during the cut: Babylon's `Light.setEnabled` runs
    // `_resyncMeshes()` across the whole scene. Zeroing intensities costs 0 ms and preserves shaders.
    if (!visible) {
      for (const light of this.dreamLights) light.intensity = 0;
    }
  }

  /**
   * Registers external dynamic dream meshes (e.g. Kanha's 3D apparition) with the shrine's
   * dream lights so she reacts realistically to flickering candlelight, moonlight, and lightning.
   * Uses `.push()` rather than array reassignment to avoid full-scene `_resyncMeshes()`.
   */
  includeDynamicMeshes(
    meshes: readonly AbstractMesh[],
    options: { excludeFromStudioLights?: boolean } = {},
  ): void {
    if (this.disposed || meshes.length === 0) return;
    for (const light of this.dreamLights) {
      const target = light.includedOnlyMeshes;
      const added: AbstractMesh[] = [];
      for (const mesh of meshes) {
        if (!target.includes(mesh)) added.push(mesh);
      }
      if (added.length) target.push(...added);
    }
    if (options.excludeFromStudioLights) {
      for (const mesh of meshes) {
        if (!this.dynamicMeshes.includes(mesh)) this.dynamicMeshes.push(mesh);
      }
      for (const light of this.excludedFromStudioLights) {
        const target = light.excludedMeshes;
        const added: AbstractMesh[] = [];
        for (const mesh of meshes) {
          if (!target.includes(mesh)) added.push(mesh);
        }
        if (added.length) target.push(...added);
      }
    }
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.loaded = false;

    // Remove only dream meshes in-place via `splice` (NEVER reassign `light.excludedMeshes = ...`,
    // which invokes `_resyncMeshes()` across every Studio mesh and forces WebGPU shader stalls!).
    const dreamSet = new Set<AbstractMesh>([...this.allMeshes, ...this.dynamicMeshes]);
    for (const light of this.excludedFromStudioLights) {
      const excluded = light.excludedMeshes;
      for (let i = excluded.length - 1; i >= 0; i--) {
        if (dreamSet.has(excluded[i])) excluded.splice(i, 1);
      }
    }
    this.excludedFromStudioLights.length = 0;
    this.dynamicMeshes.length = 0;

    this.shadows?.dispose();
    for (const light of this.dreamLights) light.dispose();
    this.asset?.dispose();
    this.asset = null;

    for (const m of this.allMeshes) {
      if (!m.isDisposed()) m.dispose(false, false);
    }
    this.allMeshes.length = 0;
    for (const mat of this.ownedMaterials) mat.dispose(true, false);
    this.ownedMaterials.length = 0;
    for (const tex of this.ownedTextures) tex.dispose();
    this.ownedTextures.length = 0;
    if (!this.lightsRoot.isDisposed()) this.lightsRoot.dispose();
    if (!this.root.isDisposed()) this.root.dispose();
  }

  private registerMesh(mesh: Mesh, receiveShadows: boolean): Mesh {
    mesh.isPickable = false;
    mesh.receiveShadows = receiveShadows;
    mesh.alwaysSelectAsActiveMesh = true;
    this.allMeshes.push(mesh);
    return mesh;
  }

  private hideUnused(mesh: Mesh): void {
    mesh.setEnabled(false);
    mesh.isVisible = false;
    mesh.isPickable = false;
  }

  private styleShrineMaterials(asset: AssetContainer): void {
    for (const material of asset.materials) {
      if (!(material instanceof PBRMaterial)) continue;
      material.maxSimultaneousLights = 8;
      if (/_yantra$/.test(material.name)) {
        material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
        material.alphaCutOff = 0.45;
        material.backFaceCulling = false;
        material.twoSidedLighting = true;
        material.metallicF0Factor = 0.3;
        material.subSurface.isTranslucencyEnabled = true;
        material.subSurface.translucencyIntensity = 0.28;
        material.subSurface.useAlbedoToTintTranslucency = true;
        material.albedoColor.set(0.5, 0.46, 0.42);
      } else if (/_cord$/.test(material.name)) {
        material.albedoColor.set(0.42, 0.16, 0.15);
        material.metallicF0Factor = 0;
        material.ambientTextureImpactOnAnalyticalLights = 1;
        if (material.bumpTexture) material.bumpTexture.level = 1.4;
      }
    }
  }

  private faceVotives(worldTarget: { x: number; z: number } | null): void {
    const centre = worldTarget
      ? {
          x: worldTarget.x - DREAM_SHRINE_ORIGIN.x,
          z: worldTarget.z - DREAM_SHRINE_ORIGIN.z,
        }
      : { x: 0, z: 0.4 };
    for (const { mesh, own, sitters } of this.votiveRows) {
      sitters.forEach((sitter, i) => {
        const yaw = yawTo(sitter, centre) + sitter.askew;
        const matrix = own.multiply(
          Matrix.Compose(
            new Vector3(sitter.scale, sitter.scale, sitter.scale),
            Quaternion.RotationAxis(Vector3.UpReadOnly, -yaw),
            new Vector3(-sitter.x, sitter.y, sitter.z),
          ),
        );
        mesh.thinInstanceSetMatrixAt(i, matrix, i === sitters.length - 1);
      });
      mesh.thinInstanceRefreshBoundingInfo(false);
    }
  }

  private loadTiledTex(url: string, uScale: number, vScale: number): Texture {
    const tex = new Texture(url, this.scene, false, false, Texture.TRILINEAR_SAMPLINGMODE);
    tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE;
    tex.uScale = uScale;
    tex.vScale = vScale;
    tex.anisotropicFilteringLevel = 8;
    this.ownedTextures.push(tex);
    return tex;
  }

  private buildDarkForestClearing(shadowCasters: Mesh[]): ForestPost[] {
    const scene = this.scene;
    const rng = seededRandom(193207);

    // 1. Rain-slicked dark mud & moss forest floor with subtle depressed trail & wet sheen
    const ground = CreateGround(
      "dream_shrine_ground",
      { width: 32, height: 32, subdivisions: 44, updatable: true },
      scene,
    );
    ground.parent = this.root;
    ground.position.set(0, -0.015, 0.5);
    const pos = ground.getVerticesData("position");
    if (pos) {
      for (let i = 0; i < pos.length; i += 3) {
        const gx = pos[i];
        const gz = pos[i + 2];
        const distFromShrine = Math.hypot(gx, gz);
        // Keep the shrine footprint & votive apron flat; sculpt gentle wet mud mounds outside
        const apron = clamp01((distFromShrine - 2.3) / 2.2);
        const trailDip = gz > 1.8 && Math.abs(gx) < 1.3 ? -0.055 * (1 - Math.abs(gx) / 1.3) : 0;
        const undul =
          (Math.sin(gx * 0.65 + 0.4) * Math.cos(gz * 0.58 - 0.3) * 0.16 +
            Math.sin(gx * 1.45 - gz * 1.2) * 0.05) *
          apron;
        pos[i + 1] = undul + trailDip;
      }
      ground.updateVerticesData("position", pos);
      ground.createNormals(true);
    }
    const groundMat = new PBRMaterial("M_dream_shrine_ground", scene);
    groundMat.albedoTexture = this.loadTiledTex(villageBrandTextureUrl("sh_moss_bc"), 5.5, 5.5);
    groundMat.bumpTexture = this.loadTiledTex(villageBrandTextureUrl("sh_moss_n"), 5.5, 5.5);
    groundMat.bumpTexture.level = 1.25;
    groundMat.albedoColor = new Color3(0.22, 0.21, 0.17);
    groundMat.metallic = 0.04;
    // Rain-slicked dark mud reflects warm golden candle highlights along the path
    groundMat.roughness = 0.28;
    groundMat.maxSimultaneousLights = 8;
    ground.material = groundMat;
    this.ownedMaterials.push(groundMat);
    this.registerMesh(ground, true);

    // 2. Damp fallen leaf litter aprons scattered beside the mud path and under trees
    const leafMat = new PBRMaterial("M_dream_shrine_leaves", scene);
    leafMat.albedoTexture = this.loadTiledTex(villageBrandTextureUrl("sh_dryleaf_bc"), 2, 2);
    leafMat.bumpTexture = this.loadTiledTex(villageBrandTextureUrl("sh_dryleaf_n"), 2, 2);
    leafMat.albedoColor = new Color3(0.22, 0.19, 0.14);
    leafMat.roughness = 0.46;
    leafMat.metallic = 0;
    leafMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    const leafMask = this.paintSoftDiscMask("T_dream_shrine_leaf_mask");
    leafMat.opacityTexture = leafMask;
    leafMat.disableDepthWrite = true;
    leafMat.zOffset = -1;
    leafMat.maxSimultaneousLights = 8;
    this.ownedMaterials.push(leafMat);

    const leafPatches = [
      [-1.95, 2.8, 2.5],
      [2.1, 2.5, 2.4],
      [-2.4, 0.5, 2.7],
      [2.5, 0.4, 2.6],
      [-1.4, 4.6, 2.3],
      [1.65, 4.8, 2.2],
    ] as const;
    for (let i = 0; i < leafPatches.length; i++) {
      const [lx, lz, size] = leafPatches[i];
      const patch = CreateGround(`dream_shrine_leaf_${i}`, { width: size, height: size }, scene);
      patch.parent = this.root;
      patch.position.set(lx, 0.015, lz);
      patch.rotation.y = rng() * Math.PI * 2;
      patch.material = leafMat;
      this.registerMesh(patch, true);
    }

    // 3. Looming dark Cambodian banyan / jungle trunks & hanging aerial roots
    const barkMat = new PBRMaterial("M_dream_shrine_bark", scene);
    barkMat.albedoTexture = this.loadTiledTex(
      villageBrandTextureUrl("haunt_ward_post_bark_bc"),
      2,
      5,
    );
    barkMat.bumpTexture = this.loadTiledTex(villageBrandTextureUrl("haunt_ward_post_bark_n"), 2, 5);
    barkMat.bumpTexture.level = 1.3;
    barkMat.albedoColor = new Color3(0.24, 0.21, 0.18);
    barkMat.roughness = 0.72;
    barkMat.metallic = 0;
    barkMat.maxSimultaneousLights = 8;
    this.ownedMaterials.push(barkMat);

    const posts: ForestPost[] = [];
    for (let i = 0; i < DREAM_FOREST_TREES.length; i++) {
      const spec = DREAM_FOREST_TREES[i];
      const trunk = CreateCylinder(
        `dream_shrine_tree_${i}`,
        {
          height: spec.height,
          diameterBottom: spec.radius * 2.5,
          diameterTop: spec.radius * 1.45,
          tessellation: 10,
        },
        scene,
      );
      trunk.parent = this.root;
      trunk.position.set(spec.x, spec.height * 0.46, spec.z);
      trunk.rotation.set(spec.lean[0], rng() * Math.PI * 2, spec.lean[1]);
      trunk.material = barkMat;
      this.registerMesh(trunk, true);
      if (Math.hypot(spec.x, spec.z) < 7.5) shadowCasters.push(trunk);

      // Organic flared buttress roots hugging the lower trunk seamlessly into the wet mud
      const rootCount = 3 + (i % 2);
      for (let r = 0; r < rootCount; r++) {
        const ang = (r / rootCount) * Math.PI * 2 + rng() * 0.6;
        const buttress = CreateCylinder(
          `dream_shrine_root_${i}_${r}`,
          {
            height: 1.05,
            diameterBottom: spec.radius * 0.95,
            diameterTop: spec.radius * 0.24,
            tessellation: 7,
          },
          scene,
        );
        buttress.parent = this.root;
        buttress.position.set(
          spec.x + Math.cos(ang) * spec.radius * 0.72,
          0.34,
          spec.z + Math.sin(ang) * spec.radius * 0.72,
        );
        buttress.rotation.set(Math.sin(ang) * 0.24, 0, -Math.cos(ang) * 0.24);
        buttress.material = barkMat;
        this.registerMesh(buttress, true);
      }

      // Thin hanging banyan aerial vines on the closer trees
      if (i < 9) {
        for (let v = 0; v < 2; v++) {
          const ang = rng() * Math.PI * 2;
          const off = spec.radius * (1.25 + rng() * 0.65);
          const vh = 2.6 + rng() * 2.8;
          const vine = CreateCylinder(
            `dream_shrine_vine_${i}_${v}`,
            { height: vh, diameterBottom: 0.014, diameterTop: 0.032, tessellation: 5 },
            scene,
          );
          vine.parent = this.root;
          vine.position.set(
            spec.x + Math.cos(ang) * off,
            4.6 - vh * 0.45,
            spec.z + Math.sin(ang) * off,
          );
          vine.rotation.set((rng() - 0.5) * 0.08, 0, (rng() - 0.5) * 0.08);
          vine.material = barkMat;
          this.registerMesh(vine, false);
        }
      }

      if (spec.tiePost) {
        const trunkRadiusAtHeight = spec.radius * 0.92;
        posts.push({
          x: DREAM_SHRINE_ORIGIN.x + spec.x,
          z: DREAM_SHRINE_ORIGIN.z + spec.z,
          y: DREAM_SHRINE_ORIGIN.y,
          radius: () => trunkRadiusAtHeight,
        });
      }
    }

    // 4. Pitch-dark nocturnal forest cylinder & low overhanging canopy dome so ZERO bright sky leaks
    const skyBackdropMat = new PBRMaterial("M_dream_shrine_night_enclosure", scene);
    skyBackdropMat.unlit = true;
    const nightTex = this.paintNightCanopyTexture();
    skyBackdropMat.albedoTexture = nightTex;
    skyBackdropMat.emissiveTexture = nightTex;
    skyBackdropMat.emissiveColor = new Color3(0.75, 0.85, 1.0);
    skyBackdropMat.backFaceCulling = false;
    this.ownedMaterials.push(skyBackdropMat);

    const enclosure = CreateCylinder(
      "dream_shrine_enclosure",
      { height: 18, diameter: 31, tessellation: 24, sideOrientation: Mesh.BACKSIDE },
      scene,
    );
    enclosure.parent = this.root;
    enclosure.position.set(0, 7.2, 0.5);
    enclosure.material = skyBackdropMat;
    this.registerMesh(enclosure, false);

    // Overhead silhouetted canopy boughs blocking the top edge of the frame
    const canopyMat = new PBRMaterial("M_dream_shrine_canopy", scene);
    canopyMat.albedoColor = new Color3(0.03, 0.045, 0.04);
    canopyMat.roughness = 0.95;
    canopyMat.metallic = 0;
    const canopyMask = this.paintCanopySilhouetteMask();
    canopyMat.opacityTexture = canopyMask;
    canopyMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    canopyMat.backFaceCulling = false;
    canopyMat.disableDepthWrite = true;
    canopyMat.maxSimultaneousLights = 8;
    this.ownedMaterials.push(canopyMat);

    const boughs = [
      [0, 5.2, -1.2, 13, 10, Math.PI / 2],
      [-2.8, 4.4, 2.2, 8.5, 6.5, Math.PI / 2 + 0.14],
      [2.9, 4.5, 2.1, 8.5, 6.5, Math.PI / 2 - 0.12],
    ] as const;
    for (let i = 0; i < boughs.length; i++) {
      const [bx, by, bz, bw, bh, rx] = boughs[i];
      const bough = CreatePlane(`dream_shrine_canopy_${i}`, { width: bw, height: bh }, scene);
      bough.parent = this.root;
      bough.position.set(bx, by, bz);
      bough.rotation.set(rx, i * 0.9, 0);
      bough.material = canopyMat;
      bough.alphaIndex = 6;
      this.registerMesh(bough, false);
    }

    return posts;
  }

  private buildGroundMist(): void {
    const scene = this.scene;
    const mistTex = this.paintSoftMistTexture();

    const specs: readonly {
      x: number;
      y: number;
      z: number;
      w: number;
      h: number;
      warm: boolean;
      alpha: number;
      speed: number;
    }[] = [
      // Whisper-thin ankle incense haze drifting low across the steps & around Mom's hem
      { x: -1.1, y: 0.32, z: 2.25, w: 3.4, h: 0.85, warm: true, alpha: 0.085, speed: 0.21 },
      { x: 1.15, y: 0.34, z: 2.15, w: 3.4, h: 0.85, warm: true, alpha: 0.08, speed: 0.18 },
      { x: 0.0, y: 0.26, z: 3.45, w: 4.2, h: 0.78, warm: true, alpha: 0.07, speed: 0.23 },
      // Cool nocturnal ground fog drifting along the dark flanking trunks & deep forest behind the shrine
      { x: -3.4, y: 0.65, z: 2.4, w: 5.2, h: 1.5, warm: false, alpha: 0.1, speed: 0.14 },
      { x: 3.5, y: 0.68, z: 2.3, w: 5.2, h: 1.5, warm: false, alpha: 0.1, speed: 0.13 },
      { x: -3.5, y: 1.05, z: -2.4, w: 6.4, h: 2.2, warm: false, alpha: 0.12, speed: 0.11 },
      { x: 3.6, y: 1.08, z: -2.5, w: 6.4, h: 2.2, warm: false, alpha: 0.12, speed: 0.12 },
      { x: 0.0, y: 1.25, z: -3.9, w: 7.2, h: 2.4, warm: false, alpha: 0.11, speed: 0.1 },
    ];

    for (let i = 0; i < specs.length; i++) {
      const s = specs[i];
      const mat = new PBRMaterial(`M_dream_shrine_mist_${i}`, scene);
      mat.unlit = true;
      mat.albedoColor = Color3.Black();
      mat.emissiveTexture = mistTex;
      mat.opacityTexture = mistTex;
      mat.emissiveColor = s.warm ? new Color3(0.58, 0.34, 0.16) : new Color3(0.08, 0.13, 0.22);
      mat.alpha = s.alpha;
      mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      mat.alphaMode = Constants.ALPHA_COMBINE;
      mat.disableDepthWrite = true;
      mat.backFaceCulling = false;
      this.ownedMaterials.push(mat);

      const plane = CreatePlane(`dream_shrine_mist_${i}`, { width: s.w, height: s.h }, scene);
      plane.parent = this.root;
      plane.position.set(s.x, s.y, s.z);
      plane.material = mat;
      plane.alphaIndex = s.warm ? 12 : 9;
      this.registerMesh(plane, false);

      this.mists.push({
        mesh: plane,
        mat,
        baseX: s.x,
        baseY: s.y,
        baseZ: s.z,
        speed: s.speed,
        phase: i * 1.37,
        baseAlpha: s.alpha,
        driftSpan: s.warm ? 0.3 : 0.65,
      });
    }
  }

  /** Paints a completely edge-free organic mist cloud texture (zero rectangular card borders). */
  private paintSoftMistTexture(): DynamicTexture {
    const tex = new DynamicTexture(
      "T_dream_shrine_soft_mist",
      { width: 256, height: 128 },
      this.scene,
      true,
    );
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, 256, 128);
    const lobes = [
      [128, 66, 72, 34, 0.52],
      [88, 72, 54, 28, 0.42],
      [168, 70, 56, 28, 0.42],
      [112, 56, 46, 24, 0.34],
      [148, 58, 44, 24, 0.34],
    ] as const;
    for (const [cx, cy, rx, ry, a] of lobes) {
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(1, ry / rx);
      const g = ctx.createRadialGradient(0, 0, 2, 0, 0, rx);
      g.addColorStop(0, `rgba(255, 255, 255, ${a})`);
      g.addColorStop(0.5, `rgba(255, 255, 255, ${(a * 0.42).toFixed(3)})`);
      g.addColorStop(1, "rgba(255, 255, 255, 0)");
      ctx.fillStyle = g;
      ctx.fillRect(-rx, -rx, rx * 2, rx * 2);
      ctx.restore();
    }
    tex.hasAlpha = true;
    tex.update();
    this.ownedTextures.push(tex);
    return tex;
  }

  private buildNocturnalRain(): void {
    const scene = this.scene;
    const rng = seededRandom(41932);
    const count = 140;

    const tex = new DynamicTexture("T_dream_shrine_rain", { width: 16, height: 128 }, scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, 16, 128);
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, "rgba(180, 206, 236, 0)");
    grad.addColorStop(0.35, "rgba(198, 220, 245, 0.32)");
    grad.addColorStop(0.85, "rgba(215, 230, 250, 0.52)");
    grad.addColorStop(1, "rgba(220, 235, 255, 0)");
    ctx.fillStyle = grad;
    ctx.fillRect(6, 0, 4, 128);
    tex.hasAlpha = true;
    tex.update();
    this.ownedTextures.push(tex);

    const mat = new PBRMaterial("M_dream_shrine_rain", scene);
    mat.unlit = true;
    mat.albedoColor = Color3.Black();
    mat.emissiveTexture = tex;
    mat.opacityTexture = tex;
    mat.emissiveColor = new Color3(0.52, 0.64, 0.82);
    mat.alpha = 0.48;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    mat.alphaMode = Constants.ALPHA_ADD;
    mat.disableDepthWrite = true;
    mat.backFaceCulling = false;
    this.ownedMaterials.push(mat);

    const mesh = CreatePlane("dream_shrine_rain", { size: 1 }, scene);
    mesh.parent = this.root;
    mesh.material = mat;
    mesh.alphaIndex = 20;
    this.rainMatrices = new Float32Array(count * 16);
    for (let i = 0; i < count; i++) {
      this.rainDrops.push({
        x: (rng() - 0.5) * 11.4,
        y: rng() * 6.5,
        z: -2.2 + rng() * 8.6,
        speed: 6.2 + rng() * 3.4,
        length: 0.42 + rng() * 0.32,
      });
      Matrix.Identity().copyToArray(this.rainMatrices, i * 16);
    }
    mesh.thinInstanceSetBuffer("matrix", this.rainMatrices, 16, false);
    this.registerMesh(mesh, false);
    this.rainMesh = mesh;
  }

  private buildCandleEmbers(): void {
    const scene = this.scene;
    const rng = seededRandom(88192);
    const count = 42;

    const tex = new DynamicTexture("T_dream_shrine_ember", { width: 32, height: 32 }, scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, 32, 32);
    const g = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
    g.addColorStop(0, "rgba(255, 240, 185, 1)");
    g.addColorStop(0.4, "rgba(255, 158, 62, 0.85)");
    g.addColorStop(1, "rgba(210, 74, 18, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 32, 32);
    tex.hasAlpha = true;
    tex.update();
    this.ownedTextures.push(tex);

    const mat = new PBRMaterial("M_dream_shrine_ember", scene);
    mat.unlit = true;
    mat.albedoColor = Color3.Black();
    mat.emissiveTexture = tex;
    mat.opacityTexture = tex;
    mat.emissiveColor = new Color3(2.2, 1.35, 0.55);
    mat.alpha = 0.85;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    mat.alphaMode = Constants.ALPHA_ADD;
    mat.disableDepthWrite = true;
    mat.backFaceCulling = false;
    this.ownedMaterials.push(mat);

    const mesh = CreatePlane("dream_shrine_embers", { size: 1 }, scene);
    mesh.parent = this.root;
    mesh.material = mat;
    mesh.alphaIndex = 22;
    this.emberMatrices = new Float32Array(count * 16);
    for (let i = 0; i < count; i++) {
      this.embers.push({
        baseX: (rng() - 0.5) * 2.4,
        baseZ: 0.75 + rng() * 1.45,
        speed: 0.08 + rng() * 0.1,
        phase: rng(),
        height: 2.2 + rng() * 2.0,
        sway: 0.14 + rng() * 0.24,
        size: 0.018 + rng() * 0.022,
      });
      Matrix.Identity().copyToArray(this.emberMatrices, i * 16);
    }
    mesh.thinInstanceSetBuffer("matrix", this.emberMatrices, 16, false);
    this.registerMesh(mesh, false);
    this.emberMesh = mesh;
  }

  private paintSoftDiscMask(name: string): DynamicTexture {
    const tex = new DynamicTexture(name, { width: 128, height: 128 }, this.scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    ctx.clearRect(0, 0, 128, 128);
    const g = ctx.createRadialGradient(64, 64, 18, 64, 64, 62);
    g.addColorStop(0, "rgba(255, 255, 255, 0.92)");
    g.addColorStop(0.55, "rgba(255, 255, 255, 0.52)");
    g.addColorStop(1, "rgba(255, 255, 255, 0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    tex.hasAlpha = true;
    tex.update();
    this.ownedTextures.push(tex);
    return tex;
  }

  private paintNightCanopyTexture(): DynamicTexture {
    const tex = new DynamicTexture(
      "T_dream_shrine_night_sky",
      { width: 64, height: 256 },
      this.scene,
      true,
    );
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    const g = ctx.createLinearGradient(0, 0, 0, 256);
    g.addColorStop(0, "#050912");
    g.addColorStop(0.45, "#03050a");
    g.addColorStop(0.72, "#020306");
    g.addColorStop(1, "#010102");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 256);
    tex.update();
    this.ownedTextures.push(tex);
    return tex;
  }

  private paintCanopySilhouetteMask(): DynamicTexture {
    const tex = new DynamicTexture(
      "T_dream_shrine_canopy_mask",
      { width: 256, height: 256 },
      this.scene,
      true,
    );
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    const rng = seededRandom(5591);
    ctx.clearRect(0, 0, 256, 256);
    for (let i = 0; i < 65; i++) {
      const cx = 24 + rng() * 208;
      const cy = 24 + rng() * 208;
      const r = 18 + rng() * 34;
      const g = ctx.createRadialGradient(cx, cy, 4, cx, cy, r);
      g.addColorStop(0, "rgba(255,255,255,0.82)");
      g.addColorStop(0.65, "rgba(255,255,255,0.38)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(cx - r, cy - r, r * 2, r * 2);
    }
    tex.hasAlpha = true;
    tex.update();
    this.ownedTextures.push(tex);
    return tex;
  }

  private isolateLighting(shadowCasters: Mesh[]): void {
    const dreamSet = new Set<Light>(this.dreamLights);
    for (const light of this.dreamLights) {
      light.includedOnlyMeshes = [...this.allMeshes];
    }
    // Keep non-dream Studio lights off dream meshes using `.push(...)` (NEVER array reassignment!)
    // so Babylon only resyncs the newly added dream meshes and never touches Studio meshes.
    for (const light of this.scene.lights) {
      if (dreamSet.has(light)) continue;
      if (light.includedOnlyMeshes.length > 0) continue;
      light.excludedMeshes.push(...this.allMeshes);
      this.excludedFromStudioLights.push(light);
    }
    if (this.shadows) {
      const map = this.shadows.getShadowMap();
      if (map) {
        map.renderList = shadowCasters;
        map.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
      }
    }
  }
}
