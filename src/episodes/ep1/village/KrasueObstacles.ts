import { VertexBuffer } from "@babylonjs/core/Buffers/buffer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreateRibbon } from "@babylonjs/core/Meshes/Builders/ribbonBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import type { Game } from "@/core/Game";
import { seededRandom } from "@/audio/synth";
import type { VillageAudio } from "../audio/VillageAudio";
import { KRASUE_BARN_AMBUSH, KRASUE_PATH_BLOCKADE } from "../data/krasue";
import type { KrasueEncounter } from "../entities/KrasueEncounter";
import { villageBrandTextureUrl, type VillageBrandId } from "./VillageBrandLibrary";

/**
 * Photorealistic Cambodian folklore counters for Episode 1's two Krasue (`អាប`) obstacles:
 *
 * - **Thorny Bamboo (`បន្លាឫស្សី` / Bambusa blumeana)**:
 *   High-resolution hollow-cut segmented bamboo culms sculpted with prominent double-lip nodal
 *   joints (`updatable: true` lathe geometry with exact per-internode V alignment so every 3D
 *   joint ridge aligns pixel-for-pixel with its dark mahogany sheath scar & powdery sub-nodal wax
 *   bloom), authentic woody branching thorn rosettes growing flush from every node, graceful 3D
 *   V-folded drooping bamboo leaf fans (ZERO sticker cards, ZERO floating cut rings, ZERO bright
 *   plastic pipes), and tight braided hemp twine lashings (`interact_thorny_bamboo_yard`,
 *   `interact_thorny_bamboo_barn`).
 * - **Roadside & Barn Ward Stakes (`interact_krasue_thorn_post`, `interact_barn_thorn_post`)**:
 *   Hand-hewn gnarled mossy hardwood timber stakes anchored in wet mud with knotted crimson
 *   cotton talismans. Planting thorny bamboo stakes a grounded, tightly lashed crossed A-frame
 *   sheaf of weathered thorny bamboo planted cleanly into the earth around the stake (compact
 *   silhouette with generous fence clearance — zero clipping, zero mid-air pinwheel).
 */
export class KrasueObstacles {
  private readonly yardBundle: TransformNode;
  private readonly barnBundle: TransformNode;
  private readonly pathWardPost: TransformNode;
  private readonly pathPlantedThorns: TransformNode;
  private readonly barnWardPost: TransformNode;
  private readonly barnPlantedThorns: TransformNode;
  private readonly culmMat: PBRMaterial;
  private readonly thornMat: PBRMaterial;
  private readonly leafMat: PBRMaterial;
  private readonly youngLeafMat: PBRMaterial;
  private readonly twigMat: PBRMaterial;
  private readonly ropeMat: PBRMaterial;
  private readonly barkMat: PBRMaterial;
  private readonly mudMat: PBRMaterial;
  private readonly clothMat: PBRMaterial;

