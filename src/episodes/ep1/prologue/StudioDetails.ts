import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { TelephoneCord } from "@/player/TelephoneCord";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { ParticleSystem } from "@babylonjs/core/Particles/particleSystem";
import "@babylonjs/core/Particles/particleSystemComponent";
import type { Scene } from "@babylonjs/core/scene";
import type { Area } from "@/core/areaLoader";
import { mergeStaticMeshes } from "@/render/staticBatcher";
import { seededRandom } from "@/audio/synth";
import { StudioBrandLibrary } from "./StudioKhmerLabels";
import { StudioKhmerProps } from "./StudioKhmerProps";
import { upgradeStudioLamps } from "./StudioLampUpgrades";
import { buildPorcelainTeaSetMeshes, createPorcelainTeaMaterials } from "../shared/PorcelainTeaSet";
import { Surfacer } from "../village/FuneralTextures";

/** Close-range studio craftsmanship. Existing anchors, colliders and story IDs remain authoritative. */
export class StudioDetails {
  /** How far the drawer pulls out: two thirds of its 0.42 m depth, so it stays on its runners. */
  readonly drawerTravel = 0.3;
  readonly matchbox: Mesh;
  private readonly walnut: PBRMaterial;
  private readonly drawerWood: PBRMaterial;
  private readonly brass: PBRMaterial;
  private readonly darkBrass: PBRMaterial;
  private readonly black: PBRMaterial;
  private readonly paper: PBRMaterial;
  private readonly ceramic: PBRMaterial;
  private readonly brands: StudioBrandLibrary;
  private readonly staticMeshes: Mesh[] = [];
  private batching = false;
  private cord!: TelephoneCord;
  private braidedTex: DynamicTexture | null = null;
  private braidedBump: DynamicTexture | null = null;
  private readonly dustMotes: {
    base: Vector3;
    size: number;
    phase: number;
    speed: number;
    ampX: number;
    ampY: number;
    ampZ: number;
    peak: number;
    x: number;
    y: number;
    z: number;
    alpha: number;
  }[] = [];
  private dustTime = 0;
  private stairBulbLight: PointLight | null = null;
  private stairConsoleLight: PointLight | null = null;
  private stairBulbMat: PBRMaterial | null = null;
  private stairGlassMat: PBRMaterial | null = null;

  constructor(
    private readonly scene: Scene,
    area: Area,
  ) {
    this.walnut = this.wood("polished_walnut", "#614334", 0.42);
    this.walnut.clearCoat.isEnabled = true;
    this.walnut.clearCoat.intensity = 0.28;
    this.walnut.clearCoat.roughness = 0.28;
    this.drawerWood = this.wood("drawer_cedar", "#a58a64", 0.76);
    this.brass = this.patinatedMetal();
    this.darkBrass = this.mat("oxidised_brass", "#7a6640", 0.52, 0.78);
    this.black = this.mat("ebonite", "#766e68", 0.34, 0.06);
    this.black.clearCoat.isEnabled = true;
    this.black.clearCoat.intensity = 0.44;
    this.black.clearCoat.roughness = 0.2;
    this.paper = this.mat("unbleached_paper", "#d8caa8", 0.94);
    this.ceramic = this.mat("glazed_ivory", "#dcd5c4", 0.32);
    this.ceramic.clearCoat.isEnabled = true;
    this.ceramic.clearCoat.intensity = 0.52;
    this.ceramic.clearCoat.roughness = 0.16;
    const surfacer = new Surfacer(this.scene);
    surfacer.dress(this.darkBrass, {
      map: "al_brass",
      worn: true,
      metres: 0.25,
      tint: "#987c4c",
      roughness: 0.52,
      metallic: 0.78,
      relief: 0.7,
    });
    surfacer.dress(this.black, {
      map: "st_ebonite",
      worn: true,
      metres: 0.22,
      tint: "#7a726c",
      roughness: 0.36,
      metallic: 0.06,
      relief: 0.55,
    });
    surfacer.dress(this.paper, {
      map: "vd_card",
      worn: true,
      metres: 0.3,
      tint: "#d8caa8",
      roughness: 0.94,
      relief: 0.55,
    });
    surfacer.dress(this.ceramic, {
      map: "al_porcelain",
      worn: true,
      metres: 0.25,
      tint: "#dcd5c4",
      roughness: 0.32,
      relief: 0.45,
    });
    this.brands = new StudioBrandLibrary(this.scene);
    this.enhanceStudioMaterials();
    upgradeStudioLamps(this.scene, this.braidedTex, this.braidedBump);
    const khmerProps = new StudioKhmerProps(this.scene, this.brands);
    this.staticMeshes.push(...khmerProps.staticMeshes);
    this.buildPhone(this.anchor(area, "interact_telephone"));
    this.buildDrawer(this.anchor(area, "interact_drawer"));
    const matchbox = scene.getMeshByName("matchbox");
    if (!(matchbox instanceof Mesh)) throw new Error("[Studio] missing matchbox");
    this.matchbox = matchbox;
    this.buildMatchbox();
    this.buildLetters();
    this.buildSketchbook();
    this.buildDownstairsView();
    this.buildDustMotes();
    this.batching = true;
    mergeStaticMeshes(this.staticMeshes, { cellSize: 12, planar: true });
  }

  private anchor(area: Area, name: string): TransformNode {
    const node = area.level.interactables.find((m) => m.name === name)?.node;
    if (!node) throw new Error(`[Studio] missing ${name}`);
    return node;
  }

  private mat(name: string, colour: string, roughness: number, metallic = 0): PBRMaterial {
    const mat = new PBRMaterial(`M_studio_${name}`, this.scene);
    mat.albedoColor = Color3.FromHexString(colour).toLinearSpace();
    mat.roughness = roughness;
    mat.metallic = metallic;
    mat.enableSpecularAntiAliasing = true;
    mat.maxSimultaneousLights = 8;
    return mat;
  }

  /**
   * Zero-draw-call PBR craftsmanship pass over the loaded studio interior GLB materials:
   * restores authentic metallic sheen on antique brass/nickel/copper hardware, French-polish
   * varnish on Indochine teak/rosewood/lacquer furniture, ceramic/tile glazes, optical glass
   * clarity, supple oiled leather, woven cloth grazing sheen, and vintage Bakelite grain.
   */
  private enhanceStudioMaterials(): void {
    const eboniteBump = this.makeMicroGrainBump("T_studio_ebonite_bump", 128, 9101, 14);
    const leatherBump = this.makeMicroGrainBump("T_studio_leather_bump", 128, 9102, 22);
    const braidedTex = (this.braidedTex = this.makeBraidedCordTexture("T_studio_braided_cord"));
    const braidedBump = (this.braidedBump = this.makeBraidedCordBump("T_studio_braided_cord_bump"));

    for (const mat of this.scene.materials) {
      if (!(mat instanceof PBRMaterial)) continue;
      mat.enableSpecularAntiAliasing = true;
      const n = mat.name;

      // 1. Hardware metals: GLB exported brass & nickel at metallic=0 (plastic-looking).
      // Keep _LM variants semi-metallic so baked lightmap diffuse stays rich while rims gleam.
      if (n === "M_brass_LM") {
        mat.metallic = 0.56;
        mat.roughness = 0.34;
        mat.environmentIntensity = 0.85;
      } else if (
        n === "M_brass" ||
        /^brass_(candleholders_0|pot_)/.test(n) ||
        n === "Lantern_01_brass"
      ) {
        if (!mat.metallicTexture) mat.metallic = 0.78;
        mat.roughness = Math.min(mat.roughness ?? 0.4, 0.36);
        mat.environmentIntensity = 0.9;
      } else if (n === "M_studio_nickel") {
        mat.metallic = 0.84;
        mat.roughness = 0.24;
        mat.environmentIntensity = 0.95;
      } else if (/^M_black_iron/.test(n) || /^M_studio_bath_copper/.test(n)) {
        mat.environmentIntensity = 0.72;
      } else if (/^M_studio_ebonite/.test(n)) {
        // Vintage 1932 moulded Bakelite/ebonite wall telephone & fittings.
        mat.roughness = 0.28;
        mat.metallic = 0.06;
        mat.clearCoat.isEnabled = true;
        mat.clearCoat.intensity = 0.48;
        mat.clearCoat.roughness = 0.22;
        if (!mat.bumpTexture) {
          mat.bumpTexture = eboniteBump;
          mat.bumpTexture.level = 0.14;
        }
      } else if (/^M_studio_braided_cord/.test(n)) {
        mat.albedoTexture = braidedTex;
        mat.albedoColor.set(1, 1, 1);
        mat.bumpTexture = braidedBump;
        mat.bumpTexture.level = 0.45;
        mat.roughness = 0.86;
      } else if (
        // 2. French-polished rosewood, red lacquer, carved Chinese furniture & picture frames.
        /^M_studio_rosewood/.test(n) ||
        /^M_studio_red_lacquer/.test(n) ||
        /^M_teak_veneer/.test(n) ||
        /^chinese_(armchair|sofa|tea_table)/.test(n) ||
        /^mantel_clock_01_LM$/.test(n) ||
        /^old_bed_frame_LM$/.test(n) ||
        /^M_studio_frame/.test(n) ||
        n === "standing_picture_frame_01" ||
        n === "wooden_candlestick"
      ) {
        const lacquer = /lacquer|rosewood|chinese_/.test(n);
        mat.clearCoat.isEnabled = true;
        mat.clearCoat.intensity = lacquer ? 0.38 : 0.24;
        mat.clearCoat.roughness = lacquer ? 0.24 : 0.36;
        mat.environmentIntensity = 0.72;
      } else if (
        // 3. Glazed porcelain, celadon, ceramic vases, enamelware & tiled surfaces.
        /porcelain|celadon|glaze|enamel|bowl_blue|ceramic_vase|ceramic_pot|bath_wall_tiles|bath_tile_trim/i.test(
          n,
        )
      ) {
        const highGloss = /porcelain|celadon|glaze|enamel|bowl_blue|bath_wall_tiles/i.test(n);
        mat.clearCoat.isEnabled = true;
        mat.clearCoat.intensity = highGloss ? 0.62 : 0.38;
        mat.clearCoat.roughness = highGloss ? 0.14 : 0.26;
        mat.environmentIntensity = 0.78;
      } else if (n === "M_studio_cement_tiles_LM" || n === "M_studio_bath_floor_LM") {
        // Worn waxed Indochine encaustic cement floor tiles softly catch warm lamps.
        mat.clearCoat.isEnabled = true;
        mat.clearCoat.intensity = n === "M_studio_bath_floor_LM" ? 0.26 : 0.16;
        mat.clearCoat.roughness = n === "M_studio_bath_floor_LM" ? 0.32 : 0.42;
      } else if (
        // 4. Optical glass & wet liquid surfaces (banker's shade, picture glass, ink, tea, water).
        /(_glass|^M_window_glass|^M_studio_water|^M_studio_bath_water|^M_studio_tea|^M_ink)/.test(
          n,
        ) &&
        !/frosted/i.test(n)
      ) {
        mat.clearCoat.isEnabled = true;
        mat.clearCoat.intensity = 0.85;
        mat.clearCoat.roughness = 0.06;
        mat.environmentIntensity = 1.05;
      } else if (
        // 5. Supple oiled leather on Sora's satchel, diary & vintage luggage.
        /leather|vintage_suitcase/i.test(n)
      ) {
        mat.clearCoat.isEnabled = true;
        mat.clearCoat.intensity = 0.18;
        mat.clearCoat.roughness = 0.44;
        if (!mat.bumpTexture) {
          mat.bumpTexture = leatherBump;
          mat.bumpTexture.level = 0.18;
        }
      } else if (/^M_studio_limewash/.test(n)) {
        // Keep aged limewash plaster authentically matte so close wall sconces cast a smooth glow
        // without greasy specular blotches on the render.
        mat.roughness = Math.max(mat.roughness ?? 0.9, 0.92);
        mat.specularIntensity = 0.22;
      } else if (
        // 6. Woven fabrics (krama, sampot, linen, rug, towels) — soft grazing-angle velvet sheen.
        /sampot|krama|M_linen|M_rug|towel_cotton|umbrella_cloth|mosquito_net/i.test(n)
      ) {
        mat.sheen.isEnabled = true;
        mat.sheen.intensity = 0.26;
        mat.sheen.roughness = 0.72;
      }
    }
  }

  private makeMicroGrainBump(
    name: string,
    size: number,
    seed: number,
    contrast: number,
  ): DynamicTexture {
    const tex = new DynamicTexture(name, size, this.scene, true);
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    const rand = seededRandom(seed);
    c.fillStyle = "rgb(128,128,255)";
    c.fillRect(0, 0, size, size);
    for (let i = 0; i < size * 18; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const dx = Math.round(128 + (rand() - 0.5) * contrast * 2);
      const dy = Math.round(128 + (rand() - 0.5) * contrast * 2);
      c.fillStyle = `rgb(${dx},${dy},248)`;
      c.fillRect(x, y, 1 + rand() * 2, 1 + rand() * 2);
    }
    tex.uScale = 6;
    tex.vScale = 6;
    tex.update();
    return tex;
  }

