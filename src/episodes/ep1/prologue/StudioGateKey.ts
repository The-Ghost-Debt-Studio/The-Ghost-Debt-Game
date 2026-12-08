import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";

/**
 * Crafts a museum-grade, photorealistic 1930s Phnom Penh shophouse stair-gate keyring
 * resting on the right side of the back-room washstand:
 * - Primary large antique cast-brass warded skeleton gate key (ornate trefoil-filigree
 *   forged bow, lathe-turned baluster barrel with hollow pipe bore, intricate multi-slot
 *   warded key bit with 5 stepped bitting teeth).
 * - Secondary smaller weathered nickel-brass pin-tumbler padlock key lying crossed at 28°.
 * - Coiled 2-turn brushed-steel wire split ring joining both keys.
 * - Worn brass-riveted oval stamped shophouse gate fob ("GATE · NO. 12 · ទ្វារ").
 */
export function buildRealisticGateKeyring(
  scene: Scene,
  root: TransformNode,
  addPart: (mesh: Mesh, parent: TransformNode, mat: PBRMaterial, pos: Vector3) => Mesh,
): void {
  const base = `${import.meta.env.BASE_URL}assets/ep1/village-brands/`;
  const metalNormal = new Texture(
    `${base}aged_brass_patina_n.webp`,
    scene,
    false,
    true,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  metalNormal.name = "T_quest_gate_key_metal_n";
  metalNormal.uScale = metalNormal.vScale = 2.6;

  const rand = seededRandom(1932_88);
  const paintMetalTex = (
    name: string,
    c0: string,
    c1: string,
    c2: string,
    scratchLight: string,
    scratchDark: string,
  ): DynamicTexture => {
    const tex = new DynamicTexture(name, { width: 256, height: 256 }, scene, true);
    tex.wrapU = tex.wrapV = Texture.WRAP_ADDRESSMODE;
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    const g = c.createLinearGradient(0, 0, 256, 256);
    g.addColorStop(0, c0);
    g.addColorStop(0.5, c1);
    g.addColorStop(1, c2);
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 420; i++) {
      c.fillStyle = i % 3 === 0 ? scratchLight : scratchDark;
      c.fillRect(rand() * 256, rand() * 256, 3 + rand() * 22, 1 + rand() * 1.4);
    }
    tex.update();
    return tex;
  };

  // Burnished antique gold-brass (moderate metallic so it gleams realistically in dim indoor light)
  const brassTex = paintMetalTex(
    "T_quest_gate_key_brass_bc",
    "#dcb664",
    "#f0d082",
    "#ba9244",
    "rgba(255,244,200,0.16)",
    "rgba(78,56,22,0.12)",
  );
  const agedBrass = new PBRMaterial("M_quest_gate_key_brass", scene);
  agedBrass.albedoColor = Color3.White();
  agedBrass.albedoTexture = brassTex;
  agedBrass.bumpTexture = metalNormal;
  agedBrass.bumpTexture.level = 0.42;
  agedBrass.metallic = 0.52;
  agedBrass.roughness = 0.29;
  agedBrass.clearCoat.isEnabled = true;
  agedBrass.clearCoat.intensity = 0.26;
  agedBrass.clearCoat.roughness = 0.24;
  agedBrass.emissiveColor.set(0.055, 0.042, 0.016);

  // Deeper recessed antique bronze for filigree grooves & collars
  const darkBronze = new PBRMaterial("M_quest_gate_key_bronze", scene);
  darkBronze.albedoColor = new Color3(0.78, 0.62, 0.36);
  darkBronze.albedoTexture = brassTex;
  darkBronze.bumpTexture = metalNormal;
  darkBronze.bumpTexture.level = 0.52;
  darkBronze.metallic = 0.48;
  darkBronze.roughness = 0.42;
  darkBronze.emissiveColor.set(0.032, 0.024, 0.01);

  // Brushed antique nickel-silver for the companion padlock key & coiled split keyring
  const steelTex = paintMetalTex(
    "T_quest_gate_key_steel_bc",
    "#b8bdc2",
    "#d4d8dc",
    "#8e949a",
    "rgba(255,255,255,0.18)",
    "rgba(42,46,52,0.14)",
  );
  const brushedSteel = new PBRMaterial("M_quest_gate_key_steel", scene);
  brushedSteel.albedoColor = Color3.White();
  brushedSteel.albedoTexture = steelTex;
  brushedSteel.bumpTexture = metalNormal;
  brushedSteel.bumpTexture.level = 0.34;
  brushedSteel.metallic = 0.56;
  brushedSteel.roughness = 0.31;
  brushedSteel.clearCoat.isEnabled = true;
  brushedSteel.clearCoat.intensity = 0.2;
  brushedSteel.emissiveColor.set(0.032, 0.034, 0.038);

  // Worn stitched saddle-brown leather loop joining the split ring to the brass tag
  const wornLeather = new PBRMaterial("M_quest_gate_key_leather", scene);
  wornLeather.albedoColor = new Color3(0.42, 0.24, 0.14);
  wornLeather.bumpTexture = metalNormal;
  wornLeather.bumpTexture.level = 0.28;
  wornLeather.metallic = 0;
  wornLeather.roughness = 0.78;
  wornLeather.emissiveColor.set(0.018, 0.01, 0.005);

  // High-detail stamped tarnished-brass room/gate tag ("GATE · NO. 12 · ទ្វារ")
  const fobTex = new DynamicTexture(
    "T_quest_gate_key_fob",
    { width: 512, height: 256 },
    scene,
    true,
  );
  const fc = fobTex.getContext() as unknown as CanvasRenderingContext2D;
  const fg = fc.createLinearGradient(0, 0, 512, 256);
  fg.addColorStop(0, "#c29c52");
  fg.addColorStop(0.48, "#e6c87c");
  fg.addColorStop(0.8, "#c9a458");
  fg.addColorStop(1, "#9a7836");
  fc.fillStyle = fg;
  fc.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 420; i++) {
    const y = rand() * 256;
    fc.strokeStyle = i % 3 === 0 ? "rgba(255,244,198,0.14)" : "rgba(48,34,14,0.11)";
    fc.lineWidth = 0.8 + rand() * 1.4;
    fc.beginPath();
    fc.moveTo(rand() * 512, y);
    fc.lineTo(rand() * 512, y + (rand() - 0.5) * 5);
    fc.stroke();
  }
  const edgeVig = fc.createRadialGradient(256, 128, 72, 256, 128, 256);
  edgeVig.addColorStop(0, "rgba(0,0,0,0)");
  edgeVig.addColorStop(0.78, "rgba(48,54,32,0.16)");
  edgeVig.addColorStop(1, "rgba(26,20,10,0.44)");
  fc.fillStyle = edgeVig;
  fc.fillRect(0, 0, 512, 256);
  fc.strokeStyle = "rgba(38,26,10,0.74)";
  fc.lineWidth = 5;
  fc.strokeRect(24, 22, 464, 212);
  fc.strokeStyle = "rgba(252,232,172,0.44)";
  fc.lineWidth = 2;
  fc.strokeRect(31, 29, 450, 198);
  fc.textAlign = "center";
  fc.textBaseline = "middle";
  fc.font = 'bold 64px Georgia, "Times New Roman", serif';
  fc.fillStyle = "rgba(255,238,184,0.5)";
  fc.fillText("GATE", 272, 108);
  fc.fillStyle = "rgba(28,18,8,0.9)";
  fc.fillText("GATE", 270, 105);
  fc.font = '600 32px Georgia, "Times New Roman", serif';
  fc.fillStyle = "rgba(32,22,10,0.84)";
  fc.fillText("NO. 12 · ទ្វារ", 270, 168);
  fobTex.update();

  const fobMat = new PBRMaterial("M_quest_gate_key_fob", scene);
  fobMat.albedoColor = Color3.White();
  fobMat.albedoTexture = fobTex;
  fobMat.bumpTexture = metalNormal;
  fobMat.bumpTexture.level = 0.35;
  fobMat.metallic = 0.44;
  fobMat.roughness = 0.36;
  fobMat.clearCoat.isEnabled = true;
  fobMat.clearCoat.intensity = 0.2;
  fobMat.emissiveColor.set(0.048, 0.038, 0.016);

  // =========================================================================
  // 1. PRIMARY LARGE ANTIQUE CAST-BRASS SHOPHOUSE GATE SKELETON KEY (~11.8 cm)
  // =========================================================================
  const mainKey = new TransformNode("gate_key_primary", scene);
  mainKey.parent = root;

  // 1a. Sculpted Victorian/French-Indochina trefoil-filigree flat-forged bow
  const bowOuter = addPart(
    CreateTorus("gk_bow_outer", { diameter: 0.032, thickness: 0.0052, tessellation: 28 }, scene),
    mainKey,
    agedBrass,
    new Vector3(-0.045, 0.0024, 0),
  );
  bowOuter.scaling.set(1.2, 0.46, 0.9);

  // Raised inner decorative ridge molding & twin heart-filigree scroll arches inside the bow
  const bowInner = addPart(
    CreateTorus("gk_bow_inner", { diameter: 0.024, thickness: 0.0022, tessellation: 24 }, scene),
    mainKey,
    darkBronze,
    new Vector3(-0.045, 0.0025, 0),
  );
  bowInner.scaling.set(1.2, 0.5, 0.9);

  for (const sz of [-0.0068, 0.0068]) {
    const scroll = addPart(
      CreateTorus(
        `gk_filigree_${sz}`,
        { diameter: 0.0115, thickness: 0.0024, tessellation: 16 },
        scene,
      ),
      mainKey,
      agedBrass,
      new Vector3(-0.042, 0.0024, sz),
    );
    scroll.scaling.set(1.15, 0.48, 0.92);
  }
  // Crown eyelet ring & central forged rosette boss
  const crown = addPart(
    CreateTorus("gk_bow_crown", { diameter: 0.011, thickness: 0.0034, tessellation: 16 }, scene),
    mainKey,
    agedBrass,
    new Vector3(-0.065, 0.0023, 0),
  );
  crown.scaling.set(1.0, 0.48, 0.92);

  const centerBoss = addPart(
    CreateCylinder("gk_bow_boss", { diameter: 0.0075, height: 0.0032, tessellation: 14 }, scene),
    mainKey,
    darkBronze,
    new Vector3(-0.053, 0.0024, 0),
  );
  centerBoss.scaling.set(1.2, 1.0, 0.9);

  // Twin scalloped shoulder ears gripping the turned collar
  for (const sz of [-0.0115, 0.0115]) {
    const ear = addPart(
      CreateTorus(
        `gk_shoulder_${sz}`,
        { diameter: 0.0095, thickness: 0.003, tessellation: 14 },
        scene,
      ),
      mainKey,
      darkBronze,
      new Vector3(-0.0275, 0.0023, sz),
    );
    ear.scaling.set(1.0, 0.48, 1.0);
  }

  // 1b. Continuous 28-segment lathe-turned baluster neck, fluted rings, tapered barrel & pipe bore
  const shankProfile = [
    new Vector3(0.0, 0.0, 0),
    new Vector3(0.0052, 0.0, 0),
    new Vector3(0.0055, 0.002, 0),
    new Vector3(0.0036, 0.0044, 0),
    new Vector3(0.0058, 0.0074, 0),
    new Vector3(0.006, 0.0096, 0),
    new Vector3(0.0035, 0.012, 0),
    new Vector3(0.0046, 0.014, 0),
    new Vector3(0.0034, 0.016, 0),
    new Vector3(0.0033, 0.056, 0),
    new Vector3(0.0041, 0.0578, 0),
    new Vector3(0.0031, 0.06, 0),
    new Vector3(0.003, 0.075, 0),
    new Vector3(0.0016, 0.075, 0),
    new Vector3(0.0016, 0.07, 0),
    new Vector3(0.0, 0.07, 0),
  ];
  const shank = addPart(
    CreateLathe("gk_shank", { shape: shankProfile, tessellation: 24 }, scene),
    mainKey,
    agedBrass,
    new Vector3(-0.026, 0.0042, 0),
  );
  shank.rotation.z = -Math.PI / 2;

  // 1c. Intricate locksmith-milled warded key bit (bridge, horizontal ward slots, 5 stepped teeth)
  addPart(
    CreateBox("gk_bit_bridge", { width: 0.024, height: 0.003, depth: 0.0072 }, scene),
    mainKey,
    agedBrass,
    new Vector3(0.035, 0.0034, 0.0062),
  );
  // Recessed dark-bronze warded web with open left/right & center ward channels
  addPart(
    CreateBox("gk_bit_ward_l", { width: 0.0065, height: 0.0022, depth: 0.0065 }, scene),
    mainKey,
    darkBronze,
    new Vector3(0.0265, 0.0034, 0.0122),
  );
  addPart(
    CreateBox("gk_bit_ward_r", { width: 0.007, height: 0.0022, depth: 0.0065 }, scene),
    mainKey,
    darkBronze,
    new Vector3(0.0432, 0.0034, 0.0122),
  );
  addPart(
    CreateBox("gk_bit_crossbar", { width: 0.022, height: 0.0022, depth: 0.0032 }, scene),
    mainKey,
    agedBrass,
    new Vector3(0.035, 0.0034, 0.0156),
  );
  // Five precision stepped bitting teeth along the bottom edge
  const teeth: readonly [number, number, number][] = [
    [0.0242, 0.0036, 0.0068],
    [0.0294, 0.0032, 0.0045],
    [0.0346, 0.0038, 0.0076],
    [0.0398, 0.003, 0.0052],
    [0.0448, 0.004, 0.0074],
  ];
  teeth.forEach(([tx, tw, td], idx) => {
    addPart(
      CreateBox(`gk_tooth_${idx}`, { width: tw, height: 0.0026, depth: td }, scene),
      mainKey,
      agedBrass,
      new Vector3(tx, 0.0033, 0.0168 + td * 0.45),
    );
  });

  // =========================================================================
  // 2. COMPANION SMALLER ANTIQUE NICKEL-STEEL PADLOCK KEY (~6.8 cm, angled 30°)
  // =========================================================================
  const subKey = new TransformNode("gate_key_companion", scene);
  subKey.parent = root;
  subKey.position.set(-0.072, 0.0018, 0.006);
  subKey.rotation.y = 0.56;

  // Classic octagonal/oval flat-stamped Yale-style bow with punched keyhole slot
  const subBow = addPart(
    CreateCylinder("gk_sub_bow", { diameter: 0.024, height: 0.0024, tessellation: 8 }, scene),
    subKey,
    brushedSteel,
    new Vector3(0.014, 0.0015, 0),
  );
  subBow.scaling.set(1.05, 1, 0.88);
  const subBowRim = addPart(
    CreateTorus("gk_sub_bow_rim", { diameter: 0.022, thickness: 0.0026, tessellation: 16 }, scene),
    subKey,
    brushedSteel,
    new Vector3(0.014, 0.0018, 0),
  );
  subBowRim.scaling.set(1.05, 0.52, 0.88);

  // Milled flat blade with longitudinal keyway groove & 4 sawtooth bitting cuts
  addPart(
    CreateBox("gk_sub_blade", { width: 0.044, height: 0.0022, depth: 0.0076 }, scene),
    subKey,
    brushedSteel,
    new Vector3(0.044, 0.0015, 0),
  );
  addPart(
    CreateBox("gk_sub_groove", { width: 0.038, height: 0.0026, depth: 0.002 }, scene),
    subKey,
    darkBronze,
    new Vector3(0.043, 0.0016, -0.001),
  );
  const subCuts: readonly [number, number][] = [
    [0.032, 0.0038],
    [0.04, 0.0026],
    [0.048, 0.0042],
    [0.056, 0.0032],
  ];
  subCuts.forEach(([cx, cd], idx) => {
    addPart(
      CreateBox(`gk_sub_cut_${idx}`, { width: 0.0046, height: 0.0021, depth: cd }, scene),
      subKey,
      brushedSteel,
      new Vector3(cx, 0.0015, 0.0038 + cd * 0.45),
    );
  });

  // =========================================================================
  // 3. COILED 2-TURN STEEL WIRE SPLIT KEYRING + LEATHER LOOP & STAMPED BRASS TAG
  // =========================================================================
  const ringPts: Vector3[] = [];
  const ringR = 0.0145;
  const ringSteps = 36;
  for (let i = 0; i <= ringSteps; i++) {
    const a = (i / ringSteps) * Math.PI * 3.85;
    ringPts.push(
      new Vector3(
        -0.077 + Math.cos(a) * ringR,
        0.002 + (i / ringSteps) * 0.0018,
        -0.003 + Math.sin(a) * ringR,
      ),
    );
  }
  addPart(
    CreateTube("gk_split_ring", { path: ringPts, radius: 0.0012, tessellation: 8 }, scene),
    root,
    brushedSteel,
    Vector3.Zero(),
  );

  // Stitched dark-brown leather fob strap looping cleanly into the stamped oval brass tag
  const strap = CreateTube(
    "gk_leather_strap",
    {
      path: [
        new Vector3(-0.088, 0.0025, -0.009),
        new Vector3(-0.097, 0.0028, -0.024),
        new Vector3(-0.09, 0.0024, -0.041),
        new Vector3(-0.072, 0.0024, -0.052),
        new Vector3(-0.056, 0.0024, -0.055),
      ],
      radius: 0.0018,
      tessellation: 8,
    },
    scene,
  );
  addPart(strap, root, wornLeather, Vector3.Zero());

  const tag = addPart(
    CreateCylinder("gk_brass_tag", { diameter: 0.025, height: 0.002, tessellation: 28 }, scene),
    root,
    fobMat,
    new Vector3(-0.033, 0.0012, -0.059),
  );
  tag.scaling.set(1.68, 1.0, 0.9);
  tag.rotation.y = 0.22;

  const eyelet = addPart(
    CreateTorus("gk_tag_eyelet", { diameter: 0.0052, thickness: 0.0012, tessellation: 12 }, scene),
    root,
    darkBronze,
    new Vector3(-0.05, 0.0022, -0.055),
  );
  eyelet.scaling.y = 0.65;
}
