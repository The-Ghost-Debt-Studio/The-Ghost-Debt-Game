import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";

export interface BoxBounds {
  min: Vector3;
  max: Vector3;
}

export interface BeddingBounds {
  mattress: BoxBounds;
  pillow: BoxBounds;
  krama: BoxBounds;
}

/**
 * Replaces the blocky GLB `mattress`, `pillow`, and `krama_folded` boxes inside the
 * wrought-iron bed frame with organically sculpted, real-photographic-texture Cambodian bedding:
 * - Soft kapok-tufted mattress wrapped in real scanned unbleached cotton linen (`aged_cotton_linen_bc/n`)
 * - Plump kapok head pillow with pinched corners, central head dip, stitched welt & envelope hem
 * - Traditional Cambodian cylindrical kapok bolster (*knaey aop*) with gathered end rosettes
 * - Softly folded & smoothly draped real-woven Khmer krama (`krama_check_red.webp`) with zero z-fighting
 *
 * Returns all created static meshes so `StudioKhmerProps` batches them cleanly.
 */
export function buildRealisticStudioBedding(
  scene: Scene,
  parent: TransformNode,
  bounds: BeddingBounds,
): Mesh[] {
  const root = new TransformNode("khprop_realistic_bedding", scene);
  root.parent = parent;
  const meshes: Mesh[] = [];

  const base = `${import.meta.env.BASE_URL}assets/ep1/village-brands/`;
  const loadPhotoTex = (file: string, name: string, uScale: number, vScale: number): Texture => {
    const tex = new Texture(`${base}${file}`, scene, false, true, Texture.TRILINEAR_SAMPLINGMODE);
    tex.name = name;
    tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE;
    tex.uScale = uScale;
    tex.vScale = vScale;
    tex.anisotropicFilteringLevel = 8;
    return tex;
  };

  // Real photographic unbleached cotton linen + matching woven tangent-space normal map (zero stripe aliasing)
  const sheetColor = loadPhotoTex("aged_cotton_linen_bc.webp", "T_bed_sheet_bc", 1.8, 3.4);
  const sheetNormal = loadPhotoTex("aged_cotton_linen_n.webp", "T_bed_sheet_n", 2.4, 4.6);
  const sheetMat = makeClothMat(
    scene,
    "M_bed_linen_sheet",
    "#ebe4d6",
    sheetColor,
    sheetNormal,
    0.34,
    0.94,
  );

  const pillowColor = loadPhotoTex("aged_cotton_linen_bc.webp", "T_bed_pillow_bc", 1.2, 1.0);
  const pillowNormal = loadPhotoTex("aged_cotton_linen_n.webp", "T_bed_pillow_n", 1.8, 1.5);
  const pillowMat = makeClothMat(
    scene,
    "M_bed_pillowcase",
    "#f3ede0",
    pillowColor,
    pillowNormal,
    0.32,
    0.92,
  );

  // Traditional Cambodian muted indigo-slate cotton bolster cover
  const bolsterColor = loadPhotoTex("aged_cotton_linen_bc.webp", "T_bed_bolster_bc", 1.5, 1.4);
  const bolsterNormal = loadPhotoTex("aged_cotton_linen_n.webp", "T_bed_bolster_n", 2.0, 1.8);
  const bolsterMat = makeClothMat(
    scene,
    "M_bed_bolster",
    "#8e969e",
    bolsterColor,
    bolsterNormal,
    0.36,
    0.94,
  );

  // Real photographic woven red-and-cream Cambodian krama cloth + linen normal map
  const kramaColor = loadPhotoTex("krama_check_red.webp", "T_bed_krama_bc", 2.1, 1.35);
  const kramaNormal = loadPhotoTex("aged_cotton_linen_n.webp", "T_bed_krama_n", 3.2, 2.1);
  const kramaMat = makeClothMat(
    scene,
    "M_bed_krama",
    "#ded6c8",
    kramaColor,
    kramaNormal,
    0.44,
    0.95,
  );
  kramaMat.sheen.color.set(0.86, 0.7, 0.66);

  const pipingMat = makeClothMat(
    scene,
    "M_bed_piping",
    "#c4b9a4",
    sheetColor,
    sheetNormal,
    0.25,
    0.94,
  );
  const bolsterButtonMat = makeClothMat(
    scene,
    "M_bed_bolster_button",
    "#646c74",
    bolsterColor,
    bolsterNormal,
    0.3,
    0.92,
  );

  // 1. Sculpted soft kapok mattress + rumpled fitted cotton sheet
  const m = bounds.mattress;
  const mCx = (m.min.x + m.max.x) * 0.5;
  const mCz = (m.min.z + m.max.z) * 0.5;
  const mW = m.max.x - m.min.x;
  const mD = m.max.z - m.min.z;
  const mH = m.max.y - m.min.y;

  const mattressMesh = buildSculptedMattress(scene, "bed_realistic_mattress", mW, mH, mD);
  mattressMesh.position.set(mCx, m.min.y, mCz);
  mattressMesh.material = sheetMat;
  mattressMesh.parent = root;
  meshes.push(mattressMesh);

  // Subtle stitched mattress piping welt hugging the upper rounded perimeter
  const pipingPath: Vector3[] = [];
  const pSteps = 72;
  const rx = mW * 0.49;
  const rz = mD * 0.492;
  for (let i = 0; i <= pSteps; i++) {
    const t = (i / pSteps) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const sx = Math.sign(c) * Math.pow(Math.abs(c), 0.24) * rx;
    const sz = Math.sign(s) * Math.pow(Math.abs(s), 0.2) * rz;
    const ripple = 0.002 * Math.sin(sx * 12 + sz * 8);
    pipingPath.push(new Vector3(mCx + sx, m.max.y - 0.018 + ripple, mCz + sz));
  }
  const piping = CreateTube(
    "bed_mattress_piping",
    { path: pipingPath, radius: 0.0038, tessellation: 6 },
    scene,
  );
  piping.material = pipingMat;
  piping.parent = root;
  meshes.push(piping);

  // 2. Plump kapok head pillow with full rounded loft, pinched ears, head dip & stitched welt
  const p = bounds.pillow;
  const pCx = (p.min.x + p.max.x) * 0.5;
  const pCz = (p.min.z + p.max.z) * 0.5;
  const pW = (p.max.x - p.min.x) * 0.94;
  const pD = (p.max.z - p.min.z) * 1.1;
  const pH = Math.max(0.145, (p.max.y - p.min.y) * 1.48);

  const pillowNode = new TransformNode("bed_realistic_pillow_root", scene);
  pillowNode.parent = root;
  pillowNode.position.set(pCx + 0.025, m.max.y - 0.012, pCz + 0.018);
  pillowNode.rotation.y = 0.055;
  pillowNode.rotation.x = 0.025;

  const pillowMesh = buildSculptedPillow(scene, "bed_realistic_pillow", pW, pH, pD);
  pillowMesh.material = pillowMat;
  pillowMesh.parent = pillowNode;
  meshes.push(pillowMesh);

  const seamPath: Vector3[] = [];
  for (let i = 0; i <= 48; i++) {
    const t = (i / 48) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const sx = Math.sign(c) * Math.pow(Math.abs(c), 0.36) * (pW * 0.492);
    const sz = Math.sign(s) * Math.pow(Math.abs(s), 0.36) * (pD * 0.492);
    const cornerLift = 0.008 * Math.pow(Math.abs(c * s) * 2, 1.4);
    seamPath.push(new Vector3(sx, pH * 0.45 + cornerLift, sz));
  }
  const pillowSeam = CreateTube(
    "bed_pillow_seam",
    { path: seamPath, radius: 0.0028, tessellation: 6 },
    scene,
  );
  pillowSeam.material = pipingMat;
  pillowSeam.parent = pillowNode;
  meshes.push(pillowSeam);

  // 3. Traditional Cambodian kapok bolster (*knaey aop*) with gathered end buttons
  const bolsterLen = 0.56;
  const bolsterRad = 0.072;
  const bolsterNode = new TransformNode("bed_realistic_bolster_root", scene);
  bolsterNode.parent = root;
  bolsterNode.position.set(m.min.x + 0.145, m.max.y + 0.052, pCz + 0.56);
  bolsterNode.rotation.y = -0.11;

  const bolsterMesh = buildCambodianBolster(scene, "bed_realistic_bolster", bolsterLen, bolsterRad);
  bolsterMesh.material = bolsterMat;
  bolsterMesh.parent = bolsterNode;
  meshes.push(bolsterMesh);

  // Cloth-covered button tufts tucked into the gathered ends of the bolster
  for (const ez of [-bolsterLen * 0.485, bolsterLen * 0.485]) {
    const btn = CreateCylinder(
      `bed_bolster_btn_${ez > 0 ? "s" : "n"}`,
      { diameter: 0.022, height: 0.01, tessellation: 14 },
      scene,
    );
    btn.position.set(0, -0.004, ez);
    btn.rotation.x = Math.PI / 2;
    btn.material = bolsterButtonMat;
    btn.parent = bolsterNode;
    meshes.push(btn);
  }

  // 4. Softly folded & smoothly draped Khmer krama blanket (closed thick cloth, zero z-fighting)
  const k = bounds.krama;
  const kCx = (k.min.x + k.max.x) * 0.5;
  const kCz = (k.min.z + k.max.z) * 0.5;
  // Span cleanly across the full mattress width so both left & right hems drape softly over the rails
  const kW = mW * 1.02;
  const kD = (k.max.z - k.min.z) * 1.12;
  const kBaseY = m.max.y - 0.002;
  // Top height stays flush around k.max.y (~0.58) so `interact_satchel` sits cleanly on top
  const kThick = Math.max(0.022, k.max.y - kBaseY);

  const kramaNode = new TransformNode("bed_realistic_krama_root", scene);
  kramaNode.parent = root;
  kramaNode.position.set(kCx, kBaseY, kCz);
  kramaNode.rotation.y = -0.022;

  const kramaMesh = buildFoldedKrama(scene, "bed_realistic_krama", kW, kThick, kD);
  kramaMesh.material = kramaMat;
  kramaMesh.parent = kramaNode;
  meshes.push(kramaMesh);

  for (const mesh of meshes) {
    mesh.isPickable = false;
    mesh.receiveShadows = true;
  }

  return meshes;
}

