import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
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
 * Builds the rural Cambodian family compound gateway (`ខ្លោងទ្វារផ្ទះជនបទចាស់`): two square
 * brick pillars rendered in cement on their footings, low wing walls into the old timber fence,
 * and between them a squared hardwood head beam with a capping board and knee braces. The two
 * leaves are wood (the user, Dec 11, 2026: "I want wooden gate instead of iron gate"): pegged
 * stiles and rails, sawn boards braced in the lower half, square slats above, hand-forged strap
 * hinges and a rear drop bolt. For the funeral, two white mourning strips under the beam and a
 * dead kerosene lantern; and the rusted chain and the 3-dial brass padlock. No signboard and no
 * note (the same day: "remove both paper and label from the gate").
 */
export function buildCompoundGate(
  scene: Scene,
  root: TransformNode,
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
    map: "vd_render" | "vd_plank" | "vd_beam",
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
  // The leaves and the head beam are hardwood, oiled once and left to the weather since: the
  // frame's squared timber (grain along u) and the sawn boards between (grain along u).
  const gateTimber = detailPbr("timber", "vd_beam", {
    tintHex: "#a8917a",
    roughness: 1,
    metallic: 0,
    bumpLevel: 1,
  });
  const gateBoards = detailPbr("boards", "vd_plank", {
    tintHex: "#b39c84",
    roughness: 1,
    metallic: 0,
    bumpLevel: 1,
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
          agedIron,
          undefined,
          0.35,
        ),
        uvBox(
          tmpFrame,
          `pier_hinge_arm_${hy}`,
          [0.03, 0.03, 0.05],
          [side * 1.84, hy, 0.03],
          agedIron,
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

  // The head of the gate: one squared hardwood beam laid from pillar to pillar under their caps,
  // a board capping it against the rain, and a pair of plain knee braces at the pillars.
  frameMeshes.push(
    uvBox(
      tmpFrame,
      "gate_head_beam",
      [4.0, 0.16, 0.14],
      [0, barY, 0.03],
      gateTimber,
      undefined,
      1.3,
    ),
    uvBox(
      tmpFrame,
      "gate_head_cap",
      [4.12, 0.035, 0.22],
      [0, barY + 0.098, 0.03],
      gateBoards,
      undefined,
      1.1,
      [0.3, 0.1],
    ),
  );
  for (const side of [-1, 1] as const) {
    const brace = 0.42;
    const tilt = Math.PI / 4;
    frameMeshes.push(
      uvBox(
        tmpFrame,
        `gate_head_knee_${side}`,
        [brace, 0.07, 0.08],
        [
          side * (1.84 - (brace / 2) * Math.cos(tilt)),
          barY - 0.08 - (brace / 2) * Math.sin(tilt),
          0.03,
        ],
        gateTimber,
        [0, 0, -side * tilt],
        0.9,
        [side > 0 ? 0.1 : 0.5, 0.2],
      ),
      // The pegs that pin the braces through the beam.
      cyl(
        tmpFrame,
        `gate_head_peg_${side}`,
        0.024,
        0.15,
        [side * 1.57, barY - 0.02, 0.03],
        gateTimber,
        [Math.PI / 2, 0, 0],
        8,
      ),
    );
  }
  frameMeshes.push(
    // A bent rod hooked over the beam for the old kerosene lantern.
    tube(
      tmpFrame,
      "lantern_head_hook",
      [
        [-1.48, barY + 0.125, 0.0],
        [-1.48, barY + 0.13, 0.15],
        [-1.476, barY + 0.06, 0.158],
        [-1.474, barY - 0.09, 0.152],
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

  // Two quiet, slender weathered white cotton mourning strips tied under the head beam
  const swayStrips: { node: TransformNode; phase: number; amp: number }[] = [];
  const stripSpecs: [number, number, number, number, number, number][] = [
    [1.06, 2.46, 0.035, 0.58, 0.066, 0.8],
    [-1.06, 2.46, 0.035, 0.56, 0.066, 3.1],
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
  // 4. TWO HARDWOOD LEAVES: A FRAMED, BOARDED FOOT AND SQUARE SLATS ABOVE
  // =========================================================================
  // Each leaf is the village carpenter's: two stiles and three rails pegged together, sawn
  // boards in the lower half braced from the hinge's foot, square slats above, the whole hung
  // on hand-forged strap hinges. Everything the padlock's hasps and chain sit on stays where it
  // was: the meeting stiles' front faces are 3.5 cm proud of the gate's line, as the old steel's.
  const buildLeaf = (side: -1 | 1): TransformNode => {
    const leafPivot = new TransformNode(
      `gate_leaf_${side > 0 ? "left" : "right"}_${serial++}`,
      scene,
    );
    leafPivot.parent = root;
    leafPivot.position.set(side * 1.84, 0, 0);

    const dir = -side;
    const leafW = 1.815;
    const stileW = 0.09;
    const stileD = 0.07;
    const yBot = 0.22;
    const yMid = 0.98;
    const yTop = 1.78;
    const railH = 0.09;
    const topH = 0.11;
    const foot = yBot - railH / 2;
    const head = yTop + topH / 2;
    const d0 = 0.006 + stileW;
    const d1 = leafW - stileW;
    const span = d1 - d0;
    const mid = (d0 + d1) / 2;
    const grain = side > 0 ? 0 : 0.47;
    const tmp = new TransformNode(`gate_leaf_tmp_${serial++}`, scene);
    const meshes: Mesh[] = [];

    // 1) The frame: stiles (grain up), rails (grain across), a cap board over the top rail.
    meshes.push(
      uvBox(
        tmp,
        "stile_hinge",
        [stileW, head - foot, stileD],
        [dir * (0.006 + stileW / 2), (foot + head) / 2, 0],
        gateTimber,
        undefined,
        1.2,
        [grain, 0.05],
        true,
      ),
      uvBox(
        tmp,
        "stile_meet",
        [stileW, head - foot, stileD],
        [dir * (leafW - stileW / 2), (foot + head) / 2, 0],
        gateTimber,
        undefined,
        1.2,
        [grain + 0.31, 0.4],
        true,
      ),
      uvBox(
        tmp,
        "rail_bottom",
        [span, railH, 0.06],
        [dir * mid, yBot, 0],
        gateTimber,
        undefined,
        1.2,
        [grain + 0.12, 0.2],
      ),
      uvBox(
        tmp,
        "rail_mid",
        [span, railH, 0.06],
        [dir * mid, yMid, 0],
        gateTimber,
        undefined,
        1.2,
        [grain + 0.5, 0.6],
      ),
      uvBox(tmp, "rail_top", [span, topH, 0.06], [dir * mid, yTop, 0], gateTimber, undefined, 1.2, [
        grain + 0.8,
        0.35,
      ]),
      uvBox(
        tmp,
        "rail_cap",
        [leafW - 0.004, 0.026, 0.1],
        [dir * (leafW / 2 + 0.002), head + 0.013, 0],
        gateBoards,
        undefined,
        1.1,
        [grain + 0.2, 0.7],
      ),
    );
    // Hardwood pegs through each joint of rail and stile.
    for (const d of [0.006 + stileW / 2, leafW - stileW / 2])
      for (const [y, h] of [
        [yBot, railH],
        [yMid, railH],
        [yTop, topH],
      ] as const)
        for (const dy of [-h / 4, h / 4])
          meshes.push(
            cyl(
              tmp,
              "frame_peg",
              0.016,
              0.006,
              [dir * d, y + dy, stileD / 2 + 0.002],
              gateTimber,
              [Math.PI / 2, 0, 0],
              7,
            ),
          );

    // 2) The foot: sawn boards on end between the bottom and middle rails, a hair apart.
    const boards = 12;
    const gap = 0.006;
    const boardW = (span - gap * (boards - 1)) / boards;
    const boardH = yMid - yBot;
    for (let k = 0; k < boards; k++) {
      const d = d0 + boardW / 2 + k * (boardW + gap);
      meshes.push(
        uvBox(
          tmp,
          `lower_board_${k}`,
          [boardW, boardH, 0.022],
          [dir * d, (yBot + yMid) / 2, 0.004],
          gateBoards,
          undefined,
          1.0,
          [((k * 0.37 + grain) % 1) * 1.3, (k * 0.23) % 1],
          true,
        ),
      );
    }
    // A brace behind them, rising from the hinge's foot to the latch side.
    const bx0 = d0 + 0.06;
    const by0 = yBot + 0.05;
    const bx1 = d1 - 0.06;
    const by1 = yMid - 0.05;
    const braceLen = Math.hypot(bx1 - bx0, by1 - by0);
    meshes.push(
      uvBox(
        tmp,
        "lower_brace",
        [braceLen, 0.085, 0.032],
        [dir * ((bx0 + bx1) / 2), (by0 + by1) / 2, -0.024],
        gateTimber,
        [0, 0, Math.atan2(by1 - by0, dir * (bx1 - bx0))],
        1.2,
        [grain + 0.6, 0.15],
      ),
    );

    // 3) Above: square slats between the middle and top rails.
    const slats = 13;
    const slatLen = yTop - topH / 2 - (yMid + railH / 2);
    for (let k = 0; k < slats; k++) {
      const d = d0 + 0.07 + (k / (slats - 1)) * (span - 0.14);
      meshes.push(
        uvBox(
          tmp,
          `upper_slat_${k}`,
          [0.042, slatLen, 0.042],
          [dir * d, yMid + railH / 2 + slatLen / 2, 0],
          gateTimber,
          undefined,
          1.2,
          [((k * 0.29 + grain) % 1) * 1.2, (k * 0.17) % 1],
          true,
        ),
      );
    }

    // 4) Hand-forged strap hinges on the rails, their barrels dropped over the pillar's pins.
    for (const [hy, strapY] of [
      [0.24, yBot + 0.02],
      [1.82, yTop],
    ] as const) {
      const strapL = 0.58;
      meshes.push(
        cyl(tmp, `hinge_barrel_${hy}`, 0.044, 0.1, [0, hy + 0.04, 0.03], agedIron, undefined, 12),
        uvBox(
          tmp,
          `hinge_strap_${hy}`,
          [strapL, 0.042, 0.007],
          [dir * (strapL / 2), strapY, 0.0385],
          agedIron,
          undefined,
          0.3,
        ),
        uvBox(
          tmp,
          `hinge_neck_${hy}`,
          [0.03, Math.abs(hy + 0.04 - strapY) + 0.03, 0.012],
          [dir * 0.012, (hy + 0.04 + strapY) / 2, 0.034],
          agedIron,
          undefined,
          0.3,
        ),
        // The strap's tip, beaten round.
        cyl(
          tmp,
          `hinge_tip_${hy}`,
          0.05,
          0.007,
          [dir * strapL, strapY, 0.0385],
          agedIron,
          [Math.PI / 2, 0, 0],
          10,
        ),
      );
      for (const d of [0.12, 0.3, 0.48])
        meshes.push(
          cyl(
            tmp,
            `hinge_nail_${hy}_${d}`,
            0.014,
            0.006,
            [dir * d, strapY, 0.043],
            agedIron,
            [Math.PI / 2, 0, 0],
            6,
          ),
        );
    }

    // 5) A board behind the hasps at the meeting stile; the cover strip (left) or the drop bolt
    //    (right).
    meshes.push(
      uvBox(
        tmp,
        "lock_board",
        [0.3, 0.34, 0.022],
        [dir * (leafW - 0.15), 1.15, 0.024],
        gateBoards,
        undefined,
        0.9,
        [grain + 0.4, 0.5],
        true,
      ),
    );
    if (side === 1) {
      meshes.push(
        uvBox(
          tmp,
          "center_stop",
          [0.06, head - foot - 0.02, 0.014],
          [dir * (leafW - 0.004), (foot + head) / 2, 0.042],
          gateTimber,
          undefined,
          1.2,
          [0.2, 0],
          true,
        ),
      );
    } else {
      meshes.push(
        cyl(
          tmp,
          "drop_bolt_rod",
          0.018,
          0.68,
          [dir * (leafW - 0.11), 0.4, -0.06],
          agedIron,
          undefined,
          8,
        ),
        uvBox(
          tmp,
          "drop_bolt_guide_lo",
          [0.044, 0.026, 0.03],
          [dir * (leafW - 0.11), 0.26, -0.05],
          agedIron,
          undefined,
          0.3,
        ),
        uvBox(
          tmp,
          "drop_bolt_guide_hi",
          [0.044, 0.026, 0.03],
          [dir * (leafW - 0.11), 0.6, -0.05],
          agedIron,
          undefined,
          0.3,
        ),
        uvBox(
          tmp,
          "drop_bolt_handle",
          [0.088, 0.018, 0.018],
          [dir * (leafW - 0.15), 0.72, -0.06],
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

  const pickup = box(root, "gate_lock_pickup", [3.5, 2.0, 0.55], [0, 1.15, 0.14], gateTimber);
  pickup.visibility = 0;

  return { leftLeaf, rightLeaf, lockGroup, pickup, swayStrips, lanternPivot };
}