  constructor(
    private readonly game: Game,
    private readonly krasue: KrasueEncounter,
    private readonly villageAudio: VillageAudio | null,
    groundAt: (x: number, z: number) => number,
  ) {
    const scene = game.scene;

    // Weathered cut tropical bamboo epidermis (earthy olive-khaki, dark nodal scars, dusty wax bloom)
    this.culmMat = this.pbrTex(
      scene,
      "krasue_bamboo_culm_clean",
      "haunt_thorny_bamboo_culm_bc",
      "haunt_thorny_bamboo_culm_n",
      "#9a9476",
      0.56,
      0.0,
      1.65,
      1,
      1,
    );
    this.culmMat.clearCoat.isEnabled = true;
    this.culmMat.clearCoat.intensity = 0.22;
    this.culmMat.clearCoat.roughness = 0.36;
    this.culmMat.backFaceCulling = false;
    this.culmMat.twoSidedLighting = true;

    // Dark weathered mahogany-umber woody bamboo thorns (`បន្លា`)
    this.thornMat = this.pbrTex(
      scene,
      "krasue_bamboo_spine",
      "haunt_ward_post_bark_bc",
      "haunt_ward_post_bark_n",
      "#5a442a",
      0.54,
      0.02,
      1.25,
    );
    this.thornMat.clearCoat.isEnabled = true;
    this.thornMat.clearCoat.intensity = 0.2;
    this.thornMat.clearCoat.roughness = 0.34;

    // Real 3D V-folded tropical bamboo leaf blades (two subtle natural greens for lush canopy depth)
    this.leafMat = this.pbrTex(
      scene,
      "krasue_bamboo_leaf_3d",
      "banana_leaf_bc",
      "banana_leaf_n",
      "#3a5624",
      0.48,
      0.0,
      1.05,
      1,
      1,
    );
    this.leafMat.clearCoat.isEnabled = true;
    this.leafMat.clearCoat.intensity = 0.28;
    this.leafMat.clearCoat.roughness = 0.28;
    this.leafMat.backFaceCulling = false;
    this.leafMat.twoSidedLighting = true;

    this.youngLeafMat = this.pbrTex(
      scene,
      "krasue_bamboo_leaf_young_3d",
      "banana_leaf_bc",
      "banana_leaf_n",
      "#526e30",
      0.44,
      0.0,
      0.95,
      1,
      1,
    );
    this.youngLeafMat.clearCoat.isEnabled = true;
    this.youngLeafMat.clearCoat.intensity = 0.32;
    this.youngLeafMat.clearCoat.roughness = 0.24;
    this.youngLeafMat.backFaceCulling = false;
    this.youngLeafMat.twoSidedLighting = true;

    this.twigMat = this.pbrTex(
      scene,
      "krasue_bamboo_twiglet",
      "haunt_thorny_bamboo_culm_bc",
      "haunt_thorny_bamboo_culm_n",
      "#525934",
      0.62,
      0.0,
      0.95,
    );

    // Tight braided natural hemp / split rattan lashing twine
    this.ropeMat = this.pbrTex(
      scene,
      "krasue_rattan_twine",
      "hemp_rope_bc",
      "hemp_rope_n",
      "#7d6644",
      0.9,
      0.0,
      1.55,
      3,
      1,
    );

    this.barkMat = this.pbrTex(
      scene,
      "krasue_ward_bark",
      "haunt_ward_post_bark_bc",
      "haunt_ward_post_bark_n",
      "#8c7e6a",
      0.88,
      0.0,
      1.75,
      1.5,
      1.0,
    );

    this.mudMat = this.pbrTex(
      scene,
      "krasue_post_mud",
      "haunt_ward_post_bark_bc",
      "haunt_ward_post_bark_n",
      "#36281c",
      0.42,
      0.0,
      1.3,
    );
    this.mudMat.clearCoat.isEnabled = true;
    this.mudMat.clearCoat.intensity = 0.4;
    this.mudMat.clearCoat.roughness = 0.28;

    this.clothMat = this.pbrTex(
      scene,
      "krasue_talisman_cloth",
      "aged_cotton_linen_bc",
      "aged_cotton_linen_n",
      "#6e1c16",
      0.92,
      0.0,
      1.25,
      1.5,
      2.5,
    );
    this.clothMat.backFaceCulling = false;
    this.clothMat.twoSidedLighting = true;

    // 1. Collectible Thorny Bamboo Bundles — resting naturally on the muddy earth beside the path!
    const yardPos = KRASUE_PATH_BLOCKADE.pickupSpot;
    this.yardBundle = this.buildThornyBambooBundle(scene, "interact_thorny_bamboo_yard", 401);
    this.yardBundle.position.set(yardPos.x, groundAt(yardPos.x, yardPos.z) + 0.055, yardPos.z);
    this.yardBundle.rotation.set(0, 0.58, 0);

    const barnPick = KRASUE_BARN_AMBUSH.pickupSpot;
    this.barnBundle = this.buildThornyBambooBundle(scene, "interact_thorny_bamboo_barn", 509);
    this.barnBundle.position.set(barnPick.x, groundAt(barnPick.x, barnPick.z) + 0.055, barnPick.z);
    this.barnBundle.rotation.set(0, -1.12, 0);

    // 2. Roadside Crossing Ward Post + Grounded Crossed Cambodian Thorny Bamboo Barrier
    const pathPostPos = KRASUE_PATH_BLOCKADE.wardPostSpot;
    const pathPost = this.buildWardPost(scene, "interact_krasue_thorn_post", 1.34, true, 701);
    this.pathWardPost = pathPost.root;
    this.pathPlantedThorns = pathPost.planted;
    this.pathWardPost.position.set(
      pathPostPos.x,
      groundAt(pathPostPos.x, pathPostPos.z),
      pathPostPos.z,
    );
    this.pathWardPost.rotation.y = 0.35;

    // 3. West Barn Doorway Threshold Post + Grounded Crossed Thorny Bamboo Barrier (barn deck y = 1.2 m)
    const barnPostPos = KRASUE_BARN_AMBUSH.wardPostSpot;
    const barnPost = this.buildWardPost(scene, "interact_barn_thorn_post", 1.22, false, 811);
    this.barnWardPost = barnPost.root;
    this.barnPlantedThorns = barnPost.planted;
    this.barnWardPost.position.copyFrom(barnPostPos);
    this.barnWardPost.rotation.y = Math.PI * 0.5;

    // Restore persistent save flags
    const yardTaken = game.flags.get("ep1.krasue.bambooYardTaken", false);
    const barnTaken = game.flags.get("ep1.krasue.bambooBarnTaken", false);
    const pathCleared = game.flags.get("ep1.krasue.pathCleared", false);
    const barnCleared = game.flags.get("ep1.krasue.barnCleared", false);

    if (yardTaken) {
      this.yardBundle.setEnabled(false);
    } else {
      game.interaction.add("interact_thorny_bamboo_yard", this.yardBundle);
    }
    if (barnTaken) {
      this.barnBundle.setEnabled(false);
    } else {
      game.interaction.add("interact_thorny_bamboo_barn", this.barnBundle);
    }

    this.pathPlantedThorns.setEnabled(pathCleared);
    if (!pathCleared) {
      game.interaction.add("interact_krasue_thorn_post", this.pathWardPost);
    }
    this.barnPlantedThorns.setEnabled(barnCleared);
    if (!barnCleared) {
      game.interaction.add("interact_barn_thorn_post", this.barnWardPost);
    }

    game.bus.on("interact:use", ({ id }) => this.onUse(id));
  }

  /** QA helper: displays the planted thorny bamboo wards immediately for WebGPU inspection. */
  stageWard(which: "path" | "barn"): void {
    if (which === "path") {
      this.pathPlantedThorns.setEnabled(true);
    } else {
      this.barnPlantedThorns.setEnabled(true);
    }
  }

  private onUse(id: string): void {
    const g = this.game;
    if (id === "interact_thorny_bamboo_yard" && this.yardBundle.isEnabled()) {
      this.yardBundle.setEnabled(false);
      g.interaction.remove(id);
      g.flags.set("ep1.krasue.bambooYardTaken", true);
      g.inventory.add("thorny_bamboo", 1);
      this.villageAudio?.play("woodCreak", this.yardBundle.position, 0.65);
      g.hints.show("note.thornyBambooTaken", 5);
      return;
    }
    if (id === "interact_thorny_bamboo_barn" && this.barnBundle.isEnabled()) {
      this.barnBundle.setEnabled(false);
      g.interaction.remove(id);
      g.flags.set("ep1.krasue.bambooBarnTaken", true);
      g.inventory.add("thorny_bamboo", 1);
      this.villageAudio?.play("woodCreak", this.barnBundle.position, 0.65);
      g.hints.show("note.thornyBambooTaken", 5);
      return;
    }
    if (id === "interact_krasue_thorn_post" && !this.pathPlantedThorns.isEnabled()) {
      if (!g.inventory.has("thorny_bamboo")) {
        g.hints.show("note.thornPostNeedBamboo", 5);
        return;
      }
      g.inventory.remove("thorny_bamboo", 1);
      this.pathPlantedThorns.setEnabled(true);
      g.interaction.remove(id);
      g.flags.set("ep1.krasue.pathCleared", true);
      this.villageAudio?.play("shrinePlace", this.pathWardPost.position, 0.88);
      this.villageAudio?.play("woodCreak", this.pathWardPost.position, 0.72);
      if (this.krasue.brain.obstacleMode === "pathBlockade") {
        this.krasue.repelWithThorns();
      }
      g.hints.show("note.thornPostPlaced", 5);
      return;
    }
    if (id === "interact_barn_thorn_post" && !this.barnPlantedThorns.isEnabled()) {
      if (!g.inventory.has("thorny_bamboo")) {
        g.hints.show("note.thornPostNeedBamboo", 5);
        return;
      }
      g.inventory.remove("thorny_bamboo", 1);
      this.barnPlantedThorns.setEnabled(true);
      g.interaction.remove(id);
      g.flags.set("ep1.krasue.barnCleared", true);
      this.villageAudio?.play("shrinePlace", this.barnWardPost.position, 0.88);
      this.villageAudio?.play("woodCreak", this.barnWardPost.position, 0.72);
      if (this.krasue.brain.obstacleMode === "barnAmbush") {
        this.krasue.repelWithThorns();
      }
      g.hints.show("note.thornPostPlaced", 5);
    }
  }

