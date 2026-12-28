import { Constants } from "@babylonjs/core/Engines/constants";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { CreatePolyhedron } from "@babylonjs/core/Meshes/Builders/polyhedronBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import { limitLightToRange } from "@/render/renderSetup";
import type { StaticSound } from "@babylonjs/core/AudioV2/abstractAudio/staticSound";
import { language } from "@/data/strings";
import type { Game } from "@/core/Game";
import type { Area } from "@/core/areaLoader";
import type { VillageLights } from "../act1/VillageLights";
import type { VillageVoice } from "../audio/VillageVoice";
import { ep1AudioUrls } from "../audio/VillageAudio";
import { VILLAGE_DIALOGUE, villageSpeakerName, type VillageLineId } from "../data/villageDialogue";
import { RitualProgress } from "./RitualProgress";
import { RitualShadow } from "./RitualShadow";
import { RelicCraft } from "@/shared/RelicCraft";
import { OLD_SHRINE } from "../data/oldForest";
import { forestHeight } from "../data/oldForestPath";
import {
  COFFIN_BURNER,
  COFFIN_FEET,
  CP6_LOCAL,
  RITUAL_BURNER_LOCAL,
  RITUAL_SPARE_LOCAL,
  shrineBackOffset,
  shrineWorld,
} from "../data/ritual";
import { TENT_FLAME_MESH } from "../data/arrival";
import { FAILING_LAMPS } from "../data/desk";
import { coldGust } from "../audio/actTwoSounds";
import { matchStrike } from "../audio/vigilSounds";
import { neakTaShadowLoom, ritualDrone } from "../audio/actThreeSounds";
import { spiritShriek } from "@/audio/sounds/spiritSounds";
import { seededRandom } from "@/audio/synth";
import type { NeakTa } from "../entities/NeakTa";
import { studioBrandTextureUrl } from "../prologue/StudioKhmerLabels";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";

interface FlameTongue {
  mesh: Mesh;
  mat: StandardMaterial;
  baseY: number;
  baseScaleX: number;
  baseScaleY: number;
  baseRotY: number;
  phase: number;
  speed: number;
  lean: number;
}

/** A3-07–08. The player keeps mouse look while movement and other interactions are gated. */
export class FinalRitual {
  readonly progress: RitualProgress;
  readonly coffinBurner: TransformNode;
  readonly burner: TransformNode;
  readonly spare: TransformNode;
  private readonly plinth: TransformNode;
  private readonly spareStone: TransformNode;
  private readonly burnerAt: Vector3;
  private readonly kneelAt: Vector3;
  private readonly spareAt: Vector3;
  private readonly token: TransformNode;
  private readonly tokenFaceMat: PBRMaterial;
  private readonly tokenRimMat: PBRMaterial;
  private readonly emberBedMat: PBRMaterial;
  private readonly flameRoot: TransformNode;
  private readonly tongues: FlameTongue[] = [];
  private readonly sparks: ParticleSystem;
  private readonly smoke: ParticleSystem;
  private readonly coffinSmoke: ParticleSystem;
  private readonly shadow: RitualShadow;
  private readonly fire: PointLight;
  private readonly sounds = new Map<string, StaticSound>();
  private finishing = -1;
  private midpoint = false;
  private shadowDreadCue = false;
  private shadowStep1 = false;
  private shadowStep2 = false;
  private relitFull = false;
  private particlesRunning = false;
  private readonly relightMeshes: AbstractMesh[];

  constructor(
    private readonly game: Game,
    area: Area,
    private readonly lights: VillageLights,
    private readonly save: () => Promise<unknown>,
    neakTa: NeakTa,
    private readonly voice: VillageVoice | null = null,
    groundAt: (x: number, z: number) => number = forestHeight,
  ) {
    this.progress = new RitualProgress(game.flags, game.inventory);
    const craft = new RelicCraft(game.scene);

    const plinthBase = shrineWorld(RITUAL_BURNER_LOCAL.x, 0, RITUAL_BURNER_LOCAL.z, groundAt);
    this.burnerAt = shrineWorld(
      RITUAL_BURNER_LOCAL.x,
      RITUAL_BURNER_LOCAL.y,
      RITUAL_BURNER_LOCAL.z,
      groundAt,
    );
    this.kneelAt = shrineWorld(CP6_LOCAL.x, 0, CP6_LOCAL.z, groundAt);
    const spareBase = shrineWorld(RITUAL_SPARE_LOCAL.x, 0, RITUAL_SPARE_LOCAL.z, groundAt);
    this.spareAt = shrineWorld(
      RITUAL_SPARE_LOCAL.x,
      RITUAL_SPARE_LOCAL.y,
      RITUAL_SPARE_LOCAL.z,
      groundAt,
    );

    // 0a. Weathered laterite stone offering hearth before the old forest shrine doors
    this.plinth = craft.root("ritual_shrine_plinth", [plinthBase.x, plinthBase.y, plinthBase.z]);
    this.plinth.rotation.y = OLD_SHRINE.yaw;
    // 0b. Cast-bronze ritual brazier seated atop the forest shrine stone hearth (`this.burnerAt`)
    this.burner = craft.root("ritual_burner", [this.burnerAt.x, this.burnerAt.y, this.burnerAt.z]);
    this.burner.rotation.y = OLD_SHRINE.yaw;
    // 0c. Funeral table bronze offering bowl (`COFFIN_BURNER`) where the house fire refuses the seal.
    // Measure actual cloth/table surface so the brazier always sits cleanly proud of the altar cloth.
    const clothMesh =
      game.scene.getMeshByName("vreal_fu_table_cloth") ?? game.scene.getMeshByName("fu_table_top");
    let coffinBurnerY = COFFIN_BURNER.y;
    if (clothMesh) {
      clothMesh.computeWorldMatrix(true);
      const clothTop = clothMesh.getBoundingInfo().boundingBox.maximumWorld.y;
      if (Number.isFinite(clothTop) && clothTop > 0.4 && clothTop < 0.85) {
        coffinBurnerY = Math.max(coffinBurnerY, clothTop + 0.004);
      }
    }
    this.coffinBurner = craft.root("ritual_coffin_burner", [
      COFFIN_BURNER.x,
      coffinBurnerY,
      COFFIN_BURNER.z,
    ]);
    this.coffinBurner.scaling.setAll(1.38);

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
      bc.anisotropicFilteringLevel = 8;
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
      "#b9985a",
      0.42,
      0.86,
      1.25,
    );
    this.tokenRimMat = pbrTex(
      "token_rim_brass",
      villageBrandTextureUrl("prop_antique_brass_bc"),
      "prop_antique_brass_n",
      "#c9ab6c",
      0.36,
      0.86,
      1.2,
    );
    this.tokenFaceMat = pbrTex(
      "khmer_token_face",
      villageBrandTextureUrl("khmer_bronze_token_bc"),
      "khmer_bronze_token_n",
      "#e8dec4",
      0.34,
      0.86,
      1.85,
      true,
      true,
    );
    this.tokenFaceMat.clearCoat.isEnabled = true;
    this.tokenFaceMat.clearCoat.intensity = 0.16;
    this.tokenFaceMat.clearCoat.roughness = 0.24;

