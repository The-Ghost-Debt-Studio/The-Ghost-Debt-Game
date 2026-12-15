import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { leafProfile } from "./leafCurve";
import { BOOK, paperHeight, roundedOutline } from "./bookGeometry";
import { bookMaterials } from "./bookMaterials";
import { seeded } from "./drawings";
import { SECTIONS, type SectionId } from "./sketchbookContent";

const { width: W, height: H, block: BLOCK, pageY: PAGE_Y } = BOOK;
const LEAF_SEGMENTS = 28;
const PAGE_ROWS = 8;
export type PageSlot = "left" | "right" | "leafFront" | "leafBack";

interface TabRecord {
  id: SectionId;
  mesh: Mesh;
  material: PBRMaterial;
  idleTexture: DynamicTexture;
  activeTexture: DynamicTexture;
  baseX: number;
  baseY: number;
  slide: number;
}

/**
 * Counter-clockwise outline in X/Z where ONLY the outer fore-edge corners are rounded;
 * the spine edge (x = 0) stays flush & square so both page blocks meet seamlessly with zero notch.
 */
function pageBlockOutline(
  side: -1 | 1,
  width: number,
  depth: number,
  outerRadius: number,
  segments = 6,
): [number, number][] {
  const halfD = depth / 2;
  const xSpine = 0;
  const xOuter = side * width;
  const r = Math.min(outerRadius, width * 0.25, halfD * 0.25);
  const pts: [number, number][] = [];

  if (side > 0) {
    // Right block: spine at x = 0, outer edge at x = +width.
    pts.push([xSpine, -halfD]);
    // Bottom-right rounded corner
    for (let k = 0; k <= segments; k++) {
      const a = -Math.PI / 2 + (k / segments) * (Math.PI / 2);
      pts.push([xOuter - r + Math.cos(a) * r, -halfD + r + Math.sin(a) * r]);
    }
    // Top-right rounded corner
    for (let k = 0; k <= segments; k++) {
      const a = (k / segments) * (Math.PI / 2);
      pts.push([xOuter - r + Math.cos(a) * r, halfD - r + Math.sin(a) * r]);
    }
    pts.push([xSpine, halfD]);
  } else {
    // Left block: outer edge at x = -width, spine at x = 0.
    pts.push([xSpine, halfD]);
    // Top-left rounded corner
    for (let k = 0; k <= segments; k++) {
      const a = Math.PI / 2 + (k / segments) * (Math.PI / 2);
      pts.push([xOuter + r + Math.cos(a) * r, halfD - r + Math.sin(a) * r]);
    }
    // Bottom-left rounded corner
    for (let k = 0; k <= segments; k++) {
      const a = Math.PI + (k / segments) * (Math.PI / 2);
      pts.push([xOuter + r + Math.cos(a) * r, -halfD + r + Math.sin(a) * r]);
    }
    pts.push([xSpine, -halfD]);
  }
  return pts;
}

/** A sewn A5 sketchbook: rounded leather, sculpted brass corners, flush-spine fanned leaves, dyed tabs. */
export class BookModel {
  readonly root: TransformNode;
  readonly textures: Record<PageSlot, DynamicTexture>;
  readonly meshes: Mesh[] = [];
  readonly tabMeshes: ReadonlyMap<SectionId, Mesh>;
  leftPageMesh!: Mesh;
  rightPageMesh!: Mesh;

  private readonly leftHinge: TransformNode;
  private readonly leafFront: Mesh;
  private readonly leafBack: Mesh;
  private readonly paperMaterials: PBRMaterial[] = [];
  private readonly tabs: TabRecord[] = [];
  private readonly positions = new Float32Array((LEAF_SEGMENTS + 1) * (PAGE_ROWS + 1) * 3);
  private readonly normals = new Float32Array(this.positions.length);
  private activeSection: SectionId = "now";
  private hoveredSection: SectionId | null = null;

