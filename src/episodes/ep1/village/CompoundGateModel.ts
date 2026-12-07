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
  const ochreBrick = loadPhotoPbr("ochre_brick", "gate_ochre_brick_bc", "gate_ochre_brick_n", {
    roughness: 0.94,
    metallic: 0.0,
    tintHex: "#cabca0",
    bumpLevel: 1.25,
  });
  const dampPlinth = loadPhotoPbr("damp_plinth", "gate_ochre_brick_bc", "gate_ochre_brick_n", {
    roughness: 0.96,
    metallic: 0.0,
    tintHex: "#7b7464",
    bumpLevel: 1.3,
  });
  const clayTiles = loadPhotoPbr("clay_tiles", "gate_clay_tiles_bc", "gate_clay_tiles_n", {
    roughness: 0.88,
    metallic: 0.0,
    tintHex: "#baaa98",
    bumpLevel: 1.35,
  });
  const agedHardwood = loadPhotoPbr(
    "aged_hardwood",
    "gate_aged_hardwood_bc",
    "gate_aged_hardwood_n",
    {
      roughness: 0.9,
      metallic: 0.0,
      tintHex: "#baa996",
      bumpLevel: 1.35,
    },
  );
  const darkTimber = loadPhotoPbr("dark_timber", "gate_aged_hardwood_bc", "gate_aged_hardwood_n", {
    roughness: 0.93,
    metallic: 0.0,
    tintHex: "#8d7e6e",
    bumpLevel: 1.4,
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
  const beamY = 2.54;

  for (const side of [-1, 1] as const) {
    const px = side * pierX;

    // 1) Grounded stepped mossy concrete plinth & beveled water-table shoulder
    frameMeshes.push(
      uvBox(
        tmpFrame,
        "pier_plinth_base",
        [0.56, 0.44, 0.56],
        [px, 0.06, 0],
        dampPlinth,
        undefined,
        0.76,
      ),
      uvBox(
        tmpFrame,
        "pier_plinth_bevel",
        [0.49, 0.08, 0.49],
        [px, 0.32, 0],
        dampPlinth,
        undefined,
        0.76,
      ),
      // Main aged ochre-limewash masonry shaft
      uvBox(tmpFrame, "pier_shaft", [0.4, 2.02, 0.4], [px, 1.37, 0], ochreBrick, undefined, 0.95, [
        side > 0 ? 0.0 : 0.43,
        0.04,
      ]),
    );

    // Classic 1960s rural Cambodian recessed architectural panel trim on road (+Z) & courtyard (-Z) faces
    for (const faceZ of [-1, 1] as const) {
      const fz = faceZ * 0.205;
      frameMeshes.push(
        uvBox(
          tmpFrame,
          `pier_trim_l_${faceZ}`,
          [0.064, 1.74, 0.022],
          [px - 0.168, 1.37, fz],
          ochreBrick,
          undefined,
          0.85,
        ),
        uvBox(
          tmpFrame,
          `pier_trim_r_${faceZ}`,
          [0.064, 1.74, 0.022],
          [px + 0.168, 1.37, fz],
          ochreBrick,
          undefined,
          0.85,
        ),
        uvBox(
          tmpFrame,
          `pier_trim_b_${faceZ}`,
          [0.272, 0.064, 0.022],
          [px, 0.532, fz],
          ochreBrick,
          undefined,
          0.85,
        ),
        uvBox(
          tmpFrame,
          `pier_trim_t_${faceZ}`,
          [0.272, 0.064, 0.022],
          [px, 2.208, fz],
          ochreBrick,
          undefined,
          0.85,
        ),
      );
    }

    // Multi-tiered traditional molded cornice cap + weathered cap slab
    frameMeshes.push(
      uvBox(
        tmpFrame,
        "pier_cap_neck",
        [0.45, 0.055, 0.45],
        [px, 2.385, 0],
        ochreBrick,
        undefined,
        0.72,
      ),
      uvBox(
        tmpFrame,
        "pier_cap_cornice",
        [0.52, 0.065, 0.52],
        [px, 2.445, 0],
        ochreBrick,
        undefined,
        0.72,
      ),
      uvBox(
        tmpFrame,
        "pier_cap_slab",
        [0.56, 0.055, 0.56],
        [px, 2.502, 0],
        dampPlinth,
        undefined,
        0.72,
      ),
      // Low clean masonry side wing wall tying seamlessly into the old wooden compound fence
      uvBox(
        tmpFrame,
        "pier_wing_plinth",
        [0.5, 0.38, 0.3],
        [px + side * 0.44, 0.05, -0.02],
        dampPlinth,
        undefined,
        0.78,
      ),
      uvBox(
        tmpFrame,
        "pier_wing_wall",
        [0.46, 1.18, 0.24],
        [px + side * 0.43, 0.83, -0.02],
        ochreBrick,
        undefined,
        0.92,
        [side > 0 ? 0.22 : 0.68, 0.15],
      ),
      uvBox(
        tmpFrame,
        "pier_wing_cap",
        [0.5, 0.06, 0.3],
        [px + side * 0.43, 1.45, -0.02],
        dampPlinth,
        undefined,
        0.72,
      ),
      // Traditional beveled Khmer hardwood diagonal knee-braces (`ដៃក្លោង`) under front & back tie-beams
      uvBox(
        tmpFrame,
        "knee_brace_f",
        [0.095, 0.74, 0.088],
        [px - side * 0.42, 2.24, 0.15],
        darkTimber,
        [0, 0, side * 0.785],
        0.75,
        [0, 0],
        true,
      ),
      uvBox(
        tmpFrame,
        "knee_brace_b",
        [0.095, 0.74, 0.088],
        [px - side * 0.42, 2.24, -0.15],
        darkTimber,
        [0, 0, side * 0.785],
        0.75,
        [0, 0],
        true,
      ),
      // Forged through-bolt heads securing the knee-brace ends
      cyl(
        tmpFrame,
        "brace_bolt_top",
        0.022,
        0.115,
        [px - side * 0.62, 2.46, 0.15],
        agedIron,
        [Math.PI / 2, 0, 0],
        6,
      ),
      cyl(
        tmpFrame,
        "brace_bolt_bot",
        0.022,
        0.115,
        [px - side * 0.24, 2.06, 0.15],
        agedIron,
        [Math.PI / 2, 0, 0],
        6,
      ),
    );

    // Heavy hand-forged rusted iron hinge pintles bolted cleanly to the inner pier face
    for (const hy of [0.24, 1.82]) {
      frameMeshes.push(
        uvBox(
          tmpFrame,
          `pier_pintle_plate_${hy}`,
          [0.026, 0.155, 0.086],
          [side * 1.855, hy, 0.03],
          agedIron,
          undefined,
          0.35,
        ),
        cyl(
          tmpFrame,
          `pier_pintle_pin_${hy}`,
          0.028,
          0.115,
          [side * 1.84, hy + 0.02, 0.03],
          agedIron,
          undefined,
          10,
        ),
        cyl(
          tmpFrame,
          `pier_pintle_bolt_t_${hy}`,
          0.018,
          0.032,
          [side * 1.848, hy + 0.052, 0.03],
          agedIron,
          [0, 0, Math.PI / 2],
          6,
        ),
        cyl(
          tmpFrame,
          `pier_pintle_bolt_b_${hy}`,
          0.018,
          0.032,
          [side * 1.848, hy - 0.052, 0.03],
          agedIron,
          [0, 0, Math.PI / 2],
          6,
        ),
      );
    }
  }

  // ---- Clean, Detailed Pitched Clay-Tile Khmer Gatehouse Roof (`ដំបូលក្បឿង`) ----
  const roofW = 4.96;
  const eaveZ = 0.74;
  const eaveY = 2.56;
  const ridgeY = 3.24;
  const slopeLen = Math.hypot(eaveZ, ridgeY - eaveY) + 0.1;
  const slopePitch = Math.atan2(ridgeY - eaveY, eaveZ);

  // Twin seasoned hardwood longitudinal tie-beams + forged iron tie-straps over piers
  for (const bz of [-0.15, 0.15]) {
    frameMeshes.push(
      uvBox(
        tmpFrame,
        "roof_tie_beam",
        [roofW - 0.18, 0.12, 0.105],
        [0, beamY + 0.055, bz],
        darkTimber,
        undefined,
        0.85,
      ),
    );
  }
  for (const side of [-1, 1] as const) {
    frameMeshes.push(
      uvBox(
        tmpFrame,
        `beam_iron_strap_${side}`,
        [0.048, 0.132, 0.42],
        [side * pierX, beamY + 0.058, 0],
        agedIron,
        undefined,
        0.35,
      ),
    );
  }
  // 5 cross tie-beams + 3 king-posts + central ridge beam
  for (const cx of [-pierX, -1.03, 0, 1.03, pierX]) {
    frameMeshes.push(
      uvBox(
        tmpFrame,
        "roof_cross_tie",
        [0.105, 0.11, 0.62],
        [cx, beamY + 0.145, 0],
        darkTimber,
        undefined,
        0.75,
      ),
    );
  }
  for (const kx of [-pierX, 0, pierX]) {
    frameMeshes.push(
      uvBox(
        tmpFrame,
        "roof_king_post",
        [0.095, ridgeY - beamY - 0.16, 0.095],
        [kx, (beamY + 0.16 + ridgeY) * 0.5, 0],
        darkTimber,
        undefined,
        0.75,
        [0, 0],
        true,
      ),
    );
  }
  frameMeshes.push(
    uvBox(
      tmpFrame,
      "roof_ridge_beam",
      [roofW - 0.1, 0.115, 0.09],
      [0, ridgeY - 0.06, 0],
      darkTimber,
      undefined,
      0.85,
    ),
  );

  // 9 pairs of exposed dark hardwood rafters + longitudinal mid-slope purlins
  for (let i = -4; i <= 4; i++) {
    const rx = i * 0.56;
    for (const sgn of [-1, 1] as const) {
      frameMeshes.push(
        uvBox(
          tmpFrame,
          `rafter_${i}_${sgn}`,
          [0.058, 0.084, slopeLen],
          [rx, (eaveY + ridgeY) * 0.5 - 0.036, sgn * (eaveZ * 0.5)],
          darkTimber,
          [sgn * slopePitch, 0, 0],
          0.75,
        ),
      );
    }
  }
  for (const sgn of [-1, 1] as const) {
    frameMeshes.push(
      // Mid-slope purlin beam visible underneath the eaves
      uvBox(
        tmpFrame,
        `roof_purlin_${sgn}`,
        [roofW - 0.12, 0.065, 0.065],
        [0, (eaveY + ridgeY) * 0.5 - 0.06, sgn * (eaveZ * 0.52)],
        agedHardwood,
        [sgn * slopePitch, 0, 0],
        0.85,
      ),
      // Weathered terracotta Marseille clay-tile roof slope
      uvBox(
        tmpFrame,
        `clay_roof_slope_${sgn}`,
        [roofW, 0.052, slopeLen],
        [0, (eaveY + ridgeY) * 0.5 + 0.028, sgn * (eaveZ * 0.5)],
        clayTiles,
        [sgn * slopePitch, 0, 0],
        0.68,
      ),
      // Clean straight weathered hardwood eave fascia board + drip edge
      uvBox(
        tmpFrame,
        `eave_fascia_${sgn}`,
        [roofW + 0.04, 0.108, 0.028],
        [0, eaveY - 0.015, sgn * (eaveZ + 0.032)],
        agedHardwood,
        undefined,
        0.88,
      ),
    );
  }

  // Gable end weathered bargeboards (`ជើងគោ`) + clean slatted wood gable infill (`ហោជាង`)
  for (const side of [-1, 1] as const) {
    const gx = side * (roofW * 0.5 - 0.036);
    for (const sgn of [-1, 1] as const) {
      frameMeshes.push(
        uvBox(
          tmpFrame,
          `bargeboard_${side}_${sgn}`,
          [0.034, 0.125, slopeLen + 0.08],
          [gx, (eaveY + ridgeY) * 0.5 + 0.012, sgn * (eaveZ * 0.5)],
          darkTimber,
          [sgn * slopePitch, 0, 0],
          0.82,
        ),
      );
    }
    for (let tier = 0; tier < 4; tier++) {
      const ty = eaveY + 0.11 + tier * 0.14;
      const frac = 1.0 - (tier * 0.14 + 0.11) / (ridgeY - eaveY);
      const spanZ = Math.max(0.16, eaveZ * 1.78 * frac);
      frameMeshes.push(
        uvBox(
          tmpFrame,
          `gable_board_${side}_${tier}`,
          [0.028, 0.128, spanZ],
          [side * (pierX + 0.14), ty, 0],
          agedHardwood,
          undefined,
          0.82,
        ),
      );
    }
  }

  // Complete unbroken row of 13 half-round weathered terracotta ridge cap tiles + gable end-stops
  const ridgeTileCount = 13;
  for (let k = 0; k < ridgeTileCount; k++) {
    const rx = -roofW * 0.465 + (k * (roofW * 0.93)) / (ridgeTileCount - 1);
    frameMeshes.push(
      cyl(
        tmpFrame,
        `ridge_tile_${k}`,
        0.135,
        0.41,
        [rx, ridgeY + 0.042, 0],
        clayTiles,
        [0, 0, Math.PI / 2],
        12,
      ),
    );
  }
  for (const side of [-1, 1] as const) {
    frameMeshes.push(
      uvBox(
        tmpFrame,
        `ridge_end_cap_${side}`,
        [0.045, 0.16, 0.15],
        [side * (roofW * 0.495), ridgeY + 0.065, 0],
        clayTiles,
        [0, 0, -side * 0.14],
        0.4,
      ),
    );
  }

  // Straight, dignified aged wooden funeral signboard (`ពិធីបុណ្យសព`) hung neatly under front beam
  frameMeshes.push(
    box(tmpFrame, "rural_funeral_signboard", [1.22, 0.22, 0.028], [0, 2.28, 0.17], woodSignMat),
    // Subtle dark-teak perimeter frame trim around the wooden signboard
    uvBox(
      tmpFrame,
      "sign_trim_t",
      [1.25, 0.022, 0.038],
      [0, 2.395, 0.17],
      darkTimber,
      undefined,
      0.8,
    ),
    uvBox(
      tmpFrame,
      "sign_trim_b",
      [1.25, 0.022, 0.038],
      [0, 2.165, 0.17],
      darkTimber,
      undefined,
      0.8,
    ),
    uvBox(
      tmpFrame,
      "sign_trim_l",
      [0.022, 0.25, 0.038],
      [0.615, 2.28, 0.17],
      darkTimber,
      undefined,
      0.8,
      [0, 0],
      true,
    ),
    uvBox(
      tmpFrame,
      "sign_trim_r",
      [0.022, 0.25, 0.038],
      [-0.615, 2.28, 0.17],
      darkTimber,
      undefined,
      0.8,
      [0, 0],
      true,
    ),
    // Twin straight rusted iron wire hangers up to the front tie-beam
    cyl(tmpFrame, "sign_wire_l", 0.006, 0.18, [0.49, 2.47, 0.17], agedIron, undefined, 6),
    cyl(tmpFrame, "sign_wire_r", 0.006, 0.18, [-0.49, 2.47, 0.17], agedIron, undefined, 6),
    // Clean forged iron J-hook beneath the right eave beam for the antique kerosene lantern
    tube(
      tmpFrame,
      "lantern_eave_hook",
      [
        [-1.48, 2.54, 0.22],
        [-1.48, 2.38, 0.22],
        [-1.46, 2.32, 0.23],
      ],
      0.0085,
      agedIron,
      7,
    ),
  );

  mergeLocal(frameMeshes, "gate_frame_merged", frameNode);
  tmpFrame.dispose();

  // Single extinguished rusty tin kerosene hurricane lantern hanging cleanly beneath right eave
  const lanternPivot = new TransformNode(`gate_dead_lantern_${serial++}`, scene);
  lanternPivot.parent = root;
  lanternPivot.position.set(-1.46, 2.32, 0.23);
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
    [1.06, 2.51, 0.18, 0.58, 0.066, 0.8],
    [-1.06, 2.51, 0.18, 0.56, 0.066, 3.1],
  ];
  for (let i = 0; i < stripSpecs.length; i++) {
    const [sx, sy, sz, len, width, phase] = stripSpecs[i];
    const piv = new TransformNode(`gate_mourning_strip_piv_${serial++}`, scene);
    piv.parent = root;
    piv.position.set(sx, sy, sz);
    // Tiny hemp knot tying the strip cleanly around the front tie-beam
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
    const tmp = new TransformNode(`gate_leaf_tmp_${serial++}`, scene);
    const meshes: Mesh[] = [];

    // 1) Heavy mortise-and-tenon seasoned Khmer hardwood perimeter frame
    meshes.push(
      uvBox(
        tmp,
        "stile_hinge",
        [0.11, yTop - yBot + 0.08, 0.074],
        [dir * 0.055, (yBot + yTop) * 0.5 + 0.01, 0],
        darkTimber,
        undefined,
        0.85,
        [0.08, 0.05],
        true,
      ),
      uvBox(
        tmp,
        "stile_meet",
        [0.105, yTop - yBot + 0.08, 0.074],
        [dir * (leafW - 0.052), (yBot + yTop) * 0.5 + 0.01, 0],
        darkTimber,
        undefined,
        0.85,
        [0.42, 0.18],
        true,
      ),
      uvBox(
        tmp,
        "rail_bottom",
        [leafW - 0.16, 0.13, 0.07],
        [dir * (leafW * 0.5), yBot + 0.05, 0],
        darkTimber,
        undefined,
        0.85,
      ),
      uvBox(
        tmp,
        "rail_mid",
        [leafW - 0.16, 0.13, 0.074],
        [dir * (leafW * 0.5), yMid, 0],
        darkTimber,
        undefined,
        0.85,
        [0.18, 0.25],
      ),
      uvBox(
        tmp,
        "rail_top",
        [leafW - 0.16, 0.105, 0.074],
        [dir * (leafW * 0.5), yTop, 0],
        darkTimber,
        undefined,
        0.85,
        [0.35, 0.12],
      ),
      // Beveled rain-shedding hardwood top cap rail
      uvBox(
        tmp,
        "rail_top_cap",
        [leafW + 0.012, 0.032, 0.096],
        [dir * (leafW * 0.5), yTop + 0.062, 0],
        agedHardwood,
        undefined,
        0.85,
      ),
      // Interior beveled panel-frame molding rails around the lower plank recess (front & back)
      uvBox(
        tmp,
        "panel_trim_bot_f",
        [leafW - 0.21, 0.024, 0.016],
        [dir * (leafW * 0.5), yBot + 0.122, 0.028],
        agedHardwood,
        undefined,
        0.6,
      ),
      uvBox(
        tmp,
        "panel_trim_top_f",
        [leafW - 0.21, 0.024, 0.016],
        [dir * (leafW * 0.5), yMid - 0.072, 0.028],
        agedHardwood,
        undefined,
        0.6,
      ),
      uvBox(
        tmp,
        "panel_trim_bot_b",
        [leafW - 0.21, 0.024, 0.016],
        [dir * (leafW * 0.5), yBot + 0.122, -0.028],
        agedHardwood,
        undefined,
        0.6,
      ),
      uvBox(
        tmp,
        "panel_trim_top_b",
        [leafW - 0.21, 0.024, 0.016],
        [dir * (leafW * 0.5), yMid - 0.072, -0.028],
        agedHardwood,
        undefined,
        0.6,
      ),
      // Sturdy rear diagonal Z-brace on courtyard side
      uvBox(
        tmp,
        "lower_diag_brace",
        [0.082, 1.5, 0.036],
        [dir * (leafW * 0.5), (yBot + yMid) * 0.5 + 0.02, -0.044],
        darkTimber,
        [0, 0, -side * 1.14],
        0.8,
        [0.1, 0.1],
        true,
      ),
    );

    // Traditional wooden mortise-and-tenon dowel pegs at every stile-to-rail joint
    for (const jx of [dir * 0.056, dir * (leafW - 0.054)]) {
      for (const jy of [yBot + 0.05, yMid, yTop]) {
        for (const dy of [-0.022, 0.022]) {
          meshes.push(
            cyl(
              tmp,
              `mortise_peg_${jy}_${dy}`,
              0.014,
              0.082,
              [jx, jy + dy, 0],
              agedHardwood,
              [Math.PI / 2, 0, 0],
              6,
            ),
          );
        }
      }
    }

    // 2) Lower panel: 9 tight, clean vertical tongue-and-groove seasoned hardwood planks
    const boardCount = 9;
    const innerSpan = leafW - 0.215;
    const bw = innerSpan / boardCount;
    const plankH = yMid - yBot - 0.18;
    const plankMidY = (yBot + 0.115 + yMid - 0.065) * 0.5;
    for (let i = 0; i < boardCount; i++) {
      const bx = dir * (0.11 + (i + 0.5) * bw);
      const subtleZ = (((i * 13 + (side > 0 ? 1 : 2)) % 3) - 1) * 0.0018;
      meshes.push(
        uvBox(
          tmp,
          `lower_plank_${i}`,
          [bw - 0.006, plankH, 0.032],
          [bx, plankMidY, subtleZ],
          i % 3 === 0 ? darkTimber : agedHardwood,
          undefined,
          0.74,
          [(i * 0.29) % 1, (i * 0.17) % 1],
          true,
        ),
      );
    }

    // 3) Upper grille: 8 straight, evenly-spaced aged forged round iron bars + collar rings + riveted tie-bar
    const barCount = 8;
    const tieY = (yMid + yTop) * 0.5;
    for (let p = 0; p < barCount; p++) {
      const frac = p / (barCount - 1);
      const px = dir * (0.24 + frac * (leafW - 0.48));
      meshes.push(
        cyl(
          tmp,
          `iron_bar_${p}`,
          0.021,
          yTop - yMid - 0.03,
          [px, tieY, 0],
          agedIron,
          undefined,
          10,
        ),
        // Forged collar washers where each bar enters the middle & top hardwood rails
        cyl(
          tmp,
          `iron_collar_bot_${p}`,
          0.034,
          0.016,
          [px, yMid + 0.07, 0],
          agedIron,
          undefined,
          10,
        ),
        cyl(
          tmp,
          `iron_collar_top_${p}`,
          0.034,
          0.016,
          [px, yTop - 0.056, 0],
          agedIron,
          undefined,
          10,
        ),
        // Forged iron collar rivet boss at the horizontal tie-bar intersection
        uvBox(
          tmp,
          `iron_tie_boss_${p}`,
          [0.03, 0.036, 0.026],
          [px, tieY, 0],
          agedIron,
          undefined,
          0.25,
        ),
      );
    }
    // Single clean horizontal forged iron tie-bar
    meshes.push(
      uvBox(
        tmp,
        "iron_mid_tie",
        [leafW - 0.18, 0.028, 0.016],
        [dir * (leafW * 0.5), tieY, 0],
        agedIron,
        undefined,
        0.4,
      ),
    );

    // 4) Hand-forged tapered rusted iron strap hinges + carriage bolts + corner L-reinforcements
    for (const hy of [0.24, 1.82]) {
      meshes.push(
        uvBox(
          tmp,
          `strap_hinge_${hy}`,
          [0.64, 0.056, 0.014],
          [dir * 0.32, hy, 0.044],
          agedIron,
          undefined,
          0.4,
        ),
        uvBox(
          tmp,
          `strap_tip_${hy}`,
          [0.08, 0.036, 0.014],
          [dir * 0.67, hy, 0.044],
          agedIron,
          undefined,
          0.4,
        ),
        cyl(tmp, `hinge_knuckle_${hy}`, 0.052, 0.076, [0, hy, 0.03], agedIron, undefined, 12),
      );
      for (let b = 0; b < 4; b++) {
        meshes.push(
          cyl(
            tmp,
            `hinge_bolt_${hy}_${b}`,
            0.018,
            0.028,
            [dir * (0.12 + b * 0.165), hy, 0.049],
            agedIron,
            [Math.PI / 2, 0, 0],
            6,
          ),
        );
      }
    }
    // Forged iron L-bracket reinforcement at meeting corners (clean non-overlapping arms + bolts)
    for (const cy of [yBot + 0.05, yTop]) {
      const vertSign = cy < 1.0 ? 1 : -1;
      const vx = dir * (leafW - 0.068);
      meshes.push(
        uvBox(
          tmp,
          `corner_strap_v_${cy}`,
          [0.036, 0.165, 0.01],
          [vx, cy + vertSign * 0.065, 0.041],
          agedIron,
          undefined,
          0.35,
        ),
        uvBox(
          tmp,
          `corner_strap_h_${cy}`,
          [0.135, 0.036, 0.01],
          [dir * (leafW - 0.154), cy, 0.041],
          agedIron,
          undefined,
          0.35,
        ),
        cyl(
          tmp,
          `corner_bolt_a_${cy}`,
          0.014,
          0.022,
          [vx, cy, 0.045],
          agedIron,
          [Math.PI / 2, 0, 0],
          6,
        ),
        cyl(
          tmp,
          `corner_bolt_b_${cy}`,
          0.014,
          0.022,
          [vx, cy + vertSign * 0.115, 0.045],
          agedIron,
          [Math.PI / 2, 0, 0],
          6,
        ),
        cyl(
          tmp,
          `corner_bolt_c_${cy}`,
          0.014,
          0.022,
          [dir * (leafW - 0.19), cy, 0.045],
          agedIron,
          [Math.PI / 2, 0, 0],
          6,
        ),
      );
    }

    // 5) Center meeting astragal stop + Vuthy & Yay Mey's note (left) / rear ground drop-bolt (right)
    if (side === 1) {
      meshes.push(
        uvBox(
          tmp,
          "center_wood_stop",
          [0.056, yTop - yBot + 0.06, 0.022],
          [dir * (leafW - 0.01), (yBot + yTop) * 0.5 + 0.01, 0.042],
          darkTimber,
          undefined,
          0.78,
          [0, 0],
          true,
        ),
        // Vuthy & Yay Mey's weathered note tacked neatly onto the left leaf
        box(
          tmp,
          "gate_notice_board",
          [0.36, 0.44, 0.008],
          [dir * 0.98, 1.32, 0.04],
          noticeMat,
          [0, 0, -0.018],
        ),
        cyl(
          tmp,
          "gate_notice_nail_l",
          0.011,
          0.026,
          [dir * 1.12, 1.51, 0.038],
          agedIron,
          [Math.PI / 2, 0, 0],
          6,
        ),
        cyl(
          tmp,
          "gate_notice_nail_r",
          0.011,
          0.026,
          [dir * 0.84, 1.51, 0.038],
          agedIron,
          [Math.PI / 2, 0, 0],
          6,
        ),
      );
    } else {
      meshes.push(
        cyl(
          tmp,
          "drop_bolt_rod",
          0.018,
          0.68,
          [dir * (leafW - 0.11), 0.4, -0.048],
          agedIron,
          undefined,
          8,
        ),
        uvBox(
          tmp,
          "drop_bolt_guide_lo",
          [0.044, 0.026, 0.032],
          [dir * (leafW - 0.11), 0.24, -0.046],
          agedIron,
          undefined,
          0.3,
        ),
        uvBox(
          tmp,
          "drop_bolt_guide_hi",
          [0.044, 0.026, 0.032],
          [dir * (leafW - 0.11), 0.56, -0.046],
          agedIron,
          undefined,
          0.3,
        ),
        uvBox(
          tmp,
          "drop_bolt_handle",
          [0.088, 0.018, 0.018],
          [dir * (leafW - 0.15), 0.72, -0.048],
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

  const pickup = box(root, "gate_lock_pickup", [3.5, 2.0, 0.55], [0, 1.15, 0.14], darkTimber);
  pickup.visibility = 0;

  return { leftLeaf, rightLeaf, lockGroup, pickup, swayStrips, lanternPivot };
}
