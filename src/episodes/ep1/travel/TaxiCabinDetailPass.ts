import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { boxUvs, Surfacer, type Surface } from "../village/FuneralTextures";

/**
 * Full automotive PBR map sets (`_bc`, `_n`, and `_r` when `worn`) for every flat/untextured
 * interior material in `ep1_taxi_cabin.glb`. Applied before static cabin batching in
 * `TaxiVisuals.ts`, strictly skipping skinned / morph-target meshes (driver & Sora).
 */
const CABIN_SURFACES: Readonly<Record<string, Surface>> = {
  // Dashboard cast-iron wrinkle enamel, radio housing, firewall & steering column
  M_cab_wrinkle_enamel: {
    map: "tc_wrinkle_enamel",
    worn: true,
    metres: 0.24,
    tint: "#606064",
    roughness: 0.64,
    metallic: 0.16,
    relief: 0.95,
  },
  // Phenolic Bakelite steering wheel rim, spokes, gear knob, dash knobs & fusebox
  // Keep roughness = 1.0 when `worn: true` so Babylon multiplies `1.0 * tc_bakelite_r.g`
  // (~0.24..0.40) instead of crushing effective roughness to ~0.08 mirror pinpricks.
  M_cab_bakelite: {
    map: "tc_bakelite",
    worn: true,
    metres: 0.22,
    tint: "#786e66",
    roughness: 1.0,
    relief: 0.22,
  },
  M_taxi_bakelite: {
    map: "tc_bakelite",
    worn: true,
    metres: 0.22,
    tint: "#786e66",
    roughness: 1.0,
    relief: 0.22,
  },
  M_cab_bakelite_matte: {
    map: "tc_bakelite",
    worn: false,
    metres: 0.24,
    tint: "#66605a",
    roughness: 0.54,
    relief: 0.24,
  },
  // Ribbed dirty monsoon rubber floor mats, pedal treads & gear gaiter
  M_cab_rubber: {
    map: "tc_rubber_mat",
    worn: true,
    metres: 0.28,
    tint: "#847e78",
    roughness: 0.82,
    relief: 1.0,
  },
  M_taxi_rubber: {
    map: "tc_rubber_mat",
    worn: true,
    metres: 0.28,
    tint: "#847e78",
    roughness: 0.82,
    relief: 1.0,
  },
  // Aged 1933 brushed nickel-chrome trim, bezels, steering collars, horn ring & mirror frame
  // Scalar brushed roughness (~0.42-0.44, no low-roughness map multiplication) blends cabin
  // point-light reflections into a cohesive brushed sheen with zero white pinprick polka-dots.
  M_cab_aged_chrome: {
    map: "tc_chrome",
    worn: false,
    metres: 0.26,
    tint: "#beb8ac",
    roughness: 0.44,
    metallic: 0.88,
    relief: 0.2,
  },
  M_taxi_aged_nickel: {
    map: "tc_chrome",
    worn: false,
    metres: 0.26,
    tint: "#a8a294",
    roughness: 0.42,
    metallic: 0.86,
    relief: 0.22,
  },
  // Aged brass, bronze takrut amulet, copper firewall pipe & forged dark iron
  M_cab_aged_brass: {
    map: "al_brass",
    worn: true,
    metres: 0.22,
    tint: "#c69e56",
    roughness: 0.4,
    metallic: 0.86,
    relief: 0.75,
  },
  M_cab_takrut_bronze: {
    map: "al_chased",
    worn: true,
    metres: 0.08,
    tint: "#b48842",
    roughness: 0.42,
    metallic: 0.84,
    relief: 1.0,
  },
  M_cab_copper_conduit: {
    map: "al_brass",
    worn: true,
    metres: 0.22,
    tint: "#b4663e",
    roughness: 0.42,
    metallic: 0.84,
    relief: 0.7,
  },
  M_cab_dark_iron: {
    map: "vd_hardware",
    worn: true,
    metres: 0.28,
    tint: "#4c4844",
    roughness: 0.58,
    metallic: 0.78,
    relief: 0.85,
  },
  // Pebbled coachbuilt pillar leatherette, headliner bows & coarse firewall felt
  M_cab_pillar_leatherette: {
    map: "tc_leatherette",
    worn: true,
    metres: 0.34,
    tint: "#726e6a",
    roughness: 0.78,
    relief: 0.85,
  },
  M_cab_firewall_felt: {
    map: "tc_felt",
    worn: true,
    metres: 0.4,
    tint: "#80786e",
    roughness: 0.94,
    relief: 0.9,
  },
  // Weathered chipped red enamel (taximeter flag & under-dash match tin — eliminates flat red plastic!)
  M_cab_red_enamel: {
    map: "vd_enamel",
    worn: true,
    metres: 0.22,
    tint: "#7c261e",
    roughness: 0.44,
    metallic: 0.14,
    relief: 0.78,
  },
  // Twisted sacred mirror charm cords, braided under-dash cloth wire, rear bamboo & privacy blind
  M_cab_sacred_red_cord: {
    map: "vd_cord",
    worn: true,
    metres: 0.06,
    tint: "#9e241e",
    roughness: 0.9,
    relief: 1.0,
  },
  M_cab_sacred_white_cord: {
    map: "vd_rope",
    worn: true,
    metres: 0.06,
    tint: "#b6aa92",
    roughness: 0.94,
    relief: 1.0,
  },
  M_cab_braided_wire: {
    map: "vd_rope",
    worn: true,
    metres: 0.08,
    tint: "#423a32",
    roughness: 0.88,
    relief: 0.95,
  },
  M_cab_rear_bamboo: {
    map: "vd_bamboo",
    worn: true,
    metres: 0.28,
    tint: "#a48452",
    roughness: 0.76,
    relief: 0.95,
  },
  M_cab_silk_shade: {
    map: "tc_curtain_silk",
    worn: true,
    metres: 0.36,
    tint: "#8e8474",
    roughness: 0.86,
    sheen: "#4a4438",
    relief: 0.85,
  },
  // Sora's sketchbook, cuff buttons & antique gold watch bezel
  M_cab_sketchbook_cover: {
    map: "prop_leather_ledger",
    metres: 0.24,
    tint: "#6e442c",
    roughness: 0.66,
    relief: 0.85,
  },
  M_cab_sketchbook_pages: {
    map: "vd_card",
    worn: true,
    metres: 0.24,
    tint: "#d0c4a6",
    roughness: 0.92,
    relief: 0.6,
  },
  M_cab_pearl_button: {
    map: "al_porcelain",
    worn: true,
    metres: 0.04,
    tint: "#dfd8c6",
    roughness: 0.26,
    relief: 0.4,
  },
  M_taxi_sora_watch_gold: {
    map: "al_brass",
    worn: true,
    metres: 0.08,
    tint: "#d4ae5c",
    roughness: 0.28,
    metallic: 0.92,
    relief: 0.45,
  },
};

