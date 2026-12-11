import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { limitLightToRange } from "@/render/renderSetup";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { language } from "@/data/strings";
import type { Game } from "@/core/Game";
import type { Area } from "@/core/areaLoader";
import type { VillageLights } from "../act1/VillageLights";
import type { VillageVoice } from "../audio/VillageVoice";
import { VILLAGE_DIALOGUE, villageSpeakerName, type VillageLineId } from "../data/villageDialogue";
import { RitualProgress, RITUAL_SECONDS } from "./RitualProgress";
import { RelicCraft } from "@/shared/RelicCraft";
import { CP6_FEET, RITUAL_BURNER } from "../data/ritual";
import { TENT_FLAME_MESH } from "../data/arrival";
import { FAILING_LAMPS } from "../data/desk";
import { coldGust } from "../audio/actTwoSounds";
import { matchStrike } from "../audio/vigilSounds";
import { ritualDrone } from "../audio/actThreeSounds";
import { spiritShriek } from "@/audio/sounds/spiritSounds";
import { rattlingBreath, seededRandom } from "@/audio/synth";
import { hallAt } from "../data/funeral";
import { studioBrandTextureUrl } from "../prologue/StudioKhmerLabels";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";

/** A3-07–08. The player keeps mouse look while movement and other interactions are gated. */
export class FinalRitual {
  readonly progress: RitualProgress;
  readonly burner;
  readonly spare;
  private readonly token;
  private readonly flame;
  private readonly shadow;
  private readonly fire: PointLight;
  private readonly sounds = new Map<string, StaticSound>();
  private finishing = -1;
  private midpoint = false;
  private relitFull = false;
  private readonly relightMeshes: AbstractMesh[];
  constructor(
    private readonly game: Game,
    area: Area,
    private readonly lights: VillageLights,
    private readonly save: () => Promise<unknown>,
    private readonly voice: VillageVoice | null = null,
  ) {
    this.progress = new RitualProgress(game.flags, game.inventory);
    const craft = new RelicCraft(game.scene);
    // Authored against the old tent's main burner (the rim at (0, 0.575, -3.55) in the
    // root's frame); set so the rim sits on the burner on the offering table under the
    // house (marker_main_burner, Nov 22, 2026).
    const burner = area.level.markers.get("main_burner");
    this.burner = craft.root(
      "ritual_burner",
      burner
        ? [burner.position.x, burner.position.y - 0.575, burner.position.z + 3.55]
        : hallAt([0, 0, 0]),
    );
    const pbrTex = (
      name: string,
      bcUrl: string,
      nId: VillageBrandId | null,
      albedoHex: string,
      roughness: number,
      metallic: number,
      bumpLevel = 1.0,
      clamp = false,
      doubleSided = false,
    ): PBRMaterial => {
      const m = new PBRMaterial(`M_ritual_${name}`, game.scene);
      const wrap = clamp ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
      const bc = new Texture(bcUrl, game.scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
      bc.wrapU = wrap;
      bc.wrapV = wrap;
      bc.anisotropicFilteringLevel = 4;
      m.albedoTexture = bc;
      if (nId) {
        const nt = new Texture(
          villageBrandTextureUrl(nId),
          game.scene,
          false,
          true,
          Texture.TRILINEAR_SAMPLINGMODE,
        );
        nt.wrapU = wrap;
        nt.wrapV = wrap;
        nt.level = bumpLevel;
        m.bumpTexture = nt;
      }
      m.albedoColor = Color3.FromHexString(albedoHex).toLinearSpace();
      m.roughness = roughness;
      m.metallic = metallic;
      m.maxSimultaneousLights = 8;
      if (doubleSided) {
        m.backFaceCulling = false;
        m.twoSidedLighting = true;
      }
      return m;
    };

    const brass = pbrTex(
      "brass",
      villageBrandTextureUrl("prop_antique_brass_bc"),
      "prop_antique_brass_n",
      "#d2b87e",
      0.38,
      0.84,
      1.1,
    );
    const tokenFace = pbrTex(
      "khmer_token_face",
      villageBrandTextureUrl("khmer_bronze_token_bc"),
      "khmer_bronze_token_n",
      "#e8dec4",
      0.34,
      0.86,
      1.75,
      true,
      true,
    );
    tokenFace.clearCoat.isEnabled = true;
    tokenFace.clearCoat.intensity = 0.16;
    tokenFace.clearCoat.roughness = 0.24;

    // A cast-bronze dish for the seal, seated in the mouth of the incense bowl. (It was a hoop
    // made for the old tent's wide burner, and hung in the air round this small one.)
    const dish = CreateLathe(
      "ritual_burner_dish",
      {
        shape: [
          [0, -0.03],
          [0.036, -0.03],
          [0.04, -0.016],
          [0.074, -0.006],
          [0.083, 0.004],
          [0.0865, 0.006],
          [0.0855, 0.0095],
          [0.08, 0.0085],
          [0.07, -0.001],
          [0.058, -0.0045],
          [0, -0.0045],
        ].map(([r, y]) => new Vector3(r, y, 0)),
        tessellation: 40,
        closed: true,
      },
      game.scene,
    );
    craft.finish(dish, this.burner, [0, 0.587, -3.55], brass);

    // Sculpted Angkorian cast-bronze Khmer seal token seated inside the ritual burner
    this.token = craft.root("ritual_token", [0, 0.587, -3.55], this.burner);
    const tokenRim = CreateLathe(
      "ritual_token_cast_disc",
      {
        shape: [
          new Vector3(0, -0.0045, 0),
          new Vector3(0.052, -0.0045, 0),
          new Vector3(0.056, -0.002, 0),
          new Vector3(0.0565, 0.002, 0),
          new Vector3(0.053, 0.0052, 0),
          new Vector3(0.049, 0.0054, 0),
          new Vector3(0.047, 0.0036, 0),
          new Vector3(0, 0.0036, 0),
        ],
        tessellation: 44,
        closed: true,
      },
      game.scene,
    );
    craft.finish(tokenRim, this.token, [0, 0, 0], brass);
    const tokenSealDisc = CreateDisc(
      "ritual_token_relief_face",
      { radius: 0.052, tessellation: 44, sideOrientation: Mesh.DOUBLESIDE },
      game.scene,
    );
    tokenSealDisc.rotation.x = Math.PI / 2;
    craft.finish(tokenSealDisc, this.token, [0, 0.0052, 0], tokenFace);
    craft.cylinder(this.token, "ritual_token_lug", 0.016, 0.008, [0, 0, -0.058], brass);
    craft.ring(this.token, "ritual_token_eye", 0.016, 0.0032, [0, 0.002, -0.065], brass);

    // Sculpted teardrop ritual flame (replaces smooth orange ellipsoid)
    const ember = craft.mat("ritual_ember", "#f2a34b", 0.2);
    ember.emissiveColor.set(1, 0.28, 0.03);
    const flameMesh = CreateLathe(
      "ritual_flame",
      {
        shape: [
          new Vector3(0, 0, 0),
          new Vector3(0.024, 0.018, 0),
          new Vector3(0.034, 0.048, 0),
          new Vector3(0.025, 0.095, 0),
          new Vector3(0.012, 0.14, 0),
          new Vector3(0.003, 0.17, 0),
          new Vector3(0, 0.185, 0),
        ],
        tessellation: 14,
        closed: true,
      },
      game.scene,
    );
    this.flame = craft.finish(flameMesh, this.burner, [0, 0.59, -3.55], ember);

    // Real-branded spare vintage Elephant Safety Matches box wrapped in crimson ritual cord
    this.spare = craft.root("ritual_spare", [0, 0, 0]);
    const altar = area.level.interactables.find((m) => m.name === "interact_incense_bundle");
    const at = altar?.position ?? new Vector3(-0.45, 3.62, -21.55);
    const matchBoxNode = craft.root(
      "ritual_spare_matchbox_root",
      [at.x + 0.15, at.y + 0.022, at.z],
      this.spare,
    );
    const matchBody = pbrTex(
      "spare_match_body",
      villageBrandTextureUrl("aged_cotton_linen_bc"),
      "paper_fiber_n",
      "#b8aa8a",
      0.9,
      0,
      0.7,
    );
    const matchArt = pbrTex(
      "spare_match_art",
      studioBrandTextureUrl("matchbox_label"),
      "paper_fiber_n",
      "#786e5c",
      0.9,
      0,
      0.65,
      true,
    );
    const striker = pbrTex(
      "spare_match_striker",
      villageBrandTextureUrl("prop_dark_iron_bc"),
      "prop_dark_iron_n",
      "#6e3c2c",
      0.96,
      0,
      1.3,
    );
    const trayWood = pbrTex(
      "spare_match_tray",
      villageBrandTextureUrl("bamboo_culm_bc"),
      "bamboo_culm_n",
      "#c8b48c",
      0.88,
      0,
      0.85,
    );
    const cordRed = pbrTex(
      "spare_match_cord",
      villageBrandTextureUrl("aged_cotton_linen_bc"),
      "aged_cotton_linen_n",
      "#480806",
      0.96,
      0,
      1.15,
    );
    craft.box(matchBoxNode, "ritual_spare_match", [0.095, 0.025, 0.065], [0, 0, 0], matchBody);
    craft.box(
      matchBoxNode,
      "ritual_spare_art_top",
      [0.091, 0.0012, 0.061],
      [0, 0.0128, 0],
      matchArt,
    );
    for (const sz of [-0.0328, 0.0328]) {
      craft.box(matchBoxNode, "ritual_spare_striker", [0.088, 0.018, 0.0012], [0, 0, sz], striker);
    }
    craft.box(matchBoxNode, "ritual_spare_drawer", [0.094, 0.021, 0.06], [0.01, 0, 0], trayWood);
    for (const mx of [-0.0025, 0, 0.0025]) {
      craft.tube(
        matchBoxNode,
        "ritual_spare_thread",
        [
          [mx, -0.013, -0.0335],
          [mx, 0.0138, -0.0335],
          [mx, 0.0138, 0.0335],
          [mx, -0.013, 0.0335],
          [mx, -0.013, -0.0335],
        ],
        0.0007,
        cordRed,
      );
    }
    // Towering shrouded Cambodian spirit apparition behind the coffin (replaces 2 flat spheres!)
    const shade = pbrTex(
      "ritual_apparition_cloth",
      villageBrandTextureUrl("aged_cotton_linen_bc"),
      "aged_cotton_linen_n",
      "#121316",
      0.94,
      0.0,
      1.3,
      false,
      true,
    );
    shade.alpha = 0.84;
    shade.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    const hairShade = craft.mat("ritual_apparition_hair", "#060608", 0.92);
    hairShade.alpha = 0.9;
    hairShade.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;

    this.shadow = craft.root("ritual_shadow_on_tent", hallAt([0, 0, -6.32]));
    const shroud = CreateLathe(
      "ritual_shadow_robe",
      {
        shape: [
          new Vector3(0.42, 0.0, 0),
          new Vector3(0.36, 0.38, 0),
          new Vector3(0.28, 0.85, 0),
          new Vector3(0.24, 1.32, 0),
          new Vector3(0.27, 1.56, 0),
          new Vector3(0.16, 1.66, 0),
          new Vector3(0.07, 1.72, 0),
        ],
        tessellation: 24,
        sideOrientation: Mesh.DOUBLESIDE,
      },
      game.scene,
    );
    shroud.scaling.set(1.0, 1.0, 0.42);
    craft.finish(shroud, this.shadow, [0, 0.04, 0], shade);
    // Bowed shrouded head & neck
    const head = craft.sphere(
      this.shadow,
      "ritual_shadow_head",
      [0.21, 0.28, 0.22],
      [0, 1.88, 0.05],
      shade,
    );
    head.rotation.x = 0.22;
    // Streaming dark hair locks cascading over shoulders & face
    for (let i = 0; i < 9; i++) {
      const a = -1.2 + (i / 8) * 2.4;
      const sx = Math.sin(a) * 0.13;
      const sz = Math.cos(a) * 0.08 + 0.03;
      craft.tube(
        this.shadow,
        `ritual_shadow_hair_${i}`,
        [
          [sx * 0.65, 2.0, sz],
          [sx * 1.15, 1.74, sz + 0.04],
          [sx * 1.35 + Math.sin(i * 1.7) * 0.04, 1.36, sz + 0.02],
          [sx * 1.45, 0.98 + (i % 3) * 0.09, sz - 0.02],
        ],
        0.022,
        hairShade,
      );
    }
    // Draped skeletal arms reaching slowly upward behind the burning seal
    for (const side of [-1, 1]) {
      craft.tube(
        this.shadow,
        `ritual_shadow_arm_${side}`,
        [
          [side * 0.24, 1.52, 0.0],
          [side * 0.36, 1.24, 0.12],
          [side * 0.3, 1.44, 0.34],
          [side * 0.22, 1.62, 0.48],
        ],
        0.042,
        shade,
      );
    }
    this.fire = new PointLight(
      "ritual_fire",
      burner ? burner.position.add(new Vector3(0, 0.05, 0)) : RITUAL_BURNER.clone(),
      game.scene,
    );
    this.fire.diffuse.set(1, 0.35, 0.06);
    this.fire.range = 3;
    this.fire.renderPriority = 9;
    for (const mesh of this.shadow.getChildMeshes()) mesh.isPickable = false;
    this.fire.intensity = 0;
    game.interaction.add("interact_ritual_burner", [
      ...this.burner.getChildMeshes(),
      ...area.container.meshes.filter((mesh) => /^main_burner/.test(mesh.name)),
    ]);
    game.interaction.add("interact_ritual_spare", this.spare);
    game.bus.on("interact:use", ({ id }) => this.use(id));
    game.bus.on("interact:focus", ({ id }) => {
      if (!this.progress.ready || this.progress.broken || this.progress.active) return;
      if (id === "interact_ritual_burner")
        game.hints.show(this.progress.placed ? "hint.ritualLight" : "hint.ritualPlace", 4);
      if (id === "interact_ritual_spare") game.hints.show("hint.ritualSpare", 4);
    });
    this.relightMeshes = area.container.meshes.filter(
      (mesh) =>
        TENT_FLAME_MESH.test(mesh.name) || FAILING_LAMPS.some((lamp) => lamp.mesh.test(mesh.name)),
    );
    this.apply();
    if (this.progress.broken) {
      this.relight(1);
      this.relitFull = true;
    }
  }
  private get handsFree(): boolean {
    const g = this.game;
    return (
      !g.cutscene &&
      !g.threatActive &&
      !g.hiding &&
      !g.inspecting &&
      !g.satchel.isOpen &&
      !g.sketchbook?.isOpen &&
      !g.sketchbook?.isBusy
    );
  }
  private use(id: string): void {
    const g = this.game,
      p = this.progress;
    if (!this.handsFree || p.broken) return;
    if (!p.ready) {
      if (id === "interact_ritual_burner" && g.inventory.has("bronze_token"))
        g.hints.show("note.ritualNeedsRest", 6);
      return;
    }
    if (id === "interact_ritual_spare") {
      if (p.spare()) {
        this.apply();
        void this.save();
        g.hints.show("note.ritualSpareTaken", 5);
      }
      return;
    }
    if (id !== "interact_ritual_burner" || Vector3.Distance(g.player.feet, CP6_FEET) > 1.8) return;
    if (!p.placed) {
      if (!p.place()) return;
      g.bus.emit("sequence:end", { id: "A3-06" });
      this.apply();
      void this.save();
      g.hints.show("hint.ritualLight", 7);
      return;
    }
    if (!g.inventory.has("blessed_matches")) {
      g.hints.show("note.ritualNoMatches", 8);
      return;
    }
    // Start facing the burner. The 100-degree limit is measured horizontally toward it.
    if (Math.abs(this.angle()) > 0.5 || !p.start()) return;
    g.stopInspecting();
    g.gated.holdStill = true;
    g.threatActive = true;
    this.midpoint = false;
    g.hands?.animate("strike");
    this.sounds.get("match")?.play();
    this.sounds.get("breath")?.play();
    this.sounds.get("mantra")?.play();
    g.bus.emit("sequence:start", { id: "A3-07" });
    this.say("E1-A3-07-1");
    // Persist the cost before any success or failure, even if the browser closes mid-hold.
    this.apply();
    void this.save();
  }
  private angle(): number {
    const eye = this.game.camera.globalPosition;
    const target = RITUAL_BURNER.subtract(eye);
    const forward = this.game.camera.getForwardRay().direction;
    return Math.atan2(
      forward.x * target.z - forward.z * target.x,
      forward.x * target.x + forward.z * target.z,
    );
  }
  update(dt: number): void {
    const g = this.game,
      p = this.progress;
    if (p.active) {
      // UnderHouseHunt also owns threatActive outside its area; reassert our gate each frame.
      g.threatActive = true;
      const paused = g.cutscene || document.hidden || !g.input.pointerLocked;
      const result = p.update(dt, this.angle(), paused);
      if (!this.midpoint && p.elapsed >= RITUAL_SECONDS / 2) {
        this.midpoint = true;
        // Intimate HRTF whisper directly behind Sora's ear during the ritual hold.
        const eye = g.camera.globalPosition;
        const forward = g.camera.getForwardRay().direction;
        const flatLen = Math.hypot(forward.x, forward.z) || 1;
        const behind = new Vector3(
          eye.x - (forward.x / flatLen) * 0.72,
          eye.y - 0.04,
          eye.z - (forward.z / flatLen) * 0.72,
        );
        this.say("E1-A3-07-2", behind);
      }
      this.shadow.scaling.setAll(0.65 + (p.elapsed / RITUAL_SECONDS) * 0.8);
      g.hints.show("hint.ritualHold", 1);
      if (result) {
        this.sounds.get("breath")?.stop();
        this.sounds.get("mantra")?.stop();
        this.voice?.stop(result === "failed");
        g.gated.holdStill = false;
        g.threatActive = false;
        g.bus.emit("sequence:end", { id: "A3-07" });
        if (result === "failed")
          g.hints.show(
            g.inventory.has("blessed_matches") ? "note.ritualFailed" : "note.ritualNoMatches",
            8,
          );
        else {
          this.finishing = 0;
          this.sounds.get("wind")?.play();
          this.sounds.get("screech")?.play();
          g.bus.emit("sequence:start", { id: "A3-08" });
        }
        void this.save();
      }
    }
    if (this.finishing >= 0) {
      this.finishing += dt;
      this.relight(Math.min(1, this.finishing / 8));
      if (this.finishing >= 8) {
        this.finishing = -1;
        this.relitFull = true;
        g.hints.show("note.sealBroken", 10);
        g.bus.emit("sequence:end", { id: "A3-08" });
      }
    } else if (p.broken && !this.relitFull) {
      this.relight(1);
      this.relitFull = true;
    }
    this.apply();
  }
  private apply(): void {
    const p = this.progress;
    this.burner.setEnabled(p.ready && !p.broken);
    this.token.setEnabled(p.placed && !p.broken);
    this.flame.setEnabled(p.active);
    this.shadow.setEnabled(p.active);
    this.spare.setEnabled(
      p.placed && !p.broken && !p.active && !this.game.inventory.has("blessed_matches"),
    );
    this.fire.intensity = p.active ? 2 + Math.sin(p.elapsed * 17) * 0.2 : 0;
  }
  private relight(amount: number): void {
    this.lights.hangingLevel = 1;
    this.lights.tentLevel = 1;
    this.lights.flames.forEach((light, i, all) => {
      this.lights.practicalLevels.set(
        light.name,
        Math.max(0, Math.min(1, amount * all.length - i)),
      );
    });
    for (const mesh of this.relightMeshes) {
      mesh.setEnabled(true);
      mesh.visibility = amount;
    }
  }
  async makeSounds(): Promise<void> {
    const a = this.game.audio;
    if (!a) return;
    const rate = a.context.sampleRate;
    const yieldSlice = () => new Promise<void>((r) => setTimeout(r, 0));
    // Wordless timing stand-in: no invented ceremonial text. Episode 1 plays no chant.
    const specs: readonly [string, () => Float32Array, Vector3, boolean][] = [
      ["match", () => matchStrike(rate, seededRandom(1912)), RITUAL_BURNER, false],
      ["mantra", () => ritualDrone(rate, seededRandom(1913)), RITUAL_BURNER, true],
      [
        "breath",
        () => rattlingBreath(rate, seededRandom(1910)),
        CP6_FEET.add(new Vector3(0, 1.55, 0.6)),
        true,
      ],
      [
        "screech",
        () => spiritShriek(rate, seededRandom(1914)),
        CP6_FEET.add(new Vector3(0, 1.55, 1)),
        false,
      ],
      ["wind", () => coldGust(rate, seededRandom(1911)), RITUAL_BURNER, false],
    ];
    for (const [id, make, at, loop] of specs) {
      await yieldSlice();
      if (this.game.scene.isDisposed) return;
      this.sounds.set(
        id,
        await a.spatialSound(`ritual_${id}`, a.buffer(make(), rate), "threat", at, {
          loop,
          minDistance: 1,
          volume: 0.65,
        }),
      );
    }
  }

  /**
   * The fire lights only what the burner's 3 m reaches: lit everywhere, the dark fire took a
   * light slot from every mesh in the village and the candles and shop lights lost theirs
   * (December 2026). Call once the village's meshes are built and batched (ActOne.load);
   * the ritual's own props move, so they join by name.
   */
  scopeLight(): void {
    limitLightToRange(this.fire, this.game.scene.meshes, [
      ...this.burner.getChildMeshes(),
      ...this.spare.getChildMeshes(),
      ...this.shadow.getChildMeshes(),
    ]);
  }

  private say(id: VillageLineId, position?: Vector3): void {
    if (this.voice) {
      void this.voice.say(id, position ? { position, volume: 1.08 } : undefined);
      return;
    }
    const line = VILLAGE_DIALOGUE[id];
    const speaker = villageSpeakerName(line.speaker, language);
    const text = language === "km" ? line.km : line.text;
    void this.game.subtitles.say(speaker, text, line.seconds);
  }
}
