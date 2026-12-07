import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Material } from "@babylonjs/core/Materials/material";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import {
  VILLAGE_SHOP_GOODS_ATLAS_URL,
  swapMaterialAlbedoTexture,
} from "@/episodes/ep1/village/VillageBrandLibrary";
import { studioBrandTextureUrl } from "@/episodes/ep1/prologue/StudioKhmerLabels";
import { dressVillageRoad } from "@/episodes/ep1/act1/villageRoadLook";
import { placeBrandedProps, type BrandedPropsResult, type Placement } from "./pagodaBrandedProps";

/**
 * Episode 1's roadside shop kit (tools/areas/shop_interiors.py) prints its goods from one label
 * sheet; in the game that sheet is swapped for the real-brand atlas (Angkor Beer, Ngov Heng fish
 * sauce, Maggi, Fanta, Milo, Caltex, Elephant matches…), the shop newspaper for the Rasmei
 * Kampuchea, and the shop's timber, tin and posters get the village road's damp patina.
 * Returns how many materials were changed.
 */
export function applyRealBrands(scene: Scene, materials: readonly Material[]): number {
  let n = 0;
  if (
    swapMaterialAlbedoTexture(scene, "M_vroad_goods_labels", VILLAGE_SHOP_GOODS_ATLAS_URL, {
      albedoColor: new Color3(0.95, 0.94, 0.91),
      roughness: 0.54,
      anisotropy: 8,
      defaultInvertY: false,
    })
  )
    n++;
  if (
    swapMaterialAlbedoTexture(scene, "M_vroad_shop_news", studioBrandTextureUrl("rasmei_newspaper"), {
      albedoColor: new Color3(0.86, 0.82, 0.74),
      roughness: 0.9,
      defaultInvertY: false,
    })
  )
    n++;
  n += dressVillageRoad(materials);
  // Shut since the achar died: no bulb, tube, sign lamp or shrine candle burns in it.
  for (const material of materials) {
    if (!(material instanceof PBRMaterial)) continue;
    if (!/^M_vroad_shop_(bulb|fluoro|crt|window_glow|noodle_glow|shrine_glow)$/.test(material.name)) continue;
    material.emissiveColor.set(0, 0, 0);
    material.emissiveIntensity = 0;
    material.albedoColor.scaleInPlace(0.5);
    n++;
  }
  return n;
}

/**
 * The road sign's painted tin (`road_sign_face`, tools/areas/ep2_area_road.py): sign-writer's
 * white on faded blue, the Khmer over the romanised name, the distance and an arrow up the
 * road, rust bleeding from the nail holes and the paint flaked at the edges.
 */