// ---------------------------------------------------------------------------
// Organic sculpted bedding geometry builders
// ---------------------------------------------------------------------------

/** Softly rounded kapok mattress wrapped in a rumpled linen sheet with slept-in creases. */
function buildSculptedMattress(
  scene: Scene,
  name: string,
  width: number,
  height: number,
  depth: number,
): Mesh {
  const segU = 34;
  const segV = 48;
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const edgeR = 0.034;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const rings = 3;
  const totalU = segU + rings * 2;
  const totalV = segV + rings * 2;

  const sampleProfile = (iu: number, iv: number): [number, number, number, number, number] => {
    const mapAxis = (idx: number, total: number, half: number): [number, number] => {
      if (idx < rings) {
        const frac = idx / rings;
        const ang = frac * (Math.PI * 0.5);
        return [-half - edgeR * 0.1 * Math.sin(ang) + (1 - Math.sin(ang)) * 0.009, frac];
      }
      if (idx > total - rings) {
        const frac = (total - idx) / rings;
        const ang = frac * (Math.PI * 0.5);
        return [half + edgeR * 0.1 * Math.sin(ang) - (1 - Math.sin(ang)) * 0.009, frac];
      }
      const t = (idx - rings) / (total - rings * 2);
      return [-half + t * half * 2, 1];
    };

    const [px, sideU] = mapAxis(iu, totalU, hw);
    const [pz, sideV] = mapAxis(iv, totalV, hd);
    const sideMin = Math.min(sideU, sideV);

    const nx = px / hw;
    const nz = pz / hd;

    let py: number;
    if (sideMin < 1) {
      const hFrac = Math.pow(sideMin, 0.72);
      py = hFrac * (height - edgeR * 0.36);
      const sideFold = Math.sin(px * 22 + pz * 16) * 0.003 * Math.sin(sideMin * Math.PI);
      py += sideFold;
    } else {
      const edgeFadeX = 1 - Math.pow(Math.abs(nx), 5.5);
      const edgeFadeZ = 1 - Math.pow(Math.abs(nz), 7.5);
      const edgeFade = Math.max(0, edgeFadeX * edgeFadeZ);

      const crown = edgeR * 0.36 * Math.pow(edgeFade, 0.38);
      // Natural center sleep hollow + soft diagonal rumpled sheet ridges
      const dx = nx * 1.1;
      const dz = (nz + 0.12) * 1.3;
      const bodyDip = -0.014 * Math.exp(-(dx * dx + dz * dz) * 1.35);

      const crease1 =
        0.0055 * Math.sin(nx * 4.4 + nz * 6.8 + 0.5) * Math.cos(nx * 2.1 - nz * 2.8) * edgeFade;
      const crease2 =
        0.0032 * Math.sin(nx * 9.5 - nz * 8.2 + 1.7) * Math.sin(nz * 4.1 + 0.4) * edgeFade;
      const tuft =
        -0.0028 *
        Math.pow(Math.max(0, Math.cos(nx * Math.PI * 2) * Math.cos(nz * Math.PI * 4)), 4) *
        edgeFade;

      const footCalm = nz > 0.44 ? Math.max(0.22, 1 - (nz - 0.44) * 1.45) : 1;
      py = height - edgeR * 0.36 + crown + (bodyDip + crease1 + crease2 + tuft) * footCalm;
    }

    const u = px / width + 0.5;
    const v = pz / depth + 0.5;
    return [px, Math.max(0, py), pz, u, v];
  };

  for (let iv = 0; iv <= totalV; iv++) {
    for (let iu = 0; iu <= totalU; iu++) {
      const [x, y, z, u, v] = sampleProfile(iu, iv);
      positions.push(x, y, z);
      uvs.push(u, v);
    }
  }

  const stride = totalU + 1;
  for (let iv = 0; iv < totalV; iv++) {
    for (let iu = 0; iu < totalU; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, b, c, b, d, c);
    }
  }

  return buildMeshFromBuffers(scene, name, positions, uvs, indices);
}

