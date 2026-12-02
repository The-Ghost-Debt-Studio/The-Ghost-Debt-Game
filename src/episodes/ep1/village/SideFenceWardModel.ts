import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateRibbon } from "@babylonjs/core/Meshes/Builders/ribbonBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";

export interface SideFenceWardRig {
  swayNodes: { node: TransformNode; phase: number; amp: number }[];
}

/**
 * Builds an aged, photorealistic 1932 rural Cambodian folk-horror warded fence breach:
 * - Reuses the village GLB's real scanned Poly Haven PBR materials (`M_fs_fence_wood`,
 *   `M_wet_old_planks`, `M_rk_hewn`, `M_rk_bark`, `M_ep1_house_iron.001`, `M_fu_rag_cloth`,
 *   `M_well_moss`) with metric world-scaled box UVs so the patch boards blend seamlessly
 *   with the mossy fence behind them
 * - Three mismatched, crooked, rain-rotted patch planks nailed hastily across the loose gap
 *   with half-pulled bent rusted iron spikes, splinters, and a rusted mending strap
 * - Gnarled bundle of dried thorny twigs (`បន្លា` — traditional rural Khmer ward against
 *   Krasue/Preay) lashed under multi-strand twisted dried-crimson sacred cord (`អំបោះក្រហម`)
 *   that physically loops and wraps around the plank ends and center ritual knot
 * - Detailed aged Khmer Yantra protective cloth (`កន្សែងយ័ន្ត`) sculpted as a pleated,
 *   frayed hanging ribbon with authentic Khmer Yantra geometry & script, paired with a
 *   tarnished rolled brass Takrut amulet tube and 3 burnt-out ritual incense stubs in beeswax
 */
