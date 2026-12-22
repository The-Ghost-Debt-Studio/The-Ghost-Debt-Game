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
    if (material.name === "M_ep2_roadblock_beam") {
      const bc = new Texture(`${baseUrl}roadblock_beam_bc.webp`, scene, false, false);
      bc.wrapU = Texture.WRAP_ADDRESSMODE;
      bc.wrapV = Texture.CLAMP_ADDRESSMODE;
      bc.anisotropicFilteringLevel = 8;
      const nm = new Texture(`${baseUrl}roadblock_beam_n.webp`, scene, false, false);
      nm.wrapU = Texture.WRAP_ADDRESSMODE;
      nm.wrapV = Texture.CLAMP_ADDRESSMODE;
      nm.anisotropicFilteringLevel = 4;
      material.albedoTexture = bc;
      material.bumpTexture = nm;
      material.bumpTexture.level = 0.95;
      material.albedoColor.set(0.95, 0.92, 0.88);
      material.roughness = 0.82;
      material.metallic = 0.0;
      // Rebuild planar UVs at runtime (gltf-transform prune removes TEXCOORD_0 on untextured Blender mats).
      for (const m of scene.meshes) {
        if (!(m instanceof Mesh) || !/^roadblock_chevron_plank_/.test(m.name)) continue;
        const pos = m.getVerticesData(VertexBuffer.PositionKind);
        if (!pos || pos.length < 9) continue;
        const wm = m.computeWorldMatrix(true);
        let minX = Infinity,
          maxX = -Infinity,
          minY = Infinity,
          maxY = -Infinity;
        const pts: Vector3[] = [];
        for (let i = 0; i < pos.length; i += 3) {
          const p = Vector3.TransformCoordinates(new Vector3(pos[i], pos[i + 1], pos[i + 2]), wm);
          pts.push(p);
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        const spanX = Math.max(maxX - minX, 0.2);
        const spanY = Math.max(maxY - minY, 0.05);
        const uvs = new Float32Array(pts.length * 2);
        for (let i = 0; i < pts.length; i++) {
          uvs[i * 2] = ((pts[i].x - minX) / spanX) * 1.45;
          uvs[i * 2 + 1] = 1.0 - (pts[i].y - minY) / spanY;
        }
        m.setVerticesData(VertexBuffer.UVKind, uvs, false);
      }
      n++;
      continue;
    }
    if (material.name === "M_ep2_road_real_milestone") {
      const bc = new Texture(`${baseUrl}milestone_1990s_bc.webp`, scene, false, false);
      bc.wrapU = bc.wrapV = Texture.CLAMP_ADDRESSMODE;
      bc.anisotropicFilteringLevel = 8;
      const nm = new Texture(`${baseUrl}milestone_1990s_n.webp`, scene, false, false);
      nm.wrapU = nm.wrapV = Texture.CLAMP_ADDRESSMODE;
      nm.anisotropicFilteringLevel = 4;
      material.albedoTexture = bc;
      material.bumpTexture = nm;
      material.bumpTexture.level = 1.05;
      material.albedoColor.set(0.92, 0.9, 0.86);
      material.roughness = 0.88;
      material.metallic = 0.0;
      n++;
      continue;
    }
    if (material.name === "M_ep2_ritual_packs") {
      const tex = new Texture(`${baseUrl}atlas_ritual_packs_bc.webp`, scene, false, false);
      tex.anisotropicFilteringLevel = 8;
      const nm = new Texture(`${baseUrl}atlas_ritual_packs_n.webp`, scene, false, false);
      nm.anisotropicFilteringLevel = 4;
      material.albedoTexture = tex;
      material.bumpTexture = nm;
      material.bumpTexture.level = 0.72;
      material.albedoColor.set(0.95, 0.93, 0.89);
      material.roughness = 0.62;
      material.metallic = 0.08;
      n++;
      continue;
    }
    if (material.name === "M_ep2_temple_yantra") {
      const bc = new Texture(`${baseUrl}temple_yantra_bc.webp`, scene, false, false);
      bc.hasAlpha = true;
      bc.anisotropicFilteringLevel = 8;
      const nm = new Texture(`${baseUrl}temple_yantra_n.webp`, scene, false, false);
      nm.anisotropicFilteringLevel = 4;
      material.albedoTexture = bc;
      material.albedoColor.set(0.92, 0.9, 0.86);
      material.bumpTexture = nm;
      material.bumpTexture.level = 0.85;
      material.metallic = 0.0;
      material.roughness = 0.92;
      material.useAlphaFromAlbedoTexture = true;
      material.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHATEST;
      material.alphaCutOff = 0.22;
      material.backFaceCulling = false;
      material.maxSimultaneousLights = 8;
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

/** Resolves a Scene I hand-painted shop poster or Old Temple relief/mural mesh name to its baked WebP stem. */
function roadBrandStem(meshName: string): string | null {
  if (!meshName.startsWith("ep2_brand_")) return null;
  const rest = meshName.slice("ep2_brand_".length);
  if (/^temple_mural_\d+$/.test(rest)) return "temple_mural";
  if (rest === "temple_kala") return "temple_kala";
  if (rest === "roadblock_sign") return "roadblock_sign";
  const clean = rest.replace(/_[ab]$/, "");
  if (/^(banner|board|poster)_/.test(clean)) return clean;
  return null;
}

/**
 * Applies Episode 1-style hand-painted weathered 1990s sheet-metal shop posters and 2K scary
 * Old Temple stone/mural textures (`public/assets/ep2/road-brands/*_{bc,n}.webp`) to every
 * `ep2_brand_*` quad with crisp un-compressed WebP albedo + tangent-space relief normal maps.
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
    const isTemple = stem.startsWith("temple_");
    const mat = new PBRMaterial(`M_ep2_painted_${mesh.name}`, scene);
    mat.albedoTexture = bc;
    mat.albedoColor = isTemple ? new Color3(0.88, 0.86, 0.82) : new Color3(0.94, 0.92, 0.88);
    mat.bumpTexture = n;
    mat.bumpTexture.level = isTemple ? 1.15 : 0.72;
    mat.metallic = isTemple ? 0.0 : 0.08;
    mat.roughness = isTemple ? 0.9 : 0.78;
    mat.backFaceCulling = false;
    mat.maxSimultaneousLights = 8;
    mesh.material = mat;
    count++;
  }
  if (import.meta.env.DEV)
    console.info(`[Ep2Brands] painted ${count} Episode 1-style signs & Old Temple reliefs`);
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

/**
 * The weathered Pchum Ben calendar nailed to the old temple's nave column (`shop_calendar_face`):
 * still open to Phatrabot, the fifteen days of the festival ringed in red ballpoint.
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
 * Branded roadside offering left at the Neak Ta spirit house (Scene I): an opened can of
 * Coca-Cola left for the guardian of this stretch of road (runtime X east / Z south).
 */
const SPIRIT_ORIGIN = roadPoint(11.0, 6.2);
const SPIRIT_YAW = roadCurveYaw(11.0);
const SPIRIT_COKE: [number, number] = [
  SPIRIT_ORIGIN.x + -0.4 * Math.cos(SPIRIT_YAW) - -0.18 * Math.sin(SPIRIT_YAW),
  SPIRIT_ORIGIN.z + -0.4 * Math.sin(SPIRIT_YAW) + -0.18 * Math.cos(SPIRIT_YAW),
];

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
        at: SPIRIT_COKE,
        rotY: 0.6,
      },
    ],
  },
];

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