/** Plump kapok head pillow with full organic loft, pinched corners, head dip & radial creases. */
function buildSculptedPillow(
  scene: Scene,
  name: string,
  width: number,
  height: number,
  depth: number,
): Mesh {
  const segU = 30;
  const segV = 22;
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const hh = height * 0.5;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const face of [1, -1]) {
    const baseIndex = positions.length / 3;
    for (let iv = 0; iv <= segV; iv++) {
      const nv = (iv / segV) * 2 - 1;
      for (let iu = 0; iu <= segU; iu++) {
        const nu = (iu / segU) * 2 - 1;

        const corner = Math.abs(nu * nv);
        const flare = 1 + 0.05 * Math.pow(corner, 2.1) - 0.02 * (1 - corner);
        const x = nu * hw * flare;
        const z = nv * hd * flare;

        const edgeX = Math.max(0, 1 - Math.pow(Math.abs(nu), 2.55));
        const edgeZ = Math.max(0, 1 - Math.pow(Math.abs(nv), 2.55));
        const puff = Math.pow(edgeX * edgeZ, 0.42);

        let yOffset = face * hh * puff;
        if (face === 1) {
          const r2 = nu * nu * 1.5 + nv * nv * 2.0;
          const headDip = -height * 0.17 * Math.exp(-r2 * 2.5);
          const angle = Math.atan2(nv, nu);
          const creases =
            0.0042 *
            Math.sin(angle * 5 + r2 * 2.4) *
            Math.min(1, r2 * 2.4) *
            Math.max(0, 1 - r2 * 0.42);
          yOffset += headDip + creases;
        } else {
          yOffset *= 0.68;
        }

        const cornerCurl = 0.009 * Math.pow(corner, 1.9);
        const y = hh * 0.72 + yOffset + cornerCurl;

        positions.push(x, Math.max(0.001, y), z);
        uvs.push(iu / segU, iv / segV);
      }
    }

    const stride = segU + 1;
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = baseIndex + iv * stride + iu;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        if (face === 1) indices.push(a, b, c, b, d, c);
        else indices.push(a, c, b, b, c, d);
      }
    }
  }

  return buildMeshFromBuffers(scene, name, positions, uvs, indices);
}