export function buildSideFenceWard(
  scene: Scene,
  root: TransformNode,
  textures: DynamicTexture[],
): SideFenceWardRig {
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
        const clone = found.clone(`M_ward_${name}`);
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
    const fb = new PBRMaterial(`M_ward_fb_${name}`, scene);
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
    doubleSided = false,
    ribbonFlipV = false,
  ): PBRMaterial => {
    const tex = new DynamicTexture(`T_ward_${name}`, { width: sizeW, height: sizeH }, scene, true);
    const ctx = tex.getContext() as unknown as CanvasRenderingContext2D;
    draw(ctx, sizeW, sizeH);
    tex.update(true);
    if (ribbonFlipV) {
      tex.vScale = -1;
      tex.vOffset = 1;
    }
    textures.push(tex);
    const m = new PBRMaterial(`M_ward_${name}`, scene);
    m.albedoTexture = tex;
    m.albedoColor = Color3.White();
    m.roughness = roughness;
    m.metallic = metallic;
    m.maxSimultaneousLights = 8;
    if (doubleSided) m.backFaceCulling = false;
    return m;
  };

  const normalFromHeight = (
    name: string,
    size: number,
    strength: number,
    drawHeight: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  ): DynamicTexture => {
    const src = new DynamicTexture(`T_ward_h_${name}`, { width: size, height: size }, scene, false);
    const sctx = src.getContext() as unknown as CanvasRenderingContext2D;
    drawHeight(sctx, size, size);
    const img = sctx.getImageData(0, 0, size, size).data;
    src.dispose();

    const norm = new DynamicTexture(`T_ward_n_${name}`, { width: size, height: size }, scene, true);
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
    tessellation = 10,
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
    radius: number | ((i: number, dist: number) => number),
    mat: PBRMaterial,
    tessellation = 8,
  ): Mesh => {
    const path = pts.map(([x, y, z]) => new Vector3(x, y, z));
    const m = CreateTube(
      `${name}_${serial++}`,
      typeof radius === "function"
        ? { path, radiusFunction: radius, tessellation, cap: 3 }
        : { path, radius, tessellation, cap: 3 },
      scene,
    );
    m.material = mat;
    m.parent = parent;
    return m;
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

  // ---- Real scanned Poly Haven PBR materials matching the weathered mossy fence
  const fenceWood = findScenePbr(
    "fence",
    ["M_fs_fence_wood", "M_wet_old_planks", "M_rk_boards"],
    "#2b231a",
    0.92,
  );
  const rottedPlank = findScenePbr(
    "rotted",
    ["M_wet_old_planks", "M_rk_boards", "M_worn_wood"],
    "#231a13",
    0.94,
    0,
    { tintHex: "#8c8476", roughnessMin: 0.92 },
  );
  const hewnWood = findScenePbr(
    "hewn",
    ["M_rk_hewn", "M_fu_post_wood", "M_worn_wood"],
    "#2e2218",
    0.91,
  );
  const barkWood = findScenePbr("bark", ["M_rk_bark", "M_well_bark"], "#261e16", 0.95);
  const iron = findScenePbr(
    "iron",
    ["M_ep1_house_iron.001", "M_vroad_shop_iron"],
    "#221d1a",
    0.66,
    0.72,
  );
  const dirtyCloth = findScenePbr(
    "rag",
    ["M_fu_rag_cloth", "M_funeral_linen", "M_rv_rag_white"],
    "#aba394",
    0.96,
    0,
    { doubleSided: true, tintHex: "#a89f90", roughnessMin: 0.95 },
  );
  const vineMat = findScenePbr("vine", ["M_well_moss", "M_rk_bark"], "#1c2415", 0.95);

  // Twisted, damp, dried-blood crimson sacred cotton cord (normal-mapped, matte fiber!)
  const crimsonCord = paintedMat("crimson_cord", 256, 256, 0.94, 0.0, (ctx, w, h) => {
    ctx.fillStyle = "#56130f";
    ctx.fillRect(0, 0, w, h);
    // Diagonal twisted cotton yarn strands + damp dark grime variation
    for (let i = -h; i < w + h; i += 9) {
      ctx.strokeStyle = "rgba(22,4,3,0.68)";
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h, h);
      ctx.stroke();

      ctx.strokeStyle = "rgba(132,38,28,0.42)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(i + 4, 0);
      ctx.lineTo(i + 4 + h, h);
      ctx.stroke();
    }
    for (let i = 0; i < 160; i++) {
      ctx.fillStyle = i % 2 === 0 ? "rgba(18,12,8,0.32)" : "rgba(116,44,32,0.18)";
      ctx.fillRect((i * 41) % w, (i * 67) % h, 5 + (i % 9), 3 + (i % 7));
    }
  });
  crimsonCord.bumpTexture = normalFromHeight("crimson_cord_n", 128, 3.8, (ctx, w, h) => {
    ctx.fillStyle = "#707070";
    ctx.fillRect(0, 0, w, h);
    for (let i = -h; i < w + h; i += 8) {
      ctx.strokeStyle = "#d8d8d8";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + h, h);
      ctx.stroke();
      ctx.strokeStyle = "#242424";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(i + 4, 0);
      ctx.lineTo(i + 4 + h, h);
      ctx.stroke();
    }
  });
  crimsonCord.bumpTexture.level = 0.85;

  // Authentic aged Khmer Yantra protective cloth (`កន្សែងយ័ន្ត`) — yellowed, rain-stained, soot-marked linen
  const yantraMat = paintedMat(
    "khmer_yantra_cloth",
    512,
    512,
    0.96,
    0.0,
    (ctx, w, h) => {
      // Orientation for CreateRibbon (u: 0..1 across width, v: 0..1 down length)
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#a99a7b");
      bg.addColorStop(0.55, "#928365");
      bg.addColorStop(1, "#695d46");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // Subtle hand-loomed coarse cotton weave
      ctx.strokeStyle = "rgba(42,34,22,0.12)";
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 6) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let y = 0; y < h; y += 6) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Monsoon water blotches, soot smudges, and damp dark rot along top knot & torn bottom hem
      const topStain = ctx.createLinearGradient(0, 0, 0, 76);
      topStain.addColorStop(0, "rgba(38,14,10,0.62)");
      topStain.addColorStop(1, "rgba(38,14,10,0)");
      ctx.fillStyle = topStain;
      ctx.fillRect(0, 0, w, 76);
      const botStain = ctx.createLinearGradient(0, h - 100, 0, h);
      botStain.addColorStop(0, "rgba(28,24,14,0)");
      botStain.addColorStop(1, "rgba(22,20,12,0.78)");
      ctx.fillStyle = botStain;
      ctx.fillRect(0, h - 100, w, 100);
      for (let i = 0; i < 36; i++) {
        ctx.fillStyle = i % 3 === 0 ? "rgba(62,18,12,0.14)" : "rgba(34,26,16,0.18)";
        ctx.beginPath();
        ctx.arc((i * 83 + 29) % w, (i * 107 + 41) % h, 14 + (i % 34), 0, Math.PI * 2);
        ctx.fill();
      }

      // Traditional double cinnabar-red protective border
      ctx.strokeStyle = "rgba(104,22,16,0.82)";
      ctx.lineWidth = 7;
      ctx.strokeRect(24, 28, w - 48, h - 68);
      ctx.lineWidth = 3;
      ctx.strokeRect(38, 42, w - 76, h - 96);

      // Top sacred Unalom (`ឧណ្ណាលោម`) protective spire
      ctx.strokeStyle = "rgba(92,19,14,0.86)";
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(w / 2, 128);
      ctx.bezierCurveTo(w / 2 - 22, 114, w / 2 + 22, 98, w / 2 - 14, 86);
      ctx.bezierCurveTo(w / 2 + 14, 76, w / 2 - 8, 66, w / 2, 54);
      ctx.stroke();

      // Corner sacred protective spirals
      for (const [cx, cy] of [
        [68, 76],
        [w - 68, 76],
        [68, h - 90],
        [w - 68, h - 90],
      ]) {
        ctx.beginPath();
        ctx.arc(cx, cy, 13, 0, Math.PI * 2);
        ctx.stroke();
        ctx.fillStyle = "rgba(92,19,14,0.72)";
        ctx.beginPath();
        ctx.arc(cx, cy, 4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Central sacred octagonal protective mandala (`តារាងយ័ន្ត`)
      const my = h * 0.45;
      const rOuter = 112;
      const rInner = 74;
      ctx.strokeStyle = "rgba(96,20,15,0.82)";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(w / 2, my, rOuter, 0, Math.PI * 2);
      ctx.stroke();
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(w / 2, my, rInner, 0, Math.PI * 2);
      ctx.stroke();

      // 8-point sacred lotus diamond star inside the circle
      for (let rot = 0; rot < 2; rot++) {
        ctx.beginPath();
        for (let k = 0; k < 4; k++) {
          const ang = (k * Math.PI) / 2 + (rot * Math.PI) / 4;
          const px = w / 2 + Math.cos(ang) * rOuter;
          const py = my + Math.sin(ang) * rOuter;
          if (k === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
        ctx.stroke();
      }

      // Traditional 3×3 Yantra grid inside the inner ring
      const gx = w / 2 - 48;
      const gy = my - 48;
      const gs = 96;
      ctx.strokeStyle = "rgba(32,20,14,0.78)";
      ctx.lineWidth = 2.5;
      ctx.strokeRect(gx, gy, gs, gs);
      for (let i = 1; i <= 2; i++) {
        ctx.beginPath();
        ctx.moveTo(gx + (gs / 3) * i, gy);
        ctx.lineTo(gx + (gs / 3) * i, gy + gs);
        ctx.moveTo(gx, gy + (gs / 3) * i);
        ctx.lineTo(gx + gs, gy + (gs / 3) * i);
        ctx.stroke();
      }

      // Authentic Khmer protective script in faded soot-black & cinnabar ink
      ctx.fillStyle = "rgba(34,20,14,0.84)";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      const gridChars = ["ន", "មោ", "ពុ", "ទ្ធា", "យ", "ស", "ត", "ប", "ជ"];
      ctx.font = "bold 21px Georgia, serif";
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 3; c++) {
          ctx.fillText(gridChars[r * 3 + c], gx + (c + 0.5) * (gs / 3), gy + (r + 0.5) * (gs / 3));
        }
      }

      ctx.fillStyle = "rgba(96,20,14,0.86)";
      ctx.font = "bold 42px Georgia, serif";
      ctx.fillText("យ័ន្ត", w / 2, h * 0.76);
      ctx.fillStyle = "rgba(34,22,15,0.74)";
      ctx.font = "bold 24px Georgia, serif";
      ctx.fillText("ន មោ ពុ ទ្ធា យ", w / 2, h * 0.855);

      // Rain drips smearing ink softly downward
      for (let i = 0; i < 12; i++) {
        const rx = 44 + i * 38;
        const rg = ctx.createLinearGradient(rx, 60, rx, h);
        rg.addColorStop(0, "rgba(74,20,14,0.2)");
        rg.addColorStop(1, "rgba(24,18,12,0.06)");
        ctx.fillStyle = rg;
        ctx.fillRect(rx, 60, 4 + (i % 5), h - 60);
      }
    },
    true,
    true,
  );
  yantraMat.bumpTexture = normalFromHeight("yantra_cloth_n", 256, 2.8, (ctx, w, h) => {
    ctx.fillStyle = "#808080";
    ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 4) {
      ctx.fillStyle = y % 8 === 0 ? "#666666" : "#969696";
      ctx.fillRect(0, y, w, 2);
    }
    for (let x = 0; x < w; x += 4) {
      ctx.fillStyle = x % 8 === 0 ? "rgba(96,96,96,0.5)" : "rgba(154,154,154,0.5)";
      ctx.fillRect(x, 0, 2, h);
    }
    for (let i = 0; i < 10; i++) {
      ctx.strokeStyle = i % 2 === 0 ? "#4e4e4e" : "#aeaeae";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.moveTo((i * 53) % w, 0);
      ctx.lineTo((i * 71 + 40) % w, h);
      ctx.stroke();
    }
  });
  yantraMat.bumpTexture.level = 0.72;

  // Tarnished rolled brass/lead Takrut amulet cylinder (`តាក្រុដ`)
  const takrutBrass = paintedMat("takrut_brass", 128, 128, 0.5, 0.76, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, "#4a391c");
    g.addColorStop(0.5, "#745b2f");
    g.addColorStop(1, "#3b2c15");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      ctx.fillStyle = i % 4 === 0 ? "rgba(48,80,60,0.42)" : "rgba(22,14,8,0.34)";
      ctx.fillRect((i * 29) % w, (i * 37) % h, 4 + (i % 8), 2 + (i % 5));
    }
  });

  // Old beeswax lump & charred bamboo incense stubs
  const waxMat = new PBRMaterial(`M_ward_beeswax_${serial++}`, scene);
  waxMat.albedoColor = Color3.FromHexString("#705c38").toLinearSpace();
  waxMat.roughness = 0.72;
  waxMat.metallic = 0.0;
  waxMat.maxSimultaneousLights = 8;

  const incenseAshMat = new PBRMaterial(`M_ward_incense_ash_${serial++}`, scene);
  incenseAshMat.albedoColor = Color3.FromHexString("#524d45").toLinearSpace();
  incenseAshMat.roughness = 0.98;
  incenseAshMat.maxSimultaneousLights = 8;

  const staticNode = new TransformNode(`side_ward_static_${serial++}`, scene);
  staticNode.parent = root;
  const tmp = new TransformNode(`side_ward_tmp_${serial++}`, scene);
  const meshes: Mesh[] = [];

  // ---- A. Three Mismatched, Weathered, Hastily Nailed Patch Planks Hugging the Real Mossy Fence
  // Positioned flush against the fence posts/rails (z = 0.14..0.185) so nothing floats out in thin air!
  const planks: {
    size: [number, number, number];
    pos: [number, number, number];
    rot: [number, number, number];
    mat: PBRMaterial;
    uvOff: [number, number];
    rotateGrain: boolean;
  }[] = [
    // Lower damp rotted cross-board (`M_wet_old_planks` grain is vertical -> rotate to horizontal)
    {
      size: [1.46, 0.19, 0.038],
      pos: [-0.03, 0.68, 0.155],
      rot: [0.02, -0.015, 0.034],
      mat: rottedPlank,
      uvOff: [0.14, 0.22],
      rotateGrain: true,
    },
    // Heavy middle breach plank — noticeably bowed & slightly pried loose at the right end!
    {
      size: [1.56, 0.23, 0.042],
      pos: [0.02, 1.07, 0.172],
      rot: [-0.025, 0.03, -0.018],
      mat: fenceWood,
      uvOff: [0.41, 0.09],
      rotateGrain: true,
    },
    // Upper crooked salvage board (`M_rk_hewn` grain runs horizontally along U -> keep unrotated)
    {
      size: [1.4, 0.185, 0.036],
      pos: [-0.05, 1.44, 0.158],
      rot: [0.018, -0.02, -0.042],
      mat: hewnWood,
      uvOff: [0.68, 0.37],
      rotateGrain: false,
    },
    // Vertical rough backing cleats wedged tightly behind the planks to anchor onto the fence
    {
      size: [0.095, 1.08, 0.055],
      pos: [-0.62, 1.06, 0.118],
      rot: [0, 0, -0.02],
      mat: hewnWood,
      uvOff: [0.22, 0.51],
      rotateGrain: true,
    },
    {
      size: [0.09, 1.02, 0.055],
      pos: [0.6, 1.05, 0.118],
      rot: [0, 0, 0.025],
      mat: rottedPlank,
      uvOff: [0.73, 0.15],
      rotateGrain: false,
    },
    // Jagged splintered wooden wedge / broken slat poking out of the middle pry gap
    {
      size: [0.34, 0.055, 0.022],
      pos: [0.46, 0.94, 0.154],
      rot: [0.04, 0.14, 0.24],
      mat: rottedPlank,
      uvOff: [0.05, 0.64],
      rotateGrain: true,
    },
  ];
  for (let i = 0; i < planks.length; i++) {
    const p = planks[i];
    meshes.push(
      uvBox(tmp, `ward_plank_${i}`, p.size, p.pos, p.mat, p.rot, 0.88, p.uvOff, p.rotateGrain),
    );
  }

  // Crude rusted iron mending strap nailed across the cracked upper-left corner of the top board
  meshes.push(
    uvBox(
      tmp,
      "ward_mend_strap",
      [0.24, 0.052, 0.012],
      [-0.58, 1.47, 0.182],
      iron,
      [0, 0, -0.06],
      0.35,
    ),
  );

  // Hand-forged square-head rusted spikes — some driven crookedly, two half-pulled & bent from prying!
  const nailSpecs: { pos: [number, number, number]; rot: [number, number, number]; len: number }[] =
    [
      { pos: [-0.63, 0.69, 0.175], rot: [Math.PI / 2, 0, 0.05], len: 0.036 },
      { pos: [0.58, 0.67, 0.175], rot: [Math.PI / 2, 0, -0.08], len: 0.04 },
      { pos: [-0.62, 1.09, 0.194], rot: [Math.PI / 2 + 0.12, 0, 0.04], len: 0.045 },
      // Half-pulled, visibly bent pry-loosened nail on the right edge of the middle board
      { pos: [0.61, 1.05, 0.206], rot: [Math.PI / 2 - 0.34, 0.28, -0.18], len: 0.072 },
      { pos: [0.55, 1.13, 0.2], rot: [Math.PI / 2 + 0.24, -0.22, 0.15], len: 0.062 },
      { pos: [-0.6, 1.47, 0.188], rot: [Math.PI / 2, 0, 0], len: 0.035 },
      { pos: [-0.5, 1.46, 0.188], rot: [Math.PI / 2, 0, 0], len: 0.035 },
      { pos: [0.56, 1.41, 0.178], rot: [Math.PI / 2 - 0.18, 0.1, 0], len: 0.046 },
    ];
  for (let i = 0; i < nailSpecs.length; i++) {
    const n = nailSpecs[i];
    meshes.push(
      cyl(tmp, `ward_nail_shaft_${i}`, 0.011, n.len, n.pos, iron, n.rot, 6),
      box(
        tmp,
        `ward_nail_head_${i}`,
        [0.022, 0.022, 0.008],
        [n.pos[0], n.pos[1], n.pos[2] + n.len * 0.42],
        iron,
        [n.rot[0] - Math.PI / 2, n.rot[1], 0.35],
      ),
    );
  }

  // ---- B. Dried Gnarled Thorny Twigs (`បន្លា` — Rural Khmer Folk Ward Against Krasue / Preay)
  const twigPaths: [number, number, number][][] = [
    [
      [-0.46, 0.84, 0.188],
      [-0.22, 0.99, 0.205],
      [0.04, 1.13, 0.202],
      [0.29, 1.24, 0.194],
      [0.52, 1.38, 0.185],
    ],
    [
      [-0.38, 1.34, 0.19],
      [-0.16, 1.2, 0.206],
      [0.05, 1.07, 0.204],
      [0.26, 0.92, 0.195],
      [0.44, 0.78, 0.182],
    ],
    [
      [-0.28, 0.79, 0.196],
      [-0.08, 0.98, 0.212],
      [0.14, 1.18, 0.208],
      [0.36, 1.33, 0.198],
    ],
    [
      [-0.31, 1.26, 0.198],
      [-0.1, 1.14, 0.214],
      [0.12, 1.0, 0.205],
      [0.34, 0.86, 0.19],
    ],
  ];
  for (let t = 0; t < twigPaths.length; t++) {
    const pts = twigPaths[t];
    meshes.push(
      tube(
        tmp,
        `ward_thorn_twig_${t}`,
        pts,
        (i) => 0.0095 - (i / Math.max(1, pts.length - 1)) * 0.0045,
        barkWood,
        6,
      ),
    );
    // Sharp protruding wild thorns sticking off each dried branch
    for (let k = 1; k < pts.length - 1; k++) {
      const [px, py, pz] = pts[k];
      const dir = (t + k) % 2 === 0 ? 1 : -1;
      meshes.push(
        tube(
          tmp,
          `ward_thorn_spike_${t}_${k}`,
          [
            [px, py, pz],
            [px + dir * 0.032, py + 0.034, pz + 0.022],
          ],
          (i) => (i === 0 ? 0.0045 : 0.0012),
          barkWood,
          5,
        ),
      );
    }
  }

  // ---- C. Multi-Strand Twisted Crimson Sacred Ward Cord (`អំបោះក្រហម`) Wrapped Tightly Around Planks
  // Wrapped end-collars physically loop behind the boards so NO cord ever terminates floating in mid-air!
  const addEndWrap = (xBase: number, yCenter: number, turns: number) => {
    for (let t = 0; t < turns; t++) {
      const ox = xBase + (t - (turns - 1) * 0.5) * 0.017;
      meshes.push(
        tube(
          tmp,
          `ward_end_wrap_${t}`,
          [
            [ox, yCenter - 0.11, 0.095],
            [ox, yCenter - 0.125, 0.185],
            [ox + 0.004, yCenter, 0.206],
            [ox, yCenter + 0.125, 0.185],
            [ox, yCenter + 0.11, 0.095],
          ],
          0.0072,
          crimsonCord,
          7,
        ),
      );
    }
  };
  addEndWrap(-0.58, 1.44, 3);
  addEndWrap(0.55, 1.41, 3);
  addEndWrap(-0.6, 0.7, 3);
  addEndWrap(0.57, 0.68, 3);

  // Overlapping multi-strand diagonal ward cords with organic sag & irregular tension
  const cordStrands: { pts: [number, number, number][]; rad: number }[] = [
    // Diagonal 1 (bottom-left -> top-right): 3 bundled twisted strands
    {
      pts: [
        [-0.6, 0.72, 0.195],
        [-0.31, 0.89, 0.205],
        [-0.01, 1.09, 0.222],
        [0.27, 1.24, 0.208],
        [0.55, 1.41, 0.195],
      ],
      rad: 0.0078,
    },
    {
      pts: [
        [-0.58, 0.68, 0.196],
        [-0.28, 0.85, 0.208],
        [0.01, 1.07, 0.226],
        [0.3, 1.21, 0.206],
        [0.57, 1.38, 0.192],
      ],
      rad: 0.0062,
    },
    {
      pts: [
        [-0.61, 0.75, 0.192],
        [-0.32, 0.93, 0.203],
        [-0.03, 1.11, 0.219],
        [0.25, 1.27, 0.204],
        [0.54, 1.44, 0.191],
      ],
      rad: 0.0054,
    },
    // Diagonal 2 (top-left -> bottom-right): 3 bundled twisted strands
    {
      pts: [
        [-0.58, 1.44, 0.196],
        [-0.3, 1.27, 0.208],
        [-0.01, 1.09, 0.228],
        [0.29, 0.89, 0.207],
        [0.57, 0.68, 0.194],
      ],
      rad: 0.0078,
    },
    {
      pts: [
        [-0.56, 1.41, 0.194],
        [-0.27, 1.23, 0.21],
        [0.01, 1.06, 0.23],
        [0.31, 0.86, 0.205],
        [0.59, 0.66, 0.192],
      ],
      rad: 0.0062,
    },
    {
      pts: [
        [-0.6, 1.47, 0.191],
        [-0.32, 1.3, 0.205],
        [-0.03, 1.12, 0.224],
        [0.26, 0.93, 0.203],
        [0.55, 0.71, 0.192],
      ],
      rad: 0.0054,
    },
    // Horizontal secondary ward line binding across the middle plank & knot
    {
      pts: [
        [-0.66, 1.08, 0.155],
        [-0.56, 1.08, 0.206],
        [-0.26, 1.06, 0.214],
        [0.0, 1.08, 0.229],
        [0.28, 1.05, 0.212],
        [0.58, 1.07, 0.206],
        [0.68, 1.07, 0.155],
      ],
      rad: 0.0068,
    },
  ];
  for (let i = 0; i < cordStrands.length; i++) {
    meshes.push(
      tube(tmp, `ward_cord_strand_${i}`, cordStrands[i].pts, cordStrands[i].rad, crimsonCord, 7),
    );
  }

  // Tight sculpted multi-turn central ritual knot binding the crossed cords & thorny twigs
  for (let k = 0; k < 4; k++) {
    const off = (k - 1.5) * 0.014;
    meshes.push(
      tube(
        tmp,
        `ward_center_knot_${k}`,
        [
          [-0.05 + off * 0.4, 1.12 + off * 0.5, 0.198],
          [off, 1.145 - Math.abs(off) * 0.2, 0.242],
          [0.055 + off * 0.3, 1.09 + off * 0.4, 0.236],
          [0.01 + off * 0.2, 1.035, 0.242],
          [-0.052 + off * 0.3, 1.065, 0.228],
          [-0.05 + off * 0.4, 1.12 + off * 0.5, 0.198],
        ],
        0.0085,
        crimsonCord,
        7,
      ),
    );
  }

  // Tarnished rolled brass Takrut amulet tube (`តាក្រុដ`) threaded onto the crimson cord just beneath the knot
  meshes.push(
    cyl(
      tmp,
      "ward_takrut_tube",
      0.022,
      0.095,
      [0.005, 1.035, 0.234],
      takrutBrass,
      [0.08, 0.12, Math.PI / 2 - 0.12],
      12,
    ),
    tube(
      tmp,
      "ward_takrut_cord",
      [
        [-0.045, 1.06, 0.232],
        [-0.052, 1.035, 0.236],
        [0.058, 1.028, 0.236],
        [0.048, 1.058, 0.23],
      ],
      0.0045,
      crimsonCord,
      6,
    ),
  );

  // ---- D. Three Burnt-Out Ritual Incense Stubs (`ធូប`) Jammed in Old Beeswax on the Lower Plank
  const wax = CreateSphere(`ward_wax_clump_${serial++}`, { diameter: 0.055, segments: 8 }, scene);
  wax.position.set(-0.34, 0.77, 0.174);
  wax.scaling.set(1.2, 0.65, 0.85);
  wax.material = waxMat;
  wax.parent = tmp;
  meshes.push(wax);
  const stubAngles: [number, number, number][] = [
    [-0.02, 0.08, 0.18],
    [0.0, 0.12, -0.04],
    [0.022, 0.075, -0.22],
  ];
  for (let i = 0; i < stubAngles.length; i++) {
    const [dx, len, rz] = stubAngles[i];
    meshes.push(
      cyl(
        tmp,
        `ward_incense_stub_${i}`,
        0.005,
        len,
        [-0.34 + dx, 0.77 + len * 0.45, 0.182],
        incenseAshMat,
        [0.24, 0, rz],
        6,
      ),
    );
  }

  // Creeping dark damp jungle moss/vine curling across the lower-left plank edge
  meshes.push(
    tube(
      tmp,
      "ward_lower_vine",
      [
        [-0.72, 0.28, 0.145],
        [-0.68, 0.56, 0.178],
        [-0.56, 0.79, 0.185],
        [-0.44, 0.72, 0.176],
      ],
      0.012,
      vineMat,
      6,
    ),
  );

  mergeLocal(meshes, "side_ward_static_merged", staticNode);
  tmp.dispose();

  // ---- E. Swaying Organic Elements: Aged Khmer Yantra Cloth (`កន្សែងយ័ន្ត`), Frayed Cord Tails & Rag
  const swayNodes: { node: TransformNode; phase: number; amp: number }[] = [];

  // Pleated, rain-heavy, frayed Khmer Yantra cloth hanging right beneath the central knot & Takrut
  const yantraPivot = new TransformNode(`ward_yantra_pivot_${serial++}`, scene);
  yantraPivot.parent = root;
  yantraPivot.position.set(0.01, 1.03, 0.232);
  const buildClothRibbon = (
    parent: TransformNode,
    name: string,
    len: number,
    topW: number,
    botW: number,
    mat: PBRMaterial,
    seed: number,
    frayDepth = 0.026,
  ): Mesh => {
    const rows = 10;
    const cols = 6;
    const pathArray: Vector3[][] = [];
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const w = topW + (botW - topW) * v;
      const y = -v * len;
      const bowZ = Math.sin(v * Math.PI * 1.15 + seed) * 0.014 * v + v * v * 0.016;
      const driftX = Math.sin(v * Math.PI * 1.4 + seed) * 0.012 * v;
      const row: Vector3[] = [];
      for (let c = 0; c <= cols; c++) {
        // Screen-left is +X when facing -Z from the road, so sweep +0.5 -> -0.5 for upright un-mirrored script
        const u = 0.5 - c / cols;
        const pleat = Math.cos(u * Math.PI * 3.0 + seed) * 0.0085 * (0.25 + v * 0.85);
        const jag =
          v > 0.86 ? -Math.abs(Math.sin(c * 2.7 + seed)) * frayDepth * ((v - 0.86) / 0.14) : 0;
        row.push(new Vector3(u * w + driftX, y + jag, bowZ + pleat));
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
  buildClothRibbon(yantraPivot, "ward_yantra_cloth", 0.34, 0.21, 0.24, yantraMat, 0.6, 0.028);
  swayNodes.push({ node: yantraPivot, phase: 0.4, amp: 0.045 });

  // Two uneven limp knotted crimson cord tails dangling beside the Yantra cloth
  const tailsPivot = new TransformNode(`ward_tails_pivot_${serial++}`, scene);
  tailsPivot.parent = root;
  tailsPivot.position.set(0.01, 1.04, 0.238);
  const tailTmp = new TransformNode(`ward_tails_tmp_${serial++}`, scene);
  const tailMeshes: Mesh[] = [
    tube(
      tailTmp,
      "ward_cord_tail_l",
      [
        [-0.035, 0, 0],
        [-0.068, -0.09, 0.012],
        [-0.095, -0.2, 0.004],
        [-0.082, -0.31, 0.01],
      ],
      0.006,
      crimsonCord,
      6,
    ),
    tube(
      tailTmp,
      "ward_cord_tail_r",
      [
        [0.038, -0.005, 0],
        [0.072, -0.08, 0.014],
        [0.092, -0.17, 0.008],
        [0.105, -0.24, 0.002],
      ],
      0.0055,
      crimsonCord,
      6,
    ),
  ];
  mergeLocal(tailMeshes, "ward_cord_tails_merged", tailsPivot);
  tailTmp.dispose();
  swayNodes.push({ node: tailsPivot, phase: 1.7, amp: 0.065 });

  // One tattered rain-stained white funeral cloth wisp knotted loosely on the upper-right corner wrap
  const ragPivot = new TransformNode(`ward_corner_rag_pivot_${serial++}`, scene);
  ragPivot.parent = root;
  ragPivot.position.set(0.56, 1.42, 0.205);
  buildClothRibbon(ragPivot, "ward_corner_rag", 0.26, 0.055, 0.026, dirtyCloth, 2.3, 0.038);
  swayNodes.push({ node: ragPivot, phase: 2.8, amp: 0.075 });

  // Invisible interaction raycast volume centered on the warded planks
  const pickup = box(root, "side_fence_pickup", [1.65, 1.85, 0.52], [0, 1.12, 0.22], hewnWood);
  pickup.visibility = 0;

  return { swayNodes };
}
