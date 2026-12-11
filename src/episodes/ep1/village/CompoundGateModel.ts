import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreateRibbon } from "@babylonjs/core/Meshes/Builders/ribbonBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { villageBrandTextureUrl, type VillageBrandId } from "./VillageBrandLibrary";

export interface GateRigHandles {
  leftLeaf: TransformNode;
  rightLeaf: TransformNode;
  lockGroup: TransformNode;
  pickup: Mesh;
  swayStrips: { node: TransformNode; phase: number; amp: number }[];
  lanternPivot: TransformNode;
}

/**
 * Builds a simple, clean, deeply aged 1950s–1999 rural Cambodian family compound gateway
 * (`ខ្លោងទ្វារផ្ទះជនបទចាស់`) focused on authentic architectural proportions, fine carpentry
 * craftsmanship, and 2K photographic weathering (zero clutter or horror gimmicks):
 *
 * - **Aged Ochre-Limewash & Brick Piers**: Classic rural Cambodian square brick piers with
 *   stepped mossy concrete plinths, subtle recessed front/rear pilaster panel molding, multi-tier
 *   cornice caps, and low masonry cheek walls tying cleanly into the compound timber fence.
 * - **Clean Pitched Clay-Tile Gatehouse Roof (`ដំបូលក្បឿង`)**: Weathered terracotta Marseille
 *   clay tiles, complete row of half-round terracotta ridge cap tiles with end-stops, exposed
 *   seasoned hardwood tie-beams, beveled Khmer knee-braces (`ដៃក្លោង`), 9 pairs of notched rafters,
 *   longitudinal purlins, clean eave fascia, and slatted dark-wood gable infill (`ហោជាង`).
 * - **Seasoned Hardwood & Forged Iron-Bar Double Gates**: Straight, mortise-and-tenon dark Khmer
 *   hardwood leaves with recessed vertical tongue-and-groove lower planks, beveled panel moldings,
 *   visible wooden mortise pegs, forged corner L-straps, clean weathered round iron bars seated in
 *   forged collar washers, riveted middle tie-bar, tapered hand-forged strap hinges, and rear drop-bolt.
 * - **Restrained, Dignified 1999 Funeral Elements**: Straight weathered dark-wood `ពិធីបុណ្យសព`
 *   signboard hung cleanly beneath the front beam, two quiet weathered white mourning cloth strips,
 *   a single extinguished rusty tin kerosene hurricane lantern, heavy rusted chain & tarnished
 *   3-dial brass padlock, and Vuthy & Yay Mey's weathered handwritten note.
 */
