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
import { Constants } from "@babylonjs/core/Engines/constants";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";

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

/**
 * Verified anatomical right-hand precision match grip (`sora-hands.drawing.json`, mirrored X for
 * right hand `side = +1`): the slender wooden matchstick rests cleanly in the opposed thumb-pad,
 * index-tip, and middle-tip tripod pocket, protruding forward past the fingertips so the flame
 * never clips or scorches Sora's fingers.
 */
export const RIGHT_MATCH_CONTACT = new Vector3(
  -handContact.contact[0],
  handContact.contact[1],
  handContact.contact[2],
);
export const RIGHT_MATCH_DIR = new Vector3(
  -handContact.nibDirection[0],
  handContact.nibDirection[1],
  handContact.nibDirection[2],
).normalize();
/** Match head protrudes 3.6 cm past the pinch pocket; splint tail tucks 2.6 cm against the thumb pad. */
const MATCH_TAIL_LEN = 0.026;
const MATCH_TIP_LEN = 0.036;
export const RIGHT_MATCH_HEAD_LOCAL = RIGHT_MATCH_CONTACT.add(RIGHT_MATCH_DIR.scale(MATCH_TIP_LEN));
/**
 * Natural 3/4 ergonomic candle/lamp-lighting wrist posture: forearm enters diagonally from the
 * lower-right, thumb rests visibly on top, palm opens ~22° inward-left so the thumb+index+middle
 * tripod pinch is clearly legible, and the wooden match extends left, slightly up, and forward.
 */
