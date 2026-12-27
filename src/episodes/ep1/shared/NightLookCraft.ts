import { Constants } from "@babylonjs/core/Engines/constants";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { HDRFiltering } from "@babylonjs/core/Materials/Textures/Filtering/hdrFiltering";
import { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CubeMapToSphericalPolynomialTools } from "@babylonjs/core/Misc/HighDynamicRange/cubemapToSphericalPolynomial";
import { ToHalfFloat } from "@babylonjs/core/Misc/textureTools";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";

const SKIP_CRAFT =
  /(^M_flame$|_bulb|_fluoro|_crt|_glow$|_emissive|sky_dome|white_ghost|preay|krasue|fog|rain_streak|mist|^M_old_shrine_|^M_shrine_rite_|^M_ting_mong_)/i;
/** Bespoke hero taxi driver materials styled directly in TaxiVisuals.ts; never clobber their tuned PBR. */
const TAXI_DRIVER_HERO_MAT = /^M_taxi_driver_(skin|cloth|cap|leather|eye)$/;
const FOLIAGE_MAT =
  /^(M_(banana|palm|tree_leaves|bamboo|grass|forest_|coconut|wet_bark|flora_|paddy_|ep1_flora_|taxi_rice)|shrub_|fern_|pachira_|grass_medium|moss_01|island_tree|banana_leef)/i;
const METAL_MAT =
  /(brass|bronze|copper|chrome|nickel|steel|iron|tinplate|zinc|metal|padlock|scissor|scale|hardware|cutlery|blade|burner|hinge|handle|chain|key|buckle|watch_case|zipper|ferrule|wire|pipe|grate|lantern_01|al_brass)/i;
const GLASS_LIQUID_MAT =
  /(_glass|glass_|mirror|water|puddle|broth|liquid|tea_liquid|ink|bottle_glass|crystal|lens|windscreen)/i;
const GLAZED_MAT =
  /(porcelain|ceramic|celadon|glaze|enamel|stoneware|lacquer|japanned|china|bowl|cup|plate|jar|vase|pot|tile|paint|body_lacquer|bakelite|ebonite|plastic|resin|wax|candle)/i;
const PRINT_LABEL_MAT =
  /(label|poster|brand|paper|news|carton|noodle_|caltex|book|photo|portrait|calendar|slip|letter|note|ledger|sign|price|chart|dial|meter|radio|map|deed|drawing)/i;
const POLISHED_WOOD_MAT =
  /(dark_teak|rosewood|mahogany|walnut|teak|chinese_|coffin|altar|frame|cabinet|desk|table|chair|bench|wood_polished|lacquer_wood|sewing)/i;
const LEATHER_MAT = /(leather|satchel|belt|strap|shoe|suitcase|vinyl|M_internal|M_door)/i;
const FABRIC_MAT =
  /(krama|silk|cotton|linen|cloth|towel|carpet|curtain|banner|sash|ribbon|skirt|blanket|pillow|headliner|trim_cloth|blouse|shirt|waistcoat|fabric|sampot)/i;
const MASONRY_MAT =
  /(stone|brick|concrete|terracotta|granite|sandstone|stupa|laterite|mortar|plinth|well_|rock|tile_floor|mud|gravel|road)/i;
const MATTE_PLASTER_MAT = /(limewash|plaster|whitewash|ash|charcoal|soot)/i;

/**
 * Installs a lightweight procedural night-monsoon IBL cubemap on `scene.environmentTexture` so
 * metals, glass, porcelain, lacquered wood, wet surfaces, and small props receive realistic
 * Studio-grade specular wrap and rim definition without brightening the dark horror atmosphere.
 */
