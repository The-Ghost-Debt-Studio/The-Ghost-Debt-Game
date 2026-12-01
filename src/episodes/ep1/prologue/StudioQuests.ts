import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";
import type { Game } from "@/core/Game";
import { t } from "@/data/strings";
import { HeldLamp } from "@/player/HeldLamp";
import { Lamp } from "@/systems/lamp/Lamp";
import { DocumentReader } from "@/ui/html/DocumentReader";
import type { Objective } from "@/ui/html/StoryUi";
import { pickUp } from "../audio/prologueSounds";
import { lampWick, matchStrike, pourOil } from "../audio/vigilSounds";
import { runtime } from "../data/studioScares";

/** Interaction ids of the quest's things. */
export const QUEST_IDS = {
  kerosene: "quest_kerosene_tin",
  fare: "quest_savings_tin",
  letters: ["quest_letter_0", "quest_letter_1", "quest_letter_2"],
} as const;

export type StudioQuestAction = "lampFilled" | "lampLit" | "fare" | "letter" | "letterRead";

const FLAG = {
  filled: "ep1.studio.lampFilled",
  lit: "ep1.studio.lampLit",
  fare: "ep1.studio.fare",
  letter: (k: number) => `ep1.studio.letter${k}`,
  read: "ep1.studio.letterRead",
};

/** Where each loose page lies (Blender x, y, turn): blown off the desk by the draught. */
const LOOSE_LETTERS: readonly (readonly [number, number, number])[] = [
  // On the front studio's floor by the partition doorway, blown from the desk.
  [1.0, 5.2, 0.6],
  // In the walkway, out on the open tiles.
  [1.9, 7.0, -0.35],
  // In the middle of the back room's floor.
  [2.2, 11.0, 1.9],
];

/** Light just below Sora's eyes (Vigil.ts): the lamp's own light, fixed to the camera. */
const LAMP_LIGHT_AT = new Vector3(-0.06, -0.14, 0.1);

/**
 * The longer night in the studio (December 1, 2026). Besides packing:
 *
 * - The hurricane lamp is dry. The kerosene is in its square tin in the back room;
 *   filled, Sora lights it with a match (F) and carries it, its light hers in the dark
 *   after the supply fails.
 * - The taxi fare: her savings, in a biscuit tin pushed back on top of the wardrobe.
 * - Yay Mey's letters: the bundle in the drawer, and three pages the draught has
 *   scattered through the house. With all four she reads the last one.
 * - After the call the lights do not come back by themselves: the middle fuse at the
 *   board in the walkway has blown. Fuse wire is on the back room's washstand.
 *
 * Every prop is made here, at the scale and in the materials of the room around it.
 */
export class StudioQuests {
  private readonly scene: Scene;
  private readonly sfx = new Map<string, StaticSound>();
  private readonly lamp: Lamp;
  private held: HeldLamp | null = null;
  private lampLight: PointLight | null = null;
  private time = 0;
  private reader: DocumentReader | null = null;
  private readonly abort = new AbortController();
  private readonly nodes = new Map<string, TransformNode>();
  /** Told when something changes what is left to do. */
  onProgress: () => void = () => undefined;
  /** Told whenever the player completes a studio quest action (drives action-synced haunts). */
  onAction: (action: StudioQuestAction) => void = () => undefined;

  constructor(private readonly game: Game) {
    this.scene = game.scene;
    const flags = game.flags;
    this.lamp = new Lamp(game.bus, flags.get(FLAG.filled, false) ? 1 : 0, "out");
    if (flags.get(FLAG.lit, false)) this.lamp.light();
  }

  // ------------------------------------------------------------------ state

  private flag(name: string): boolean {
    return this.game.flags.get(name, false);
  }

  private get lettersFound(): number {
    const loose = LOOSE_LETTERS.filter((_, k) => this.flag(FLAG.letter(k))).length;
    return loose + (this.game.inventory.has("letters") ? 1 : 0);
  }

  /** Everything here is done. */
  complete(): boolean {
    return this.flag(FLAG.lit) && this.flag(FLAG.fare) && this.flag(FLAG.read);
  }