    const laterite = pbrTex(
      "shrine_laterite",
      villageBrandTextureUrl("prop_laterite_rock_bc"),
      "prop_laterite_rock_n",
      "#6f6257",
      0.92,
      0.03,
      1.35,
    );
    // Stepped Khmer laterite hearth plinth (total height = 0.50 m, top flush with burner base)
    craft.box(this.plinth, "ritual_plinth_base", [0.38, 0.08, 0.38], [0, 0.04, 0], laterite);
    craft.box(this.plinth, "ritual_plinth_shaft", [0.25, 0.34, 0.25], [0, 0.25, 0], laterite);
    craft.box(this.plinth, "ritual_plinth_cap", [0.34, 0.08, 0.34], [0, 0.46, 0], laterite);

    // Low laterite offering stone beside the nine-candle altar for the spare blessed matchbox
    this.spareStone = craft.root("ritual_spare_stone", [spareBase.x, spareBase.y, spareBase.z]);
    this.spareStone.rotation.y = OLD_SHRINE.yaw - 0.35;
    craft.box(
      this.spareStone,
      "ritual_spare_stone_base",
      [0.28, 0.3, 0.24],
      [0, 0.15, 0],
      laterite,
    );

    // 1. Cast-bronze pedestal offering brazier (`ritual_burner_dish`) resting flush at y = 0
    const dishShape = [
      [0, 0.0],
      [0.052, 0.0],
      [0.056, 0.004],
      [0.048, 0.01],
      [0.045, 0.016],
      [0.076, 0.024],
      [0.094, 0.035],
      [0.102, 0.042],
      [0.104, 0.045],
      [0.098, 0.046],
      [0.088, 0.036],
      [0.068, 0.025],
      [0, 0.022],
    ].map(([r, y]) => new Vector3(r, y, 0));
    const dish = CreateLathe(
      "ritual_burner_dish",
      { shape: dishShape, tessellation: 44, closed: true },
      game.scene,
    );
    craft.finish(dish, this.burner, [0, 0, 0], brass);

    // Matching cast-bronze bowl on the funeral offering table (cold hearth that refuses the seal)
    const coffinDish = CreateLathe(
      "ritual_coffin_burner_dish",
      { shape: dishShape, tessellation: 36, closed: true },
      game.scene,
    );
    craft.finish(coffinDish, this.coffinBurner, [0, 0, 0], brass);

