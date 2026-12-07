import type { Scene } from "@babylonjs/core/scene";
import { Constants } from "@babylonjs/core/Engines/constants";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateIcoSphere } from "@babylonjs/core/Meshes/Builders/icoSphereBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import "@babylonjs/core/Particles/particleSystemComponent";
import { seededRandom } from "@/audio/synth";
import { mergeRigidHierarchy } from "@/render/staticBatcher";
import type { Draught } from "../data/draught";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";

/** Default Babylon world base position of the funeral earthenware fire pot (`fu_fire_pot`). */
const DEFAULT_FIRE_POT_BASE = new Vector3(-4.4, -0.015, -14.9);

/**
 * Realistic, hand-thrown Cambodian funeral earthenware fire pot (`ឆ្នាំងភ្លើង`) with:
 * - Photographic weathered terracotta clay cauldron, soot-darkened collar, forged-iron
 *   reinforcing hoop with rivets, twin clay lug handles, rim hearth lugs, and ground ash halo.
 * - Recessed ash bed, crossed charred hardwood firewood billets, and pulsing incandescent
 *   charcoal embers.
 * - Multi-layered live-animated fire (volumetric licking flame tongues, bright yellow-white
 *   inner heart, rising glowing sparks, and subtle hearth smoke) that reacts organically to
 *   player draught & dims down to smoldering embers when the funeral lights gust out.
 */
export class FuneralFirePot {
  readonly root: TransformNode;
  private readonly basePos: Vector3;
  private readonly emberMat: PBRMaterial;
  private readonly coalGlowMat: StandardMaterial;
  private readonly coalGlowDisc: Mesh;
  private readonly flameTex: DynamicTexture | null = null;
  private readonly sparkTex: DynamicTexture | null = null;
  private readonly mainFlames: ParticleSystem | null = null;
  private readonly innerFlames: ParticleSystem | null = null;
  private readonly sparks: ParticleSystem | null = null;
  private readonly smoke: ParticleSystem | null = null;
  private readonly mainBaseRate: number;
  private readonly innerBaseRate: number;
  private readonly sparkBaseRate: number;
  private readonly smokeBaseRate: number;
  private readonly materials: (PBRMaterial | StandardMaterial)[] = [];
  private readonly textures: Texture[] = [];
  private time = 0;
  private gust = 0;

