import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import type { Scene } from "@babylonjs/core/scene";
import { TurnedWork, type Turn } from "@/shared/TurnedWork";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/**
 * Replaces Studio's simple geometric wall sconce (`sconce_*`), back-bedroom pendant
 * (`back_room_pendant_*`), and rear bathroom caged pendant (`bath_lamp_*`) with detailed,
 * realistic 1930s French-Indochine turned brass, fluted opaline/enamel glass, braided flex,
 * and glowing filament Edison bulbs.
 *
 * Preserves exact naming prefixes (`sconce_*`, `back_room_pendant_*`, `bath_lamp_*`) and the
 * `M_studio_bath_bulb` material pattern so `StudioLights` exclusions, brownouts, and bathroom
 * bulb flicker continue to work seamlessly.
 */
export function upgradeStudioLamps(
  scene: Scene,
  braidedTex?: Texture | null,
  braidedBump?: Texture | null,
): void {
  const tex = (id: VillageBrandId) => {
    const t = new Texture(
      villageBrandTextureUrl(id),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = 4;
    return t;
  };

  // Shared realistic antique brass material (real brushed/patinated PBR textures)
  const brass = new PBRMaterial("M_studio_lamp_antique_brass", scene);
  brass.albedoTexture = tex("al_brass_bc");
  brass.bumpTexture = tex("al_brass_n");
  brass.bumpTexture.level = 0.85;
  brass.metallicTexture = tex("al_brass_r");
  brass.useRoughnessFromMetallicTextureGreen = true;
  brass.useRoughnessFromMetallicTextureAlpha = false;
  brass.useMetallnessFromMetallicTextureBlue = false;
  brass.albedoColor = Color3.FromHexString("#cfb176").toLinearSpace();
  brass.metallic = 0.86;
  brass.roughness = 0.36;
  brass.environmentIntensity = 0.95;
  brass.enableSpecularAntiAliasing = true;
  brass.maxSimultaneousLights = 8;

  // Dark aged oxidized bronze/iron for industrial bathroom fixture hardware & wire guard
  const agedIron = new PBRMaterial("M_studio_lamp_aged_iron", scene);
  agedIron.albedoTexture = tex("vd_hardware_bc");
  agedIron.bumpTexture = tex("vd_hardware_n");
  agedIron.bumpTexture.level = 0.9;
  agedIron.metallicTexture = tex("vd_hardware_r");
  agedIron.useRoughnessFromMetallicTextureGreen = true;
  agedIron.useRoughnessFromMetallicTextureAlpha = false;
  agedIron.useMetallnessFromMetallicTextureBlue = false;
  agedIron.albedoColor = Color3.FromHexString("#6a645a").toLinearSpace();
  agedIron.metallic = 0.78;
  agedIron.roughness = 0.56;
  agedIron.environmentIntensity = 0.78;
  agedIron.enableSpecularAntiAliasing = true;
  agedIron.maxSimultaneousLights = 8;

  // Vintage woven braided cloth flex cord
  const cord = new PBRMaterial("M_studio_lamp_braided_cord", scene);
  if (braidedTex) {
    cord.albedoTexture = braidedTex;
    cord.albedoColor = Color3.White();
  } else {
    cord.albedoColor = Color3.FromHexString("#2b211a").toLinearSpace();
  }
  if (braidedBump) {
    cord.bumpTexture = braidedBump;
    cord.bumpTexture.level = 0.5;
  }
  cord.roughness = 0.88;
  cord.metallic = 0;
  cord.maxSimultaneousLights = 8;

  // Dark molded Bakelite socket body
  const bakelite = new PBRMaterial("M_studio_lamp_bakelite", scene);
  bakelite.albedoColor = Color3.FromHexString("#1e1a16").toLinearSpace();
  bakelite.roughness = 0.28;
  bakelite.metallic = 0.05;
  bakelite.clearCoat.isEnabled = true;
  bakelite.clearCoat.intensity = 0.5;
  bakelite.clearCoat.roughness = 0.2;
  bakelite.maxSimultaneousLights = 8;

  upgradeWritingWallSconce(scene, brass, bakelite, tex);
  upgradeBackRoomPendant(scene, brass, cord, bakelite, tex);
  upgradeBathroomPendant(scene, brass, agedIron, cord, bakelite, tex);
}

/**
 * 1. Front studio writing wall sconce (`sconce_*`, Image 6):
 *    Wall at X = 0.000, rosette center (0, 1.62, -2.15), shade/bulb axis (-0.21, Y, -2.15).
 */
function upgradeWritingWallSconce(
  scene: Scene,
  brass: PBRMaterial,
  bakelite: PBRMaterial,
  tex: (id: VillageBrandId) => Texture,
): void {
  const oldNames = ["sconce_rosette", "sconce_gooseneck", "sconce_shade", "sconce_bulb"];
  const oldRosette = scene.getMeshByName("sconce_rosette");
  const oldShade = scene.getMeshByName("sconce_shade");
  if (!oldRosette && !oldShade) return;

  // Anchor coordinates verified from ep1_area_studio.glb (wall at X = 0, extending along -X)
  let wallX = 0.0;
  let rosY = 1.62;
  let rosZ = -2.15;
  if (oldRosette) {
    oldRosette.computeWorldMatrix(true);
    const b = oldRosette.getBoundingInfo().boundingBox;
    wallX = b.maximumWorld.x;
    rosY = b.centerWorld.y;
    rosZ = b.centerWorld.z;
  }
  let shadeX = wallX - 0.21;
  let shadeZ = rosZ;
  if (oldShade) {
    oldShade.computeWorldMatrix(true);
    const b = oldShade.getBoundingInfo().boundingBox;
    shadeX = b.centerWorld.x;
    shadeZ = b.centerWorld.z;
  }

  for (const name of oldNames) {
    const m = scene.getMeshByName(name);
    if (m) m.dispose(false, false);
  }

  // ---- A. Turned stepped antique brass wall escutcheon/rosette + 3 recessed screw heads
  const rosWork = new TurnedWork(true);
  const rosProfile: Turn[] = [
    [0, 0, 0],
    [0.058, 0, 0.1],
    [0.059, 0.005, 0.2],
    [0.055, 0.011, 0.32],
    [0.048, 0.014, 0.44],
    [0.044, 0.019, 0.56],
    [0.032, 0.023, 0.7],
    [0.021, 0.027, 0.82],
    [0.017, 0.035, 0.94],
    [0, 0.036, 1.0],
  ];
  rosWork.lathe(rosProfile, Vector3.Zero(), { segments: 48, repeats: 2 });
  // 3 dome-head mounting screws on the escutcheon flange
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    rosWork.ball(
      v3(Math.cos(a) * 0.045, 0.014, Math.sin(a) * 0.045),
      v3(0.0042, 0.0028, 0.0042),
      Vector3.Up(),
      6,
      10,
    );
  }
  // Rotate +Y (out from wall) onto -X (into studio room) and place on wall at (wallX, rosY, rosZ)
  const rotWall = Matrix.RotationZ(Math.PI / 2);
  rosWork.reshape(
    (p) => Vector3.TransformCoordinates(p, rotWall).addInPlaceFromFloats(wallX, rosY, rosZ),
    (n) => Vector3.TransformNormal(n, rotWall),
  );
  const rosette = rosWork.build("sconce_rosette", scene);
  rosette.material = brass;
  rosette.isPickable = false;

  // ---- B. Graceful smooth swan-neck brass arm + knuckle joint + vented shade-fitter gallery
  const armWork = new TurnedWork(true);
  const dx = shadeX - wallX; // ~ -0.21
  const armPts: Vector3[] = [];
  const p0 = v3(wallX - 0.028, rosY, rosZ);
  const p1 = v3(wallX + dx * 0.34, rosY + 0.048, rosZ);
  const p2 = v3(wallX + dx * 0.86, rosY + 0.056, rosZ);
  const p3 = v3(shadeX, rosY - 0.008, shadeZ);
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const u = 1 - t;
    // Cubic Bezier for a crisp, sweeping antique gooseneck arc (zero kinks!)
    armPts.push(
      p0
        .scale(u * u * u)
        .addInPlace(p1.scale(3 * u * u * t))
        .addInPlace(p2.scale(3 * u * t * t))
        .addInPlace(p3.scale(t * t * t)),
    );
  }
  armWork.rod(armPts, (t) => 0.0086 - t * 0.0012, 0.14, 16);

  // Turned decorative mid-arm knuckle collar + wing-nut adjuster at apex
  const jointAt = armPts[14];
  armWork.ball(jointAt, v3(0.014, 0.014, 0.016), v3(0, 0, 1), 10, 16);
  armWork.rod([jointAt.add(v3(0, 0, -0.02)), jointAt.add(v3(0, 0, 0.02))], 0.0045, 0.05, 8);
  // Wing-nut paddle on the front (+Z) side of the knuckle
  armWork.bar(
    [jointAt.add(v3(-0.011, 0, 0.022)), jointAt.add(v3(0.011, 0, 0.022))],
    0.008,
    0.003,
    v3(0, 1, 0),
    0.05,
  );

  // Stepped turned antique brass shade-fitter gallery cup + 3 knurled shade-retaining thumbscrews
  const fitterY = rosY - 0.006;
  const fitterProfile: Turn[] = [
    [0.011, 0.016, 0.0],
    [0.016, 0.012, 0.12],
    [0.022, 0.002, 0.28],
    [0.032, -0.006, 0.45],
    [0.036, -0.016, 0.65],
    [0.039, -0.024, 0.85],
    [0.037, -0.028, 1.0],
  ];
  armWork.lathe(fitterProfile, v3(shadeX, fitterY, shadeZ), { segments: 36, repeats: 2 });
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.4;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    const sIn = v3(shadeX + ca * 0.036, fitterY - 0.021, shadeZ + sa * 0.036);
    const sOut = v3(shadeX + ca * 0.048, fitterY - 0.021, shadeZ + sa * 0.048);
    armWork.rod([sIn, sOut], 0.0022, 0.04, 6);
    armWork.ball(sOut, v3(0.0042, 0.0042, 0.0042), Vector3.Up(), 6, 8);
  }
  // Fine antique brass decorative rim trim ring hugging the shade's flared bottom lip
  const rimY = rosY - 0.114;
  const rimRing: Vector3[] = [];
  for (let k = 0; k <= 48; k++) {
    const a = (k / 48) * Math.PI * 2;
    rimRing.push(v3(shadeX + Math.cos(a) * 0.088, rimY, shadeZ + Math.sin(a) * 0.088));
  }
  armWork.rod(rimRing, 0.0024, 0.12, 8);

  const gooseneck = armWork.build("sconce_gooseneck", scene);
  gooseneck.material = brass;
  gooseneck.isPickable = false;

  // ---- C. Fluted vintage milk-glass / opaline tulip bell shade (high-segment smooth glaze!)
  const shadeMat = new PBRMaterial("M_studio_sconce_opaline", scene);
  shadeMat.albedoTexture = tex("vp_china_bc");
  shadeMat.bumpTexture = tex("vp_china_n");
  shadeMat.bumpTexture.level = 0.28;
  shadeMat.albedoColor = Color3.FromHexString("#f4ead6").toLinearSpace();
  shadeMat.emissiveColor = Color3.FromHexString("#ffba6a").toLinearSpace();
  shadeMat.emissiveIntensity = 0.42;
  shadeMat.roughness = 0.22;
  shadeMat.metallic = 0.0;
  shadeMat.backFaceCulling = false;
  shadeMat.clearCoat.isEnabled = true;
  shadeMat.clearCoat.intensity = 0.72;
  shadeMat.clearCoat.roughness = 0.12;
  shadeMat.environmentIntensity = 0.85;
  shadeMat.enableSpecularAntiAliasing = true;
  shadeMat.maxSimultaneousLights = 8;

  const shadeWork = new TurnedWork(true);
  const shadeTopY = fitterY - 0.018;
  // Classic 1930s French fluted milk-glass tulip bell profile (double-walled lip)
  const shadeProfile: Turn[] = [
    [0.032, 0.0, 0.0],
    [0.035, -0.014, 0.14],
    [0.044, -0.032, 0.3],
    [0.058, -0.054, 0.5],
    [0.074, -0.074, 0.72],
    [0.086, -0.088, 0.88],
    [0.089, -0.094, 0.96],
    [0.086, -0.098, 1.0],
    [0.081, -0.094, 0.95], // inner translucent shell
    [0.068, -0.074, 0.72],
    [0.052, -0.052, 0.5],
    [0.038, -0.028, 0.25],
    [0.028, -0.004, 0.05],
  ];
  shadeWork.lathe(shadeProfile, v3(shadeX, shadeTopY, shadeZ), {
    segments: 64,
    repeats: 2,
    // Crisp 16-flute scalloped milk-glass ribbing widening gracefully down the bell
    swell: (round, py) => {
      const drop = Math.max(0, Math.min(1, -py / 0.094));
      return 0.0026 * drop * Math.sin(drop * Math.PI * 0.9) * Math.cos(round * Math.PI * 32);
    },
  });
  const shade = shadeWork.build("sconce_shade", scene);
  shade.material = shadeMat;
  shade.isPickable = false;

  // ---- D. Edison porcelain/bakelite socket + pear-shaped glowing filament bulb
  const bulbMat = new PBRMaterial("M_studio_sconce_bulb", scene);
  bulbMat.albedoColor = Color3.FromHexString("#fff4dc").toLinearSpace();
  bulbMat.emissiveColor = Color3.FromHexString("#ffcf82").toLinearSpace();
  bulbMat.emissiveIntensity = 1.9;
  bulbMat.roughness = 0.1;
  bulbMat.metallic = 0.02;
  bulbMat.clearCoat.isEnabled = true;
  bulbMat.clearCoat.intensity = 0.9;
  bulbMat.clearCoat.roughness = 0.06;
  bulbMat.maxSimultaneousLights = 8;

  const bulbWork = new TurnedWork(true);
  const bulbTopY = shadeTopY - 0.012;
  const bulbProfile: Turn[] = [
    [0.011, 0.0, 0],
    [0.012, -0.014, 0.15],
    [0.015, -0.026, 0.3],
    [0.023, -0.044, 0.55],
    [0.025, -0.058, 0.75],
    [0.02, -0.072, 0.9],
    [0.009, -0.08, 0.97],
    [0.0, -0.082, 1.0],
  ];
  bulbWork.lathe(bulbProfile, v3(shadeX, bulbTopY, shadeZ), { segments: 28, repeats: 1 });
  const bulb = bulbWork.build("sconce_bulb", scene);
  bulb.material = bulbMat;
  bulb.isPickable = false;

  // Bakelite socket ring tucked inside the fitter gallery
  const sockWork = new TurnedWork(true);
  sockWork.lathe(
    [
      [0.016, 0.0, 0],
      [0.017, -0.022, 0.7],
      [0.013, -0.026, 1.0],
    ],
    v3(shadeX, shadeTopY + 0.004, shadeZ),
    { segments: 24, repeats: 1 },
  );
  const sock = sockWork.build("sconce_socket", scene);
  sock.material = bakelite;
  sock.isPickable = false;
}

