import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import type { Scene } from "@babylonjs/core/scene";
import { seeded } from "./drawings";

export interface BookMaterialSet {
  leather: PBRMaterial;
  brass: PBRMaterial;
  edges: PBRMaterial;
  underLeaf: PBRMaterial;
  linen: PBRMaterial;
  ribbon: PBRMaterial;
  spineCloth: PBRMaterial;
}

/** Tactile close-range PBR surfaces for Sora's 1932 hand-bound field sketchbook. */
export function bookMaterials(scene: Scene): BookMaterialSet {
  const material = (name: string, colour: string, roughness: number, metallic = 0) => {
    const m = new PBRMaterial(`M_sketchbook_${name}`, scene);
    m.albedoColor = Color3.FromHexString(colour);
    m.metallic = metallic;
    m.roughness = roughness;
    m.maxSimultaneousLights = 4;
    return m;
  };

  // 1. Aged hand-bound chestnut leather with multi-scale pebble grain, burnished borders & PBR roughness variation.
  const leather = material("leather", "#563522", 0.82);
  const size = 512;
  const colour = new DynamicTexture(
    "T_book_leather",
    size,
    scene,
    true,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  const ctx = colour.getContext() as unknown as CanvasRenderingContext2D;
  const image = ctx.createImageData(size, size);
  const rand = seeded("sora-worn-leather-v3");

  const roughTex = new DynamicTexture("T_book_leather_rough", size, scene, true);
  const rCtx = roughTex.getContext() as unknown as CanvasRenderingContext2D;
  const roughData = rCtx.createImageData(size, size);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const edge = Math.min(x, y, size - 1 - x, size - 1 - y);
      const burnish = Math.exp(-edge / 14);
      const wear = burnish * 34;
      const cell =
        Math.sin(x * 0.25 + Math.cos(y * 0.2) * 1.5) *
        Math.cos(y * 0.23 + Math.sin(x * 0.18) * 1.4);
      const crease = Math.sin(x * 0.045 + Math.cos(y * 0.032) * 2.2) * 6;
      const pores = (rand() - 0.5) * 18 + cell * 9 + crease;
      const i = (y * size + x) * 4;
      image.data[i] = Math.min(255, Math.max(0, 134 + pores + wear));
      image.data[i + 1] = Math.min(255, Math.max(0, 106 + pores * 0.9 + wear * 0.94));
      image.data[i + 2] = Math.min(255, Math.max(0, 82 + pores * 0.82 + wear * 0.85));
      image.data[i + 3] = 255;

      // Burnished smooth edges (roughness ~0.56), matte recessed leather pores (roughness ~0.9).
      const rVal = Math.min(255, Math.max(115, 224 - burnish * 62 - cell * 18));
      roughData.data[i] = 0;
      roughData.data[i + 1] = rVal;
      roughData.data[i + 2] = 0;
      roughData.data[i + 3] = 255;
    }
  }
  ctx.putImageData(image, 0, 0);
  rCtx.putImageData(roughData, 0, 0);
  roughTex.update();

  // Blind-tooled debossed double frame and fine wax-linen saddle stitching.
  ctx.strokeStyle = "rgba(32,18,10,0.56)";
  ctx.lineWidth = 2.6;
  ctx.strokeRect(18, 18, size - 36, size - 36);
  ctx.strokeStyle = "rgba(218,186,138,0.54)";
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 4]);
  ctx.strokeRect(11, 11, size - 22, size - 22);
  ctx.setLineDash([]);
  for (let k = 0; k < 120; k++) {
    const x = rand() * size;
    const y = rand() * size;
    ctx.strokeStyle = `rgba(220,188,144,${0.03 + rand() * 0.085})`;
    ctx.lineWidth = 0.7 + rand() * 0.9;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + (rand() - 0.2) * 18, y + (rand() - 0.5) * 6);
    ctx.stroke();
  }
  colour.update();
  leather.albedoTexture = colour;
  leather.metallicTexture = roughTex;
  leather.useRoughnessFromMetallicTextureGreen = true;
  leather.useRoughnessFromMetallicTextureAlpha = false;
  leather.useMetallnessFromMetallicTextureBlue = false;

  const normal = new DynamicTexture("T_book_leather_normal", size, scene, true);
  const nctx = normal.getContext() as unknown as CanvasRenderingContext2D;
  const normals = nctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const gx = Math.cos(x * 0.25 + Math.cos(y * 0.2) * 1.5) * 20 + (rand() - 0.5) * 26;
      const gy = Math.sin(y * 0.23 + Math.sin(x * 0.18) * 1.4) * 20 + (rand() - 0.5) * 26;
      const i = (y * size + x) * 4;
      normals.data[i] = Math.min(255, Math.max(0, 128 + gx));
      normals.data[i + 1] = Math.min(255, Math.max(0, 128 + gy));
      normals.data[i + 2] = 244;
      normals.data[i + 3] = 255;
    }
  }
  nctx.putImageData(normals, 0, 0);
  normal.update();
  normal.level = 0.38;
  leather.bumpTexture = normal;

  // 2. Tarnished 1930s antique brass for sculpted rounded cover corner protectors.
  const brass = material("brass", "#a68854", 0.36, 0.8);
  const brassTex = new DynamicTexture("T_book_brass", 128, scene, true);
  const bctx = brassTex.getContext() as unknown as CanvasRenderingContext2D;
  const bgrad = bctx.createLinearGradient(0, 0, 128, 128);
  bgrad.addColorStop(0, "#c8a972");
  bgrad.addColorStop(0.45, "#a0824e");
  bgrad.addColorStop(1, "#6c522c");
  bctx.fillStyle = bgrad;
  bctx.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 80; i++) {
    bctx.strokeStyle = `rgba(250,232,188,${0.06 + rand() * 0.1})`;
    bctx.lineWidth = 0.8;
    const y = rand() * 128;
    bctx.beginPath();
    bctx.moveTo(0, y);
    bctx.lineTo(128, y + (rand() - 0.5) * 4);
    bctx.stroke();
  }
  brassTex.update();
  brass.albedoColor = Color3.White();
  brass.albedoTexture = brassTex;

  // 3. High-resolution 1024×256 stacked cotton-rag leaf edge texture + crisp striated bump map.
  const edges = material("paper_edges", "#d9c9aa", 0.96);
  const ew = 1024;
  const eh = 256;
  const grain = new DynamicTexture(
    "T_book_paper_edges",
    { width: ew, height: eh },
    scene,
    true,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  grain.anisotropicFilteringLevel = 16;
  const g = grain.getContext() as unknown as CanvasRenderingContext2D;
  g.fillStyle = "#d8c9a9";
  g.fillRect(0, 0, ew, eh);

  const edgeBump = new DynamicTexture(
    "T_book_paper_edges_bump",
    { width: ew, height: eh },
    scene,
    true,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  const eb = edgeBump.getContext() as unknown as CanvasRenderingContext2D;
  eb.fillStyle = "rgb(128,128,255)";
  eb.fillRect(0, 0, ew, eh);

  // Individual stacked cotton sheets + deeper shadow grooves between sewn 16-leaf signatures.
  for (let y = 0; y < eh; y += 2) {
    const isSig = y % 32 === 0;
    const isLight = y % 4 === 0;
    const alpha = isSig ? 0.34 : 0.08 + rand() * 0.16;
    g.fillStyle = isLight ? `rgba(246,237,218,${0.18 + rand() * 0.12})` : `rgba(68,48,28,${alpha})`;
    g.fillRect(0, y, ew, isSig ? 2 : 1.2);
    // Slight deckle leaf variation along x.
    for (let k = 0; k < 6; k++) {
      const sx = rand() * ew;
      const sw = 40 + rand() * 140;
      g.fillStyle = `rgba(92,68,42,${0.05 + rand() * 0.08})`;
      g.fillRect(sx, y, sw, 1);
    }
    eb.fillStyle = isSig ? "rgb(128,88,242)" : isLight ? "rgb(128,154,248)" : "rgb(128,108,248)";
    eb.fillRect(0, y, ew, isSig ? 2 : 1);
  }
  // Subtle aged thumb patina along the outer/lower corner edges.
  const thumbWear = g.createRadialGradient(ew * 0.25, eh * 0.5, 24, ew * 0.25, eh * 0.5, 280);
  thumbWear.addColorStop(0, "rgba(102,72,40,0.22)");
  thumbWear.addColorStop(1, "rgba(102,72,40,0)");
  g.fillStyle = thumbWear;
  g.fillRect(0, 0, ew, eh);
  grain.update();
  edgeBump.update();
  edgeBump.level = 0.45;
  edges.albedoColor = Color3.White();
  edges.albedoTexture = grain;
  edges.bumpTexture = edgeBump;

  // 4. Warm aged paper underside material for stepped 3D fanned under-leaves beneath the open spread.
  const underLeaf = material("under_leaf", "#d5c6a7", 0.98);
  underLeaf.emissiveColor = new Color3(0.01, 0.008, 0.006);

  // 5. Alternating woven silk-and-linen headband / tailband cloth.
  const linen = material("binding_linen", "#a29072", 0.94);
  const linenTex = new DynamicTexture("T_book_headband", { width: 128, height: 32 }, scene, true);
  const lctx = linenTex.getContext() as unknown as CanvasRenderingContext2D;
  for (let x = 0; x < 128; x += 6) {
    lctx.fillStyle = (x / 6) % 2 === 0 ? "#c2b08e" : "#732c22";
    lctx.fillRect(x, 0, 6, 32);
  }
  linenTex.update();
  linen.albedoColor = Color3.White();
  linen.albedoTexture = linenTex;

  // 6. Dark recessed sewn linen spine trough cloth (bridges the spine gap seamlessly).
  const spineCloth = material("spine_cloth", "#6e5a44", 0.96);

  // 7. Smooth woven madder-crimson silk bookmark ribbon with gold-ochre selvedge weave.
  const ribbon = material("ribbon", "#782820", 0.72);
  const ribTex = new DynamicTexture(
    "T_book_ribbon",
    { width: 128, height: 512 },
    scene,
    true,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  ribTex.anisotropicFilteringLevel = 16;
  const rctx = ribTex.getContext() as unknown as CanvasRenderingContext2D;
  const ribGrad = rctx.createLinearGradient(0, 0, 128, 0);
  ribGrad.addColorStop(0, "#5c1d16");
  ribGrad.addColorStop(0.16, "#832d23");
  ribGrad.addColorStop(0.5, "#8f3227");
  ribGrad.addColorStop(0.84, "#832d23");
  ribGrad.addColorStop(1, "#5c1d16");
  rctx.fillStyle = ribGrad;
  rctx.fillRect(0, 0, 128, 512);
  for (let y = 0; y < 512; y += 3) {
    rctx.fillStyle = y % 6 === 0 ? "rgba(255,224,194,0.06)" : "rgba(20,6,4,0.12)";
    rctx.fillRect(0, y, 128, 1);
  }
  rctx.fillStyle = "rgba(222,182,126,0.26)";
  rctx.fillRect(8, 0, 3, 512);
  rctx.fillRect(117, 0, 3, 512);
  ribTex.update();
  ribbon.albedoColor = Color3.White();
  ribbon.albedoTexture = ribTex;

  return { leather, brass, edges, underLeaf, linen, ribbon, spineCloth };
}
