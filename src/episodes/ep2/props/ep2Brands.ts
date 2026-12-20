import type { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Material } from "@babylonjs/core/Materials/material";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { studioBrandTextureUrl } from "@/episodes/ep1/prologue/StudioKhmerLabels";
import { dressVillageRoad } from "@/episodes/ep1/act1/villageRoadLook";
import { swapShopLabels } from "@/episodes/ep1/village/VillageShopBrands";
import { roadCurveYaw, roadPoint } from "../road/roadCurve";
import { placeBrandedProps, type BrandedPropsResult, type Placement } from "./pagodaBrandedProps";

/**
 * The road's Episode 1 pieces (the family's motorbike and radio, from the village kits) get the
 * village road's damp patina, and nothing that once glowed in them burns: the house is shut
 * since the achar died. The shop's glass (the cigarette case, the sweet jars) is made clear:
 * exported as a pale tint it reads as milky plastic under the lamp. Returns how many materials
 * were changed.
 */
export function applyRealBrands(scene: Scene, materials: readonly Material[]): number {
  let n = 0;
  n += dressVillageRoad(materials);
  // Swap Ming Nary Noodle Shop & Srey Mom Grocery interior shelves onto Episode 1's real goods atlas.
  n += swapShopLabels(scene).length;
  const baseUrl = `${import.meta.env.BASE_URL}assets/ep2/road-brands/`;
  for (const material of materials) {
    if (!(material instanceof PBRMaterial)) continue;
    if (material.name === "M_ep2_road_real_milestone") {
      if (material.albedoTexture instanceof Texture) {
        material.albedoTexture.uScale = -1;
        material.albedoTexture.uOffset = 1;
        material.albedoTexture.wrapU = Texture.WRAP_ADDRESSMODE;
      }
      n++;
      continue;
    }
    if (material.name === "M_ep2_ritual_packs") {
      const tex = new Texture(`${baseUrl}atlas_ritual_packs_bc.webp`, scene, false, false);
      tex.anisotropicFilteringLevel = 8;
      material.albedoTexture = tex;
      material.albedoColor.set(0.95, 0.93, 0.89);
      material.roughness = 0.56;
      material.metallic = 0.04;
      n++;
      continue;
    }
    if (material.name === "M_ep2_road_glass") {
      material.albedoColor.set(0.03, 0.035, 0.035);
      material.alpha = 0.14;
      material.metallic = 0;
      material.roughness = 0.04;
      material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
      material.backFaceCulling = false;
      n++;
      continue;
    }
    // Keep hanging enamel bulbs, spirit shrines, and frosted shop windows glowing softly warm at night.
    if (material.name === "M_vroad_shop_bulb") {
      material.albedoColor.set(0.95, 0.78, 0.46);
      material.emissiveColor.set(1.0, 0.68, 0.3);
      material.emissiveIntensity = 1.85;
      n++;
      continue;
    }
    if (material.name === "M_vroad_shop_shrine_glow") {
      material.albedoColor.set(0.85, 0.35, 0.12);
      material.emissiveColor.set(1.0, 0.34, 0.1);
      material.emissiveIntensity = 1.35;
      n++;
      continue;
    }
    if (material.name === "M_vroad_shop_window_glow") {
      material.albedoColor.set(0.45, 0.34, 0.2);
      material.emissiveColor.set(0.85, 0.56, 0.24);
      material.emissiveIntensity = 0.55;
      n++;
      continue;
    }
    if (!/^M_vroad_shop_(fluoro|crt|noodle_glow)$/.test(material.name)) continue;
    material.emissiveColor.set(0, 0, 0);
    material.emissiveIntensity = 0;
    material.albedoColor.scaleInPlace(0.5);
    n++;
  }
  return n;
}

/**
 * Lays planar UVs on any vertical sign quad rotated along the curving road, computing the
 * reader's horizontal right vector from the quad's outward world normal (`Cross(N, Up)` in
 * Babylon left-handed space). Uses `v = 0` at bottom, `v = 1` at top (`invertY = true` WebPs).
 */
function layOrientedFaceUVs(mesh: Mesh): void {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!positions || positions.length < 9) return;
  const world = mesh.computeWorldMatrix(true);
  const pts: Vector3[] = [];
  for (let i = 0; i < positions.length; i += 3)
    pts.push(
      Vector3.TransformCoordinates(
        new Vector3(positions[i], positions[i + 1], positions[i + 2]),
        world,
      ),
    );
  const normals = mesh.getVerticesData(VertexBuffer.NormalKind);
  const avgN = new Vector3(0, 0, 0);
  if (normals && normals.length >= 9) {
    const tmp = new Vector3();
    for (let i = 0; i < normals.length; i += 3) {
      Vector3.TransformNormalFromFloatsToRef(
        normals[i],
        normals[i + 1],
        normals[i + 2],
        world,
        tmp,
      );
      avgN.addInPlace(tmp);
    }
  } else {
    const e1 = pts[1].subtract(pts[0]);
    const e2 = pts[2].subtract(pts[0]);
    Vector3.CrossToRef(e1, e2, avgN);
  }
  avgN.y = 0;
  if (avgN.lengthSquared() < 1e-6) avgN.set(1, 0, 0);
  else avgN.normalize();
  const right = Vector3.Cross(avgN, Vector3.Up()).normalize();
  const across = pts.map((p) => Vector3.Dot(p, right));
  const up = pts.map((p) => p.y);
  const [a0, a1] = [Math.min(...across), Math.max(...across)];
  const [u0, u1] = [Math.min(...up), Math.max(...up)];
  const uvs: number[] = [];
  for (let i = 0; i < pts.length; i++) {
    uvs.push((across[i] - a0) / (a1 - a0 || 1), (up[i] - u0) / (u1 - u0 || 1));
  }
  mesh.setVerticesData(VertexBuffer.UVKind, uvs, false);
}

