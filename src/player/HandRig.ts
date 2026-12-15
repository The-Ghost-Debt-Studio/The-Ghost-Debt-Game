import type { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { MorphTarget } from "@babylonjs/core/Morph/morphTarget";
import { MorphTargetManager } from "@babylonjs/core/Morph/morphTargetManager";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { BaseTexture } from "@babylonjs/core/Materials/Textures/baseTexture";
import { seededRandom } from "@/audio/synth";
import { HAND_GRIPS, type HandAsset, type HandGrip } from "./HandAsset";
export type { HandGrip } from "./HandAsset";

/** A continuous anatomical hand with photo UVs and Blender-authored skin deformations.
 * GPU morphing preserves the actual thumb web, knuckles, fingernails and forearm. */
export class HandRig {
  readonly root: TransformNode;
  readonly meshes: Mesh[] = [];
  skin!: Mesh;
  private manager: MorphTargetManager | null = null;
  private current: HandGrip = "relaxed";
  private readonly weights = HAND_GRIPS.map((_, i) => (i === 0 ? 1 : 0));
  private readonly materials: PBRMaterial[] = [];
  constructor(
    private readonly scene: Scene,
    name: string,
    private readonly side: number,
  ) {
    this.root = new TransformNode(name, scene);
    this.root.scaling.setAll(0.85);
  }
  get grip(): HandGrip {
    return this.current;
  }
  get poseWeights(): readonly number[] {
    return [...this.weights];
  }
  install(
    asset: HandAsset,
    texture: BaseTexture | null,
    normal: BaseTexture | null = null,
    roughness: BaseTexture | null = null,
  ): void {
    if (this.manager) return;
    const mirror = -this.side;
    // Widen the forearm around its anatomical centreline, leaving the palm,
    // fingers and tool contact points untouched in every authored pose.
    const fullerForearm = (array: Float32Array) => {
      const result = array.slice();
      const sections = [
        [-0.03, 0.00085, 0.00028],
        [-0.07, 0.0011, 0.01052],
        [-0.12, 0.00122, 0.0255],
        [-0.17, 0.00483, 0.04031],
        [-0.24, 0.01045, 0.05174],
      ];
      for (let i = 0; i < result.length; i += 3) {
        const y = result[i + 1];
        if (y >= -0.012) continue;
        const amount = Math.min(1, (-y - 0.012) / 0.17);
        const fullness = 1 + 0.6 * amount * (2 - amount);
        let section = 0;
        while (section < sections.length - 2 && y < sections[section + 1][0]) section++;
        const a = sections[section],
          b = sections[section + 1];
        const blend = Math.max(0, Math.min(1, (y - a[0]) / (b[0] - a[0])));
        for (const [axis, component] of [
          [0, 1],
          [2, 2],
        ]) {
          const centre = a[component] + (b[component] - a[component]) * blend;
          result[i + axis] = centre + (result[i + axis] - centre) * fullness;
        }
      }
      return result;
    };
    const mirrored = (array: Float32Array) => {
      const result = array.slice();
      for (let i = 0; i < result.length; i += 3) result[i] *= mirror;
      return result;
    };
    const index = asset.indices.slice();
    if (mirror < 0)
      for (let i = 0; i < index.length; i += 3)
        [index[i + 1], index[i + 2]] = [index[i + 2], index[i + 1]];
    const mesh = new Mesh(`${this.root.name}_skin`, this.scene);
    mesh.parent = this.root;
    const data = new VertexData();
    const shaped = HAND_GRIPS.map((grip) => {
      const positions = mirrored(fullerForearm(asset.poses[grip].positions));
      const normals = new Float32Array(positions.length);
      VertexData.ComputeNormals(positions, index, normals);
      return { positions, normals };
    });
    data.positions = shaped[0].positions;
    data.normals = shaped[0].normals;
    data.uvs = asset.uvs;
    data.indices = index;
    data.applyToMesh(mesh);
    const skin = new PBRMaterial(`${this.root.name}_photo_skin`, this.scene);
    skin.albedoTexture = texture;
    skin.bumpTexture = normal;
    if (normal) normal.level = 1.28;
    skin.invertNormalMapX = true;
    skin.invertNormalMapY = false;
    // The photographic atlas is a light peach; Sora is Khmer. Multiplied (linear) to a
    // warm medium tone, about sRGB #be8c6e on the back of the hand, keeping its detail.
    skin.albedoColor.set(0.71, 0.52, 0.39);
    skin.metallic = 0;
    skin.metallicTexture = roughness;
    skin.useRoughnessFromMetallicTextureGreen = true;
    skin.useRoughnessFromMetallicTextureAlpha = false;
    skin.useMetallnessFromMetallicTextureBlue = false;
    skin.roughness = roughness ? 0.96 : 0.54;
    // Subtle natural skin oil-sheen on knuckles/nails + warm subsurface grazing glow under firelight.
    skin.clearCoat.isEnabled = true;
    skin.clearCoat.intensity = 0.09;
    skin.clearCoat.roughness = 0.42;
    skin.sheen.isEnabled = true;
    skin.sheen.intensity = 0.2;
    skin.sheen.roughness = 0.64;
    skin.sheen.color.set(0.88, 0.55, 0.4);
    skin.enableSpecularAntiAliasing = true;
    skin.maxSimultaneousLights = 8;
    skin.environmentIntensity = 0.18;
    this.materials.push(skin);
    mesh.material = skin;
    const manager = new MorphTargetManager(this.scene);
    manager.areUpdatesFrozen = true;
    manager.useTextureToStoreTargets = true;
    manager.enableUVMorphing = false;
    // Counting only the grips in use made a new shader, and a hitch, each time one joined in.
    manager.optimizeInfluencers = false;
    for (const [i, name] of HAND_GRIPS.entries()) {
      const target = new MorphTarget(name, this.weights[i], this.scene);
      target.setPositions(shaped[i].positions);
      target.setNormals(shaped[i].normals);
      manager.addTarget(target);
    }
    manager.areUpdatesFrozen = false;
    mesh.morphTargetManager = manager;
    this.manager = manager;
    this.skin = mesh;
    this.meshes.push(mesh);
    this.makeSleeve(shaped.map((s) => s.positions));
  }
  private makeSleeve(allPoses: readonly Float32Array[]): void {
    const p: number[] = [],
      uvs: number[] = [],
      indices: number[] = [],
      normals: number[] = [];
    const section = (y: number) => {
      let minX = Infinity,
        maxX = -Infinity,
        minZ = Infinity,
        maxZ = -Infinity;
      for (const reference of allPoses) {
        for (let i = 0; i < reference.length; i += 3)
          if (Math.abs(reference[i + 1] - y) < 0.014) {
            const x = reference[i],
              z = reference[i + 2];
            minX = Math.min(minX, x);
            maxX = Math.max(maxX, x);
            minZ = Math.min(minZ, z);
            maxZ = Math.max(maxZ, z);
          }
      }
      if (!Number.isFinite(minX)) return [0, -0.04, 0.038, 0.034];
      return [
        (minX + maxX) / 2,
        (minZ + maxZ) / 2,
        (maxX - minX) / 2 + 0.0095,
        (maxZ - minZ) / 2 + 0.0095,
      ];
    };
    // Slim tailored 1932 cotton-linen blouse sleeve ending cleanly at the wrist bone
    // (-0.138) with a softly gathered forearm, stitched cuff band, rolled lip, and inner lining.
    const profile: readonly [y: number, scale: number, foldAmp: number, v: number][] = [
      [-0.9, 1.0, 0.03, 0.0],
      [-0.7, 1.0, 0.032, 0.2],
      [-0.5, 1.0, 0.035, 0.42],
      [-0.36, 1.01, 0.038, 0.58],
      [-0.25, 1.03, 0.04, 0.7],
      [-0.2, 1.04, 0.032, 0.78], // Soft blouse gather right behind the cuff seam
      [-0.188, 0.99, 0.012, 0.82], // Cuff seam tuck
      [-0.178, 1.025, 0.008, 0.85], // Tailored structured cuff band
      [-0.158, 1.03, 0.007, 0.9],
      [-0.143, 1.025, 0.006, 0.945],
      [-0.138, 1.005, 0.004, 0.965], // Rolled outer cuff hem lip
      [-0.142, 0.94, 0.004, 0.985], // Turned-in cuff edge
      [-0.16, 0.91, 0.004, 1.0], // Inner cuff shadow lining
    ];
    const segs = 36;
    for (const [y, scale, foldAmp, v] of profile) {
      const [cx, cz, rx, rz] = section(Math.max(-0.22, y));
      const upperArm = Math.max(0, Math.min(1, (-y - 0.2) / 0.55));
      const width = rx * (1 + 0.22 * upperArm) * scale;
      const depth = rz * (1 + 0.16 * upperArm) * scale;
      for (let i = 0; i <= segs; i++) {
        const u = i / segs;
        const a = u * Math.PI * 2;
        const fold =
          1 +
          foldAmp * Math.sin(a * 3 + y * 55) +
          foldAmp * 0.45 * Math.cos(a * 5 - y * 85 + this.side);
        p.push(cx + Math.cos(a) * width * fold, y, cz + Math.sin(a) * depth * fold);
        uvs.push(u, v);
      }
    }
    const stride = segs + 1;
    for (let r = 0; r < profile.length - 1; r++)
      for (let i = 0; i < segs; i++) {
        const a = r * stride + i;
        indices.push(a, a + 1, a + stride, a + 1, a + stride + 1, a + stride);
      }
    VertexData.ComputeNormals(p, indices, normals);
    const sleeve = new Mesh(`${this.root.name}_sleeve`, this.scene);
    sleeve.parent = this.root;
    const data = new VertexData();
    data.positions = p;
    data.indices = indices;
    data.normals = normals;
    data.uvs = uvs;
    data.applyToMesh(sleeve);
    const cloth = new PBRMaterial(`${this.root.name}_cloth`, this.scene);
    cloth.albedoColor.set(0.26, 0.235, 0.195);
    cloth.metallic = 0;
    cloth.roughness = 0.92;
    cloth.sheen.isEnabled = true;
    cloth.sheen.intensity = 0.28;
    cloth.sheen.roughness = 0.78;
    cloth.sheen.color.set(0.76, 0.68, 0.56);
    cloth.enableSpecularAntiAliasing = true;
    cloth.backFaceCulling = false;
    cloth.twoSidedLighting = true;
    cloth.maxSimultaneousLights = 8;
    if (typeof document !== "undefined") {
      const { albedo, bump } = makeLinenSleeveTextures(this.scene, this.root.name);
      cloth.albedoTexture = albedo;
      cloth.albedoColor.set(1, 1, 1);
      cloth.bumpTexture = bump;
      cloth.bumpTexture.level = 0.52;
    }
    this.materials.push(cloth);
    sleeve.material = cloth;
    this.meshes.push(sleeve);
  }
  update(dt: number, grip: HandGrip): void {
    this.current = grip;
    this.blend(dt, { [grip]: 1 });
  }
  blend(dt: number, poses: Partial<Record<HandGrip, number>>): void {
    const k = 1 - Math.exp(-Math.min(dt, 0.1) * 14);
    for (const [i, name] of HAND_GRIPS.entries()) {
      this.weights[i] += ((poses[name] ?? 0) - this.weights[i]) * k;
      if (this.manager) this.manager.getTarget(i).influence = this.weights[i];
    }
  }
  dispose(): void {
    this.root.dispose();
    this.manager?.dispose();
    for (const m of this.materials) m.dispose();
  }
}

/**
 * Procedural 1932 woven cotton-linen blouse sleeve textures (warp/weft weave, tailored
 * stitched cuff band, delicate mother-of-pearl cuff button, and darkened inside cuff lining).
 */
function makeLinenSleeveTextures(
  scene: Scene,
  prefix: string,
): { albedo: DynamicTexture; bump: DynamicTexture } {
  const w = 256;
  const h = 512;
  const albedo = new DynamicTexture(`T_${prefix}_linen`, { width: w, height: h }, scene, true);
  const c = albedo.getContext() as unknown as CanvasRenderingContext2D;
  const rand = seededRandom(193288);

  // Warm muted stone-oatmeal cotton-linen (keeps atmospheric depth in low light)
  c.fillStyle = "#5c5345";
  c.fillRect(0, 0, w, h);

  // Subtle woven linen warp & weft slub threads
  for (let y = 0; y < h; y += 2) {
    const shade = y % 4 === 0 ? "rgba(225,212,188,0.06)" : "rgba(22,18,14,0.12)";
    c.fillStyle = shade;
    c.fillRect(0, y, w, 1);
  }
  for (let x = 0; x < w; x += 2) {
    const shade = x % 4 === 0 ? "rgba(218,205,180,0.05)" : "rgba(20,16,12,0.1)";
    c.fillStyle = shade;
    c.fillRect(x, 0, 1, h);
  }
  for (let i = 0; i < 3000; i++) {
    const slub = rand() < 0.45;
    c.fillStyle = slub
      ? `rgba(182,166,140,${(0.03 + rand() * 0.06).toFixed(3)})`
      : `rgba(28,22,16,${(0.04 + rand() * 0.08).toFixed(3)})`;
    c.fillRect(rand() * w, rand() * h, 1 + rand() * 6, 1 + rand() * 2);
  }

  // Note: Babylon DynamicTexture flips Y by default (v=1 is top y=0, v=0 is bottom y=h).
  const cuffTopY = Math.round(h * 0.035); // v ≈ 0.965 (outer cuff edge)
  const cuffSeamY = Math.round(h * 0.18); // v ≈ 0.82 (cuff-to-sleeve seam)

  // Soft fold shadow where the gathered sleeve tucks into the cuff band
  const seamShadow = c.createLinearGradient(0, cuffSeamY - 6, 0, cuffSeamY + 26);
  seamShadow.addColorStop(0, "rgba(18,14,10,0.38)");
  seamShadow.addColorStop(0.35, "rgba(18,14,10,0.18)");
  seamShadow.addColorStop(1, "rgba(18,14,10,0)");
  c.fillStyle = seamShadow;
  c.fillRect(0, cuffSeamY - 6, w, 32);

  // Slightly cleaner, crisper pressed linen band on the cuff itself
  c.fillStyle = "rgba(220,206,182,0.06)";
  c.fillRect(0, cuffTopY, w, cuffSeamY - cuffTopY);

  // Double tailored top-stitching rows along the cuff seam & cuff wrist hem
  c.strokeStyle = "rgba(32,26,20,0.52)";
  c.lineWidth = 1.4;
  c.setLineDash([4, 3]);
  for (const sy of [cuffSeamY - 4, cuffTopY + 10]) {
    c.beginPath();
    c.moveTo(0, sy);
    c.lineTo(w, sy);
    c.stroke();
  }
  c.setLineDash([]);

  // Small vintage mother-of-pearl cuff button + thread cross on the outer wrist side
  const bx = Math.round(w * 0.74);
  const by = Math.round((cuffTopY + cuffSeamY) * 0.52);
  c.fillStyle = "rgba(24,18,12,0.45)";
  c.beginPath();
  c.arc(bx + 1.5, by + 1.5, 9.5, 0, Math.PI * 2);
  c.fill();
  const btn = c.createRadialGradient(bx - 2, by - 2, 1, bx, by, 9);
  btn.addColorStop(0, "#d8cfb8");
  btn.addColorStop(0.65, "#9c917a");
  btn.addColorStop(1, "#695f4d");
  c.fillStyle = btn;
  c.beginPath();
  c.arc(bx, by, 8.5, 0, Math.PI * 2);
  c.fill();
  c.strokeStyle = "#3a3228";
  c.lineWidth = 1.2;
  c.beginPath();
  c.moveTo(bx - 2.5, by - 2.5);
  c.lineTo(bx + 2.5, by + 2.5);
  c.moveTo(bx + 2.5, by - 2.5);
  c.lineTo(bx - 2.5, by + 2.5);
  c.stroke();

  // Deep shadow inside the turned-in cuff lining (v = 0.965..1.0 -> top y = 0..cuffTopY)
  const lining = c.createLinearGradient(0, 0, 0, cuffTopY + 4);
  lining.addColorStop(0, "rgba(8,6,5,0.88)");
  lining.addColorStop(1, "rgba(18,14,10,0.22)");
  c.fillStyle = lining;
  c.fillRect(0, 0, w, cuffTopY + 4);
  albedo.update();

  // Matching woven linen normal/bump map with crisp stitched seam relief
  const bump = new DynamicTexture(`T_${prefix}_linen_bump`, { width: w, height: h }, scene, true);
  const b = bump.getContext() as unknown as CanvasRenderingContext2D;
  b.fillStyle = "rgb(128,128,255)";
  b.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 2) {
    b.fillStyle = y % 4 === 0 ? "rgb(138,144,248)" : "rgb(118,112,248)";
    b.fillRect(0, y, w, 1);
  }
  for (let x = 0; x < w; x += 2) {
    b.fillStyle = x % 4 === 0 ? "rgb(144,132,248)" : "rgb(112,124,248)";
    b.fillRect(x, 0, 1, h);
  }
  b.strokeStyle = "rgb(128,185,235)";
  b.lineWidth = 3;
  b.beginPath();
  b.moveTo(0, cuffSeamY);
  b.lineTo(w, cuffSeamY);
  b.stroke();
  b.strokeStyle = "rgb(128,162,240)";
  b.lineWidth = 1.6;
  b.setLineDash([4, 3]);
  for (const sy of [cuffSeamY - 4, cuffTopY + 10]) {
    b.beginPath();
    b.moveTo(0, sy);
    b.lineTo(w, sy);
    b.stroke();
  }
  b.setLineDash([]);
  bump.update();

  return { albedo, bump };
}
