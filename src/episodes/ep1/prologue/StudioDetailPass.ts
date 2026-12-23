import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { boxUvs, Surfacer, type Surface } from "../village/FuneralTextures";

/**
 * Full PBR map sets (`_bc`, `_n`, and `_r` when `worn`) for every plain / untextured
 * material in `ep1_area_studio.glb`. Runs in `Prologue.ts`'s `beforeBatch` hook so
 * world-scale `boxUvs` preserve UV2 lightmap coordinates on every `*_LM` mesh while
 * turning flat single-colour surfaces into tactile 1932–1990s Phnom Penh craftsmanship.
 */
const STUDIO_SURFACES: Readonly<Record<string, Surface>> = {
  // Front studio writing desk & walls
  M_studio_blotter_LM: {
    map: "st_blotter",
    worn: true,
    metres: 0.78,
    tint: "#8aa082",
    roughness: 0.88,
    relief: 0.85,
  },
  M_studio_dado_paint_LM: {
    map: "st_dado_paint",
    worn: true,
    metres: 2.1,
    tint: "#9ea894",
    roughness: 0.9,
    relief: 0.58,
  },
  M_studio_dado_line: {
    map: "prop_rosewood_lacquer",
    metres: 0.52,
    tint: "#6e3828",
    roughness: 0.52,
    relief: 0.65,
  },

  // Porcelain, enamelware, lacquer & ceramics
  M_studio_porcelain: {
    map: "al_porcelain",
    worn: true,
    metres: 0.28,
    tint: "#ded7c7",
    roughness: 0.34,
    relief: 0.45,
  },
  M_studio_bath_tile_trim_LM: {
    map: "al_porcelain",
    worn: true,
    metres: 0.26,
    tint: "#445a54",
    roughness: 0.42,
    relief: 0.55,
  },
  M_studio_bowl_blue: {
    map: "vp_china",
    worn: true,
    metres: 0.22,
    tint: "#425b8f",
    roughness: 0.32,
    relief: 0.45,
  },
  M_studio_celadon: {
    map: "al_porcelain",
    worn: true,
    metres: 0.22,
    tint: "#9db09a",
    roughness: 0.32,
    relief: 0.45,
  },
  M_studio_red_lacquer_LM: {
    map: "vd_lacquer",
    worn: true,
    metres: 0.38,
    tint: "#aa4636",
    roughness: 0.42,
    relief: 0.75,
  },
  M_studio_enamel_navy: {
    map: "vd_enamel",
    worn: true,
    metres: 0.24,
    tint: "#283c68",
    roughness: 0.4,
    relief: 0.55,
  },
  M_studio_green_enamel: {
    map: "vd_enamel",
    worn: true,
    metres: 0.28,
    tint: "#3a7056",
    roughness: 0.38,
    relief: 0.55,
  },
  M_studio_biscuit: {
    map: "al_clay",
    worn: true,
    metres: 0.18,
    tint: "#ccc0aa",
    roughness: 0.92,
    relief: 0.85,
  },

  // Hardware metals, verdigris, ebonite & banker's shade
  M_brass: {
    map: "al_brass",
    worn: true,
    metres: 0.26,
    tint: "#d2aa62",
    roughness: 0.42,
    metallic: 0.82,
    relief: 0.65,
  },
  M_brass_LM: {
    map: "al_brass",
    worn: true,
    metres: 0.28,
    tint: "#cca25c",
    roughness: 0.44,
    metallic: 0.58,
    relief: 0.65,
  },
  M_studio_nickel: {
    map: "vp_chrome",
    worn: true,
    metres: 0.24,
    tint: "#c4c0b6",
    roughness: 0.34,
    metallic: 0.86,
    relief: 0.55,
  },
  M_black_iron: {
    map: "vd_hardware",
    worn: true,
    metres: 0.34,
    tint: "#383532",
    roughness: 0.6,
    metallic: 0.78,
    relief: 0.85,
  },
  M_black_iron_LM: {
    map: "vd_hardware",
    worn: true,
    metres: 0.34,
    tint: "#3c3935",
    roughness: 0.62,
    metallic: 0.64,
    relief: 0.85,
  },
  M_studio_wire_mesh: {
    map: "forged_iron",
    metres: 0.16,
    tint: "#3e3c39",
    roughness: 0.56,
    metallic: 0.64,
    relief: 0.8,
  },
  M_studio_bath_verdigris: {
    map: "st_verdigris",
    worn: true,
    metres: 0.18,
    tint: "#a8c4b4",
    roughness: 0.78,
    metallic: 0.36,
    relief: 0.95,
  },
  M_studio_bath_valve_red: {
    map: "vd_enamel",
    worn: true,
    metres: 0.22,
    tint: "#96362e",
    roughness: 0.62,
    metallic: 0.28,
    relief: 0.8,
  },
  M_studio_ebonite: {
    map: "st_ebonite",
    worn: true,
    metres: 0.22,
    tint: "#7a726c",
    roughness: 0.4,
    metallic: 0.04,
    relief: 0.6,
  },
  M_lamp_green_glass: {
    map: "st_green_glass",
    worn: true,
    metres: 0.28,
    tint: "#3d9654",
    roughness: 0.22,
    relief: 0.45,
  },

  // Timber, bamboo, coconut shell, frames & natural organics
  M_studio_frame: {
    map: "al_rosewood",
    worn: true,
    metres: 0.42,
    tint: "#6d4839",
    roughness: 0.5,
    relief: 0.75,
  },
  M_studio_frame_LM: {
    map: "al_rosewood",
    worn: true,
    metres: 0.42,
    tint: "#6d4839",
    roughness: 0.5,
    relief: 0.75,
  },
  M_studio_backing_board: {
    map: "vd_plank",
    worn: true,
    metres: 0.45,
    tint: "#7a5b42",
    roughness: 0.88,
    relief: 0.7,
  },
  M_studio_bamboo: {
    map: "vd_bamboo",
    worn: true,
    metres: 0.32,
    tint: "#b89f6e",
    roughness: 0.72,
    relief: 0.9,
  },
  M_studio_dipper_bamboo: {
    map: "bamboo_culm",
    metres: 0.28,
    tint: "#9e7c4d",
    roughness: 0.68,
    relief: 0.85,
  },
  M_studio_coconut_shell: {
    map: "sh_coconut",
    worn: true,
    metres: 0.18,
    tint: "#583d29",
    roughness: 0.88,
    relief: 1.0,
  },
  M_studio_banana_crown: {
    map: "al_stalk",
    worn: true,
    metres: 0.14,
    tint: "#686238",
    roughness: 0.88,
    relief: 0.95,
  },
  M_candle_wax: {
    map: "sh_wax",
    worn: true,
    metres: 0.14,
    tint: "#e2d8be",
    roughness: 0.54,
    relief: 0.7,
  },

  // Leather, cloth, cords, ribbon, paper & stationery
  M_leather: {
    map: "prop_leather_ledger",
    metres: 0.32,
    tint: "#8e583a",
    roughness: 0.62,
    relief: 0.85,
  },
  M_leather_LM: {
    map: "prop_leather_ledger",
    metres: 0.32,
    tint: "#8e583a",
    roughness: 0.62,
    relief: 0.85,
  },
  M_studio_journal_leather_LM: {
    map: "prop_leather_ledger",
    metres: 0.24,
    tint: "#6c3f28",
    roughness: 0.64,
    relief: 0.85,
  },
  M_studio_sketchbook_cloth: {
    map: "aged_cotton_linen",
    metres: 0.2,
    tint: "#2e362e",
    roughness: 0.92,
    relief: 0.85,
  },
  M_studio_journal_ribbon: {
    map: "al_satin",
    worn: true,
    metres: 0.14,
    tint: "#982824",
    roughness: 0.56,
    sheen: "#7a1d1a",
    relief: 0.65,
  },
  M_umbrella_cloth_LM: {
    map: "aged_cotton_linen",
    metres: 0.26,
    tint: "#28282e",
    roughness: 0.78,
    sheen: "#343640",
    relief: 0.75,
  },
  M_string: {
    map: "vd_rope",
    worn: true,
    metres: 0.14,
    tint: "#b8aa90",
    roughness: 0.92,
    relief: 0.95,
  },
  M_red_string: {
    map: "vd_cord",
    worn: true,
    metres: 0.12,
    tint: "#c4302a",
    roughness: 0.86,
    relief: 0.95,
  },
  M_studio_cotton_tape: {
    map: "prop_cotton_skein",
    metres: 0.12,
    tint: "#b8a686",
    roughness: 0.94,
    relief: 0.85,
  },
  M_paper: {
    map: "vd_card",
    worn: true,
    metres: 0.34,
    tint: "#d6cab0",
    roughness: 0.94,
    relief: 0.55,
  },
  M_paper_LM: {
    map: "vd_card",
    worn: true,
    metres: 0.34,
    tint: "#d6cab0",
    roughness: 0.94,
    relief: 0.55,
  },
  M_studio_rolled_paper_LM: {
    map: "vd_card",
    worn: true,
    metres: 0.32,
    tint: "#d2c4a6",
    roughness: 0.93,
    relief: 0.6,
  },
  M_studio_roll_layers: {
    map: "vd_card",
    worn: true,
    metres: 0.24,
    tint: "#ae9f84",
    roughness: 0.94,
    relief: 0.65,
  },
  M_studio_pencil_varnish: {
    map: "vp_lacquer",
    worn: true,
    metres: 0.18,
    tint: "#8e3a24",
    roughness: 0.44,
    relief: 0.55,
  },
  M_studio_pencil_wood: {
    map: "prop_teak_aged",
    metres: 0.16,
    tint: "#c49c6e",
    roughness: 0.82,
    relief: 0.7,
  },
};

