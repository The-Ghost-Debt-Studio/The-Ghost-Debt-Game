import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Game } from "@/core/Game";
import { applySkyShelter } from "@/render/skyShelter";
import { easeBetween } from "@/shared/motion/spring";
import { ep1AudioUrls } from "../audio/VillageAudio";
import type { VillageVoice } from "../audio/VillageVoice";
import { HOUSE_SHELTER } from "../data/shelter";
import { JAR, JAR_WATER, SCARE_JAR, hauntFlag } from "../data/villageHaunts";

const WATER = new Color3(0.008, 0.009, 0.008);

/**
 * Act III's one jump scare, and the episode's only one (the user, Nov 29, 2026: everything
 * before it is slow, so it lands). After the thread has snapped, the jar under the back
 * block with the first key piece in it is full to the shoulder with black water. A breath
 * after the lid comes off, Sok's face comes up out of it, fast, to just under the surface,
 * his clouded eyes open on hers; it holds there, sinks, and the water goes back to dark
 * with the key piece under it. The sound is the water's: a heavy slosh as it breaks up
 * against the jar's mouth, a drip; and Sora's own breath caught. No stinger.
 */
export class JarFace {
  private face: TransformNode | null = null;
  private water: Mesh | null = null;
  private rippleRing: Mesh | null = null;
  private waterMaterial: PBRMaterial | null = null;
  private rippleMaterial: PBRMaterial | null = null;
  private waterBump: DynamicTexture | null = null;
  private slosh: StaticSound | null = null;
  private gasp: StaticSound | null = null;
  private run: ((t: number) => boolean) | null = null;
  private time = 0;

  /** Which way the scan's face turns to her (+1, or -1 for a mirrored import). */
  static facing = 1;

  constructor(
    private readonly game: Game,
    private readonly voice: VillageVoice | null = null,
  ) {}

  /** True while the face is in the jar: other scripts leave the screen to it. */
  get active(): boolean {
    return this.run !== null;
  }