export function installMonsoonNightEnvironment(
  scene: Scene,
  intensity = 0.42,
): RawCubeTexture | null {
  try {
    const size = 32;
    const dir = new Vector3();
    const lobe = (x: number, y: number, z: number, sharpness: number) =>
      Math.exp(
        sharpness * ((dir.x * x + dir.y * y + dir.z * z) / Math.sqrt(x * x + y * y + z * z) - 1),
      );

    const aim: ((u: number, v: number) => Vector3)[] = [
      (u, v) => dir.set(1, -v, -u),
      (u, v) => dir.set(-1, -v, u),
      (u, v) => dir.set(u, 1, v),
      (u, v) => dir.set(u, -1, -v),
      (u, v) => dir.set(u, -v, 1),
      (u, v) => dir.set(-u, -v, -1),
    ];

    const faces = aim.map((point) => {
      const face = new Float32Array(size * size * 4);
      for (let j = 0; j < size; j++) {
        for (let i = 0; i < size; i++) {
          point(((i + 0.5) / size) * 2 - 1, ((j + 0.5) / size) * 2 - 1).normalize();
          const up = Math.max(0, dir.y);
          const horizon = Math.exp(-dir.y * dir.y * 12);
          // Cool monsoon moonlight break through storm clouds
          const moon = 1.65 * lobe(-0.28, 0.62, -0.73, 18) + 0.42 * lobe(0.35, 0.78, 0.52, 7);
          // Soft warm horizon kerosene/village glow so brass, chrome & glazed rims read from any angle
          const warmLobe =
            1.25 * lobe(-0.65, 0.14, -0.74, 10) + 0.95 * lobe(0.72, 0.18, 0.66, 9) + 0.32 * horizon;

          const r = 0.018 + up * 0.075 + moon * 0.62 + warmLobe * 0.42;
          const g = 0.022 + up * 0.105 + moon * 0.78 + warmLobe * 0.28;
          const b = 0.032 + up * 0.165 + moon * 1.12 + warmLobe * 0.14;
          face.set([r, g, b, 1], (j * size + i) * 4);
        }
      }
      return face;
    });

    const cube = new RawCubeTexture(
      scene,
      faces.map((face) => Uint16Array.from(face, ToHalfFloat)),
      size,
      Constants.TEXTUREFORMAT_RGBA,
      Constants.TEXTURETYPE_HALF_FLOAT,
      true,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    cube.name = "T_ep1_monsoon_night_ibl";
    cube.gammaSpace = false;
    cube.sphericalPolynomial =
      CubeMapToSphericalPolynomialTools.ConvertCubeMapToSphericalPolynomial({
        size,
        right: faces[0],
        left: faces[1],
        up: faces[2],
        down: faces[3],
        front: faces[4],
        back: faces[5],
        format: Constants.TEXTUREFORMAT_RGBA,
        type: Constants.TEXTURETYPE_FLOAT,
        gammaSpace: false,
      });

    scene.environmentTexture = cube;
    scene.environmentIntensity = intensity;

    // Prefilter roughness mips asynchronously when running on a real WebGL/WebGPU engine.
    const engine = scene.getEngine();
    if (engine.getCaps().textureHalfFloatRender || engine.getCaps().textureFloatRender) {
      void new HDRFiltering(engine, { hdrScale: 1 }).prefilter(cube).catch(() => undefined);
    }

    scene.onDisposeObservable.addOnce(() => {
      if (scene.environmentTexture === cube) scene.environmentTexture = null;
      cube.dispose();
    });
    return cube;
  } catch {
    return null;
  }
}

/**
 * Installs a rich warm golden-hour Cambodian sunrise IBL cubemap on `scene.environmentTexture`
 * for Episode 1's Dawn Resolution so wet teak, brass, roof tiles, water jars and palms catch
 * authentic golden sunlight & cool morning azure sky reflections (never flat grey!).
 */
export function installDawnEnvironment(scene: Scene, intensity = 0.86): RawCubeTexture | null {
  try {
    const size = 32;
    const dir = new Vector3();
    const lobe = (x: number, y: number, z: number, sharpness: number) =>
      Math.exp(
        sharpness * ((dir.x * x + dir.y * y + dir.z * z) / Math.sqrt(x * x + y * y + z * z) - 1),
      );

    const aim: ((u: number, v: number) => Vector3)[] = [
      (u, v) => dir.set(1, -v, -u),
      (u, v) => dir.set(-1, -v, u),
      (u, v) => dir.set(u, 1, v),
      (u, v) => dir.set(u, -1, -v),
      (u, v) => dir.set(u, -v, 1),
      (u, v) => dir.set(-u, -v, -1),
    ];

    const faces = aim.map((point) => {
      const face = new Float32Array(size * size * 4);
      for (let j = 0; j < size; j++) {
        for (let i = 0; i < size; i++) {
          point(((i + 0.5) / size) * 2 - 1, ((j + 0.5) / size) * 2 - 1).normalize();
          const up = Math.max(0, dir.y);
          const down = Math.max(0, -dir.y);
          const horizon = Math.exp(-dir.y * dir.y * 8);
          // Warm rising sun in east-southeast matching VillageLights.dawn()
          const sunCore = 3.2 * lobe(0.72, 0.34, 0.6, 28) + 1.15 * lobe(0.72, 0.34, 0.6, 5);
          // Soft opposite sky bounce
          const coolSky = 0.55 * up + 0.35 * lobe(-0.5, 0.65, -0.5, 4);

          const r = 0.16 + coolSky * 0.36 + horizon * 0.72 + sunCore * 1.05 + down * 0.24;
          const g = 0.14 + coolSky * 0.48 + horizon * 0.52 + sunCore * 0.76 + down * 0.19;
          const b = 0.13 + coolSky * 0.76 + horizon * 0.36 + sunCore * 0.42 + down * 0.14;
          face.set([r, g, b, 1], (j * size + i) * 4);
        }
      }
      return face;
    });

    const cube = new RawCubeTexture(
      scene,
      faces.map((face) => Uint16Array.from(face, ToHalfFloat)),
      size,
      Constants.TEXTUREFORMAT_RGBA,
      Constants.TEXTURETYPE_HALF_FLOAT,
      true,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    cube.name = "T_ep1_golden_dawn_ibl";
    cube.gammaSpace = false;
    cube.sphericalPolynomial =
      CubeMapToSphericalPolynomialTools.ConvertCubeMapToSphericalPolynomial({
        size,
        right: faces[0],
        left: faces[1],
        up: faces[2],
        down: faces[3],
        front: faces[4],
        back: faces[5],
        format: Constants.TEXTUREFORMAT_RGBA,
        type: Constants.TEXTURETYPE_FLOAT,
        gammaSpace: false,
      });

    // The village is already being drawn. Prefiltering swaps the cube's GPU texture and destroys
    // the first one, so a cube in use by then leaves every material bound to a dead texture and
    // the whole ending black: it goes on the scene only once that swap is done.
    const use = (): void => {
      if (scene.isDisposed) return;
      scene.environmentTexture = cube;
      scene.environmentIntensity = intensity;
    };
    const engine = scene.getEngine();
    if (engine.getCaps().textureHalfFloatRender || engine.getCaps().textureFloatRender) {
      void new HDRFiltering(engine, { hdrScale: 1 })
        .prefilter(cube)
        .catch(() => undefined)
        .then(use);
    } else use();

    scene.onDisposeObservable.addOnce(() => {
      if (scene.environmentTexture === cube) scene.environmentTexture = null;
      cube.dispose();
    });
    return cube;
  } catch {
    return null;
  }
}

/**
 * Raises anisotropic filtering on loaded PBR material maps so wood grain, labels, fabric weaves,
 * mud ruts, and small tabletop details stay razor-sharp at oblique viewing angles at zero extra draw calls.
 */
export function upgradeTextureAnisotropy(scene: Scene, desiredLevel = 8): number {
  const maxCaps = scene.getEngine().getCaps().maxAnisotropy || 1;
  const target = Math.max(1, Math.min(desiredLevel, maxCaps));
  let upgraded = 0;

  const bumpAniso = (tex: unknown): void => {
    if (!(tex instanceof Texture)) return;
    if ((tex.anisotropicFilteringLevel ?? 1) < target) {
      tex.anisotropicFilteringLevel = target;
      upgraded++;
    }
  };

  for (const mat of scene.materials) {
    if (!(mat instanceof PBRMaterial)) continue;
    bumpAniso(mat.albedoTexture);
    bumpAniso(mat.bumpTexture);
    bumpAniso(mat.metallicTexture);
    bumpAniso(mat.ambientTexture);
    bumpAniso(mat.microSurfaceTexture);
    bumpAniso(mat.detailMap.texture);
  }
  return upgraded;
}

function makeMicroGrainBump(
  scene: Scene,
  name: string,
  size: number,
  seed: number,
  contrast: number,
): DynamicTexture | null {
  try {
    const tex = new DynamicTexture(name, size, scene, true);
    const c = tex.getContext() as unknown as CanvasRenderingContext2D | null;
    if (!c) {
      tex.dispose();
      return null;
    }
    const rand = seededRandom(seed);
    c.fillStyle = "rgb(128,128,255)";
    c.fillRect(0, 0, size, size);
    for (let i = 0; i < size * 16; i++) {
      const x = rand() * size;
      const y = rand() * size;
      const dx = Math.round(128 + (rand() - 0.5) * contrast * 2);
      const dy = Math.round(128 + (rand() - 0.5) * contrast * 2);
      c.fillStyle = `rgb(${dx},${dy},248)`;
      c.fillRect(x, y, 1 + rand() * 2, 1 + rand() * 2);
    }
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    tex.uScale = 5;
    tex.vScale = 5;
    tex.update(true);
    scene.onDisposeObservable.addOnce(() => tex.dispose());
    return tex;
  } catch {
    return null;
  }
}

/**
 * Safely enables clearcoat on a PBRMaterial without inheriting Babylon's disabled-state defaults
 * (`clearCoat.intensity = 1`, `clearCoat.roughness = 0`), which otherwise turned wood/leather/clay
 * props into 100% white plastic gloss when combined with `Math.max`.
 */
function applyClearCoat(mat: PBRMaterial, intensity: number, roughness: number): void {
  if (!mat.clearCoat.isEnabled) {
    mat.clearCoat.isEnabled = true;
    mat.clearCoat.intensity = intensity;
    mat.clearCoat.roughness = roughness;
  } else {
    mat.clearCoat.intensity = Math.max(mat.clearCoat.intensity, intensity);
    mat.clearCoat.roughness = Math.min(mat.clearCoat.roughness || roughness, roughness);
  }
}

/**
 * Safely enables subtle albedo-linked fabric sheen without inheriting Babylon's disabled-state
 * defaults (`sheen.intensity = 1`, `sheen.color = white`), which otherwise bleached woven mats
 * and dark cloths solid chalk-white under lamplight.
 */
function applyFabricSheen(mat: PBRMaterial, intensity: number, roughness: number): void {
  if (!mat.sheen.isEnabled) {
    mat.sheen.isEnabled = true;
    mat.sheen.intensity = intensity;
    mat.sheen.roughness = roughness;
    mat.sheen.linkSheenWithAlbedo = true;
    mat.sheen.albedoScaling = true;
  }
}

/**
 * Zero-draw-call Studio-grade PBR craftsmanship pass over Episode 1 Village materials:
 * crisp anisotropic texture filtering, authentic metal/glass/porcelain/lacquer clearcoat & IBL
 * wrap, grazing fabric sheen, heightened normal-map micro-relief, and sharp small-item readability.
 */
export function enhanceVillageMaterials(scene: Scene, anisoLevel = 8): number {
  upgradeTextureAnisotropy(scene, anisoLevel);
  const microBump = makeMicroGrainBump(scene, "T_ep1_village_micro_bump", 128, 709, 20);
  let enhanced = 0;

  for (const mat of scene.materials) {
    if (!(mat instanceof PBRMaterial)) continue;
    const n = mat.name;
    if (SKIP_CRAFT.test(n) || FOLIAGE_MAT.test(n)) continue;

    if (MATTE_PLASTER_MAT.test(n)) {
      mat.roughness = Math.max(mat.roughness ?? 0.88, 0.88);
      mat.specularIntensity = Math.min(mat.specularIntensity ?? 0.28, 0.26);
      mat.environmentIntensity = Math.min(mat.environmentIntensity ?? 0.45, 0.42);
      enhanced++;
      continue;
    }

    if (GLASS_LIQUID_MAT.test(n) && !/frosted/i.test(n)) {
      applyClearCoat(mat, 0.78, 0.08);
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 1.0);
      enhanced++;
    } else if (METAL_MAT.test(n)) {
      if (!mat.metallicTexture) {
        mat.metallic = Math.max(mat.metallic ?? 0, /iron|cast/i.test(n) ? 0.68 : 0.8);
      }
      if (mat.roughness !== null && mat.roughness !== undefined) {
        mat.roughness = Math.min(mat.roughness, /iron|cast/i.test(n) ? 0.52 : 0.38);
      }
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 0.92);
      mat.directIntensity = Math.max(mat.directIntensity, 1.12);
      enhanced++;
    } else if (GLAZED_MAT.test(n)) {
      const highGloss =
        /porcelain|celadon|glaze|enamel|china|lacquer|japanned|ebonite|bakelite/i.test(n);
      applyClearCoat(mat, highGloss ? 0.52 : 0.28, highGloss ? 0.16 : 0.3);
      mat.environmentIntensity = Math.max(mat.environmentIntensity, highGloss ? 0.82 : 0.68);
      mat.directIntensity = Math.max(mat.directIntensity, 1.08);
      if (microBump && !mat.bumpTexture && /ebonite|bakelite|japanned/i.test(n)) {
        mat.bumpTexture = microBump;
        mat.bumpTexture.level = 0.14;
      }
      enhanced++;
    } else if (PRINT_LABEL_MAT.test(n)) {
      // Small printed items, labels, packages, photos & signs: keep crisp & legible under lamplight
      mat.directIntensity = Math.max(mat.directIntensity, 1.12);
      mat.specularIntensity = Math.min(mat.specularIntensity ?? 0.45, 0.38);
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 0.64);
      enhanced++;
    } else if (LEATHER_MAT.test(n)) {
      applyClearCoat(mat, 0.18, 0.44);
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 0.62);
      if (microBump && !mat.bumpTexture) {
        mat.bumpTexture = microBump;
        mat.bumpTexture.level = 0.18;
      }
      enhanced++;
    } else if (POLISHED_WOOD_MAT.test(n)) {
      applyClearCoat(mat, 0.22, 0.36);
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 0.62);
      if (mat.bumpTexture) mat.bumpTexture.level = Math.max(mat.bumpTexture.level, 0.92);
      enhanced++;
    } else if (FABRIC_MAT.test(n)) {
      applyFabricSheen(mat, 0.16, 0.72);
      mat.directIntensity = Math.max(mat.directIntensity, 1.04);
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 0.52);
      enhanced++;
    } else if (MASONRY_MAT.test(n)) {
      if (mat.bumpTexture) mat.bumpTexture.level = Math.max(mat.bumpTexture.level, 0.96);
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 0.56);
      enhanced++;
    } else if (mat.bumpTexture) {
      // General wood/reed/prop surfaces with authored normal maps: preserve crisp close-range micro-relief
      mat.bumpTexture.level = Math.max(mat.bumpTexture.level, 0.9);
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 0.54);
      enhanced++;
    }
  }
  return enhanced;
}