export async function paintRoadSign(scene: Scene): Promise<void> {
  const mesh = scene.getMeshByName("road_sign_face");
  if (!(mesh instanceof Mesh)) return;
  // The asset optimiser drops the face's UVs (its material has no texture yet): lay them on
  // again from where its corners stand: u across the face as seen from the road, v down it
  // (the canvas's own rows, as the DynamicTexture is uploaded).
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (positions) {
    const world = mesh.computeWorldMatrix(true);
    const pts: Vector3[] = [];
    for (let i = 0; i < positions.length; i += 3)
      pts.push(Vector3.TransformCoordinates(new Vector3(positions[i], positions[i + 1], positions[i + 2]), world));
    // Seen from the road (from -X looking +X), the reader's right is -Z.
    const across = pts.map((p) => -p.z);
    const up = pts.map((p) => p.y);
    const [a0, a1] = [Math.min(...across), Math.max(...across)];
    const [u0, u1] = [Math.min(...up), Math.max(...up)];
    const uvs: number[] = [];
    pts.forEach((_, i) => uvs.push((across[i] - a0) / (a1 - a0 || 1), 1 - (up[i] - u0) / (u1 - u0 || 1)));
    mesh.setVerticesData(VertexBuffer.UVKind, uvs, false);
  }
  try {
    await document.fonts.load('140px "Koulen"');
  } catch {
    // The system Khmer face stands in.
  }
  const w = 1024,
    h = 576;
  const tex = new DynamicTexture("ep2_road_sign_paint", { width: w, height: h }, scene, true);
  const g = tex.getContext() as CanvasRenderingContext2D;
  let seed = 1932;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  g.fillStyle = "#24466f";
  g.fillRect(0, 0, w, h);
  // Sun-faded toward the top, grime toward the bottom.
  const fade = g.createLinearGradient(0, 0, 0, h);
  fade.addColorStop(0, "rgba(190,200,205,0.28)");
  fade.addColorStop(0.6, "rgba(0,0,0,0)");
  fade.addColorStop(1, "rgba(40,28,16,0.35)");
  g.fillStyle = fade;
  g.fillRect(0, 0, w, h);
  g.strokeStyle = "rgba(232,228,214,0.92)";
  g.lineWidth = 14;
  g.strokeRect(26, 26, w - 52, h - 52);
  g.fillStyle = "rgba(236,232,218,0.95)";
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = '150px "Koulen", "Khmer Sangam MN", "Khmer OS", sans-serif';
  g.fillText("វត្តព្រៃស្រែ", w * 0.45, h * 0.36);
  g.font = 'bold 64px "Big Shoulders Display", "Arial Narrow", sans-serif';
  g.fillText("WAT PREY SRE", w * 0.45, h * 0.66);
  g.font = '58px "Koulen", "Khmer Sangam MN", sans-serif';
  g.fillText("១ គ.ម.  ·  1 KM", w * 0.45, h * 0.83);
  // The arrow, up the road.
  g.beginPath();
  const ax = w * 0.87,
    ay = h * 0.5;
  g.moveTo(ax, ay - 150);
  g.lineTo(ax + 62, ay - 70);
  g.lineTo(ax + 22, ay - 70);
  g.lineTo(ax + 22, ay + 150);
  g.lineTo(ax - 22, ay + 150);
  g.lineTo(ax - 22, ay - 70);
  g.lineTo(ax - 62, ay - 70);
  g.closePath();
  g.fill();
  // Rust from the nails, flaked paint, scratches.
  for (const nx of [0.09, 0.91]) {
    const x = nx * w;
    const rust = g.createLinearGradient(x, 40, x, 320);
    rust.addColorStop(0, "rgba(120,58,20,0.85)");
    rust.addColorStop(1, "rgba(120,58,20,0)");
    g.fillStyle = rust;
    g.fillRect(x - 9, 40, 18, 280);
    g.fillStyle = "#3b2414";
    g.beginPath();
    g.arc(x, 52, 9, 0, Math.PI * 2);
    g.fill();
  }
  for (let k = 0; k < 140; k++) {
    const edge = rand() < 0.7;
    const x = edge ? (rand() < 0.5 ? rand() * 70 : w - rand() * 70) : rand() * w;
    const y = edge ? rand() * h : rand() < 0.5 ? rand() * 60 : h - rand() * 60;
    const r = 3 + rand() * 16;
    g.fillStyle = rand() < 0.6 ? "rgba(98,62,36,0.85)" : "rgba(150,150,140,0.6)";
    g.beginPath();
    g.ellipse(x, y, r, r * (0.4 + rand() * 0.6), rand() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = "rgba(210,210,200,0.25)";
  g.lineWidth = 1.5;
  for (let k = 0; k < 40; k++) {
    const x = rand() * w,
      y = rand() * h;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + (rand() - 0.5) * 140, y + (rand() - 0.5) * 40);
    g.stroke();
  }
  tex.update(false);
  tex.wrapU = tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = 8;
  const mat = mesh.material;
  if (mat instanceof PBRMaterial) {
    mat.albedoTexture = tex;
    mat.albedoColor.set(1, 1, 1);
    mat.metallic = 0.25;
    mat.roughness = 0.62;
  }
}

/**
 * Real things left at Ta Saing's: a Coca-Cola and a Caltex tin of kerosene at the roadside
 * spirit house (the road's offering, as the note says), Milo reused for sugar and a Castrol 2T
 * tin under the house by the stove and the motorbike, the Rasmei on the bamboo platform, Tiger
 * Balm and Nin Jiom by the pillows upstairs. Runtime X east / Z south.
 */
const ROAD_PROPS: { from: number; list: Placement[] }[] = [
  {
    from: 1.5,
    list: [
      {
        kind: "bottle",
        name: "road_spirit_coca_cola",
        brand: "coca_cola_label",
        bodyHex: "#b3121a",
        capHex: "#c9c9c4",
        radius: 0.033,
        height: 0.122,
        metal: 0.7,
        at: [5.9, 9.62],
        rotY: 0.6,
      },
    ],
  },
  {
    from: 1.2,
    list: [
      {
        kind: "bottle",
        name: "road_kitchen_milo",
        brand: "milo_tin_label",
        bodyHex: "#1f6b34",
        capHex: "#b9b7b0",
        radius: 0.052,
        height: 0.14,
        metal: 0.8,
        at: [-14.45, 2.65],
        rotY: 1.2,
      },
      {
        kind: "bottle",
        name: "road_kitchen_caltex",
        brand: "caltex_kerosene",
        bodyHex: "#9c2a1e",
        capHex: "#c8b88a",
        radius: 0.058,
        height: 0.17,
        neck: 0.02,
        metal: 0.72,
        at: [-14.35, 1.82],
        rotY: 2.2,
      },
      {
        kind: "bottle",
        name: "road_moto_castrol",
        brand: "castrol_2t_tin",
        bodyHex: "#1d6a36",
        capHex: "#c0b8a0",
        radius: 0.05,
        height: 0.16,
        neck: 0.018,
        metal: 0.75,
        at: [-11.8, 1.45],
        rotY: 0.4,
      },
      {
        kind: "flat",
        name: "road_kre_rasmei",
        brand: "rasmei_newspaper",
        edgeHex: "#d9d3c3",
        size: [0.3, 0.006, 0.42],
        at: [-13.35, -0.55],
        rotY: 0.5,
      },
    ],
  },
  {
    from: 3.4,
    list: [
      {
        kind: "bottle",
        name: "road_room_tiger_balm",
        brand: "tiger_balm_label",
        bodyHex: "#cfa64a",
        capHex: "#c7a24a",
        radius: 0.021,
        height: 0.018,
        metal: 0.6,
        lid: "tiger_balm_label",
        at: [-14.85, 1.42],
      },
      {
        kind: "bottle",
        name: "road_room_nin_jiom",
        brand: "nin_jiom_bottle",
        bodyHex: "#3a1c10",
        capHex: "#d8d2c4",
        radius: 0.028,
        height: 0.1,
        neck: 0.028,
        alpha: 0.86,
        at: [-14.7, 1.5],
        rotY: 0.8,
      },
    ],
  },
];

export function addRoadBrandedProps(scene: Scene): BrandedPropsResult[] {
  return ROAD_PROPS.map((group, i) => placeBrandedProps(scene, `ep2_road_brand_${i}`, group.list, group.from));
}

/**
 * The scripture house and the cremation ground (Scene 3): a box of Elephant matches by the
 * altar lamp and Tiger Balm by the abbot's register; on the old tower's step the rusted
 * Caltex kerosene tin of the note; in the funeral sala, a Coca-Cola left on the bench from
 * the last cremation, and an Angkor beer by the tower where the men who tend the fire sat.
 */
const VAULT_PROPS: { from: number; list: Placement[] }[] = [
  {
    from: 2.4,
    list: [
      {
        kind: "box",
        name: "vault_altar_matches",
        brand: "matchbox_label",
        bodyHex: "#d8c7a0",
        size: [0.052, 0.016, 0.036],
        at: [4.9, -23.55],
        rotY: 0.5,
        topBrand: "matchbox_label",
      },
      {
        kind: "bottle",
        name: "vault_reading_tiger_balm",
        brand: "tiger_balm_label",
        bodyHex: "#cfa64a",
        capHex: "#c7a24a",
        radius: 0.021,
        height: 0.018,
        metal: 0.6,
        lid: "tiger_balm_label",
        at: [-2.75, -24.62],
      },
    ],
  },
  {
    from: 1.6,
    list: [
      {
        kind: "bottle",
        name: "vault_tower_caltex",
        brand: "caltex_kerosene",
        bodyHex: "#7a3a22",
        capHex: "#8a7a5a",
        radius: 0.06,
        height: 0.19,
        neck: 0.02,
        metal: 0.55,
        at: [-20.27, -2.32],
        rotY: 2.6,
      },
      {
        kind: "bottle",
        name: "vault_tower_angkor",
        brand: "angkor_beer_label",
        bodyHex: "#4a2a10",
        capHex: "#c8b070",
        radius: 0.032,
        height: 0.23,
        neck: 0.034,
        alpha: 0.88,
        at: [-20.1, 0.05],
        rotY: 0.3,
      },
      {
        kind: "bottle",
        name: "vault_sala_coca_cola",
        brand: "coca_cola_label",
        bodyHex: "#b3121a",
        capHex: "#c9c9c4",
        radius: 0.033,
        height: 0.122,
        metal: 0.7,
        at: [10.15, 3.95],
        rotY: 1.1,
      },
    ],
  },
];

export function addVaultBrandedProps(scene: Scene): BrandedPropsResult[] {
  return VAULT_PROPS.map((group, i) => placeBrandedProps(scene, `ep2_vault_brand_${i}`, group.list, group.from));
}