  private pbrTex(
    scene: Scene,
    name: string,
    bcId: VillageBrandId,
    nId: VillageBrandId,
    albedoHex: string,
    roughness: number,
    metallic = 0,
    bumpLevel = 1.0,
    uScale = 1,
    vScale = 1,
    clamp = false,
  ): PBRMaterial {
    const m = new PBRMaterial(`M_${name}`, scene);
    const wrap = clamp ? Texture.CLAMP_ADDRESSMODE : Texture.WRAP_ADDRESSMODE;
    const bc = new Texture(
      villageBrandTextureUrl(bcId),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    bc.wrapU = wrap;
    bc.wrapV = wrap;
    bc.uScale = uScale;
    bc.vScale = vScale;
    bc.anisotropicFilteringLevel = 4;
    m.albedoTexture = bc;

    const nt = new Texture(
      villageBrandTextureUrl(nId),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    nt.wrapU = wrap;
    nt.wrapV = wrap;
    nt.uScale = uScale;
    nt.vScale = vScale;
    nt.level = bumpLevel;
    m.bumpTexture = nt;

    m.albedoColor = Color3.FromHexString(albedoHex).toLinearSpace();
    m.roughness = roughness;
    m.metallic = metallic;
    m.maxSimultaneousLights = 8;
    return m;
  }

  /**
   * Builds one realistic, clean, hollow-cut segmented Cambodian thorny bamboo culm
   * (`បន្លាឫស្សី` / Bambusa blumeana):
   * - Updatable high-resolution `CreateLathe` geometry (`12` vertical steps per internode) with
   *   pronounced double-lip bamboo nodal rings (`sheath scar` + `culm ring`), hollow machete-cut
   *   tips built directly into the lathe (ZERO floating rings!), and exact per-internode V mapping.
   * - Authentic branching woody thorn rosettes (`បន្លា`) emerging 100% FLUSH from the sculpted
   *   3D nodal collar using the exact same bend curve.
   * - Graceful 7-blade 3D V-folded curved bamboo leaf fans on upper nodes (ZERO sticker cards!).
   */
  private buildSculptedBambooCane(
    scene: Scene,
    parent: TransformNode,
    name: string,
    opts: {
      length: number;
      baseRad: number;
      tipRad: number;
      nodes: number;
      bendX: number;
      bendZ: number;
      leafNodes: readonly number[];
      thornScale?: number;
      /** True when the cane lies horizontally on the ground so foliage fans upward/sideways instead of into mud. */
      lyingFlat?: boolean;
      rand: () => number;
    },
  ): TransformNode {
    const caneRoot = new TransformNode(name, scene);
    // Keep `caneRoot` temporarily at world origin while constructing & merging child geometry
    // so `Mesh.MergeMeshes` bakes exact local cane coordinates before attaching to `parent`.
    const { length, baseRad, tipRad, nodes, bendX, bendZ, leafNodes, rand } = opts;
    const thornScale = opts.thornScale ?? 1.0;
    const lyingFlat = opts.lyingFlat ?? false;
    const matureBlades: Mesh[] = [];
    const youngBlades: Mesh[] = [];
    const twigMeshes: Mesh[] = [];
    const thornMeshes: Mesh[] = [];

    // Exact shared spine-offset curve so culm, thorns, and leaf twiglets stay 100% locked together!
    const offsetAt = (t: number): [number, number] => {
      const c = t * t;
      return [bendX * c, bendZ * c];
    };

    // 1. Build crisp double-lip segmented hollow bamboo culm profile (12 steps per internode)
    const shape: Vector3[] = [];
    // Bottom hollow cavity -> rim
    shape.push(new Vector3(0.0008, 0.032, 0));
    shape.push(new Vector3(baseRad * 0.62, 0.032, 0));
    shape.push(new Vector3(baseRad * 0.66, 0.0, 0));
    shape.push(new Vector3(baseRad * 0.96, 0.0, 0));

    const segsPerInternode = 12;
    const totalSteps = nodes * segsPerInternode;
    const nodeHeights: number[] = [];
    for (let s = 0; s <= totalSteps; s++) {
      const t = s / totalSteps;
      const y = t * length;
      const baseR = baseRad * (1 - t) + tipRad * t;
      const localStep = s % segsPerInternode;
      const localU = localStep / segsPerInternode;
      // Subtle botanical concave internode waist + pronounced twin-lip nodal joint ring!
      let rMul = 0.965 + 0.035 * Math.cos(localU * Math.PI * 2);
      if (s > 0 && s < totalSteps) {
        if (localStep === 0) {
          rMul = 1.04; // recessed dark sheath-scar groove right between twin lips
          nodeHeights.push(y);
        } else if (localStep === 1) {
          rMul = 1.185; // crisp raised upper culm-node lip
        } else if (localStep === segsPerInternode - 1) {
          rMul = 1.155; // crisp raised lower sheath-scar lip
        } else if (localStep === 2 || localStep === segsPerInternode - 2) {
          rMul = 1.055; // smooth organic shoulder back into the internode
        }
      }
      shape.push(new Vector3(baseR * rMul, y, 0));
    }
    // Top hollow machete-cut rim -> deep inner hollow cavity (built directly into the culm!)
    shape.push(new Vector3(tipRad * 0.94, length, 0));
    shape.push(new Vector3(tipRad * 0.64, length, 0));
    shape.push(new Vector3(tipRad * 0.6, length - 0.048, 0));
    shape.push(new Vector3(0.0008, length - 0.048, 0));

    const culm = CreateLathe(
      `${name}_culm`,
      { shape, tessellation: 20, sideOrientation: Mesh.DOUBLESIDE, updatable: true },
      scene,
    );
    culm.parent = caneRoot;

    // Upload exact per-internode V coordinates & smooth botanical curve directly to GPU buffers!
    const rawPos = culm.getVerticesData(VertexBuffer.PositionKind);
    const rawUv = culm.getVerticesData(VertexBuffer.UVKind);
    if (rawPos) {
      const pos = new Float32Array(rawPos);
      const uvs = rawUv ? new Float32Array(rawUv) : null;
      for (let i = 0; i < pos.length; i += 3) {
        const x = pos[i];
        let y = pos[i + 1];
        const z = pos[i + 2];
        const t = Math.max(0, Math.min(1, y / length));
        if (uvs) {
          const vi = (i / 3) * 2;
          // Exact 1.0 V tile per internode: v = integer at EVERY sculpted 3D node joint!
          uvs[vi + 1] = t * nodes;
        }
        // Clean diagonal machete bevel on the top 3 cm tip
        if (t > 0.97) {
          y += x * 0.68 * ((t - 0.97) / 0.03);
        }
        const [ox, oz] = offsetAt(t);
        pos[i] = x + ox;
        pos[i + 1] = y;
        pos[i + 2] = z + oz;
      }
      culm.setVerticesData(VertexBuffer.PositionKind, pos, false);
      if (uvs) culm.setVerticesData(VertexBuffer.UVKind, uvs, false);
      culm.createNormals(false);
      culm.refreshBoundingInfo(true);
    }
    culm.material = this.culmMat;
    culm.isPickable = false;

    // 2. Authentic Bambusa blumeana branching woody thorn clusters (`បន្លា`) anchored FLUSH at each node!
    for (const [ni, ny] of nodeHeights.entries()) {
      const t = ny / length;
      const rHere = (baseRad * (1 - t) + tipRad * t) * 1.12;
      const [cx, cz] = offsetAt(t);
      // Alternating bamboo nodal phyllotaxis (~165° shift from node to node)
      const baseYaw = ni * 2.88 + rand() * 0.32;
      const dx = Math.cos(baseYaw);
      const dz = Math.sin(baseYaw);
      const px = -dz;
      const pz = dx;

      // 2a. Short woody thorny nodal branchlet (`8–12 cm`) carrying recurved paired claw-thorns
      const bLen = (0.085 + rand() * 0.035) * thornScale;
      const bRad = 0.0044 * thornScale;
      const b0 = new Vector3(cx + dx * (rHere * 0.72), ny, cz + dz * (rHere * 0.72));
      const b1 = new Vector3(
        cx + dx * (rHere + bLen * 0.36) + px * bLen * 0.05,
        ny + bLen * 0.24,
        cz + dz * (rHere + bLen * 0.36) + pz * bLen * 0.05,
      );
      const b2 = new Vector3(
        cx + dx * (rHere + bLen * 0.74) - px * bLen * 0.04,
        ny + bLen * 0.34,
        cz + dz * (rHere + bLen * 0.74) - pz * bLen * 0.04,
      );
      const b3 = new Vector3(cx + dx * (rHere + bLen), ny + bLen * 0.14, cz + dz * (rHere + bLen));
      const branchlet = CreateTube(
        `${name}_tbranch_${ni}`,
        {
          path: [b0, b1, b2, b3],
          tessellation: 7,
          cap: Mesh.CAP_END,
          radiusFunction: (idx) => bRad * Math.pow(1 - idx / 3, 0.78) + 0.0005,
        },
        scene,
      );
      branchlet.parent = caneRoot;
      branchlet.material = this.thornMat;
      branchlet.isPickable = false;
      thornMeshes.push(branchlet);

      // 2b. Paired sharp recurved woody claw-thorns on the branchlet + stout flanking basal thorns at the node
      const thornSpecs: readonly {
        origin: Vector3;
        dirX: number;
        dirY: number;
        dirZ: number;
        len: number;
        rad: number;
      }[] = [
        // Basal left & right recurved nodal spines anchored directly inside the bamboo node collar
        {
          origin: new Vector3(
            cx + (dx * 0.65 - px * 0.65) * (rHere * 0.78),
            ny,
            cz + (dz * 0.65 - pz * 0.65) * (rHere * 0.78),
          ),
          dirX: dx * 0.55 - px * 0.83,
          dirY: 0.22,
          dirZ: dz * 0.55 - pz * 0.83,
          len: (0.048 + rand() * 0.01) * thornScale,
          rad: 0.0042 * thornScale,
        },
        {
          origin: new Vector3(
            cx + (dx * 0.65 + px * 0.65) * (rHere * 0.78),
            ny,
            cz + (dz * 0.65 + pz * 0.65) * (rHere * 0.78),
          ),
          dirX: dx * 0.55 + px * 0.83,
          dirY: 0.18,
          dirZ: dz * 0.55 + pz * 0.83,
          len: (0.046 + rand() * 0.01) * thornScale,
          rad: 0.004 * thornScale,
        },
        // Secondary lateral hooked claw-thorns sprouting off the woody branchlet mid-joint
        {
          origin: b1,
          dirX: dx * 0.35 + px * 0.9,
          dirY: -0.15,
          dirZ: dz * 0.35 + pz * 0.9,
          len: (0.036 + rand() * 0.008) * thornScale,
          rad: 0.0033 * thornScale,
        },
        {
          origin: b1,
          dirX: dx * 0.35 - px * 0.9,
          dirY: -0.18,
          dirZ: dz * 0.35 - pz * 0.9,
          len: (0.034 + rand() * 0.008) * thornScale,
          rad: 0.0032 * thornScale,
        },
        // Upper hooked barb near the branchlet tip
        {
          origin: b2,
          dirX: dx * 0.28 + px * 0.65,
          dirY: -0.42,
          dirZ: dz * 0.28 + pz * 0.65,
          len: (0.028 + rand() * 0.006) * thornScale,
          rad: 0.0028 * thornScale,
        },
      ];

      for (const [ti, sp] of thornSpecs.entries()) {
        const o = sp.origin;
        const spinePts = [
          o,
          new Vector3(
            o.x + sp.dirX * sp.len * 0.38,
            o.y + (sp.dirY + 0.16) * sp.len * 0.38,
            o.z + sp.dirZ * sp.len * 0.38,
          ),
          new Vector3(
            o.x + sp.dirX * sp.len * 0.74,
            o.y + (sp.dirY - 0.04) * sp.len * 0.74,
            o.z + sp.dirZ * sp.len * 0.74,
          ),
          new Vector3(
            o.x + sp.dirX * sp.len,
            o.y + (sp.dirY - 0.34) * sp.len,
            o.z + sp.dirZ * sp.len,
          ),
        ];
        const spine = CreateTube(
          `${name}_spine_${ni}_${ti}`,
          {
            path: spinePts,
            tessellation: 6,
            cap: Mesh.CAP_END,
            radiusFunction: (idx) => sp.rad * Math.pow(1 - idx / 3, 0.85) + 0.00035,
          },
          scene,
        );
        spine.parent = caneRoot;
        spine.material = this.thornMat;
        spine.isPickable = false;
        thornMeshes.push(spine);
      }

      // 3. Lush, feathery multi-twig 3D V-folded bamboo foliage plumes sprouting flush from each leafy node
      if (leafNodes.includes(ni)) {
        const isCrown = ni >= nodeHeights.length - 1;
        this.buildLeafCluster(
          scene,
          caneRoot,
          `${name}_leaves_${ni}`,
          new Vector3(cx + dx * (rHere * 0.85), ny + 0.005, cz + dz * (rHere * 0.85)),
          baseYaw,
          isCrown,
          lyingFlat,
          rand,
          twigMeshes,
          matureBlades,
          youngBlades,
        );
      }
    }

    // Batch thorns, twiglets, mature leaves, and young shoots into 4 single-draw-call GPU meshes!
    const mergeGroup = (list: Mesh[], suffix: string, mat: PBRMaterial) => {
      if (!list.length) return;
      for (const m of list) m.computeWorldMatrix(true);
      const merged = Mesh.MergeMeshes(list, true, true, undefined, false, false);
      if (merged) {
        merged.name = `${name}_${suffix}`;
        merged.parent = caneRoot;
        merged.material = mat;
        merged.isPickable = false;
      }
    };
    mergeGroup(thornMeshes, "thorns", this.thornMat);
    mergeGroup(twigMeshes, "twigs", this.twigMat);
    mergeGroup(matureBlades, "leaves_mature", this.leafMat);
    mergeGroup(youngBlades, "leaves_young", this.youngLeafMat);

    caneRoot.parent = parent;
    return caneRoot;
  }

  /**
   * Builds a lush, dense, feathery botanical plume of real 3D V-folded lanceolate bamboo leaves:
   * 3–4 diverging slender woody twiglets radiating from the bamboo node, carrying 32–44 individual
   * sculpted curved V-folded bamboo leaf blades in two natural tropical green tones (ZERO flat cards!).
   */
  private buildLeafCluster(
    scene: Scene,
    parent: TransformNode,
    name: string,
    origin: Vector3,
    yaw: number,
    isCrown: boolean,
    lyingFlat: boolean,
    rand: () => number,
    twigOut: Mesh[],
    matureOut: Mesh[],
    youngOut: Mesh[],
  ): void {
    // 3–4 diverging forked bamboo twiglets sprouting from the node sheath
    const twigSpecs: readonly { yawOff: number; lift: number; len: number; droop: number }[] =
      isCrown
        ? [
            { yawOff: -0.78, lift: 0.075, len: 0.24, droop: 0.05 },
            { yawOff: 0.06, lift: 0.115, len: 0.27, droop: 0.045 },
            { yawOff: 0.82, lift: 0.072, len: 0.23, droop: 0.05 },
            { yawOff: 2.35, lift: 0.088, len: 0.21, droop: 0.048 },
          ]
        : [
            { yawOff: -0.72, lift: 0.055, len: 0.21, droop: 0.055 },
            { yawOff: 0.1, lift: 0.082, len: 0.24, droop: 0.05 },
            { yawOff: 0.85, lift: 0.05, len: 0.2, droop: 0.058 },
          ];

    for (const [ti, ts] of twigSpecs.entries()) {
      const cluster = new TransformNode(`${name}_t${ti}`, scene);
      cluster.parent = parent;
      cluster.position.copyFrom(origin);
      // When lying horizontally on mud, bias twiglets gently outward/upward so lush leaves cascade ON TOP of the earth
      const twYaw = lyingFlat
        ? -yaw * 0.35 + ts.yawOff * 0.9 + (rand() - 0.5) * 0.25
        : -yaw + ts.yawOff + (rand() - 0.5) * 0.22;
      cluster.rotation.y = twYaw;
      if (lyingFlat) cluster.rotation.z = 0.24 + rand() * 0.18;

      const L = ts.len * (0.9 + rand() * 0.2);
      const twigPts = [
        new Vector3(0, 0, 0),
        new Vector3(L * 0.3, ts.lift * 0.58, (rand() - 0.5) * 0.015),
        new Vector3(L * 0.66, ts.lift * 0.86 - ts.droop * 0.22, (rand() - 0.5) * 0.022),
        new Vector3(L, ts.lift * 0.52 - ts.droop, (rand() - 0.5) * 0.024),
      ];
      const twig = CreateTube(
        `${name}_twig_${ti}`,
        {
          path: twigPts,
          tessellation: 5,
          radiusFunction: (i) => 0.0024 * (1 - (i / 3) * 0.62),
        },
        scene,
      );
      twig.parent = cluster;
      twig.material = this.twigMat;
      twig.isPickable = false;
      twigOut.push(twig);

      // 11 individual sculpted 3D V-folded arched lanceolate bamboo leaf blades layered along the twiglet
      const leafConfigs: readonly {
        attach: Vector3;
        yaw: number;
        pitch: number;
        roll: number;
        len: number;
        width: number;
        young?: boolean;
      }[] = [
        { attach: twigPts[1], yaw: 1.02, pitch: 0.08, roll: 0.28, len: 0.135, width: 0.019 },
        { attach: twigPts[1], yaw: -0.98, pitch: 0.1, roll: -0.26, len: 0.13, width: 0.018 },
        { attach: twigPts[1], yaw: 0.52, pitch: 0.24, roll: 0.16, len: 0.145, width: 0.02 },
        { attach: twigPts[1], yaw: -0.5, pitch: 0.22, roll: -0.16, len: 0.142, width: 0.019 },
        { attach: twigPts[2], yaw: 0.76, pitch: 0.04, roll: 0.22, len: 0.165, width: 0.022 },
        { attach: twigPts[2], yaw: -0.74, pitch: 0.06, roll: -0.2, len: 0.16, width: 0.021 },
        {
          attach: twigPts[2],
          yaw: 0.34,
          pitch: 0.22,
          roll: 0.12,
          len: 0.172,
          width: 0.022,
          young: true,
        },
        {
          attach: twigPts[2],
          yaw: -0.32,
          pitch: 0.2,
          roll: -0.12,
          len: 0.168,
          width: 0.021,
          young: true,
        },
        {
          attach: twigPts[3],
          yaw: 0.44,
          pitch: -0.02,
          roll: 0.16,
          len: 0.178,
          width: 0.022,
          young: true,
        },
        {
          attach: twigPts[3],
          yaw: -0.42,
          pitch: -0.04,
          roll: -0.14,
          len: 0.174,
          width: 0.022,
          young: true,
        },
        {
          attach: twigPts[3],
          yaw: 0.04,
          pitch: 0.08,
          roll: 0.04,
          len: 0.185,
          width: 0.023,
          young: true,
        },
      ];

      for (const [li, lc] of leafConfigs.entries()) {
        const bladeLen = lc.len * (0.86 + rand() * 0.26);
        const bladeHalfW = lc.width * (0.46 + rand() * 0.12);
        const droopAmt = 0.044 + rand() * 0.028;
        const leftEdge: Vector3[] = [];
        const midRib: Vector3[] = [];
        const rightEdge: Vector3[] = [];
        for (let s = 0; s <= 5; s++) {
          const u = s / 5;
          // Authentic lanceolate bamboo leaf silhouette: narrow base -> graceful belly -> needle tip!
          const profile = Math.sin(Math.pow(u, 0.72) * Math.PI);
          const hw = bladeHalfW * profile;
          const x = u * bladeLen;
          const archY = Math.sin(u * Math.PI * 0.64) * 0.014 - u * u * droopAmt;
          const foldLift = hw * 0.28;
          leftEdge.push(new Vector3(x, archY + foldLift, -hw));
          midRib.push(new Vector3(x, archY, 0));
          rightEdge.push(new Vector3(x, archY + foldLift, hw));
        }
        const leaf = CreateRibbon(
          `${name}_blade_${ti}_${li}`,
          { pathArray: [leftEdge, midRib, rightEdge], sideOrientation: Mesh.DOUBLESIDE },
          scene,
        );
        leaf.parent = cluster;
        leaf.position.copyFrom(lc.attach);
        leaf.rotation.set(
          lc.roll + (rand() - 0.5) * 0.18,
          lc.yaw + (rand() - 0.5) * 0.22,
          lc.pitch + (rand() - 0.5) * 0.16,
        );
        const isYoung = Boolean(lc.young && (isCrown || rand() > 0.35));
        leaf.material = isYoung ? this.youngLeafMat : this.leafMat;
        leaf.isPickable = false;
        (isYoung ? youngOut : matureOut).push(leaf);
      }
    }
  }

  /** Clean, tight multi-strand natural hemp/rattan twine lashing hugging the culms flush (zero loose hose!). */
  private buildTightLashing(
    scene: Scene,
    parent: TransformNode,
    name: string,
    centerY: number,
    radX: number,
    radZ: number,
    turns: number,
    crossWrap = false,
  ): void {
    const pts: Vector3[] = [];
    const steps = turns * 18;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const a = t * Math.PI * 2 * turns;
      const y = centerY + (t - 0.5) * 0.058 + (crossWrap ? Math.sin(a) * 0.02 : 0);
      pts.push(new Vector3(Math.cos(a) * radX, y, Math.sin(a) * radZ));
    }
    const cord = CreateTube(`${name}_cord`, { path: pts, radius: 0.0044, tessellation: 7 }, scene);
    cord.parent = parent;
    cord.material = this.ropeMat;
    cord.isPickable = false;

    if (crossWrap) {
      const xPts: Vector3[] = [];
      for (let i = 0; i <= 48; i++) {
        const t = i / 48;
        const a = t * Math.PI * 2 * 3;
        const y = centerY + Math.cos(a) * 0.036 + (t - 0.5) * 0.022;
        xPts.push(new Vector3(Math.cos(a) * (radX + 0.004), y, Math.sin(a) * (radZ + 0.004)));
      }
      const xCord = CreateTube(
        `${name}_xcord`,
        { path: xPts, radius: 0.004, tessellation: 7 },
        scene,
      );
      xCord.parent = parent;
      xCord.material = this.ropeMat;
      xCord.isPickable = false;
    }

    // Tidy short knotted twine ends tucked down against the binding
    for (const side of [-1, 1]) {
      const end = CreateTube(
        `${name}_knot_end_${side}`,
        {
          path: [
            new Vector3(side * radX * 0.58, centerY - 0.018, radZ * 0.78),
            new Vector3(side * radX * 0.7, centerY - 0.068, radZ * 0.8),
            new Vector3(side * radX * 0.62, centerY - 0.115, radZ * 0.7),
          ],
          radius: 0.0036,
          tessellation: 6,
          cap: Mesh.CAP_END,
        },
        scene,
      );
      end.parent = parent;
      end.material = this.ropeMat;
      end.isPickable = false;
    }
  }

  /** Hand-hewn gnarled rough-barked mossy hardwood stake (updatable geometry + real Poly Haven bark scan). */
  private buildSculptedStake(
    scene: Scene,
    parent: TransformNode,
    name: string,
    height: number,
    seed: number,
  ): void {
    const rand = seededRandom(seed);
    const post = CreateCylinder(
      `${name}_stake`,
      {
        diameterTop: 0.092,
        diameterBottom: 0.132,
        height,
        tessellation: 18,
        subdivisions: 16,
        updatable: true,
      },
      scene,
    );
    post.parent = parent;
    post.position.set(0, height * 0.5, 0);

    const rawPos = post.getVerticesData(VertexBuffer.PositionKind);
    if (rawPos) {
      const pos = new Float32Array(rawPos);
      const phase1 = rand() * 6.28;
      const phase2 = rand() * 6.28;
      for (let i = 0; i < pos.length; i += 3) {
        let x = pos[i];
        let y = pos[i + 1];
        let z = pos[i + 2];
        const v = (y + height * 0.5) / height;
        const ang = Math.atan2(z, x);
        const leanX = Math.sin(v * 2.1 + phase1) * 0.016;
        const leanZ = Math.cos(v * 1.9 + phase2) * 0.013;
        const ridge = 1 + 0.09 * Math.sin(ang * 5 + v * 2.4) + 0.055 * Math.cos(ang * 9 - v * 4.2);
        const knot = Math.exp(-Math.pow((v - 0.42) / 0.08, 2)) * 0.14;
        const notch = -Math.exp(-Math.pow((v - 0.64) / 0.04, 2)) * 0.12;
        const flare = Math.exp(-v * 7.2) * 0.24;
        const scale = ridge + knot + notch + flare;
        x = x * scale + leanX;
        z = z * scale + leanZ;
        // Hand-chopped diagonal machete bevel across the stake crown
        if (v > 0.93) {
          y -= (x * 0.55 + 0.012) * ((v - 0.93) / 0.07);
        }
        pos[i] = x;
        pos[i + 1] = y;
        pos[i + 2] = z;
      }
      post.setVerticesData(VertexBuffer.PositionKind, pos, false);
      post.createNormals(false);
      post.refreshBoundingInfo(true);
    }
    post.material = this.barkMat;
    post.isPickable = false;
  }

  /** Draped weathered crimson cotton talisman cloth (`ក្រណាត់ក្រហម`) tied neatly around the stake throat. */
  private buildDrapedTalismanCloth(
    scene: Scene,
    parent: TransformNode,
    name: string,
    yTop: number,
  ): void {
    for (let turn = 0; turn < 2; turn++) {
      const pts: Vector3[] = [];
      for (let i = 0; i <= 20; i++) {
        const a = (i / 20) * Math.PI * 2;
        const r = 0.058 + Math.sin(a * 3 + turn) * 0.004;
        pts.push(
          new Vector3(
            Math.cos(a) * r,
            yTop - turn * 0.02 + Math.sin(a * 2) * 0.006,
            Math.sin(a) * r,
          ),
        );
      }
      const wrap = CreateTube(
        `${name}_cloth_wrap_${turn}`,
        { path: pts, radius: 0.009, tessellation: 8 },
        scene,
      );
      wrap.parent = parent;
      wrap.material = this.clothMat;
      wrap.isPickable = false;
    }

    const tails: readonly [number, number, number][] = [
      [0.046, 0.26, 0.036],
      [-0.018, 0.2, 0.028],
    ];
    for (const [ti, [offX, len, width]] of tails.entries()) {
      const left: Vector3[] = [];
      const right: Vector3[] = [];
      for (let s = 0; s <= 7; s++) {
        const u = s / 7;
        const swayX =
          offX + Math.sin(u * 3.4 + ti * 1.4) * 0.022 * u + (ti === 0 ? 0.026 : -0.018) * u;
        const swayZ = 0.056 + Math.cos(u * 2.8 + ti) * 0.014 * u + 0.016 * u;
        const y = yTop - 0.016 - u * len;
        const halfW = width * 0.5 * (0.76 + 0.32 * Math.sin(u * Math.PI) - u * 0.42);
        const fold = Math.sin(u * 6.0 + ti) * 0.006;
        left.push(new Vector3(swayX - halfW, y, swayZ + fold));
        right.push(new Vector3(swayX + halfW, y, swayZ - fold));
      }
      const strip = CreateRibbon(
        `${name}_cloth_tail_${ti}`,
        { pathArray: [left, right], sideOrientation: Mesh.DOUBLESIDE },
        scene,
      );
      strip.parent = parent;
      strip.material = this.clothMat;
      strip.isPickable = false;
    }
  }

  /**
   * Clean, realistic harvested sheaf of 6 hollow-cut segmented thorny bamboo canes (`បន្លាឫស្សី`)
   * lying naturally on the muddy ground (ZERO hovering-on-tip levitation!).
   */
  private buildThornyBambooBundle(scene: Scene, name: string, seed: number): TransformNode {
    const rand = seededRandom(seed);
    const root = new TransformNode(name, scene);

    // Lay the bound sheaf horizontally along the ground (tilted 84° so butts rest in mud and leafy crown lifts slightly!)
    const sheaf = new TransformNode(`${name}_sheaf`, scene);
    sheaf.parent = root;
    sheaf.position.set(0, 0.01, -0.68);
    sheaf.rotation.set(Math.PI * 0.5 - 0.08, 0, 0);

    const caneSpecs: readonly [
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      readonly number[],
    ][] = [
      [0.0, 0.0, 1.46, 0.0195, 0.0135, 0.032, 0.035, [1, 2, 3]],
      [0.038, 0.012, 1.38, 0.018, 0.0125, 0.068, 0.025, [2, 3]],
      [-0.036, 0.015, 1.5, 0.0185, 0.013, -0.058, 0.032, [1, 2, 3]],
      [0.02, -0.028, 1.3, 0.0165, 0.0115, 0.042, -0.02, [2, 3]],
      [-0.024, -0.026, 1.34, 0.017, 0.012, -0.042, -0.018, [1, 2, 3]],
      [0.004, 0.034, 1.24, 0.0155, 0.011, 0.018, 0.055, [2, 3]],
    ];

    for (const [
      i,
      [cx, cz, length, baseRad, tipRad, bendX, bendZ, leafNodes],
    ] of caneSpecs.entries()) {
      const cane = this.buildSculptedBambooCane(scene, sheaf, `${name}_cane_${i}`, {
        length,
        baseRad,
        tipRad,
        nodes: 5,
        bendX,
        bendZ,
        leafNodes,
        thornScale: 0.96,
        lyingFlat: true,
        rand,
      });
      cane.position.set(cx, 0, cz);
      cane.rotation.set((rand() - 0.5) * 0.025, rand() * Math.PI * 2, (rand() - 0.5) * 0.025);
    }

    // Two tight, crisp multi-strand braided hemp twine bindings cinching the sheaf neatly
    this.buildTightLashing(scene, sheaf, `${name}_lash_lo`, 0.36, 0.062, 0.058, 5, false);
    this.buildTightLashing(scene, sheaf, `${name}_lash_hi`, 0.84, 0.058, 0.055, 5, false);

    const hit = CreateBox(`${name}_hit`, { width: 0.65, height: 0.45, depth: 1.55 }, scene);
    hit.parent = root;
    hit.position.set(0, 0.16, 0);
    hit.isVisible = false;
    return root;
  }

  /**
   * Hand-hewn rough-barked mossy hardwood ward stake + authentic grounded Cambodian crossed A-frame
   * thorny-bamboo barrier (`បន្លាឫស្សី`) planted firmly into the earth around the stake once placed.
   * Compact ±0.46 m half-span guarantees generous air clearance from the yard fence and palms!
   */
  private buildWardPost(
    scene: Scene,
    name: string,
    height: number,
    withMudMound: boolean,
    seed: number,
  ): { root: TransformNode; planted: TransformNode } {
    const rand = seededRandom(seed);
    const root = new TransformNode(name, scene);

    this.buildSculptedStake(scene, root, name, height, seed);

    if (withMudMound) {
      const mound = CreateDisc(
        `${name}_mud_collar`,
        { radius: 0.32, tessellation: 20, updatable: true },
        scene,
      );
      mound.parent = root;
      mound.rotation.x = Math.PI * 0.5;
      mound.position.set(0, 0.015, 0);
      const rawMp = mound.getVerticesData(VertexBuffer.PositionKind);
      if (rawMp) {
        const mp = new Float32Array(rawMp);
        for (let i = 0; i < mp.length; i += 3) {
          const r = Math.hypot(mp[i], mp[i + 1]);
          const lift = Math.max(0, 1 - r / 0.32);
          mp[i + 2] = -(lift * lift * 0.062 + (rand() - 0.5) * 0.01);
        }
        mound.setVerticesData(VertexBuffer.PositionKind, mp, false);
        mound.createNormals(false);
        mound.refreshBoundingInfo(true);
      }
      mound.material = this.mudMat;
      mound.isPickable = false;
    }

    const lashY = height * 0.64; // ~0.86 m — natural chest/waist lashing height
    this.buildDrapedTalismanCloth(scene, root, name, lashY - 0.045);

    // Authentic grounded Cambodian crossed thorny-bamboo sheaf (`បន្លាឫស្សី`):
    // 6 weathered segmented thorny bamboo canes whose butts are planted solidly into the ground
    // (`y = -0.02`) on either side of the stake, leaning inward to cross tightly against the stake
    // right at `lashY` and fanning gracefully upward into a dense spiny crown (compact ±0.44 m width,
    // ZERO fence clipping, ZERO floating pinwheel!).
    const planted = new TransformNode(`${name}_planted_thorns`, scene);
    planted.parent = root;

    const stakedSpecs: readonly {
      baseX: number;
      baseZ: number;
      len: number;
      r0: number;
      r1: number;
      rz: number;
      rx: number;
      ry: number;
      bendX: number;
      bendZ: number;
      nodes: number;
      leafNodes: readonly number[];
    }[] = [
      // Primary left-planted cane slanting right-upward through the lashed waist
      {
        baseX: -0.24,
        baseZ: 0.055,
        len: 1.54,
        r0: 0.021,
        r1: 0.0145,
        rz: -0.29,
        rx: 0.02,
        ry: 0.08,
        bendX: 0.045,
        bendZ: 0.025,
        nodes: 6,
        leafNodes: [2, 3, 4],
      },
      // Primary right-planted cane slanting left-upward through the lashed waist
      {
        baseX: 0.24,
        baseZ: 0.082,
        len: 1.52,
        r0: 0.0205,
        r1: 0.014,
        rz: 0.3,
        rx: -0.02,
        ry: -0.08,
        bendX: -0.045,
        bendZ: 0.022,
        nodes: 6,
        leafNodes: [2, 3, 4],
      },
      // Secondary steeper left-planted thorny cane crossing snugly behind
      {
        baseX: -0.18,
        baseZ: -0.062,
        len: 1.48,
        r0: 0.0185,
        r1: 0.0125,
        rz: -0.21,
        rx: 0.05,
        ry: 0.14,
        bendX: 0.036,
        bendZ: -0.03,
        nodes: 5,
        leafNodes: [1, 2, 3],
      },
      // Secondary steeper right-planted thorny cane crossing snugly behind
      {
        baseX: 0.19,
        baseZ: -0.068,
        len: 1.44,
        r0: 0.018,
        r1: 0.0125,
        rz: 0.22,
        rx: -0.05,
        ry: -0.12,
        bendX: -0.038,
        bendZ: -0.028,
        nodes: 5,
        leafNodes: [1, 2, 3],
      },
      // Outer wider-splayed left spiny guard cane (stays cleanly clear of the yard fence!)
      {
        baseX: -0.29,
        baseZ: 0.012,
        len: 1.38,
        r0: 0.017,
        r1: 0.0115,
        rz: -0.35,
        rx: 0.07,
        ry: 0.18,
        bendX: 0.04,
        bendZ: 0.035,
        nodes: 5,
        leafNodes: [1, 2, 3],
      },
      // Outer wider-splayed right spiny guard cane
      {
        baseX: 0.29,
        baseZ: 0.022,
        len: 1.36,
        r0: 0.0165,
        r1: 0.0115,
        rz: 0.36,
        rx: -0.07,
        ry: -0.16,
        bendX: -0.04,
        bendZ: 0.032,
        nodes: 5,
        leafNodes: [1, 2, 3],
      },
    ];

    for (const [idx, s] of stakedSpecs.entries()) {
      const holder = new TransformNode(`${name}_ward_pole_${idx}`, scene);
      holder.parent = planted;
      holder.position.set(s.baseX, -0.025, s.baseZ);
      holder.rotation.set(s.rx, s.ry, s.rz);
      this.buildSculptedBambooCane(scene, holder, `${name}_ward_cane_${idx}`, {
        length: s.len,
        baseRad: s.r0,
        tipRad: s.r1,
        nodes: s.nodes,
        bendX: s.bendX,
        bendZ: s.bendZ,
        leafNodes: s.leafNodes,
        thornScale: 1.12,
        rand,
      });
    }

    // Crisp multi-turn diagonal cross-lashing cinching all 6 grounded bamboo culms tightly to the stake waist
    this.buildTightLashing(scene, planted, `${name}_ward_lash`, lashY, 0.098, 0.115, 7, true);

    const hit = CreateBox(
      `${name}_hit`,
      { width: 0.72, height: height + 0.18, depth: 0.65 },
      scene,
    );
    hit.parent = root;
    hit.position.set(0, height * 0.5, 0);
    hit.isVisible = false;

    return { root, planted };
  }
}
