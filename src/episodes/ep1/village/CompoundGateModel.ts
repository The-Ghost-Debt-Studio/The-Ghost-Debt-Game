import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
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

export interface GateRigHandles {
  leftLeaf: TransformNode;
  rightLeaf: TransformNode;
  lockGroup: TransformNode;
  pickup: Mesh;
  swayStrips: { node: TransformNode; phase: number; amp: number }[];
  lanternPivot: TransformNode;
}

/**
 * Builds an old, humble, heavily weathered 1932 rural Cambodian wooden farmstead gate:
 * - Zero ornate roof, zero decorative wrought-iron railings, zero fancy bunting
 * - Uses the village GLB's real scanned Poly Haven PBR materials (albedo + normal + roughness:
 *   `M_fs_fence_wood`, `M_wet_old_planks`, `M_rk_hewn`, `M_rk_bark`, `M_ep1_house_iron.001`,
 *   `M_funeral_linen`, `M_cobweb_veil`) so the gate blends seamlessly with the rough mossy fence
 * - Sagging, crooked handmade split-plank double leaves with uneven heights, dark gaps,
 *   a half-snapped board hanging on one rusty nail, rough diagonal pole braces, crude rusted
 *   mending straps, lashed twine/wire repairs, limp tattered white funeral rags, and a crooked
 *   rain-washed `ពិធីបុណ្យសព` plank wired unevenly beneath the exposed rough timber beam
 * - Hastily chained center stiles with antique verdigris-brass 3-dial padlock and Vuthy &
 *   Yay Mey's damp crumpled handwritten note explaining they chained it after everyone fled
 */
