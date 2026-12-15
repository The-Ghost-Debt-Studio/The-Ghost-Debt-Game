import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreateSphere } from "@babylonjs/core/Meshes/Builders/sphereBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import type { Scene } from "@babylonjs/core/scene";
import { villageBrandTextureUrl, type VillageBrandId } from "./VillageBrandLibrary";
import type { LevelParts } from "./LevelParts";

function makeTex(scene: Scene, id: VillageBrandId, scaleU = 1, scaleV = 1): Texture {
  const tex = new Texture(
    villageBrandTextureUrl(id),
    scene,
    false,
    true,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  tex.wrapU = Texture.WRAP_ADDRESSMODE;
  tex.wrapV = Texture.WRAP_ADDRESSMODE;
  tex.uScale = scaleU;
  tex.vScale = scaleV;
  tex.anisotropicFilteringLevel = 8;
  return tex;
}

function makePbr(
  scene: Scene,
  name: string,
  bc: VillageBrandId,
  n: VillageBrandId,
  r: VillageBrandId | null,
  hex: string,
  roughness: number,
  metallic: number,
  bump = 1.0,
  scaleU = 1,
  scaleV = 1,
): PBRMaterial {
  const mat = new PBRMaterial(name, scene);
  mat.albedoTexture = makeTex(scene, bc, scaleU, scaleV);
  mat.bumpTexture = makeTex(scene, n, scaleU, scaleV);
  mat.bumpTexture.level = bump;
  if (r) {
    mat.metallicTexture = makeTex(scene, r, scaleU, scaleV);
    mat.useRoughnessFromMetallicTextureGreen = true;
    mat.useRoughnessFromMetallicTextureAlpha = false;
    mat.useMetallnessFromMetallicTextureBlue = false;
  }
  mat.albedoColor = Color3.FromHexString(hex).toLinearSpace();
  mat.roughness = roughness;
  mat.metallic = metallic;
  mat.maxSimultaneousLights = 8;
  return mat;
}

/**
 * Image 1 (Under main house): Replaces `house_decay_stored_trap_2` (which had a floating white
 * square cord sticking past the beam and flat ribs) with an authentic hand-woven Cambodian
 * split-bamboo fish trap (`loup`) lashed tightly AROUND the timber floor joist with dark braided
 * hemp/rattan twine.
 */
export function upgradeHangingFishTrap(
  scene: Scene,
  container: AssetContainer,
  parts: LevelParts,
): void {
  const old = parts.live().filter((m) => m.name === "house_decay_stored_trap_2");
  if (!old.length) return;
  old[0].computeWorldMatrix(true);
  const bb = old[0].getBoundingInfo().boundingBox;
  const cx = bb.centerWorld.x;
  const cz = bb.centerWorld.z;
  const beamBottomY = 2.32;
  const beamTopY = 2.45;
  parts.spent(old);

  const root = new TransformNode("vp_hanging_fish_trap", scene);
  root.position.set(cx, 0, cz);
  container.transformNodes.push(root);

  const bamboo = makePbr(
    scene,
    "M_vp_trap_bamboo",
    "vd_bamboo_bc",
    "vd_bamboo_n",
    "vd_bamboo_r",
    "#9d7f55",
    0.78,
    0,
    1.25,
    1.8,
    2.4,
  );
  const darkRattan = makePbr(
    scene,
    "M_vp_trap_rattan",
    "vd_cord_bc",
    "vd_cord_n",
    "vd_cord_r",
    "#5c4428",
    0.88,
    0,
    1.35,
    2.5,
    2.5,
  );
  const hemp = makePbr(
    scene,
    "M_vp_trap_hemp",
    "hemp_rope_bc",
    "hemp_rope_n",
    null,
    "#7c6445",
    0.92,
    0,
    1.4,
    2.0,
    6.0,
  );

  const attach = (m: Mesh, mat: PBRMaterial) => {
    m.parent = root;
    m.material = mat;
    m.isPickable = false;
    container.meshes.push(m);
  };

  // Trap vertical span: bottom at y = 1.28 m, tapered hanging neck at y = 2.08 m (0.80 m tall)
  const botY = 1.28;
  const topY = 2.08;
  const midY = (botY + topY) * 0.5;
  const halfH = (topY - botY) * 0.5;
  const maxR = 0.168;
  const radiusAt = (t: number): number => {
    // Organic woven spindle profile: tapered narrow neck at top, plump belly, cupped entrance base
    const s = Math.sin(t * Math.PI);
    return 0.032 + (maxR - 0.032) * Math.pow(Math.max(0, s), 0.72) * (0.94 + 0.06 * (1 - t));
  };

  // 20 split-bamboo longitudinal ribs running cleanly from mouth ring to tied top neck
  const ribCount = 20;
  for (let i = 0; i < ribCount; i++) {
    const a = (i / ribCount) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const path: Vector3[] = [];
    const steps = 11;
    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const r = radiusAt(t);
      path.push(new Vector3(ca * r, botY + t * (topY - botY), sa * r));
    }
    const rib = CreateTube(
      `vp_fish_trap_rib_${i}`,
      { path, radius: 0.0044, tessellation: 6 },
      scene,
    );
    attach(rib, bamboo);
  }

  // 9 concentric hand-tied rattan structural hoops binding the split-bamboo ribs
  const hoopTs = [0.04, 0.15, 0.27, 0.4, 0.52, 0.64, 0.76, 0.88, 0.97];
  for (let k = 0; k < hoopTs.length; k++) {
    const t = hoopTs[k];
    const r = radiusAt(t) + 0.004;
    const hoop = CreateTorus(
      `vp_fish_trap_hoop_${k}`,
      {
        diameter: r * 2,
        thickness: k === 0 || k === hoopTs.length - 1 ? 0.011 : 0.0075,
        tessellation: 24,
      },
      scene,
    );
    hoop.position.y = botY + t * (topY - botY);
    attach(hoop, k % 2 === 0 ? darkRattan : bamboo);
  }

  // Interior funnel entrance fingers (traditional Khmer conical non-return fish funnel inside base)
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.15;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const finger = CreateTube(
      `vp_fish_trap_funnel_${i}`,
      {
        path: [
          new Vector3(ca * 0.072, botY + 0.03, sa * 0.072),
          new Vector3(ca * 0.046, botY + 0.14, sa * 0.046),
          new Vector3(ca * 0.018, botY + 0.25, sa * 0.018),
        ],
        radius: 0.0032,
        tessellation: 5,
      },
      scene,
    );
    attach(finger, bamboo);
  }

  // Tightly wound rattan collar & knot cap at the top neck (y = 2.06..2.12)
  const collar = CreateCylinder(
    "vp_fish_trap_neck_collar",
    { diameterTop: 0.056, diameterBottom: 0.072, height: 0.068, tessellation: 16 },
    scene,
  );
  collar.position.y = topY - 0.008;
  attach(collar, darkRattan);

  // Braided hemp suspension rope: drops straight from a snug double-wrapped lashing AROUND the
  // timber floor beam (y = 2.32..2.45) — zero floating square wire!
  const dropPath = [
    new Vector3(0, topY + 0.02, 0),
    new Vector3(0.003, (topY + beamBottomY) * 0.5, -0.002),
    new Vector3(0, beamBottomY + 0.004, 0),
  ];
  const dropRope = CreateTube(
    "vp_fish_trap_rope_drop",
    { path: dropPath, radius: 0.0062, tessellation: 8 },
    scene,
  );
  attach(dropRope, hemp);

  // Two snug hemp-rope turns wrapping tightly around the timber joist (joist runs along Z, width ~0.12 m in X)
  const halfBeamX = 0.068;
  for (const dz of [-0.012, 0.012]) {
    const wrapPath = [
      new Vector3(-halfBeamX, beamBottomY - 0.004, dz),
      new Vector3(halfBeamX, beamBottomY - 0.004, dz),
      new Vector3(halfBeamX + 0.005, (beamBottomY + beamTopY) * 0.5, dz),
      new Vector3(halfBeamX, beamTopY + 0.004, dz),
      new Vector3(-halfBeamX, beamTopY + 0.004, dz),
      new Vector3(-halfBeamX - 0.005, (beamBottomY + beamTopY) * 0.5, dz),
      new Vector3(-halfBeamX, beamBottomY - 0.004, dz),
    ];
    const wrap = CreateTube(
      `vp_fish_trap_beam_wrap_${dz > 0 ? "a" : "b"}`,
      { path: wrapPath, radius: 0.0065, tessellation: 8 },
      scene,
    );
    attach(wrap, hemp);
  }

  // Clove-hitch knot bulge under the beam & at the trap neck
  for (const [nm, ky] of [
    ["vp_fish_trap_knot_beam", beamBottomY - 0.008],
    ["vp_fish_trap_knot_neck", topY + 0.026],
  ] as const) {
    const knot = CreateSphere(nm, { diameter: 0.024, segments: 10 }, scene);
    knot.position.set(0, ky, 0);
    knot.scaling.set(1.15, 0.85, 1.15);
    attach(knot, hemp);
  }
  void midY;
  void halfH;
}