/**
 * 2. Back bedroom ceiling pendant (`back_room_pendant_*`):
 *    Turned brass ceiling rose, braided cloth flex, rolled-edge vintage enamel coolie shade,
 *    brass/bakelite key-switch lampholder, and pear-shaped clear glass Edison bulb (off).
 */
function upgradeBackRoomPendant(
  scene: Scene,
  brass: PBRMaterial,
  cord: PBRMaterial,
  bakelite: PBRMaterial,
  tex: (id: VillageBrandId) => Texture,
): void {
  const oldShade = scene.getMeshByName("back_room_pendant_shade");
  const oldFlex = scene.getMeshByName("back_room_pendant_flex");
  if (!oldShade || !oldFlex) return;

  oldShade.computeWorldMatrix(true);
  oldFlex.computeWorldMatrix(true);
  const sb = oldShade.getBoundingInfo().boundingBox;
  const fb = oldFlex.getBoundingInfo().boundingBox;
  const cx = sb.centerWorld.x;
  const cz = sb.centerWorld.z;
  const ceilY = fb.maximumWorld.y;
  const shadeTopY = sb.maximumWorld.y;

  for (const name of [
    "back_room_pendant_flex",
    "back_room_pendant_shade",
    "back_room_pendant_holder",
    "back_room_pendant_bulb",
  ]) {
    scene.getMeshByName(name)?.dispose(false, false);
  }

  // Braided ceiling flex + ceiling rose
  const flexWork = new TurnedWork(true);
  flexWork.rod([v3(cx, ceilY - 0.02, cz), v3(cx, shadeTopY + 0.025, cz)], 0.0038, 0.08, 12);
  const flex = flexWork.build("back_room_pendant_flex", scene);
  flex.material = cord;
  flex.isPickable = false;

  // Turned brass ceiling rose + shade fitter collar + brass lampholder barrel & thumb-switch key
  const hwWork = new TurnedWork(true);
  hwWork.lathe(
    [
      [0.056, 0.0, 0],
      [0.054, -0.012, 0.3],
      [0.04, -0.024, 0.65],
      [0.016, -0.032, 0.9],
      [0.008, -0.04, 1.0],
    ],
    v3(cx, ceilY, cz),
    { segments: 36, repeats: 2 },
  );
  hwWork.lathe(
    [
      [0.01, 0.034, 0],
      [0.016, 0.024, 0.25],
      [0.024, 0.008, 0.5],
      [0.028, -0.004, 0.75],
      [0.02, -0.012, 1.0],
    ],
    v3(cx, shadeTopY, cz),
    { segments: 32, repeats: 1 },
  );
  // Decorative brass edge rim around bottom lip of coolie shade
  const rimRing: Vector3[] = [];
  for (let k = 0; k <= 48; k++) {
    const a = (k / 48) * Math.PI * 2;
    rimRing.push(v3(cx + Math.cos(a) * 0.146, shadeTopY - 0.098, cz + Math.sin(a) * 0.146));
  }
  hwWork.rod(rimRing, 0.0028, 0.12, 8);
  const hw = hwWork.build("back_room_pendant_hardware", scene);
  hw.material = brass;
  hw.isPickable = false;

  // Vintage cream-white vitreous enamel coolie shade (56-seg smooth rolled lip)
  const enamelMat = new PBRMaterial("M_studio_back_pendant_enamel", scene);
  enamelMat.albedoTexture = tex("vp_china_bc");
  enamelMat.bumpTexture = tex("vp_china_n");
  enamelMat.bumpTexture.level = 0.24;
  enamelMat.albedoColor = Color3.FromHexString("#dcd5c3").toLinearSpace();
  enamelMat.roughness = 0.24;
  enamelMat.metallic = 0.04;
  enamelMat.backFaceCulling = false;
  enamelMat.clearCoat.isEnabled = true;
  enamelMat.clearCoat.intensity = 0.75;
  enamelMat.clearCoat.roughness = 0.14;
  enamelMat.environmentIntensity = 0.82;
  enamelMat.enableSpecularAntiAliasing = true;
  enamelMat.maxSimultaneousLights = 8;

  const shadeWork = new TurnedWork(true);
  shadeWork.lathe(
    [
      [0.022, 0.004, 0.0],
      [0.026, -0.014, 0.12],
      [0.054, -0.042, 0.34],
      [0.096, -0.07, 0.62],
      [0.132, -0.088, 0.84],
      [0.148, -0.096, 0.96],
      [0.145, -0.102, 1.0],
      [0.134, -0.096, 0.92],
      [0.094, -0.074, 0.62],
      [0.048, -0.044, 0.34],
      [0.02, -0.012, 0.1],
    ],
    v3(cx, shadeTopY, cz),
    { segments: 56, repeats: 2 },
  );
  const shade = shadeWork.build("back_room_pendant_shade", scene);
  shade.material = enamelMat;
  shade.isPickable = false;

  // Bakelite lampholder + unlit clear glass Edison bulb
  const holderWork = new TurnedWork(true);
  holderWork.lathe(
    [
      [0.018, -0.008, 0],
      [0.021, -0.024, 0.35],
      [0.019, -0.056, 0.8],
      [0.015, -0.064, 1.0],
    ],
    v3(cx, shadeTopY, cz),
    { segments: 24, repeats: 1 },
  );
  const holder = holderWork.build("back_room_pendant_holder", scene);
  holder.material = bakelite;
  holder.isPickable = false;

  const bulbGlass = new PBRMaterial("M_studio_back_pendant_bulb", scene);
  bulbGlass.albedoColor = Color3.FromHexString("#cfd2cc").toLinearSpace();
  bulbGlass.roughness = 0.08;
  bulbGlass.metallic = 0.04;
  bulbGlass.alpha = 0.42;
  bulbGlass.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  bulbGlass.clearCoat.isEnabled = true;
  bulbGlass.clearCoat.intensity = 0.95;
  bulbGlass.clearCoat.roughness = 0.05;
  bulbGlass.environmentIntensity = 1.05;
  bulbGlass.maxSimultaneousLights = 8;

  const bulbWork = new TurnedWork(true);
  bulbWork.lathe(
    [
      [0.013, -0.06, 0],
      [0.016, -0.074, 0.2],
      [0.028, -0.098, 0.58],
      [0.03, -0.114, 0.78],
      [0.022, -0.13, 0.92],
      [0.009, -0.138, 0.98],
      [0, -0.14, 1.0],
    ],
    v3(cx, shadeTopY, cz),
    { segments: 28, repeats: 1 },
  );
  const bulb = bulbWork.build("back_room_pendant_bulb", scene);
  bulb.material = bulbGlass;
  bulb.isPickable = false;
}