/** Resolves a Scene I banner, service board, or tin sponsor plaque mesh name to its baked texture stem. */
function roadBrandStem(meshName: string): string | null {
  if (meshName === "shop_sign_face") return "banner_tasaing_shop";
  if (!meshName.startsWith("ep2_brand_")) return null;
  const rest = meshName.slice("ep2_brand_".length).replace(/_[ab]$/, "");
  if (/^(banner|board)_/.test(rest)) return rest;
  const plaque =
    /^(plaque_[a-z0-9_]+?)(?:_(noodle|grocery|incense|offering|coffin|tasaing))?$/.exec(rest);
  if (plaque) return plaque[1];
  return null;
}

/**
 * Applies Episode 1-style vintage enamel banners, Khmer service boards, and rusted tin sponsor
 * plaques (`public/assets/ep2/road-brands/*_{bc,n}.webp`) to every curved-road shop sign quad
 * with crisp un-compressed WebP albedo + tangent-space corrosion normal maps.
 */
export function paintRoadBanners(scene: Scene): number {
  const baseUrl = `${import.meta.env.BASE_URL}assets/ep2/road-brands/`;
  const texCache = new Map<string, { bc: Texture; n: Texture }>();
  const getPair = (stem: string) => {
    let pair = texCache.get(stem);
    if (!pair) {
      const bc = new Texture(`${baseUrl}${stem}_bc.webp`, scene, false, true);
      bc.wrapU = bc.wrapV = Texture.CLAMP_ADDRESSMODE;
      bc.anisotropicFilteringLevel = 8;
      const n = new Texture(`${baseUrl}${stem}_n.webp`, scene, false, true);
      n.wrapU = n.wrapV = Texture.CLAMP_ADDRESSMODE;
      n.anisotropicFilteringLevel = 4;
      pair = { bc, n };
      texCache.set(stem, pair);
    }
    return pair;
  };

  let count = 0;
  for (const mesh of scene.meshes) {
    if (!(mesh instanceof Mesh)) continue;
    const stem = roadBrandStem(mesh.name);
    if (!stem) continue;
    layOrientedFaceUVs(mesh);
    const { bc, n } = getPair(stem);
    const isPlaque = stem.startsWith("plaque_");
    const mat = new PBRMaterial(`M_ep2_painted_${mesh.name}`, scene);
    mat.albedoTexture = bc;
    mat.albedoColor = new Color3(0.95, 0.93, 0.9);
    mat.bumpTexture = n;
    mat.bumpTexture.level = isPlaque ? 0.85 : 0.65;
    mat.metallic = isPlaque ? 0.34 : 0.16;
    mat.roughness = isPlaque ? 0.56 : 0.66;
    mat.backFaceCulling = false;
    mat.maxSimultaneousLights = 8;
    mesh.material = mat;
    count++;
  }
  if (import.meta.env.DEV) console.info(`[Ep2Brands] painted ${count} Episode 1-style road signs`);
  return count;
}

/**
 * The asset optimiser drops a painted face's UVs (its material has no texture yet): lays them
 * on again from where its corners stand, u across the face as its reader sees it (`right`: the
 * reader's right along runtime Z, +1 or -1), v down it (the canvas's own rows, as a
 * DynamicTexture is uploaded).
 */
function layFaceUVs(mesh: Mesh, right: 1 | -1): void {
  const positions = mesh.getVerticesData(VertexBuffer.PositionKind);
  if (!positions) return;
  const world = mesh.computeWorldMatrix(true);
  const pts: Vector3[] = [];
  for (let i = 0; i < positions.length; i += 3)
    pts.push(
      Vector3.TransformCoordinates(
        new Vector3(positions[i], positions[i + 1], positions[i + 2]),
        world,
      ),
    );
  const across = pts.map((p) => right * p.z);
  const up = pts.map((p) => p.y);
  const [a0, a1] = [Math.min(...across), Math.max(...across)];
  const [u0, u1] = [Math.min(...up), Math.max(...up)];
  const uvs: number[] = [];
  pts.forEach((_, i) =>
    uvs.push((across[i] - a0) / (a1 - a0 || 1), 1 - (up[i] - u0) / (u1 - u0 || 1)),
  );
  mesh.setVerticesData(VertexBuffer.UVKind, uvs, false);
}

async function loadFonts(): Promise<void> {
  try {
    await Promise.all([
      document.fonts.load('140px "Koulen"'),
      document.fonts.load('40px "Preah Vihear"'),
    ]);
  } catch {
    // The system Khmer face stands in.
  }
}

/** Puts a finished canvas on a face's material as its painted colour. */
function setPaint(mesh: Mesh, tex: DynamicTexture, metallic: number, roughness: number): void {
  tex.update(false);
  tex.wrapU = tex.wrapV = Texture.CLAMP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = 8;
  const mat = mesh.material;
  if (mat instanceof PBRMaterial) {
    mat.albedoTexture = tex;
    mat.albedoColor.set(1, 1, 1);
    mat.metallic = metallic;
    mat.roughness = roughness;
  }
}