/**
 * Image 2 (Under main house funeral lamp): Replaces the flat cartoon bare white oval (`fu_bulb_*`)
 * with an authentic 1930s Cambodian rural hanging Edison bulb fixture — ceramic ceiling insulator,
 * cloth-braided twisted flex cord, ribbed Bakelite socket with antique brass collar, weathered
 * dark-green vitreous enamel coolie reflector shade, clear glass pear bulb, and glowing coiled
 * tungsten filament (`fu_bulb_filament`, preserving `^fu_bulb` naming for `VigilWrongness` sag!).
 */
export function upgradeFuneralHangingBulb(
  scene: Scene,
  container: AssetContainer,
  parts: LevelParts,
): void {
  const old = parts.live().filter((m) => /^fu_bulb/.test(m.name));
  if (!old.length) return;
  const bulbOld = old.find((m) => m.name === "fu_bulb_fu_bulb") ?? old[0];
  bulbOld.computeWorldMatrix(true);
  const bBox = bulbOld.getBoundingInfo().boundingBox;
  const bx = bBox.centerWorld.x;
  const by = bBox.centerWorld.y;
  const bz = bBox.centerWorld.z;
  const ceilY = 2.345;
  parts.spent(old);

  const root = new TransformNode("fu_bulb_fixture_root", scene);
  root.position.set(bx, 0, bz);
  container.transformNodes.push(root);

  const ceramic = makePbr(
    scene,
    "M_fu_lamp_ceramic",
    "vp_china_bc",
    "vp_china_n",
    "vp_china_r",
    "#c9c1b0",
    0.26,
    0,
    0.55,
  );
  ceramic.clearCoat.isEnabled = true;
  ceramic.clearCoat.intensity = 0.55;
  ceramic.clearCoat.roughness = 0.16;

  const cordMat = makePbr(
    scene,
    "M_fu_lamp_cord",
    "vd_cord_bc",
    "vd_cord_n",
    "vd_cord_r",
    "#28221c",
    0.9,
    0,
    1.1,
    1,
    8,
  );

  const brass = makePbr(
    scene,
    "M_fu_lamp_brass",
    "al_brass_bc",
    "al_brass_n",
    "al_brass_r",
    "#bfa064",
    0.38,
    0.84,
    0.95,
  );

  const bakelite = new PBRMaterial("M_fu_lamp_bakelite", scene);
  bakelite.albedoColor = Color3.FromHexString("#1c1713").toLinearSpace();
  bakelite.roughness = 0.3;
  bakelite.metallic = 0.05;
  bakelite.clearCoat.isEnabled = true;
  bakelite.clearCoat.intensity = 0.45;
  bakelite.clearCoat.roughness = 0.22;
  bakelite.maxSimultaneousLights = 8;

  const enamelOut = makePbr(
    scene,
    "M_fu_lamp_enamel_out",
    "vd_enamel_bc",
    "vd_enamel_n",
    "vd_enamel_r",
    "#264333",
    0.36,
    0.22,
    0.85,
  );
  enamelOut.clearCoat.isEnabled = true;
  enamelOut.clearCoat.intensity = 0.58;
  enamelOut.clearCoat.roughness = 0.2;
  enamelOut.backFaceCulling = false;

  const enamelIn = makePbr(
    scene,
    "M_fu_lamp_enamel_in",
    "vd_enamel_bc",
    "vd_enamel_n",
    "vd_enamel_r",
    "#dcd4c2",
    0.3,
    0.04,
    0.45,
  );
  enamelIn.emissiveColor = Color3.FromHexString("#523418").toLinearSpace();
  enamelIn.emissiveIntensity = 0.45;
  enamelIn.clearCoat.isEnabled = true;
  enamelIn.clearCoat.intensity = 0.48;
  enamelIn.clearCoat.roughness = 0.18;
  enamelIn.backFaceCulling = false;

  const bulbGlass = new PBRMaterial("M_fu_bulb_glass", scene);
  bulbGlass.albedoColor = Color3.FromHexString("#fff1d6").toLinearSpace();
  bulbGlass.emissiveColor = Color3.FromHexString("#ffbe68").toLinearSpace();
  bulbGlass.emissiveIntensity = 1.65;
  bulbGlass.roughness = 0.1;
  bulbGlass.metallic = 0.02;
  bulbGlass.alpha = 0.72;
  bulbGlass.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  bulbGlass.clearCoat.isEnabled = true;
  bulbGlass.clearCoat.intensity = 0.92;
  bulbGlass.clearCoat.roughness = 0.06;
  bulbGlass.maxSimultaneousLights = 8;

  const filamentMat = new PBRMaterial("M_fu_bulb_filament", scene);
  filamentMat.albedoColor = Color3.FromHexString("#fff7e2").toLinearSpace();
  filamentMat.emissiveColor = Color3.FromHexString("#ffcb6e").toLinearSpace();
  filamentMat.emissiveIntensity = 5.2;
  filamentMat.roughness = 0.15;
  filamentMat.maxSimultaneousLights = 8;

  const attach = (m: Mesh, mat: PBRMaterial) => {
    m.parent = root;
    m.material = mat;
    m.isPickable = false;
    container.meshes.push(m);
  };

  // 1. Ceramic ceiling rosette cleat mounted flush to timber ceiling joist
  const rose = CreateLathe(
    "fu_lamp_ceiling_cleat",
    {
      shape: [
        new Vector3(0.036, 0, 0),
        new Vector3(0.038, -0.008, 0),
        new Vector3(0.031, -0.018, 0),
        new Vector3(0.016, -0.026, 0),
        new Vector3(0.009, -0.036, 0),
        new Vector3(0, -0.036, 0),
      ],
      tessellation: 24,
      closed: true,
    },
    scene,
  );
  rose.position.y = ceilY;
  attach(rose, ceramic);

  // 2. Cloth-braided flex cord with subtle organic micro-kink down to socket top
  const socketTopY = by + 0.125;
  const cordPath: Vector3[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    const y = ceilY - 0.032 + (socketTopY - (ceilY - 0.032)) * t;
    const sway = Math.sin(t * Math.PI) * 0.003;
    cordPath.push(new Vector3(sway, y, -sway * 0.6));
  }
  const cord = CreateTube(
    "fu_lamp_cord",
    { path: cordPath, radius: 0.0042, tessellation: 8 },
    scene,
  );
  attach(cord, cordMat);

  // 3. Turned Bakelite/porcelain lamp holder + knurled brass shade collar
  const holder = CreateLathe(
    "fu_lamp_socket",
    {
      shape: [
        new Vector3(0, 0.068, 0),
        new Vector3(0.012, 0.068, 0),
        new Vector3(0.017, 0.056, 0),
        new Vector3(0.021, 0.044, 0),
        new Vector3(0.021, 0.016, 0),
        new Vector3(0.024, 0.012, 0),
        new Vector3(0.024, 0.0, 0),
        new Vector3(0.017, 0.0, 0),
      ],
      tessellation: 24,
      closed: true,
    },
    scene,
  );
  holder.position.y = by + 0.058;
  attach(holder, bakelite);

  const brassCollar = CreateCylinder(
    "fu_lamp_brass_collar",
    { diameterTop: 0.044, diameterBottom: 0.048, height: 0.018, tessellation: 24 },
    scene,
  );
  brassCollar.position.y = by + 0.072;
  attach(brassCollar, brass);

  // Small brass rotary switch key sticking out of socket side
  const keyPin = CreateCylinder(
    "fu_lamp_switch_key",
    { diameter: 0.0055, height: 0.026, tessellation: 10 },
    scene,
  );
  keyPin.rotation.z = Math.PI / 2;
  keyPin.position.set(0.024, by + 0.095, 0);
  attach(keyPin, brass);

  // 4. Weathered vintage Indochine dark-green enamel coolie reflector shade (outer + glowing white inner)
  const shadeOuter = CreateLathe(
    "fu_lamp_enamel_shade_outer",
    {
      shape: [
        new Vector3(0.024, 0.088, 0),
        new Vector3(0.036, 0.082, 0),
        new Vector3(0.066, 0.064, 0),
        new Vector3(0.118, 0.036, 0),
        new Vector3(0.156, 0.016, 0),
        new Vector3(0.166, 0.008, 0),
        new Vector3(0.164, 0.002, 0),
      ],
      tessellation: 40,
      closed: false,
    },
    scene,
  );
  shadeOuter.position.y = by;
  attach(shadeOuter, enamelOut);

  const shadeInner = CreateLathe(
    "fu_bulb_shade_inner",
    {
      shape: [
        new Vector3(0.162, 0.002, 0),
        new Vector3(0.153, 0.012, 0),
        new Vector3(0.114, 0.032, 0),
        new Vector3(0.062, 0.06, 0),
        new Vector3(0.033, 0.078, 0),
        new Vector3(0.022, 0.084, 0),
      ],
      tessellation: 40,
      closed: false,
    },
    scene,
  );
  shadeInner.position.y = by;
  attach(shadeInner, enamelIn);

  const rimBead = CreateTorus(
    "fu_lamp_shade_rim",
    { diameter: 0.33, thickness: 0.006, tessellation: 40 },
    scene,
  );
  rimBead.position.y = by + 0.004;
  attach(rimBead, bakelite);

  // 5. Pear-shaped Edison bulb glass & inner glowing horseshoe tungsten filament
  // Named `fu_bulb_*` so VigilWrongness automatically drives power-cut & sag dimming on them!
  const glassBulb = CreateLathe(
    "fu_bulb_glass",
    {
      shape: [
        new Vector3(0.015, 0.058, 0),
        new Vector3(0.017, 0.044, 0),
        new Vector3(0.026, 0.022, 0),
        new Vector3(0.033, -0.004, 0),
        new Vector3(0.031, -0.028, 0),
        new Vector3(0.02, -0.045, 0),
        new Vector3(0.007, -0.053, 0),
        new Vector3(0, -0.056, 0),
      ],
      tessellation: 28,
      closed: true,
    },
    scene,
  );
  glassBulb.position.y = by;
  attach(glassBulb, bulbGlass);

  const filament = CreateTube(
    "fu_bulb_filament",
    {
      path: [
        new Vector3(-0.007, by + 0.034, 0),
        new Vector3(-0.011, by + 0.008, 0),
        new Vector3(-0.008, by - 0.018, 0),
        new Vector3(0, by - 0.026, 0),
        new Vector3(0.008, by - 0.018, 0),
        new Vector3(0.011, by + 0.008, 0),
        new Vector3(0.007, by + 0.034, 0),
      ],
      radius: 0.0022,
      tessellation: 6,
    },
    scene,
  );
  attach(filament, filamentMat);
}