/**
 * Authored-art Studio materials that already have a painted `albedoTexture` (glaze, rice,
 * banana, prints, enamel, gauze) and only need a tactile normal/roughness micro-map without
 * disturbing their authored UVs or artwork.
 */
const ARTWORK_BUMP_PASS: Readonly<
  Record<
    string,
    {
      normal: string;
      scale: number;
      relief: number;
      roughMap?: string;
      roughness?: number;
      clearCoat?: [number, number];
    }
  >
> = {
  M_studio_jar_dark_glaze: {
    normal: "jar_martaban_n",
    scale: 1.4,
    relief: 0.85,
    roughness: 0.26,
    clearCoat: [0.44, 0.2],
  },
  M_studio_cooked_rice: {
    normal: "al_rice_n",
    roughMap: "al_rice_r",
    scale: 4.5,
    relief: 1.05,
    roughness: 0.64,
  },
  M_studio_banana_skin: {
    normal: "ruin_banana_peel_n",
    roughMap: "ruin_banana_peel_r",
    scale: 1.5,
    relief: 0.75,
    roughness: 0.52,
  },
  M_studio_enamel_ware: {
    normal: "vd_enamel_n",
    scale: 3.0,
    relief: 0.45,
    roughness: 0.26,
  },
  M_studio_plate_glaze_LM: {
    normal: "al_porcelain_n",
    scale: 2.8,
    relief: 0.4,
    roughness: 0.22,
  },
  M_studio_page_edges: {
    normal: "paper_fiber_n",
    scale: 3.2,
    relief: 0.55,
  },
  M_studio_page_edges_LM: {
    normal: "paper_fiber_n",
    scale: 3.2,
    relief: 0.55,
  },
  M_mosquito_net: {
    normal: "aged_cotton_linen_n",
    scale: 8.0,
    relief: 0.65,
  },
  M_studio_wire_cover: {
    normal: "forged_iron_n",
    scale: 6.0,
    relief: 0.55,
  },
  M_studio_journal_pages: {
    normal: "paper_fiber_n",
    scale: 2.5,
    relief: 0.34,
  },
  M_studio_study_boats_LM: {
    normal: "paper_fiber_n",
    scale: 2.5,
    relief: 0.34,
  },
  M_studio_study_palms_LM: {
    normal: "paper_fiber_n",
    scale: 2.5,
    relief: 0.34,
  },
  M_studio_study_house_LM: {
    normal: "paper_fiber_n",
    scale: 2.5,
    relief: 0.34,
  },
  M_studio_print_posters: {
    normal: "paper_fiber_n",
    scale: 3.0,
    relief: 0.3,
  },
  M_studio_print_posters_LM: {
    normal: "paper_fiber_n",
    scale: 3.0,
    relief: 0.3,
  },
  M_studio_print_colour_LM: {
    normal: "paper_fiber_n",
    scale: 2.6,
    relief: 0.3,
  },
  M_studio_print_cards: {
    normal: "paper_fiber_n",
    scale: 2.2,
    relief: 0.32,
  },
  M_studio_print_nineties_l: {
    normal: "paper_fiber_n",
    scale: 2.6,
    relief: 0.28,
  },
  M_studio_print_nineties_p: {
    normal: "paper_fiber_n",
    scale: 2.6,
    relief: 0.28,
  },
};

