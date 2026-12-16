import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import type { Game } from "@/core/Game";
import type { VillageVoice } from "../audio/VillageVoice";
import type { WalkerModels } from "../act2/WalkerModels";
import type { DeskModels } from "../act2/DeskModels";
import type { PreaySightings } from "./PreaySightings";
import { CLUES, clueFlag, type ClueId } from "../data/chanthouClues";
import { villageBrandTextureUrl, type VillageBrandId } from "./VillageBrandLibrary";

/** Moving this far from where she leaned in ends the close look (m). */
const STEP_AWAY = 0.3;
/** The wardrobe's inside is seen from this near, and from this nearly straight ahead. */
const WARDROBE = { near: 2.4, facing: 0.6 } as const;

function texture(scene: Scene, id: VillageBrandId): Texture {
  const map = new Texture(villageBrandTextureUrl(id), scene, false, true);
  map.anisotropicFilteringLevel = 8;
  return map;
}

/**
 * The clues to who the white-dress ghost was (docs: Episode 1, section 4.1). Nobody says her
 * name in this episode: a letter cut into a comb, the same letter beside a figure in a
 * photograph, and a hanger with no dress on it. Each has a line of Sora's and a page in her
 * sketchbook, and each is found once; looking again only says the line again.
 */
export class ChanthouClues {
  private readonly photo: Mesh;
  private combOffered = false;
  private combHintShown = false;
  private leaning: { feet: Vector3; line: number } | null = null;
  private line = 0;
  private readonly entries: string[] = [];
  private readonly forward = new Vector3();

  constructor(
    private readonly game: Game,
    private readonly sightings: PreaySightings,
    desk: DeskModels,
    private readonly walker: WalkerModels,
    private readonly saveProgress: () => Promise<unknown>,
    private readonly voice: VillageVoice | null = null,
  ) {
    this.photo = this.layPhoto(desk.desk);
    this.hangEmptyHanger();
    this.offerPhoto();
    this.offerComb();
    game.bus.on("interact:focus", ({ id }) => {
      if (!this.handsFree) return;
      if (id === CLUES.photo.interact) game.hints.show("hint.village.doorwayPhoto", 4);
      if (id === CLUES.comb.interact) game.hints.show("hint.village.hutComb", 4);
    });
    game.bus.on("interact:use", ({ id }) => {
      if (!this.handsFree) return;
      if (id === CLUES.photo.interact)
        this.examine("photo", this.photo.getAbsolutePosition(), 0.115);
      else if (id === CLUES.comb.interact && this.sightings.restingComb)
        this.examine("comb", this.sightings.restingComb.getAbsolutePosition(), 0.22, 0.48);
    });
  }

  private get handsFree(): boolean {
    const g = this.game;
    return (
      !g.cutscene &&
      !g.threatActive &&
      !g.hiding &&
      !g.satchel.isOpen &&
      !g.sketchbook?.isOpen &&
      !g.sketchbook?.isBusy
    );
  }

  update(): void {
    const g = this.game;
    this.offerComb();
    if (
      this.combOffered &&
      !this.combHintShown &&
      this.sightings.restingComb &&
      !g.flags.get(clueFlag("comb"), false) &&
      this.handsFree &&
      Vector3.Distance(g.player.feet, this.sightings.restingComb.getAbsolutePosition()) < 7.5
    ) {
      this.combHintShown = true;
      g.hints.show("note.wellCombHint", 7);
    }
    if (this.leaning) {
      const moved = Vector3.Distance(this.leaning.feet, g.player.feet) > STEP_AWAY;
      if (moved || !this.handsFree) this.leanBack();
    }
    if (!this.handsFree || g.inspecting || g.subtitles.active) return;
    if (this.entries.length) {
      const entry = this.entries.shift()!;
      if (!g.sketchbook?.written.has(entry)) g.sketchbook?.record(entry);
      return;
    }
    if (!g.flags.get(clueFlag("hanger"), false) && this.seesHanger()) void this.find("hanger");
  }