/**
 * Image 10 (Sok's study & upstairs bedroom): Tucks the floating vintage suitcases cleanly flush
 * against their room walls (`prop_vintage_suitcase` in Sok's study sat 0.64 m out from the
 * Z = -27.37 north wall; `dress_bedroom_trunk` sat 0.18 m out from the Z = -30.57 wall).
 */
export function tuckSokSuitcasesToWall(container: AssetContainer): void {
  const shiftParent = (parentName: string, fallbackSuffix: string, deltaZ: number): void => {
    const parentNode = container.transformNodes.find((n) => n.name === parentName);
    if (parentNode) {
      parentNode.computeWorldMatrix(true);
      const pos = parentNode.getAbsolutePosition().clone();
      pos.z += deltaZ;
      parentNode.setAbsolutePosition(pos);
      parentNode.computeWorldMatrix(true);
      for (const child of parentNode.getChildMeshes(false)) child.computeWorldMatrix(true);
      return;
    }
    const moved = new Set<TransformNode>();
    for (const mesh of container.meshes) {
      if (!mesh.name.startsWith("vintage_suitcase_") || !mesh.name.endsWith(fallbackSuffix))
        continue;
      if (moved.has(mesh)) continue;
      moved.add(mesh);
      mesh.computeWorldMatrix(true);
      const pos = mesh.getAbsolutePosition().clone();
      pos.z += deltaZ;
      mesh.setAbsolutePosition(pos);
      mesh.computeWorldMatrix(true);
    }
  };
  // Sok's study north wall at Z = -27.37 (skirting at -27.36; suitcase back at -26.73 -> -27.33)
  shiftParent("prop_vintage_suitcase", ".001", -0.6);
  // Locked back-bedroom north wall at Z = -30.57 (skirting at -30.56; back at -30.38 -> -30.53)
  shiftParent("dress_bedroom_trunk", ".007", -0.15);
}