    // Three cast-bronze lotus feet hugging each pedestal base
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * Math.PI * 2 + 0.4;
      craft.sphere(
        this.burner,
        `ritual_dish_foot_${i}`,
        [0.014, 0.009, 0.014],
        [Math.cos(a) * 0.048, 0.0045, Math.sin(a) * 0.048],
        brass,
      );
      craft.sphere(
        this.coffinBurner,
        `ritual_coffin_dish_foot_${i}`,
        [0.014, 0.009, 0.014],
        [Math.cos(a) * 0.048, 0.0045, Math.sin(a) * 0.048],
        brass,
      );
    }

    // 2. Cracked charcoal ash & ember bed inside the bronze plate (glows orange-crimson when lit)
    this.emberBedMat = new PBRMaterial("M_ritual_charcoal_bed", game.scene);
    const emberTex = makeCharcoalEmberTexture(game.scene);
    this.emberBedMat.albedoTexture = emberTex.albedo;
    this.emberBedMat.emissiveTexture = emberTex.emissive;
    this.emberBedMat.albedoColor = Color3.FromHexString("#3a3532").toLinearSpace();
    this.emberBedMat.emissiveColor = Color3.FromHexString("#ff4808").toLinearSpace();
    this.emberBedMat.emissiveIntensity = 0;
    this.emberBedMat.roughness = 0.96;
    this.emberBedMat.metallic = 0.04;
    this.emberBedMat.maxSimultaneousLights = 8;

    const coldAshMat = new PBRMaterial("M_ritual_cold_ash", game.scene);
    coldAshMat.albedoTexture = emberTex.albedo;
    coldAshMat.albedoColor = Color3.FromHexString("#353230").toLinearSpace();
    coldAshMat.roughness = 0.97;
    coldAshMat.metallic = 0.02;
    coldAshMat.maxSimultaneousLights = 8;

    const ashBed = CreateDisc(
      "ritual_charcoal_bed",
      { radius: 0.082, tessellation: 32, sideOrientation: Mesh.DOUBLESIDE },
      game.scene,
    );
    ashBed.rotation.x = Math.PI / 2;
    craft.finish(ashBed, this.burner, [0, 0.0245, 0], this.emberBedMat);

    const coffinAsh = CreateDisc(
      "ritual_coffin_charcoal_bed",
      { radius: 0.082, tessellation: 24, sideOrientation: Mesh.DOUBLESIDE },
      game.scene,
    );
    coffinAsh.rotation.x = Math.PI / 2;
    craft.finish(coffinAsh, this.coffinBurner, [0, 0.0245, 0], coldAshMat);

    // Invisible pickup assist volume so the bronze offering bowl is effortless to focus from any side
    const coffinHit = craft.box(
      this.coffinBurner,
      "ritual_coffin_burner_pickup",
      [0.28, 0.18, 0.28],
      [0, 0.08, 0],
      coldAshMat,
    );
    coffinHit.visibility = 0;

    // Irregular faceted charcoal chunks arranged naturally around the bed rim
    const rng = seededRandom(1932);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + (rng() - 0.5) * 0.35;
      const r = 0.046 + rng() * 0.028;
      const chunk = CreatePolyhedron(
        `ritual_charcoal_chunk_${i}`,
        { type: 1, size: 0.009 + rng() * 0.006 },
        game.scene,
      );
      chunk.scaling.set(1.25, 0.55 + rng() * 0.3, 0.9 + rng() * 0.4);
      chunk.rotation.set(rng() * 3, rng() * 6, rng() * 3);
      craft.finish(
        chunk,
        this.burner,
        [Math.cos(a) * r, 0.025 + rng() * 0.003, Math.sin(a) * r],
        this.emberBedMat,
      );
    }

    // 3. Sculpted Angkorian cast-bronze Khmer seal token seated atop the charcoal (no rope!)
    this.token = craft.root("ritual_token", [0, 0.032, 0], this.burner);
    this.token.rotation.set(0.055, 0.28, -0.04);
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
    craft.finish(tokenRim, this.token, [0, 0, 0], this.tokenRimMat);
    const tokenSealDisc = CreateDisc(
      "ritual_token_relief_face",
      { radius: 0.052, tessellation: 44, sideOrientation: Mesh.DOUBLESIDE },
      game.scene,
    );
    tokenSealDisc.rotation.x = Math.PI / 2;
    craft.finish(tokenSealDisc, this.token, [0, 0.0052, 0], this.tokenFaceMat);
    craft.cylinder(this.token, "ritual_token_lug", 0.016, 0.008, [0, 0, -0.058], this.tokenRimMat);
    craft.ring(this.token, "ritual_token_eye", 0.016, 0.0032, [0, 0.002, -0.065], this.tokenRimMat);

    // 4. Realistic multi-layered animated volumetric fire tongues (replaces cartoon yellow cone!)
    this.flameRoot = craft.root("ritual_flame_root", [0, 0.032, 0], this.burner);
    const flameTexA = makeFlameTongueTexture(game.scene, 1);
    const flameTexB = makeFlameTongueTexture(game.scene, 2);
    const tongueSpecs: readonly [number, number, number, number, number, number, number, number][] =
      [
        // [x, z, rotY, width, height, phase, speed, texIdx]
        [0.0, 0.0, 0.18, 0.105, 0.19, 0.0, 9.8, 1],
        [0.0, 0.0, 1.72, 0.098, 0.175, 1.7, 11.4, 2],
        [0.024, 0.016, 0.85, 0.078, 0.145, 2.9, 13.1, 2],
        [-0.026, 0.012, 2.38, 0.08, 0.15, 4.2, 12.2, 1],
        [0.012, -0.025, 1.24, 0.074, 0.135, 5.1, 14.3, 1],
        [-0.014, -0.022, 2.86, 0.072, 0.128, 3.6, 13.7, 2],
      ];
    tongueSpecs.forEach(([tx, tz, rotY, w, h, phase, speed, texIdx], i) => {
      const mat = new StandardMaterial(`M_ritual_flame_tongue_${i}`, game.scene);
      const tex = texIdx === 1 ? flameTexA : flameTexB;
      mat.diffuseTexture = tex;
      mat.emissiveTexture = tex;
      mat.opacityTexture = tex;
      mat.emissiveColor = new Color3(1.0, 0.92, 0.78);
      mat.diffuseColor = Color3.Black();
      mat.specularColor = Color3.Black();
      mat.disableLighting = true;
      mat.backFaceCulling = false;
      mat.disableDepthWrite = true;
      mat.alphaMode = Constants.ALPHA_ADD;
      mat.alpha = i < 2 ? 0.96 : 0.78;
      const card = CreatePlane(
        `ritual_flame_tongue_${i}`,
        { width: w, height: h, sideOrientation: Mesh.DOUBLESIDE },
        game.scene,
      );
      card.parent = this.flameRoot;
      card.position.set(tx, h * 0.45, tz);
      card.rotation.y = rotY;
      card.material = mat;
      card.isPickable = false;
      this.tongues.push({
        mesh: card,
        mat,
        baseY: h * 0.45,
        baseScaleX: 1,
        baseScaleY: 1,
        baseRotY: rotY,
        phase,
        speed,
        lean: i % 2 === 0 ? 1 : -1,
      });
    });

    // 5. Rising incandescent ember sparks + curling heat smoke particle systems
    const sparkTex = makeSoftParticleTexture(game.scene, "T_ritual_spark", true);
    const smokeTex = makeSoftParticleTexture(game.scene, "T_ritual_smoke", false);

    this.sparks = new ParticleSystem("ritual_ember_sparks", 85, game.scene);
    this.sparks.particleTexture = sparkTex;
    this.sparks.emitter = this.burnerAt.add(new Vector3(0, 0.048, 0));
    this.sparks.minEmitBox = new Vector3(-0.045, 0, -0.045);
    this.sparks.maxEmitBox = new Vector3(0.045, 0.015, 0.045);
    this.sparks.color1 = new Color4(1.0, 0.88, 0.45, 1.0);
    this.sparks.color2 = new Color4(1.0, 0.45, 0.08, 0.95);
    this.sparks.colorDead = new Color4(0.55, 0.08, 0.01, 0.0);
    this.sparks.minSize = 0.004;
    this.sparks.maxSize = 0.011;
    this.sparks.minLifeTime = 0.45;
    this.sparks.maxLifeTime = 1.15;
    this.sparks.emitRate = 42;
    this.sparks.blendMode = ParticleSystem.BLENDMODE_ADD;
    this.sparks.gravity = new Vector3(0.03, 0.14, -0.02);
    this.sparks.direction1 = new Vector3(-0.08, 0.24, -0.08);
    this.sparks.direction2 = new Vector3(0.08, 0.48, 0.08);
    this.sparks.minEmitPower = 0.45;
    this.sparks.maxEmitPower = 0.9;
    this.sparks.updateSpeed = 0.018;

    this.smoke = new ParticleSystem("ritual_fire_smoke", 44, game.scene);
    this.smoke.particleTexture = smokeTex;
    this.smoke.emitter = this.burnerAt.add(new Vector3(0, 0.13, 0));
    this.smoke.minEmitBox = new Vector3(-0.035, 0, -0.035);
    this.smoke.maxEmitBox = new Vector3(0.035, 0.02, 0.035);
    this.smoke.color1 = new Color4(0.26, 0.2, 0.16, 0.22);
    this.smoke.color2 = new Color4(0.16, 0.14, 0.13, 0.16);
    this.smoke.colorDead = new Color4(0.08, 0.07, 0.07, 0.0);
    this.smoke.minSize = 0.055;
    this.smoke.maxSize = 0.19;
    this.smoke.minLifeTime = 0.9;
    this.smoke.maxLifeTime = 1.9;
    this.smoke.emitRate = 18;
    this.smoke.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    this.smoke.gravity = new Vector3(0.02, 0.08, -0.03);
    this.smoke.direction1 = new Vector3(-0.06, 0.22, -0.06);
    this.smoke.direction2 = new Vector3(0.06, 0.36, 0.06);
    this.smoke.minAngularSpeed = -0.7;
    this.smoke.maxAngularSpeed = 0.7;
    this.smoke.minEmitPower = 0.55;
    this.smoke.maxEmitPower = 0.95;
    this.smoke.updateSpeed = 0.016;

    // One-shot puff of pale cold smoke when the coffin burner refuses Sora's match
    this.coffinSmoke = new ParticleSystem("ritual_coffin_refuse_smoke", 28, game.scene);
    this.coffinSmoke.particleTexture = smokeTex;
    this.coffinSmoke.emitter = COFFIN_BURNER.add(new Vector3(0, 0.06, 0));
    this.coffinSmoke.minEmitBox = new Vector3(-0.04, 0, -0.04);
    this.coffinSmoke.maxEmitBox = new Vector3(0.04, 0.02, 0.04);
    this.coffinSmoke.color1 = new Color4(0.45, 0.48, 0.54, 0.32);
    this.coffinSmoke.color2 = new Color4(0.28, 0.31, 0.36, 0.2);
    this.coffinSmoke.colorDead = new Color4(0.16, 0.18, 0.2, 0.0);
    this.coffinSmoke.minSize = 0.06;
    this.coffinSmoke.maxSize = 0.18;
    this.coffinSmoke.minLifeTime = 0.7;
    this.coffinSmoke.maxLifeTime = 1.5;
    this.coffinSmoke.emitRate = 0;
    this.coffinSmoke.blendMode = ParticleSystem.BLENDMODE_STANDARD;
    this.coffinSmoke.gravity = new Vector3(0.02, 0.07, 0.02);
    this.coffinSmoke.direction1 = new Vector3(-0.08, 0.18, -0.08);
    this.coffinSmoke.direction2 = new Vector3(0.08, 0.34, 0.08);
    this.coffinSmoke.minEmitPower = 0.45;
    this.coffinSmoke.maxEmitPower = 0.85;
    this.coffinSmoke.updateSpeed = 0.016;

    game.scene.onDisposeObservable.addOnce(() => {
      this.sparks.dispose(false);
      this.smoke.dispose(false);
      this.coffinSmoke.dispose(false);
      sparkTex.dispose();
      smokeTex.dispose();
      flameTexA.dispose();
      flameTexB.dispose();
      emberTex.albedo.dispose();
      emberTex.emissive.dispose();
    });

    // Real-branded spare vintage Elephant Safety Matches box beside the forest shrine's nine-candle altar
    this.spare = craft.root("ritual_spare", [0, 0, 0]);
    const matchBoxNode = craft.root(
      "ritual_spare_matchbox_root",
      [this.spareAt.x, this.spareAt.y + 0.013, this.spareAt.z],
      this.spare,
    );
    matchBoxNode.rotation.y = OLD_SHRINE.yaw - 0.35;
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

    this.shadow = new RitualShadow(game.scene, neakTa, groundAt);
    this.fire = new PointLight(
      "ritual_fire",
      this.burnerAt.add(new Vector3(0, 0.14, 0)),
      game.scene,
    );
    this.fire.diffuse.set(1, 0.44, 0.1);
    this.fire.range = 6.2;
    this.fire.renderPriority = 9;
    this.fire.intensity = 0;

    const coffinFirePotRoot = game.scene.getTransformNodeByName("funeral_fire_pot_realistic");
    const coffinFirePotMeshes = coffinFirePotRoot
      ? coffinFirePotRoot
          .getChildMeshes(false)
          .filter((m) => m.isVisible && m.visibility > 0 && !/flame|ember|smoke|glow/i.test(m.name))
      : [];
    const coffinVisualMeshes = [
      ...this.coffinBurner.getChildMeshes().filter((m) => m.visibility > 0),
      ...coffinFirePotMeshes,
      ...area.container.meshes.filter((mesh) => /^main_burner/.test(mesh.name)),
    ];
    game.interaction.add(
      "interact_coffin_burner",
      [
        ...this.coffinBurner.getChildMeshes(),
        ...coffinFirePotMeshes,
        ...area.container.meshes.filter((mesh) => /^main_burner/.test(mesh.name)),
      ],
      coffinVisualMeshes,
      0.92,
    );
    game.interaction.add("interact_ritual_burner", [
      ...this.burner.getChildMeshes(),
      ...this.plinth.getChildMeshes(),
    ]);
    game.interaction.add("interact_ritual_spare", this.spare);
    game.bus.on("interact:use", ({ id }) => this.use(id));
    game.bus.on("interact:focus", ({ id }) => {
      if (this.progress.broken || this.progress.active) return;
      if (id === "interact_coffin_burner" && !this.progress.placed) {
        if (this.progress.ready) {
          game.hints.show(
            this.progress.coffinRefused ? "hint.ritualCoffinCold" : "hint.ritualCoffinTry",
            4,
          );
        } else if (game.inventory.has("bronze_token")) {
          game.hints.show("note.ritualNeedsRest", 5);
        }
        return;
      }
      if (id === "interact_ritual_burner") {
        if (!this.progress.ready) {
          game.hints.show(
            game.inventory.has("bronze_token") ? "note.ritualNeedsRest" : "hint.ritualShrineHearth",
            4,
          );
        } else if (this.progress.needsShrine) {
          game.hints.show("hint.ritualNeedsShrine", 4);
        } else {
          game.hints.show(this.progress.placed ? "hint.ritualLight" : "hint.ritualPlace", 4);
        }
        return;
      }
      if (id === "interact_ritual_spare" && this.progress.ready)
        game.hints.show("hint.ritualSpare", 4);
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
    if (id === "interact_coffin_burner") {
      if (!p.ready) {
        if (g.inventory.has("bronze_token")) g.hints.show("note.ritualNeedsRest", 6);
        return;
      }
      if (p.placed) return;
      const firePotNode = g.scene.getTransformNodeByName("funeral_fire_pot_realistic");
      const firePotPos = firePotNode ? firePotNode.getAbsolutePosition() : null;
      const distBowl = Math.hypot(
        g.player.feet.x - COFFIN_BURNER.x,
        g.player.feet.z - COFFIN_BURNER.z,
      );
      const distPot = firePotPos
        ? Math.hypot(g.player.feet.x - firePotPos.x, g.player.feet.z - firePotPos.z)
        : Infinity;
      const distFeet = Vector3.Distance(g.player.feet, COFFIN_FEET);
      if (Math.min(distBowl, distPot, distFeet) > 3.1) {
        g.hints.show("note.ritualStepCloser", 3.5);
        return;
      }
      if (firePotPos && distPot < distBowl) {
        this.coffinSmoke.emitter = firePotPos.add(new Vector3(0, 0.36, 0));
      } else {
        this.coffinSmoke.emitter = this.coffinBurner.position.add(new Vector3(0, 0.08, 0));
      }
      const first = p.refuseCoffin();
      g.hands?.animate("strike");
      this.sounds.get("coffinMatch")?.play();
      this.sounds.get("coffinGust")?.play();
      this.lights.flickerBurst(0.65);
      this.coffinSmoke.manualEmitCount = 18;
      this.coffinSmoke.start();
      g.hints.show("note.ritualCoffinRefused", 10);
      if (first) void this.save();
      return;
    }
    if (!p.ready) {
      if (id === "interact_ritual_burner") {
        g.hints.show(
          g.inventory.has("bronze_token") ? "note.ritualNeedsRest" : "note.ritualShrineHearthEmpty",
          6,
        );
      }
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
    if (id !== "interact_ritual_burner") return;
    if (Vector3.Distance(g.player.feet, this.kneelAt) > 2.3) {
      g.hints.show("note.ritualStepCloser", 3.5);
      return;
    }
    if (p.needsShrine) {
      g.hints.show("note.ritualNeedsShrine", 7);
      return;
    }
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
    if (Math.abs(this.angle()) > 0.55) {
      g.hints.show("note.ritualFaceBurner", 3.5);
      return;
    }
    if (!p.start()) return;
    if (!g.input.touchEnabled && !g.input.pointerLocked) void g.input.lockPointer();
    g.stopInspecting();
    g.gated.holdStill = true;
    g.threatActive = true;
    this.midpoint = false;
    this.shadowDreadCue = false;
    this.shadowStep1 = false;
    this.shadowStep2 = false;
    g.hands?.animate("strike");
    this.sounds.get("match")?.play();
    this.sounds.get("mantra")?.play();
    this.sounds.get("shadowLoom")?.play();
    g.bus.emit("sequence:start", { id: "A3-07" });
    this.say("E1-A3-07-1");
    // Persist the cost before any success or failure, even if the browser closes mid-hold.
    this.apply();
    void this.save();
  }

  private angle(): number {
    const eye = this.game.camera.globalPosition;
    const target = this.burnerAt.subtract(eye);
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
      // Pause on explicit pause/cutscene/tab-hide, not missing pointer lock (closing Sok's shrine
      // page right beside the burner unlocks the pointer, which must never freeze the ritual).
      const paused = g.paused || g.cutscene || document.hidden;
      const result = p.update(dt, this.angle(), paused);
      const duration = p.duration;
      const k = Math.max(0, Math.min(1, p.elapsed / duration));

      // Staged scary Neak Ta shadow SFX creeping closer behind Sora's back
      if (!this.shadowDreadCue && k >= 0.16) {
        this.shadowDreadCue = true;
        this.sounds.get("neakTaDread")?.play();
      }
      if (!this.shadowStep1 && k >= 0.34) {
        this.shadowStep1 = true;
        this.sounds.get("stepFar")?.play();
      }
      if (!this.midpoint && p.elapsed >= duration / 2) {
        this.midpoint = true;
      }
      if (!this.shadowStep2 && k >= 0.68) {
        this.shadowStep2 = true;
        this.sounds.get("stepNear")?.play();
      }

      this.shadow.update(k, p.elapsed);
      g.hints.show(p.warded ? "hint.ritualHoldWarded" : "hint.ritualHold", 1);
      if (result) {
        this.stopActiveSounds();
        this.voice?.stop(result === "failed");
        g.gated.holdStill = false;
        g.threatActive = false;
        this.shadow.dismiss();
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
        this.say("E1-A3-08-BROKEN");
        g.bus.emit("sequence:end", { id: "A3-08" });
      }
    } else if (p.broken && !this.relitFull) {
      this.relight(1);
      this.relitFull = true;
    }
    this.shadow.stepDismiss(dt);
    this.apply();
  }

  /** Stops all active ritual burn loops (also used by fast in-place checkpoint retry). */
  resetActive(): void {
    this.stopActiveSounds();
    this.finishing = -1;
    this.midpoint = false;
    this.shadowDreadCue = false;
    this.shadowStep1 = false;
    this.shadowStep2 = false;
    this.shadow.setEnabled(false);
    if (this.progress.active) this.progress.abort();
    this.apply();
  }

  private stopActiveSounds(): void {
    for (const key of ["mantra", "shadowLoom", "neakTaDread", "stepFar", "stepNear"]) {
      this.sounds.get(key)?.stop();
    }
  }

  private apply(): void {
    const p = this.progress;
    this.coffinBurner.setEnabled(p.ready && !p.placed && !p.broken);
    this.burner.setEnabled(true);
    this.token.setEnabled(p.placed && !p.broken);
    this.flameRoot.setEnabled(p.active);
    if (p.active) this.shadow.setEnabled(true);
    else if (!this.shadow.dismissing) this.shadow.setEnabled(false);
    this.spare.setEnabled(
      p.placed && !p.broken && !p.active && !this.game.inventory.has("blessed_matches"),
    );

    if (p.active) {
      const t = p.elapsed;
      const k = Math.max(0, Math.min(1, t / p.duration));
      // Smooth ignition ramp over first 0.7 s, building fierce bronze incandescence through burn
      const ignite = Math.min(1, t / 0.7);
      const heat = ignite * (0.35 + 0.65 * Math.pow(k, 0.8));
      const flicker =
        0.92 +
        0.14 * Math.sin(t * 14.3) +
        0.09 * Math.sin(t * 23.7 + 1.1) +
        0.05 * Math.cos(t * 37.9);

      // Glowing charcoal fissures under the bronze token
      this.emberBedMat.emissiveIntensity = (1.1 + 2.4 * heat) * (0.9 + 0.14 * Math.sin(t * 9.5));

      // Heated cast-bronze seal token glowing deep cherry -> blistering orange-gold as the pact burns
      const rGlow = 0.75 + 0.25 * heat;
      const gGlow = 0.12 + 0.42 * heat * heat;
      const bGlow = 0.01 + 0.09 * heat * heat * heat;
      this.tokenFaceMat.emissiveColor.set(rGlow, gGlow, bGlow);
      this.tokenFaceMat.emissiveIntensity = heat * 2.25 * (0.92 + 0.08 * flicker);
      this.tokenRimMat.emissiveColor.set(rGlow, gGlow * 0.85, bGlow);
      this.tokenRimMat.emissiveIntensity = heat * 1.9 * (0.92 + 0.08 * flicker);

      // Animate layered volumetric fire tongues organically
      for (let i = 0; i < this.tongues.length; i++) {
        const ft = this.tongues[i];
        const w1 = Math.sin(t * ft.speed + ft.phase);
        const w2 = Math.cos(t * (ft.speed * 1.63) + ft.phase * 1.7);
        const growth = (0.45 + 0.65 * ignite) * (0.85 + 0.35 * k);
        const sy = growth * (0.86 + 0.22 * w1 + 0.1 * w2);
        const sx = (0.75 + 0.35 * ignite) * (0.92 - 0.1 * w1 + 0.08 * w2);
        ft.mesh.scaling.set(ft.baseScaleX * sx, ft.baseScaleY * sy, 1);
        ft.mesh.position.y = ft.baseY * sy * 0.92;
        ft.mesh.rotation.z = ft.lean * (0.06 + 0.09 * w2);
        ft.mesh.rotation.x = 0.05 * w1;
        ft.mat.alpha = (i < 2 ? 0.92 : 0.74) * ignite * (0.84 + 0.16 * w1);
      }

      if (!this.particlesRunning) {
        this.particlesRunning = true;
        this.sparks.start();
        this.smoke.start();
      }
      this.sparks.emitRate = Math.round(28 + 46 * heat);
      this.smoke.emitRate = Math.round(14 + 16 * heat);

      const wardBoost = p.warded ? 1.15 : 1;
      this.fire.intensity = (1.85 + 1.15 * heat) * ignite * flicker * wardBoost;
      this.fire.diffuse.set(
        1.0,
        (p.warded ? 0.44 : 0.36) + 0.14 * flicker,
        (p.warded ? 0.1 : 0.06) + 0.04 * heat,
      );
    } else {
      this.emberBedMat.emissiveIntensity = 0;
      this.tokenFaceMat.emissiveIntensity = 0;
      this.tokenRimMat.emissiveIntensity = 0;
      this.fire.intensity = 0;
      if (this.particlesRunning) {
        this.particlesRunning = false;
        this.sparks.stop();
        this.smoke.stop();
      }
    }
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
    const [recScreech, recNeakTaDread, recStep1, recStep2] = await Promise.all([
      a.load(ep1AudioUrls("sfx_ep1_krasue_recoil")),
      a.load(ep1AudioUrls("sfx_ep1_neakta_dread")),
      a.load(ep1AudioUrls("sfx_ep1_neakta_step_1")),
      a.load(ep1AudioUrls("sfx_ep1_neakta_step_2")),
    ]);
    if (this.game.scene.isDisposed) return;

    const specs: readonly [
      string,
      AudioBuffer | null,
      () => Float32Array,
      Vector3,
      boolean,
      number,
    ][] = [
      ["coffinMatch", null, () => matchStrike(rate, seededRandom(1915)), COFFIN_BURNER, false, 0.7],
      ["coffinGust", null, () => coldGust(rate, seededRandom(1916)), COFFIN_BURNER, false, 0.68],
      ["match", null, () => matchStrike(rate, seededRandom(1912)), this.burnerAt, false, 0.72],
      ["mantra", null, () => ritualDrone(rate, seededRandom(1913)), this.burnerAt, true, 0.56],
      [
        "shadowLoom",
        null,
        () => neakTaShadowLoom(rate, seededRandom(1939)),
        this.kneelAt.add(shrineBackOffset(0, 1.85, 1.35)),
        true,
        0.78,
      ],
      [
        "neakTaDread",
        recNeakTaDread,
        () => neakTaShadowLoom(rate, seededRandom(1940)),
        this.kneelAt.add(shrineBackOffset(-0.25, 2.0, 1.55)),
        false,
        0.92,
      ],
      [
        "stepFar",
        recStep1,
        () => coldGust(rate, seededRandom(1941)),
        this.kneelAt.add(shrineBackOffset(0.3, 0.1, 2.2)),
        false,
        0.82,
      ],
      [
        "stepNear",
        recStep2,
        () => coldGust(rate, seededRandom(1942)),
        this.kneelAt.add(shrineBackOffset(-0.18, 0.1, 0.95)),
        false,
        0.92,
      ],
      [
        "screech",
        recScreech,
        () => spiritShriek(rate, seededRandom(1914)),
        this.kneelAt.add(shrineBackOffset(0, 1.55, 1.0)),
        false,
        0.78,
      ],
      ["wind", null, () => coldGust(rate, seededRandom(1911)), this.burnerAt, false, 0.72],
    ];
    for (const [id, recorded, make, at, loop, volume] of specs) {
      await yieldSlice();
      if (this.game.scene.isDisposed) return;
      this.sounds.set(
        id,
        await a.spatialSound(`ritual_${id}`, recorded ?? a.buffer(make(), rate), "threat", at, {
          panning: "HRTF",
          loop,
          minDistance: 1.2,
          volume,
        }),
      );
    }
  }

  /**
   * The fire lights only what the forest shrine burner's reach touches so it never steals light
   * slots from distant village lamps while illuminating the shrine doors, steps, plinth, and watchers.
   */
  scopeLight(): void {
    for (const mesh of this.game.scene.meshes) {
      if (mesh.name.startsWith("old_shrine") || mesh.name.startsWith("ritual_")) {
        mesh.computeWorldMatrix(true);
      }
    }
    limitLightToRange(this.fire, this.game.scene.meshes, [
      ...this.plinth.getChildMeshes(),
      ...this.burner.getChildMeshes(),
      ...this.spareStone.getChildMeshes(),
      ...this.spare.getChildMeshes(),
    ]);
  }

  private say(id: VillageLineId, position?: Vector3): void {
    if (this.voice) {
      void this.voice.say(id, position ? { position, volume: 0.94 } : undefined);
      return;
    }
    const line = VILLAGE_DIALOGUE[id];
    const speaker = villageSpeakerName(line.speaker, language);
    const text = language === "km" ? line.km : line.text;
    void this.game.subtitles.say(speaker, text, line.seconds);
  }
}