export const RIGHT_MATCH_HOLD_ROT = new Vector3(0.055, -1.946, -1.202);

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
  private readonly matchWoodTex: DynamicTexture | null;
  private readonly matchFlameTex: DynamicTexture | null;
  private readonly receiver: TransformNode;
  private readonly handRotQuatTmp = Quaternion.Identity();
  private readonly flameUpQuatTmp = Quaternion.Identity();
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
    this.leftRig = new HandRig(scene, "sora_left_hand", -1);
    this.rightRig = new HandRig(scene, "sora_right_hand", 1);
    this.left = this.leftRig.root;
    this.right = this.rightRig.root;
    this.left.parent = camera;
    this.right.parent = camera;
    this.meshes.push(...this.leftRig.meshes, ...this.rightRig.meshes);
    // Sculpted single-mesh wooden safety match + dark-crimson bulbous phosphorus head
    // aligned cleanly along the anatomical right-hand tripod pinch axis (RIGHT_MATCH_CONTACT / DIR).
    const totalMatchLen = MATCH_TAIL_LEN + MATCH_TIP_LEN;
    const matchProfile: readonly [number, number][] = [
      [0, 0],
      [0.00155, 0],
      [0.00155, totalMatchLen - 0.0082], // slender wooden birch splint
      [0.00142, totalMatchLen - 0.007], // slight charred collar taper
      [0.0027, totalMatchLen - 0.0046], // bulbous crimson phosphorus match head belly
      [0.0029, totalMatchLen - 0.0021],
      [0.00185, totalMatchLen - 0.0005],
      [0, totalMatchLen],
    ];
    this.match = CreateLathe(
      "sora_held_match",
      {
        shape: matchProfile.map(([r, y]) => new Vector3(r, y, 0)),
        tessellation: 12,
        closed: true,
      },
      scene,
    );
    this.matchWoodTex = buildMatchStickTexture(scene);
    const matchMat = new PBRMaterial("sora_match_wood", scene);
    matchMat.albedoTexture = this.matchWoodTex;
    matchMat.albedoColor = this.matchWoodTex ? Color3.White() : Color3.FromHexString("#c8a878");
    matchMat.roughness = 0.82;
    matchMat.metallic = 0.0;
    matchMat.maxSimultaneousLights = 8;
    this.match.material = matchMat;
    this.match.parent = this.right;
    // Place match tail at `RIGHT_MATCH_CONTACT - RIGHT_MATCH_DIR * MATCH_TAIL_LEN` and orient +Y along RIGHT_MATCH_DIR
    this.match.position
      .copyFrom(RIGHT_MATCH_CONTACT)
      .subtractInPlace(RIGHT_MATCH_DIR.scale(MATCH_TAIL_LEN));
    const axis = Vector3.Cross(Vector3.Up(), RIGHT_MATCH_DIR);
    const angle = Math.acos(Math.max(-1, Math.min(1, Vector3.Dot(Vector3.Up(), RIGHT_MATCH_DIR))));
    this.match.rotationQuaternion =
      axis.lengthSquared() > 1e-6
        ? Quaternion.RotationAxis(axis.normalize(), angle)
        : Quaternion.Identity();

    // Sculpted flickering match flame rising cleanly upright off the crimson match head.
    // Single-sided alpha-blended teardrop keeps rich golden-amber fire hues instead of clipping white.
    this.matchFlameTex = buildMatchFlameTexture(scene);
    const fire = new StandardMaterial("sora_match_flame", scene);
    if (this.matchFlameTex) {
      fire.diffuseTexture = this.matchFlameTex;
      fire.emissiveTexture = this.matchFlameTex;
      fire.opacityTexture = this.matchFlameTex;
    }
    fire.diffuseColor = Color3.Black();
    fire.specularColor = Color3.Black();
    fire.emissiveColor = new Color3(1.25, 1.05, 0.8);
    fire.disableLighting = true;
    fire.backFaceCulling = true;
    fire.disableDepthWrite = true;
    fire.alphaMode = Constants.ALPHA_COMBINE;
    this.flame = CreateLathe(
      "sora_match_flame",
      {
        shape: [
          new Vector3(0, -0.0025, 0),
          new Vector3(0.0052, 0.0035, 0),
          new Vector3(0.0078, 0.0115, 0),
          new Vector3(0.0058, 0.0225, 0),
          new Vector3(0.0024, 0.0345, 0),
          new Vector3(0, 0.043, 0),
        ],
        tessellation: 16,
        closed: true,
      },
      scene,
    );
    this.flame.position.copyFrom(RIGHT_MATCH_HEAD_LOCAL);
    this.flame.rotationQuaternion = Quaternion.Identity();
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
    const strikingPre = activePre && this.action === "strike" && !this.phone && !readingAnyPre;
    const targetFill = this.drawing
      ? 0.85
      : this.phone
        ? 0.36
        : readingAnyPre
          ? 0.3
          : strikingPre
            ? 0.24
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
    const flameOn = matchOn && this.elapsed >= 0.18 && this.elapsed < 0.76;
    if (this.flame.isEnabled() !== flameOn) this.flame.setEnabled(flameOn);
    if (this.receiver.isEnabled() !== this.phone) this.receiver.setEnabled(this.phone);

    // Dynamic hand accent light: warm flickering wick firelight while carrying the lamp or
    // lighting a match, and a crisp cool-warm rim highlight during the telephone call.
    if (this.flame.isEnabled()) {
      const matchFlicker = 0.88 + 0.12 * Math.sin(t * 29) * Math.cos(t * 13);
      // Warm gentle match-flame point light offset slightly left-above the match head so fingers,
      // knuckles, and nails catch sculptural amber firelight without inverse-square white blowout.
      this.accentLight.position.set(
        this.right.position.x - 0.12,
        this.right.position.y + 0.06,
        this.right.position.z + 0.03,
      );
      this.accentLight.diffuse.set(1.0, 0.58, 0.2);
      this.accentLight.intensity = 0.068 * matchFlicker;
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
          ? "drawing"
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
      if (this.action === "strike") {
        // Natural 3-phase match-strike & steady forward flame hold:
        // 1. Brisk strike flick (0..0.24) as sulfur ignites
        // 2. Calm extended tripod hold (0.24..0.72) presenting flame toward lamp/burner
        // 3. Subtle wrist shake-out & smooth lower (0.72..1.0)
        const raise = smoothstep(0, 0.2, p) * (1 - smoothstep(0.76, 1.0, p));
        const strikeSnap = Math.sin(Math.min(1, p / 0.24) * Math.PI);
        const snuffShake = p > 0.7 ? Math.sin(((p - 0.7) / 0.22) * Math.PI * 2) * (1 - p) : 0;
        const holdBreath = Math.sin(t * 2.4) * 0.0025 * raise;

        this.right.position.set(
          0.34 - 0.13 * raise + 0.028 * strikeSnap + 0.02 * snuffShake,
          -0.44 + 0.3 * raise - 0.032 * strikeSnap + holdBreath,
          0.34 + 0.09 * raise + 0.022 * strikeSnap,
        );
        this.right.rotation.set(
          RIGHT_MATCH_HOLD_ROT.x - 0.28 * (1 - raise) + 0.2 * strikeSnap,
          RIGHT_MATCH_HOLD_ROT.y + 0.18 * (1 - raise) + 0.18 * strikeSnap,
          RIGHT_MATCH_HOLD_ROT.z + 0.16 * (1 - raise) - 0.16 * strikeSnap + 0.26 * snuffShake,
        );

        // Counter-rotate the match flame into camera-space upright (+Y) so gravity-real flame
        // always rises straight upward off the crimson head, with initial sulfur flare pop + flicker.
        if (this.flame.isEnabled()) {
          Quaternion.RotationYawPitchRollToRef(
            this.right.rotation.y,
            this.right.rotation.x,
            this.right.rotation.z,
            this.handRotQuatTmp,
          );
          this.handRotQuatTmp.conjugateToRef(this.flameUpQuatTmp);
          this.flame.rotationQuaternion = this.flameUpQuatTmp;
          const igniteAge = Math.max(0, this.elapsed - 0.18);
          const flarePop = 1 + 0.55 * Math.exp(-igniteAge * 14);
          const dieOut = 1 - smoothstep(0.68, 0.76, this.elapsed);
          const flickY = 0.9 + 0.14 * Math.sin(t * 26.3) + 0.08 * Math.cos(t * 41.7);
          const flickX = 0.92 + 0.09 * Math.cos(t * 31.1);
          this.flame.scaling.set(
            flickX * flarePop * (0.4 + 0.6 * dieOut),
            flickY * flarePop * dieOut,
            flickX * flarePop * (0.4 + 0.6 * dieOut),
          );
        }
      } else {
        this.right.position.set(0.18 - 0.11 * lift, -0.35 + 0.17 * lift, 0.42 + 0.08 * lift);
        if (this.action === "pour") {
          this.right.rotation.z -= lift;
        } else {
          // Natural forward reaching wrist pitch when pressing E to interact.
          this.right.rotation.set(0.88 * lift, -0.24 * lift, 0.1 - 0.22 * lift);
        }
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
    this.matchWoodTex?.dispose();
    this.matchFlameTex?.dispose();
    for (const mat of materials) mat.dispose();
  }
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const u = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)));
  return u * u * (3 - 2 * u);
}