/** A small seeded random, so the weathering is the same every night. */
function seeded(seed: number): () => number {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/**
 * The road sign's painted tin (`road_sign_face`, tools/areas/ep2_area_road.py): sign-writer's
 * white on faded blue, the Khmer over the romanised name, the distance and an arrow up the
 * road, rust bleeding from the nail holes and the paint flaked at the edges.
 */
export async function paintRoadSign(scene: Scene): Promise<void> {
  const mesh = scene.getMeshByName("road_sign_face");
  if (!(mesh instanceof Mesh)) return;
  // Seen from the road (from -X looking +X), the reader's right is -Z.
  layFaceUVs(mesh, -1);
  await loadFonts();
  const w = 1024,
    h = 576;
  const tex = new DynamicTexture("ep2_road_sign_paint", { width: w, height: h }, scene, true);
  const g = tex.getContext() as CanvasRenderingContext2D;
  const rand = seeded(1932);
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
  setPaint(mesh, tex, 0.25, 0.62);
}

/** Khmer numerals, as a shop calendar prints its days. */
function khmerDigits(n: number): string {
  return String(n).replace(/[0-9]/g, (d) => "០១២៣៤៥៦៧៨៩"[Number(d)]);
}

/** Flaked paint and grime over a painted board: patches at the edges, a few scratches. */
function weather(
  g: CanvasRenderingContext2D,
  w: number,
  h: number,
  rand: () => number,
  flakes: number,
  bare: string,
): void {
  for (let k = 0; k < flakes; k++) {
    const edge = rand() < 0.75;
    const x = edge ? (rand() < 0.5 ? rand() * w * 0.06 : w - rand() * w * 0.06) : rand() * w;
    const y = edge ? rand() * h : rand() < 0.5 ? rand() * h * 0.12 : h - rand() * h * 0.12;
    const r = 2 + rand() * h * 0.05;
    g.fillStyle = rand() < 0.65 ? bare : "rgba(60,44,30,0.55)";
    g.beginPath();
    g.ellipse(x, y, r, r * (0.4 + rand() * 0.6), rand() * Math.PI, 0, Math.PI * 2);
    g.fill();
  }
  const grime = g.createLinearGradient(0, 0, 0, h);
  grime.addColorStop(0, "rgba(30,22,14,0.28)");
  grime.addColorStop(0.35, "rgba(0,0,0,0)");
  grime.addColorStop(1, "rgba(48,34,20,0.32)");
  g.fillStyle = grime;
  g.fillRect(0, 0, w, h);
}

/**
 * Ta Saing's signboard (`shop_sign_face`, on the veranda beam toward the road): sign-writer's
 * red Khmer on a cream ground faded by twenty monsoons, "Ta Saing's shop" and under it what
 * he sold the pagoda's people, kerosene, rice, candles, incense and robes; the paint flaked to
 * the grey board at the ends, rust from the nails.
 */
export async function paintShopSign(scene: Scene): Promise<void> {
  const mesh = scene.getMeshByName("shop_sign_face");
  if (!(mesh instanceof Mesh)) return;
  // It faces the road (+X): read from there, the reader's right is +Z.
  layFaceUVs(mesh, 1);
  await loadFonts();
  const w = 2048,
    h = 256;
  const tex = new DynamicTexture("ep2_shop_sign_paint", { width: w, height: h }, scene, true);
  const g = tex.getContext() as CanvasRenderingContext2D;
  const rand = seeded(2311);
  g.fillStyle = "#b9ae94";
  g.fillRect(0, 0, w, h);
  g.strokeStyle = "rgba(150,34,26,0.9)";
  g.lineWidth = 10;
  g.strokeRect(18, 16, w - 36, h - 32);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "rgba(156,30,22,0.95)";
  g.font = '112px "Koulen", "Khmer Sangam MN", "Khmer OS", sans-serif';
  g.fillText("ហាង តាសាំង", w * 0.5, h * 0.4);
  g.fillStyle = "rgba(28,44,86,0.92)";
  g.font = '50px "Preah Vihear", "Khmer Sangam MN", sans-serif';
  g.fillText("ប្រេងកាត · អង្ករ · ទៀន · ធូប · ស្បង់ចីពរ", w * 0.5, h * 0.78);
  // Lotus buds painted at either end, as the sign-writer does for a pagoda's man.
  for (const cx of [w * 0.09, w * 0.91]) {
    g.fillStyle = "rgba(170,60,52,0.85)";
    g.beginPath();
    g.moveTo(cx, h * 0.18);
    g.quadraticCurveTo(cx + 46, h * 0.5, cx, h * 0.8);
    g.quadraticCurveTo(cx - 46, h * 0.5, cx, h * 0.18);
    g.fill();
    g.strokeStyle = "rgba(60,96,48,0.8)";
    g.lineWidth = 7;
    g.beginPath();
    g.moveTo(cx, h * 0.8);
    g.lineTo(cx, h * 0.92);
    g.stroke();
  }
  for (const nx of [0.03, 0.97]) {
    const x = nx * w;
    const rust = g.createLinearGradient(x, 30, x, h);
    rust.addColorStop(0, "rgba(118,56,20,0.8)");
    rust.addColorStop(1, "rgba(118,56,20,0)");
    g.fillStyle = rust;
    g.fillRect(x - 6, 30, 12, h - 40);
  }
  weather(g, w, h, rand, 220, "rgba(118,110,96,0.9)");
  setPaint(mesh, tex, 0.0, 0.78);
}

/**
 * The calendar on the shop's back wall (`shop_calendar_face`): a Hao Hao noodle calendar, its
 * pack across the top, still on Phatrabot, the month of Pchum Ben; the fifteen days of the
 * festival ringed in red ballpoint, the last of them tonight.
 */
export async function paintShopCalendar(scene: Scene): Promise<void> {
  const mesh = scene.getMeshByName("shop_calendar_face");
  if (!(mesh instanceof Mesh)) return;
  // On the back wall facing into the shop (+X): the reader's right is +Z.
  layFaceUVs(mesh, 1);
  await loadFonts();
  const w = 704,
    h = 1012;
  const tex = new DynamicTexture("ep2_shop_calendar_paint", { width: w, height: h }, scene, true);
  const g = tex.getContext() as CanvasRenderingContext2D;
  const rand = seeded(915);
  g.fillStyle = "#ece4d0";
  g.fillRect(0, 0, w, h);
  // The noodle company's pack, printed across the top.
  const pack = await new Promise<HTMLImageElement | null>((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = studioBrandTextureUrl("haohao_noodles");
  });
  g.fillStyle = "#b5261e";
  g.fillRect(0, 0, w, 330);
  if (pack) {
    const ph = 290,
      pw = ph * (pack.width / pack.height);
    g.drawImage(pack, (w - pw) / 2, 20, pw, ph);
  }
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.fillStyle = "#8e1a14";
  g.fillRect(0, 348, w, 92);
  g.fillStyle = "#f3e7c6";
  g.font = '50px "Koulen", "Khmer Sangam MN", sans-serif';
  g.fillText("ខែភទ្របទ · SEPTEMBER", w / 2, 396);
  // The month: seven columns, the first falling on a Tuesday.
  const days = ["អាទិត្យ", "ច័ន្ទ", "អង្គារ", "ពុធ", "ព្រហស្បតិ៍", "សុក្រ", "សៅរ៍"];
  const gx = 22,
    gy = 456,
    cw = (w - 44) / 7,
    ch = 88;
  g.font = '22px "Preah Vihear", "Khmer Sangam MN", sans-serif';
  days.forEach((d, i) => {
    g.fillStyle = i === 0 ? "#a8241c" : "#3a3328";
    g.fillText(d, gx + cw * (i + 0.5), gy + 18);
  });
  g.strokeStyle = "rgba(90,74,56,0.5)";
  g.lineWidth = 1.5;
  for (let r = 0; r <= 5; r++) {
    g.beginPath();
    g.moveTo(gx, gy + 40 + r * ch);
    g.lineTo(w - gx, gy + 40 + r * ch);
    g.stroke();
  }
  const first = 2;
  for (let day = 1; day <= 30; day++) {
    const cell = first + day - 1;
    const col = cell % 7,
      row = Math.floor(cell / 7);
    const cx = gx + cw * (col + 0.5),
      cy = gy + 40 + row * ch + ch * 0.42;
    g.fillStyle = col === 0 ? "#a8241c" : "#2a241c";
    g.font = 'bold 40px "Big Shoulders Display", "Arial Narrow", sans-serif';
    g.fillText(String(day), cx - 10, cy);
    g.fillStyle = "rgba(60,52,40,0.85)";
    g.font = '20px "Preah Vihear", sans-serif';
    g.fillText(khmerDigits(day), cx + 26, cy - 24);
    // Pchum Ben: the 6th to the 20th, ringed one by one as the days went.
    if (day >= 6 && day <= 20) {
      g.strokeStyle = `rgba(${170 + rand() * 30},28,${30 + rand() * 20},0.85)`;
      g.lineWidth = 3 + rand() * 1.5;
      g.beginPath();
      g.ellipse(cx, cy + 4, cw * 0.44, ch * 0.4, (rand() - 0.5) * 0.3, 0.2, Math.PI * 2 + 0.5);
      g.stroke();
    }
  }
  g.fillStyle = "#3a3328";
  g.font = '24px "Preah Vihear", sans-serif';
  g.fillText("ភ្ជុំបិណ្ឌ", w / 2, h - 40);
  // Damp: a tide-mark from the bottom, the paper yellowed, a curl of shadow at the top.
  const damp = g.createLinearGradient(0, h, 0, h * 0.7);
  damp.addColorStop(0, "rgba(120,92,48,0.4)");
  damp.addColorStop(1, "rgba(120,92,48,0)");
  g.fillStyle = damp;
  g.fillRect(0, h * 0.7, w, h * 0.3);
  g.fillStyle = "rgba(150,128,80,0.12)";
  g.fillRect(0, 0, w, h);
  setPaint(mesh, tex, 0.0, 0.92);
}

/**
 * Real things left at Ta Saing's: a Coca-Cola at the roadside spirit house (the road's
 * offering, as the note says), Milo reused for sugar, a Caltex tin of kerosene and a Castrol 2T
 * tin under the house by the stove and the motorbike, the Rasmei on the bamboo platform, Tiger
 * Balm and Nin Jiom by the pillows upstairs; and his shop's stock, on the shelves the area
 * builds (tools/areas/ep2_area_road.py: board tops at floor 0.78 + 0.12, 0.56, 1.0, 1.44), on
 * the counter and in its glass case. In the hamlet, the noodle shop's last customers left
 * their Angkor empties, a Coca-Cola and a bottle of Vital on the dining table on its veranda
 * (its top at 1.50, the condiments on its far half: tools/areas/shop_interiors.py dress_noodle).
 * Runtime X east / Z south.
 */
const NOODLE_ORIGIN = roadPoint(51.5, -7.12);
const NOODLE_YAW = roadCurveYaw(51.5) + 0.02;
function noodleAt(lx: number, ly: number): [number, number] {
  const c = Math.cos(NOODLE_YAW),
    s = Math.sin(NOODLE_YAW);
  return [NOODLE_ORIGIN.x + lx * c - ly * s, NOODLE_ORIGIN.z + lx * s + ly * c];
}

const SPIRIT_ORIGIN = roadPoint(11.0, 6.2);
const SPIRIT_YAW = roadCurveYaw(11.0);
const SPIRIT_COKE: [number, number] = [
  SPIRIT_ORIGIN.x + -0.4 * Math.cos(SPIRIT_YAW) - -0.18 * Math.sin(SPIRIT_YAW),
  SPIRIT_ORIGIN.z + -0.4 * Math.sin(SPIRIT_YAW) + -0.18 * Math.cos(SPIRIT_YAW),
];

const ROAD_PROPS: { from: number; list: Placement[] }[] = [
  {
    from: 1.9,
    list: [
      angkor("stall_angkor_0", ...noodleAt(0.86, -1.86), 0.4),
      angkor("stall_angkor_1", ...noodleAt(0.98, -1.75), 2.1),
      cocaCola("stall_coca_cola_0", ...noodleAt(1.2, -1.9), 1.3),
      {
        kind: "bottle",
        name: "stall_vital_0",
        brand: "vital_water_label",
        bodyHex: "#b9d4dc",
        capHex: "#2a5fb0",
        radius: 0.045,
        height: 0.27,
        neck: 0.05,
        alpha: 0.45,
        at: noodleAt(0.74, -1.64),
        rotY: 0.7,
      },
    ],
  },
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
        at: SPIRIT_COKE,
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
  {
    from: 1.2,
    list: [
      // The north shelves' bottom board: kerosene and two-stroke oil, a crate's worth of Angkor.
      {
        kind: "bottle",
        name: "shop_caltex_0",
        brand: "caltex_kerosene",
        bodyHex: "#9c2a1e",
        capHex: "#c8b88a",
        radius: 0.058,
        height: 0.17,
        neck: 0.02,
        metal: 0.72,
        at: [-8.6, -3.12],
        rotY: 2.2,
      },
      {
        kind: "bottle",
        name: "shop_caltex_1",
        brand: "caltex_kerosene",
        bodyHex: "#8e2a1c",
        capHex: "#c8b88a",
        radius: 0.058,
        height: 0.17,
        neck: 0.02,
        metal: 0.7,
        at: [-8.43, -3.04],
        rotY: 0.7,
      },
      {
        kind: "bottle",
        name: "shop_castrol",
        brand: "castrol_2t_tin",
        bodyHex: "#1d6a36",
        capHex: "#c0b8a0",
        radius: 0.05,
        height: 0.16,
        neck: 0.018,
        metal: 0.75,
        at: [-8.22, -3.12],
        rotY: 0.4,
      },
      {
        kind: "bottle",
        name: "shop_angkor_0",
        brand: "angkor_beer_label",
        bodyHex: "#4a2a10",
        capHex: "#c8b070",
        radius: 0.032,
        height: 0.23,
        neck: 0.034,
        alpha: 0.88,
        at: [-7.98, -3.19],
        rotY: 0.3,
      },
      {
        kind: "bottle",
        name: "shop_angkor_1",
        brand: "angkor_beer_label",
        bodyHex: "#4a2a10",
        capHex: "#c8b070",
        radius: 0.032,
        height: 0.23,
        neck: 0.034,
        alpha: 0.88,
        at: [-7.88, -3.07],
        rotY: 1.9,
      },
      {
        kind: "bottle",
        name: "shop_angkor_2",
        brand: "angkor_beer_label",
        bodyHex: "#4a2a10",
        capHex: "#c8b070",
        radius: 0.032,
        height: 0.23,
        neck: 0.034,
        alpha: 0.88,
        at: [-7.74, -3.16],
        rotY: 4.0,
      },
      // The back wall's bottom board: fish sauce, Maggi, drinking water.
      {
        kind: "bottle",
        name: "shop_kampot_0",
        brand: "kampot_fish_sauce",
        bodyHex: "#5a2a12",
        capHex: "#c23a22",
        radius: 0.035,
        height: 0.22,
        neck: 0.06,
        alpha: 0.85,
        at: [-10.38, 0.2],
        rotY: 0.2,
      },
      {
        kind: "bottle",
        name: "shop_kampot_1",
        brand: "kampot_fish_sauce",
        bodyHex: "#5a2a12",
        capHex: "#c23a22",
        radius: 0.035,
        height: 0.22,
        neck: 0.06,
        alpha: 0.85,
        at: [-10.3, 0.31],
        rotY: 1.4,
      },
      {
        kind: "bottle",
        name: "shop_three_crabs",
        brand: "three_crabs_sauce",
        bodyHex: "#6a3414",
        capHex: "#d6b23a",
        radius: 0.034,
        height: 0.21,
        neck: 0.06,
        alpha: 0.85,
        at: [-10.42, 0.45],
        rotY: 0.6,
      },
      {
        kind: "bottle",
        name: "shop_maggi",
        brand: "maggi_seasoning",
        bodyHex: "#3a2410",
        capHex: "#e0b020",
        radius: 0.03,
        height: 0.15,
        neck: 0.045,
        alpha: 0.9,
        at: [-10.36, 0.6],
        rotY: 2.6,
      },
      {
        kind: "bottle",
        name: "shop_vital_0",
        brand: "vital_water_label",
        bodyHex: "#b9d4dc",
        capHex: "#2a5fb0",
        radius: 0.045,
        height: 0.27,
        neck: 0.05,
        alpha: 0.45,
        at: [-10.38, 0.86],
      },
      {
        kind: "bottle",
        name: "shop_vital_1",
        brand: "vital_water_label",
        bodyHex: "#b9d4dc",
        capHex: "#2a5fb0",
        radius: 0.045,
        height: 0.27,
        neck: 0.05,
        alpha: 0.45,
        at: [-10.4, 1.01],
        rotY: 1.1,
      },
    ],
  },
  {
    from: 1.64,
    list: [
      // Second boards: matches, mosquito coils, balms and oils; noodles, tins and soap.
      {
        kind: "box",
        name: "shop_matches_0",
        brand: "matchbox_label",
        bodyHex: "#d8c7a0",
        size: [0.052, 0.016, 0.036],
        at: [-8.7, -3.1],
        rotY: 0.4,
        topBrand: "matchbox_label",
      },
      {
        kind: "box",
        name: "shop_coils_0",
        brand: "mosquito_coil_box",
        bodyHex: "#2f6a3a",
        size: [0.14, 0.035, 0.14],
        at: [-8.5, -3.1],
        rotY: -0.2,
        topBrand: "mosquito_coil_box",
      },
      {
        kind: "box",
        name: "shop_coils_1",
        brand: "mosquito_coil_box",
        bodyHex: "#2f6a3a",
        size: [0.14, 0.035, 0.14],
        at: [-8.3, -3.07],
        rotY: 0.3,
        topBrand: "mosquito_coil_box",
      },
      {
        kind: "bottle",
        name: "shop_tiger_balm_0",
        brand: "tiger_balm_label",
        bodyHex: "#cfa64a",
        capHex: "#c7a24a",
        radius: 0.021,
        height: 0.018,
        metal: 0.6,
        lid: "tiger_balm_label",
        at: [-8.1, -3.2],
      },
      {
        kind: "bottle",
        name: "shop_tiger_balm_1",
        brand: "tiger_balm_label",
        bodyHex: "#cfa64a",
        capHex: "#c7a24a",
        radius: 0.021,
        height: 0.018,
        metal: 0.6,
        lid: "tiger_balm_label",
        at: [-8.06, -3.11],
      },
      {
        kind: "bottle",
        name: "shop_eagle_oil",
        brand: "eagle_oil_label",
        bodyHex: "#2c5a2a",
        capHex: "#e8e2d0",
        radius: 0.015,
        height: 0.07,
        neck: 0.02,
        alpha: 0.85,
        at: [-7.92, -3.15],
        rotY: 0.5,
      },
      {
        kind: "bottle",
        name: "shop_florida_water",
        brand: "florida_water_label",
        bodyHex: "#a8c8c0",
        capHex: "#d8c070",
        radius: 0.03,
        height: 0.2,
        neck: 0.045,
        alpha: 0.7,
        at: [-7.72, -3.1],
        rotY: 0.9,
      },
      {
        kind: "box",
        name: "shop_haohao_0",
        brand: "haohao_noodles",
        bodyHex: "#e8a7b8",
        size: [0.18, 0.035, 0.13],
        at: [-10.38, -1.0],
        rotY: 0.05,
        topBrand: "haohao_noodles",
      },
      {
        kind: "box",
        name: "shop_haohao_1",
        brand: "haohao_noodles",
        bodyHex: "#e8a7b8",
        size: [0.18, 0.035, 0.13],
        at: [-10.36, -0.8],
        rotY: -0.1,
        topBrand: "haohao_noodles",
      },
      {
        kind: "box",
        name: "shop_indomie_0",
        brand: "indomie_pack",
        bodyHex: "#f0e8e0",
        size: [0.17, 0.035, 0.12],
        at: [-10.38, -0.56],
        rotY: 0.08,
        topBrand: "indomie_pack",
      },
      {
        kind: "box",
        name: "shop_indomie_1",
        brand: "indomie_pack",
        bodyHex: "#f0e8e0",
        size: [0.17, 0.035, 0.12],
        at: [-10.4, -0.36],
        rotY: -0.06,
        topBrand: "indomie_pack",
      },
      {
        kind: "box",
        name: "shop_sardines",
        brand: "ayam_sardines",
        bodyHex: "#c8242a",
        size: [0.11, 0.03, 0.075],
        at: [-10.36, -0.14],
        rotY: 0.3,
        topBrand: "ayam_sardines",
      },
      {
        kind: "box",
        name: "shop_ajinomoto",
        brand: "ajinomoto_msg",
        bodyHex: "#d83a2c",
        size: [0.09, 0.15, 0.035],
        at: [-10.4, 0.16],
        rotY: 0.2,
      },
      {
        kind: "box",
        name: "shop_omo",
        brand: "omo_detergent",
        bodyHex: "#2a5ab8",
        size: [0.16, 0.22, 0.06],
        at: [-10.38, 0.42],
        rotY: -0.1,
      },
      {
        kind: "box",
        name: "shop_lux",
        brand: "lux_soap",
        bodyHex: "#e7c9d4",
        size: [0.09, 0.03, 0.058],
        at: [-10.36, 0.66],
        rotY: 0.2,
        topBrand: "lux_soap",
      },
      {
        kind: "box",
        name: "shop_imperial_leather",
        brand: "imperial_leather",
        bodyHex: "#b8202a",
        size: [0.09, 0.03, 0.058],
        at: [-10.4, 0.8],
        rotY: -0.3,
        topBrand: "imperial_leather",
      },
      {
        kind: "box",
        name: "shop_colgate",
        brand: "colgate_tube",
        bodyHex: "#c8272b",
        size: [0.16, 0.035, 0.035],
        at: [-10.38, 0.98],
        rotY: 0.1,
        topBrand: "colgate_tube",
      },
    ],
  },
  {
    from: 2.08,
    list: [
      // Third boards: biscuit and tea tins, Milo, condensed milk; soft drinks and medicines.
      {
        kind: "bottle",
        name: "shop_khong_guan",
        brand: "khong_guan_tin",
        bodyHex: "#b02a24",
        capHex: "#c9c2b0",
        radius: 0.1,
        height: 0.13,
        metal: 0.8,
        at: [-8.6, -3.12],
        rotY: 0.3,
      },
      {
        kind: "bottle",
        name: "shop_jasmine_tea",
        brand: "jasmine_tea_tin",
        bodyHex: "#a5352a",
        capHex: "#c9a541",
        radius: 0.04,
        height: 0.11,
        metal: 0.75,
        at: [-8.37, -3.12],
        rotY: -0.6,
      },
      {
        kind: "bottle",
        name: "shop_milo",
        brand: "milo_tin_label",
        bodyHex: "#1f6b34",
        capHex: "#b9b7b0",
        radius: 0.052,
        height: 0.14,
        metal: 0.8,
        at: [-8.19, -3.1],
        rotY: 1.9,
      },
      {
        kind: "bottle",
        name: "shop_longevity_0",
        brand: "longevity_milk",
        bodyHex: "#e8e2d0",
        capHex: "#c8c4b8",
        radius: 0.037,
        height: 0.08,
        metal: 0.7,
        at: [-7.99, -3.16],
        rotY: 0.4,
      },
      {
        kind: "bottle",
        name: "shop_longevity_1",
        brand: "longevity_milk",
        bodyHex: "#e8e2d0",
        capHex: "#c8c4b8",
        radius: 0.037,
        height: 0.08,
        metal: 0.7,
        at: [-7.9, -3.05],
        rotY: 2.4,
      },
      {
        kind: "bottle",
        name: "shop_nescafe",
        brand: "nescafe_label",
        bodyHex: "#3a1e10",
        capHex: "#b02018",
        radius: 0.04,
        height: 0.1,
        neck: 0.012,
        alpha: 0.85,
        at: [-7.7, -3.12],
        rotY: 0.8,
      },
      {
        kind: "bottle",
        name: "shop_coca_cola_0",
        brand: "coca_cola_label",
        bodyHex: "#b3121a",
        capHex: "#c9c9c4",
        radius: 0.033,
        height: 0.122,
        metal: 0.7,
        at: [-10.42, -1.0],
        rotY: 0.6,
      },
      {
        kind: "bottle",
        name: "shop_coca_cola_1",
        brand: "coca_cola_label",
        bodyHex: "#b3121a",
        capHex: "#c9c9c4",
        radius: 0.033,
        height: 0.122,
        metal: 0.7,
        at: [-10.34, -0.92],
        rotY: 2.1,
      },
      {
        kind: "bottle",
        name: "shop_coca_cola_2",
        brand: "coca_cola_label",
        bodyHex: "#b3121a",
        capHex: "#c9c9c4",
        radius: 0.033,
        height: 0.122,
        metal: 0.7,
        at: [-10.41, -0.84],
        rotY: 3.3,
      },
      {
        kind: "bottle",
        name: "shop_fanta_0",
        brand: "fanta_orange_label",
        bodyHex: "#e0701a",
        capHex: "#c9c9c4",
        radius: 0.033,
        height: 0.122,
        metal: 0.7,
        at: [-10.38, -0.68],
        rotY: 1.2,
      },
      {
        kind: "bottle",
        name: "shop_fanta_1",
        brand: "fanta_orange_label",
        bodyHex: "#e0701a",
        capHex: "#c9c9c4",
        radius: 0.033,
        height: 0.122,
        metal: 0.7,
        at: [-10.34, -0.6],
        rotY: 0.2,
      },
      {
        kind: "bottle",
        name: "shop_yeos_0",
        brand: "yeos_chrysanthemum",
        bodyHex: "#e8d070",
        capHex: "#c9c9c4",
        radius: 0.033,
        height: 0.115,
        metal: 0.7,
        at: [-10.4, -0.4],
        rotY: 0.9,
      },
      {
        kind: "bottle",
        name: "shop_yeos_1",
        brand: "yeos_chrysanthemum",
        bodyHex: "#e8d070",
        capHex: "#c9c9c4",
        radius: 0.033,
        height: 0.115,
        metal: 0.7,
        at: [-10.33, -0.32],
        rotY: 2.8,
      },
      {
        kind: "bottle",
        name: "shop_eveready_0",
        brand: "eveready_battery",
        bodyHex: "#1a1a1a",
        capHex: "#c8c8c0",
        radius: 0.017,
        height: 0.06,
        metal: 0.6,
        at: [-10.38, 0.1],
      },
      {
        kind: "bottle",
        name: "shop_eveready_1",
        brand: "eveready_battery",
        bodyHex: "#1a1a1a",
        capHex: "#c8c8c0",
        radius: 0.017,
        height: 0.06,
        metal: 0.6,
        at: [-10.36, 0.15],
      },
      {
        kind: "bottle",
        name: "shop_eveready_2",
        brand: "eveready_battery",
        bodyHex: "#1a1a1a",
        capHex: "#c8c8c0",
        radius: 0.017,
        height: 0.06,
        metal: 0.6,
        at: [-10.4, 0.19],
      },
      {
        kind: "box",
        name: "shop_panadol",
        brand: "panadol_box",
        bodyHex: "#e8e6e2",
        size: [0.095, 0.022, 0.05],
        at: [-10.38, 0.4],
        rotY: 1.2,
        topBrand: "panadol_box",
      },
      {
        kind: "box",
        name: "shop_nin_jiom",
        brand: "nin_jiom_box",
        bodyHex: "#c8a050",
        size: [0.07, 0.16, 0.05],
        at: [-10.4, 0.6],
        rotY: 0.1,
      },
      {
        kind: "bottle",
        name: "shop_sunsilk",
        brand: "sunsilk_shampoo",
        bodyHex: "#d8a020",
        capHex: "#e8e2d0",
        radius: 0.035,
        height: 0.18,
        neck: 0.03,
        at: [-10.38, 0.85],
        rotY: 0.4,
      },
      {
        kind: "bottle",
        name: "shop_dettol",
        brand: "dettol_label",
        bodyHex: "#3a3a26",
        capHex: "#e8e2d0",
        radius: 0.04,
        height: 0.2,
        neck: 0.04,
        alpha: 0.85,
        at: [-10.38, 1.05],
        rotY: 0.6,
      },
    ],
  },
  {
    from: 2.3,
    list: [
      // On the counter: cigarettes in the glass case, a box of matches by the abacus.
      {
        kind: "box",
        name: "shop_marlboro_0",
        brand: "marlboro_red",
        bodyHex: "#e8e4dc",
        size: [0.088, 0.022, 0.055],
        at: [-8.0, -1.82],
        rotY: 0.05,
        topBrand: "marlboro_red",
      },
      {
        kind: "box",
        name: "shop_marlboro_1",
        brand: "marlboro_red",
        bodyHex: "#e8e4dc",
        size: [0.088, 0.022, 0.055],
        at: [-7.86, -1.82],
        rotY: -0.04,
        topBrand: "marlboro_red",
      },
      {
        kind: "box",
        name: "shop_555_0",
        brand: "state_express_555",
        bodyHex: "#1e3a7a",
        size: [0.088, 0.022, 0.055],
        at: [-7.72, -1.82],
        rotY: 0.06,
        topBrand: "state_express_555",
      },
      {
        kind: "box",
        name: "shop_555_1",
        brand: "state_express_555",
        bodyHex: "#1e3a7a",
        size: [0.088, 0.022, 0.055],
        at: [-8.0, -1.52],
        rotY: -0.05,
        topBrand: "state_express_555",
      },
      {
        kind: "box",
        name: "shop_marlboro_2",
        brand: "marlboro_red",
        bodyHex: "#e8e4dc",
        size: [0.088, 0.022, 0.055],
        at: [-7.86, -1.52],
        rotY: 0.03,
        topBrand: "marlboro_red",
      },
      {
        kind: "box",
        name: "shop_counter_matches",
        brand: "matchbox_label",
        bodyHex: "#d8c7a0",
        size: [0.052, 0.016, 0.036],
        at: [-9.05, -1.47],
        rotY: 0.5,
        topBrand: "matchbox_label",
      },
    ],
  },
];

function angkor(name: string, x: number, z: number, rotY: number): Placement {
  return {
    kind: "bottle",
    name,
    brand: "angkor_beer_label",
    bodyHex: "#4a2a10",
    capHex: "#c8b070",
    radius: 0.032,
    height: 0.23,
    neck: 0.034,
    alpha: 0.88,
    at: [x, z],
    rotY,
  };
}

function cocaCola(name: string, x: number, z: number, rotY: number): Placement {
  return {
    kind: "bottle",
    name,
    brand: "coca_cola_label",
    bodyHex: "#b3121a",
    capHex: "#c9c9c4",
    radius: 0.033,
    height: 0.122,
    metal: 0.7,
    at: [x, z],
    rotY,
  };
}

export function addRoadBrandedProps(scene: Scene): BrandedPropsResult[] {
  return ROAD_PROPS.map((group, i) =>
    placeBrandedProps(scene, `ep2_road_brand_${i}`, group.list, group.from),
  );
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
  return VAULT_PROPS.map((group, i) =>
    placeBrandedProps(scene, `ep2_vault_brand_${i}`, group.list, group.from),
  );
}