/** Generates realistic ash-dusted dark charcoal + glowing fissure emissive maps. */
function makeCharcoalEmberTexture(scene: Game["scene"]): {
  albedo: DynamicTexture;
  emissive: DynamicTexture;
} {
  const size = 256;
  const albedo = new DynamicTexture(
    "T_ritual_charcoal_bc",
    { width: size, height: size },
    scene,
    false,
  );
  const emissive = new DynamicTexture(
    "T_ritual_charcoal_em",
    { width: size, height: size },
    scene,
    false,
  );
  if (typeof document === "undefined") return { albedo, emissive };

  const rng = seededRandom(1937);
  const aCtx = albedo.getContext() as CanvasRenderingContext2D;
  const eCtx = emissive.getContext() as CanvasRenderingContext2D;

  aCtx.fillStyle = "#1a1716";
  aCtx.fillRect(0, 0, size, size);
  eCtx.fillStyle = "#000000";
  eCtx.fillRect(0, 0, size, size);

  // Fine ash speckling & charcoal grain
  for (let i = 0; i < 1800; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1 + rng() * 4.5;
    const v = Math.floor(18 + rng() * 44);
    aCtx.fillStyle = `rgb(${v + 4},${v + 1},${v})`;
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();
  }

  // Glowing coal fissure veins hottest toward the center beneath the bronze token
  for (let i = 0; i < 42; i++) {
    const cx = size * (0.5 + (rng() - 0.5) * 0.65);
    const cy = size * (0.5 + (rng() - 0.5) * 0.65);
    const rad = 10 + rng() * 24;
    const dist = Math.hypot(cx - size / 2, cy - size / 2) / (size * 0.5);
    const heat = Math.max(0, 1 - dist * 1.05);
    const grad = eCtx.createRadialGradient(cx, cy, 1, cx, cy, rad);
    grad.addColorStop(0, `rgba(255, 220, 120, ${0.85 * heat})`);
    grad.addColorStop(0.35, `rgba(255, 92, 16, ${0.72 * heat})`);
    grad.addColorStop(1, "rgba(0, 0, 0, 0)");
    eCtx.fillStyle = grad;
    eCtx.beginPath();
    eCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    eCtx.fill();
  }
  albedo.update(true);
  emissive.update(true);
  return { albedo, emissive };
}