/** Procedural birch splint -> scorched neck -> dark-crimson sulfur match head texture. */
function buildMatchStickTexture(scene: Scene): DynamicTexture | null {
  if (typeof document === "undefined") return null;
  const tex = new DynamicTexture("T_sora_match_stick", { width: 64, height: 128 }, scene, false);
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  // Lathe V runs 0 at base (bottom y=128) -> 1 at match tip (top y=0)
  const g = ctx.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0.0, "#d9ba86"); // warm pale birch wood splint
  g.addColorStop(0.75, "#c49f68");
  g.addColorStop(0.83, "#2b190f"); // charred wood collar behind match head
  g.addColorStop(0.88, "#7e1d15"); // deep crimson phosphorus match head
  g.addColorStop(0.95, "#9c261b");
  g.addColorStop(1.0, "#240d09"); // scorched black ignition tip
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 128);
  // Subtle vertical wood grain streaks along splint
  ctx.fillStyle = "rgba(80,52,24,0.18)";
  for (let x = 2; x < 64; x += 6) ctx.fillRect(x, 22, 1.5, 106);
  tex.update(true);
  return tex;
}

/** Procedural blue-base -> warm incandescent gold -> rich amber-orange match flame texture. */
function buildMatchFlameTexture(scene: Scene): DynamicTexture | null {
  if (typeof document === "undefined") return null;
  const tex = new DynamicTexture("T_sora_match_flame", { width: 64, height: 128 }, scene, false);
  tex.hasAlpha = true;
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, 64, 128);
  const g = ctx.createLinearGradient(0, 128, 0, 0);
  g.addColorStop(0.0, "rgba(56, 118, 255, 0.42)"); // faint blue combustion base hugging match head
  g.addColorStop(0.14, "rgba(255, 250, 224, 0.96)"); // bright incandescent cream-white core
  g.addColorStop(0.36, "rgba(255, 214, 96, 0.94)"); // luminous golden-yellow body
  g.addColorStop(0.64, "rgba(252, 134, 24, 0.78)"); // glowing translucent flame-orange
  g.addColorStop(0.86, "rgba(220, 62, 8, 0.32)"); // soft fiery tip
  g.addColorStop(1.0, "rgba(160, 28, 0, 0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 128);
  tex.update(true);
  return tex;
}