/**
 * 3. Bathroom caged vintage green-enamel pendant (`bath_lamp_*`):
 *    Keeps `bath_lamp_*` mesh prefix & `M_studio_bath_bulb` material name so `StudioLights`
 *    bath-bulb flicker, dimming, and shadow-exclusion rules continue working automatically!
 */
function upgradeBathroomPendant(
  scene: Scene,
  brass: PBRMaterial,
  agedIron: PBRMaterial,
  cord: PBRMaterial,
  bakelite: PBRMaterial,
  tex: (id: VillageBrandId) => Texture,
): void {
  const oldShade = scene.getMeshByName("bath_lamp_shade");
  const oldCord = scene.getMeshByName("bath_lamp_cord");
  if (!oldShade || !oldCord) return;

  oldShade.computeWorldMatrix(true);
  oldCord.computeWorldMatrix(true);
  const sb = oldShade.getBoundingInfo().boundingBox;
  const cb = oldCord.getBoundingInfo().boundingBox;
  const cx = sb.centerWorld.x;
  const cz = sb.centerWorld.z;
  const ceilY = cb.maximumWorld.y;
  const shadeTopY = sb.maximumWorld.y;

  // Preserve original bath bulb emissive base colour if present
  const oldBulb = scene.getMeshByName("bath_lamp_bulb");
  const oldBulbEmissive =
    oldBulb?.material instanceof PBRMaterial
      ? oldBulb.material.emissiveColor.clone()
      : Color3.FromHexString("#ffca74").toLinearSpace().scale(2.4);

  for (const m of scene.meshes.slice()) {
    if (/^bath_lamp_/.test(m.name)) m.dispose(false, false);
  }

  // Braided cord
  const cordWork = new TurnedWork(true);
  cordWork.rod([v3(cx, ceilY - 0.02, cz), v3(cx, shadeTopY + 0.022, cz)], 0.004, 0.08, 12);
  const cordMesh = cordWork.build("bath_lamp_cord", scene);
  cordMesh.material = cord;
  cordMesh.isPickable = false;

  // Weathered forest-green industrial vitreous enamel bell hood with realistic wear
  const greenEnamel = new PBRMaterial("M_studio_bath_enamel_green", scene);
  greenEnamel.albedoTexture = tex("vp_paint_bc");
  greenEnamel.bumpTexture = tex("vp_paint_n");
  greenEnamel.bumpTexture.level = 0.35;
  greenEnamel.metallicTexture = tex("vp_paint_r");
  greenEnamel.useRoughnessFromMetallicTextureGreen = true;
  greenEnamel.useRoughnessFromMetallicTextureAlpha = false;
  greenEnamel.useMetallnessFromMetallicTextureBlue = false;
  greenEnamel.albedoColor = Color3.FromHexString("#204736").toLinearSpace();
  greenEnamel.roughness = 0.3;
  greenEnamel.metallic = 0.08;
  greenEnamel.backFaceCulling = false;
  greenEnamel.clearCoat.isEnabled = true;
  greenEnamel.clearCoat.intensity = 0.68;
  greenEnamel.clearCoat.roughness = 0.16;
  greenEnamel.environmentIntensity = 0.85;
  greenEnamel.enableSpecularAntiAliasing = true;
  greenEnamel.maxSimultaneousLights = 8;

  const shadeWork = new TurnedWork(true);
  shadeWork.lathe(
    [
      [0.02, 0.006, 0.0],
      [0.028, -0.012, 0.14],
      [0.056, -0.036, 0.36],
      [0.098, -0.068, 0.66],
      [0.132, -0.088, 0.88],
      [0.14, -0.095, 0.96],
      [0.136, -0.101, 1.0],
      [0.124, -0.094, 0.92],
      [0.088, -0.072, 0.64],
      [0.044, -0.04, 0.32],
      [0.018, -0.012, 0.1],
    ],
    v3(cx, shadeTopY, cz),
    { segments: 56, repeats: 2 },
  );
  const shade = shadeWork.build("bath_lamp_shade", scene);
  shade.material = greenEnamel;
  shade.isPickable = false;

  // Ceiling canopy + brass neck collar + bakelite waterproof socket
  const holderWork = new TurnedWork(true);
  holderWork.lathe(
    [
      [0.018, -0.006, 0],
      [0.021, -0.022, 0.35],
      [0.019, -0.055, 0.8],
      [0.015, -0.062, 1.0],
    ],
    v3(cx, shadeTopY, cz),
    { segments: 24, repeats: 1 },
  );
  const holder = holderWork.build("bath_lamp_holder", scene);
  holder.material = bakelite;
  holder.isPickable = false;

  // Detailed 8-rib industrial iron bulb guard cage + horizontal reinforcing rings + ceiling canopy
  const cageWork = new TurnedWork(true);
  cageWork.lathe(
    [
      [0.052, 0.0, 0],
      [0.048, -0.014, 0.35],
      [0.032, -0.026, 0.72],
      [0.012, -0.034, 1.0],
    ],
    v3(cx, ceilY, cz),
    { segments: 32, repeats: 1 },
  );
  const cageTop = shadeTopY - 0.055;
  const cageBot = shadeTopY - 0.168;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    cageWork.rod(
      [
        v3(cx + ca * 0.026, cageTop, cz + sa * 0.026),
        v3(cx + ca * 0.048, cageTop - 0.024, cz + sa * 0.048),
        v3(cx + ca * 0.054, cageTop - 0.062, cz + sa * 0.054),
        v3(cx + ca * 0.044, cageTop - 0.095, cz + sa * 0.044),
        v3(cx + ca * 0.014, cageBot, cz + sa * 0.014),
      ],
      0.0021,
      0.08,
      6,
    );
  }
  for (const [ry, rad] of [
    [cageTop - 0.012, 0.04],
    [cageTop - 0.062, 0.054],
    [cageBot, 0.015],
  ] as const) {
    const ringPts: Vector3[] = [];
    for (let k = 0; k <= 32; k++) {
      const a = (k / 32) * Math.PI * 2;
      ringPts.push(v3(cx + Math.cos(a) * rad, ry, cz + Math.sin(a) * rad));
    }
    cageWork.rod(ringPts, 0.0023, 0.08, 6);
  }
  const cage = cageWork.build("bath_lamp_cage_0", scene);
  cage.material = agedIron;
  cage.isPickable = false;

  // Turned brass neck collar
  const neckWork = new TurnedWork(true);
  neckWork.lathe(
    [
      [0.01, 0.03, 0],
      [0.017, 0.018, 0.35],
      [0.026, 0.004, 0.7],
      [0.024, -0.008, 1.0],
    ],
    v3(cx, shadeTopY, cz),
    { segments: 28, repeats: 1 },
  );
  const neck = neckWork.build("bath_lamp_collar", scene);
  neck.material = brass;
  neck.isPickable = false;

  // Pear-shaped glowing vintage Edison bulb (material name matches /bath_bulb/i for StudioLights!)
  const bulbMat = new PBRMaterial("M_studio_bath_bulb", scene);
  bulbMat.albedoColor = Color3.FromHexString("#fff1d0").toLinearSpace();
  bulbMat.emissiveColor = oldBulbEmissive;
  bulbMat.roughness = 0.1;
  bulbMat.metallic = 0.02;
  bulbMat.clearCoat.isEnabled = true;
  bulbMat.clearCoat.intensity = 0.9;
  bulbMat.clearCoat.roughness = 0.06;
  bulbMat.maxSimultaneousLights = 8;

  const bulbWork = new TurnedWork(true);
  bulbWork.lathe(
    [
      [0.013, -0.058, 0],
      [0.016, -0.072, 0.2],
      [0.028, -0.098, 0.56],
      [0.03, -0.114, 0.76],
      [0.022, -0.132, 0.92],
      [0.01, -0.142, 0.98],
      [0, -0.145, 1.0],
    ],
    v3(cx, shadeTopY, cz),
    { segments: 28, repeats: 1 },
  );
  const bulb = bulbWork.build("bath_lamp_bulb", scene);
  bulb.material = bulbMat;
  bulb.isPickable = false;
}