  private examine(id: ClueId, at: Vector3, radius: number, narrowest?: number): void {
    const g = this.game;
    g.hints.hide();
    // The contour that marks a thing to use would lie over what there is to read on it.
    if (id === "photo") g.interaction.remove(CLUES.photo.interact);
    if (id === "comb") g.interaction.remove(CLUES.comb.interact);
    g.inspectObject(at, radius, narrowest);
    const leaning = (this.leaning = { feet: g.player.feet.clone(), line: ++this.line });
    void this.find(id).then(() => {
      if (this.leaning === leaning) this.leanBack();
    });
  }

  private leanBack(): void {
    this.leaning = null;
    this.game.stopInspecting();
    this.offerPhoto();
    this.combOffered = false;
    this.offerComb();
  }

  private async find(id: ClueId): Promise<void> {
    const flags = this.game.flags;
    let synthesized = false;
    if (!flags.get(clueFlag(id), false)) {
      flags.set(clueFlag(id), true);
      if (
        id === "comb" &&
        !flags.get("ep1.chanthou.appeased", false) &&
        !this.game.inventory.has("wooden_comb")
      ) {
        this.game.inventory.add("wooden_comb");
      }
      const entry = CLUES[id].entry;
      this.entries.push(entry);
      const written = new Set([
        ...(this.game.sketchbook?.written ?? []),
        ...flags.get("sketchbook.written", "").split(",").filter(Boolean),
        entry,
      ]);
      const allFound = (Object.keys(CLUES) as ClueId[]).every((k) => flags.get(clueFlag(k), false));
      if (allFound && !flags.get("ep1.clue.synthesis", false)) {
        flags.set("ep1.clue.synthesis", true);
        this.entries.push("SB-C4");
        written.add("SB-C4");
        synthesized = true;
      }
      flags.set("sketchbook.written", [...written].join(","));
      void this.saveProgress();
    }
    await this.voice?.say(CLUES[id].line);
    if (synthesized) await this.voice?.say("E1-V12-SERVANT");
  }

  private offerPhoto(): void {
    this.game.interaction.add(CLUES.photo.interact, [this.photo]);
  }

  /** The wooden comb rests behind the Neak Ta shrine with a clear collectable outline. */
  private offerComb(): void {
    const comb = this.sightings.restingComb;
    if (this.combOffered || !comb) return;
    this.combOffered = true;
    const meshes = comb.getChildMeshes().filter((m) => !/hair/.test(m.name));
    for (const mesh of meshes) {
      mesh.isPickable = true;
      if (mesh.metadata && typeof mesh.metadata === "object") {
        (mesh.metadata as { glowOnly?: boolean }).glowOnly = false;
      }
    }
    this.game.interaction.add(CLUES.comb.interact, meshes, undefined, 1.0);
  }

  /** Kanha's doors are wide open, and Sora is looking in. */
  private seesHanger(): boolean {
    const g = this.game;
    const w = this.walker.wardrobes.find((item) => item.id === "H2");
    if (!w || w.body.open < 0.98 || !w.body.isOpen) return false;
    const feet = g.player.feet;
    const dx = w.root.position.x - feet.x;
    const dz = w.root.position.z - feet.z;
    const far = Math.hypot(dx, dz);
    if (far > WARDROBE.near || Math.abs(feet.y - w.root.position.y) > 0.6) return false;
    g.camera.getDirectionToRef(Vector3.Forward(), this.forward);
    const flat = Math.hypot(this.forward.x, this.forward.z) || 1;
    if ((this.forward.x * dx + this.forward.z * dz) / (far * flat) < WARDROBE.facing) return false;
    // From the front of it, not through its side.
    return -(dx * Math.sin(w.yaw) + dz * Math.cos(w.yaw)) / far > WARDROBE.facing;
  }