  constructor(scene: Scene, textureWidth: number, textureHeight: number) {
    this.root = new TransformNode("sketchbook", scene);
    this.leftHinge = new TransformNode("sketchbook_hinge", scene);
    this.leftHinge.parent = this.root;
    const make = (slot: PageSlot) => {
      const texture = new DynamicTexture(
        `sketchbook_${slot}`,
        { width: textureWidth, height: textureHeight },
        scene,
        true,
        Texture.TRILINEAR_SAMPLINGMODE,
      );
      texture.anisotropicFilteringLevel = 16;
      texture.wrapU = texture.wrapV = Texture.CLAMP_ADDRESSMODE;
      return texture;
    };
    this.textures = {
      left: make("left"),
      right: make("right"),
      leafFront: make("leafFront"),
      leafBack: make("leafBack"),
    };
    const { leather, brass, edges, underLeaf, linen, ribbon, spineCloth } = bookMaterials(scene);

    for (const side of [-1, 1] as const) {
      const parent = side < 0 ? this.leftHinge : this.root;
      this.slab(
        `cover_${side}`,
        W + 0.008,
        H + 0.01,
        0.0034,
        (side * W) / 2,
        -BLOCK - 0.0022,
        0.007,
        leather,
        parent,
      );
      // Sculpted rounded antique-brass corner guards wrapping each outer cover corner.
      this.brassCorner(side, 1, brass, parent);
      this.brassCorner(side, -1, brass, parent);

      // Flush-spine stepped multi-leaf page block with curved top matching paperHeight().
      this.buildPageBlock(side, edges, parent);

      // Subtle stepped 3D under-leaves peeking beneath the active top page for authentic layered depth.
      this.buildUnderLeaves(side, underLeaf, parent);

      const pageMesh = this.page(side, parent);
      if (side < 0) this.leftPageMesh = pageMesh;
      else this.rightPageMesh = pageMesh;
    }

    // Rounded leather spine back + seamless sewn linen gutter saddle (eliminates center split slit).
    const spine = CreateCylinder(
      "sketchbook_rounded_spine",
      { height: H + 0.009, diameter: 0.016, tessellation: 28 },
      scene,
    );
    spine.rotation.x = Math.PI / 2;
    spine.position.y = -BLOCK - 0.0014;
    spine.material = leather;
    spine.parent = this.root;
    this.add(spine);

    this.buildSpineSaddle(spineCloth);

    // High-tessellation woven striped cloth headbands at the foot and head of the sewn spine.
    for (const z of [-H / 2 + 0.0008, H / 2 - 0.0008]) {
      const binding = CreateTube(
        "sketchbook_headband",
        {
          path: [
            new Vector3(-0.011, -0.0004, z),
            new Vector3(-0.005, -0.0022, z),
            new Vector3(0, -0.0028, z),
            new Vector3(0.005, -0.0022, z),
            new Vector3(0.011, -0.0004, z),
          ],
          radius: 0.0014,
          tessellation: 14,
        },
        scene,
      );
      binding.parent = this.root;
      binding.material = linen;
      this.add(binding);
    }

    // Smooth 24-segment curved madder-crimson silk bookmark draping softly over the tailband.
    this.buildBookmark(scene, ribbon);

    // Stitched dyed-linen section tabs grouped cleanly along the upper fore-edge,
    // leaving the lower-right corner completely unobstructed for Sora's gripping thumb.
    const tabMap = new Map<SectionId, Mesh>();
    const tabW = 0.044;
    const tabH = 0.0215;
    const baseX = W + 0.0155;
    for (const [i, section] of SECTIONS.entries()) {
      const idleTexture = this.paintTabTexture(scene, section.id, i, section.label, false);
      const activeTexture = this.paintTabTexture(scene, section.id, i, section.label, true);
      const cloth = new PBRMaterial(`M_book_tab_${section.id}`, scene);
      cloth.albedoTexture = idleTexture;
      cloth.emissiveTexture = idleTexture;
      cloth.emissiveColor = new Color3(0.03, 0.025, 0.02);
      cloth.roughness = 0.96;
      cloth.metallic = 0;
      cloth.maxSimultaneousLights = 4;
      const baseY = -0.0026 - i * 0.00022;
      const tab = this.slab(
        `tab_${section.id}`,
        tabW,
        tabH,
        0.00085,
        0,
        0,
        0.0026,
        cloth,
        this.root,
      );
      tab.position.set(baseX, baseY, H / 2 - 0.021 - i * 0.0295);
      tabMap.set(section.id, tab);
      this.tabs.push({
        id: section.id,
        mesh: tab,
        material: cloth,
        idleTexture,
        activeTexture,
        baseX,
        baseY,
        slide: 0,
      });
    }
    this.tabMeshes = tabMap;
    this.setActiveSection(this.activeSection);

    this.leafFront = this.leafMesh(scene, "leaf_front", this.textures.leafFront, false);
    this.leafBack = this.leafMesh(scene, "leaf_back", this.textures.leafBack, true);
    this.setFlip(null);
  }