  /** The lines for the checklist: every task shown consistently as a checkbox row. */
  objectives(): Objective[] {
    const list: Objective[] = [];
    const filled = this.flag(FLAG.filled);
    const lit = this.flag(FLAG.lit);
    const fare = this.flag(FLAG.fare);
    const read = this.flag(FLAG.read);
    if (!filled) list.push({ text: t("objective.fillLamp"), done: false, sub: true });
    else list.push({ text: t("objective.lightLamp"), done: lit, sub: true });
    list.push({ text: t("objective.fare"), done: fare, sub: true });
    if (this.lettersFound < 4)
      list.push({
        text: t("objective.letters", { n: this.lettersFound }),
        done: false,
        sub: true,
      });
    else list.push({ text: t("objective.readLetter"), done: read, sub: true });
    return list;
  }

  // ------------------------------------------------------------------ loading

  async load(): Promise<void> {
    const game = this.game;
    this.buildKeroseneTin();
    this.buildSavingsTin();
    this.buildLooseLetters();
    for (const [id, node] of this.nodes) game.interaction.add(id, node);
    // Taken already (a checkpoint): gone from where they were.
    if (this.flag(FLAG.fare)) this.take(QUEST_IDS.fare);
    LOOSE_LETTERS.forEach((_, k) => {
      if (this.flag(FLAG.letter(k))) this.take(QUEST_IDS.letters[k]);
    });

    // The lamp in Sora's hand, and its light from just below her eyes.
    try {
      this.held = await HeldLamp.load(this.scene, game.camera);
      game.hands.attachLamp(this.held.root, () => this.lamp.burning);
      const light = (this.lampLight = new PointLight(
        "studio_hurricane_lamp",
        LAMP_LIGHT_AT.clone(),
        this.scene,
      ));
      light.parent = game.camera;
      light.diffuse = Color3.FromHexString("#FFD4A0");
      light.range = 8;
      light.intensity = 0;
      light.renderPriority = 10;
      light.shadowEnabled = false;
      light.excludedMeshes.push(...this.held.meshes, ...game.hands.meshes);
    } catch (error) {
      console.warn("[StudioQuests] the lamp did not load", error);
    }
    await this.makeSounds();
    window.addEventListener(
      "keydown",
      (e) => {
        if (!e.repeat && e.code === "KeyF") this.lampKey();
      },
      { signal: this.abort.signal },
    );
  }

  private async makeSounds(): Promise<void> {
    const audio = this.game.audio;
    if (!audio) return;
    const rate = audio.context.sampleRate;
    const eye = this.game.camera.globalPosition;
    const make = async (name: string, samples: Float32Array, volume = 1) =>
      this.sfx.set(
        name,
        await audio.spatialSound(`studio_quest_${name}`, audio.buffer(samples, rate), "sfx", eye, {
          minDistance: 2,
          volume,
        }),
      );
    await make("match", matchStrike(rate, seededRandom(31)));
    await make("wick", lampWick(rate, seededRandom(32)));
    await make("pour", pourOil(rate, seededRandom(33)));
    await make("pickup", pickUp(rate, seededRandom(34)));
  }

  private play(name: string, at?: Vector3): void {
    const sound = this.sfx.get(name);
    if (!sound) return;
    sound.spatial.position = (at ?? this.game.camera.globalPosition).clone();
    sound.play();
  }

  // ------------------------------------------------------------------ each frame

  update(dt: number): void {
    this.time += dt;
    this.lamp.update(dt);
    const flame = this.lamp.burning ? this.lamp.flame(this.time) : 0;
    this.held?.update(dt, flame, this.lamp.oil, false, this.game.player.speed);
    if (this.lampLight) this.lampLight.intensity = flame * 2.6;
  }

  /** Light the lamp (or put it out) with F — brings up only the left hand carrying the lamp directly. */
  private lampKey(): void {
    const game = this.game;
    if (game.cutscene || game.satchel.isOpen || game.sketchbook?.isOpen) return;
    if (!game.inventory.has("lamp")) return;
    if (this.lamp.burning) {
      this.lamp.putOut();
      this.play("wick");
      game.flags.set(FLAG.lit, false);
      this.onProgress();
      return;
    }
    if (this.lamp.oil <= 0) return game.hints.show("hint.lampDry", 4);
    if (!game.inventory.has("matches")) return game.hints.show("hint.noMatchesForLamp", 4);
    game.inventory.remove("matches");
    this.play("match");
    this.lamp.light();
    this.play("wick");
    game.hints.performed("hint.lightLamp");
    game.flags.set(FLAG.lit, true);
    this.onProgress();
    this.onAction("lampLit");
  }

