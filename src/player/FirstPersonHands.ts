import { bookTurnFrame, type BookTurnState } from "@/ui/diegetic/bookMotion";
import handContact from "../../art-source/characters/sora/sora-hands.drawing.json";
import { createTelephoneReceiver } from "./telephoneReceiver";
import { decodeHandAsset, type HandAsset } from "./HandAsset";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import { drawingFrame } from "./drawingPose";
import { HandRig, type HandGrip } from "./HandRig";
import type { Scene } from "@babylonjs/core/scene";
import type { Camera } from "@babylonjs/core/Cameras/camera";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";

/**
 * Verified anatomical lantern-carrying contact geometry (matching `sora_grip.py` and `shared_lamp.glb`):
 * Left hand grips the top brass wire bail apex (`y = 0.291 m`) from the left-back so the
 * forearm clears the hot metal cap and glass chimney completely.
 */
const HAND_SCALE = 0.85;
export const LAMP_BAIL_CROWN_LOCAL = new Vector3(-0.012, 0.291, 0);
export const LEFT_LAMP_GRIP_POCKET = new Vector3(
  0.004 * HAND_SCALE,
  0.053 * HAND_SCALE,
  0.0155 * HAND_SCALE,
);
export const LEFT_LAMP_BASE_ROT = new Vector3(0.98, 0.52, -0.28);

/** Presentation only: animation never spends inventory or completes an interaction. */
export class FirstPersonHands {
  readonly left: TransformNode;
  readonly right: TransformNode;
  readonly meshes: Mesh[] = [];
  readonly leftRig: HandRig;
  readonly rightRig: HandRig;
  private readonly fill: PointLight;
  /** Warm flickering firelight (lamp/match) or rim key light (phone call) scoped solely to hands. */
  private readonly accentLight: PointLight;
  private readonly match: Mesh;
  private readonly flame: Mesh;
  private readonly receiver: TransformNode;
  private lamp: TransformNode | null = null;
  private lampVisible: () => boolean = () => false;
  private drawing: TransformNode | null = null;
  private readonly drawingContact = new Vector3();
  private phone = false;
  private phoneAge = 0;
  private action: "reach" | "strike" | "pour" = "reach";
  private elapsed = 0;
  private duration = 0;
  private time = 0;
  private readonly inverse = Matrix.Identity();
  private readonly rotMatTmp = Matrix.Identity();
  private readonly grip = new Vector3();
  private readonly offsetTmp = new Vector3();
  private readonly bookAnchorTmp = new Vector3();