  setActiveSection(section: SectionId): void {
    this.activeSection = section;
    for (const tab of this.tabs) {
      const active = tab.id === section;
      const tex = active ? tab.activeTexture : tab.idleTexture;
      if (tab.material.albedoTexture !== tex) {
        tab.material.albedoTexture = tex;
        tab.material.emissiveTexture = tex;
      }
      tab.material.emissiveColor.set(
        active ? 0.14 : 0.04,
        active ? 0.065 : 0.036,
        active ? 0.045 : 0.03,
      );
    }
  }

  setHoveredSection(section: SectionId | null): void {
    this.hoveredSection = section;
  }

  /** Smoothly slides active and hovered physical ribbon tabs outward for tactile feedback. */
  updateTabs(dt: number): void {
    const rate = 1 - Math.exp(-Math.min(0.1, Math.max(0, dt)) * 14);
    for (const tab of this.tabs) {
      const active = tab.id === this.activeSection;
      const hovered = tab.id === this.hoveredSection;
      const target = active ? 0.0055 : hovered ? 0.0032 : 0;
      tab.slide += (target - tab.slide) * rate;
      tab.mesh.position.x = tab.baseX + tab.slide;
      tab.mesh.position.y = tab.baseY + (active ? 0.0014 : hovered ? 0.0007 : 0);
    }
  }

  setOpen(amount: number): void {
    const a = Math.min(1, Math.max(0, amount));
    this.leftHinge.rotation.z = -Math.PI * (1 - a * a * (3 - 2 * a));
  }

  setFlip(t: number | null): void {
    this.leafFront.setEnabled(t !== null);
    this.leafBack.setEnabled(t !== null);
    if (t === null) return;
    const profile = leafProfile(t, W, LEAF_SEGMENTS);
    const motion = Math.sin(t * Math.PI);
    profile.forEach(([x, y], i) => {
      const u = i / LEAF_SEGMENTS;
      for (let row = 0; row <= PAGE_ROWS; row++) {
        const v = row / PAGE_ROWS;
        const z = (v - 0.5) * H;
        const offset = (i * (PAGE_ROWS + 1) + row) * 3;
        this.positions[offset] = x;
        this.positions[offset + 1] =
          y +
          paperHeight(Math.abs(x), z) * (1 - motion) +
          0.00025 +
          0.003 * motion * u * u * (v - 0.5);
        this.positions[offset + 2] = z;
      }
    });
    for (const mesh of [this.leafFront, this.leafBack]) {
      mesh.updateVerticesData("position", this.positions);
      VertexData.ComputeNormals(this.positions, mesh.getIndices() ?? [], this.normals);
      mesh.updateVerticesData("normal", this.normals);
    }
  }

  /** Re-sizes the four page textures (their pixels are repainted by the caller). */
  resizePageTextures(width: number, height: number): void {
    for (const texture of Object.values(this.textures)) {
      const size = texture.getSize();
      if (size.width !== width || size.height !== height) texture.scaleTo(width, height);
    }
  }

  setPaperGlow(amount: number): void {
    for (const m of this.paperMaterials) m.emissiveColor.set(amount, amount * 0.95, amount * 0.85);
  }