  // ------------------------------------------------------------------ using things

  /** Focus hints for the quest's things. */
  onFocus(id: string): void {
    const hints = this.game.hints;
    if (id === QUEST_IDS.kerosene)
      hints.show(
        !this.game.inventory.has("lamp")
          ? "hint.needLampForOil"
          : this.flag(FLAG.filled)
            ? "hint.lampFull"
            : "hint.fillLamp",
        5,
      );
    if (id === QUEST_IDS.fare) hints.show("hint.takeFare", 5);
    if ((QUEST_IDS.letters as readonly string[]).includes(id)) hints.show("hint.takeLetter", 5);
  }

  /** Handles a use of one of the quest's things; false if it is not one of them. */
  onUse(id: string): boolean {
    const game = this.game;
    const flags = game.flags;
    const at = this.nodes.get(id)?.getAbsolutePosition();
    if (id === QUEST_IDS.kerosene) {
      if (!game.inventory.has("lamp")) game.hints.show("hint.needLampForOil", 4);
      else if (this.flag(FLAG.filled)) game.hints.show("hint.lampFull", 3);
      else {
        flags.set(FLAG.filled, true);
        this.lamp.refill(1);
        game.hands.animate("pour");
        this.play("pour", at);
        game.hints.show("hint.lightLamp", 6);
        this.onProgress();
        this.onAction("lampFilled");
      }
      return true;
    }
    if (id === QUEST_IDS.fare) {
      flags.set(FLAG.fare, true);
      game.hands.animate("reach");
      this.play("pickup", at);
      this.take(id);
      game.hints.show("hint.fareTaken", 4);
      this.onProgress();
      this.onAction("fare");
      return true;
    }
    const letter = (QUEST_IDS.letters as readonly string[]).indexOf(id);
    if (letter >= 0) {
      flags.set(FLAG.letter(letter), true);
      game.hands.animate("reach");
      this.play("pickup", at);
      this.take(id);
      this.onProgress();
      this.onAction("letter");
      this.readIfAll();
      return true;
    }
    return false;
  }

  /** Once the bundle and the three loose pages are all hers: the last letter, read. */
  readIfAll(): void {
    if (this.lettersFound < 4 || this.flag(FLAG.read)) return;
    const game = this.game;
    this.reader ??= new DocumentReader(
      [{ title: t("letter.title"), text: t("letter.text") }],
      t("letter.label"),
    );
    game.cutscene = true;
    game.gated.holdStill = true;
    this.reader.show(0, () => {
      game.cutscene = false;
      game.gated.holdStill = false;
      game.flags.set(FLAG.read, true);
      this.onProgress();
      this.onAction("letterRead");
    });
  }

  /** Gone from where it lay: hidden and no longer usable. */
  private take(id: string): void {
    this.nodes.get(id)?.setEnabled(false);
    this.game.interaction.remove(id);
  }

  dispose(): void {
    this.abort.abort();
    this.held?.dispose();
  }

  // ------------------------------------------------------------------ the things

  private material(
    name: string,
    colour: Color3,
    roughness: number,
    metallic = 0,
    texture?: DynamicTexture,
    bump?: DynamicTexture,
  ): PBRMaterial {
    const mat = new PBRMaterial(name, this.scene);
    mat.albedoColor = colour;
    if (texture) mat.albedoTexture = texture;
    if (bump) {
      mat.bumpTexture = bump;
      mat.bumpTexture.level = 0.55;
    }
    mat.roughness = roughness;
    mat.metallic = metallic;
    mat.enableSpecularAntiAliasing = true;
    mat.maxSimultaneousLights = 8;
    return mat;
  }