export function buildCompoundGate(
  scene: Scene,
  root: TransformNode,
  textures: DynamicTexture[],
): GateRigHandles {
  let serial = 0;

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

  const tube = (
    parent: TransformNode,
    name: string,
    pts: [number, number, number][],
    radius: number,
    mat: PBRMaterial,
    tessellation = 8,
  ): Mesh => {
    const m = CreateTube(
      `${name}_${serial++}`,
      { path: pts.map(([x, y, z]) => new Vector3(x, y, z)), radius, tessellation, cap: 3 },
      scene,
    );
    m.material = mat;
    m.parent = parent;
    return m;
  };

  /** Organic, wrinkled tattered hanging rag (CreateRibbon with uneven frayed edge). */
  const tatteredRag = (
    parent: TransformNode,
    name: string,
    len: number,
    topWidth: number,
    botWidth: number,
    mat: PBRMaterial,
    seed: number,
  ): Mesh => {
    const rows = 10;
    const cols = 4;
    const pathArray: Vector3[][] = [];
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const w = topWidth + (botWidth - topWidth) * v;
      const y = -v * len;
      const bendZ = Math.sin(v * Math.PI * 1.5 + seed) * 0.025 * v + v * v * 0.03;
      const swayX = Math.sin(v * Math.PI * 2.1 + seed * 1.7) * 0.024 * v;
      const twist = Math.sin(v * Math.PI + seed) * 0.34 * v;
      const row: Vector3[] = [];
      for (let c = 0; c <= cols; c++) {
        const u = c / cols - 0.5;
        const pleat = Math.cos(u * Math.PI * 3.0 + seed) * 0.008 * (0.4 + v);
        // Uneven torn bottom edge
        const jag = v > 0.85 ? -Math.abs(Math.sin(c * 2.3 + seed)) * 0.05 * ((v - 0.85) / 0.15) : 0;
        const lx = u * w;
        row.push(
          new Vector3(lx * Math.cos(twist) + swayX, y + jag, lx * Math.sin(twist) + bendZ + pleat),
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

  // ---- Real scanned Poly Haven PBR materials matching the rustic village fence & posts
  const fenceWood = findScenePbr(
    "fence",
    ["M_fs_fence_wood", "M_wet_old_planks", "M_rk_boards"],
    "#2a2118",
    0.92,
  );
  const rottedPlank = findScenePbr(
    "rotted",
    ["M_wet_old_planks", "M_rk_boards", "M_worn_wood"],
    "#231912",
    0.94,
    0,
    { tintHex: "#8d867a", roughnessMin: 0.92 },
  );
  const hewnWood = findScenePbr(
    "hewn",
    ["M_rk_hewn", "M_fu_post_wood", "M_worn_wood"],
    "#2c2017",
    0.9,
  );
  const barkWood = findScenePbr("bark", ["M_rk_bark", "M_well_bark"], "#2b231b", 0.94);
  const iron = findScenePbr(
    "iron",
    ["M_ep1_house_iron.001", "M_vroad_shop_iron"],
    "#201d1b",
    0.64,
    0.72,
  );
  const ropeMat = paintedMat("old_rope", 128, 128, 0.96, 0.0, (ctx, w, h) => {
    ctx.fillStyle = "#5a4b35";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "rgba(22,16,10,0.58)";
    ctx.lineWidth = 3;
    for (let i = -h; i < w + h; i += 7) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h, h);
      ctx.stroke();
    }
  });
  const dirtyCloth = findScenePbr(
    "rag",
    ["M_fu_rag_cloth", "M_funeral_linen", "M_rv_rag_white"],
    "#b0a899",
    0.96,
    0,
    { doubleSided: true, tintHex: "#b4ac9c", roughnessMin: 0.94 },
  );
  const vineMat = findScenePbr("vine", ["M_well_moss", "M_rk_bark"], "#1c2415", 0.95);

  // Normal-mapped aged tarnished brass for the 3-dial padlock
  const brass = paintedMat("brass_verdigris", 256, 256, 0.48, 0.78, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#745a2f");
    g.addColorStop(0.5, "#5b4421");
    g.addColorStop(1, "#423016");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 200; i++) {
      const x = (i * 47 + 19) % w;
      const y = (i * 61 + 11) % h;
      ctx.fillStyle =
        i % 5 === 0
          ? "rgba(50,82,64,0.36)"
          : i % 2 === 0
            ? "rgba(22,14,8,0.36)"
            : "rgba(138,112,64,0.16)";
      ctx.fillRect(x, y, 3 + (i % 7), 2 + (i % 5));
    }
  });
  brass.bumpTexture = normalFromHeight("brass_n", 256, 3.2, (ctx, w, h) => {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 320; i++) {
      const x = (i * 53 + 11) % w;
      const y = (i * 79 + 17) % h;
      ctx.fillStyle = i % 2 === 0 ? "#4e4e4e" : "#a8a8a8";
      ctx.fillRect(x, y, 2 + (i % 6), 2 + (i % 5));
    }
  });
  brass.bumpTexture.level = 0.7;

  // ---- A. Minimal Rough Old Hardware on the Existing Exposed Log Posts & Overhead Timber Beam
  const frameNode = new TransformNode(`gate_frame_${serial++}`, scene);
  frameNode.parent = root;
  const frameMeshes: Mesh[] = [];
  const tmpFrame = new TransformNode(`gate_frame_tmp_${serial++}`, scene);

  for (const side of [-1, 1] as const) {
    const postX = side * 1.98;
    // Crude rusted iron hinge bands & pintles wrapped around the existing rough bark log posts
    for (const hy of [0.46, 1.48]) {
      frameMeshes.push(
        cyl(tmpFrame, "post_collar", 0.33, 0.085, [postX, hy, 0], iron, undefined, 14),
        uvBox(
          tmpFrame,
          "post_pintle_lug",
          [0.15, 0.068, 0.08],
          [side * 1.84, hy, 0.04],
          iron,
          undefined,
          0.4,
        ),
        cyl(
          tmpFrame,
          "post_pintle_pin",
          0.032,
          0.13,
          [side * 1.82, hy + 0.028, 0.04],
          iron,
          undefined,
          10,
        ),
      );
    }
    // Rough round-pole diagonal corner struts braced under the exposed log beam (lashed with old rope)
    frameMeshes.push(
      cyl(
        tmpFrame,
        "rough_brace_pole",
        0.095,
        0.72,
        [side * 1.68, 2.3, 0],
        barkWood,
        [0, 0, side * 0.76],
        9,
      ),
      // Lashed hemp rope / rusted wire binding where the brace meets the post & beam
      cyl(
        tmpFrame,
        "brace_lash_post",
        0.32,
        0.09,
        [postX, 2.08, 0],
        ropeMat,
        [0.08, 0, side * 0.05],
        12,
      ),
      cyl(
        tmpFrame,
        "brace_lash_top",
        0.19,
        0.11,
        [side * 1.44, 2.55, 0],
        ropeMat,
        [0, 0, Math.PI / 2],
        10,
      ),
      // Creeping wet vines climbing up the old damp bark posts
      tube(
        tmpFrame,
        "post_vine",
        [
          [side * 1.9, 2.56, 0.12],
          [side * 1.95, 2.0, 0.15],
          [side * 1.88, 1.38, 0.14],
          [side * 1.93, 0.72, 0.12],
          [side * 1.89, 0.18, 0.11],
        ],
        0.015,
        vineMat,
        6,
      ),
    );
  }

  // Crude, rain-washed wooden funeral plank (`ពិធីបុណ្យសព`) hung slightly crooked on rusty wire
  const plankSignMat = paintedMat(
    "plank_sign",
    512,
    128,
    0.94,
    0.0,
    (ctx, w, h) => {
      // Sun-bleached, rain-grayed weathered wood matching the mossy fence planks
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#4c443a");
      bg.addColorStop(0.45, "#5c5347");
      bg.addColorStop(1, "#3b342b");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 120; i++) {
        ctx.fillStyle =
          i % 3 === 0
            ? "rgba(22,17,12,0.44)"
            : i % 3 === 1
              ? "rgba(116,105,88,0.22)"
              : "rgba(38,44,28,0.16)";
        ctx.fillRect(0, (i * 1.4) % h, w, 1.3 + (i % 2));
      }
      // Damp rot darkening along top/bottom board edges & nail/wire rust streaks
      const topRot = ctx.createLinearGradient(0, 0, 0, 26);
      topRot.addColorStop(0, "rgba(18,15,11,0.72)");
      topRot.addColorStop(1, "rgba(18,15,11,0)");
      ctx.fillStyle = topRot;
      ctx.fillRect(0, 0, w, 26);
      const botRot = ctx.createLinearGradient(0, h - 28, 0, h);
      botRot.addColorStop(0, "rgba(20,24,14,0)");
      botRot.addColorStop(1, "rgba(16,19,11,0.78)");
      ctx.fillStyle = botRot;
      ctx.fillRect(0, h - 28, w, 28);
      for (const wx of [54, w - 58]) {
        const rust = ctx.createLinearGradient(wx, 0, wx, h * 0.72);
        rust.addColorStop(0, "rgba(74,34,16,0.75)");
        rust.addColorStop(1, "rgba(74,34,16,0)");
        ctx.fillStyle = rust;
        ctx.fillRect(wx - 6, 0, 12, h * 0.72);
        ctx.fillStyle = "#160e08";
        ctx.beginPath();
        ctx.arc(wx, 14, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      // Deep horizontal split crack across the weathered board
      ctx.strokeStyle = "rgba(10,8,6,0.88)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.74);
      ctx.lineTo(w * 0.58, h * 0.78);
      ctx.lineTo(w, h * 0.72);
      ctx.stroke();
      // Faded chalk/lime-wash hand-brushed Khmer funeral text
      ctx.fillStyle = "rgba(226,218,198,0.8)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.font = "bold 44px Georgia, serif";
      ctx.fillText("ពិធីបុណ្យសព", w / 2, h / 2 - 2);
      // Rain streaks washing unevenly down over the lime-wash letters
      for (let i = 0; i < 16; i++) {
        const rx = 20 + i * 31;
        const rg = ctx.createLinearGradient(rx, 0, rx, h);
        rg.addColorStop(0, "rgba(24,20,15,0.44)");
        rg.addColorStop(1, "rgba(24,20,15,0.08)");
        ctx.fillStyle = rg;
        ctx.fillRect(rx, 0, 5 + (i % 5), h);
      }
    },
    true,
  );
  plankSignMat.bumpTexture = normalFromHeight("sign_n", 256, 3.6, (ctx, w, h) => {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 110; i++) {
      ctx.fillStyle = i % 2 === 0 ? "#4e4e4e" : "#a6a6a6";
      ctx.fillRect(0, (i * 2.7) % h, w, 1 + (i % 3));
    }
    ctx.strokeStyle = "#202020";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.68);
    ctx.lineTo(w, h * 0.66);
    ctx.stroke();
  });
  plankSignMat.bumpTexture.level = 0.8;

  // Hung noticeably crooked (right wire slack/longer) so it feels hastily lashed & old
  frameMeshes.push(
    box(
      tmpFrame,
      "funeral_plank_sign",
      [1.14, 0.22, 0.028],
      [0.08, 2.3, 0.09],
      plankSignMat,
      [0.03, 0, -0.055],
    ),
    cyl(tmpFrame, "sign_wire_l", 0.006, 0.2, [0.54, 2.43, 0.09], iron, [0, 0, 0.06], 6),
    cyl(tmpFrame, "sign_wire_r", 0.006, 0.3, [-0.36, 2.42, 0.09], iron, [0, 0, -0.08], 6),
    // Simple bent iron spike/hook hammered into the right log post for a dead old farm lantern
    tube(
      tmpFrame,
      "lantern_hook",
      [
        [-1.88, 2.18, 0.05],
        [-1.66, 2.19, 0.14],
        [-1.6, 2.14, 0.16],
      ],
      0.01,
      iron,
      6,
    ),
    // Trailing damp jungle vine tendrils hanging loosely from the weathered top beam
    tube(
      tmpFrame,
      "beam_vine_hang_l",
      [
        [1.46, 2.55, 0.11],
        [1.42, 2.28, 0.14],
        [1.48, 2.02, 0.12],
        [1.44, 1.84, 0.14],
      ],
      0.011,
      vineMat,
      6,
    ),
    tube(
      tmpFrame,
      "beam_vine_hang_r",
      [
        [-1.38, 2.54, 0.1],
        [-1.34, 2.34, 0.13],
        [-1.39, 2.15, 0.11],
      ],
      0.01,
      vineMat,
      6,
    ),
  );
  mergeLocal(frameMeshes, "gate_frame_merged", frameNode);
  tmpFrame.dispose();

  // Extinguished rusty tin farm lantern swaying quietly on the right post
  const lanternPivot = new TransformNode(`gate_dead_lantern_${serial++}`, scene);
  lanternPivot.parent = root;
  lanternPivot.position.set(-1.6, 2.14, 0.16);
  const tmpLantern = new TransformNode(`gate_lantern_tmp_${serial++}`, scene);
  const smokedGlass = new PBRMaterial(`M_gate_dead_glass_${serial++}`, scene);
  smokedGlass.albedoColor = Color3.FromHexString("#2f3735").toLinearSpace();
  smokedGlass.roughness = 0.3;
  smokedGlass.metallic = 0.06;
  smokedGlass.alpha = 0.45;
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
      tessellation: 12,
      closed: true,
    },
    scene,
  );
  globe.position.set(0, -0.26, 0);
  globe.material = smokedGlass;
  globe.parent = tmpLantern;
  const lanternMeshes: Mesh[] = [
    cyl(tmpLantern, "lan_ring", 0.04, 0.01, [0, -0.02, 0], iron, [Math.PI / 2, 0, 0], 8),
    cyl(tmpLantern, "lan_chimney", 0.065, 0.055, [0, -0.07, 0], iron, undefined, 10),
    cyl(tmpLantern, "lan_hood", 0.135, 0.028, [0, -0.105, 0], iron, undefined, 12),
    globe,
    cyl(tmpLantern, "lan_fount", 0.14, 0.06, [0, -0.295, 0], iron, undefined, 12),
    tube(
      tmpLantern,
      "lan_tube_l",
      [
        [-0.066, -0.28, 0],
        [-0.086, -0.185, 0],
        [-0.045, -0.1, 0],
      ],
      0.008,
      iron,
      6,
    ),
    tube(
      tmpLantern,
      "lan_tube_r",
      [
        [0.066, -0.28, 0],
        [0.086, -0.185, 0],
        [0.045, -0.1, 0],
      ],
      0.008,
      iron,
      6,
    ),
  ];
  mergeLocal(lanternMeshes, "gate_dead_lantern_merged", lanternPivot);
  tmpLantern.dispose();

  // Only 2 asymmetric, damp, tattered white funeral cloth rags tied unevenly to the rough overhead beam
  const swayStrips: { node: TransformNode; phase: number; amp: number }[] = [];
  const ragSpecs: [number, number, number, number, number, number][] = [
    [1.26, 2.52, 0.09, 0.62, 0.075, 0.7],
    [-1.12, 2.53, 0.09, 0.44, 0.058, 2.9],
  ];
  for (let i = 0; i < ragSpecs.length; i++) {
    const [sx, sy, sz, len, width, phase] = ragSpecs[i];
    const piv = new TransformNode(`gate_rag_piv_${serial++}`, scene);
    piv.parent = root;
    piv.position.set(sx, sy, sz);
    tatteredRag(piv, `gate_rag_${i}`, len, width, width * 0.45, dirtyCloth, phase);
    swayStrips.push({ node: piv, phase, amp: 0.05 + i * 0.02 });
  }

  // ---- B. Damp crumpled handwritten note pinned hastily by Vuthy & Yay Mey after the mourners fled
  const noticeMat = paintedMat(
    "funeral_notice",
    512,
    512,
    0.95,
    0.0,
    (ctx, w, h) => {
      const bg = ctx.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, "#91846c");
      bg.addColorStop(0.55, "#7d705a");
      bg.addColorStop(1, "#5e5340");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "rgba(40,33,24,0.16)";
      ctx.lineWidth = 1.5;
      for (let ly = 72; ly < h - 36; ly += 42) {
        ctx.beginPath();
        ctx.moveTo(28, ly);
        ctx.lineTo(w - 28, ly);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(38,27,16,0.38)";
      ctx.fillRect(0, 0, w, 58);
      ctx.fillRect(0, h - 84, w, 84);
      for (let i = 0; i < 42; i++) {
        ctx.fillStyle = i % 2 === 0 ? "rgba(32,22,14,0.2)" : "rgba(24,30,16,0.15)";
        ctx.beginPath();
        ctx.arc((i * 73) % w, (i * 97) % h, 10 + (i % 24), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = "rgba(26,16,9,0.36)";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      ctx.lineTo(w, h * 0.51);
      ctx.stroke();

      ctx.fillStyle = "#18120d";
      ctx.textAlign = "left";
      ctx.font = "bold 36px Georgia, serif";
      ctx.fillText("សូរ៉ា — Sora,", 40, 106);

      ctx.font = "italic 25px Georgia, serif";
      ctx.fillStyle = "#1f1710";
      ctx.fillText("Everyone fled when the lamps died.", 40, 166);
      ctx.fillText("We chained the gate from outside", 40, 208);
      ctx.fillText("so nothing follows us to the road.", 40, 250);

      ctx.fillStyle = "#4d140e";
      ctx.font = "italic bold 24px Georgia, serif";
      ctx.fillText("Lock uses Sok's three marks", 40, 316);
      ctx.fillText("at the roadside shops.", 40, 354);

      ctx.fillStyle = "#1d1610";
      ctx.font = "italic 26px Georgia, serif";
      ctx.textAlign = "right";
      ctx.fillText("— Vuthy & Yay Mey", w - 40, 434);
    },
    true,
  );
  noticeMat.bumpTexture = normalFromHeight("notice_n", 256, 3.0, (ctx, w, h) => {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 20; i++) {
      ctx.strokeStyle = i % 2 === 0 ? "#585858" : "#a8a8a8";
      ctx.lineWidth = 3 + (i % 4);
      ctx.beginPath();
      ctx.moveTo((i * 47) % w, (i * 29) % h);
      ctx.lineTo((i * 91 + 110) % w, (i * 63 + 80) % h);
      ctx.stroke();
    }
    ctx.strokeStyle = "#3e3e3e";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(0, h * 0.5);
    ctx.lineTo(w, h * 0.51);
    ctx.stroke();
  });
  noticeMat.bumpTexture.level = 0.78;

  // ---- C. Old, Humble, Sagging Rural Cambodian Split-Plank Double Farm Gate Leaves
  const buildLeaf = (side: -1 | 1): TransformNode => {
    // `side = +1` is the LEFT leaf (hinged at x=+1.84, extends toward x=0 in -X local).
    // `side = -1` is the RIGHT leaf (hinged at x=-1.84, extends toward x=0 in +X local).
    const leafPivot = new TransformNode(
      `gate_leaf_${side > 0 ? "left" : "right"}_${serial++}`,
      scene,
    );
    leafPivot.parent = root;
    leafPivot.position.set(side * 1.84, 0, 0);

    const dir = -side;
    const leafW = 1.8;
    // Decades-old wooden farm gates sag unevenly down toward the center meeting gap
    const sag = side > 0 ? 0.032 : -0.024;
    const tmp = new TransformNode(`gate_leaf_tmp_${serial++}`, scene);
    const meshes: Mesh[] = [];

    // Rough hewn hinge upright & sagging center meeting post (no caps, no decorative trim!)
    meshes.push(
      uvBox(
        tmp,
        "stile_hinge",
        [0.105, 1.76, 0.095],
        [dir * 0.055, 0.96, -0.015],
        hewnWood,
        undefined,
        0.9,
        [0.1, 0.05],
      ),
      uvBox(
        tmp,
        "stile_meet",
        [0.095, 1.72, 0.095],
        [dir * (leafW - 0.055), 0.92, -0.015],
        hewnWood,
        [0, 0, sag * 0.6],
        0.9,
        [0.42, 0.25],
      ),
      // Two weathered horizontal cross-ledges (bottom & upper-mid) nailed across the back of the boards
      uvBox(
        tmp,
        "ledge_low",
        [leafW - 0.05, 0.115, 0.068],
        [dir * (leafW * 0.5), 0.44 - Math.abs(sag) * 0.4, -0.032],
        hewnWood,
        [0, 0, sag],
        0.95,
        [0.1, 0.2],
        true,
      ),
      uvBox(
        tmp,
        "ledge_high",
        [leafW - 0.05, 0.12, 0.07],
        [dir * (leafW * 0.5), 1.44 - Math.abs(sag) * 0.4, -0.032],
        hewnWood,
        [0, 0, sag],
        0.95,
        [0.35, 0.5],
        true,
      ),
      // Rough diagonal timber brace nailed between the two ledges to keep the sagging leaf from collapsing
      uvBox(
        tmp,
        "diag_brace",
        [0.095, 1.76, 0.055],
        [dir * (leafW * 0.5), 0.94, -0.055],
        barkWood,
        [0, 0, -side * 0.98],
        0.9,
      ),
    );

    // Uneven rough-sawn rural vertical boards matching the exact mossy fence right beside the gate!
    // Deliberately weathered: varied widths, jagged uneven tops (1.58..1.88m), crooked lean, dark
    // irregular sightline gaps between boards, plus one broken/half-rotted board on each leaf!
    const boardSpecs: {
      w: number;
      h: number;
      gap: number;
      lean: number;
      zOff: number;
      broken?: boolean;
    }[] =
      side > 0
        ? [
            { w: 0.155, h: 1.82, gap: 0.03, lean: 0.012, zOff: 0.004 },
            { w: 0.14, h: 1.74, gap: 0.045, lean: -0.015, zOff: -0.005 },
            { w: 0.165, h: 1.86, gap: 0.035, lean: 0.008, zOff: 0.006 },
            { w: 0.145, h: 1.71, gap: 0.055, lean: -0.022, zOff: -0.003 },
            { w: 0.155, h: 1.79, gap: 0.04, lean: 0.014, zOff: 0.005 },
            { w: 0.135, h: 1.65, gap: 0.05, lean: -0.01, zOff: -0.006 },
            { w: 0.16, h: 1.76, gap: 0.04, lean: 0.018, zOff: 0.003 },
            { w: 0.145, h: 1.68, gap: 0.038, lean: -0.016, zOff: -0.004 },
            { w: 0.14, h: 1.72, gap: 0.02, lean: 0.01, zOff: 0.002 },
          ]
        : [
            { w: 0.15, h: 1.78, gap: 0.035, lean: -0.014, zOff: 0.003 },
            { w: 0.145, h: 1.69, gap: 0.048, lean: 0.016, zOff: -0.005 },
            { w: 0.16, h: 1.84, gap: 0.042, lean: -0.009, zOff: 0.005 },
            // Half-rotted/snapped board creating an ominous dark jagged peek-gap into the compound
            { w: 0.14, h: 0.96, gap: 0.06, lean: 0.038, zOff: 0.008, broken: true },
            { w: 0.155, h: 1.75, gap: 0.045, lean: -0.02, zOff: -0.004 },
            { w: 0.14, h: 1.63, gap: 0.052, lean: 0.014, zOff: 0.006 },
            // Loose warped plank tilted crookedly off its top nail
            { w: 0.15, h: 1.72, gap: 0.042, lean: -0.065, zOff: 0.014 },
            { w: 0.155, h: 1.77, gap: 0.036, lean: 0.011, zOff: -0.003 },
            { w: 0.135, h: 1.66, gap: 0.02, lean: -0.012, zOff: 0.004 },
          ];

    let cursor = 0.09;
    for (let i = 0; i < boardSpecs.length; i++) {
      const b = boardSpecs[i];
      if (cursor + b.w > leafW - 0.06) break;
      const bx = dir * (cursor + b.w * 0.5);
      const yBase = 0.12 + ((i * 19 + (side > 0 ? 3 : 7)) % 5) * 0.014 - (cursor / leafW) * 0.04;
      const mat = i % 3 === 1 ? rottedPlank : fenceWood;
      const tiltX = (((i * 23 + side * 7) % 5) - 2) * 0.008;
      meshes.push(
        uvBox(
          tmp,
          `board_${i}`,
          [b.w, b.h, 0.03],
          [bx, yBase + b.h * 0.5, 0.015 + b.zOff],
          mat,
          [tiltX, 0, b.lean + sag * 0.45],
          0.9,
          [(i * 0.31) % 1, (i * 0.17 + (side > 0 ? 0.12 : 0.58)) % 1],
        ),
      );
      // Rusted nail heads securing each rough plank to the lower & upper ledges
      for (const ny of [0.44, 1.44]) {
        if (b.broken && ny > 0.9) continue;
        meshes.push(
          cyl(
            tmp,
            `nail_${i}_${ny}`,
            0.016,
            0.018,
            [bx, ny - (cursor / leafW) * 0.03, 0.032 + b.zOff],
            iron,
            [Math.PI / 2, 0, 0],
            6,
          ),
        );
      }
      cursor += b.w + b.gap;
    }

    // Crude old hand-forged rusted strap hinges + lashed rope patch on the sagging upper hinge
    for (const hy of [0.46, 1.48]) {
      meshes.push(
        uvBox(
          tmp,
          "strap_hinge",
          [0.68, 0.062, 0.018],
          [dir * 0.34, hy, 0.042],
          iron,
          [0, 0, sag * 0.5],
          0.45,
        ),
        cyl(tmp, "hinge_eye", 0.06, 0.075, [dir * 0.01, hy, 0.035], iron, undefined, 10),
      );
      for (let b = 0; b < 3; b++) {
        meshes.push(
          cyl(
            tmp,
            `hinge_bolt_${b}`,
            0.02,
            0.036,
            [dir * (0.14 + b * 0.21), hy, 0.048],
            iron,
            [Math.PI / 2, 0, 0],
            6,
          ),
        );
      }
    }
    // Makeshift rope lashing patching the worn upper hinge joint on the right leaf
    if (side === -1) {
      meshes.push(
        cyl(
          tmp,
          "hinge_rope_patch",
          0.16,
          0.08,
          [dir * 0.06, 1.56, 0.01],
          ropeMat,
          [0.15, 0, 0.2],
          10,
        ),
      );
    }

    // Crude rusted iron mending plate nailed across the weathered center meeting edge
    meshes.push(
      uvBox(
        tmp,
        "center_mend_plate",
        [0.18, 0.09, 0.02],
        [dir * (leafW - 0.1), 1.42, 0.04],
        iron,
        [0, 0, sag + 0.04],
        0.35,
      ),
    );

    // Pin Vuthy & Yay Mey's damp crumpled handwritten note crookedly to a plank on the left leaf
    if (side === 1) {
      meshes.push(
        box(
          tmp,
          "gate_notice_board",
          [0.36, 0.44, 0.008],
          [dir * 1.02, 1.32, 0.046],
          noticeMat,
          [0.02, -0.02, -0.065],
        ),
        cyl(
          tmp,
          "gate_notice_nail",
          0.018,
          0.032,
          [dir * 1.04, 1.51, 0.052],
          iron,
          [Math.PI / 2, 0, 0],
          8,
        ),
      );
    }

    mergeLocal(meshes, `gate_leaf_${side > 0 ? "left" : "right"}_merged`, leafPivot);
    tmp.dispose();
    return leafPivot;
  };

  const leftLeaf = buildLeaf(1);
  const rightLeaf = buildLeaf(-1);

  // ---- D. Heavy Rusted Chain Wrapped Frantically Around the Meeting Stiles & Antique 3-Dial Padlock
  const lockGroup = new TransformNode(`gate_lock_group_${serial++}`, scene);
  lockGroup.parent = root;
  const tmpLock = new TransformNode(`gate_lock_tmp_${serial++}`, scene);
  const lockMeshes: Mesh[] = [];

  for (const hx of [-0.15, 0.15]) {
    lockMeshes.push(
      uvBox(
        tmpLock,
        "hasp_plate",
        [0.11, 0.16, 0.018],
        [hx, 1.15, 0.055],
        iron,
        [0, 0, hx > 0 ? -0.04 : 0.03],
        0.35,
      ),
      tube(
        tmpLock,
        "hasp_staple",
        [
          [hx - 0.022, 1.18, 0.058],
          [hx - 0.022, 1.18, 0.11],
          [hx + 0.022, 1.18, 0.11],
          [hx + 0.022, 1.18, 0.058],
        ],
        0.01,
        iron,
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
        { diameter: 0.072, thickness: 0.015, tessellation: 12 },
        scene,
      );
      link.position.set(px, py, pz);
      link.scaling.set(0.66, 1.18, 0.88);
      link.rotation.set(
        i % 2 === 0 ? 0.18 : 0,
        i % 2 === 0 ? 0.1 : Math.PI / 2,
        Math.atan2(dy, dx),
      );
      link.material = iron;
      link.parent = tmpLock;
      lockMeshes.push(link);
    }
  };
  addChainArc(
    [
      [-0.26, 1.28, 0.05],
      [-0.14, 1.3, 0.1],
      [0.0, 1.26, 0.12],
      [0.14, 1.29, 0.1],
      [0.26, 1.26, 0.05],
    ],
    11,
  );
  addChainArc(
    [
      [-0.25, 1.02, 0.045],
      [-0.12, 1.12, 0.105],
      [0.0, 1.22, 0.125],
      [0.12, 1.13, 0.105],
      [0.25, 1.03, 0.045],
    ],
    12,
  );
  addChainArc(
    [
      [-0.11, 1.09, 0.105],
      [-0.14, 0.9, 0.095],
      [-0.12, 0.72, 0.088],
    ],
    7,
  );

  const lx = 0;
  const ly = 1.09;
  const lz = 0.145;
  lockMeshes.push(
    tube(
      tmpLock,
      "padlock_shackle",
      [
        [lx - 0.05, ly + 0.082, lz],
        [lx - 0.05, ly + 0.17, lz],
        [lx - 0.03, ly + 0.21, lz],
        [lx, ly + 0.224, lz],
        [lx + 0.03, ly + 0.21, lz],
        [lx + 0.05, ly + 0.17, lz],
        [lx + 0.05, ly + 0.082, lz],
      ],
      0.014,
      iron,
      10,
    ),
    box(tmpLock, "padlock_body", [0.165, 0.195, 0.07], [lx, ly - 0.01, lz], brass),
    box(tmpLock, "padlock_cap_top", [0.18, 0.024, 0.082], [lx, ly + 0.088, lz], brass),
    box(tmpLock, "padlock_cap_bot", [0.18, 0.024, 0.082], [lx, ly - 0.106, lz], brass),
    box(tmpLock, "padlock_slot", [0.124, 0.128, 0.018], [lx, ly - 0.01, lz + 0.032], iron),
    box(tmpLock, "padlock_ptr_l", [0.015, 0.013, 0.012], [lx - 0.072, ly - 0.01, lz + 0.037], iron),
    box(tmpLock, "padlock_ptr_r", [0.015, 0.013, 0.012], [lx + 0.072, ly - 0.01, lz + 0.037], iron),
  );
  const dialTex = paintedMat("padlock_wheel", 128, 128, 0.46, 0.74, (ctx, w, h) => {
    ctx.fillStyle = "#7a5f2f";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "rgba(20,12,6,0.5)";
    for (let d = 0; d < 10; d++) {
      ctx.fillRect(d * (w / 10), 0, 2, h);
    }
    ctx.fillStyle = "#160e07";
    ctx.font = "bold 20px Georgia, serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let d = 0; d < 10; d++) {
      ctx.fillText(String(d), (d + 0.5) * (w / 10), h / 2);
    }
  });
  for (let i = 0; i < 3; i++) {
    const wy = ly + 0.033 - i * 0.042;
    lockMeshes.push(
      cyl(
        tmpLock,
        `padlock_wheel_${i}`,
        0.044,
        0.102,
        [lx, wy, lz + 0.035],
        dialTex,
        [0, 0, Math.PI / 2],
        16,
      ),
    );
  }
  mergeLocal(lockMeshes, "gate_lock_merged", lockGroup);
  tmpLock.dispose();

  const pickup = box(root, "gate_lock_pickup", [3.5, 2.0, 0.55], [0, 1.15, 0.14], hewnWood);
  pickup.visibility = 0;

  return { leftLeaf, rightLeaf, lockGroup, pickup, swayStrips, lanternPivot };
}