/** Authored printed cabin faces that keep their own artwork and gain subtle micro-relief. */
const PRINTED_BUMP: Readonly<Record<string, { normal: string; scale: number; relief: number }>> = {
  M_cab_aged_newspaper: { normal: "paper_fiber_n", scale: 3.0, relief: 0.48 },
  M_cab_aged_map: { normal: "paper_fiber_n", scale: 2.8, relief: 0.48 },
  M_cab_radio_dial: { normal: "vd_tin_n", scale: 2.0, relief: 0.24 },
  M_cab_meter_face: { normal: "vd_tin_n", scale: 2.2, relief: 0.28 },
};

/** Glossy chrome, nickel and phenolic Bakelite trim that needs specular AA to prevent fireflies. */
const SPECULAR_AA_TRIM =
  /^M_(cab_aged_chrome|taxi_aged_nickel|cab_bakelite|taxi_bakelite|cab_bakelite_matte)$/;

/** Steering-wheel meshes that carry authored toroidal/cylindrical UVs when present. */
const AUTHORED_WHEEL_UV_MESH = /^taxi_steering_wheel_(rim|spokes|chrome|chevron)/;

/**
 * Dresses all flat/untextured 1933 Citroën Rosalie cabin interior materials in rich period
 * PBR textures before static trim batching. Never re-UVs morph-target or driver/Sora meshes,
 * and preserves authored steering-wheel UVs when present on the mesh.
 */
export function applyTaxiCabinDetailPass(scene: Scene, cabin: AssetContainer): void {
  const surfacer = new Surfacer(scene);

  for (const material of cabin.materials) {
    if (!(material instanceof PBRMaterial)) continue;

    const surface = CABIN_SURFACES[material.name];
    if (surface) {
      surfacer.dress(material, surface);
      if (SPECULAR_AA_TRIM.test(material.name)) {
        material.enableSpecularAntiAliasing = true;
      }
      if (material.name === "M_cab_bakelite" || material.name === "M_taxi_bakelite") {
        material.clearCoat.isEnabled = true;
        material.clearCoat.intensity = 0.22;
        material.clearCoat.roughness = 0.34;
      }
      continue;
    }

    const bump = PRINTED_BUMP[material.name];
    if (bump && !material.bumpTexture) {
      const nTex = surfacer.texture(bump.normal, true).clone();
      nTex.uScale = nTex.vScale = bump.scale;
      nTex.level = bump.relief;
      material.bumpTexture = nTex;
    }
  }

  surfacer.sweep(cabin);

  // Lay world-scale triplanar box UVs onto dressed non-morph cabin trim meshes without authored wheel UVs.
  for (const mesh of cabin.meshes) {
    if (!(mesh instanceof Mesh) || !mesh.geometry || !mesh.isEnabled()) continue;
    if (mesh.morphTargetManager || mesh.skeleton) continue;
    if (/taxi_driver|taxi_sora/.test(mesh.name)) continue;
    const matName = mesh.material?.name ?? "";
    const surface = CABIN_SURFACES[matName];
    if (!surface || !surface.metres) continue;
    if (AUTHORED_WHEEL_UV_MESH.test(mesh.name) && mesh.isVerticesDataPresent(VertexBuffer.UVKind)) {
      continue;
    }
    boxUvs(mesh, surface.metres);
  }
}