/** Procedural ragged volumetric fire tongue texture with luminous white-gold core & amber wisps. */
function makeFlameTongueTexture(scene: Game["scene"], variant: 1 | 2): DynamicTexture {
  const w = 256;
  const h = 256;
  const tex = new DynamicTexture(
    `T_ritual_flame_${variant}`,
    { width: w, height: h },
    scene,
    false,
  );
  tex.hasAlpha = true;
  tex.wrapU = Texture.CLAMP_ADDRESSMODE;
  tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  if (typeof document === "undefined") return tex;

  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, w, h);

  const drawLick = (
    cx: number,
    baseY: number,
    topY: number,
    halfW: number,
    sway: number,
    stops: readonly [number, string][],
    blurPx: number,
  ) => {
    ctx.save();
    ctx.filter = `blur(${blurPx}px)`;
    const grad = ctx.createLinearGradient(cx, baseY, cx + sway, topY);
    for (const [pos, col] of stops) grad.addColorStop(pos, col);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(cx, baseY);
    ctx.bezierCurveTo(
      cx - halfW * 1.15,
      baseY - (baseY - topY) * 0.25,
      cx - halfW * 0.55 + sway * 0.6,
      baseY - (baseY - topY) * 0.72,
      cx + sway,
      topY,
    );
    ctx.bezierCurveTo(
      cx + halfW * 0.55 + sway * 0.7,
      baseY - (baseY - topY) * 0.72,
      cx + halfW * 1.15,
      baseY - (baseY - topY) * 0.25,
      cx,
      baseY,
    );
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  };

  const s = variant === 1 ? 1 : -1;
  // Outer smoky crimson-orange flame body + forked side tongues
  drawLick(
    128,
    246,
    18,
    68,
    s * 16,
    [
      [0, "rgba(210, 48, 4, 0.0)"],
      [0.14, "rgba(255, 88, 12, 0.85)"],
      [0.52, "rgba(255, 138, 22, 0.72)"],
      [0.82, "rgba(220, 46, 6, 0.35)"],
      [1, "rgba(120, 12, 0, 0.0)"],
    ],
    9,
  );
  drawLick(
    128 - s * 28,
    240,
    72,
    38,
    -s * 22,
    [
      [0, "rgba(235, 62, 8, 0.0)"],
      [0.2, "rgba(255, 118, 18, 0.78)"],
      [0.65, "rgba(255, 162, 34, 0.5)"],
      [1, "rgba(160, 22, 0, 0.0)"],
    ],
    6,
  );
  drawLick(
    128 + s * 24,
    242,
    54,
    40,
    s * 26,
    [
      [0, "rgba(235, 62, 8, 0.0)"],
      [0.22, "rgba(255, 126, 22, 0.82)"],
      [0.68, "rgba(255, 174, 42, 0.48)"],
      [1, "rgba(170, 24, 0, 0.0)"],
    ],
    6,
  );
  // Incandescent bright yellow-white plasma core right above the bronze seal
  drawLick(
    128,
    244,
    92,
    40,
    s * 8,
    [
      [0, "rgba(255, 165, 68, 0.15)"],
      [0.18, "rgba(255, 248, 212, 0.96)"],
      [0.55, "rgba(255, 224, 118, 0.88)"],
      [1, "rgba(255, 120, 16, 0.0)"],
    ],
    5,
  );
  // Subtle blue-violet combustion base kiss where fire lifts off hot bronze
  drawLick(
    128,
    248,
    200,
    36,
    0,
    [
      [0, "rgba(95, 140, 255, 0.35)"],
      [0.55, "rgba(180, 195, 255, 0.25)"],
      [1, "rgba(255, 200, 120, 0.0)"],
    ],
    4,
  );

  tex.update(true);
  return tex;
}

/** Soft radial glow texture for sparks (sharp bright dot) or billowing smoke puff. */
function makeSoftParticleTexture(
  scene: Game["scene"],
  name: string,
  spark: boolean,
): DynamicTexture {
  const size = 64;
  const tex = new DynamicTexture(name, { width: size, height: size }, scene, false);
  tex.hasAlpha = true;
  if (typeof document === "undefined") return tex;
  const ctx = tex.getContext() as CanvasRenderingContext2D;
  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  if (spark) {
    g.addColorStop(0, "rgba(255, 255, 235, 1)");
    g.addColorStop(0.28, "rgba(255, 192, 85, 0.92)");
    g.addColorStop(0.65, "rgba(255, 92, 18, 0.35)");
    g.addColorStop(1, "rgba(255, 40, 0, 0)");
  } else {
    g.addColorStop(0, "rgba(255, 255, 255, 0.72)");
    g.addColorStop(0.45, "rgba(220, 212, 205, 0.36)");
    g.addColorStop(1, "rgba(180, 172, 165, 0)");
  }
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  tex.update(true);
  return tex;
}