  async load(): Promise<void> {
    const scene = this.game.scene;
    try {
      const corpse = await LoadAssetContainerAsync(
        `${import.meta.env.BASE_URL}assets/ep1/sok_corpse.glb`,
        scene,
      );
      applySkyShelter(corpse.materials, HOUSE_SHELTER);
      for (const m of corpse.materials) if (m instanceof PBRMaterial) m.maxSimultaneousLights = 8;
      corpse.addAllToScene();
      // Only his body (his face) and his clouded eyes.
      const keep = /^sok_anatomical_(body|eye_[LR])/;
      const anchor = new TransformNode("jar_face_sok", scene);
      const bodyMeshes: Mesh[] = [];
      const eyeCenters: Vector3[] = [];
      for (const m of corpse.meshes) {
        m.isPickable = false;
        if (keep.test(m.name)) {
          m.setParent(anchor, true);
          m.computeWorldMatrix(true);
          if (/body/.test(m.name) && m instanceof Mesh) {
            bodyMeshes.push(m);
            if (m.material instanceof PBRMaterial) {
              const wet = m.material.clone(`${m.material.name}_drowned`);
              wet.albedoColor = new Color3(0.46, 0.5, 0.52);
              wet.roughness = 0.16;
              wet.metallic = 0;
              wet.clearCoat.isEnabled = true;
              wet.clearCoat.intensity = 0.74;
              wet.clearCoat.roughness = 0.08;
              wet.environmentIntensity = 1.25;
              m.material = wet;
            }
          } else if (/eye_[LR]/.test(m.name)) {
            eyeCenters.push(m.getBoundingInfo().boundingBox.centerWorld.clone());
            if (m.material instanceof PBRMaterial) {
              // Milky drowned cataract eyes that catch Sora's warm kerosene lantern light
              const eyeMat = m.material.clone(`${m.material.name}_drowned_eye`);
              eyeMat.albedoColor = new Color3(0.76, 0.8, 0.78);
              eyeMat.emissiveColor = new Color3(0.05, 0.06, 0.055);
              eyeMat.roughness = 0.04;
              eyeMat.metallic = 0;
              eyeMat.clearCoat.isEnabled = true;
              eyeMat.clearCoat.intensity = 0.96;
              eyeMat.clearCoat.roughness = 0.04;
              m.material = eyeMat;
            }
          }
        } else if (m.getTotalVertices() > 0) m.setEnabled(false);
      }
      // Trim all triangles outside a tight head-and-neck sphere around Sok's eyes in world space
      // so his chest & shoulders can NEVER poke through the ceramic Martaban jar regardless of glTF axis!
      if (eyeCenters.length > 0) {
        const eyeMid = eyeCenters
          .reduce((a, b) => a.addInPlace(b), Vector3.Zero())
          .scaleInPlace(1 / eyeCenters.length);
        for (const body of bodyMeshes) trimCorpseToHeadAndNeck(body, eyeMid);
      }
      anchor.setEnabled(false);
      this.face = anchor;
    } catch (err) {
      console.warn("[JarFace] Sok's body is unavailable", err);
    }
    this.water = CreateDisc(
      "jar_face_water",
      { radius: JAR_WATER.radius, tessellation: 40, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    this.water.rotation.x = Math.PI / 2;
    this.water.isPickable = false;
    const water = new PBRMaterial("M_jar_face_water", scene);
    water.albedoColor = WATER;
    water.metallic = 0.05;
    water.roughness = 0.035;
    water.clearCoat.isEnabled = true;
    water.clearCoat.intensity = 0.9;
    water.clearCoat.roughness = 0.04;
    water.environmentIntensity = 1.5;
    water.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    water.maxSimultaneousLights = 8;
    if (typeof document !== "undefined") {
      const rippleTex = makeWaterRippleNormal(scene);
      water.bumpTexture = rippleTex;
      this.waterBump = rippleTex;
    }
    this.water.material = this.waterMaterial = water;
    this.water.setEnabled(false);

    // Expanding translucent surface ripple ring when Sok's drowned face breaks the black water
    const ringMat = new PBRMaterial("M_jar_face_ripple_ring", scene);
    ringMat.albedoColor = new Color3(0.28, 0.3, 0.28);
    ringMat.emissiveColor = new Color3(0.04, 0.045, 0.042);
    ringMat.roughness = 0.06;
    ringMat.metallic = 0;
    ringMat.alpha = 0;
    ringMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    ringMat.maxSimultaneousLights = 8;
    this.rippleMaterial = ringMat;
    this.rippleRing = CreateTorus(
      "jar_face_water_ripple",
      { diameter: JAR_WATER.radius * 1.15, thickness: 0.008, tessellation: 36 },
      scene,
    );
    this.rippleRing.isPickable = false;
    this.rippleRing.material = ringMat;
    this.rippleRing.setEnabled(false);
    const audio = this.game.audio;
    if (!audio) return;
    const [slosh, gasp] = await Promise.all([
      audio.load(ep1AudioUrls("sfx_ep1_village_pour_2")),
      audio.load(ep1AudioUrls("sfx_ep1_taxi_sora_gasp_1")),
    ]);
    if (slosh)
      this.slosh = await audio.spatialSound("jar_face_slosh", slosh, "sfx", Vector3.Zero(), {
        minDistance: 0.8,
        maxDistance: 12,
        volume: 0.9,
      });
    if (gasp) this.gasp = await audio.sound("jar_face_gasp", gasp, "voice", 0.6);
  }

  /** Enables dormant face and water meshes during scene warmup so the jar scare never hitches. */
  prepareWarm(): () => void {
    const faceWas = this.face?.isEnabled() ?? false;
    const waterWas = this.water?.isEnabled() ?? false;
    this.face?.setEnabled(true);
    this.water?.setEnabled(true);
    return () => {
      this.face?.setEnabled(faceWas);
      this.water?.setEnabled(waterWas);
    };
  }

  /** The hunt lifted a jar's lid: the first key piece's jar holds the face, once. */
  jarOpened(id: string, root: TransformNode, contents: TransformNode): void {
    if (id !== SCARE_JAR || this.run || this.game.flags.get(hauntFlag("jar"), false)) return;
    const face = this.face,
      water = this.water,
      material = this.waterMaterial;
    if (!face || !water || !material) return;
    this.game.flags.set(hauntFlag("jar"), true);
    root.computeWorldMatrix(true);
    const mouth = root.getAbsolutePosition().add(new Vector3(0, JAR_WATER.height, 0));
    const eye = this.game.camera.globalPosition;
    const toward = eye.subtract(mouth);
    toward.y = 0;
    if (toward.lengthSquared() < 1e-4) toward.set(0, 0, 1);
    else toward.normalize();
    toward.scaleInPlace(JarFace.facing);
    // Lying, his head is to +x and his face up (+y). Tipped 40 degrees from upright: the
    // crown leans away from her and the face looks up into her eyes.
    const tip = (40 * Math.PI) / 180;
    const head = toward.scale(-Math.cos(tip)).add(Vector3.Up().scale(Math.sin(tip)));
    const up = toward.scale(Math.sin(tip)).add(Vector3.Up().scale(Math.cos(tip)));
    const side = Vector3.Cross(head, up);
    const turn = new Matrix();
    Matrix.FromXYZAxesToRef(head, up, side, turn);
    face.position.setAll(0);
    face.rotationQuaternion = Quaternion.FromRotationMatrix(turn);
    face.computeWorldMatrix(true);
    const eyes = face
      .getChildMeshes()
      .filter((m) => /eye_[LR]/.test(m.name))
      .map((m) => {
        m.computeWorldMatrix(true);
        return m.getBoundingInfo().boundingBox.centerWorld.clone();
      });
    const at = eyes.length
      ? eyes.reduce((a, b) => a.addInPlace(b), Vector3.Zero()).scaleInPlace(1 / eyes.length)
      : Vector3.Zero();
    // The eyes & drowned face break just through the dark rippling water in the jar's mouth.
    const top = mouth.subtract(at).add(toward.scale(-0.04));
    top.y = mouth.y + 0.028 - at.y;
    const low = top.add(new Vector3(0, -0.32, 0));
    water.position.copyFrom(mouth);
    material.alpha = 0.78;
    water.setEnabled(true);
    if (this.rippleRing) {
      this.rippleRing.position.copyFrom(mouth);
      this.rippleRing.position.y += 0.004;
      this.rippleRing.scaling.set(0.35, 1, 0.35);
      this.rippleRing.setEnabled(true);
    }
    contents.setEnabled(false);
    face.position.copyFrom(low);
    const { lift, rise, stay, sink, clear } = JAR;
    const start = this.time;
    let broke = false;
    this.run = (time) => {
      const t = time - start;
      face.setEnabled(t > lift && t < lift + rise + stay + sink);
      if (this.waterBump) {
        this.waterBump.uOffset = Math.sin(t * 2.2) * 0.04;
        this.waterBump.vOffset = Math.cos(t * 1.9) * 0.04;
      }
      if (this.rippleRing && this.rippleMaterial) {
        const waveAge = Math.max(0, t - lift);
        const pulse = (waveAge * 1.1) % 1;
        const activeRipple = t > lift && t < lift + rise + stay + sink;
        this.rippleRing.setEnabled(activeRipple);
        this.rippleRing.scaling.set(0.32 + pulse * 1.25, 1, 0.32 + pulse * 1.25);
        this.rippleMaterial.alpha = activeRipple ? Math.sin(pulse * Math.PI) * 0.42 : 0;
      }
      if (!broke && t > lift) {
        broke = true;
        if (this.slosh) {
          this.slosh.spatial.position = mouth.clone();
          this.slosh.spatial.update?.();
          this.slosh.playbackRate = 0.82;
          this.slosh.play();
        }
        this.gasp?.play();
        // Let the water slosh and gasp land first before Sora's voice & subtitle appear.
        void this.voice?.say("E1-G07-JARFACE", { interrupt: true, delaySeconds: 1.25 });
      }
      // Up fast, bobbing past the surface and back as a floating thing does; then it goes under.
      const up = Math.max(0, t - lift) / rise;
      const floats = 1 - (1 - Math.min(1, up)) ** 3;
      const down = easeBetween(lift + rise + stay, lift + rise + stay + sink, t);
      Vector3.LerpToRef(low, top, floats * (1 - down), face.position);
      const since = Math.max(0, t - lift - rise * 0.6);
      face.position.y +=
        (0.014 * Math.exp(-since * 2.6) * Math.sin(since * 9) + 0.003 * Math.sin(since * 2.3)) *
        (1 - down);
      const k = easeBetween(0, clear, t - lift - rise - stay - sink);
      material.alpha = 0.78 * (1 - k);
      if (k < 1) return false;
      water.setEnabled(false);
      this.rippleRing?.setEnabled(false);
      contents.setEnabled(true);
      return true;
    };
  }

  /** Broken off: nothing in the jar but its water. */
  cancel(): void {
    this.run = null;
    this.face?.setEnabled(false);
    this.water?.setEnabled(false);
    this.rippleRing?.setEnabled(false);
  }

  update(dt: number): void {
    this.time += dt;
    if (this.run && this.run(this.time)) this.run = null;
  }
}

/**
 * Keeps only triangles belonging to Sok's head, face, and upper neck (within a 0.215 m sphere
 * centered on his eyes in world space), guaranteeing zero torso/shoulder geometry can ever
 * poke through the ceramic Martaban jar regardless of glTF axis orientation.
 */
function trimCorpseToHeadAndNeck(mesh: Mesh, eyeMidWorld: Vector3): void {
  const pos = mesh.getVerticesData("position");
  const idx = mesh.getIndices();
  if (!pos || !idx || idx.length === 0) return;
  mesh.computeWorldMatrix(true);
  const world = mesh.getWorldMatrix();
  const radiusSq = 0.215 * 0.215;
  const v = new Vector3();
  const inHead = new Uint8Array(pos.length / 3);
  for (let vi = 0; vi < inHead.length; vi++) {
    v.set(pos[vi * 3], pos[vi * 3 + 1], pos[vi * 3 + 2]);
    Vector3.TransformCoordinatesToRef(v, world, v);
    if (Vector3.DistanceSquared(v, eyeMidWorld) <= radiusSq) {
      inHead[vi] = 1;
    }
  }
  const kept: number[] = [];
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i],
      b = idx[i + 1],
      c = idx[i + 2];
    if (inHead[a] && inHead[b] && inHead[c]) {
      kept.push(a, b, c);
    }
  }
  if (kept.length > 0 && kept.length < idx.length) {
    mesh.setIndices(kept);
    mesh.refreshBoundingInfo();
  }
}

/** Procedural concentric dark water ripple normal map for the Martaban jar's black water surface. */
function makeWaterRippleNormal(scene: Scene): DynamicTexture {
  const S = 128;
  const tex = new DynamicTexture("T_jar_water_ripple_n", S, scene, true);
  const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
  const img = ctx.createImageData(S, S);
  const d = img.data;
  const half = S * 0.5;
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      const dx = (x - half) / half;
      const dy = (y - half) / half;
      const r = Math.hypot(dx, dy) + 1e-4;
      const wave = Math.cos(r * 26) * Math.exp(-r * 1.4) * 0.55;
      const nx = (dx / r) * wave;
      const ny = (dy / r) * wave;
      const nz = Math.sqrt(Math.max(0.1, 1 - nx * nx - ny * ny));
      const i = (y * S + x) * 4;
      d[i] = Math.round((nx * 0.5 + 0.5) * 255);
      d[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  tex.update();
  tex.level = 0.9;
  return tex;
}
