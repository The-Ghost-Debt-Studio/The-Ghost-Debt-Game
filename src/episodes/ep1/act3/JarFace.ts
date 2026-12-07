import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Game } from "@/core/Game";
import { applySkyShelter } from "@/render/skyShelter";
import { ep1AudioUrls } from "../audio/VillageAudio";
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
  private waterMaterial: PBRMaterial | null = null;
  private slosh: StaticSound | null = null;
  private gasp: StaticSound | null = null;
  private run: ((t: number) => boolean) | null = null;
  private time = 0;

  /** Which way the scan's face turns to her (+1, or -1 for a mirrored import). */
  static facing = 1;

  constructor(private readonly game: Game) {}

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
      for (const m of corpse.meshes) {
        m.isPickable = false;
        if (keep.test(m.name)) {
          m.setParent(anchor, true);
          // Drowned: the skin greyed and wet, the water still running off it.
          if (m.material instanceof PBRMaterial && /body/.test(m.name)) {
            const wet = m.material.clone(`${m.material.name}_drowned`);
            wet.albedoColor = new Color3(0.62, 0.66, 0.68);
            wet.roughness = 0.22;
            wet.metallic = 0;
            wet.environmentIntensity = 1.2;
            m.material = wet;
          }
        } else if (m.getTotalVertices() > 0) m.setEnabled(false);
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
    water.metallic = 0;
    water.roughness = 0.04;
    water.environmentIntensity = 1.4;
    water.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    water.maxSimultaneousLights = 8;
    this.water.material = this.waterMaterial = water;
    this.water.setEnabled(false);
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
    // The eyes just under the surface, the face in the middle of the jar's mouth.
    const top = mouth.subtract(at).add(toward.scale(-0.04));
    top.y = mouth.y - 0.004 - at.y;
    const low = top.add(new Vector3(0, -0.32, 0));
    water.position.copyFrom(mouth);
    material.alpha = 1;
    water.setEnabled(true);
    contents.setEnabled(false);
    face.position.copyFrom(low);
    const { lift, rise, stay, sink, clear } = JAR;
    const start = this.time;
    let broke = false;
    this.run = (time) => {
      const t = time - start;
      face.setEnabled(t > lift && t < lift + rise + stay + sink);
      if (!broke && t > lift) {
        broke = true;
        if (this.slosh) {
          this.slosh.spatial.position = mouth.clone();
          this.slosh.playbackRate = 0.82;
          this.slosh.play();
        }
        this.gasp?.play();
      }
      const up = Math.max(0, Math.min(1, (t - lift) / rise));
      const down = Math.max(0, Math.min(1, (t - lift - rise - stay) / sink));
      const eased = 1 - (1 - up) * (1 - up);
      Vector3.LerpToRef(low, top, eased * (1 - down * down), face.position);
      const k = Math.max(0, Math.min(1, (t - lift - rise - stay - sink) / clear));
      material.alpha = 1 - k;
      if (k < 1) return false;
      water.setEnabled(false);
      contents.setEnabled(true);
      return true;
    };
  }

  update(dt: number): void {
    this.time += dt;
    if (this.run && this.run(this.time)) this.run = null;
  }
}