/** Traditional Cambodian cylindrical kapok bolster (*knaey aop*) lying along local Z. */
function buildCambodianBolster(scene: Scene, name: string, length: number, radius: number): Mesh {
  const segZ = 24;
  const segA = 20;
  const hl = length * 0.5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let iz = 0; iz <= segZ; iz++) {
    const t = iz / segZ;
    const nz = t * 2 - 1;
    const absZ = Math.abs(nz);
    const endTaper = absZ > 0.82 ? Math.cos(((absZ - 0.82) / 0.18) * (Math.PI * 0.5)) : 1;
    const z = nz * hl;
    for (let ia = 0; ia <= segA; ia++) {
      const u = ia / segA;
      const ang = u * Math.PI * 2;
      const pleat = absZ > 0.76 ? 0.0045 * Math.sin(ang * 10) * ((absZ - 0.76) / 0.24) : 0;
      const bodyPinch = 1 - 0.065 * Math.exp(-nz * nz * 5.5) + 0.022 * Math.sin(nz * 8 + ang * 2);
      const r = Math.max(0.002, radius * endTaper * bodyPinch + pleat);
      const x = Math.cos(ang) * r * 1.06;
      let y = Math.sin(ang) * r * 0.9;
      if (y < -radius * 0.65) y = -radius * 0.65 + (y + radius * 0.65) * 0.25;
      positions.push(x, y, z);
      uvs.push(u * 1.6, t * 1.4);
    }
  }

  const stride = segA + 1;
  for (let iz = 0; iz < segZ; iz++) {
    for (let ia = 0; ia < segA; ia++) {
      const a = iz * stride + ia;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  return buildMeshFromBuffers(scene, name, positions, uvs, indices);
}

/**
 * Closed, softly folded traditional Khmer krama blanket with rounded cloth thickness and gentle
 * side drape over the mattress shoulders (zero thin single-plane z-fighting).
 */
function buildFoldedKrama(
  scene: Scene,
  name: string,
  width: number,
  thickness: number,
  depth: number,
): Mesh {
  const segU = 32;
  const segV = 22;
  const hw = width * 0.5;
  const hd = depth * 0.5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (const face of [1, -1]) {
    const baseIndex = positions.length / 3;
    for (let iv = 0; iv <= segV; iv++) {
      const nv = (iv / segV) * 2 - 1;
      for (let iu = 0; iu <= segU; iu++) {
        const nu = (iu / segU) * 2 - 1;
        const absU = Math.abs(nu);

        // Soft organic blanket drape curling gently down over the left/right mattress shoulders
        const overU = Math.max(0, (absU - 0.86) / 0.14); // 0 across top, 0..1 on shoulder drape
        const drapeDrop = -0.052 * overU * overU;
        const x = nu * hw * (1 - 0.025 * overU * overU) + 0.005 * Math.sin(nv * 5.0 + nu * 2.0);
        const z = nv * hd + 0.006 * Math.cos(nu * 4.2 - nv * 1.8);

        // Soft rounded folded cloth perimeter thickness (thickest on top, pinches cleanly at hem)
        const edgeRollX = Math.max(0, 1 - Math.pow(absU, 10));
        const edgeRollZ = Math.max(0, 1 - Math.pow(Math.abs(nv), 6));
        const profile = Math.pow(edgeRollX * edgeRollZ, 0.35);

        const centerDist = Math.hypot(nu, nv);
        const foldGain = 0.25 + 0.75 * Math.min(1, centerDist * 1.15);
        const wave =
          (0.0042 * Math.sin(nu * 6.8 + nv * 3.6 + 0.4) + 0.0026 * Math.cos(nv * 9.5 - nu * 3.8)) *
          foldGain *
          profile;

        // Top and bottom shells stay cleanly separated above the mattress surface (zero z-fighting!)
        const lift = 0.004;
        const y =
          face === 1
            ? lift + thickness * (0.22 + 0.78 * profile) + wave + drapeDrop
            : lift + thickness * (0.14 - 0.14 * profile) + wave * 0.2 + drapeDrop;

        positions.push(x, y, z);
        uvs.push(iu / segU, iv / segV);
      }
    }

    const stride = segU + 1;
    for (let iv = 0; iv < segV; iv++) {
      for (let iu = 0; iu < segU; iu++) {
        const a = baseIndex + iv * stride + iu;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        if (face === 1) indices.push(a, b, c, b, d, c);
        else indices.push(a, c, b, b, c, d);
      }
    }
  }

  return buildMeshFromBuffers(scene, name, positions, uvs, indices);
}

function buildMeshFromBuffers(
  scene: Scene,
  name: string,
  positions: number[],
  uvs: number[],
  indices: number[],
): Mesh {
  const normals: number[] = [];
  VertexData.ComputeNormals(positions, indices, normals);
  const mesh = new Mesh(name, scene);
  const vd = new VertexData();
  vd.positions = positions;
  vd.normals = normals;
  vd.uvs = uvs;
  vd.indices = indices;
  vd.applyToMesh(mesh);
  return mesh;
}

function makeClothMat(
  scene: Scene,
  name: string,
  tintHex: string,
  albedoTex: Texture,
  normalTex: Texture,
  bumpLevel: number,
  roughness: number,
): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  mat.albedoColor = Color3.FromHexString(tintHex).toLinearSpace();
  mat.albedoTexture = albedoTex;
  mat.bumpTexture = normalTex;
  mat.bumpTexture.level = bumpLevel;
  mat.metallic = 0;
  mat.roughness = roughness;
  mat.sheen.isEnabled = true;
  mat.sheen.intensity = 0.24;
  mat.sheen.roughness = 0.88;
  mat.sheen.color.set(0.92, 0.88, 0.8);
  return mat;
}