/**
 * Zero-draw-call Studio-grade PBR craftsmanship pass over Episode 1 Driving (Taxi) materials:
 * sharpens cabin leather, walnut fascia, Bakelite knobs, chrome/nickel trim, dashboard gauges,
 * small Khmer cabin props, and wet roadside textures under the monsoon night IBL.
 */
export function enhanceTaxiMaterials(scene: Scene, anisoLevel = 8): number {
  upgradeTextureAnisotropy(scene, anisoLevel);
  const microBump = makeMicroGrainBump(scene, "T_ep1_taxi_micro_bump", 128, 1934, 22);
  let enhanced = 0;

  for (const mat of scene.materials) {
    if (!(mat instanceof PBRMaterial)) continue;
    const n = mat.name;
    if (
      SKIP_CRAFT.test(n) ||
      FOLIAGE_MAT.test(n) ||
      TAXI_DRIVER_HERO_MAT.test(n) ||
      /taxi_window_glass|rain_glass/i.test(n)
    ) {
      continue;
    }

    if (METAL_MAT.test(n)) {
      if (!mat.metallicTexture) mat.metallic = Math.max(mat.metallic ?? 0, 0.82);
      if (
        mat.roughness !== null &&
        mat.roughness !== undefined &&
        (!mat.metallicTexture || !mat.useRoughnessFromMetallicTextureGreen) &&
        !/^M_(cab_aged_chrome|taxi_aged_nickel)$/.test(n)
      ) {
        mat.roughness = Math.min(mat.roughness, 0.34);
      }
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 1.05);
      mat.directIntensity = Math.max(mat.directIntensity, 1.15);
      enhanced++;
    } else if (GLASS_LIQUID_MAT.test(n)) {
      applyClearCoat(mat, 0.8, 0.08);
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 1.0);
      enhanced++;
    } else if (/M_taxi_dashboard_walnut|M_taxi_body_lacquer/i.test(n)) {
      const lacquer = /lacquer/i.test(n);
      applyClearCoat(mat, lacquer ? 0.56 : 0.38, lacquer ? 0.16 : 0.26);
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 0.88);
      mat.directIntensity = Math.max(mat.directIntensity, 1.12);
      enhanced++;
    } else if (/^M_(cab|taxi)_bakelite$/i.test(n)) {
      applyClearCoat(mat, 0.22, 0.34);
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 0.72);
      mat.directIntensity = Math.max(mat.directIntensity, 1.08);
      enhanced++;
    } else if (/^M_cab_bakelite_matte$/i.test(n)) {
      // Matte phenolic spokes & central horn hub stay satin-matte (never glazed clearcoat).
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 0.54);
      mat.directIntensity = Math.max(mat.directIntensity, 1.04);
      enhanced++;
    } else if (PRINT_LABEL_MAT.test(n) || /M_cab_(meter|radio)/i.test(n)) {
      mat.directIntensity = Math.max(mat.directIntensity, 1.14);
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 0.74);
      enhanced++;
    } else if (LEATHER_MAT.test(n)) {
      applyClearCoat(mat, 0.18, 0.42);
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 0.68);
      mat.directIntensity = Math.max(mat.directIntensity, 1.1);
      if (microBump && !mat.bumpTexture) {
        mat.bumpTexture = microBump;
        mat.bumpTexture.level = 0.16;
      }
      enhanced++;
    } else if (
      FABRIC_MAT.test(n) ||
      /M_taxi_(driver_(cloth|cap|clothes_scan|shirt_scan)|sora_(trousers_scan|blouse_scan))/i.test(
        n,
      )
    ) {
      applyFabricSheen(mat, 0.18, 0.72);
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 0.58);
      mat.directIntensity = Math.max(mat.directIntensity, 1.04);
      enhanced++;
    } else if (GLAZED_MAT.test(n) || POLISHED_WOOD_MAT.test(n)) {
      applyClearCoat(mat, 0.28, 0.28);
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 0.74);
      enhanced++;
    } else if (mat.bumpTexture) {
      mat.bumpTexture.level = Math.max(mat.bumpTexture.level, 0.92);
      mat.environmentIntensity = Math.max(mat.environmentIntensity, 0.58);
      enhanced++;
    }
  }
  return enhanced;
}