/** Cloth materials that already have `rough_linen_N` + `ORM` and only need woven cotton albedo. */
const LINEN_ALBEDO_PASS: Readonly<Record<string, { tint: string; scale: number }>> = {
  M_linen: { tint: "#d6ccb4", scale: 3.0 },
  M_linen_LM: { tint: "#d6ccb4", scale: 3.0 },
  M_studio_bath_towel_cotton: { tint: "#beb6a4", scale: 3.6 },
  M_canvas_back_LM: { tint: "#a49276", scale: 2.4 },
};

/**
 * Upgrades all untextured / flat materials in `ep1_area_studio.glb` before static batching.
 * Preserves UV2 lightmaps, interactable names, and authored artwork while eliminating flat
 * cartoon surfaces across all 4 studio rooms.
 */
export function applyStudioDetailPass(scene: Scene, container: AssetContainer): void {
  const surfacer = new Surfacer(scene);

  for (const material of container.materials) {
    if (!(material instanceof PBRMaterial)) continue;

    // Preserve any existing lightmapTexture (on *_LM materials, loadStudioLightmap attaches later,
    // but guard defensively in case one is already bound).
    const savedLightmap = material.lightmapTexture;
    const savedLmShadow = material.useLightmapAsShadowmap;

    const surface = STUDIO_SURFACES[material.name];
    if (surface) {
      surfacer.dress(material, surface);
      if (savedLightmap) {
        material.lightmapTexture = savedLightmap;
        material.useLightmapAsShadowmap = savedLmShadow;
      }
      // Subtle translucent glow tone on banker's emerald shade so it never blows out white.
      if (material.name === "M_lamp_green_glass") {
        material.subSurface.isTranslucencyEnabled = true;
        material.subSurface.translucencyIntensity = 0.24;
        material.subSurface.tintColor = Color3.FromHexString("#2f8b47").toLinearSpace();
      }
      continue;
    }

    // Tone down stark pure-white opal banker's shade interior to warm milk-glass.
    if (material.name === "M_lamp_opal_glass") {
      material.albedoColor = Color3.FromHexString("#dfd2b0").toLinearSpace();
      material.roughness = 0.34;
      material.bumpTexture = surfacer.texture("al_porcelain_n");
      material.bumpTexture.level = 0.22;
      continue;
    }

    const linen = LINEN_ALBEDO_PASS[material.name];
    if (linen && !material.albedoTexture) {
      const bc = surfacer.texture("aged_cotton_linen_bc", true).clone();
      bc.uScale = bc.vScale = linen.scale;
      material.albedoTexture = bc;
      material.albedoColor = Color3.FromHexString(linen.tint).toLinearSpace();
      continue;
    }

    const bumpSpec = ARTWORK_BUMP_PASS[material.name];
    if (bumpSpec && !material.bumpTexture) {
      const nTex = surfacer.texture(bumpSpec.normal, true).clone();
      nTex.uScale = nTex.vScale = bumpSpec.scale;
      nTex.level = bumpSpec.relief;
      material.bumpTexture = nTex;
      if (bumpSpec.roughMap && !material.metallicTexture) {
        const rTex = surfacer.texture(bumpSpec.roughMap, true).clone();
        rTex.uScale = rTex.vScale = bumpSpec.scale;
        material.metallicTexture = rTex;
        material.useRoughnessFromMetallicTextureAlpha = false;
        material.useRoughnessFromMetallicTextureGreen = true;
        material.useMetallnessFromMetallicTextureBlue = false;
        material.useAmbientOcclusionFromMetallicTextureRed = false;
      }
      if (bumpSpec.roughness !== undefined) material.roughness = bumpSpec.roughness;
      if (bumpSpec.clearCoat) {
        material.clearCoat.isEnabled = true;
        material.clearCoat.intensity = bumpSpec.clearCoat[0];
        material.clearCoat.roughness = bumpSpec.clearCoat[1];
      }
    }
  }

  surfacer.sweep(container);

  // Lay world-scale triplanar box UVs onto every dressed untextured mesh (preserves UV2 lightmaps!).
  for (const mesh of container.meshes) {
    if (!(mesh instanceof Mesh) || !mesh.geometry || !mesh.isEnabled()) continue;
    const matName = mesh.material?.name ?? "";
    const surface = STUDIO_SURFACES[matName];
    if (!surface || !surface.metres) continue;
    boxUvs(mesh, surface.metres);
  }
}
