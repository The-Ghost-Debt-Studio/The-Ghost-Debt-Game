import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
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
  private striking = false;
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

  /** The lines for the checklist: what is still to do, in the order it can be done. */
  objectives(): Objective[] {
    const list: Objective[] = [];
    const inv = this.game.inventory;
    if (!this.flag(FLAG.filled)) list.push({ text: t("objective.fillLamp") });
    else if (!this.flag(FLAG.lit) && inv.has("lamp")) list.push({ text: t("objective.lightLamp") });
    if (!this.flag(FLAG.fare)) list.push({ text: t("objective.fare") });
    if (this.lettersFound < 4)
      list.push({ text: t("objective.letters", { n: this.lettersFound }) });
    else if (!this.flag(FLAG.read)) list.push({ text: t("objective.readLetter") });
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
      game.hands.attachLamp(this.held.root, () => this.lamp.burning || this.striking);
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
        if (!e.repeat && e.code === "KeyF") void this.lampKey();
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
    const flame = this.lamp.burning ? this.lamp.flame(this.time) : this.striking ? 0.25 : 0;
    this.held?.update(dt, flame, this.lamp.oil, false, this.game.player.speed);
    if (this.lampLight) this.lampLight.intensity = flame * 2.6;
  }

  /** Light the lamp (or turn it down) with F. */
  private async lampKey(): Promise<void> {
    const game = this.game;
    if (game.cutscene || game.satchel.isOpen || game.sketchbook?.isOpen || this.striking) return;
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
    this.striking = true;
    game.hands.animate("strike");
    this.play("match");
    await new Promise((done) => setTimeout(done, 900));
    this.striking = false;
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
  ): PBRMaterial {
    const mat = new PBRMaterial(name, this.scene);
    mat.albedoColor = colour;
    if (texture) mat.albedoTexture = texture;
    mat.roughness = roughness;
    mat.metallic = metallic;
    mat.maxSimultaneousLights = 8;
    return mat;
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
      c.fillStyle = "#6f7468";
      c.fillRect(0, 0, 512, 512);
      // A painted band round the middle, stencilled.
      c.fillStyle = "#8c2b1c";
      c.fillRect(0, 170, 512, 150);
      c.fillStyle = "#e3d7b5";
      c.font = "bold 64px Georgia, serif";
      c.textAlign = "center";
      c.fillText("PÉTROLE", 256, 268);
      c.font = "28px Georgia, serif";
      c.fillText("18 LITRES", 256, 304);
      // Wear: bright tin at the edges, rust where it stood in the wet.
      for (let k = 0; k < 900; k++) {
        const x = rand() * 512;
        const y = rand() < 0.6 ? 440 + rand() * 72 : rand() * 512;
        const r = 1 + rand() * (y > 440 ? 9 : 4);
        c.fillStyle =
          rand() < 0.65
            ? `rgba(${110 + rand() * 40},${55 + rand() * 25},${25},${0.25 + rand() * 0.5})`
            : `rgba(190,192,186,${0.2 + rand() * 0.35})`;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
      }
      for (const edge of [0, 506]) {
        c.fillStyle = "rgba(190,192,186,0.55)";
        c.fillRect(edge, 0, 6, 512);
      }
    });
    const tin = this.material("M_quest_kerosene_tin", Color3.White(), 0.58, 0.22, tex);
    const brass = this.material("M_quest_brass", new Color3(0.62, 0.47, 0.22), 0.38, 1);
    const wire = this.material("M_quest_wire", new Color3(0.28, 0.27, 0.25), 0.55, 1);
    const body = this.part(
      CreateBox("kerosene_body", { width: 0.235, depth: 0.235, height: 0.34 }, this.scene),
      node,
      tin,
      new Vector3(0, 0.17, 0),
    );
    void body;
    // The crimped rims, top and bottom.
    for (const y of [0.004, 0.338])
      this.part(
        CreateBox(`kerosene_rim_${y}`, { width: 0.243, depth: 0.243, height: 0.008 }, this.scene),
        node,
        tin,
        new Vector3(0, y, 0),
      );
    const spout = this.part(
      CreateCylinder(
        "kerosene_spout",
        { diameter: 0.034, height: 0.022, tessellation: 18 },
        this.scene,
      ),
      node,
      tin,
      new Vector3(0.065, 0.351, 0.065),
    );
    void spout;
    this.part(
      CreateCylinder(
        "kerosene_cap",
        { diameter: 0.04, height: 0.016, tessellation: 18 },
        this.scene,
      ),
      node,
      brass,
      new Vector3(0.065, 0.369, 0.065),
    );
    const bail = CreateTube(
      "kerosene_bail",
      {
        path: Array.from({ length: 17 }, (_, k) => {
          const a = Math.PI * (k / 16);
          return new Vector3(Math.cos(a) * 0.1, 0.345 + Math.sin(a) * 0.075, -0.02);
        }),
        radius: 0.0025,
        tessellation: 6,
      },
      this.scene,
    );
    this.part(bail, node, wire, Vector3.Zero());
    this.part(
      CreateCylinder(
        "kerosene_grip",
        { diameter: 0.016, height: 0.07, tessellation: 10 },
        this.scene,
      ),
      node,
      this.material("M_quest_grip", new Color3(0.2, 0.13, 0.07), 0.7),
      new Vector3(0, 0.42, -0.02),
    ).rotation.z = Math.PI / 2;
  }

  /**
   * Sora's savings: a painted biscuit tin pushed back on top of the wardrobe, a corner of
   * it over the cornice's edge, just seen from below. (Wardrobe: x 0..0.62, y 10.87..12.02,
   * its cornice's top 2.14 m up.)
   */
  private buildSavingsTin(): void {
    const node = this.root(QUEST_IDS.fare, runtime(0.63, 11.3, 2.142), 0.3);
    const tex = this.paint("T_quest_biscuit_lid", 256, 256, (c) => {
      c.fillStyle = "#1d2f52";
      c.fillRect(0, 0, 256, 256);
      c.strokeStyle = "#b8963f";
      c.lineWidth = 10;
      c.strokeRect(16, 16, 224, 224);
      c.lineWidth = 3;
      c.strokeRect(34, 34, 188, 188);
      c.fillStyle = "#b8963f";
      c.beginPath();
      c.ellipse(128, 128, 54, 40, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#1d2f52";
      c.font = "bold 22px Georgia, serif";
      c.textAlign = "center";
      c.fillText("BISCUITS", 128, 136);
      const rand = seededRandom(1932_42);
      for (let k = 0; k < 160; k++) {
        c.fillStyle = `rgba(180,180,170,${0.3 + rand() * 0.4})`;
        c.fillRect(rand() * 256, rand() * 256, 1 + rand() * 3, 1 + rand() * 2);
      }
    });
    const lid = this.material("M_quest_biscuit_lid", Color3.White(), 0.42, 0.4, tex);
    const side = this.material("M_quest_biscuit_side", new Color3(0.13, 0.19, 0.32), 0.45, 0.45);
    this.part(
      CreateBox("biscuit_body", { width: 0.21, depth: 0.15, height: 0.06 }, this.scene),
      node,
      side,
      new Vector3(0, 0.03, 0),
    );
    const top = this.part(
      CreateBox("biscuit_lid", { width: 0.214, depth: 0.154, height: 0.012 }, this.scene),
      node,
      lid,
      new Vector3(0, 0.064, 0),
    );
    void top;
    // Dust on the lid where no one looks: a soft grey film.
    const dust = this.material("M_quest_dust", new Color3(0.55, 0.52, 0.47), 1);
    dust.alpha = 0.32;
    this.part(
      CreateBox("biscuit_dust", { width: 0.2, depth: 0.14, height: 0.001 }, this.scene),
      node,
      dust,
      new Vector3(0, 0.0705, 0),
    );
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
      c.fillStyle = "#e6dcc4";
      c.fillRect(0, 0, 512, 640);
      // Faint ruled lines, and a hand in brown-black ink running along them.
      c.strokeStyle = "rgba(120,140,170,0.25)";
      c.lineWidth = 1;
      for (let y = 70; y < 620; y += 26) {
        c.beginPath();
        c.moveTo(30, y);
        c.lineTo(482, y);
        c.stroke();
      }
      c.strokeStyle = "rgba(48,34,24,0.85)";
      c.lineWidth = 1.6;
      for (let y = 66; y < 600; y += 26) {
        let x = 40 + rand() * 10;
        const end = 470 - rand() * (y > 560 ? 300 : 40);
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
      // The fold creases.
      c.fillStyle = "rgba(0,0,0,0.06)";
      c.fillRect(0, 212, 512, 3);
      c.fillRect(0, 426, 512, 3);
    });
    const paper = this.material("M_quest_letter", Color3.White(), 0.9, 0, tex);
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