  constructor(scene: Scene, smokeTex: DynamicTexture, basePos?: Vector3 | null, low = false) {
    this.basePos = (basePos ?? DEFAULT_FIRE_POT_BASE).clone();
    this.root = new TransformNode("funeral_fire_pot_realistic", scene);
    this.root.position.copyFrom(this.basePos);

    const rand = seededRandom(1938_07);

    const makePbr = (
      name: string,
      bcId: VillageBrandId,
      nId: VillageBrandId,
      hex: string,
      roughness: number,
      metallic: number,
      uScale: number,
      vScale: number,
      bumpLevel = 1.2,
    ): PBRMaterial => {
      const mat = new PBRMaterial(name, scene);
      const bc = new Texture(
        villageBrandTextureUrl(bcId),
        scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      bc.wrapU = Texture.WRAP_ADDRESSMODE;
      bc.wrapV = Texture.WRAP_ADDRESSMODE;
      bc.uScale = uScale;
      bc.vScale = vScale;
      bc.anisotropicFilteringLevel = 4;
      const nt = new Texture(
        villageBrandTextureUrl(nId),
        scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      nt.wrapU = Texture.WRAP_ADDRESSMODE;
      nt.wrapV = Texture.WRAP_ADDRESSMODE;
      nt.uScale = uScale;
      nt.vScale = vScale;
      nt.level = bumpLevel;
      mat.albedoTexture = bc;
      mat.bumpTexture = nt;
      mat.albedoColor = Color3.FromHexString(hex).toLinearSpace();
      mat.roughness = roughness;
      mat.metallic = metallic;
      mat.maxSimultaneousLights = 6;
      this.textures.push(bc, nt);
      this.materials.push(mat);
      return mat;
    };

    const clayMat = makePbr(
      "M_fu_firepot_clay",
      "weathered_terracotta_bc",
      "weathered_terracotta_n",
      "#8b5234",
      0.86,
      0.02,
      2.4,
      1.6,
      1.45,
    );
    const sootRimMat = makePbr(
      "M_fu_firepot_soot_rim",
      "weathered_terracotta_bc",
      "weathered_terracotta_n",
      "#362116",
      0.94,
      0.0,
      2.2,
      1.2,
      1.5,
    );
    const ironMat = makePbr(
      "M_fu_firepot_iron",
      "forged_iron_bc",
      "forged_iron_n",
      "#48413b",
      0.66,
      0.74,
      3.0,
      1.0,
      1.15,
    );
    const ashMat = makePbr(
      "M_fu_firepot_ash",
      "hearth_ash_bc",
      "hearth_ash_n",
      "#3a342e",
      0.98,
      0.0,
      2.0,
      2.0,
      1.35,
    );
    const woodMat = makePbr(
      "M_fu_firepot_char_wood",
      "haunt_ward_post_bark_bc",
      "haunt_ward_post_bark_n",
      "#231914",
      0.96,
      0.0,
      1.5,
      1.5,
      1.4,
    );

    // Pulsing incandescent charcoal ember material (animated in `update`)
    this.emberMat = makePbr(
      "M_fu_firepot_ember",
      "hearth_ash_bc",
      "hearth_ash_n",
      "#24120c",
      0.9,
      0.0,
      1.2,
      1.2,
      1.3,
    );
    this.emberMat.emissiveColor = new Color3(1.15, 0.34, 0.04);

    // 1. Hand-thrown rounded Cambodian terracotta cauldron with thick rolled collar & recessed fire bowl
    const potProfile: Vector3[] = [
      new Vector3(0.0, 0.0, 0),
      new Vector3(0.135, 0.0, 0),
      new Vector3(0.165, 0.022, 0),
      new Vector3(0.215, 0.088, 0),
      new Vector3(0.246, 0.175, 0),
      new Vector3(0.242, 0.25, 0),
      new Vector3(0.212, 0.312, 0),
      new Vector3(0.184, 0.344, 0),
      new Vector3(0.198, 0.362, 0),
      new Vector3(0.196, 0.382, 0),
      new Vector3(0.176, 0.39, 0),
      new Vector3(0.156, 0.376, 0),
      new Vector3(0.148, 0.315, 0),
      new Vector3(0.128, 0.25, 0),
      new Vector3(0.0, 0.24, 0),
    ];
    const body = CreateLathe(
      "fu_firepot_body",
      { shape: potProfile, tessellation: 36, sideOrientation: Mesh.DOUBLESIDE },
      scene,
    );
    body.parent = this.root;
    body.material = clayMat;
    body.isPickable = false;

    // Soot-charred upper lip collar & incised decorative shoulder cord bands
    const sootCollar = CreateTorus(
      "fu_firepot_soot_collar",
      { diameter: 0.362, thickness: 0.036, tessellation: 32 },
      scene,
    );
    sootCollar.parent = this.root;
    sootCollar.position.y = 0.374;
    sootCollar.scaling.set(1, 0.72, 1);
    sootCollar.material = sootRimMat;
    sootCollar.isPickable = false;

    for (const [ry, diam, thick] of [
      [0.278, 0.464, 0.014],
      [0.145, 0.486, 0.011],
    ]) {
      const band = CreateTorus(
        `fu_firepot_clay_band_${ry}`,
        { diameter: diam, thickness: thick, tessellation: 32 },
        scene,
      );
      band.parent = this.root;
      band.position.y = ry;
      band.material = clayMat;
      band.isPickable = false;
    }

    // Forged-iron heat-reinforcing strap & rivets cinched tightly around the upper shoulder
    const hoop = CreateTorus(
      "fu_firepot_iron_hoop",
      { diameter: 0.448, thickness: 0.012, tessellation: 32 },
      scene,
    );
    hoop.parent = this.root;
    hoop.position.y = 0.296;
    hoop.scaling.set(1, 1.55, 1);
    hoop.material = ironMat;
    hoop.isPickable = false;

    for (let r = 0; r < 6; r++) {
      const a = (r / 6) * Math.PI * 2 + 0.25;
      const rivet = CreateIcoSphere(
        `fu_firepot_rivet_${r}`,
        { radius: 0.0065, subdivisions: 1 },
        scene,
      );
      rivet.parent = this.root;
      rivet.position.set(Math.cos(a) * 0.229, 0.296, Math.sin(a) * 0.229);
      rivet.material = ironMat;
      rivet.isPickable = false;
    }

    // Twin molded clay ear-loop side handles
    for (const side of [-1, 1]) {
      const handle = CreateTube(
        `fu_firepot_handle_${side}`,
        {
          path: [
            new Vector3(side * 0.214, 0.305, -0.042),
            new Vector3(side * 0.268, 0.285, -0.025),
            new Vector3(side * 0.274, 0.25, 0.0),
            new Vector3(side * 0.268, 0.285, 0.025),
            new Vector3(side * 0.214, 0.305, 0.042),
          ],
          radius: 0.013,
          tessellation: 10,
          cap: Mesh.CAP_ALL,
        },
        scene,
      );
      handle.parent = this.root;
      handle.material = clayMat;
      handle.isPickable = false;
    }

    // Three traditional Khmer brazier rim rest lugs spaced 120° around the soot-blackened lip
    for (let l = 0; l < 3; l++) {
      const a = (l / 3) * Math.PI * 2 + 0.4;
      const lug = CreateBox(
        `fu_firepot_lug_${l}`,
        { width: 0.036, height: 0.028, depth: 0.044 },
        scene,
      );
      lug.parent = this.root;
      lug.position.set(Math.cos(a) * 0.168, 0.392, Math.sin(a) * 0.168);
      lug.rotation.set(0.18 * Math.sin(a), -a, -0.18 * Math.cos(a));
      lug.material = sootRimMat;
      lug.isPickable = false;
    }

    // Soft feathered ground ash-and-soot apron blending naturally into the dirt around the pot base
    const groundAshMat = new PBRMaterial("M_fu_firepot_ground_ash", scene);
    groundAshMat.albedoColor = Color3.FromHexString("#221c18").toLinearSpace();
    groundAshMat.roughness = 0.98;
    groundAshMat.metallic = 0.0;
    groundAshMat.maxSimultaneousLights = 6;
    if (typeof document !== "undefined") {
      const ashMask = makeAshApronTexture(scene);
      groundAshMat.albedoTexture = ashMask;
      groundAshMat.useAlphaFromAlbedoTexture = true;
      groundAshMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      this.textures.push(ashMask);
    }
    this.materials.push(groundAshMat);

    const groundAsh = CreateDisc(
      "fu_firepot_ground_ash",
      { radius: 0.36, tessellation: 24 },
      scene,
    );
    groundAsh.parent = this.root;
    groundAsh.rotation.x = Math.PI * 0.5;
    groundAsh.position.y = 0.026;
    groundAsh.material = groundAshMat;
    groundAsh.isPickable = false;

    // 2. Ash bed mound, crossed charred hardwood firewood billets, and glowing charcoal chunks
    const ashMound = CreateLathe(
      "fu_firepot_ash_bed",
      {
        shape: [
          new Vector3(0.0, 0.272, 0),
          new Vector3(0.065, 0.268, 0),
          new Vector3(0.118, 0.256, 0),
          new Vector3(0.146, 0.242, 0),
        ],
        tessellation: 20,
      },
      scene,
    );
    ashMound.parent = this.root;
    ashMound.material = ashMat;
    ashMound.isPickable = false;

    // 6 charred firewood billets crisscrossed naturally inside the fire chamber
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * Math.PI * 2 + (rand() - 0.5) * 0.35;
      const len = 0.22 + rand() * 0.08;
      const diam = 0.032 + rand() * 0.014;
      const billet = CreateCylinder(
        `fu_firepot_log_${k}`,
        { diameterTop: diam * 0.82, diameterBottom: diam, height: len, tessellation: 9 },
        scene,
      );
      billet.parent = this.root;
      billet.position.set(
        Math.cos(a) * (0.042 + rand() * 0.025),
        0.295 + (k % 2) * 0.028,
        Math.sin(a) * (0.042 + rand() * 0.025),
      );
      billet.rotation.set(
        0.58 + (rand() - 0.5) * 0.22,
        a + Math.PI * 0.5 + (rand() - 0.5) * 0.4,
        (rand() - 0.5) * 0.3,
      );
      billet.material = woodMat;
      billet.isPickable = false;
    }

    // 14 irregular glowing charcoal chunks nestled in the ash & between logs
    for (let c = 0; c < 14; c++) {
      const a = c * 2.39996 + rand() * 0.4;
      const rr = Math.sqrt((c + 0.5) / 14) * 0.118;
      const chunk = CreateIcoSphere(
        `fu_firepot_ember_${c}`,
        { radius: 0.019 + rand() * 0.014, subdivisions: 1 },
        scene,
      );
      chunk.parent = this.root;
      chunk.position.set(Math.cos(a) * rr, 0.268 + (1 - rr / 0.13) * 0.028, Math.sin(a) * rr);
      chunk.scaling.set(0.85 + rand() * 0.55, 0.55 + rand() * 0.35, 0.8 + rand() * 0.5);
      chunk.rotation.set(rand() * 3, rand() * 3, rand() * 3);
      chunk.material = this.emberMat;
      chunk.isPickable = false;
    }

    // Soft additive inner heat glow nestled over the coals (never hard-edged or cartoony)
    this.coalGlowMat = new StandardMaterial("M_fu_firepot_coal_glow", scene);
    this.coalGlowMat.disableLighting = true;
    this.coalGlowMat.emissiveColor = new Color3(1.0, 0.44, 0.08);
    this.coalGlowMat.alphaMode = Constants.ALPHA_ADD;
    this.coalGlowMat.backFaceCulling = false;
    if (typeof document !== "undefined") {
      const glowTex = makeRadialGlowTexture(scene);
      this.coalGlowMat.emissiveTexture = glowTex;
      this.coalGlowMat.opacityTexture = glowTex;
      this.textures.push(glowTex);
    }
    this.materials.push(this.coalGlowMat);

    this.coalGlowDisc = CreateDisc(
      "fu_firepot_coal_glow_disc",
      { radius: 0.145, tessellation: 20 },
      scene,
    );
    this.coalGlowDisc.parent = this.root;
    this.coalGlowDisc.rotation.x = Math.PI * 0.5;
    this.coalGlowDisc.position.y = 0.305;
    this.coalGlowDisc.material = this.coalGlowMat;
    this.coalGlowDisc.isPickable = false;

    // Merge all static pot/log/ember meshes by material (down to ~6 draw calls) while keeping the glow disc dynamic
    mergeRigidHierarchy(this.root, {
      skip: (m) => m === this.coalGlowDisc,
      pickable: false,
    });

    // 3. Multi-layered live-animated fire, inner flame heart, rising sparks, and hearth smoke
    this.mainBaseRate = low ? 34 : 68;
    this.innerBaseRate = low ? 18 : 38;
    this.sparkBaseRate = low ? 6 : 14;
    this.smokeBaseRate = low ? 4 : 8;

    if (typeof document !== "undefined") {
      this.flameTex = makeFlameWispTexture(scene);
      this.sparkTex = makeSparkTexture(scene);
      const fireOrigin = this.basePos.add(new Vector3(0, 0.295, 0));

      // Layer A: Main organic curling fire tongues (additive warm orange-amber-crimson)
      const main = new ParticleSystem("fu_firepot_flames_main", low ? 60 : 120, scene);
      main.particleTexture = this.flameTex;
      main.emitter = fireOrigin;
      main.minEmitBox.set(-0.082, -0.01, -0.082);
      main.maxEmitBox.set(0.082, 0.025, 0.082);
      main.direction1 = new Vector3(-0.14, 0.95, -0.14);
      main.direction2 = new Vector3(0.14, 1.35, 0.14);
      main.minEmitPower = 0.34;
      main.maxEmitPower = 0.62;
      main.minLifeTime = 0.34;
      main.maxLifeTime = 0.66;
      main.gravity = new Vector3(0, 0.45, 0);
      main.addSizeGradient(0.0, 0.11, 0.14);
      main.addSizeGradient(0.24, 0.16, 0.21);
      main.addSizeGradient(0.65, 0.095, 0.13);
      main.addSizeGradient(1.0, 0.015, 0.03);
      main.addColorGradient(
        0.0,
        new Color4(1.0, 0.86, 0.45, 0.0),
        new Color4(1.0, 0.78, 0.34, 0.0),
      );
      main.addColorGradient(
        0.16,
        new Color4(1.0, 0.68, 0.18, 0.68),
        new Color4(1.0, 0.56, 0.12, 0.58),
      );
      main.addColorGradient(
        0.55,
        new Color4(0.95, 0.28, 0.04, 0.42),
        new Color4(0.86, 0.18, 0.02, 0.34),
      );
      main.addColorGradient(1.0, new Color4(0.32, 0.04, 0.0, 0.0), new Color4(0.2, 0.02, 0.0, 0.0));
      main.minInitialRotation = -0.35;
      main.maxInitialRotation = 0.35;
      main.minAngularSpeed = -1.4;
      main.maxAngularSpeed = 1.4;
      main.blendMode = ParticleSystem.BLENDMODE_ADD;
      main.emitRate = this.mainBaseRate;
      main.preWarmCycles = 45;
      main.preWarmStepOffset = 2;
      main.start();
      this.mainFlames = main;

      // Layer B: Hot incandescent golden-white inner flame heart
      const inner = new ParticleSystem("fu_firepot_flames_inner", low ? 32 : 64, scene);
      inner.particleTexture = this.flameTex;
      inner.emitter = fireOrigin.add(new Vector3(0, -0.01, 0));
      inner.minEmitBox.set(-0.048, -0.008, -0.048);
      inner.maxEmitBox.set(0.048, 0.016, 0.048);
      inner.direction1 = new Vector3(-0.07, 0.9, -0.07);
      inner.direction2 = new Vector3(0.07, 1.25, 0.07);
      inner.minEmitPower = 0.22;
      inner.maxEmitPower = 0.44;
      inner.minLifeTime = 0.22;
      inner.maxLifeTime = 0.42;
      inner.gravity = new Vector3(0, 0.35, 0);
      inner.addSizeGradient(0.0, 0.065, 0.085);
      inner.addSizeGradient(0.32, 0.095, 0.125);
      inner.addSizeGradient(1.0, 0.012, 0.025);
      inner.addColorGradient(0.0, new Color4(1.0, 0.96, 0.78, 0.0));
      inner.addColorGradient(0.22, new Color4(1.0, 0.92, 0.62, 0.75));
      inner.addColorGradient(0.65, new Color4(1.0, 0.58, 0.14, 0.36));
      inner.addColorGradient(1.0, new Color4(0.65, 0.16, 0.02, 0.0));
      inner.minInitialRotation = -0.25;
      inner.maxInitialRotation = 0.25;
      inner.minAngularSpeed = -1.1;
      inner.maxAngularSpeed = 1.1;
      inner.blendMode = ParticleSystem.BLENDMODE_ADD;
      inner.emitRate = this.innerBaseRate;
      inner.preWarmCycles = 35;
      inner.preWarmStepOffset = 2;
      inner.start();
      this.innerFlames = inner;

      // Layer C: Rising glowing orange-gold sparks drifting up into the night
      const sp = new ParticleSystem("fu_firepot_sparks", low ? 22 : 44, scene);
      sp.particleTexture = this.sparkTex;
      sp.emitter = fireOrigin.add(new Vector3(0, 0.04, 0));
      sp.minEmitBox.set(-0.08, 0, -0.08);
      sp.maxEmitBox.set(0.08, 0.04, 0.08);
      sp.direction1 = new Vector3(-0.35, 0.85, -0.35);
      sp.direction2 = new Vector3(0.35, 1.55, 0.35);
      sp.minEmitPower = 0.45;
      sp.maxEmitPower = 1.05;
      sp.minLifeTime = 0.85;
      sp.maxLifeTime = 1.9;
      sp.gravity = new Vector3(0, -0.22, 0);
      sp.minSize = 0.008;
      sp.maxSize = 0.019;
      sp.addSizeGradient(0.0, 0.016);
      sp.addSizeGradient(0.7, 0.011);
      sp.addSizeGradient(1.0, 0.002);
      sp.addColorGradient(0.0, new Color4(1.0, 0.92, 0.55, 0.95));
      sp.addColorGradient(0.45, new Color4(1.0, 0.52, 0.1, 0.85));
      sp.addColorGradient(1.0, new Color4(0.65, 0.1, 0.01, 0.0));
      sp.blendMode = ParticleSystem.BLENDMODE_ADD;
      sp.emitRate = this.sparkBaseRate;
      sp.start();
      this.sparks = sp;

      // Layer D: Subtle warm-lit charcoal hearth smoke wisps rising above the flames
      const sm = new ParticleSystem("fu_firepot_smoke", low ? 18 : 34, scene);
      sm.particleTexture = smokeTex;
      sm.emitter = fireOrigin.add(new Vector3(0, 0.22, 0));
      sm.minEmitBox.set(-0.07, 0, -0.07);
      sm.maxEmitBox.set(0.07, 0.04, 0.07);
      sm.direction1 = new Vector3(-0.14, 0.8, -0.14);
      sm.direction2 = new Vector3(0.14, 1.15, 0.14);
      sm.minEmitPower = 0.18;
      sm.maxEmitPower = 0.34;
      sm.minLifeTime = 2.6;
      sm.maxLifeTime = 4.6;
      sm.addSizeGradient(0.0, 0.12);
      sm.addSizeGradient(0.5, 0.32);
      sm.addSizeGradient(1.0, 0.64);
      sm.addColorGradient(0.0, new Color4(0.32, 0.22, 0.14, 0.0));
      sm.addColorGradient(0.18, new Color4(0.28, 0.2, 0.14, 0.14));
      sm.addColorGradient(0.7, new Color4(0.2, 0.16, 0.13, 0.06));
      sm.addColorGradient(1.0, new Color4(0.16, 0.14, 0.12, 0.0));
      sm.minAngularSpeed = -0.45;
      sm.maxAngularSpeed = 0.45;
      sm.blendMode = ParticleSystem.BLENDMODE_STANDARD;
      sm.emitRate = this.smokeBaseRate;
      sm.start();
      this.smoke = sm;
    }
  }

  update(
    dt: number,
    tentLevel: number,
    hangingLevel: number,
    draught: Draught | null,
    eye?: Vector3,
  ): void {
    this.time += dt;
    const t = this.time;
    const distSq = eye ? Vector3.DistanceSquared(eye, this.basePos) : 0;
    const near = !eye || (distSq < 28 * 28 && eye.y <= 4.2);

    // Fire sinks down to glowing embers if A2-01's gust drops hangingLevel toward 0
    const fireLevel = Math.max(0, Math.min(1, hangingLevel * (0.45 + 0.55 * tentLevel)));
    const emberLevel = 0.35 + 0.65 * fireLevel;

    // Organic breathing charcoal thermal pulse
    const pulse =
      0.86 +
      0.11 * Math.sin(t * 2.6) +
      0.07 * Math.sin(t * 6.3 + 1.1) +
      0.05 * Math.cos(t * 11.7 + 0.4);
    this.emberMat.emissiveColor.set(
      1.25 * emberLevel * pulse,
      0.34 * emberLevel * pulse * (0.75 + 0.25 * fireLevel),
      0.04 * emberLevel,
    );
    this.coalGlowMat.emissiveColor.set(
      1.0 * emberLevel * pulse,
      0.44 * emberLevel * pulse,
      0.08 * emberLevel,
    );
    const glowScale = 0.88 + 0.18 * fireLevel + 0.06 * Math.sin(t * 8.4);
    this.coalGlowDisc.scaling.set(glowScale, 1, glowScale);

    // Respond smoothly to player draught + ambient breeze
    const targetGust = draught
      ? draught.at(this.basePos.x, this.basePos.y + 0.35, this.basePos.z)
      : 0;
    this.gust += (targetGust - this.gust) * Math.min(1, dt * (targetGust > this.gust ? 8 : 2));
    const swayX = Math.sin(t * 2.1) * 0.12 + Math.cos(t * 5.3) * 0.06;
    const swayZ = Math.cos(t * 1.7 + 0.8) * 0.12 + Math.sin(t * 4.7) * 0.06;
    let pushX = swayX;
    let pushZ = swayZ;
    if (draught && this.gust > 0.01) {
      const p = draught.push(this.basePos.x, this.basePos.z);
      pushX += p.x * this.gust * 0.65;
      pushZ += p.z * this.gust * 0.65;
    }

    const syncPs = (ps: ParticleSystem | null, rate: number) => {
      if (!ps) return;
      const eff = near ? rate : 0;
      ps.emitRate = eff;
      if (eff <= 0.05 && ps.isStarted() && ps.getActiveCount() === 0) ps.stop();
      else if (eff > 0.05 && !ps.isStarted()) ps.start();
    };

    const flameActive = fireLevel > 0.12 ? fireLevel : 0;
    if (this.mainFlames) {
      this.mainFlames.direction1.set(
        -0.14 + pushX,
        0.88 * (0.65 + 0.35 * fireLevel),
        -0.14 + pushZ,
      );
      this.mainFlames.direction2.set(0.14 + pushX, 1.32 * (0.65 + 0.35 * fireLevel), 0.14 + pushZ);
      this.mainFlames.gravity.set(pushX * 0.55, 0.42, pushZ * 0.55);
    }
    if (this.innerFlames) {
      this.innerFlames.direction1.set(-0.07 + pushX * 0.6, 0.85, -0.07 + pushZ * 0.6);
      this.innerFlames.direction2.set(0.07 + pushX * 0.6, 1.2, 0.07 + pushZ * 0.6);
    }
    if (this.sparks) {
      this.sparks.direction1.set(-0.35 + pushX * 1.2, 0.85, -0.35 + pushZ * 1.2);
      this.sparks.direction2.set(0.35 + pushX * 1.2, 1.55, 0.35 + pushZ * 1.2);
    }
    if (this.smoke) {
      this.smoke.direction1.set(-0.14 + pushX * 0.9, 0.8, -0.14 + pushZ * 0.9);
      this.smoke.direction2.set(0.14 + pushX * 0.9, 1.15, 0.14 + pushZ * 0.9);
    }

    syncPs(this.mainFlames, this.mainBaseRate * flameActive);
    syncPs(this.innerFlames, this.innerBaseRate * flameActive);
    syncPs(this.sparks, this.sparkBaseRate * (0.35 + 0.65 * fireLevel));
    syncPs(this.smoke, this.smokeBaseRate * (0.55 + 0.45 * fireLevel));
  }

  dispose(): void {
    this.mainFlames?.dispose(false);
    this.innerFlames?.dispose(false);
    this.sparks?.dispose(false);
    this.smoke?.dispose(false);
    this.flameTex?.dispose();
    this.sparkTex?.dispose();
    this.root.dispose();
    for (const m of this.materials) m.dispose(false, false);
    for (const t of this.textures) t.dispose();
  }
}

/** Organic feathered fire-wisp sprite (soft turbulent teardrop, zero hard cartoon polygon edges). */
function makeFlameWispTexture(scene: Scene): DynamicTexture {
  const size = 128;
  const tex = new DynamicTexture("T_fu_fire_wisp", { width: size, height: size }, scene, false);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, size, size);
  const rand = seededRandom(44219);
  // Soft elongated vertical teardrop core
  ctx.save();
  ctx.translate(size * 0.5, size * 0.62);
  ctx.scale(0.68, 1.18);
  const core = ctx.createRadialGradient(0, 0, 2, 0, -6, size * 0.38);
  core.addColorStop(0.0, "rgba(255,255,255,0.92)");
  core.addColorStop(0.32, "rgba(255,245,220,0.58)");
  core.addColorStop(0.68, "rgba(255,220,175,0.18)");
  core.addColorStop(1.0, "rgba(255,200,150,0.0)");
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  // Soft turbulent flame licks along upper tail so additive overlap reads like real licking fire
  for (let i = 0; i < 9; i++) {
    const u = i / 8;
    const cx = size * (0.5 + (rand() - 0.5) * 0.24 * (1 - u * 0.45));
    const cy = size * (0.72 - u * 0.46);
    const r = size * (0.22 - u * 0.1 + rand() * 0.05);
    const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
    const a = (0.26 - u * 0.14) * (0.8 + rand() * 0.4);
    g.addColorStop(0.0, `rgba(255,255,255,${a.toFixed(3)})`);
    g.addColorStop(0.55, `rgba(255,235,200,${(a * 0.4).toFixed(3)})`);
    g.addColorStop(1.0, "rgba(255,210,160,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }
  tex.hasAlpha = true;
  tex.update();
  return tex;
}

/** Bright pinpoint ember spark with soft warm bloom halo. */
function makeSparkTexture(scene: Scene): DynamicTexture {
  const size = 64;
  const tex = new DynamicTexture("T_fu_fire_spark", { width: size, height: size }, scene, false);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  g.addColorStop(0.0, "rgba(255,255,255,1.0)");
  g.addColorStop(0.22, "rgba(255,235,180,0.85)");
  g.addColorStop(0.55, "rgba(255,165,65,0.28)");
  g.addColorStop(1.0, "rgba(255,100,20,0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  tex.hasAlpha = true;
  tex.update();
  return tex;
}

/** Soft radial coal-bed glow texture for interior ember light bounce. */
function makeRadialGlowTexture(scene: Scene): DynamicTexture {
  const size = 64;
  const tex = new DynamicTexture("T_fu_coal_glow", { width: size, height: size }, scene, false);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
  g.addColorStop(0.0, "rgba(255,220,160,0.65)");
  g.addColorStop(0.5, "rgba(255,130,40,0.32)");
  g.addColorStop(1.0, "rgba(255,60,0,0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  tex.hasAlpha = true;
  tex.update();
  return tex;
}

/** Soft organic speckled ash-and-soot ground apron that feathers cleanly into dirt. */
function makeAshApronTexture(scene: Scene): DynamicTexture {
  const size = 128;
  const tex = new DynamicTexture("T_fu_ash_apron", { width: size, height: size }, scene, false);
  const ctx = tex.getContext();
  ctx.clearRect(0, 0, size, size);
  const g = ctx.createRadialGradient(64, 64, 18, 64, 64, 62);
  g.addColorStop(0.0, "rgba(42,36,31,0.88)");
  g.addColorStop(0.55, "rgba(56,49,43,0.48)");
  g.addColorStop(0.82, "rgba(44,38,34,0.16)");
  g.addColorStop(1.0, "rgba(35,30,26,0.0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const rand = seededRandom(88421);
  for (let i = 0; i < 160; i++) {
    const a = rand() * Math.PI * 2;
    const r = 16 + rand() * 38;
    const x = 64 + Math.cos(a) * r;
    const y = 64 + Math.sin(a) * r;
    const shade = 65 + Math.floor(rand() * 55);
    ctx.fillStyle = `rgba(${shade},${shade - 6},${shade - 10},${(0.28 * (1 - r / 60)).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, 0.8 + rand() * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
  tex.hasAlpha = true;
  tex.update();
  return tex;
}