export function buildCompoundGate(
  scene: Scene,
  root: TransformNode,
  textures: DynamicTexture[],
  externalTextures?: Texture[],
): GateRigHandles {
  let serial = 0;

  const photoTexCache = new Map<string, Texture>();
  const getPhotoTex = (id: VillageBrandId, label: string, bumpLevel?: number): Texture => {
    const key = `${id}|${bumpLevel ?? ""}`;
    const cached = photoTexCache.get(key);
    if (cached) return cached;
    const tex = new Texture(
      villageBrandTextureUrl(id),
      scene,
      false,
      false,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    tex.name = label;
    tex.wrapU = Texture.WRAP_ADDRESSMODE;
    tex.wrapV = Texture.WRAP_ADDRESSMODE;
    tex.anisotropicFilteringLevel = 4;
    if (bumpLevel !== undefined) tex.level = bumpLevel;
    photoTexCache.set(key, tex);
    externalTextures?.push(tex);
    return tex;
  };

  const loadPhotoPbr = (
    name: string,
    bcId: VillageBrandId,
    nId: VillageBrandId,
    opts: {
      roughness: number;
      metallic: number;
      tintHex?: string;
      bumpLevel?: number;
      doubleSided?: boolean;
    },
  ): PBRMaterial => {
    const bc = getPhotoTex(bcId, `T_gate_${name}_bc`);
    const nm = getPhotoTex(nId, `T_gate_${name}_n`, opts.bumpLevel ?? 1.15);

    const mat = new PBRMaterial(`M_gate_${name}`, scene);
    mat.albedoTexture = bc;
    mat.bumpTexture = nm;
    mat.albedoColor = opts.tintHex
      ? Color3.FromHexString(opts.tintHex).toLinearSpace()
      : Color3.White();
    mat.roughness = opts.roughness;
    mat.metallic = opts.metallic;
    mat.maxSimultaneousLights = 8;
    if (opts.doubleSided) mat.backFaceCulling = false;
    return mat;
  };

  const findScenePbr = (
    name: string,
    candidates: readonly string[],
    fallbackHex: string,
    fallbackRough: number,
    fallbackMetal = 0,
    tweak?: { doubleSided?: boolean; tintHex?: string; roughnessMin?: number },
  ): PBRMaterial => {
    for (const candidate of candidates) {
      const found = scene.materials.find(
        (m): m is PBRMaterial => m instanceof PBRMaterial && m.name === candidate,
      );
      if (found) {
        if (!tweak) return found;
        const clone = found.clone(`M_gate_${name}`);
        if (tweak.doubleSided) clone.backFaceCulling = false;
        if (tweak.tintHex) {
          clone.albedoColor = clone.albedoColor.multiply(
            Color3.FromHexString(tweak.tintHex).toLinearSpace(),
          );
        }
        if (tweak.roughnessMin !== undefined && clone.roughness !== null) {
          clone.roughness = Math.max(clone.roughness, tweak.roughnessMin);
        }
        clone.maxSimultaneousLights = 8;
        return clone;
      }
    }
    const fb = new PBRMaterial(`M_gate_fb_${name}`, scene);
    fb.albedoColor = Color3.FromHexString(fallbackHex).toLinearSpace();
    fb.roughness = fallbackRough;
    fb.metallic = fallbackMetal;
    fb.maxSimultaneousLights = 8;
    if (tweak?.doubleSided) fb.backFaceCulling = false;
    return fb;
  };

  const paintedMat = (
    name: string,
    sizeW: number,
    sizeH: number,
    roughness: number,
    metallic: number,
    draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
    boxFrontFlip = false,
  ): PBRMaterial => {
    const tex = new DynamicTexture(`T_gate_${name}`, { width: sizeW, height: sizeH }, scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    draw(ctx, sizeW, sizeH);
    tex.update(true);
    if (boxFrontFlip) {
      tex.uScale = -1;
      tex.uOffset = 1;
      tex.vScale = -1;
      tex.vOffset = 1;
    }
    textures.push(tex);
    const m = new PBRMaterial(`M_gate_${name}`, scene);
    m.albedoTexture = tex;
    m.albedoColor = Color3.White();
    m.roughness = roughness;
    m.metallic = metallic;
    m.maxSimultaneousLights = 8;
    return m;
  };

  const normalFromHeight = (
    name: string,
    size: number,
    strength: number,
    drawHeight: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  ): DynamicTexture => {
    const src = new DynamicTexture(`T_gate_h_${name}`, { width: size, height: size }, scene, false);
    const sctx = src.getContext() as unknown as CanvasRenderingContext2D;
    drawHeight(sctx, size, size);
    const img = sctx.getImageData(0, 0, size, size).data;
    src.dispose();

    const norm = new DynamicTexture(`T_gate_n_${name}`, { width: size, height: size }, scene, true);
    const nctx = norm.getContext() as unknown as CanvasRenderingContext2D;
    const out = nctx.createImageData(size, size);
    const dst = out.data;
    const sample = (x: number, y: number) => {
      const cx = (x + size) % size;
      const cy = (y + size) % size;
      return img[(cy * size + cx) * 4] / 255;
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const dx = (sample(x + 1, y) - sample(x - 1, y)) * strength;
        const dy = (sample(x, y + 1) - sample(x, y - 1)) * strength;
        const inv = 1 / Math.hypot(dx, dy, 1);
        const idx = (y * size + x) * 4;
        dst[idx] = Math.round((-dx * inv * 0.5 + 0.5) * 255);
        dst[idx + 1] = Math.round((-dy * inv * 0.5 + 0.5) * 255);
        dst[idx + 2] = Math.round((inv * 0.5 + 0.5) * 255);
        dst[idx + 3] = 255;
      }
    }
    nctx.putImageData(out, 0, 0);
    norm.update(true);
    textures.push(norm);
    return norm;
  };

  const box = (
    parent: TransformNode,
    name: string,
    size: [number, number, number],
    pos: [number, number, number],
    mat: PBRMaterial,
    rot?: [number, number, number],
  ): Mesh => {
    const m = CreateBox(
      `${name}_${serial++}`,
      { width: size[0], height: size[1], depth: size[2] },
      scene,
    );
    m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.material = mat;
    m.parent = parent;
    return m;
  };

  const uvBox = (
    parent: TransformNode,
    name: string,
    size: [number, number, number],
    pos: [number, number, number],
    mat: PBRMaterial,
    rot?: [number, number, number],
    tile = 0.85,
    uvOffset: [number, number] = [0, 0],
    rotateGrain = false,
  ): Mesh => {
    const m = box(parent, name, size, pos, mat, rot);
    const uvs = m.getVerticesData(VertexBuffer.UVKind);
    if (uvs && uvs.length >= 48) {
      const [w, h, d] = size;
      const faceScales: [number, number][] = [
        [w / tile, h / tile],
        [w / tile, h / tile],
        [d / tile, h / tile],
        [d / tile, h / tile],
        [w / tile, d / tile],
        [w / tile, d / tile],
      ];
      for (let f = 0; f < 6; f++) {
        const [su, sv] = faceScales[f];
        for (let v = 0; v < 4; v++) {
          const idx = (f * 4 + v) * 2;
          const u = uvs[idx];
          const vv = uvs[idx + 1];
          if (rotateGrain) {
            uvs[idx] = vv * sv + uvOffset[0];
            uvs[idx + 1] = u * su + uvOffset[1];
          } else {
            uvs[idx] = u * su + uvOffset[0];
            uvs[idx + 1] = vv * sv + uvOffset[1];
          }
        }
      }
      m.setVerticesData(VertexBuffer.UVKind, uvs);
    }
    return m;
  };

  const cyl = (
    parent: TransformNode,
    name: string,
    diameter: number,
    height: number,
    pos: [number, number, number],
    mat: PBRMaterial,
    rot?: [number, number, number],
    tessellation = 12,
  ): Mesh => {
    const m = CreateCylinder(`${name}_${serial++}`, { diameter, height, tessellation }, scene);
    m.position.set(pos[0], pos[1], pos[2]);
    if (rot) m.rotation.set(rot[0], rot[1], rot[2]);
    m.material = mat;
    m.parent = parent;
    return m;
  };

  const smoothPath = (pts: [number, number, number][], subdivs = 4): [number, number, number][] => {
    if (pts.length < 3) return pts;
    const out: [number, number, number][] = [];
    for (let i = 0; i < pts.length - 1; i++) {
      const p0 = pts[Math.max(0, i - 1)];
      const p1 = pts[i];
      const p2 = pts[i + 1];
      const p3 = pts[Math.min(pts.length - 1, i + 2)];
      const steps = i === pts.length - 2 ? subdivs + 1 : subdivs;
      for (let s = 0; s < steps; s++) {
        const t = s / subdivs;
        const t2 = t * t;
        const t3 = t2 * t;
        const interp = (a: number, b: number, c: number, d: number) =>
          0.5 *
          (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
        out.push([
          interp(p0[0], p1[0], p2[0], p3[0]),
          interp(p0[1], p1[1], p2[1], p3[1]),
          interp(p0[2], p1[2], p2[2], p3[2]),
        ]);
      }
    }
    return out;
  };

  const tube = (
    parent: TransformNode,
    name: string,
    pts: [number, number, number][],
    radius: number,
    mat: PBRMaterial,
    tessellation = 8,
  ): Mesh => {
    const smooth = smoothPath(pts, 4);
    const m = CreateTube(
      `${name}_${serial++}`,
      { path: smooth.map(([x, y, z]) => new Vector3(x, y, z)), radius, tessellation, cap: 3 },
      scene,
    );
    m.material = mat;
    m.parent = parent;
    return m;
  };

  /** Clean, subtly weathered narrow white cotton Cambodian mourning cloth strip (`ទង់ស`). */
  const mourningClothStrip = (
    parent: TransformNode,
    name: string,
    len: number,
    topWidth: number,
    mat: PBRMaterial,
    seed: number,
  ): Mesh => {
    const rows = 10;
    const cols = 4;
    const pathArray: Vector3[][] = [];
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const w = topWidth * (1.0 - 0.32 * v);
      const y = -v * len;
      const drapeZ = Math.sin(v * Math.PI * 1.15 + seed) * 0.016 * v + v * v * 0.014;
      const swayX = Math.sin(v * Math.PI * 1.4 + seed * 1.3) * 0.012 * v;
      const twist = Math.sin(v * Math.PI * 0.8 + seed) * 0.16 * v;
      const row: Vector3[] = [];
      for (let c = 0; c <= cols; c++) {
        const u = c / cols - 0.5;
        const pleat = Math.cos(u * Math.PI * 2.4 + seed) * 0.005 * (0.3 + v);
        // Subtle gentle swallowtail notch at the bottom hem
        const hemNotch = v > 0.9 ? Math.abs(u) * 0.045 * ((v - 0.9) / 0.1) : 0;
        const lx = u * w;
        row.push(
          new Vector3(
            lx * Math.cos(twist) + swayX,
            y - hemNotch,
            lx * Math.sin(twist) + drapeZ + pleat,
          ),
        );
      }
      pathArray.push(row);
    }
    const mesh = CreateRibbon(
      `${name}_${serial++}`,
      { pathArray, sideOrientation: Mesh.DOUBLESIDE, updatable: false },
      scene,
    );
    mesh.material = mat;
    mesh.parent = parent;
    return mesh;
  };

  const mergeLocal = (meshes: Mesh[], name: string, parent: TransformNode): Mesh | null => {
    if (!meshes.length) return null;
    for (const m of meshes) {
      m.parent = null;
      m.computeWorldMatrix(true);
    }
    const merged = Mesh.MergeMeshes(meshes, true, true, undefined, false, true);
    if (!merged) return null;
    merged.name = `${name}_${serial++}`;
    merged.parent = parent;
    return merged;
  };

  // =========================================================================
  // 1. AUTHENTIC 2K PHOTOGRAPHIC AGED RURAL CAMBODIAN PBR MATERIALS
  // =========================================================================
  // Painted map sets (tools/build-village-detail-textures.mjs), laid the usual way up so the
  // render's damp foot and the paint's rust runs come out at the bottom.
  const detailPbr = (
    name: string,
    map: "vd_render" | "vd_gatesteel",
    opts: { tintHex: string; roughness: number; metallic: number; bumpLevel: number },
  ): PBRMaterial => {
    const load = (suffix: "bc" | "n" | "r"): Texture => {
      const tex = new Texture(
        villageBrandTextureUrl(`${map}_${suffix}`),
        scene,
        false,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      tex.name = `T_gate_${name}_${suffix}`;
      tex.anisotropicFilteringLevel = 4;
      externalTextures?.push(tex);
      return tex;
    };
    const mat = new PBRMaterial(`M_gate_${name}`, scene);
    mat.albedoTexture = load("bc");
    const bump = load("n");
    bump.level = opts.bumpLevel;
    mat.bumpTexture = bump;
    mat.invertNormalMapX = false;
    mat.invertNormalMapY = false;
    mat.metallicTexture = load("r");
    mat.useRoughnessFromMetallicTextureGreen = true;
    mat.useRoughnessFromMetallicTextureAlpha = false;
    mat.useMetallnessFromMetallicTextureBlue = false;
    mat.useAmbientOcclusionFromMetallicTextureRed = false;
    mat.albedoColor = Color3.FromHexString(opts.tintHex).toLinearSpace();
    mat.roughness = opts.roughness;
    mat.metallic = opts.metallic;
    mat.maxSimultaneousLights = 8;
    return mat;
  };
  // Cement render over brick, its limewash nearly gone; the foot darker where the rain splashes.
  const render = detailPbr("render", "vd_render", {
    tintHex: "#e2d8c4",
    roughness: 1,
    metallic: 0,
    bumpLevel: 0.9,
  });
  const renderFoot = detailPbr("render_foot", "vd_render", {
    tintHex: "#a49a88",
    roughness: 1,
    metallic: 0,
    bumpLevel: 1,
  });
  // Welded mild steel in the faded blue-green every gate was painted in the nineties.
  const gateSteel = detailPbr("steel", "vd_gatesteel", {
    tintHex: "#c8d0ca",
    roughness: 1,
    metallic: 0.12,
    bumpLevel: 0.8,
  });
  const agedIron = loadPhotoPbr("aged_iron", "forged_iron_bc", "forged_iron_n", {
    roughness: 0.78,
    metallic: 0.62,
    tintHex: "#7d5b49",
    bumpLevel: 1.2,
  });
  const ropeMat = loadPhotoPbr("hemp_cord", "hemp_rope_bc", "hemp_rope_n", {
    roughness: 0.95,
    metallic: 0.0,
    tintHex: "#8d7e64",
    bumpLevel: 1.0,
  });
  const mourningCloth = findScenePbr(
    "mourning_cloth",
    ["M_fu_rag_cloth", "M_funeral_linen", "M_rv_rag_white"],
    "#a29988",
    0.97,
    0,
    { doubleSided: true, tintHex: "#9e9684", roughnessMin: 0.95 },
  );

  // Clean, quietly weathered antique dark-wood Khmer funeral signboard (`ពិធីបុណ្យសព`)
  const woodSignMat = paintedMat(
    "rural_funeral_sign",
    640,
    144,
    0.92,
    0.0,
    (ctx, w, h) => {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#2f251d");
      bg.addColorStop(0.5, "#3b2f24");
      bg.addColorStop(1, "#251d17");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Authentic horizontal weathered wood fibers
      for (let i = 0; i < 150; i++) {
        ctx.fillStyle =
          i % 3 === 0
            ? "rgba(14,10,6,0.4)"
            : i % 3 === 1
              ? "rgba(92,78,62,0.18)"
              : "rgba(50,42,32,0.22)";
        ctx.fillRect(0, (i * 1.08) % h, w, 1.2 + (i % 2));
      }
      // Subtle aged top & bottom moisture edge darkening
      const topFade = ctx.createLinearGradient(0, 0, 0, 26);
      topFade.addColorStop(0, "rgba(12,10,8,0.55)");
      topFade.addColorStop(1, "rgba(12,10,8,0)");
      ctx.fillStyle = topFade;
      ctx.fillRect(0, 0, w, 26);
      const botFade = ctx.createLinearGradient(0, h - 26, 0, h);
      botFade.addColorStop(0, "rgba(12,10,8,0)");
      botFade.addColorStop(1, "rgba(12,10,8,0.62)");
      ctx.fillStyle = botFade;
      ctx.fillRect(0, h - 26, w, 26);

      // Simple aged hand-painted double border rule
      ctx.strokeStyle = "rgba(196,188,168,0.34)";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(14, 14, w - 28, h - 28);

      // Quiet, hand-brushed faded chalk-white Khmer funeral lettering
      ctx.fillStyle = "rgba(226,219,202,0.84)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 52px Georgia, serif";
      ctx.fillText("ពិធីបុណ្យសព", w / 2, h / 2 + 2);

      // Gentle age-wear & tiny rust patina right around the two top wire eyelets
      for (const wx of [62, w - 62]) {
        const rust = ctx.createLinearGradient(wx, 10, wx, 52);
        rust.addColorStop(0, "rgba(96,42,18,0.52)");
        rust.addColorStop(1, "rgba(96,42,18,0)");
        ctx.fillStyle = rust;
        ctx.fillRect(wx - 6, 10, 12, 42);
        ctx.fillStyle = "#16100b";
        ctx.beginPath();
        ctx.arc(wx, 20, 4.2, 0, Math.PI * 2);
        ctx.fill();
      }
      // Light rain weathering streaks across the board
      for (let i = 0; i < 20; i++) {
        const rx = 20 + i * 31;
        const rg = ctx.createLinearGradient(rx, 0, rx, h);
        rg.addColorStop(0, "rgba(16,13,10,0.22)");
        rg.addColorStop(1, "rgba(16,13,10,0.04)");
        ctx.fillStyle = rg;
        ctx.fillRect(rx, 0, 3 + (i % 4), h);
      }
    },
    true,
  );
  woodSignMat.bumpTexture = normalFromHeight("rural_sign_n", 256, 3.0, (ctx, w, h) => {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 110; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#5a5a5a" : "#a4a4a4";
      ctx.fillRect(0, (i * 2.4) % h, w, 1 + (i % 2));
    }
  });
  woodSignMat.bumpTexture.level = 0.72;

  // =========================================================================
  // 2. AGED BRICK & LIMEWASH PIERS + CLEAN PITCHED CLAY-TILE GATEHOUSE ROOF
  // =========================================================================
  const frameNode = new TransformNode(`gate_frame_${serial++}`, scene);
  frameNode.parent = root;
  const frameMeshes: Mesh[] = [];
  const tmpFrame = new TransformNode(`gate_frame_tmp_${serial++}`, scene);

  const pierX = 2.06;
  const barY = 2.54;

  for (const side of [-1, 1] as const) {
    const px = side * pierX;
    frameMeshes.push(
      // A square brick pillar rendered in cement, on a footing a little wider than itself.
      uvBox(tmpFrame, "pier_footing", [0.52, 0.3, 0.52], [px, 0.05, 0], renderFoot, undefined, 0.7),
      uvBox(tmpFrame, "pier_shaft", [0.42, 2.42, 0.42], [px, 1.41, 0], render, undefined, 1.1, [
        side > 0 ? 0.0 : 0.43,
        0.0,
      ]),
      // A plain cast cap and its low pyramid: no mouldings.
      uvBox(tmpFrame, "pier_cap", [0.5, 0.07, 0.5], [px, 2.655, 0], renderFoot, undefined, 0.6),
      // The low wing wall that ties the pillar into the old timber fence.
      uvBox(
        tmpFrame,
        "pier_wing_footing",
        [0.5, 0.36, 0.3],
        [px + side * 0.44, 0.05, -0.02],
        renderFoot,
        undefined,
        0.7,
      ),
      uvBox(
        tmpFrame,
        "pier_wing_wall",
        [0.46, 1.18, 0.22],
        [px + side * 0.43, 0.83, -0.02],
        render,
        undefined,
        1.1,
        [side > 0 ? 0.22 : 0.68, 0.0],
      ),
      uvBox(
        tmpFrame,
        "pier_wing_cap",
        [0.5, 0.06, 0.28],
        [px + side * 0.43, 1.45, -0.02],
        renderFoot,
        undefined,
        0.6,
      ),
    );
    const top = CreateCylinder(
      `pier_cap_top_${serial++}`,
      { diameterTop: 0.05, diameterBottom: 0.62, height: 0.16, tessellation: 4 },
      scene,
    );
    top.rotation.y = Math.PI / 4;
    top.position.set(px, 2.77, 0);
    top.material = renderFoot;
    top.parent = tmpFrame;
    frameMeshes.push(top);

    // Hinge pins welded to plates set into the pillar's inner face.
    for (const hy of [0.24, 1.82]) {
      frameMeshes.push(
        uvBox(
          tmpFrame,
          `pier_hinge_plate_${hy}`,
          [0.012, 0.16, 0.1],
          [side * 1.854, hy, 0.03],
          gateSteel,
          undefined,
          0.35,
        ),
        uvBox(
          tmpFrame,
          `pier_hinge_arm_${hy}`,
          [0.03, 0.03, 0.05],
          [side * 1.84, hy, 0.03],
          gateSteel,
          undefined,
          0.3,
        ),
        cyl(
          tmpFrame,
          `pier_hinge_pin_${hy}`,
          0.024,
          0.12,
          [side * 1.84, hy + 0.04, 0.03],
          agedIron,
          undefined,
          10,
        ),
      );
    }
  }

  // A square steel tube welded between the pillars, and a light arch of flat bar over it with
  // plain round uprights: the whole head of the gate.
  frameMeshes.push(
    uvBox(tmpFrame, "gate_head_bar", [3.8, 0.06, 0.06], [0, barY, 0.03], gateSteel, undefined, 0.7),
  );
  const archPoints: [number, number, number][] = [];
  for (let k = 0; k <= 24; k++) {
    const t = k / 24;
    const x = -1.86 + t * 3.72;
    archPoints.push([x, barY + 0.05 + Math.sin(t * Math.PI) * 0.3, 0.03]);
  }
  frameMeshes.push(tube(tmpFrame, "gate_head_arch", archPoints, 0.013, gateSteel, 6));
  for (let k = 1; k < 12; k++) {
    const t = k / 12;
    const x = -1.86 + t * 3.72;
    const h = 0.05 + Math.sin(t * Math.PI) * 0.3;
    frameMeshes.push(
      cyl(
        tmpFrame,
        `gate_head_upright_${k}`,
        0.016,
        h,
        [x, barY + 0.03 + h / 2, 0.03],
        gateSteel,
        undefined,
        6,
      ),
    );
  }

  // The funeral board, hung by two wires from the head bar.
  frameMeshes.push(
    box(tmpFrame, "rural_funeral_signboard", [1.22, 0.22, 0.02], [0, 2.3, 0.078], woodSignMat),
    uvBox(
      tmpFrame,
      "sign_trim_t",
      [1.25, 0.02, 0.03],
      [0, 2.415, 0.078],
      gateSteel,
      undefined,
      0.6,
    ),
    uvBox(
      tmpFrame,
      "sign_trim_b",
      [1.25, 0.02, 0.03],
      [0, 2.185, 0.078],
      gateSteel,
      undefined,
      0.6,
    ),
    uvBox(
      tmpFrame,
      "sign_trim_l",
      [0.02, 0.25, 0.03],
      [0.615, 2.3, 0.078],
      gateSteel,
      undefined,
      0.6,
    ),
    uvBox(
      tmpFrame,
      "sign_trim_r",
      [0.02, 0.25, 0.03],
      [-0.615, 2.3, 0.078],
      gateSteel,
      undefined,
      0.6,
    ),
    tube(
      tmpFrame,
      "sign_wire_l",
      [
        [0.49, 2.42, 0.078],
        [0.49, 2.52, 0.07],
        [0.49, 2.575, 0.03],
      ],
      0.003,
      agedIron,
      5,
    ),
    tube(
      tmpFrame,
      "sign_wire_r",
      [
        [-0.49, 2.42, 0.078],
        [-0.49, 2.52, 0.07],
        [-0.49, 2.575, 0.03],
      ],
      0.003,
      agedIron,
      5,
    ),
    // A bent rod hooked over the head bar for the old kerosene lantern.
    tube(
      tmpFrame,
      "lantern_head_hook",
      [
        [-1.48, 2.575, 0.03],
        [-1.48, 2.54, 0.09],
        [-1.475, 2.42, 0.15],
        [-1.47, 2.35, 0.15],
      ],
      0.006,
      agedIron,
      6,
    ),
  );

  mergeLocal(frameMeshes, "gate_frame_merged", frameNode);
  tmpFrame.dispose();

  // Single extinguished rusty tin kerosene hurricane lantern hanging cleanly beneath right eave
  const lanternPivot = new TransformNode(`gate_dead_lantern_${serial++}`, scene);
  lanternPivot.parent = root;
  lanternPivot.position.set(-1.47, 2.34, 0.15);
  const tmpLantern = new TransformNode(`gate_lantern_tmp_${serial++}`, scene);
  const smokedGlass = new PBRMaterial(`M_gate_dead_glass_${serial++}`, scene);
  smokedGlass.albedoColor = Color3.FromHexString("#262d2b").toLinearSpace();
  smokedGlass.roughness = 0.36;
  smokedGlass.metallic = 0.08;
  smokedGlass.alpha = 0.54;
  smokedGlass.maxSimultaneousLights = 8;

  const globe = CreateLathe(
    `lan_globe_${serial++}`,
    {
      shape: [
        new Vector3(0.038, 0, 0),
        new Vector3(0.058, 0.06, 0),
        new Vector3(0.052, 0.125, 0),
        new Vector3(0.04, 0.155, 0),
      ],
      tessellation: 14,
      closed: true,
    },
    scene,
  );
  globe.position.set(0, -0.26, 0);
  globe.material = smokedGlass;
  globe.parent = tmpLantern;

  const lanternMeshes: Mesh[] = [
    cyl(tmpLantern, "lan_ring", 0.04, 0.01, [0, -0.02, 0], agedIron, [Math.PI / 2, 0, 0], 10),
    cyl(tmpLantern, "lan_chimney", 0.064, 0.055, [0, -0.07, 0], agedIron, undefined, 12),
    cyl(tmpLantern, "lan_hood", 0.138, 0.026, [0, -0.105, 0], agedIron, undefined, 14),
    globe,
    cyl(tmpLantern, "lan_fount", 0.142, 0.06, [0, -0.295, 0], agedIron, undefined, 14),
    tube(
      tmpLantern,
      "lan_tube_l",
      [
        [-0.066, -0.28, 0],
        [-0.086, -0.185, 0],
        [-0.045, -0.1, 0],
      ],
      0.0075,
      agedIron,
      7,
    ),
    tube(
      tmpLantern,
      "lan_tube_r",
      [
        [0.066, -0.28, 0],
        [0.086, -0.185, 0],
        [0.045, -0.1, 0],
      ],
      0.0075,
      agedIron,
      7,
    ),
  ];
  mergeLocal(lanternMeshes, "gate_dead_lantern_merged", lanternPivot);
  tmpLantern.dispose();

  // Two quiet, slender weathered white cotton mourning strips flanking the signboard beneath the beam
  const swayStrips: { node: TransformNode; phase: number; amp: number }[] = [];
  const stripSpecs: [number, number, number, number, number, number][] = [
    [1.06, 2.5, 0.072, 0.58, 0.066, 0.8],
    [-1.06, 2.5, 0.072, 0.56, 0.066, 3.1],
  ];
  for (let i = 0; i < stripSpecs.length; i++) {
    const [sx, sy, sz, len, width, phase] = stripSpecs[i];
    const piv = new TransformNode(`gate_mourning_strip_piv_${serial++}`, scene);
    piv.parent = root;
    piv.position.set(sx, sy, sz);
    // A small hemp knot tying the strip round the head bar
    cyl(piv, `strip_knot_${i}`, 0.032, 0.024, [0, 0.01, 0], ropeMat, undefined, 8);
    mourningClothStrip(piv, `gate_mourning_strip_${i}`, len, width, mourningCloth, phase);
    swayStrips.push({ node: piv, phase, amp: 0.038 + i * 0.012 });
  }

  // =========================================================================
  // 3. VUTHY & YAY MEY'S WEATHERED HANDWRITTEN NOTE
  // =========================================================================
  const noticeMat = paintedMat(
    "funeral_notice",
    512,
    512,
    0.94,
    0.0,
    (ctx, w, h) => {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, "#a89b82");
      bg.addColorStop(0.55, "#94876f");
      bg.addColorStop(1, "#796d58");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = "rgba(44,36,26,0.16)";
      ctx.lineWidth = 1.5;
      for (let ly = 72; ly < h - 36; ly += 42) {
        ctx.beginPath();
        ctx.moveTo(28, ly);
        ctx.lineTo(w - 28, ly);
        ctx.stroke();
      }
      // Gentle rain-damp edge aging
      const edgeTop = ctx.createLinearGradient(0, 0, 0, 56);
      edgeTop.addColorStop(0, "rgba(46,34,20,0.34)");
      edgeTop.addColorStop(1, "rgba(46,34,20,0)");
      ctx.fillStyle = edgeTop;
      ctx.fillRect(0, 0, w, 56);
      const edgeBot = ctx.createLinearGradient(0, h - 72, 0, h);
      edgeBot.addColorStop(0, "rgba(46,34,20,0)");
      edgeBot.addColorStop(1, "rgba(46,34,20,0.38)");
      ctx.fillStyle = edgeBot;
      ctx.fillRect(0, h - 72, w, 72);

      for (let i = 0; i < 28; i++) {
        ctx.fillStyle = "rgba(40,28,16,0.12)";
        ctx.beginPath();
        ctx.arc((i * 73) % w, (i * 97) % h, 10 + (i % 20), 0, Math.PI * 2);
        ctx.fill();
      }
      // Subtle horizontal fold crease across center
      ctx.strokeStyle = "rgba(28,18,10,0.24)";
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      ctx.lineTo(w, h * 0.505);
      ctx.stroke();

      ctx.fillStyle = "#1a130d";
      ctx.textAlign = "left";
      ctx.font = "bold 36px Georgia, serif";
      ctx.fillText("សូរ៉ា — Sora,", 40, 106);

      ctx.font = "italic 25px Georgia, serif";
      ctx.fillStyle = "#221912";
      ctx.fillText("Everyone fled when the lamps died.", 40, 166);
      ctx.fillText("We chained the gate from outside", 40, 208);
      ctx.fillText("so nothing follows us to the road.", 40, 250);

      ctx.fillStyle = "#5a1810";
      ctx.font = "italic bold 24px Georgia, serif";
      ctx.fillText("Lock uses Sok's three marks", 40, 316);
      ctx.fillText("at the roadside shops.", 40, 354);

      ctx.fillStyle = "#1f1711";
      ctx.font = "italic 26px Georgia, serif";
      ctx.textAlign = "right";
      ctx.fillText("— Vuthy & Yay Mey", w - 40, 434);
    },
    true,
  );
  noticeMat.bumpTexture = normalFromHeight("notice_n", 256, 2.4, (ctx, w, h) => {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 14; i++) {
      ctx.strokeStyle = i % 2 === 0 ? "#666666" : "#9c9c9c";
      ctx.lineWidth = 2 + (i % 3);
      ctx.beginPath();
      ctx.moveTo((i * 47) % w, (i * 29) % h);
      ctx.lineTo((i * 91 + 110) % w, (i * 63 + 80) % h);
      ctx.stroke();
    }
    ctx.strokeStyle = "#4c4c4c";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.505);
    ctx.stroke();
  });
  noticeMat.bumpTexture.level = 0.65;

  // =========================================================================
  // 4. CLEAN, AGED SEASONED HARDWOOD & FORGED IRON-BAR DOUBLE GATES
  // =========================================================================
  const buildLeaf = (side: -1 | 1): TransformNode => {
    const leafPivot = new TransformNode(
      `gate_leaf_${side > 0 ? "left" : "right"}_${serial++}`,
      scene,
    );
    leafPivot.parent = root;
    leafPivot.position.set(side * 1.84, 0, 0);

    const dir = -side;
    const leafW = 1.815;
    const yBot = 0.16;
    const yMid = 0.94;
    const yTop = 1.84;
    const tubeW = 0.05;
    const inner = leafW - tubeW * 2;
    const tmp = new TransformNode(`gate_leaf_tmp_${serial++}`, scene);
    const meshes: Mesh[] = [];

    // 1) A welded frame of square steel tube: two stiles, three rails.
    meshes.push(
      uvBox(
        tmp,
        "stile_hinge",
        [tubeW, yTop - yBot + tubeW, tubeW],
        [dir * (tubeW / 2 + 0.006), (yBot + yTop) / 2, 0],
        gateSteel,
        undefined,
        0.7,
        [0.08, 0.05],
        true,
      ),
      uvBox(
        tmp,
        "stile_meet",
        [tubeW, yTop - yBot + tubeW, tubeW],
        [dir * (leafW - tubeW / 2), (yBot + yTop) / 2, 0],
        gateSteel,
        undefined,
        0.7,
        [0.42, 0.18],
        true,
      ),
      uvBox(
        tmp,
        "rail_bottom",
        [inner, 0.04, 0.04],
        [dir * (leafW / 2), yBot, 0],
        gateSteel,
        undefined,
        0.7,
      ),
      uvBox(
        tmp,
        "rail_mid",
        [inner, 0.04, 0.04],
        [dir * (leafW / 2), yMid, 0],
        gateSteel,
        undefined,
        0.7,
        [0.18, 0.25],
      ),
      uvBox(
        tmp,
        "rail_top",
        [inner, tubeW, tubeW],
        [dir * (leafW / 2), yTop, 0],
        gateSteel,
        undefined,
        0.7,
        [0.35, 0.12],
      ),
    );

    // 2) Below: a pressed steel sheet, ribbed, welded into the frame.
    const sheetH = yMid - yBot - 0.04;
    const sheetY = (yBot + yMid) / 2;
    meshes.push(
      uvBox(
        tmp,
        "lower_sheet",
        [inner, sheetH, 0.006],
        [dir * (leafW / 2), sheetY, 0.004],
        gateSteel,
        undefined,
        0.8,
        [side > 0 ? 0.1 : 0.6, 0.3],
      ),
    );
    const ribs = 12;
    for (let k = 0; k < ribs; k++) {
      const x = dir * (tubeW + ((k + 0.5) / ribs) * inner);
      meshes.push(
        uvBox(
          tmp,
          `lower_rib_${k}`,
          [0.026, sheetH, 0.01],
          [x, sheetY, 0.011],
          gateSteel,
          undefined,
          0.8,
          [k * 0.07, 0.3],
        ),
      );
    }

    // 3) Above: plain round bars and one flat bar welded across them.
    const bars = 13;
    const barLen = yTop - yMid;
    for (let k = 0; k < bars; k++) {
      const x = dir * (tubeW + 0.06 + (k / (bars - 1)) * (inner - 0.12));
      meshes.push(
        cyl(
          tmp,
          `upper_bar_${k}`,
          0.016,
          barLen,
          [x, (yMid + yTop) / 2, 0],
          gateSteel,
          undefined,
          8,
        ),
      );
    }
    meshes.push(
      uvBox(
        tmp,
        "upper_flat_bar",
        [inner, 0.03, 0.006],
        [dir * (leafW / 2), (yMid + yTop) / 2 + 0.1, 0.011],
        gateSteel,
        undefined,
        0.6,
      ),
    );

    // 4) Pipe hinge barrels dropped over the pillar's pins, each welded on by a short tab.
    for (const hy of [0.24, 1.82]) {
      meshes.push(
        cyl(tmp, `hinge_barrel_${hy}`, 0.044, 0.1, [0, hy + 0.15, 0.03], gateSteel, undefined, 12),
        uvBox(
          tmp,
          `hinge_tab_${hy}`,
          [0.04, 0.05, 0.03],
          [dir * 0.02, hy + 0.15, 0.015],
          gateSteel,
          undefined,
          0.3,
        ),
      );
    }

    // 5) The lock plate where the hasps are bolted; the note (left) or the drop bolt (right).
    meshes.push(
      uvBox(
        tmp,
        "lock_plate",
        [0.27, 0.3, 0.01],
        [dir * (leafW - 0.16), 1.15, 0.031],
        gateSteel,
        undefined,
        0.4,
      ),
    );
    if (side === 1) {
      meshes.push(
        // A flat bar over the meeting gap.
        uvBox(
          tmp,
          "center_stop",
          [0.05, yTop - yBot, 0.008],
          [dir * (leafW - 0.005), (yBot + yTop) / 2, 0.03],
          gateSteel,
          undefined,
          0.6,
          [0, 0],
          true,
        ),
        // Vuthy & Yay Mey's note, on a scrap of board twisted onto the bars with wire.
        box(
          tmp,
          "gate_notice_board",
          [0.36, 0.44, 0.008],
          [dir * 0.98, 1.32, 0.014],
          noticeMat,
          [0, 0, -0.018],
        ),
      );
      for (const [wx, wy] of [
        [1.12, 1.51],
        [0.84, 1.51],
      ] as const) {
        const twist = CreateTorus(
          `gate_notice_wire_${serial++}`,
          { diameter: 0.022, thickness: 0.003, tessellation: 10 },
          scene,
        );
        twist.position.set(dir * wx, wy, 0.012);
        twist.rotation.x = Math.PI / 2;
        twist.material = agedIron;
        twist.parent = tmp;
        meshes.push(twist);
      }
    } else {
      meshes.push(
        cyl(
          tmp,
          "drop_bolt_rod",
          0.018,
          0.68,
          [dir * (leafW - 0.11), 0.4, -0.036],
          agedIron,
          undefined,
          8,
        ),
        uvBox(
          tmp,
          "drop_bolt_guide_lo",
          [0.044, 0.026, 0.026],
          [dir * (leafW - 0.11), 0.24, -0.034],
          gateSteel,
          undefined,
          0.3,
        ),
        uvBox(
          tmp,
          "drop_bolt_guide_hi",
          [0.044, 0.026, 0.026],
          [dir * (leafW - 0.11), 0.56, -0.034],
          gateSteel,
          undefined,
          0.3,
        ),
        uvBox(
          tmp,
          "drop_bolt_handle",
          [0.088, 0.018, 0.018],
          [dir * (leafW - 0.15), 0.72, -0.036],
          agedIron,
          undefined,
          0.3,
        ),
      );
    }

    mergeLocal(meshes, `gate_leaf_${side > 0 ? "left" : "right"}_merged`, leafPivot);
    tmp.dispose();
    return leafPivot;
  };

  const leftLeaf = buildLeaf(1);
  const rightLeaf = buildLeaf(-1);

  // =========================================================================
  // 5. HEAVY FORGED RUSTED CHAIN & TARNISHED 3-DIAL BRASS PADLOCK
  // =========================================================================
  const lockGroup = new TransformNode(`gate_lock_group_${serial++}`, scene);
  lockGroup.parent = root;
  const tmpLock = new TransformNode(`gate_lock_tmp_${serial++}`, scene);
  const lockMeshes: Mesh[] = [];

  for (const hx of [-0.135, 0.135]) {
    lockMeshes.push(
      uvBox(
        tmpLock,
        "hasp_plate",
        [0.092, 0.148, 0.016],
        [hx, 1.15, 0.048],
        agedIron,
        undefined,
        0.35,
      ),
      cyl(tmpLock, "hasp_bolt_t", 0.015, 0.024, [hx, 1.2, 0.054], agedIron, [Math.PI / 2, 0, 0], 6),
      cyl(tmpLock, "hasp_bolt_b", 0.015, 0.024, [hx, 1.1, 0.054], agedIron, [Math.PI / 2, 0, 0], 6),
      tube(
        tmpLock,
        "hasp_staple",
        [
          [hx - 0.02, 1.175, 0.05],
          [hx - 0.02, 1.175, 0.105],
          [hx + 0.02, 1.175, 0.105],
          [hx + 0.02, 1.175, 0.05],
        ],
        0.0095,
        agedIron,
        8,
      ),
    );
  }

  const addChainArc = (pts: [number, number, number][], linkCount: number) => {
    for (let i = 0; i < linkCount; i++) {
      const f = i / Math.max(1, linkCount - 1);
      const seg = Math.min(pts.length - 2, Math.floor(f * (pts.length - 1)));
      const local = f * (pts.length - 1) - seg;
      const a = pts[seg];
      const b = pts[seg + 1];
      const px = a[0] + (b[0] - a[0]) * local;
      const py = a[1] + (b[1] - a[1]) * local;
      const pz = a[2] + (b[2] - a[2]) * local;
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const link = CreateTorus(
        `gate_chain_link_${serial++}`,
        { diameter: 0.068, thickness: 0.0145, tessellation: 12 },
        scene,
      );
      link.position.set(px, py, pz);
      link.scaling.set(0.66, 1.16, 0.88);
      link.rotation.set(
        i % 2 === 0 ? 0.14 : 0,
        i % 2 === 0 ? 0.08 : Math.PI / 2,
        Math.atan2(dy, dx),
      );
      link.material = agedIron;
      link.parent = tmpLock;
      lockMeshes.push(link);
    }
  };
  addChainArc(
    [
      [-0.24, 1.26, 0.048],
      [-0.125, 1.28, 0.098],
      [0.0, 1.245, 0.118],
      [0.125, 1.275, 0.098],
      [0.24, 1.25, 0.048],
    ],
    11,
  );
  addChainArc(
    [
      [-0.23, 1.04, 0.046],
      [-0.12, 1.13, 0.102],
      [0.0, 1.215, 0.124],
      [0.12, 1.135, 0.102],
      [0.23, 1.045, 0.046],
    ],
    12,
  );
  addChainArc(
    [
      [-0.11, 1.09, 0.102],
      [-0.135, 0.9, 0.092],
      [-0.12, 0.74, 0.084],
    ],
    6,
  );

  const lx = 0;
  const ly = 1.09;
  const lz = 0.145;
  const padlockBrass = loadPhotoPbr(
    "yale_brass_body",
    "prop_antique_brass_bc",
    "prop_antique_brass_n",
    {
      roughness: 0.42,
      metallic: 0.82,
      tintHex: "#d6be86",
      bumpLevel: 0.95,
    },
  );
  const yaleFace = new PBRMaterial(`M_gate_yale_face_${serial++}`, scene);
  const yaleBc = new Texture(
    villageBrandTextureUrl("padlock_yale_face_bc"),
    scene,
    false,
    true,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  yaleBc.uScale = -1;
  yaleBc.uOffset = 1;
  yaleBc.vScale = -1;
  yaleBc.vOffset = 1;
  yaleBc.anisotropicFilteringLevel = 4;
  const yaleN = new Texture(
    villageBrandTextureUrl("padlock_yale_face_n"),
    scene,
    false,
    true,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  yaleN.uScale = -1;
  yaleN.uOffset = 1;
  yaleN.vScale = -1;
  yaleN.vOffset = 1;
  yaleN.level = 1.25;
  externalTextures?.push(yaleBc, yaleN);
  yaleFace.albedoTexture = yaleBc;
  yaleFace.bumpTexture = yaleN;
  yaleFace.albedoColor = new Color3(0.95, 0.92, 0.86);
  yaleFace.roughness = 0.44;
  yaleFace.metallic = 0.82;
  yaleFace.maxSimultaneousLights = 8;

  const shackleSteel = loadPhotoPbr(
    "padlock_shackle_steel",
    "prop_dark_iron_bc",
    "prop_dark_iron_n",
    {
      roughness: 0.46,
      metallic: 0.86,
      tintHex: "#a29d96",
      bumpLevel: 1.05,
    },
  );

  lockMeshes.push(
    tube(
      tmpLock,
      "padlock_shackle",
      [
        [lx - 0.05, ly + 0.082, lz],
        [lx - 0.05, ly + 0.172, lz],
        [lx - 0.032, ly + 0.212, lz],
        [lx, ly + 0.226, lz],
        [lx + 0.032, ly + 0.212, lz],
        [lx + 0.05, ly + 0.172, lz],
        [lx + 0.05, ly + 0.082, lz],
      ],
      0.0145,
      shackleSteel,
      12,
    ),
    // Machined steel shackle collar bushings where the shackle enters the brass body
    cyl(
      tmpLock,
      "padlock_collar_l",
      0.038,
      0.016,
      [lx - 0.05, ly + 0.098, lz],
      shackleSteel,
      undefined,
      14,
    ),
    cyl(
      tmpLock,
      "padlock_collar_r",
      0.038,
      0.016,
      [lx + 0.05, ly + 0.098, lz],
      shackleSteel,
      undefined,
      14,
    ),
    // Chamfered solid brass YALE padlock chassis with upper/lower beveled shoulders
    uvBox(
      tmpLock,
      "padlock_body",
      [0.168, 0.2, 0.072],
      [lx, ly - 0.01, lz],
      padlockBrass,
      undefined,
      0.35,
    ),
    uvBox(
      tmpLock,
      "padlock_cap_top",
      [0.178, 0.02, 0.08],
      [lx, ly + 0.088, lz],
      padlockBrass,
      undefined,
      0.35,
    ),
    uvBox(
      tmpLock,
      "padlock_cap_bot",
      [0.178, 0.02, 0.08],
      [lx, ly - 0.106, lz],
      padlockBrass,
      undefined,
      0.35,
    ),
    // Embossed YALE brass front faceplate (normal-mapped!)
    box(
      tmpLock,
      "padlock_yale_plate",
      [0.164, 0.186, 0.004],
      [lx, ly - 0.01, lz + 0.036],
      yaleFace,
    ),
    // Deep recessed dark window slot behind the 3 combination wheels
    box(tmpLock, "padlock_slot", [0.118, 0.122, 0.014], [lx, ly - 0.014, lz + 0.036], agedIron),
    // Forged alignment index studs flanking the active dial row
    box(
      tmpLock,
      "padlock_ptr_l",
      [0.014, 0.01, 0.012],
      [lx - 0.068, ly - 0.014, lz + 0.042],
      shackleSteel,
    ),
    box(
      tmpLock,
      "padlock_ptr_r",
      [0.014, 0.01, 0.012],
      [lx + 0.068, ly - 0.014, lz + 0.042],
      shackleSteel,
    ),
  );
  const dialMat = new PBRMaterial(`M_gate_padlock_wheel_${serial++}`, scene);
  const dialBc = new Texture(
    villageBrandTextureUrl("padlock_wheel_brass_bc"),
    scene,
    false,
    true,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  dialBc.anisotropicFilteringLevel = 4;
  const dialN = new Texture(
    villageBrandTextureUrl("padlock_wheel_brass_n"),
    scene,
    false,
    true,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  dialN.level = 1.3;
  externalTextures?.push(dialBc, dialN);
  dialMat.albedoTexture = dialBc;
  dialMat.bumpTexture = dialN;
  dialMat.albedoColor = new Color3(0.95, 0.92, 0.85);
  dialMat.roughness = 0.4;
  dialMat.metallic = 0.84;
  dialMat.maxSimultaneousLights = 8;

  for (let i = 0; i < 3; i++) {
    const wy = ly + 0.028 - i * 0.041;
    lockMeshes.push(
      cyl(
        tmpLock,
        `padlock_wheel_${i}`,
        0.042,
        0.102,
        [lx, wy, lz + 0.041],
        dialMat,
        [0, 0, Math.PI / 2],
        20,
      ),
      // Thin blackened spacer washer separating adjacent combination wheels
      ...(i < 2
        ? [
            box(
              tmpLock,
              `padlock_sep_${i}`,
              [0.114, 0.005, 0.018],
              [lx, wy - 0.0205, lz + 0.044],
              agedIron,
            ),
          ]
        : []),
    );
  }
  mergeLocal(lockMeshes, "gate_lock_merged", lockGroup);
  tmpLock.dispose();

  const pickup = box(root, "gate_lock_pickup", [3.5, 2.0, 0.55], [0, 1.15, 0.14], gateSteel);
  pickup.visibility = 0;

  return { leftLeaf, rightLeaf, lockGroup, pickup, swayStrips, lanternPivot };
}