  constructor(
    private readonly scene: Scene,
    private readonly camera: Camera,
  ) {
    const material = (name: string, color: string) => {
      const mat = new StandardMaterial(name, scene);
      mat.diffuseColor = Color3.FromHexString(color);
      mat.emissiveColor = mat.diffuseColor.scale(0.08);
      mat.specularColor.set(0.03, 0.03, 0.03);
      return mat;
    };
    this.leftRig = new HandRig(scene, "sora_left_hand", -1);
    this.rightRig = new HandRig(scene, "sora_right_hand", 1);
    this.left = this.leftRig.root;
    this.right = this.rightRig.root;
    this.left.parent = camera;
    this.right.parent = camera;
    this.meshes.push(...this.leftRig.meshes, ...this.rightRig.meshes);
    const wood = material("sora_match_wood", "#d6bb84");
    this.match = CreateTube(
      "sora_held_match",
      {
        path: [new Vector3(-0.035, 0.06, 0.044), new Vector3(0.045, 0.06, 0.044)],
        radius: 0.002,
        tessellation: 6,
        cap: Mesh.CAP_ALL,
      },
      scene,
    );
    this.match.material = wood;
    this.match.parent = this.right;
    const fire = material("sora_match_flame", "#ffc06c");
    fire.disableLighting = true;
    fire.emissiveColor.set(1, 0.55, 0.1);
    this.flame = CreateSphere("sora_match_flame", { diameter: 1, segments: 8 }, scene);
    this.flame.scaling.set(0.012, 0.03, 0.012);
    this.flame.position.set(-0.04, 0.074, 0.044);
    this.flame.parent = this.right;
    this.flame.material = fire;
    this.receiver = createTelephoneReceiver(scene, "sora_held_receiver");
    this.receiver.parent = this.right;
    // Match the full-palm cylindrical power grip authored in sora_grip.py (v7): seat the 25.4 mm
    // Bakelite barrel deep in the oblique palmar crease with zero palm gap.
    this.receiver.position.set(-0.008, 0.0385, 0.0175);
    this.receiver.rotation.y = 0;
    this.receiver.rotation.z = Math.PI / 2 - 0.24;
    this.meshes.push(...this.receiver.getChildMeshes<Mesh>());
    this.meshes.push(this.match, this.flame);
    for (const mesh of this.meshes) {
      mesh.isPickable = false;
      mesh.renderingGroupId = 1;
      mesh.alwaysSelectAsActiveMesh = true;
    }
    // A soft view light keeps hands readable without the nearby wick bleaching them.
    const fill = new PointLight("sora_hands_fill", new Vector3(-0.34, 0.28, 0.14), scene);
    this.fill = fill;
    fill.parent = camera;
    fill.diffuse.set(1, 0.84, 0.68);
    fill.intensity = 0.34;
    fill.renderPriority = 20;
    fill.shadowEnabled = false;
    fill.includedOnlyMeshes = this.meshes;
    fill.range = 1.6;
    // Dynamic lamp-wick firelight / matchlight / phone-call rim light for tactile close-up realism.
    const accent = new PointLight("sora_hands_accent", new Vector3(-0.22, -0.2, 0.55), scene);
    this.accentLight = accent;
    accent.parent = camera;
    accent.diffuse.set(1, 0.66, 0.32);
    accent.intensity = 0;
    accent.renderPriority = 21;
    accent.shadowEnabled = false;
    accent.includedOnlyMeshes = this.meshes;
    accent.range = 1.5;
    this.left.setEnabled(false);
    this.right.setEnabled(false);
  }
  /** Load the authored anatomical asset before the world registers its light masks. */
  async load(): Promise<void> {
    const base = `${import.meta.env.BASE_URL}assets/shared/`;
    const response = await fetch(`${base}sora_hand.mesh`);
    if (!response.ok) throw new Error("Sora’s hand mesh could not load");
    const asset = decodeHandAsset(await response.arrayBuffer());
    const texture = new Texture(`${base}sora_hand_skin.webp`, this.scene);
    texture.anisotropicFilteringLevel = 8;
    const normal = new Texture(`${base}sora_hand_normal.webp`, this.scene);
    normal.gammaSpace = false;
    normal.anisotropicFilteringLevel = 8;
    const roughness = new Texture(`${base}sora_hand_roughness.webp`, this.scene);
    roughness.gammaSpace = false;
    roughness.anisotropicFilteringLevel = 8;
    this.initialize(asset, texture, normal, roughness);
  }
  initialize(
    asset: HandAsset,
    texture: BaseTexture | null = null,
    normal: BaseTexture | null = null,
    roughness: BaseTexture | null = null,
  ): void {
    if (this.leftRig.meshes.length) return;
    this.leftRig.install(asset, texture, normal, roughness);
    this.rightRig.install(asset, texture, normal, roughness);
    this.meshes.push(...this.leftRig.meshes, ...this.rightRig.meshes);
    for (const mesh of this.meshes) {
      mesh.isPickable = false;
      mesh.renderingGroupId = 1;
      mesh.alwaysSelectAsActiveMesh = true;
    }
    this.fill.includedOnlyMeshes = [...this.meshes];
    this.accentLight.includedOnlyMeshes = [...this.meshes];
  }
  attachLamp(root: TransformNode, visible: () => boolean = () => true): void {
    this.lamp = root;
    this.lampVisible = visible;
    root.setEnabled(false);
  }
  /** Cord exits below the grip; the world cord follows this point during calls. */
  get phoneCordPoint(): Vector3 | null {
    if (!this.phone) return null;
    return Vector3.TransformCoordinates(
      new Vector3(0, -0.116, 0),
      this.receiver.computeWorldMatrix(true),
    );
  }
  /** The opening uses the anatomical tripod grip in the paper's own space. */
  holdDrawing(pen: TransformNode | null): void {
    this.drawing = pen;
    this.duration = 0;
    this.elapsed = 0;
    this.right.parent = pen ?? this.camera;
    this.right.scaling.setAll(0.85);
    if (pen) {
      // The glTF paper's reflected parent would otherwise turn the right hand
      // into a left hand and hide the thumb behind the shaft.
      this.right.scaling.x = -0.85;
      const frame = drawingFrame();
      this.drawingContact.copyFrom(frame.contact);
      this.right.rotationQuaternion = frame.hand;
    } else this.right.rotationQuaternion = null;
  }
  holdPhone(active: boolean): void {
    this.phone = active;
    if (active) this.phoneAge = 0;
    this.duration = 0;
  }
  animate(action: "reach" | "strike" | "pour"): void {
    if (this.phone || (this.duration > this.elapsed && this.action === "strike")) return;
    this.action = action;
    this.elapsed = 0;
    this.duration = action === "strike" ? 0.85 : action === "pour" ? 1.1 : 0.55;
  }
  update(
    dt: number,
    hidden: boolean,
    book: TransformNode | null,
    speed: number,
    turn: BookTurnState | null = null,
    letter: TransformNode | null = null,
  ): void {
    this.time += dt;
    const t = this.time;
    const activePre = this.elapsed < this.duration;
    const readingPre = book?.isEnabled() ?? false;
    const letterPre = !readingPre && (letter?.isEnabled() ?? false);
    const readingAnyPre = readingPre || letterPre;
    const carryingPre = !!this.lamp && this.lampVisible() && !this.phone;
    const targetFill = this.drawing
      ? 0.85
      : this.phone
        ? 0.36
        : readingAnyPre
          ? 0.3
          : carryingPre
            ? 0.3
            : 0.34;
    const smoothLight = 1 - Math.exp(-dt * 8);
    this.fill.intensity += (targetFill - this.fill.intensity) * smoothLight;
    if (this.phone) {
      // Sculptural warm key from above-left so knuckles & Bakelite show depth (never flat/washed out).
      this.fill.position.set(-0.28, 0.34, 0.12);
      this.fill.diffuse.set(1.0, 0.8, 0.6);
    } else if (readingAnyPre) {
      // Centered warm overhead reading key so both thumbs & wrists receive even, lifelike skin light.
      this.fill.position.set(-0.08, 0.38, -0.34);
      this.fill.diffuse.set(1.0, 0.88, 0.74);
    } else {
      this.fill.position.set(-0.34, 0.28, 0.14);
      this.fill.diffuse.set(1, 0.84, 0.68);
    }
    if (this.drawing) {
      this.accentLight.intensity = 0;
      this.left.setEnabled(false);
      this.right.setEnabled(true);
      this.match.setEnabled(false);
      this.flame.setEnabled(false);
      this.receiver.setEnabled(false);
      if (this.lamp) this.lamp.setEnabled(false);
      this.rightRig.update(dt, "drawing");
      this.right.position.set(
        -this.drawingContact.x,
        0.03 - this.drawingContact.y,
        -this.drawingContact.z,
      );
      return;
    }
    this.elapsed = Math.min(this.duration, this.elapsed + dt);
    const active = this.elapsed < this.duration;
    const reading = book?.isEnabled() ?? false;
    const holdingLetter = !reading && (letter?.isEnabled() ?? false);
    const readingAny = reading || holdingLetter;
    const show = !hidden || this.phone || holdingLetter;
    const carrying = !!this.lamp && this.lampVisible() && !this.phone;
    const leftOn = show && (carrying || readingAny);
    const rightOn = show && (active || this.phone || readingAny);
    if (this.left.isEnabled() !== leftOn) this.left.setEnabled(leftOn);
    if (this.right.isEnabled() !== rightOn) this.right.setEnabled(rightOn);
    if (this.lamp) {
      const lampOn = show && carrying && !readingAny;
      if (this.lamp.isEnabled() !== lampOn) this.lamp.setEnabled(lampOn);
    }
    const matchOn = active && this.action === "strike" && !this.phone && !readingAny;
    if (this.match.isEnabled() !== matchOn) this.match.setEnabled(matchOn);
    const flameOn = matchOn && this.elapsed >= 0.22 && this.elapsed < 0.72;
    if (this.flame.isEnabled() !== flameOn) this.flame.setEnabled(flameOn);
    if (this.receiver.isEnabled() !== this.phone) this.receiver.setEnabled(this.phone);

    // Dynamic hand accent light: warm flickering wick firelight while carrying the lamp or
    // lighting a match, and a crisp cool-warm rim highlight during the telephone call.
    if (this.flame.isEnabled()) {
      const matchFlicker = 0.88 + 0.12 * Math.sin(t * 29) * Math.cos(t * 13);
      this.accentLight.position.set(
        this.right.position.x - 0.03,
        this.right.position.y + 0.07,
        this.right.position.z - 0.02,
      );
      this.accentLight.diffuse.set(1, 0.58, 0.2);
      this.accentLight.intensity = 0.58 * matchFlicker;
    } else if (show && carrying && !readingAny && this.lamp) {
      const wickFlicker =
        0.88 + 0.08 * Math.sin(t * 17) * Math.sin(t * 5.3) + 0.04 * Math.sin(t * 11.4);
      // Warm gentle firelight positioned near the hurricane glass so skin & sleeve stay rich without blowing out
      this.accentLight.position.set(
        this.lamp.position.x + 0.04,
        this.lamp.position.y + 0.08,
        this.lamp.position.z + 0.02,
      );
      this.accentLight.diffuse.set(1, 0.62, 0.28);
      const targetAccent = (activePre && this.action === "strike" ? 0.2 : 0.36) * wickFlicker;
      this.accentLight.intensity += (targetAccent - this.accentLight.intensity) * smoothLight;
    } else if (this.phone) {
      this.accentLight.position.set(0.32, 0.24, 0.2);
      this.accentLight.diffuse.set(0.76, 0.82, 0.94);
      this.accentLight.intensity += (0.24 - this.accentLight.intensity) * smoothLight;
    } else if (readingAny) {
      // Soft right-front warm fill while reading so neither thumb nor outer hand falls into pitch-black shadow.
      this.accentLight.position.set(0.32, 0.18, -0.22);
      this.accentLight.diffuse.set(1.0, 0.86, 0.72);
      this.accentLight.intensity += (0.3 - this.accentLight.intensity) * smoothLight;
    } else {
      this.accentLight.intensity += (0 - this.accentLight.intensity) * smoothLight;
    }

    const leftGrip: HandGrip = readingAny ? "journal" : "lamp";
    const rightGrip: HandGrip = this.phone
      ? "phone"
      : readingAny
        ? "journal"
        : active && this.action === "strike"
          ? "pinch"
          : active
            ? "reach"
            : "relaxed";
    if (this.left.isEnabled() && !(reading && turn?.direction === -1))
      this.leftRig.update(dt, leftGrip);
    if (this.right.isEnabled() && !(reading && turn?.direction === 1))
      this.rightRig.update(dt, rightGrip);
    this.left.rotation.set(0, 0, -0.12);
    this.right.rotation.set(0, 0, 0.1);
    this.camera.computeWorldMatrix();
    this.camera.getWorldMatrix().invertToRef(this.inverse);
    if (holdingLetter && letter) {
      letter.computeWorldMatrix(true);
      for (const [hand, side] of [
        [this.left, -1],
        [this.right, 1],
      ] as const) {
        // Gentle two-handed letter hold: thumbs rest cleanly along the lower-side parchment margins
        // with all four fingers cradling behind the aged paper sheet and zero overlap over the text.
        hand.rotation.set(0.54, -side * 1.56, -side * 0.74);
        const anchor = this.bookAnchorTmp.set(side * 0.166, -0.004, -0.068);
        Vector3.TransformCoordinatesToRef(anchor, letter.getWorldMatrix(), this.grip);
        Vector3.TransformCoordinatesToRef(this.grip, this.inverse, hand.position);
      }
      return;
    }
    if (reading && book) {
      book.computeWorldMatrix(true);
      for (const [hand, side] of [
        [this.left, -1],
        [this.right, 1],
      ] as const) {
        // Zero-clipping anatomical side-edge book hold: the thumb-to-index web hugs outside the
        // leather board (|x| >= 0.153), the entire thumb arches cleanly over the outer edge onto
        // the lower margin, and all four fingers support firmly behind the leather cover.
        const restRx = 0.58;
        const restRy = -side * 1.58;
        const restRz = -side * 0.72;
        hand.rotation.set(restRx, restRy, restRz);
        const anchor = this.bookAnchorTmp.set(side * 0.207, -0.004, -0.1);
        if (turn) {
          const motion = bookTurnFrame(turn);
          if (side === turn.direction) {
            // Smooth wrist pronation from cradling the cover edge to pinching the moving corner.
            const pinchRx = -0.32;
            const pinchRy = -side * 1.12;
            const pinchRz = side * 0.22;
            hand.rotation.x = restRx + (pinchRx - restRx) * motion.carry;
            hand.rotation.y = restRy + (pinchRy - restRy) * motion.carry;
            hand.rotation.z = restRz + (pinchRz - restRz) * motion.carry;
            const rig = side < 0 ? this.leftRig : this.rightRig;
            rig.blend(dt, {
              journal: 1 - motion.carry,
              drawing: motion.pinch,
              reach: Math.max(0, motion.carry - motion.pinch),
            });
          } else {
            anchor.y -= motion.settle * 0.002;
            hand.rotation.z += side * motion.settle * 0.03;
          }
        }
        Vector3.TransformCoordinatesToRef(anchor, book.getWorldMatrix(), this.grip);
        Vector3.TransformCoordinatesToRef(this.grip, this.inverse, hand.position);
        if (turn?.direction === side) {
          const motion = bookTurnFrame(turn);
          const pageContact = Vector3.TransformCoordinates(
            Vector3.FromArray(motion.contact),
            book.getWorldMatrix(),
          );
          const cameraContact = Vector3.TransformCoordinates(pageContact, this.inverse);
          // Reuse the opposed fingertip pads, without its pencil. Seat that contact,
          // rather than guessing a wrist offset that leaves fingers floating apart.
          const pads = Vector3.FromArray(handContact.contact);
          pads.x *= -side;
          pads.scaleInPlace(hand.scaling.x);
          const offset = Vector3.TransformNormal(
            pads,
            Matrix.RotationYawPitchRoll(hand.rotation.y, hand.rotation.x, hand.rotation.z),
          );
          Vector3.LerpToRef(
            hand.position,
            cameraContact.subtract(offset),
            motion.carry,
            hand.position,
          );
        }
      }
      return;
    }
    if (this.lamp) {
      // Left hand grips the top wire bail apex from the left-back (clearing the hot cap & glass),
      // tracking lantern raising and walking swing without inheriting the 180-degree gauge turn.
      const lx = this.lamp.rotation.x;
      const ly = this.lamp.rotation.y - Math.PI;
      const lz = this.lamp.rotation.z;
      this.left.rotation.set(
        LEFT_LAMP_BASE_ROT.x + lx,
        LEFT_LAMP_BASE_ROT.y + ly,
        LEFT_LAMP_BASE_ROT.z + lz,
      );
      this.lamp.computeWorldMatrix(true);
      Vector3.TransformCoordinatesToRef(
        LAMP_BAIL_CROWN_LOCAL,
        this.lamp.getWorldMatrix(),
        this.grip,
      );
      Vector3.TransformCoordinatesToRef(this.grip, this.inverse, this.left.position);
      Matrix.RotationYawPitchRollToRef(
        this.left.rotation.y,
        this.left.rotation.x,
        this.left.rotation.z,
        this.rotMatTmp,
      );
      Vector3.TransformNormalToRef(LEFT_LAMP_GRIP_POCKET, this.rotMatTmp, this.offsetTmp);
      this.left.position.subtractInPlace(this.offsetTmp);
    }
    if (this.phone) {
      this.left.setEnabled(false);
      this.phoneAge += dt;
      const progress = Math.min(1, this.phoneAge / 0.65);
      const lift = progress * progress * (3 - 2 * progress);
      const arc = Math.sin(Math.PI * progress);
      const settled = Math.max(0, (progress - 0.8) / 0.2);
      // Organic human breathing + subtle anxious wrist micro-tremor during Yay Mey's call.
      const breath = Math.sin(t * 1.45) * 0.0036 * settled;
      const tremor = Math.sin(t * 14.2) * Math.sin(t * 5.7) * 0.0011 * settled;
      const sway = Math.cos(t * 0.82) * 0.004 * settled;
      // Forearm rises naturally from the lower-right into the v7 full-palm cylindrical fist hold
      // with all four curled fingers stacked cleanly and the thumb locked over the index finger.
      this.right.position.set(
        0.155 + arc * 0.02 + sway * 0.35,
        -0.385 + 0.32 * lift + breath + tremor,
        0.435 - 0.07 * lift - arc * 0.014,
      );
      this.right.rotation.set(
        0.18 * lift + Math.sin(t * 1.35) * 0.005 * settled + tremor * 1.4,
        Math.PI + 0.42 * lift - arc * 0.14 + sway,
        -0.54 * lift - arc * 0.06 + breath * 1.4,
      );
    } else {
      const p = this.duration ? this.elapsed / this.duration : 1;
      const lift = Math.sin(Math.PI * p);
      this.right.position.set(0.18 - 0.11 * lift, -0.35 + 0.17 * lift, 0.42 + 0.08 * lift);
      if (this.action === "strike") {
        this.right.position.x -= 0.12 * Math.sin(Math.min(1, p * 3) * Math.PI);
        this.right.rotation.z -= 0.3 * lift;
      } else if (this.action === "pour") {
        this.right.rotation.z -= lift;
      } else {
        // Natural forward reaching wrist pitch when pressing E to interact.
        this.right.rotation.set(0.88 * lift, -0.24 * lift, 0.1 - 0.22 * lift);
      }
      this.right.position.y += Math.sin(t * 6.2) * 0.005 * Math.min(1, speed / 2);
    }
  }
  dispose(): void {
    const materials = new Set(this.meshes.flatMap((m) => (m.material ? [m.material] : [])));
    this.leftRig.dispose();
    this.rightRig.dispose();
    this.fill.dispose();
    this.accentLight.dispose();
    for (const mat of materials) mat.dispose();
  }
}