  rightPageEdge(): [Vector3, Vector3] {
    const world = this.root.getWorldMatrix();
    return [
      Vector3.TransformCoordinates(new Vector3(0, PAGE_Y, -H / 2), world),
      Vector3.TransformCoordinates(new Vector3(0, PAGE_Y, H / 2), world),
    ];
  }

  setRenderingGroup(group: number): void {
    for (const mesh of this.meshes) mesh.renderingGroupId = group;
  }

  /**
   * Sculpted multi-signature page block: flush at x = 0 (zero spine split gap),
   * subtly stepped inward toward the cover board like real fanned pages, and arched
   * right beneath paperHeight() on top so the open leaf sits with zero hollow seam.
   */
  private buildPageBlock(side: -1 | 1, material: PBRMaterial, parent: TransformNode): void {
    const outline = pageBlockOutline(side, W - 0.0004, H - 0.0008, 0.0028, 6);
    const n = outline.length;
    // 5 vertical rings from cover bed (t=0) up to just below the open arched leaf (t=1).
    const layers = [
      { t: 0.0, fanOut: -0.0018, zInset: 0.0006 },
      { t: 0.25, fanOut: -0.0011, zInset: 0.0004 },
      { t: 0.55, fanOut: -0.0005, zInset: 0.0002 },
      { t: 0.85, fanOut: -0.0001, zInset: 0.00005 },
      { t: 1.0, fanOut: 0.0, zInset: 0.0 },
    ];
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    // Compute perimeter arc length for undistorted horizontal leaf-grain UVs.
    const arc: number[] = [0];
    for (let k = 0; k < n; k++) {
      const a = outline[k];
      const b = outline[(k + 1) % n];
      arc.push(arc[k] + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    const totalArc = arc[n] || 1;

    for (const { t, fanOut, zInset } of layers) {
      for (let k = 0; k < n; k++) {
        const [ox, oz] = outline[k];
        const isSpine = Math.abs(ox) < 0.0002;
        const px = isSpine ? 0 : ox + side * fanOut * (Math.abs(ox) / W);
        const pz = oz * (1 - zInset / (H / 2));
        const bottomY = -BLOCK;
        const topY = paperHeight(Math.abs(px), pz) - 0.00022;
        const py = bottomY + (topY - bottomY) * t;
        positions.push(px, py, pz);
        uvs.push((arc[k] / totalArc) * 3.0, t);
      }
    }

    for (let r = 0; r < layers.length - 1; r++) {
      for (let k = 0; k < n; k++) {
        const a = r * n + k;
        const b = r * n + ((k + 1) % n);
        indices.push(a, b, a + n, b, b + n, a + n);
      }
    }
    // Bottom & top caps.
    const topStart = (layers.length - 1) * n;
    for (let k = 1; k < n - 1; k++) {
      indices.push(0, k + 1, k);
      indices.push(topStart, topStart + k, topStart + k + 1);
    }

    const mesh = this.mesh(`sketchbook_paper_block_${side}`, positions, indices, uvs);
    mesh.material = material;
    mesh.parent = parent;
  }

  /** Three subtle stepped 3D paper sheets resting right beneath the active open leaf. */
  private buildUnderLeaves(side: -1 | 1, material: PBRMaterial, parent: TransformNode): void {
    const cols = 16;
    const rows = 6;
    const positions: number[] = [];
    const indices: number[] = [];
    const uvs: number[] = [];
    let baseVertex = 0;

    for (let layer = 1; layer <= 3; layer++) {
      const yDrop = layer * 0.00065;
      const xExtend = layer * 0.00055;
      const zExtend = layer * 0.00042;
      for (let i = 0; i <= cols; i++) {
        const u = i / cols;
        for (let r = 0; r <= rows; r++) {
          const v = r / rows;
          const z = (v - 0.5) * (H + zExtend * 2);
          const dist = u * (W + xExtend);
          const x = side < 0 ? -(W + xExtend) + u * (W + xExtend) : dist;
          const absX = Math.abs(x);
          const wave = Math.sin(v * Math.PI * 3 + layer * 1.7) * 0.00018 * (absX / W);
          const y = paperHeight(Math.min(W, absX), z) - yDrop + wave;
          positions.push(x, y, z);
          uvs.push(u, v);
          if (i < cols && r < rows) {
            const a = baseVertex + i * (rows + 1) + r;
            const b = a + rows + 1;
            indices.push(a, b, a + 1, a + 1, b, b + 1);
          }
        }
      }
      baseVertex += (cols + 1) * (rows + 1);
    }
    const mesh = this.mesh(`sketchbook_under_leaves_${side}`, positions, indices, uvs);
    mesh.material = material;
    mesh.parent = parent;
  }

  /** Continuous sewn linen valley cloth bridging x = -0.008..+0.008 beneath the gutter crease. */
  private buildSpineSaddle(material: PBRMaterial): void {
    const cols = 8;
    const rows = 10;
    const halfW = 0.0075;
    const positions: number[] = [];
    const indices: number[] = [];
    const uvs: number[] = [];
    for (let i = 0; i <= cols; i++) {
      const u = i / cols;
      const x = (u - 0.5) * 2 * halfW;
      const trough = -0.0022 * Math.cos((u - 0.5) * Math.PI);
      for (let r = 0; r <= rows; r++) {
        const v = r / rows;
        const z = (v - 0.5) * (H + 0.001);
        positions.push(x, PAGE_Y + trough - 0.0006, z);
        uvs.push(u, v);
        if (i < cols && r < rows) {
          const a = i * (rows + 1) + r;
          const b = a + rows + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    }
    const mesh = this.mesh("sketchbook_spine_saddle", positions, indices, uvs);
    mesh.material = material;
    mesh.parent = this.root;
  }

  /** Smooth 24-segment woven silk bookmark centered in the spine valley with crisp swallowtail tip. */
  private buildBookmark(scene: Scene, ribbon: PBRMaterial): void {
    const bookmark = new Mesh("sketchbook_bookmark", scene);
    const segs = 22;
    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i <= segs; i++) {
      const t = i / segs;
      let cx: number, y: number, z: number, hw: number;
      if (t <= 0.35) {
        // Nestled flat along the lower spine trough before emerging over the tailband.
        const u = t / 0.35;
        cx = 0;
        y = PAGE_Y - 0.0004 + (1 - u) * 0.0003;
        z = -0.068 + u * (-H / 2 + 0.002 + 0.068);
        hw = 0.0024;
      } else {
        // Gentle curved drape over the tailband and softly downward.
        const u = (t - 0.35) / 0.65;
        cx = -0.0012 * Math.sin(u * Math.PI * 0.85);
        y = PAGE_Y - 0.0004 - 0.0115 * u * u;
        z = -H / 2 + 0.002 - 0.032 * u;
        hw = 0.0024 + 0.0006 * u;
      }
      const crown = 0.00028 * Math.sin(t * Math.PI);
      positions.push(cx - hw, y, z);
      uvs.push(0, t * 0.9);
      positions.push(cx, y + crown, z);
      uvs.push(0.5, t * 0.9);
      positions.push(cx + hw, y, z);
      uvs.push(1, t * 0.9);
    }

    // Crisp symmetrical V-notched swallowtail cut at the end of the silk ribbon.
    const lastIdx = segs * 3 * 3;
    const lx = positions[lastIdx];
    const ly = positions[lastIdx + 1];
    const lz = positions[lastIdx + 2];
    const rx = positions[lastIdx + 6];
    const mx = (lx + rx) / 2;
    positions.push(lx - 0.0002, ly - 0.0018, lz - 0.0055);
    uvs.push(0, 1);
    positions.push(mx, ly - 0.0008, lz - 0.0016);
    uvs.push(0.5, 0.94);
    positions.push(rx + 0.0002, ly - 0.0018, lz - 0.0055);
    uvs.push(1, 1);

    const rowCount = segs + 2;
    for (let r = 0; r < rowCount - 1; r++) {
      const a = r * 3;
      const b = (r + 1) * 3;
      indices.push(a, b, a + 1, a + 1, b, b + 1);
      indices.push(a + 1, b + 1, a + 2, a + 2, b + 1, b + 2);
    }

    const ribbonData = new VertexData();
    ribbonData.positions = positions;
    ribbonData.uvs = uvs;
    ribbonData.indices = indices;
    ribbonData.normals = [];
    VertexData.ComputeNormals(positions, indices, ribbonData.normals);
    ribbonData.applyToMesh(bookmark);
    bookmark.parent = this.root;
    bookmark.material = ribbon;
    ribbon.backFaceCulling = false;
    this.add(bookmark);
  }

  /** Renders a woven dyed-linen index tab with the label fully inside the projecting outer area. */
  private paintTabTexture(
    scene: Scene,
    id: SectionId,
    index: number,
    label: string,
    active: boolean,
  ): DynamicTexture {
    const tw = 256;
    const th = 96;
    const texture = new DynamicTexture(
      `T_book_tab_${id}_${active ? "on" : "off"}`,
      { width: tw, height: th },
      scene,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    texture.anisotropicFilteringLevel = 16;
    const ctx = texture.getContext() as unknown as CanvasRenderingContext2D;
    const rand = seeded(`tab-${id}-${active}`);
    const idleFills = ["#c5b390", "#beab86", "#b6a582", "#bca884", "#c2af8b"];
    const baseFill = active ? "#8c261c" : idleFills[index % idleFills.length];

    ctx.fillStyle = baseFill;
    ctx.fillRect(0, 0, tw, th);

    for (let y = 0; y < th; y += 3) {
      ctx.fillStyle = active
        ? `rgba(255,220,195,${0.03 + rand() * 0.04})`
        : `rgba(82,60,36,${0.04 + rand() * 0.05})`;
      ctx.fillRect(0, y, tw, 1);
    }
    for (let x = 0; x < tw; x += 4) {
      ctx.fillStyle = active
        ? `rgba(28,6,4,${0.06 + rand() * 0.06})`
        : `rgba(255,248,232,${0.04 + rand() * 0.06})`;
      ctx.fillRect(x, 0, 1, th);
    }

    const underShadow = ctx.createLinearGradient(0, 0, 82, 0);
    underShadow.addColorStop(0, "rgba(22,14,8,0.62)");
    underShadow.addColorStop(0.7, "rgba(22,14,8,0.34)");
    underShadow.addColorStop(1, "rgba(22,14,8,0)");
    ctx.fillStyle = underShadow;
    ctx.fillRect(0, 0, 82, th);

    const edgeGrad = ctx.createLinearGradient(0, 0, 0, th);
    edgeGrad.addColorStop(0, "rgba(28,18,10,0.22)");
    edgeGrad.addColorStop(0.14, "rgba(28,18,10,0)");
    edgeGrad.addColorStop(0.86, "rgba(28,18,10,0)");
    edgeGrad.addColorStop(1, "rgba(28,18,10,0.26)");
    ctx.fillStyle = edgeGrad;
    ctx.fillRect(0, 0, tw, th);

    ctx.strokeStyle = active ? "rgba(244,218,176,0.52)" : "rgba(62,45,28,0.34)";
    ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    ctx.strokeRect(68, 9, tw - 78, th - 18);
    ctx.setLineDash([]);

    if (active) {
      ctx.fillStyle = "rgba(240,204,142,0.78)";
      ctx.fillRect(tw - 9, 10, 4, th - 20);
    }

    const ink = active ? "#f7eedd" : "#201710";
    const badgeBg = active ? "rgba(247,238,221,0.16)" : "rgba(42,30,18,0.12)";
    ctx.fillStyle = badgeBg;
    ctx.fillRect(76, 25, 30, 46);
    ctx.strokeStyle = active ? "rgba(247,238,221,0.48)" : "rgba(42,30,18,0.38)";
    ctx.lineWidth = 1.8;
    ctx.strokeRect(76, 25, 30, 46);

    ctx.fillStyle = ink;
    ctx.textBaseline = "middle";
    ctx.textAlign = "center";
    ctx.font = 'bold 28px "Patrick Hand", Georgia, serif';
    ctx.fillText(String(index + 1), 91, 49);

    ctx.textAlign = "left";
    ctx.font = 'bold 31px "Patrick Hand", Georgia, serif';
    ctx.fillText(label, 114, 49, tw - 128);

    texture.update();
    return texture;
  }

  /** Sculpted rounded antique-brass corner protector hugging the curved leather cover corner. */
  private brassCorner(
    side: -1 | 1,
    vertical: -1 | 1,
    material: PBRMaterial,
    parent: TransformNode,
  ): void {
    const outerX = side * (W + 0.0044);
    const outerZ = vertical * (H / 2 + 0.0054);
    const r = 0.0068;
    const arm = 0.017;
    const thick = 0.0044;
    const y = -BLOCK - 0.0022;
    const cx = outerX - side * r;
    const cz = outerZ - vertical * r;

    const pts: [number, number][] = [];
    // Smooth rounded corner arc matching the leather cover radius.
    const arcSegs = 6;
    const startA =
      side > 0 && vertical > 0
        ? 0
        : side < 0 && vertical > 0
          ? Math.PI / 2
          : side < 0 && vertical < 0
            ? Math.PI
            : (3 * Math.PI) / 2;
    for (let k = 0; k <= arcSegs; k++) {
      const a = startA + (k / arcSegs) * (Math.PI / 2);
      pts.push([cx + Math.cos(a) * r, cz + Math.sin(a) * r]);
    }
    // Inner diagonal cuff edges forming a classic triangular bookbinding corner plate.
    if (side * vertical > 0) {
      pts.push([outerX - side * arm, outerZ]);
      pts.push([outerX - side * arm, outerZ - vertical * 0.003]);
      pts.push([outerX - side * 0.003, outerZ - vertical * arm]);
      pts.push([outerX, outerZ - vertical * arm]);
    } else {
      pts.push([outerX, outerZ - vertical * arm]);
      pts.push([outerX - side * 0.003, outerZ - vertical * arm]);
      pts.push([outerX - side * arm, outerZ - vertical * 0.003]);
      pts.push([outerX - side * arm, outerZ]);
    }

    const positions: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];
    const n = pts.length;
    for (const py of [y - thick / 2, y + thick / 2]) {
      for (const [x, z] of pts) {
        positions.push(x, py, z);
        uvs.push(Math.abs(x - outerX) / arm, Math.abs(z - outerZ) / arm);
      }
    }
    for (let k = 0; k < n; k++) {
      const a = k;
      const b = (k + 1) % n;
      indices.push(a, b, a + n, b, b + n, a + n);
    }
    for (let k = 1; k < n - 1; k++) {
      indices.push(0, k + 1, k);
      indices.push(n, n + k, n + k + 1);
    }
    const mesh = this.mesh(`sketchbook_brass_${side}_${vertical}`, positions, indices, uvs);
    mesh.material = material;
    mesh.parent = parent;
  }

  /** Bevelled rounded leather cover or linen tab slab. */
  private slab(
    name: string,
    width: number,
    depth: number,
    height: number,
    cx: number,
    cy: number,
    radius: number,
    material: PBRMaterial,
    parent: TransformNode,
  ): Mesh {
    const outline = roundedOutline(width, depth, radius);
    const positions: number[] = [],
      uvs: number[] = [],
      indices: number[] = [];
    const bevel = Math.min(height * 0.28, 0.0008);
    const rings = [
      [0.0006, -height / 2],
      [0, -height / 2 + bevel],
      [0, height / 2 - bevel],
      [0.0006, height / 2],
    ];
    for (const [inset, y] of rings)
      for (const [x, z] of outline) {
        const px = x * (1 - inset / (width / 2)) + cx;
        const pz = z * (1 - inset / (depth / 2));
        positions.push(px, cy + y, pz);
        uvs.push(x / width + 0.5, z / depth + 0.5);
      }
    const n = outline.length;
    for (let ring = 0; ring < 3; ring++)
      for (let k = 0; k < n; k++) {
        const a = ring * n + k,
          b = ring * n + ((k + 1) % n);
        indices.push(a, b, a + n, b, b + n, a + n);
      }
    for (let k = 1; k < n - 1; k++) {
      indices.push(0, k + 1, k);
      indices.push(3 * n, 3 * n + k, 3 * n + k + 1);
    }
    const mesh = this.mesh(`sketchbook_${name}`, positions, indices, uvs);
    mesh.material = material;
    mesh.parent = parent;
    return mesh;
  }

  private page(side: -1 | 1, parent: TransformNode): Mesh {
    const positions: number[] = [],
      indices: number[] = [],
      uvs: number[] = [];
    const columns = 28,
      rows = 14;
    for (let i = 0; i <= columns; i++)
      for (let row = 0; row <= rows; row++) {
        const u = i / columns,
          v = row / rows,
          z = (v - 0.5) * H;
        const x = side < 0 ? -W + u * W : u * W;
        positions.push(x, paperHeight(Math.abs(x), z), z);
        uvs.push(u, v);
        if (i < columns && row < rows) {
          const a = i * (rows + 1) + row,
            b = a + rows + 1;
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    const mesh = this.mesh(`sketchbook_page_${side}`, positions, indices, uvs);
    mesh.material = this.paperMaterial(
      side < 0 ? "left" : "right",
      this.textures[side < 0 ? "left" : "right"],
    );
    mesh.parent = parent;
    return mesh;
  }

  private paperMaterial(name: string, texture: DynamicTexture): PBRMaterial {
    const material = new PBRMaterial(`M_sketchbook_${name}`, this.root.getScene());
    material.albedoTexture = material.emissiveTexture = texture;
    // Pure matte cotton paper with no noisy bump map so fine calligraphy & maps stay print-sharp.
    material.emissiveColor = new Color3(0.012, 0.01, 0.008);
    material.roughness = 1.0;
    material.metallic = 0;
    material.maxSimultaneousLights = 4;
    this.paperMaterials.push(material);
    return material;
  }

  private leafMesh(scene: Scene, name: string, texture: DynamicTexture, back: boolean): Mesh {
    const uvs: number[] = [],
      indices: number[] = [];
    for (let i = 0; i <= LEAF_SEGMENTS; i++)
      for (let row = 0; row <= PAGE_ROWS; row++) {
        const u = i / LEAF_SEGMENTS,
          v = row / PAGE_ROWS;
        uvs.push(back ? 1 - u : u, v);
        if (i < LEAF_SEGMENTS && row < PAGE_ROWS) {
          const a = i * (PAGE_ROWS + 1) + row,
            b = a + PAGE_ROWS + 1;
          if (back) indices.push(a, a + 1, b, a + 1, b + 1, b);
          else indices.push(a, b, a + 1, a + 1, b, b + 1);
        }
      }
    const mesh = new Mesh(`sketchbook_${name}`, scene);
    const data = new VertexData();
    data.positions = this.positions;
    data.indices = indices;
    data.uvs = uvs;
    data.normals = new Float32Array(this.positions.length);
    data.applyToMesh(mesh, true);
    mesh.parent = this.root;
    mesh.material = this.paperMaterial(name, texture);
    this.add(mesh);
    return mesh;
  }

  private mesh(name: string, positions: number[], indices: number[], uvs: number[]): Mesh {
    const mesh = new Mesh(name, this.root.getScene());
    const data = new VertexData();
    data.positions = positions;
    data.indices = indices;
    data.uvs = uvs;
    data.normals = [];
    VertexData.ComputeNormals(positions, indices, data.normals);
    data.applyToMesh(mesh);
    this.add(mesh);
    return mesh;
  }

  private add(mesh: Mesh): void {
    mesh.isPickable = false;
    mesh.receiveShadows = false;
    this.meshes.push(mesh);
  }
}