  /** Woven 1930s braided dark-mahogany textile flex texture for telephone & lamp cords. */
  private makeBraidedCordTexture(name: string): DynamicTexture {
    const tex = new DynamicTexture(name, { width: 128, height: 128 }, this.scene, true);
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    c.fillStyle = "#261d17";
    c.fillRect(0, 0, 128, 128);
    // Crisp diagonal diamond herringbone weave characteristic of 1930s braided cloth wire.
    c.lineWidth = 4;
    for (let i = -128; i < 256; i += 12) {
      c.strokeStyle = i % 24 === 0 ? "#3c2d23" : "#1a130f";
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i + 128, 128);
      c.stroke();

      c.strokeStyle = i % 24 === 0 ? "#35261d" : "#2d221b";
      c.beginPath();
      c.moveTo(i + 128, 0);
      c.lineTo(i, 128);
      c.stroke();
    }
    const rand = seededRandom(3284);
    for (let i = 0; i < 600; i++) {
      c.fillStyle = i % 2 ? "rgba(185,155,120,0.06)" : "rgba(0,0,0,0.12)";
      c.fillRect(rand() * 128, rand() * 128, 2, 1);
    }
    tex.uScale = 3;
    tex.vScale = 36;
    tex.update();
    return tex;
  }

  private makeBraidedCordBump(name: string): DynamicTexture {
    const tex = new DynamicTexture(name, { width: 128, height: 128 }, this.scene, true);
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    c.fillStyle = "rgb(128,128,255)";
    c.fillRect(0, 0, 128, 128);
    c.lineWidth = 3;
    for (let i = -128; i < 256; i += 12) {
      c.strokeStyle = "rgb(168,148,245)";
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i + 128, 128);
      c.stroke();
      c.strokeStyle = "rgb(92,148,245)";
      c.beginPath();
      c.moveTo(i + 128, 0);
      c.lineTo(i, 128);
      c.stroke();
    }
    tex.uScale = 3;
    tex.vScale = 36;
    tex.update();
    return tex;
  }

  /**
   * Subtle golden dust motes drifting slowly through the warm banker's lamp, writing sconce,
   * and back-room light pools (1 single-draw-call ParticleSystem replacing 18 billboard meshes).
   */
  private buildDustMotes(): void {
    const tex = new DynamicTexture("T_studio_dust_mote", 64, this.scene, true);
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    const g = c.createRadialGradient(32, 32, 1, 32, 32, 28);
    g.addColorStop(0, "rgba(255, 226, 172, 0.95)");
    g.addColorStop(0.35, "rgba(255, 206, 138, 0.42)");
    g.addColorStop(1, "rgba(255, 190, 120, 0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 64, 64);
    tex.hasAlpha = true;
    tex.update();

    const rand = seededRandom(193277);
    const anchors: [number, number, number, number][] = [
      // Around banker's lamp & drafting desk (front studio)
      [-2.0, 1.35, -1.25, 0.8],
      [-0.55, 1.45, -2.35, 0.65],
      [-2.85, 1.55, -3.45, 0.9],
      // Under airwell skylight & back bedroom
      [-1.85, 1.85, -7.8, 0.85],
      [-1.55, 1.75, -12.8, 0.95],
    ];
    const count = 18;
    for (let i = 0; i < count; i++) {
      const [ax, ay, az, spread] = anchors[i % anchors.length];
      const base = new Vector3(
        ax + (rand() - 0.5) * spread * 2,
        ay + (rand() - 0.5) * 0.65,
        az + (rand() - 0.5) * spread * 2,
      );
      const size = 0.007 + rand() * 0.008;
      this.dustMotes.push({
        base,
        size,
        phase: rand() * Math.PI * 2,
        speed: 0.35 + rand() * 0.45,
        ampX: 0.04 + rand() * 0.07,
        ampY: 0.03 + rand() * 0.05,
        ampZ: 0.04 + rand() * 0.07,
        peak: 0.14 + rand() * 0.16,
        x: base.x,
        y: base.y,
        z: base.z,
        alpha: 0.16,
      });
    }
    const ps = new ParticleSystem("studio_dust_motes", count, this.scene);
    ps.particleTexture = tex;
    ps.blendMode = ParticleSystem.BLENDMODE_ADD;
    ps.emitter = Vector3.Zero();
    ps.minLifeTime = 1e6;
    ps.maxLifeTime = 1e6;
    ps.emitRate = 0;
    ps.manualEmitCount = count;
    ps.minEmitPower = 0;
    ps.maxEmitPower = 0;
    ps.color1 = new Color4(1.0, 0.85, 0.62, 0.16);
    ps.color2 = new Color4(1.0, 0.85, 0.62, 0.16);
    ps.colorDead = new Color4(1.0, 0.85, 0.62, 0);
    ps.updateFunction = (particles) => {
      const motes = this.dustMotes;
      const n = Math.min(particles.length, motes.length);
      for (let i = 0; i < n; i++) {
        const p = particles[i];
        const m = motes[i];
        p.age = 0;
        p.position.set(m.x, m.y, m.z);
        p.size = m.size;
        p.color.set(1.0, 0.85, 0.62, m.alpha);
      }
    };
    ps.start();
    this.scene.onDisposeObservable.addOnce(() => {
      ps.dispose();
      tex.dispose();
    });
  }

  /** Animates subtle golden dust motes & keeps the downstairs stairwell pendant synced to house power. */
  updateAtmosphere(dt: number, lightLevel: number): void {
    this.dustTime += dt;
    const t = this.dustTime;
    const gain = Math.max(0.08, Math.min(1, lightLevel));
    for (let i = 0; i < this.dustMotes.length; i++) {
      const m = this.dustMotes[i];
      const p = t * m.speed + m.phase;
      m.x = m.base.x + Math.sin(p) * m.ampX;
      m.y = m.base.y + Math.sin(p * 0.72 + 1.1) * m.ampY;
      m.z = m.base.z + Math.cos(p * 0.86 + 0.5) * m.ampZ;
      const shimmer = 0.55 + 0.45 * Math.sin(p * 1.9 + m.phase);
      m.alpha = m.peak * shimmer * gain;
    }
    // Downstairs pendant & console table lamp flicker softly and dim with the shophouse supply,
    // while the rainy Phnom Penh streetlamp glow behind the distant French foyer doors stays alive.
    if (this.stairBulbLight) {
      const hum = 0.96 + 0.025 * Math.sin(t * 9.7) + 0.015 * Math.sin(t * 23.1);
      const electric = Math.max(0.06, lightLevel);
      this.stairBulbLight.intensity = 7.2 * electric * hum;
      if (this.stairConsoleLight) {
        this.stairConsoleLight.intensity = 2.6 * electric * (0.97 + 0.03 * Math.cos(t * 6.4));
      }
      if (this.stairBulbMat) {
        this.stairBulbMat.emissiveColor.set(
          1.5 * electric * hum,
          0.98 * electric * hum,
          0.46 * electric * hum,
        );
      }
    }
    if (this.stairGlassMat) {
      const rainPulse = 0.94 + 0.06 * Math.sin(t * 1.8);
      const glow = (0.48 + 0.24 * gain) * rainPulse;
      this.stairGlassMat.emissiveColor.set(0.84 * glow, 0.78 * glow, 0.7 * glow);
    }
  }

  /**
   * Clones an existing Poly Haven PBR material from the studio GLB without its upstairs
   * baked lightmap so downstairs architecture shares identical photorealistic texture quality.
   */
  private cloneStudioMat(
    sourceBase: string,
    name: string,
    opts?: { tint?: Color3; roughness?: number; clearCoat?: number },
  ): PBRMaterial {
    const src = this.scene.materials.find(
      (m): m is PBRMaterial =>
        m instanceof PBRMaterial && (m.name === sourceBase || m.name === `${sourceBase}_LM`),
    );
    if (!src) {
      return this.mat(name, "#5a4d3f", opts?.roughness ?? 0.78);
    }
    const mat = src.clone(`M_downstairs_${name}`);
    mat.lightmapTexture = null;
    mat.useLightmapAsShadowmap = false;
    mat.maxSimultaneousLights = 8;
    mat.enableSpecularAntiAliasing = true;
    mat.environmentIntensity = 0.42;
    if (opts?.tint) mat.albedoColor = opts.tint.clone();
    if (opts?.roughness !== undefined) mat.roughness = opts.roughness;
    if (opts?.clearCoat !== undefined) {
      mat.clearCoat.isEnabled = opts.clearCoat > 0;
      mat.clearCoat.intensity = opts.clearCoat;
      mat.clearCoat.roughness = 0.26;
    }
    return mat;
  }

  /** Scales a mesh's UV coordinates in place so boxes/planes preserve crisp world-scale tiling. */
  private scaleUVs(mesh: Mesh, su: number, sv: number): Mesh {
    const uv = mesh.getVerticesData(VertexBuffer.UVKind);
    if (uv) {
      for (let i = 0; i < uv.length; i += 2) {
        uv[i] *= su;
        uv[i + 1] *= sv;
      }
      mesh.setVerticesData(VertexBuffer.UVKind, uv);
    }
    return mesh;
  }

  /**
   * Opens up the dead-end stairwell wall (`stair_well_wall_north`) into a real, walkable-scale
   * 3D 1932 Phnom Penh ground-floor shophouse foyer & parlor visible straight down the stairs:
   * - Full 16-step wooden staircase descending cleanly from y=0 down to the ground floor (y=-3.04)
   *   with worn brass nosings, correctly sloped teak handrail (`-slope`) & lower turned balustrade
   * - Real 3D downstairs shophouse vestibule extending 4.5 m beyond the stairwell (`z=-9.05..-13.6`)
   *   and opening west into the ground-floor parlor (`x=-4.60..-1.55`), clad in cloned studio
   *   Poly Haven encaustic cement tiles, aged limewash plaster, colonial dado & exposed timber joists
   * - Tall 2.4 m French-colonial glass shopfront doors + fanlight & green louvered shutter window
   *   at the far north wall showing rainy Phnom Penh streetlamps and monsoon night mist
   * - Lived-in ground-floor furnishings: crimson runner rug, carved teak console table with glowing
   *   table lamp & tied ledgers, framed wall mirror, stoneware umbrella crock + parasol, teak bench,
   *   wall coat pegs with krama, and a hanging enamel stairwell pendant with warm-vs-cool depth lighting
   */
  private buildDownstairsView(): void {
    // 1. Open the dead-end stairwell north wall so players actually see through into the ground floor.
    for (const mesh of this.scene.meshes) {
      if (mesh.name === "stair_well_wall_north" || mesh.name.startsWith("stair_well_wall_north_")) {
        mesh.setEnabled(false);
        mesh.isVisible = false;
      }
    }

    const root = new TransformNode("studio_downstairs_view", this.scene);

    // Real studio Poly Haven PBR materials cloned without the upstairs lightmap
    const tileFloorMat = this.cloneStudioMat("M_studio_cement_tiles", "cement_tiles", {
      tint: new Color3(0.92, 0.88, 0.82),
      roughness: 0.36,
      clearCoat: 0.34,
    });
    const plasterMat = this.cloneStudioMat("M_studio_limewash", "limewash", {
      tint: new Color3(0.92, 0.84, 0.68),
      roughness: 0.88,
    });
    const dadoMat = this.cloneStudioMat("M_studio_dado_paint", "dado", {
      tint: new Color3(0.46, 0.5, 0.42),
      roughness: 0.82,
    });
    const treadMat = this.cloneStudioMat("M_studio_stair_treads", "stair_treads", {
      tint: new Color3(0.76, 0.64, 0.52),
      roughness: 0.58,
      clearCoat: 0.14,
    });
    const teakMat = this.cloneStudioMat("M_teak_veneer", "teak", {
      tint: new Color3(0.62, 0.46, 0.34),
      roughness: 0.42,
      clearCoat: 0.28,
    });
    const darkWoodMat = this.cloneStudioMat("M_dark_wood", "dark_wood", {
      tint: new Color3(0.42, 0.3, 0.22),
      roughness: 0.52,
      clearCoat: 0.18,
    });
    const ceilingMat = this.cloneStudioMat("M_studio_ceiling", "ceiling", {
      tint: new Color3(0.54, 0.44, 0.34),
      roughness: 0.72,
    });
    const shutterMat = this.cloneStudioMat("M_studio_shutter", "shutter", {
      tint: new Color3(0.46, 0.54, 0.44),
      roughness: 0.68,
    });
    const jarMat = this.cloneStudioMat("M_studio_jar_glaze", "jar_glaze", {
      tint: new Color3(0.26, 0.2, 0.13),
      roughness: 0.2,
      clearCoat: 0.75,
    });
    const dsSurf = new Surfacer(this.scene);
    const rugClothMat = this.mat("downstairs_runner_rug", "#d8cfc0", 0.94, 0);
    dsSurf.dress(rugClothMat, {
      map: "st_runner_rug",
      worn: true,
      metres: 0,
      tint: "#d8cfc0",
      roughness: 0.94,
      relief: 0.9,
      sheen: "#5a221c",
    });
    const iron = this.mat("downstairs_iron", "#343230", 0.56, 0.78);
    dsSurf.dress(iron, {
      map: "vd_hardware",
      worn: true,
      metres: 0.3,
      tint: "#383532",
      roughness: 0.58,
      metallic: 0.78,
      relief: 0.85,
    });
    const enamelShade = this.mat("downstairs_enamel_shade", "#345c46", 0.32, 0.18);
    dsSurf.dress(enamelShade, {
      map: "vd_enamel",
      worn: true,
      metres: 0.28,
      tint: "#34604a",
      roughness: 0.34,
      metallic: 0.14,
      relief: 0.55,
    });
    enamelShade.clearCoat.isEnabled = true;
    enamelShade.clearCoat.intensity = 0.55;
    enamelShade.clearCoat.roughness = 0.18;
    const cord = this.mat("downstairs_cord", "#2b211a", 0.88, 0);
    if (this.braidedTex) {
      cord.albedoTexture = this.braidedTex;
      cord.albedoColor = Color3.White();
    }
    if (this.braidedBump) {
      cord.bumpTexture = this.braidedBump;
      cord.bumpTexture.level = 0.45;
    }

    // 14-step shophouse flight (rise 0.19 m x 14 = 2.66 m) opening straight onto the ground-floor
    // entrance hall & western parlor cleanly inside the player's stair-gate sightline.
    const floorY = -2.66;
    const ceilY = -0.06;
    // Flush underneath the inner edge of `floor_hall_border_e` (x=-4.50) — zero seam & zero clipping!
    const wallEastX = -4.505;
    const wallWestX = -1.55;
    const wallNorthZ = -12.65;
    const stairCx = -3.975;
    // Correct Babylon LH slope around +X: negative angle tilts south (+Z) UP and north (-Z) DOWN.
    const slope = -Math.atan2(0.19, 0.25);

    // 2. Continue the wooden staircase cleanly from step 8 (z=-9.0, y=-1.52) down to step 12 (y=-2.47),
    //    then drop via the final riser cleanly onto the ground-floor tile slab at y=-2.66 (zero seam!).
    for (let i = 8; i < 13; i++) {
      const zFront = -(7.0 + i * 0.25);
      const yTop = -0.19 * (i + 1);
      this.scaleUVs(
        this.box(
          root,
          `downstairs_tread_${i}`,
          [1.06, 0.036, 0.27],
          [stairCx, yTop - 0.018, zFront - 0.135],
          treadMat,
        ),
        1.2,
        0.4,
      );
      this.box(
        root,
        `downstairs_riser_${i}`,
        [1.06, 0.156, 0.022],
        [stairCx, yTop + 0.078, zFront - 0.011],
        darkWoodMat,
      );
    }
    // Final bottom riser dropping cleanly from step 12 (y=-2.47) down to the tile floor (y=-2.66)
    this.box(
      root,
      "downstairs_riser_bottom",
      [1.06, 0.19, 0.024],
      [stairCx, floorY + 0.095, -10.26],
      darkWoodMat,
    );
    // Worn antique brass nosing strips flush along all 13 descending steps (0..12) so every tread catches warm light.
    for (let i = 0; i < 13; i++) {
      const sy = -0.19 * (i + 1) + 0.0025;
      const sz = -(7.0 + i * 0.25) - 0.013;
      this.box(
        root,
        `downstairs_nosing_${i}`,
        [1.02, 0.007, 0.022],
        [stairCx, sy, sz],
        this.darkBrass,
      );
    }

    // 3. Dark-teak floor-edge fascia trim sealing the cut edge of `floor_hall_border_e` cleanly,
    //    plus a sloping east-wall handrail mounted cleanly BELOW the slab edge (zero floor clipping!)
    //    from z=-7.88, y=-0.16 down to the bottom step (z=-10.48, y=-2.14).
    this.box(
      root,
      "downstairs_east_floor_trim",
      [0.032, 0.068, 2.08],
      [wallEastX + 0.008, -0.032, -8.02],
      darkWoodMat,
    );
    const railDz = 2.6;
    const railDy = railDz * (0.19 / 0.25);
    const railLen = Math.hypot(railDz, railDy);
    const railStartZ = -7.88;
    const railStartY = -0.16;
    const eastRail = this.box(
      root,
      "downstairs_east_handrail",
      [0.042, 0.046, railLen],
      [wallEastX + 0.062, railStartY - railDy / 2, railStartZ - railDz / 2],
      teakMat,
    );
    eastRail.rotation.x = slope;
    // Wrought-iron return brackets solidly anchored into the continuous east stairwell wall
    for (const frac of [0.06, 0.5, 0.94]) {
      const bz = railStartZ - frac * railDz;
      const by = railStartY - frac * railDy;
      this.box(
        root,
        "downstairs_rail_arm",
        [0.056, 0.02, 0.02],
        [wallEastX + 0.034, by - 0.032, bz],
        iron,
      );
      this.box(
        root,
        "downstairs_rail_plate",
        [0.012, 0.068, 0.042],
        [wallEastX + 0.01, by - 0.04, bz],
        iron,
      );
    }
    // Continuous sloping dark-teak wall stringer along the east edge of all 14 steps
    const strDz = 3.5;
    const strDy = strDz * (0.19 / 0.25);
    const eastStringer = this.box(
      root,
      "downstairs_east_stringer",
      [0.024, 0.22, Math.hypot(strDz, strDy) + 0.1],
      [wallEastX + 0.015, -0.12 - strDy / 2, -7.02 - strDz / 2],
      darkWoodMat,
    );
    eastStringer.rotation.x = slope;

    // 4. Open lower stair balustrade & carved newel post along the west stair edge (z=-9.05..-10.50)
    //    separating the descending stairs from the open ground-floor parlor to the west.
    const lowRailLen = Math.hypot(1.45, 1.12);
    const lowRail = this.box(
      root,
      "downstairs_west_handrail",
      [0.056, 0.052, lowRailLen],
      [-3.44, -1.24, -9.78],
      teakMat,
    );
    lowRail.rotation.x = slope;
    const lowStringer = this.box(
      root,
      "downstairs_west_stringer",
      [0.044, 0.24, lowRailLen + 0.14],
      [-3.44, -2.1, -9.78],
      darkWoodMat,
    );
    lowStringer.rotation.x = slope;
    for (let k = 0; k < 8; k++) {
      const f = (k + 0.5) / 8;
      const bz = -9.12 - f * 1.32;
      const stepY = -1.62 - f * 1.0;
      this.cylinder(
        root,
        `downstairs_baluster_${k}`,
        0.024,
        0.84,
        [-3.44, stepY + 0.42, bz],
        teakMat,
        0.02,
      );
    }
    this.box(
      root,
      "downstairs_newel_post",
      [0.105, 1.04, 0.105],
      [-3.44, floorY + 0.52, -10.5],
      teakMat,
    );
    this.box(
      root,
      "downstairs_newel_cap",
      [0.125, 0.032, 0.125],
      [-3.44, floorY + 1.05, -10.5],
      teakMat,
    );
    this.box(
      root,
      "downstairs_understair_wall",
      [0.05, 1.48, 2.05],
      [-3.44, floorY + 0.74, -8.02],
      dadoMat,
    );

    // 5. Real 3D Ground-Floor Shophouse Architecture (1:1 20 cm Encaustic Tiles, Joist Ceiling, Walls)
    const floorW = wallWestX - wallEastX; // 2.955 m
    const floorD = -8.9 - wallNorthZ; // 3.75 m
    const roomCx = (wallEastX + wallWestX) / 2;
    const roomCz = (-8.9 + wallNorthZ) / 2;
    const groundFloor = this.attach(
      CreatePlane("studio_downstairs_floor", { width: floorW, height: floorD }, this.scene),
      root,
      [roomCx, floorY, roomCz],
      tileFloorMat,
    );
    groundFloor.rotation.x = Math.PI / 2;
    // Exact 0.8 m per 4x4 tile map matching the upstairs encaustic cement tiles 1:1 (20 cm each)!
    this.scaleUVs(groundFloor, floorW / 0.8, floorD / 0.8);

    const ceilD = -9.05 - wallNorthZ;
    const ceilCz = (-9.05 + wallNorthZ) / 2;
    const groundCeil = this.attach(
      CreatePlane("studio_downstairs_ceiling", { width: floorW, height: ceilD }, this.scene),
      root,
      [roomCx, ceilY, ceilCz],
      ceilingMat,
    );
    groundCeil.rotation.x = -Math.PI / 2;
    this.scaleUVs(groundCeil, floorW / 1.6, ceilD / 1.6);

    // Solid stairwell header beam sealing flush up to y=-0.005 (zero dark gap at slab edge!)
    this.box(
      root,
      "downstairs_header_beam",
      [floorW, 0.2, 0.18],
      [roomCx, -0.105, -9.09],
      darkWoodMat,
    );
    for (let j = 0; j < 6; j++) {
      const jz = -9.65 - j * 0.58;
      this.box(
        root,
        `downstairs_joist_${j}`,
        [floorW, 0.12, 0.085],
        [roomCx, ceilY - 0.06, jz],
        darkWoodMat,
      );
    }
    this.box(
      root,
      "downstairs_arch_pilaster",
      [0.13, 2.66, 0.13],
      [-3.44, floorY + 1.33, -9.06],
      darkWoodMat,
    );
    this.box(root, "downstairs_arch_corbel", [0.18, 0.085, 0.18], [-3.44, -0.22, -9.06], teakMat);

    const buildWall = (
      id: string,
      len: number,
      pos: [number, number, number],
      rotY: number,
      topY = ceilY,
    ) => {
      const dadoH = 0.96;
      const upperH = Math.max(0.1, topY - (floorY + dadoH));
      const base = this.box(
        root,
        `${id}_skirting`,
        [len, 0.13, 0.032],
        [pos[0], floorY + 0.065, pos[2]],
        darkWoodMat,
      );
      base.rotation.y = rotY;
      const dadoMesh = this.scaleUVs(
        this.box(
          root,
          `${id}_dado`,
          [len, dadoH, 0.02],
          [pos[0], floorY + dadoH / 2, pos[2]],
          dadoMat,
        ),
        len / 1.5,
        dadoH / 1.5,
      );
      dadoMesh.rotation.y = rotY;
      const rail = this.box(
        root,
        `${id}_dado_rail`,
        [len, 0.04, 0.036],
        [pos[0], floorY + dadoH, pos[2]],
        teakMat,
      );
      rail.rotation.y = rotY;
      const upper = this.scaleUVs(
        this.box(
          root,
          `${id}_upper`,
          [len, upperH, 0.02],
          [pos[0], floorY + dadoH + upperH / 2, pos[2]],
          plasterMat,
        ),
        len / 1.8,
        upperH / 1.8,
      );
      upper.rotation.y = rotY;
    };

    // ONE seamless unbroken east wall from stair head (z=-6.98) straight to far north facade (z=-12.65)
    // flush under `floor_hall_border_e` (topY=-0.045) — eliminates the vertical seam 100%!
    buildWall("downstairs_wall_east", 5.7, [wallEastX, 0, -9.82], -Math.PI / 2, -0.045);
    buildWall("downstairs_wall_west_parlor", 3.65, [wallWestX, 0, -10.85], Math.PI / 2, ceilY);
    buildWall("downstairs_wall_south_parlor", 1.92, [-2.5, 0, -9.06], 0, ceilY);
    buildWall("downstairs_wall_north_e", 0.08, [-4.46, 0, wallNorthZ], Math.PI, ceilY);
    buildWall("downstairs_wall_north_mid", 0.48, [-3.16, 0, wallNorthZ], Math.PI, ceilY);
    buildWall("downstairs_wall_north_w", 0.36, [-1.73, 0, wallNorthZ], Math.PI, ceilY);
    this.scaleUVs(
      this.box(
        root,
        "downstairs_north_door_head",
        [1.08, 0.44, 0.04],
        [-3.94, -0.28, wallNorthZ],
        plasterMat,
      ),
      1.0,
      0.4,
    );
    this.scaleUVs(
      this.box(
        root,
        "downstairs_north_win_head",
        [1.02, 0.72, 0.04],
        [-2.42, -0.42, wallNorthZ],
        plasterMat,
      ),
      1.0,
      0.7,
    );
    this.scaleUVs(
      this.box(
        root,
        "downstairs_north_win_sill_wall",
        [1.02, 0.82, 0.04],
        [-2.42, floorY + 0.41, wallNorthZ],
        dadoMat,
      ),
      1.0,
      0.7,
    );

    // 6. Far North Street Doors (z=-12.61) — glass panes starting low (0.48 m off floor) so the
    //    glowing rainy Phnom Penh streetlamp & cool monsoon night light shine straight up the stair sightline!
    const glassTex = new DynamicTexture(
      "T_studio_downstairs_glass",
      { width: 512, height: 768 },
      this.scene,
      true,
    );
    const gc = glassTex.getContext() as unknown as CanvasRenderingContext2D;
    const grand = seededRandom(193299);
    const sky = gc.createLinearGradient(0, 0, 0, 768);
    sky.addColorStop(0, "#0e1726");
    sky.addColorStop(0.32, "#19293e");
    sky.addColorStop(0.62, "#2b3744");
    sky.addColorStop(0.84, "#3b2f24");
    sky.addColorStop(1, "#14171c");
    gc.fillStyle = sky;
    gc.fillRect(0, 0, 512, 768);
    const lampHalo = gc.createRadialGradient(280, 380, 14, 280, 380, 210);
    lampHalo.addColorStop(0, "rgba(255, 228, 160, 0.96)");
    lampHalo.addColorStop(0.26, "rgba(238, 174, 94, 0.58)");
    lampHalo.addColorStop(0.62, "rgba(110, 118, 138, 0.24)");
    lampHalo.addColorStop(1, "rgba(22, 32, 48, 0)");
    gc.fillStyle = lampHalo;
    gc.fillRect(20, 100, 480, 540);
    const wetRoad = gc.createRadialGradient(275, 640, 14, 275, 640, 180);
    wetRoad.addColorStop(0, "rgba(235, 186, 114, 0.54)");
    wetRoad.addColorStop(0.5, "rgba(88, 118, 158, 0.28)");
    wetRoad.addColorStop(1, "rgba(16, 20, 26, 0)");
    gc.fillStyle = wetRoad;
    gc.fillRect(60, 460, 420, 308);
    gc.fillStyle = "rgba(10, 14, 20, 0.52)";
    gc.fillRect(0, 0, 48, 768);
    gc.fillRect(464, 0, 48, 768);
    for (let x = 0; x < 512; x += 10) {
      gc.fillStyle = x % 20 === 0 ? "rgba(220,234,250,0.05)" : "rgba(8,12,18,0.08)";
      gc.fillRect(x, 0, 4, 768);
    }
    gc.strokeStyle = "rgba(210, 228, 248, 0.24)";
    gc.lineWidth = 1.4;
    for (let i = 0; i < 95; i++) {
      const rx = grand() * 512;
      const ry = grand() * 768;
      const len = 26 + grand() * 74;
      gc.beginPath();
      gc.moveTo(rx, ry);
      gc.lineTo(rx - len * 0.08, ry + len);
      gc.stroke();
    }
    glassTex.update();

    const stairGlass = new PBRMaterial("M_downstairs_street_glass", this.scene);
    stairGlass.albedoTexture = glassTex;
    stairGlass.emissiveTexture = glassTex;
    stairGlass.emissiveColor = new Color3(0.72, 0.68, 0.62);
    stairGlass.roughness = 0.16;
    stairGlass.metallic = 0.04;
    stairGlass.clearCoat.isEnabled = true;
    stairGlass.clearCoat.intensity = 0.82;
    stairGlass.clearCoat.roughness = 0.1;
    stairGlass.maxSimultaneousLights = 8;
    this.stairGlassMat = stairGlass;

    const doorZ = wallNorthZ + 0.04;
    const doorCx = -3.94;
    const doorBaseY = floorY;
    this.box(
      root,
      "downstairs_door_jamb_e",
      [0.075, 2.22, 0.08],
      [doorCx - 0.5, doorBaseY + 1.11, doorZ],
      teakMat,
    );
    this.box(
      root,
      "downstairs_door_jamb_w",
      [0.075, 2.22, 0.08],
      [doorCx + 0.5, doorBaseY + 1.11, doorZ],
      teakMat,
    );
    this.box(
      root,
      "downstairs_door_head",
      [1.08, 0.08, 0.09],
      [doorCx, doorBaseY + 2.2, doorZ],
      teakMat,
    );
    this.box(
      root,
      "downstairs_door_transom",
      [0.96, 0.055, 0.07],
      [doorCx, doorBaseY + 1.82, doorZ],
      teakMat,
    );
    this.box(
      root,
      "downstairs_door_lower",
      [0.94, 0.48, 0.044],
      [doorCx, doorBaseY + 0.24, doorZ],
      teakMat,
    );
    for (const px of [doorCx - 0.22, doorCx + 0.22]) {
      this.box(
        root,
        "downstairs_door_panel",
        [0.34, 0.3, 0.02],
        [px, doorBaseY + 0.25, doorZ + 0.025],
        darkWoodMat,
      );
    }
    this.box(
      root,
      "downstairs_door_stile",
      [0.052, 2.16, 0.056],
      [doorCx, doorBaseY + 1.08, doorZ + 0.008],
      teakMat,
    );
    for (const my of [doorBaseY + 0.92, doorBaseY + 1.38]) {
      this.box(
        root,
        "downstairs_door_muntin",
        [0.94, 0.022, 0.032],
        [doorCx, my, doorZ + 0.01],
        teakMat,
      );
    }
    for (const mx of [doorCx - 0.23, doorCx + 0.23]) {
      this.box(
        root,
        "downstairs_fan_muntin",
        [0.02, 0.34, 0.028],
        [mx, doorBaseY + 2.0, doorZ + 0.01],
        teakMat,
      );
    }
    const doorGlass = this.attach(
      CreatePlane("studio_downstairs_door_glass", { width: 0.92, height: 1.7 }, this.scene),
      root,
      [doorCx, doorBaseY + 1.33, doorZ - 0.008],
      stairGlass,
    );
    doorGlass.rotation.y = Math.PI;
    this.cylinder(
      root,
      "downstairs_espagnolette",
      0.011,
      1.78,
      [doorCx + 0.03, doorBaseY + 0.92, doorZ + 0.036],
      this.brass,
    );
    this.box(
      root,
      "downstairs_door_handle",
      [0.09, 0.02, 0.03],
      [doorCx + 0.07, doorBaseY + 0.94, doorZ + 0.048],
      this.brass,
    );

    const winCx = -2.42;
    this.box(
      root,
      "downstairs_win_frame_l",
      [0.06, 1.08, 0.07],
      [winCx - 0.48, floorY + 1.34, doorZ],
      teakMat,
    );
    this.box(
      root,
      "downstairs_win_frame_r",
      [0.06, 1.08, 0.07],
      [winCx + 0.48, floorY + 1.34, doorZ],
      teakMat,
    );
    this.box(
      root,
      "downstairs_win_sill",
      [1.06, 0.05, 0.1],
      [winCx, floorY + 0.81, doorZ + 0.02],
      teakMat,
    );
    this.box(
      root,
      "downstairs_win_head",
      [1.06, 0.06, 0.08],
      [winCx, floorY + 1.86, doorZ],
      teakMat,
    );
    const winGlass = this.attach(
      CreatePlane("studio_downstairs_win_glass", { width: 0.9, height: 1.0 }, this.scene),
      root,
      [winCx, floorY + 1.34, doorZ - 0.015],
      stairGlass,
    );
    winGlass.rotation.y = Math.PI;
    for (let s = 0; s < 10; s++) {
      const slat = this.box(
        root,
        `downstairs_win_slat_${s}`,
        [0.88, 0.045, 0.016],
        [winCx, floorY + 0.91 + s * 0.095, doorZ + 0.012],
        shutterMat,
      );
      slat.rotation.x = 0.45;
    }

    // 7. Lived-In 1932 Ground-Floor Furnishings composed right inside the stair-gate sightline!
    this.box(
      root,
      "downstairs_runner_rug",
      [0.82, 0.012, 1.85],
      [doorCx + 0.04, floorY + 0.006, -11.52],
      rugClothMat,
    );
    this.box(
      root,
      "downstairs_rug_trim_s",
      [0.84, 0.013, 0.03],
      [doorCx + 0.04, floorY + 0.0065, -10.59],
      darkWoodMat,
    );
    this.box(
      root,
      "downstairs_rug_trim_n",
      [0.84, 0.013, 0.03],
      [doorCx + 0.04, floorY + 0.0065, -12.45],
      darkWoodMat,
    );

    // Carved dark-teak entryway console table against the east foyer wall (x=-4.29, z=-11.42)
    const consX = wallEastX + 0.22;
    const consZ = -11.42;
    const consH = 0.76;
    this.box(
      root,
      "downstairs_console_top",
      [0.42, 0.036, 0.96],
      [consX, floorY + consH, consZ],
      teakMat,
    );
    this.box(
      root,
      "downstairs_console_apron",
      [0.36, 0.1, 0.88],
      [consX, floorY + consH - 0.068, consZ],
      darkWoodMat,
    );
    this.box(
      root,
      "downstairs_console_shelf",
      [0.34, 0.024, 0.86],
      [consX, floorY + 0.2, consZ],
      darkWoodMat,
    );
    for (const [lx, lz] of [
      [-0.16, -0.41],
      [0.16, -0.41],
      [-0.16, 0.41],
      [0.16, 0.41],
    ]) {
      this.box(
        root,
        "downstairs_console_leg",
        [0.042, consH, 0.042],
        [consX + lx, floorY + consH / 2, consZ + lz],
        teakMat,
      );
    }
    for (const pz of [-0.2, 0.2]) {
      this.box(
        root,
        "downstairs_console_pull",
        [0.016, 0.016, 0.056],
        [consX + 0.185, floorY + consH - 0.068, consZ + pz],
        this.brass,
      );
    }
    const tLampY = floorY + consH + 0.018;
    const tLampZ = consZ - 0.24;
    this.cylinder(
      root,
      "downstairs_tlamp_base",
      0.105,
      0.15,
      [consX, tLampY + 0.075, tLampZ],
      jarMat,
      0.06,
    );
    this.cylinder(
      root,
      "downstairs_tlamp_stem",
      0.022,
      0.075,
      [consX, tLampY + 0.18, tLampZ],
      this.brass,
    );
    const shadeMat = new PBRMaterial("M_downstairs_lamp_shade", this.scene);
    shadeMat.albedoColor = new Color3(0.95, 0.82, 0.58);
    shadeMat.emissiveColor = new Color3(0.88, 0.6, 0.28);
    shadeMat.roughness = 0.72;
    shadeMat.maxSimultaneousLights = 8;
    this.cylinder(
      root,
      "downstairs_tlamp_shade",
      0.23,
      0.16,
      [consX, tLampY + 0.27, tLampZ],
      shadeMat,
      0.125,
    );
    const bookRed = this.mat("downstairs_ledger_red", "#5c1f1a", 0.78);
    const bookBlue = this.mat("downstairs_ledger_blue", "#1f2e3b", 0.8);
    this.box(
      root,
      "downstairs_ledger_1",
      [0.21, 0.034, 0.28],
      [consX, tLampY + 0.017, consZ + 0.2],
      bookRed,
    );
    const led2 = this.box(
      root,
      "downstairs_ledger_2",
      [0.19, 0.028, 0.25],
      [consX, tLampY + 0.048, consZ + 0.21],
      bookBlue,
    );
    led2.rotation.y = 0.14;
    // Glazed porcelain catch-all bowl & folded mail letter on the visible near corner of the console
    this.cylinder(
      root,
      "downstairs_console_bowl",
      0.13,
      0.045,
      [consX + 0.03, tLampY + 0.022, consZ + 0.34],
      this.ceramic,
      0.16,
    );
    const mail = this.box(
      root,
      "downstairs_console_mail",
      [0.14, 0.006, 0.1],
      [consX - 0.02, tLampY + 0.004, consZ + 0.04],
      this.paper,
    );
    mail.rotation.y = -0.22;
    // Neat pair of wooden/leather sandals resting cleanly on the bare cement tiles beside the bottom step
    const sandalMat = this.mat("downstairs_sandals", "#3b2318", 0.62);
    for (const [sx, sz, srot] of [
      [-4.34, -10.42, 0.14],
      [-4.22, -10.45, -0.09],
    ]) {
      const s = this.box(
        root,
        "downstairs_sandal",
        [0.082, 0.022, 0.22],
        [sx, floorY + 0.011, sz],
        sandalMat,
      );
      s.rotation.y = srot;
    }

    const mirrorMat = this.mat("downstairs_mirror", "#6b665d", 0.1, 0.88);
    mirrorMat.environmentIntensity = 0.9;
    this.box(
      root,
      "downstairs_mirror_frame",
      [0.034, 0.78, 0.58],
      [wallEastX + 0.022, floorY + 1.48, consZ],
      teakMat,
    );
    const mirrorPane = this.attach(
      CreatePlane("studio_downstairs_mirror_pane", { width: 0.48, height: 0.68 }, this.scene),
      root,
      [wallEastX + 0.042, floorY + 1.48, consZ],
      mirrorMat,
    );
    mirrorPane.rotation.y = -Math.PI / 2;

    this.cylinder(
      root,
      "downstairs_jar_body",
      0.21,
      0.44,
      [-3.38, floorY + 0.22, -12.18],
      jarMat,
      0.25,
    );
    this.cylinder(
      root,
      "downstairs_jar_rim",
      0.27,
      0.036,
      [-3.38, floorY + 0.44, -12.18],
      jarMat,
      0.26,
    );
    const parasolMat = this.mat("downstairs_parasol", "#6b211c", 0.74);
    const parasol = this.cylinder(
      root,
      "downstairs_parasol_body",
      0.052,
      0.58,
      [-3.36, floorY + 0.58, -12.16],
      parasolMat,
      0.02,
    );
    parasol.rotation.set(0.14, 0, -0.16);
    const cane = this.cylinder(
      root,
      "downstairs_parasol_cane",
      0.015,
      0.18,
      [-3.31, floorY + 0.88, -12.12],
      teakMat,
    );
    cane.rotation.set(0.14, 0, -0.16);

    // Open western parlor corner right beside the lower balustrade (`x=-2.72, z=-11.28`):
    // Round carved teak tea table with porcelain teapot & teacup + angled colonial chair!
    const tblX = -2.72;
    const tblZ = -11.28;
    const tblH = 0.66;
    this.cylinder(root, "downstairs_table_top", 0.74, 0.034, [tblX, floorY + tblH, tblZ], teakMat);
    this.cylinder(
      root,
      "downstairs_table_pedestal",
      0.095,
      tblH - 0.08,
      [tblX, floorY + tblH / 2, tblZ],
      darkWoodMat,
      0.068,
    );
    this.cylinder(
      root,
      "downstairs_table_foot",
      0.42,
      0.05,
      [tblX, floorY + 0.025, tblZ],
      darkWoodMat,
      0.16,
    );
    const downTeaMats = createPorcelainTeaMaterials(this.scene, "M_downstairs_tea", 8);
    const downTea = buildPorcelainTeaSetMeshes(this.scene, "downstairs_tea_set", downTeaMats, {
      potAt: new Vector3(tblX - 0.08, floorY + tblH + 0.017, tblZ + 0.04),
      potHeading: 0.4,
      potScale: 0.98,
      seed: 4.2,
      cups: [{ at: new Vector3(tblX + 0.14, floorY + tblH + 0.017, tblZ - 0.08), filled: true }],
    });
    for (const m of downTea) {
      m.parent = root;
      this.staticMeshes.push(m);
    }
    const chX = -2.22;
    const chZ = -11.55;
    const chair = new TransformNode("downstairs_parlor_chair", this.scene);
    chair.parent = root;
    chair.position.set(chX, floorY, chZ);
    chair.rotation.y = -0.58;
    this.box(chair, "downstairs_chair_seat", [0.42, 0.036, 0.42], [0, 0.44, 0], teakMat);
    this.box(chair, "downstairs_chair_back", [0.42, 0.46, 0.032], [0, 0.68, -0.19], darkWoodMat);
    for (const [lx, lz] of [
      [-0.18, -0.18],
      [0.18, -0.18],
      [-0.18, 0.18],
      [0.18, 0.18],
    ]) {
      this.box(chair, "downstairs_chair_leg", [0.036, 0.44, 0.036], [lx, 0.22, lz], darkWoodMat);
    }

    // 8. Hanging Vintage Enamel-Shaded Downstairs Pendant Lamp + Moody Warm-vs-Cool Lighting
    const lampX = -3.88;
    const lampZ = -10.92;
    const lampY = -0.84;
    const cordLen = ceilY - lampY;
    this.cylinder(
      root,
      "downstairs_pendant_rosette",
      0.11,
      0.03,
      [lampX, ceilY - 0.015, lampZ],
      this.ceramic,
    );
    this.cylinder(
      root,
      "downstairs_pendant_cord",
      0.008,
      cordLen,
      [lampX, lampY + cordLen / 2, lampZ],
      cord,
    );
    this.cylinder(
      root,
      "downstairs_pendant_shade",
      0.32,
      0.085,
      [lampX, lampY + 0.04, lampZ],
      enamelShade,
      0.075,
    );
    this.cylinder(
      root,
      "downstairs_pendant_socket",
      0.044,
      0.056,
      [lampX, lampY + 0.02, lampZ],
      this.brass,
    );
    const bulbMat = new PBRMaterial("M_studio_stair_pendant_bulb", this.scene);
    bulbMat.albedoColor = new Color3(1.0, 0.88, 0.66);
    bulbMat.emissiveColor = new Color3(1.5, 0.98, 0.46);
    bulbMat.roughness = 0.15;
    bulbMat.maxSimultaneousLights = 8;
    this.stairBulbMat = bulbMat;
    this.cylinder(
      root,
      "downstairs_pendant_bulb",
      0.058,
      0.09,
      [lampX, lampY - 0.034, lampZ],
      bulbMat,
      0.04,
    );

    this.batchParts(root);
    for (const m of root.getChildMeshes(false)) {
      m.isPickable = false;
      m.computeWorldMatrix(true);
      m.freezeWorldMatrix();
      m.doNotSyncBoundingInfo = true;
    }

    const downstairsMeshes = root.getChildMeshes(false);
    const scopeToDownstairs = (light: PointLight) => {
      light.shadowEnabled = false;
      // Scope strictly to downstairs & stairwell geometry via includedOnlyMeshes so upstairs
      // props (created now or later) never waste light slots on downstairs fixtures.
      const stairNearby = this.scene.meshes.filter((m) => {
        if (!m.isVisible || m.getTotalVertices() === 0) return false;
        if (m.name.startsWith("stair_")) return true;
        const b = m.getBoundingInfo().boundingBox;
        if (b.minimumWorld.y > 0.25 || b.minimumWorld.z > -6.6) return false;
        const s = m.getBoundingInfo().boundingSphere;
        return Vector3.Distance(s.centerWorld, light.position) < light.range + s.radiusWorld;
      });
      const set = new Set([...downstairsMeshes, ...stairNearby]);
      light.includedOnlyMeshes = [...set];
    };

    const stairLight = new PointLight(
      "downstairs_stair_light",
      new Vector3(lampX, lampY - 0.22, lampZ + 0.18),
      this.scene,
    );
    stairLight.diffuse = new Color3(1.0, 0.72, 0.38);
    stairLight.intensity = 7.2;
    stairLight.range = 6.8;
    scopeToDownstairs(stairLight);
    this.stairBulbLight = stairLight;

    const consoleLight = new PointLight(
      "downstairs_console_light",
      new Vector3(consX + 0.2, tLampY + 0.32, tLampZ),
      this.scene,
    );
    consoleLight.diffuse = new Color3(1.0, 0.68, 0.32);
    consoleLight.intensity = 2.6;
    consoleLight.range = 3.4;
    scopeToDownstairs(consoleLight);
    this.stairConsoleLight = consoleLight;

    const doorLight = new PointLight(
      "downstairs_door_bounce",
      new Vector3(doorCx, floorY + 1.15, wallNorthZ + 0.42),
      this.scene,
    );
    doorLight.diffuse = new Color3(0.42, 0.58, 0.86);
    doorLight.intensity = 3.2;
    doorLight.range = 4.6;
    scopeToDownstairs(doorLight);
  }

  private wood(name: string, colour: string, roughness: number): PBRMaterial {
    const mat = this.mat(name, colour, roughness);
    const tex = new DynamicTexture(
      `T_studio_${name}`,
      { width: 256, height: 512 },
      this.scene,
      true,
    );
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    const rand = seededRandom(807);
    c.fillStyle = colour;
    c.fillRect(0, 0, 256, 512);
    for (let i = 0; i < 480; i++) {
      const x = rand() * 256;
      c.strokeStyle = i % 3 ? `rgba(23,13,7,${0.025 + rand() * 0.11})` : "rgba(225,197,143,0.09)";
      c.lineWidth = 0.4 + rand() * 1.2;
      c.beginPath();
      c.moveTo(x, 0);
      c.bezierCurveTo(x + rand() * 12, 170, x - rand() * 9, 340, x + rand() * 5, 512);
      c.stroke();
    }
    tex.update();
    mat.albedoTexture = tex;
    mat.albedoColor.set(1, 1, 1);
    return mat;
  }

  private patinatedMetal(): PBRMaterial {
    const mat = this.mat("aged_brass", "#b29860", 0.46, 0.68);
    const tex = new DynamicTexture("T_studio_brass_patina", 256, this.scene, true);
    const c = tex.getContext(),
      rand = seededRandom(421);
    c.fillStyle = "#b29860";
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 3200; i++) {
      c.fillStyle = i % 4 ? "rgba(45,40,24,0.055)" : "rgba(77,105,80,0.09)";
      c.fillRect(rand() * 256, rand() * 256, 1 + rand() * 8, 1 + rand() * 3);
    }
    tex.update();
    mat.albedoTexture = tex;
    mat.albedoColor.set(1, 1, 1);
    return mat;
  }

  private attach(
    mesh: Mesh,
    parent: TransformNode | null,
    position: number[],
    mat: PBRMaterial,
  ): Mesh {
    mesh.parent = parent;
    mesh.position.set(position[0], position[1], position[2]);
    mesh.material = mat;
    mesh.receiveShadows = true;
    if (this.batching) {
      mesh.isPickable = false;
      this.staticMeshes.push(mesh);
    }
    return mesh;
  }

  private box(
    parent: TransformNode | null,
    name: string,
    size: number[],
    at: number[],
    mat: PBRMaterial,
  ): Mesh {
    return this.attach(
      CreateBox(`studio_${name}`, { width: size[0], height: size[1], depth: size[2] }, this.scene),
      parent,
      at,
      mat,
    );
  }

  private cylinder(
    parent: TransformNode | null,
    name: string,
    diameter: number,
    height: number,
    at: number[],
    mat: PBRMaterial,
    top = diameter,
  ): Mesh {
    return this.attach(
      CreateCylinder(
        `studio_${name}`,
        { diameterBottom: diameter, diameterTop: top, height, tessellation: 18 },
        this.scene,
      ),
      parent,
      at,
      mat,
    );
  }

  private tube(
    parent: TransformNode | null,
    name: string,
    path: number[][],
    radius: number,
    mat: PBRMaterial,
  ): Mesh {
    return this.attach(
      CreateTube(
        `studio_${name}`,
        {
          path: path.map((p) => new Vector3(...(p as [number, number, number]))),
          radius,
          tessellation: 8,
          cap: Mesh.CAP_ALL,
        },
        this.scene,
      ),
      parent,
      [0, 0, 0],
      mat,
    );
  }

  /** A chamfered slab: bevels catch the practical lights rather than infinitely sharp box edges. */
  private slab(
    parent: TransformNode,
    name: string,
    w: number,
    h: number,
    depth: number,
    at: number[],
    mat: PBRMaterial,
  ): Mesh {
    const mesh = new Mesh(`studio_${name}`, this.scene);
    const positions: number[] = [],
      indices: number[] = [],
      uvs: number[] = [];
    const corner = Math.min(w, h) * 0.08,
      bevel = Math.min(depth * 0.22, 0.004);
    for (const [z, inset] of [
      [-depth / 2, bevel],
      [-depth / 2 + bevel, 0],
      [depth / 2 - bevel, 0],
      [depth / 2, bevel],
    ]) {
      const x = w / 2 - inset,
        y = h / 2 - inset;
      for (const [px, py] of [
        [-x + corner, -y],
        [x - corner, -y],
        [x, -y + corner],
        [x, y - corner],
        [x - corner, y],
        [-x + corner, y],
        [-x, y - corner],
        [-x, -y + corner],
      ]) {
        positions.push(px, py, z);
        uvs.push(px / w + 0.5, py / h + 0.5);
      }
    }
    for (let r = 0; r < 3; r++)
      for (let i = 0; i < 8; i++) {
        const a = r * 8 + i,
          b = r * 8 + ((i + 1) % 8);
        indices.push(a, b, b + 8, a, b + 8, a + 8);
      }
    for (let i = 1; i < 7; i++) indices.push(0, i + 1, i, 24, 24 + i, 25 + i);
    const normals: number[] = [];
    VertexData.ComputeNormals(positions, indices, normals);
    const data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    data.normals = normals;
    data.uvs = uvs;
    data.applyToMesh(mesh);
    return this.attach(mesh, parent, at, mat);
  }

  private label(
    name: string,
    width: number,
    height: number,
    draw: (c: CanvasRenderingContext2D) => void,
  ): PBRMaterial {
    const mat = this.mat(name, "#ffffff", 0.85);
    const tex = new DynamicTexture(`T_${name}`, { width, height }, this.scene, true);
    draw(tex.getContext() as unknown as CanvasRenderingContext2D);
    tex.update();
    mat.albedoTexture = tex;
    mat.backFaceCulling = false;
    return mat;
  }

  private batchParts(root: TransformNode, exclude?: TransformNode): void {
    const groups = new Map<number, Mesh[]>();
    for (const child of root.getChildMeshes(false)) {
      if (!(child instanceof Mesh) || !child.material || child.visibility === 0) continue;
      if (exclude && child.isDescendantOf(exclude)) continue;
      const key = child.material.uniqueId;
      const list = groups.get(key) ?? [];
      list.push(child);
      groups.set(key, list);
    }
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const mesh = Mesh.MergeMeshes(list, true, true);
      if (!mesh) continue;
      mesh.name = `studio_crafted_${root.name}_${mesh.material?.name}`;
      mesh.receiveShadows = true;
      mesh.setParent(root);
    }
  }

  /**
   * The same rotary wall telephone that hangs in the village house's hall
   * (`WallTelephone`), so the instrument Sora answers in Phnom Penh is the one
   * she meets again at the funeral house.
   */
  /**
   * The telephone is modelled in Blender (tools/areas/ep1_area_studio.py): a French
   * magneto wall set with its earpiece on the switch hook. Here: the cloth cord from
   * the case to the earpiece, which follows Sora's hand during the call, and one
   * invisible target over the whole instrument so the gaps round it still count.
   */
  private buildPhone(anchor: TransformNode): void {
    const terminal = this.scene.getTransformNodeByName("telephone_cord_terminal");
    const rest = this.scene.getTransformNodeByName("telephone_cord_rest");
    if (!terminal || !rest) throw new Error("[Studio] telephone cord anchors missing");
    const cord = this.mat("telephone_cloth_cord", "#ffffff", 0.84, 0.02);
    cord.albedoTexture =
      this.braidedTex ?? this.makeBraidedCordTexture("T_studio_phone_cord_braid");
    cord.bumpTexture = this.braidedBump ?? this.makeBraidedCordBump("T_studio_phone_cord_bump");
    cord.bumpTexture.level = 0.5;
    this.cord = new TelephoneCord(this.scene, "studio_phone_cord", terminal, rest, cord, 0.0038);
    anchor.computeWorldMatrix(true);
    const { min, max } = anchor.getHierarchyBoundingVectors(true);
    const size = max.subtract(min);
    const hit = CreateBox(
      "phone_pickup_volume",
      { width: size.x + 0.04, height: size.y + 0.04, depth: size.z + 0.04 },
      this.scene,
    );
    hit.position.copyFrom(Vector3.Center(min, max));
    hit.visibility = 0;
    hit.setParent(anchor);
  }

  /**
   * What Sora takes is kept out of the bake (bake_studio_lightmap.py, TAKEN), so taking
   * it leaves no dark print behind. Each instead gets a soft contact shadow of its own,
   * parented to it so it goes when the thing does, and an invisible box a few
   * centimetres bigger than it all round, so one press of E takes it from any angle.
   */
  groundPickups(): void {
    const groups: {
      owner: TransformNode | null;
      others: TransformNode[];
      margin: number;
      /** Supporting surface height (floor/table/krama/drawer top) so the contact shadow is never buried. */
      supportY?: number;
      /** Optional mesh-name filter so overhanging straps/ribbons don't skew the seated contact footprint. */
      skipShadow?: RegExp;
      /** Subtle directional shadow offset in world XZ (e.g. away from an overhead wall sconce). */
      offsetX?: number;
      offsetZ?: number;
    }[] = [
      {
        owner: this.node("interact_satchel"),
        others: [],
        margin: 0.06,
        supportY: 0.582,
        skipShadow: /shoulder_strap/i,
      },
      {
        owner: this.node("interact_sketchbook"),
        others: [],
        margin: 0.07,
        supportY: 0.7812,
        skipShadow: /bookmark|pencil/i,
        offsetX: -0.012,
      },
      {
        owner: this.node("matchbox"),
        others: [],
        margin: 0,
        supportY: 0.6334,
      },
      {
        owner: this.node("letters_string"),
        others: [0, 1, 2, 3, 4].flatMap((i) => this.node(`letter_${i}`) ?? []),
        // No bigger box: the bundle is large, and one would cover the matchbox beside it.
        margin: 0,
        supportY: 0.6334,
      },
    ];
    for (const {
      owner,
      others,
      margin,
      supportY,
      skipShadow,
      offsetX = 0,
      offsetZ = 0,
    } of groups) {
      if (!owner) continue;
      const parts = [owner, ...others];
      const { min, max } = visibleBounds(parts);
      if (!Number.isFinite(min.x)) continue;
      const size = max.subtract(min);
      const centre = Vector3.Center(min, max);
      // Match the item's horizontal yaw so angled props (like the satchel on the bed) get a fitted shadow.
      const world = owner.getWorldMatrix();
      const forward = Vector3.TransformNormal(Vector3.Forward(), world);
      let yaw = 0;
      if (Math.hypot(forward.x, forward.z) > 0.25) {
        yaw = Math.atan2(forward.x, forward.z);
      } else {
        const right = Vector3.TransformNormal(Vector3.Right(), world);
        if (Math.hypot(right.x, right.z) > 0.25) yaw = Math.atan2(-right.z, right.x);
      }
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      let lxMin = Infinity,
        lxMax = -Infinity,
        lzMin = Infinity,
        lzMax = -Infinity;
      for (const part of parts) {
        const meshes = [
          ...("getTotalVertices" in part ? [part as Mesh] : []),
          ...part.getChildMeshes(false),
        ];
        for (const mesh of meshes) {
          if (mesh.visibility <= 0 || !mesh.isVisible || mesh.getTotalVertices() === 0) continue;
          if (skipShadow && skipShadow.test(mesh.name)) continue;
          const corners = mesh.getBoundingInfo().boundingBox.vectorsWorld;
          for (const v of corners) {
            const dx = v.x - centre.x;
            const dz = v.z - centre.z;
            const rx = dx * cos - dz * sin;
            const rz = dx * sin + dz * cos;
            if (rx < lxMin) lxMin = rx;
            if (rx > lxMax) lxMax = rx;
            if (rz < lzMin) lzMin = rz;
            if (rz > lzMax) lzMax = rz;
          }
        }
      }
      // Recentre the contact shadow on the actual seated footprint (important when overhanging straps exist).
      const localCx = Number.isFinite(lxMin) ? (lxMin + lxMax) / 2 : 0;
      const localCz = Number.isFinite(lzMin) ? (lzMin + lzMax) / 2 : 0;
      const shadowCx = centre.x + localCx * cos + localCz * sin + offsetX;
      const shadowCz = centre.z - localCx * sin + localCz * cos + offsetZ;
      const shadowW = Number.isFinite(lxMin) ? (lxMax - lxMin) * 1.24 + 0.042 : size.x * 1.28;
      const shadowD = Number.isFinite(lzMin) ? (lzMax - lzMin) * 1.24 + 0.042 : size.z * 1.28;
      const shadowY = supportY !== undefined ? supportY : min.y + 0.0016;
      const shadow = CreatePlane(
        `${owner.name}_contact_shadow`,
        { width: shadowW, height: shadowD },
        this.scene,
      );
      shadow.rotation.set(Math.PI / 2, yaw, 0);
      shadow.position.set(shadowCx, shadowY, shadowCz);
      shadow.material = this.contactShadow();
      shadow.isPickable = false;
      shadow.receiveShadows = false;
      shadow.setParent(owner);
      if (margin > 0) {
        const hit = CreateBox(
          `${owner.name}_pickup_volume`,
          {
            width: size.x + margin * 2,
            height: size.y + margin * 1.5,
            depth: size.z + margin * 2,
          },
          this.scene,
        );
        hit.position.set(centre.x, centre.y + margin * 0.25, centre.z);
        hit.visibility = 0;
        hit.setParent(owner);
      }
    }

    // The hurricane lantern hangs on a brass hook against the north timber partition wall (Z = -6.12);
    // add a soft vertical wall contact shadow parented to `interact_lamp` so it lifts cleanly with the lamp.
    const lamp = this.node("interact_lamp");
    if (lamp) {
      const { min, max } = visibleBounds([lamp]);
      if (Number.isFinite(min.x)) {
        const size = max.subtract(min);
        const centre = Vector3.Center(min, max);
        const wallShadow = CreatePlane(
          "interact_lamp_contact_shadow",
          { width: size.x * 1.7 + 0.04, height: size.y * 1.25 + 0.04 },
          this.scene,
        );
        wallShadow.position.set(centre.x, centre.y, -6.1225);
        wallShadow.material = this.contactShadow(0.62);
        wallShadow.isPickable = false;
        wallShadow.receiveShadows = false;
        wallShadow.setParent(lamp);
      }
    }
  }

  private shadowMaterials = new Map<number, PBRMaterial>();

  /**
   * Soft rounded-rectangle ambient occlusion shadow with explicit PBRMATERIAL_ALPHABLEND
   * (without transparencyMode, Babylon PBRMaterial enables ALPHATEST and discards feathered
   * shadow edges below 0.5 alpha).
   */
  private contactShadow(alpha = 0.84): PBRMaterial {
    const existing = this.shadowMaterials.get(alpha);
    if (existing) return existing;
    const size = 128;
    const tex = new DynamicTexture(`T_studio_contact_shadow_${alpha}`, size, this.scene, true);
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    c.clearRect(0, 0, size, size);
    const roundedRect = (x: number, y: number, w: number, h: number, r: number) => {
      const rr = Math.min(r, w / 2, h / 2);
      c.beginPath();
      c.moveTo(x + rr, y);
      c.lineTo(x + w - rr, y);
      c.quadraticCurveTo(x + w, y, x + w, y + rr);
      c.lineTo(x + w, y + h - rr);
      c.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
      c.lineTo(x + rr, y + h);
      c.quadraticCurveTo(x, y + h, x, y + h - rr);
      c.lineTo(x, y + rr);
      c.quadraticCurveTo(x, y, x + rr, y);
      c.closePath();
    };
    // 1) Soft feathered outer penumbra around all four sides and corners of the item.
    const layers = 16;
    for (let i = 0; i < layers; i++) {
      const t = i / (layers - 1);
      const inset = 3 + t * 23;
      const w = size - inset * 2;
      const radius = 24 * (1 - t * 0.45);
      const stepAlpha = 0.04 + 0.14 * t * t;
      c.fillStyle = `rgba(0,0,0,${stepAlpha.toFixed(3)})`;
      roundedRect(inset, inset, w, w, radius);
      c.fill();
    }
    // 2) Tight dark contact crease directly under the item perimeter so it sits heavy on the surface.
    c.fillStyle = "rgba(0,0,0,0.86)";
    roundedRect(22, 22, size - 44, size - 44, 10);
    c.fill();
    tex.hasAlpha = true;
    tex.getAlphaFromRGB = false;
    tex.update();
    const mat = new PBRMaterial(`M_studio_contact_shadow_${alpha}`, this.scene);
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
    this.shadowMaterials.set(alpha, mat);
    return mat;
  }

  private node(name: string): TransformNode | null {
    return this.scene.getMeshByName(name) ?? this.scene.getTransformNodeByName(name);
  }

  updateTelephoneCord(heldEnd: Vector3 | null = null): void {
    this.cord.update(heldEnd);
  }

  private buildDrawer(drawer: TransformNode): void {
    if (drawer instanceof Mesh) drawer.visibility = 0;
    this.scene.getMeshByName("drawer_knob")?.setEnabled(false);
    // The case the drawer runs in, hung under the desk top: without it the open
    // drawer had nothing round or under it and seemed to float beside the desk.
    const front = drawer.getAbsolutePosition();
    const at = (x: number, y: number, z: number) => [front.x + x, front.y + y, front.z + z];
    this.box(null, "drawer_case_floor", [0.46, 0.014, 0.53], at(0.24, -0.059, 0), this.walnut);
    for (const z of [-0.258, 0.258]) {
      this.box(null, "drawer_case_side", [0.46, 0.115, 0.014], at(0.24, -0.002, z), this.walnut);
      // Hardwood runners the drawer's sides slide on.
      this.box(
        null,
        "drawer_case_runner",
        [0.44, 0.012, 0.02],
        at(0.24, -0.046, z * 0.93),
        this.drawerWood,
      );
    }
    this.box(null, "drawer_case_back", [0.014, 0.115, 0.53], at(0.465, -0.002, 0), this.walnut);
    const moving = new TransformNode("studio_drawer_interior", this.scene);
    moving.position.copyFrom(drawer.getAbsolutePosition());
    moving.setParent(drawer);
    drawer = moving;
    this.box(drawer, "drawer_bottom", [0.42, 0.012, 0.47], [0.205, -0.044, 0], this.drawerWood);
    for (const z of [-0.238, 0.238])
      this.box(drawer, "drawer_side", [0.42, 0.065, 0.012], [0.205, -0.017, z], this.drawerWood);
    this.box(drawer, "drawer_back", [0.012, 0.065, 0.48], [0.411, -0.017, 0], this.drawerWood);
    const face = this.slab(
      drawer,
      "drawer_moulded_front",
      0.5,
      0.105,
      0.026,
      [0, 0, 0],
      this.walnut,
    );
    face.rotation.y = Math.PI / 2;
    const inset = this.slab(
      drawer,
      "drawer_front_rebate",
      0.444,
      0.067,
      0.006,
      [-0.016, 0, 0],
      this.drawerWood,
    );
    inset.rotation.y = Math.PI / 2;
    const plate = this.cylinder(
      drawer,
      "drawer_handle_rosette",
      0.035,
      0.005,
      [-0.025, 0, 0],
      this.darkBrass,
    );
    plate.rotation.z = Math.PI / 2;
    this.tube(
      drawer,
      "drawer_drop_pull",
      [
        [-0.034, 0.008, -0.018],
        [-0.049, -0.013, -0.021],
        [-0.053, -0.024, 0],
        [-0.049, -0.013, 0.021],
        [-0.034, 0.008, 0.018],
      ],
      0.004,
      this.brass,
    );
    // Pencil nubs and a spare button make the interior read as an actual working drawer.
    for (let i = 0; i < 3; i++) {
      const pencil = this.cylinder(
        drawer,
        "drawer_pencil_stub",
        0.006,
        0.09,
        [0.19, -0.032, 0.16 + i * 0.012],
        this.paper,
      );
      pencil.rotation.z = Math.PI / 2;
    }
    this.cylinder(drawer, "drawer_spare_button", 0.016, 0.003, [0.28, -0.035, -0.16], this.ceramic);
    this.batchParts(drawer);
  }

  private buildMatchbox(): void {
    const box = this.matchbox;
    // Near the front of the drawer, so it is in plain sight once the drawer is open.
    box.setAbsolutePosition(new Vector3(-0.55, 0.65, -2.63));
    box.visibility = 0;
    const detail = new TransformNode("studio_matchbox_detail", this.scene);
    detail.position.copyFrom(box.getAbsolutePosition());
    detail.setParent(box);
    const sleevePaper = this.mat("matchbox_sleeve", "#cbbba0", 0.92);
    this.box(detail, "matchbox_cardboard_sleeve", [0.076, 0.032, 0.105], [0, 0, 0], sleevePaper);
    const striker = this.mat("matchbox_striker", "#5d352a", 0.98);
    for (const x of [-0.0383, 0.0383])
      this.box(detail, "matchbox_striker", [0.001, 0.02, 0.092], [x, 0, 0], striker);
    // Real vintage Southeast Asian elephant safety matches label on the cardboard sleeve
    const label = new PBRMaterial("M_studio_matchbox_real_label", this.scene);
    label.albedoTexture = this.brands.brand("matchbox_label");
    label.albedoColor = Color3.White();
    label.roughness = 0.86;
    label.metallic = 0;
    label.enableSpecularAntiAliasing = true;
    label.maxSimultaneousLights = 8;
    const top = this.attach(
      CreatePlane("studio_matchbox_print", { width: 0.101, height: 0.073 }, this.scene),
      detail,
      [0, 0.0165, 0],
      label,
    );
    top.rotation.set(Math.PI / 2, Math.PI / 2, 0);

    // Slightly ajar inner wooden slide tray peeking out the open right (-Z) side with wooden matchsticks
    const trayWood = this.mat("matchbox_tray_wood", "#bfa57a", 0.9);
    const matchStem = this.mat("matchbox_stem", "#cfb98f", 0.88);
    const matchHead = this.mat("matchbox_head", "#74281f", 0.62);
    this.box(detail, "matchbox_tray_floor", [0.068, 0.003, 0.03], [0, -0.011, -0.056], trayWood);
    this.box(detail, "matchbox_tray_end", [0.068, 0.024, 0.003], [0, -0.001, -0.07], trayWood);
    for (const sx of [-0.033, 0.033])
      this.box(
        detail,
        `matchbox_tray_side_${sx}`,
        [0.003, 0.024, 0.03],
        [sx, -0.001, -0.056],
        trayWood,
      );
    for (let i = 0; i < 6; i++) {
      const mx = -0.022 + i * 0.0086;
      const my = -0.006 + (i % 2) * 0.004;
      this.box(detail, `matchbox_stick_${i}`, [0.0032, 0.0032, 0.026], [mx, my, -0.053], matchStem);
      this.box(detail, `matchbox_tip_${i}`, [0.0046, 0.0046, 0.006], [mx, my, -0.064], matchHead);
    }

    const hit = this.box(
      detail,
      "matchbox_pickup_volume",
      [0.16, 0.065, 0.12],
      [0, 0.012, 0],
      this.paper,
    );
    hit.visibility = 0;
  }

  private buildLetters(): void {
    const tie = this.scene.getMeshByName("letters_string");
    if (!tie) return;
    tie.visibility = 0;
    // Brought forward with the matchbox, to where the drawer opens.
    for (const node of [
      tie,
      ...[0, 1, 2, 3, 4].map((i) => this.scene.getMeshByName(`letter_${i}`)),
    ])
      node?.setAbsolutePosition(node.getAbsolutePosition().add(new Vector3(-0.08, 0, 0)));
    for (let i = 0; i < 5; i++) {
      const sheet = this.scene.getMeshByName(`letter_${i}`);
      if (sheet) sheet.material = this.paper;
    }
    const root = new TransformNode("studio_letters_detail", this.scene);
    root.position.copyFrom(tie.getAbsolutePosition());
    root.setParent(tie);
    const envelope = this.label("letters_envelope", 768, 512, (c) => {
      c.fillStyle = "#d0bb91";
      c.fillRect(0, 0, 768, 512);
      c.strokeStyle = "#b9a17d";
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(384, 230);
      c.lineTo(768, 0);
      c.stroke();
      c.fillStyle = "#393e3b";
      c.font = "italic 46px serif";
      c.fillText("Sora", 290, 297);
      c.font = "italic 25px serif";
      c.fillText("Phnom Penh", 288, 347);
      c.strokeStyle = "#596a65";
      c.lineWidth = 5;
      c.beginPath();
      c.arc(614, 128, 48, 0, Math.PI * 2);
      c.stroke();
    });
    const top = this.attach(
      CreatePlane("studio_letter_address", { width: 0.186, height: 0.144 }, this.scene),
      root,
      [0, 0.022, 0],
      envelope,
    );
    top.rotation.set(Math.PI / 2, Math.PI / 2, 0);
    // Real weathered Cambodia Post stamp on the top-right corner of the addressed bundle
    const stampMat = new PBRMaterial("M_studio_letter_cambodia_stamp", this.scene);
    stampMat.albedoTexture = this.brands.brand("cambodia_stamp");
    stampMat.albedoColor = Color3.White();
    stampMat.roughness = 0.84;
    stampMat.metallic = 0;
    stampMat.enableSpecularAntiAliasing = true;
    stampMat.maxSimultaneousLights = 8;
    const stamp = this.attach(
      CreatePlane("studio_letter_cambodia_stamp", { width: 0.026, height: 0.02 }, this.scene),
      root,
      [0.048, 0.0226, -0.064],
      stampMat,
    );
    stamp.rotation.set(Math.PI / 2, Math.PI / 2, 0);
    const cotton = this.mat("red_cotton_tie", "#78372f", 0.96);
    this.tube(
      root,
      "letters_cotton_wrap",
      [
        [-0.108, 0.025, 0],
        [0.108, 0.025, 0],
        [0.109, -0.02, 0],
        [-0.108, -0.02, 0],
        [-0.108, 0.025, 0],
      ],
      0.0014,
      cotton,
    );
    this.tube(
      root,
      "letters_cotton_crossing",
      [
        [0, 0.025, -0.085],
        [0, 0.025, 0.085],
        [0, -0.02, 0.085],
        [0, -0.02, -0.085],
        [0, 0.025, -0.085],
      ],
      0.0014,
      cotton,
    );
    this.tube(
      root,
      "letters_cotton_knot",
      [
        [0, 0.027, 0],
        [-0.018, 0.03, -0.01],
        [-0.022, 0.03, 0.009],
        [0.02, 0.03, -0.006],
        [0.018, 0.029, 0.012],
        [0, 0.027, 0],
        [0.026, 0.028, 0.021],
      ],
      0.0013,
      cotton,
    );
  }

  /**
   * Upgrades Sora's 1932 artist sketchbook (`interact_sketchbook`) from flat untextured
   * boards to a rich quarter-bound Phnom Penh field book: woven charcoal buckram linen,
   * pebbled oxblood leather spine with raised bands & gold fillet trim, aged cotton-rag
   * handwritten bookplate, striated watercolor-paper edges, patinated brass corner guards,
   * ribbed crimson elastic strap, silk bookmark ribbon, and a cedar sketching pencil.
   */
  private buildSketchbook(): void {
    const sk = this.node("interact_sketchbook");
    if (!sk) return;
    sk.computeWorldMatrix(true);

    // 1. Woven charcoal-slate buckram bookcloth with thread cross-weave, worn edges & blind-debossed frame
    const clothMat = this.label("sketchbook_buckram", 512, 512, (c) => {
      const rand = seededRandom(19321);
      c.fillStyle = "#1c211e";
      c.fillRect(0, 0, 512, 512);
      // Horizontal and vertical linen bookcloth threads
      for (let y = 0; y < 512; y += 2) {
        c.fillStyle = y % 4 === 0 ? "rgba(255,248,232,0.045)" : "rgba(0,0,0,0.12)";
        c.fillRect(0, y, 512, 1);
      }
      for (let x = 0; x < 512; x += 2) {
        c.fillStyle = x % 4 === 0 ? "rgba(240,234,215,0.04)" : "rgba(0,0,0,0.1)";
        c.fillRect(x, 0, 1, 512);
      }
      // Subtle organic cloth mottling and artist handling wear near fore-edge
      for (let i = 0; i < 2400; i++) {
        const x = rand() * 512;
        const y = rand() * 512;
        c.fillStyle =
          i % 3 === 0
            ? `rgba(74, 82, 72, ${(0.03 + rand() * 0.05).toFixed(3)})`
            : `rgba(8, 10, 9, ${(0.04 + rand() * 0.07).toFixed(3)})`;
        c.fillRect(x, y, 1 + rand() * 4, 1 + rand() * 3);
      }
      // Worn lighter rub around outer edges & dark vignette shadow into the binding hinge
      const edge = c.createRadialGradient(270, 256, 120, 256, 256, 355);
      edge.addColorStop(0, "rgba(42,48,43,0.12)");
      edge.addColorStop(0.75, "rgba(18,22,19,0.06)");
      edge.addColorStop(1, "rgba(6,8,7,0.42)");
      c.fillStyle = edge;
      c.fillRect(0, 0, 512, 512);
      // Blind-debossed double tooling frame on the linen cover
      c.strokeStyle = "rgba(6, 8, 7, 0.72)";
      c.lineWidth = 3;
      c.strokeRect(20, 22, 472, 468);
      c.strokeStyle = "rgba(190, 178, 148, 0.14)";
      c.lineWidth = 1.5;
      c.strokeRect(24, 26, 464, 460);
      c.strokeStyle = "rgba(6, 8, 7, 0.45)";
      c.lineWidth = 1.5;
      c.strokeRect(32, 34, 448, 444);
      // Subtle faded charcoal smudge near lower-right fore-edge from artist's thumb
      const thumb = c.createRadialGradient(420, 385, 6, 420, 385, 56);
      thumb.addColorStop(0, "rgba(12, 13, 12, 0.28)");
      thumb.addColorStop(1, "rgba(12, 13, 12, 0)");
      c.fillStyle = thumb;
      c.fillRect(350, 320, 140, 140);
    });
    clothMat.roughness = 0.88;

    // 2. Pebbled dark chestnut/oxblood morocco leather for the quarter-binding & spine
    const leatherMat = this.label("sketchbook_morocco", 256, 512, (c) => {
      const rand = seededRandom(19322);
      c.fillStyle = "#3a1e15";
      c.fillRect(0, 0, 256, 512);
      // Natural morocco pebble grain + subtle vertical hinge creases
      for (let i = 0; i < 3600; i++) {
        const x = rand() * 256;
        const y = rand() * 512;
        const r = 1 + rand() * 2.4;
        c.fillStyle =
          i % 2 === 0
            ? `rgba(88, 52, 34, ${(0.06 + rand() * 0.1).toFixed(3)})`
            : `rgba(18, 8, 5, ${(0.08 + rand() * 0.14).toFixed(3)})`;
        c.beginPath();
        c.arc(x, y, r, 0, Math.PI * 2);
        c.fill();
      }
      // Hinge groove darkening along the spine joint
      const crease = c.createLinearGradient(0, 0, 256, 0);
      crease.addColorStop(0, "rgba(15, 7, 4, 0.48)");
      crease.addColorStop(0.22, "rgba(92, 54, 34, 0.12)");
      crease.addColorStop(0.75, "rgba(20, 10, 6, 0.22)");
      crease.addColorStop(1, "rgba(10, 5, 3, 0.52)");
      c.fillStyle = crease;
      c.fillRect(0, 0, 256, 512);
    });
    leatherMat.roughness = 0.56;
    leatherMat.clearCoat.isEnabled = true;
    leatherMat.clearCoat.intensity = 0.16;
    leatherMat.clearCoat.roughness = 0.52;

    // 3. Striated deckled cream watercolor-paper edges for the page block
    const pagesMat = this.label("sketchbook_page_block", 256, 128, (c) => {
      const rand = seededRandom(19323);
      c.fillStyle = "#c4b28f";
      c.fillRect(0, 0, 256, 128);
      for (let y = 0; y < 128; y += 2) {
        const dark = 0.08 + rand() * 0.22;
        c.fillStyle =
          y % 8 === 0
            ? `rgba(62, 46, 28, ${(dark + 0.14).toFixed(3)})`
            : `rgba(88, 68, 42, ${dark.toFixed(3)})`;
        c.fillRect(0, y, 256, 1);
      }
      for (let i = 0; i < 450; i++) {
        c.fillStyle = `rgba(90, 66, 38, ${(0.04 + rand() * 0.08).toFixed(3)})`;
        c.fillRect(rand() * 256, rand() * 128, 2 + rand() * 14, 1);
      }
    });
    pagesMat.roughness = 0.94;

    // 4. Aged cotton-rag cover bookplate with antique sepia border & handwritten Phnom Penh title
    //    Warm parchment (#baa681) never blows out to flat white under the writing sconce or rim highlight.
    const bookplateMat = this.label("sketchbook_bookplate", 512, 384, (c) => {
      const rand = seededRandom(19324);
      c.fillStyle = "#bca882";
      c.fillRect(0, 0, 512, 384);
      // Warm tea-stained paper edge darkening
      const vig = c.createRadialGradient(256, 192, 95, 256, 192, 315);
      vig.addColorStop(0, "rgba(218, 202, 168, 0.22)");
      vig.addColorStop(0.75, "rgba(155, 132, 94, 0.12)");
      vig.addColorStop(1, "rgba(74, 56, 34, 0.45)");
      c.fillStyle = vig;
      c.fillRect(0, 0, 512, 384);
      // Paper fibers and faint foxing specks
      for (let i = 0; i < 900; i++) {
        c.fillStyle =
          i % 7 === 0
            ? `rgba(112, 78, 42, ${(0.08 + rand() * 0.12).toFixed(3)})`
            : `rgba(70, 52, 32, ${(0.04 + rand() * 0.08).toFixed(3)})`;
        c.fillRect(rand() * 512, rand() * 384, 1 + rand() * 3, 1 + rand() * 2);
      }
      // Double antique sepia ink border with tiny inset corner ticks
      c.strokeStyle = "#3f2e1f";
      c.lineWidth = 4;
      c.strokeRect(18, 18, 476, 348);
      c.lineWidth = 1.6;
      c.strokeRect(28, 28, 456, 328);
      for (const [cx, cy] of [
        [28, 28],
        [484, 28],
        [28, 356],
        [484, 356],
      ]) {
        c.fillStyle = "#3f2e1f";
        c.beginPath();
        c.arc(cx, cy, 4, 0, Math.PI * 2);
        c.fill();
      }
      // Subtle ruled pencil guidelines + sepia calligraphy
      c.strokeStyle = "rgba(63, 46, 31, 0.25)";
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(76, 178);
      c.lineTo(436, 178);
      c.moveTo(116, 250);
      c.lineTo(396, 250);
      c.stroke();

      c.textAlign = "center";
      c.fillStyle = "#2b2016";
      c.font = "italic 62px Georgia, serif";
      c.fillText("Sora", 256, 148);
      // Small hand-drawn lotus/diamond divider
      c.fillStyle = "#5c3b24";
      c.beginPath();
      c.moveTo(256, 169);
      c.lineTo(266, 178);
      c.lineTo(256, 187);
      c.lineTo(246, 178);
      c.closePath();
      c.fill();
      c.fillStyle = "#3a2b1d";
      c.font = "italic 30px Georgia, serif";
      c.fillText("Croquis · Phnom Penh", 256, 232);
      c.font = "24px Georgia, serif";
      c.fillStyle = "#4e3b28";
      c.fillText("1932", 256, 304);
    });
    bookplateMat.roughness = 0.94;

    // Re-skin existing GLB sketchbook meshes & hide the flat glowing blank label box
    for (const child of sk.getChildMeshes(false)) {
      if (/board_(up|low)/.test(child.name)) child.material = clothMat;
      else if (/quarter|spine/.test(child.name)) child.material = leatherMat;
      else if (/pages/.test(child.name)) child.material = pagesMat;
      else if (/label/.test(child.name)) child.visibility = 0;
    }

    // World-aligned detail root at the sketchbook's base centre (-0.30, 0.78, -2.16):
    // lx = -0.12 (near desk edge) .. +0.12 (wall edge)
    // ly = 0.000 (desk) .. +0.024 (front board top)
    // lz = -0.16 (north fore-edge) .. +0.16 (south spine)
    const root = new TransformNode("studio_sketchbook_detail", this.scene);
    root.position.copyFrom(sk.getAbsolutePosition());
    root.setParent(sk);

    // Clean UV-mapped linen top cover face (covers cloth portion lz = -0.158..+0.118)
    const coverTop = this.attach(
      CreatePlane("sketchbook_cover_cloth_top", { width: 0.276, height: 0.236 }, this.scene),
      root,
      [0, 0.02435, -0.02],
      clothMat,
    );
    coverTop.rotation.set(Math.PI / 2, Math.PI / 2, 0);

    // Slightly recessed aged bookplate backing & printed cotton-rag label
    const plateBacking = this.mat("sketchbook_plate_edge", "#221811", 0.9);
    this.box(
      root,
      "sketchbook_bookplate_rim",
      [0.074, 0.0006, 0.094],
      [0, 0.0245, -0.056],
      plateBacking,
    );
    const plate = this.attach(
      CreatePlane("sketchbook_bookplate_print", { width: 0.088, height: 0.068 }, this.scene),
      root,
      [0, 0.02495, -0.056],
      bookplateMat,
    );
    plate.rotation.set(Math.PI / 2, Math.PI / 2, 0);

    // Rounded leather spine cap + 4 raised leather spine bands + antique gold-leaf fillet trim
    const spineCap = this.cylinder(
      root,
      "sketchbook_spine_round",
      0.0252,
      0.241,
      [0, 0.012, 0.157],
      leatherMat,
    );
    spineCap.rotation.z = Math.PI / 2;
    for (const bx of [-0.084, -0.028, 0.028, 0.084]) {
      const band = this.cylinder(
        root,
        "sketchbook_spine_band",
        0.0276,
        0.0065,
        [bx, 0.012, 0.158],
        leatherMat,
      );
      band.rotation.z = Math.PI / 2;
    }
    const gilt = this.mat("sketchbook_gilt_fillet", "#9e8145", 0.42, 0.72);
    this.box(root, "sketchbook_gold_fillet_a", [0.237, 0.0007, 0.0018], [0, 0.02455, 0.1185], gilt);
    this.box(root, "sketchbook_gold_fillet_b", [0.237, 0.0007, 0.001], [0, 0.02455, 0.123], gilt);

    // Woven crimson-and-gold cloth headbands tucked at head & tail of the spine
    const crimson = this.mat("sketchbook_crimson_cloth", "#5a1b1b", 0.86);
    for (const sx of [-0.117, 0.117]) {
      this.box(root, "sketchbook_headband", [0.004, 0.017, 0.008], [sx, 0.012, 0.152], crimson);
    }

    // Two patinated antique brass corner protectors gripping the outer fore-edge corners
    for (const sx of [-1, 1]) {
      const ex = sx * 0.119;
      const fx = sx * 0.107;
      this.box(
        root,
        "sketchbook_corner_a",
        [0.024, 0.0018, 0.006],
        [fx, 0.0248, -0.1575],
        this.brass,
      );
      this.box(
        root,
        "sketchbook_corner_b",
        [0.006, 0.0018, 0.024],
        [ex - sx * 0.002, 0.0248, -0.148],
        this.brass,
      );
      this.box(
        root,
        "sketchbook_corner_edge_x",
        [0.024, 0.0055, 0.002],
        [fx, 0.0228, -0.1605],
        this.brass,
      );
      this.box(
        root,
        "sketchbook_corner_edge_z",
        [0.002, 0.0055, 0.024],
        [ex + sx * 0.0015, 0.0228, -0.148],
        this.brass,
      );
    }

    // Ribbed dark-burgundy woven elastic closure band wrapped around the fore-edge side
    const elastic = this.mat("sketchbook_elastic_band", "#3a1719", 0.9);
    const bandZ = -0.126;
    this.box(root, "sketchbook_elastic_top", [0.243, 0.0018, 0.014], [0, 0.0252, bandZ], elastic);
    for (const sx of [-0.121, 0.121]) {
      this.box(
        root,
        "sketchbook_elastic_side",
        [0.002, 0.025, 0.014],
        [sx, 0.0125, bandZ],
        elastic,
      );
    }

    // Crimson silk bookmark ribbon emerging from the bottom page edge onto the rosewood desk
    const silk = this.mat("sketchbook_bookmark_silk", "#6a1a1c", 0.52);
    silk.backFaceCulling = false;
    this.tube(
      root,
      "sketchbook_bookmark_ribbon",
      [
        [-0.114, 0.011, -0.032],
        [-0.124, 0.009, -0.034],
        [-0.136, 0.003, -0.042],
        [-0.152, 0.0018, -0.048],
        [-0.166, 0.0016, -0.042],
      ],
      0.0034,
      silk,
    );

    // Worn hexagonal artist's graphite sketching pencil tucked cleanly under the elastic band
    const pencilRoot = new TransformNode("studio_sketchbook_pencil", this.scene);
    pencilRoot.parent = root;
    pencilRoot.position.set(0.006, 0.0282, -0.112);
    pencilRoot.rotation.set(0, -0.06, Math.PI / 2);
    const cedarVarnish = this.mat("sketchbook_pencil_barrel", "#522518", 0.42);
    const rawCedar = this.mat("sketchbook_pencil_wood", "#b58b5b", 0.84);
    const graphite = this.mat("sketchbook_pencil_lead", "#1c1c1e", 0.34, 0.35);
    const eraser = this.mat("sketchbook_pencil_eraser", "#9c625b", 0.9);
    this.cylinder(pencilRoot, "sketchbook_pencil_shaft", 0.0074, 0.145, [0, 0, 0], cedarVarnish);
    this.cylinder(
      pencilRoot,
      "sketchbook_pencil_cone",
      0.0072,
      0.019,
      [0, 0.082, 0],
      rawCedar,
      0.0018,
    );
    this.cylinder(
      pencilRoot,
      "sketchbook_pencil_tip",
      0.0018,
      0.0055,
      [0, 0.094, 0],
      graphite,
      0.0004,
    );
    this.cylinder(
      pencilRoot,
      "sketchbook_pencil_ferrule",
      0.0077,
      0.013,
      [0, -0.079, 0],
      this.darkBrass,
    );
    this.cylinder(pencilRoot, "sketchbook_pencil_eraser", 0.0068, 0.008, [0, -0.089, 0], eraser);
    this.batchParts(root, pencilRoot);
  }
}

/** World bounds of what can be seen of `nodes` (invisible pickup volumes left out). */
function visibleBounds(nodes: TransformNode[]): { min: Vector3; max: Vector3 } {
  const min = new Vector3(Infinity, Infinity, Infinity);
  const max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (const node of nodes) {
    node.computeWorldMatrix(true);
    const meshes = [
      ...("getTotalVertices" in node ? [node as Mesh] : []),
      ...node.getChildMeshes(false),
    ];
    for (const mesh of meshes) {
      if (mesh.visibility <= 0 || !mesh.isVisible || mesh.getTotalVertices() === 0) continue;
      mesh.computeWorldMatrix(true);
      const box = mesh.getBoundingInfo().boundingBox;
      min.minimizeInPlace(box.minimumWorld);
      max.maximizeInPlace(box.maximumWorld);
    }
  }
  return { min, max };
}