  /** A print left lying on Sok's desk, its corners lifted with damp. */
  private layPhoto(desk: TransformNode): Mesh {
    const scene = this.game.scene;
    const [width, height] = [0.126, 0.168];
    const print = CreateGround(
      "sok_doorway_photo",
      { width, height, subdivisionsX: 8, subdivisionsY: 10, updatable: true },
      scene,
    );
    const at = print.getVerticesData(VertexBuffer.PositionKind)!;
    for (let i = 0; i < at.length; i += 3) {
      const u = Math.abs(at[i]) / (width / 2);
      const v = at[i + 2] / (height / 2);
      at[i + 1] = 0.0035 * u ** 4 + (v > 0 ? 0.006 * (u * v) ** 3 : 0.002 * v ** 4);
    }
    const normals: number[] = [];
    VertexData.ComputeNormals(at, print.getIndices()!, normals);
    print.setVerticesData(VertexBuffer.PositionKind, at);
    print.setVerticesData(VertexBuffer.NormalKind, normals);
    const paper = new PBRMaterial("M_doorway_photo", scene);
    paper.albedoTexture = texture(scene, "doorway_photo_bc");
    paper.albedoColor = new Color3(0.62, 0.6, 0.56);
    paper.roughness = 0.62;
    paper.metallic = 0;
    paper.backFaceCulling = false;
    paper.maxSimultaneousLights = 8;
    print.material = paper;
    print.receiveShadows = true;
    print.parent = desk;
    // Beside the blotter and the palm-leaf books, its top away from whoever sits at the drawers.
    print.position.set(-0.465, 0.7665, 0.2);
    print.rotation.y = Math.PI - 0.14;
    return print;
  }

  /** One bare hanger among Kanha's clothes, where the white dress was. */
  private hangEmptyHanger(): void {
    const w = this.walker.wardrobes.find((item) => item.id === "H2");
    if (!w) return;
    const scene = this.game.scene;
    const root = new TransformNode("kanha_empty_hanger", scene);
    root.parent = w.root;
    const wood = new PBRMaterial("M_hanger_wood", scene);
    wood.albedoTexture = texture(scene, "prop_teak_aged_bc");
    wood.bumpTexture = texture(scene, "prop_teak_aged_n");
    wood.albedoColor = Color3.FromHexString("#e0c8a2").toLinearSpace();
    wood.roughness = 0.5;
    wood.metallic = 0;
    wood.maxSimultaneousLights = 8;
    const wire = new PBRMaterial("M_hanger_wire", scene);
    wire.albedoColor = Color3.FromHexString("#8d8272").toLinearSpace();
    wire.roughness = 0.42;
    wire.metallic = 0.85;
    wire.maxSimultaneousLights = 8;
    // A bent shoulder of teak, thick at the neck and thin at its ends.
    const bow = Array.from({ length: 25 }, (_, i) => {
      const u = i / 12 - 1;
      return new Vector3(u * 0.19, -0.07 * Math.abs(u) ** 1.7, 0.012 * u * u);
    });
    const shoulder = CreateTube(
      "kanha_hanger_wood",
      {
        path: bow,
        tessellation: 12,
        cap: Mesh.CAP_ALL,
        radiusFunction: (i) => 0.0125 - 0.0055 * Math.abs(i / 12 - 1) ** 1.4,
      },
      scene,
    );
    shoulder.scaling.y = 1.15;
    shoulder.material = wood;
    const hook = Array.from({ length: 22 }, (_, i) => {
      if (i < 5) return new Vector3(0, i * 0.011, 0);
      const a = -Math.PI / 2 + ((i - 5) / 16) * Math.PI * 1.35;
      return new Vector3(Math.cos(a) * 0.02, 0.064 + Math.sin(a) * 0.02, 0);
    });
    const wireMesh = CreateTube(
      "kanha_hanger_hook",
      { path: hook, radius: 0.0019, tessellation: 8, cap: Mesh.CAP_ALL },
      scene,
    );
    wireMesh.material = wire;
    for (const mesh of [shoulder, wireMesh]) {
      mesh.parent = root;
      mesh.isPickable = false;
      mesh.receiveShadows = true;
    }
    root.position.set(0.105, 1.74, -0.2);
    root.rotation.y = 0.5;
  }
}