  /** Soft feathered contact shadow under a quest prop so it sits grounded in the room. */
  private addContactShadow(parent: TransformNode, w: number, d: number, alpha = 0.72): void {
    const tex = this.paint(`T_quest_shadow_${parent.name}`, 128, 128, (c) => {
      c.clearRect(0, 0, 128, 128);
      const g = c.createRadialGradient(64, 64, 14, 64, 64, 60);
      g.addColorStop(0, "rgba(0,0,0,0.92)");
      g.addColorStop(0.55, "rgba(0,0,0,0.45)");
      g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, 128, 128);
    });
    tex.hasAlpha = true;
    const mat = new PBRMaterial(`M_quest_shadow_${parent.name}`, this.scene);
    mat.albedoColor = Color3.Black();
    mat.emissiveColor = Color3.Black();
    mat.unlit = true;
    mat.disableLighting = true;
    mat.opacityTexture = tex;
    mat.alpha = alpha;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    mat.backFaceCulling = false;
    mat.disableDepthWrite = true;
    mat.zOffset = -2;
    const plane = CreatePlane(`${parent.name}_shadow`, { width: w, height: d }, this.scene);
    plane.parent = parent;
    plane.rotation.x = Math.PI / 2;
    plane.position.y = 0.0014;
    plane.material = mat;
    plane.isPickable = false;
    plane.receiveShadows = false;
  }

  private root(id: string, at: Vector3, yaw = 0): TransformNode {
    const node = new TransformNode(id, this.scene);
    node.position.copyFrom(at);
    node.rotation.y = yaw;
    this.nodes.set(id, node);
    return node;
  }

  private part(mesh: Mesh, parent: TransformNode, mat: PBRMaterial, at: Vector3): Mesh {
    mesh.parent = parent;
    mesh.position.copyFrom(at);
    mesh.material = mat;
    mesh.receiveShadows = true;
    return mesh;
  }

  /** Paints a canvas texture (w × h) with `draw`. */
  private paint(
    name: string,
    w: number,
    h: number,
    draw: (c: CanvasRenderingContext2D) => void,
  ): DynamicTexture {
    const tex = new DynamicTexture(name, { width: w, height: h }, this.scene, true);
    draw(tex.getContext() as CanvasRenderingContext2D);
    tex.update(true);
    tex.anisotropicFilteringLevel = 8;
    return tex;
  }

  /**
   * A four-gallon square kerosene tin of the period: tinplate, the paint worn through
   * to bright metal at the edges and rusting where it stood in the wet, a stencilled
   * band, a brass screw cap on its pouring spout, a wire bail handle. By the back room's
   * west wall, south of the wardrobe.
   */
  private buildKeroseneTin(): void {
    const node = this.root(QUEST_IDS.kerosene, runtime(0.24, 10.58, 0), 0.25);
    const rand = seededRandom(1932_41);
    const tex = this.paint("T_quest_kerosene", 512, 512, (c) => {
      // Aged galvanised tinplate base with vertical oil streaks & oxidation
      const grad = c.createLinearGradient(0, 0, 0, 512);
      grad.addColorStop(0, "#7f8479");
      grad.addColorStop(0.5, "#676c62");
      grad.addColorStop(0.88, "#525148");
      grad.addColorStop(1, "#443627");
      c.fillStyle = grad;
      c.fillRect(0, 0, 512, 512);

      // Subtle pressed X-ribbed reinforcing creases on the tin walls
      c.strokeStyle = "rgba(225,228,218,0.18)";
      c.lineWidth = 6;
      c.strokeRect(26, 26, 460, 460);
      c.strokeStyle = "rgba(20,22,18,0.24)";
      c.lineWidth = 3;
      c.strokeRect(32, 32, 448, 448);

      // Stencilled colonial crimson band with gold border & weathered Phnom Penh lettering
      c.fillStyle = "#7e2518";
      c.fillRect(0, 158, 512, 174);
      c.fillStyle = "#c9a452";
      c.fillRect(0, 156, 512, 5);
      c.fillRect(0, 329, 512, 5);
      c.strokeStyle = "rgba(227,215,181,0.45)";
      c.lineWidth = 2;
      c.strokeRect(18, 170, 476, 150);

      c.fillStyle = "#e4d6b2";
      c.textAlign = "center";
      c.font = "bold 56px Georgia, serif";
      c.fillText("PÉTROLE", 256, 238);
      c.font = "bold 22px Georgia, serif";
      c.fillText("LAMPANT · QUALITÉ SUPÉRIEURE", 256, 272);
      c.font = "26px Georgia, serif";
      c.fillText("18 LITRES", 256, 306);

      // Dark paraffin spill streaks running down from the top spout corner
      for (let s = 0; s < 14; s++) {
        const sx = 300 + rand() * 140;
        const sh = 90 + rand() * 240;
        const sg = c.createLinearGradient(sx, 0, sx, sh);
        sg.addColorStop(0, "rgba(26,20,12,0.52)");
        sg.addColorStop(1, "rgba(26,20,12,0)");
        c.fillStyle = sg;
        c.fillRect(sx, 0, 4 + rand() * 11, sh);
      }

      // Wear: bright exposed tin scratches & wet-floor rust mottling near the base seam
      for (let k = 0; k < 1400; k++) {
        const x = rand() * 512;
        const y = rand() < 0.62 ? 415 + rand() * 97 : rand() * 512;
        const r = 1 + rand() * (y > 415 ? 10 : 3.8);
        c.fillStyle =
          rand() < 0.68
            ? `rgba(${98 + rand() * 44},${46 + rand() * 24},${20},${0.22 + rand() * 0.48})`
            : `rgba(205,208,200,${0.18 + rand() * 0.36})`;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
      }
      // Bright crimped edge highlights
      for (const edge of [0, 505]) {
        c.fillStyle = "rgba(208,210,202,0.55)";
        c.fillRect(edge, 0, 7, 512);
      }
    });
    const tinBump = this.paint("T_quest_kerosene_bump", 256, 256, (c) => {
      const r = seededRandom(1932_44);
      c.fillStyle = "rgb(128,128,255)";
      c.fillRect(0, 0, 256, 256);
      // Pressed embossed border & diagonal X-stiffening ribs
      c.strokeStyle = "rgb(172,148,242)";
      c.lineWidth = 4;
      c.strokeRect(14, 14, 228, 228);
      c.beginPath();
      c.moveTo(22, 22);
      c.lineTo(234, 234);
      c.moveTo(234, 22);
      c.lineTo(22, 234);
      c.stroke();
      for (let i = 0; i < 1600; i++) {
        const dx = Math.round(128 + (r() - 0.5) * 34);
        const dy = Math.round(128 + (r() - 0.5) * 34);
        c.fillStyle = `rgb(${dx},${dy},248)`;
        c.fillRect(r() * 256, r() * 256, 2, 2);
      }
    });
    const tin = this.material("M_quest_kerosene_tin", Color3.White(), 0.44, 0.52, tex, tinBump);
    tin.clearCoat.isEnabled = true;
    tin.clearCoat.intensity = 0.22;
    tin.clearCoat.roughness = 0.36;
    const rawTin = this.material("M_quest_raw_tin", new Color3(0.58, 0.59, 0.56), 0.38, 0.78);
    const brass = this.material("M_quest_brass", new Color3(0.7, 0.54, 0.24), 0.32, 0.85);
    const wire = this.material("M_quest_wire", new Color3(0.28, 0.27, 0.25), 0.48, 0.86);
    const woodGrip = this.material("M_quest_grip", new Color3(0.24, 0.14, 0.08), 0.64);
    this.part(
      CreateBox("kerosene_body", { width: 0.235, depth: 0.235, height: 0.34 }, this.scene),
      node,
      tin,
      new Vector3(0, 0.17, 0),
    );
    // Double-rolled soldered rims top & bottom + recessed top deck bevel
    for (const y of [0.005, 0.338])
      this.part(
        CreateBox(`kerosene_rim_${y}`, { width: 0.244, depth: 0.244, height: 0.01 }, this.scene),
        node,
        rawTin,
        new Vector3(0, y, 0),
      );
    // Threaded pouring neck, cork washer collar, and knurled brass screw cap
    this.part(
      CreateCylinder(
        "kerosene_spout_collar",
        { diameter: 0.044, height: 0.006, tessellation: 20 },
        this.scene,
      ),
      node,
      rawTin,
      new Vector3(0.065, 0.344, 0.065),
    );
    this.part(
      CreateCylinder(
        "kerosene_spout",
        { diameter: 0.032, height: 0.022, tessellation: 20 },
        this.scene,
      ),
      node,
      rawTin,
      new Vector3(0.065, 0.354, 0.065),
    );
    this.part(
      CreateCylinder(
        "kerosene_cap",
        { diameter: 0.039, height: 0.016, tessellation: 20 },
        this.scene,
      ),
      node,
      brass,
      new Vector3(0.065, 0.371, 0.065),
    );
    // Small vent-hole solder dimple opposite the pouring spout
    this.part(
      CreateCylinder(
        "kerosene_vent",
        { diameter: 0.014, height: 0.006, tessellation: 12 },
        this.scene,
      ),
      node,
      brass,
      new Vector3(-0.072, 0.344, -0.068),
    );
    // Riveted tin mounting lugs holding the wire bail handle
    for (const sx of [-0.1, 0.1])
      this.part(
        CreateBox(`kerosene_lug_${sx}`, { width: 0.018, height: 0.014, depth: 0.016 }, this.scene),
        node,
        rawTin,
        new Vector3(sx, 0.346, -0.02),
      );
    const bail = CreateTube(
      "kerosene_bail",
      {
        path: Array.from({ length: 17 }, (_, k) => {
          const a = Math.PI * (k / 16);
          return new Vector3(Math.cos(a) * 0.1, 0.345 + Math.sin(a) * 0.075, -0.02);
        }),
        radius: 0.0026,
        tessellation: 8,
      },
      this.scene,
    );
    this.part(bail, node, wire, Vector3.Zero());
    this.part(
      CreateCylinder(
        "kerosene_grip",
        { diameter: 0.017, height: 0.074, tessellation: 14 },
        this.scene,
      ),
      node,
      woodGrip,
      new Vector3(0, 0.42, -0.02),
    ).rotation.z = Math.PI / 2;
    this.addContactShadow(node, 0.34, 0.34, 0.78);
  }

  /**
   * Sora's savings: a painted biscuit tin pushed back on top of the wardrobe, a corner of
   * it over the cornice's edge, just seen from below. (Wardrobe: x 0..0.62, y 10.87..12.02,
   * its cornice's top 2.14 m up.)
   */
  private buildSavingsTin(): void {
    const node = this.root(QUEST_IDS.fare, runtime(0.63, 11.3, 2.142), 0.3);
    const rand = seededRandom(1932_42);
    const lidTex = this.paint("T_quest_biscuit_lid", 512, 512, (c) => {
      // Deep royal indigo lithographed tinplate with Art Deco gold border & filigree
      const bg = c.createRadialGradient(256, 256, 40, 256, 256, 360);
      bg.addColorStop(0, "#233b66");
      bg.addColorStop(1, "#14223d");
      c.fillStyle = bg;
      c.fillRect(0, 0, 512, 512);
      c.strokeStyle = "#caa248";
      c.lineWidth = 14;
      c.strokeRect(24, 24, 464, 464);
      c.lineWidth = 4;
      c.strokeRect(48, 48, 416, 416);
      // Corner rosettes
      for (const [cx, cy] of [
        [68, 68],
        [444, 68],
        [68, 444],
        [444, 444],
      ]) {
        c.fillStyle = "#caa248";
        c.beginPath();
        c.arc(cx, cy, 12, 0, Math.PI * 2);
        c.fill();
      }
      // Central gilded oval medallion
      c.fillStyle = "#c8a046";
      c.beginPath();
      c.ellipse(256, 256, 134, 92, 0, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = "#5c4215";
      c.lineWidth = 4;
      c.beginPath();
      c.ellipse(256, 256, 122, 80, 0, 0, Math.PI * 2);
      c.stroke();
      c.fillStyle = "#162645";
      c.textAlign = "center";
      c.font = "bold 44px Georgia, serif";
      c.fillText("BISCUITS", 256, 252);
      c.font = "italic 24px Georgia, serif";
      c.fillText("Phnom Penh · 1932", 256, 290);
      // Fine lid scratches & exposed silver tin edges
      for (let k = 0; k < 520; k++) {
        c.fillStyle =
          k % 3 === 0
            ? `rgba(202,204,196,${0.2 + rand() * 0.35})`
            : `rgba(85,62,32,${0.18 + rand() * 0.28})`;
        c.fillRect(rand() * 512, rand() * 512, 1 + rand() * 8, 1 + rand() * 2);
      }
    });
    const sideTex = this.paint("T_quest_biscuit_side", 256, 128, (c) => {
      c.fillStyle = "#182847";
      c.fillRect(0, 0, 256, 128);
      c.fillStyle = "#c39d45";
      c.fillRect(0, 14, 256, 6);
      c.fillRect(0, 108, 256, 6);
      c.strokeStyle = "rgba(202,162,72,0.55)";
      c.lineWidth = 2;
      c.strokeRect(10, 28, 236, 72);
      for (let k = 0; k < 220; k++) {
        c.fillStyle = `rgba(190,192,184,${0.14 + rand() * 0.25})`;
        c.fillRect(rand() * 256, rand() * 128, 1 + rand() * 5, 1);
      }
    });
    const lid = this.material("M_quest_biscuit_lid", Color3.White(), 0.34, 0.58, lidTex);
    lid.clearCoat.isEnabled = true;
    lid.clearCoat.intensity = 0.38;
    lid.clearCoat.roughness = 0.24;
    const side = this.material("M_quest_biscuit_side", Color3.White(), 0.38, 0.56, sideTex);
    side.clearCoat.isEnabled = true;
    side.clearCoat.intensity = 0.26;
    const claspMat = this.material(
      "M_quest_biscuit_clasp",
      new Color3(0.72, 0.58, 0.28),
      0.34,
      0.84,
    );
    this.part(
      CreateBox("biscuit_body", { width: 0.21, depth: 0.15, height: 0.06 }, this.scene),
      node,
      side,
      new Vector3(0, 0.03, 0),
    );
    this.part(
      CreateBox("biscuit_lid", { width: 0.216, depth: 0.156, height: 0.014 }, this.scene),
      node,
      lid,
      new Vector3(0, 0.064, 0),
    );
    // Brass front latch tab & subtle base bead
    this.part(
      CreateBox("biscuit_clasp", { width: 0.026, height: 0.018, depth: 0.005 }, this.scene),
      node,
      claspMat,
      new Vector3(0, 0.056, 0.078),
    );
    // Dust on the lid where no one looks: a soft grey film.
    const dust = this.material("M_quest_dust", new Color3(0.55, 0.52, 0.47), 1);
    dust.alpha = 0.26;
    dust.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.part(
      CreateBox("biscuit_dust", { width: 0.2, depth: 0.14, height: 0.001 }, this.scene),
      node,
      dust,
      new Vector3(0, 0.0715, 0),
    );
    this.addContactShadow(node, 0.27, 0.21, 0.65);
    // A larger, unseen reach target, so it can be taken from the floor.
    const reach = CreateBox("biscuit_reach", { width: 0.4, depth: 0.32, height: 0.3 }, this.scene);
    reach.parent = node;
    reach.position.y = 0.05;
    reach.visibility = 0;
    reach.isPickable = true;
  }

  /** Three pages of thin airmail paper in Yay Mey's hand, lying where the draught left them. */
  private buildLooseLetters(): void {
    const rand = seededRandom(1932_43);
    const tex = this.paint("T_quest_letter", 512, 640, (c) => {
      c.fillStyle = "#e2d6bc";
      c.fillRect(0, 0, 512, 640);
      // Warm tea-aged paper edge vignette & fine rag fibers
      const vig = c.createRadialGradient(256, 320, 120, 256, 320, 390);
      vig.addColorStop(0, "rgba(246,238,218,0.22)");
      vig.addColorStop(1, "rgba(130,104,72,0.34)");
      c.fillStyle = vig;
      c.fillRect(0, 0, 512, 640);
      for (let i = 0; i < 900; i++) {
        c.fillStyle = `rgba(92,70,44,${(0.03 + rand() * 0.07).toFixed(3)})`;
        c.fillRect(rand() * 512, rand() * 640, 1 + rand() * 4, 1);
      }
      // Subtle French-Indochina red/blue airmail corner dashes
      for (let x = 22; x < 490; x += 28) {
        c.fillStyle = x % 56 === 22 ? "rgba(150,48,40,0.42)" : "rgba(42,68,128,0.4)";
        c.fillRect(x, 12, 16, 5);
        c.fillRect(x, 623, 16, 5);
      }
      // Faint ruled lines, and a hand in brown-black ink running along them.
      c.strokeStyle = "rgba(110,132,162,0.28)";
      c.lineWidth = 1;
      for (let y = 70; y < 610; y += 26) {
        c.beginPath();
        c.moveTo(30, y);
        c.lineTo(482, y);
        c.stroke();
      }
      c.strokeStyle = "rgba(42,30,20,0.88)";
      c.lineWidth = 1.7;
      for (let y = 66; y < 596; y += 26) {
        let x = 40 + rand() * 10;
        const end = 470 - rand() * (y > 550 ? 300 : 40);
        c.beginPath();
        c.moveTo(x, y);
        while (x < end) {
          // Loops and hooks, as Khmer letters hang from their line.
          const w = 6 + rand() * 9;
          c.bezierCurveTo(
            x + w * 0.3,
            y - 9 - rand() * 6,
            x + w * 0.8,
            y + 4,
            x + w,
            y - rand() * 3,
          );
          x += w;
          if (rand() < 0.12) {
            x += 8;
            c.moveTo(x, y);
          }
        }
        c.stroke();
      }
      // Faint damp raindrop smudge & fold creases
      const stain = c.createRadialGradient(388, 492, 6, 388, 492, 46);
      stain.addColorStop(0, "rgba(74,56,42,0.16)");
      stain.addColorStop(1, "rgba(74,56,42,0)");
      c.fillStyle = stain;
      c.fillRect(340, 444, 96, 96);
      c.fillStyle = "rgba(0,0,0,0.08)";
      c.fillRect(0, 212, 512, 3);
      c.fillRect(0, 426, 512, 3);
      c.fillStyle = "rgba(255,250,236,0.16)";
      c.fillRect(0, 215, 512, 2);
      c.fillRect(0, 429, 512, 2);
    });
    const paper = this.material("M_quest_letter", Color3.White(), 0.92, 0, tex);
    paper.backFaceCulling = false;
    LOOSE_LETTERS.forEach(([x, y, turn], k) => {
      const id = QUEST_IDS.letters[k];
      const node = this.root(id, runtime(x, y, 0.002), turn);
      // A sheet folded in three, half opened: two creases, the ends lifted.
      const mesh = new Mesh(`quest_letter_${k}`, this.scene);
      const positions: number[] = [];
      const uvs: number[] = [];
      const indices: number[] = [];
      const nx = 6;
      const nz = 12;
      for (let j = 0; j <= nz; j++)
        for (let i = 0; i <= nx; i++) {
          const u = i / nx;
          const v = j / nz;
          const third = Math.abs(v - 0.5) > 1 / 6 ? (Math.abs(v - 0.5) - 1 / 6) * 0.11 : 0;
          positions.push((u - 0.5) * 0.15, third + rand() * 0.0006, (v - 0.5) * 0.19);
          uvs.push(u, v);
          if (i < nx && j < nz) {
            const a = j * (nx + 1) + i;
            indices.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2);
          }
        }
      const data = new VertexData();
      const normals: number[] = [];
      VertexData.ComputeNormals(positions, indices, normals);
      Object.assign(data, { positions, indices, uvs, normals });
      data.applyToMesh(mesh);
      this.part(mesh, node, paper, Vector3.Zero());
      this.addContactShadow(node, 0.21, 0.25, 0.42);
      const reach = CreateBox(
        `quest_letter_reach_${k}`,
        { width: 0.3, depth: 0.32, height: 0.12 },
        this.scene,
      );
      reach.parent = node;
      reach.position.y = 0.05;
      reach.visibility = 0;
    });
  }

  /** Meshes to show once so their shaders are built before they are needed. */
  warmupMeshes(): AbstractMesh[] {
    return [...this.nodes.values()].flatMap((n) => n.getChildMeshes(false));
  }
}
