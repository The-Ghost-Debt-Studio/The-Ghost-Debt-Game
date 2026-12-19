import type { AssetContainer } from "@babylonjs/core/assetContainer";
import { Constants } from "@babylonjs/core/Engines/constants";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Matrix, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { FLAME_COLOR } from "@/render/renderSetup";
import { TurnedWork, type Turn } from "@/shared/TurnedWork";
import { villageBrandTextureUrl, type VillageBrandId } from "../village/VillageBrandLibrary";

export interface KeroseneLampMaterials {
  brass: PBRMaterial;
  glass: PBRMaterial;
  flame: PBRMaterial;
}

const v3 = (x: number, y: number, z: number): Vector3 => new Vector3(x, y, z);

/**
 * Compact physical flame height bounds (metres above lamp foot):
 * Keeps every lamp sleek, realistic, and compact (~22–24 cm total height, ~8.8 cm wide)
 * whether mounted on a narrow corridor/study wall bracket or resting on a table.
 */
const COMPACT_MIN_FLAME_H = 0.14;
const COMPACT_MAX_FLAME_H = 0.185;

/** Creates realistic PBR dark antique patina brass, crystal-clear blown glass, and warm flame materials. */
export function createKeroseneLampMaterials(
  scene: Scene,
  prefix = "M_ep1_brass_oil_lamp",
  maxLights = 8,
): KeroseneLampMaterials {
  const existingBrass = scene.getMaterialByName(`${prefix}_brass`);
  const existingGlass = scene.getMaterialByName(`${prefix}_glass`);
  const existingFlame = scene.getMaterialByName(`${prefix}_oil_flame`);
  if (
    existingBrass instanceof PBRMaterial &&
    existingGlass instanceof PBRMaterial &&
    existingFlame instanceof PBRMaterial
  ) {
    return { brass: existingBrass, glass: existingGlass, flame: existingFlame };
  }

  const tex = (id: VillageBrandId) => {
    const t = new Texture(
      villageBrandTextureUrl(id),
      scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    t.wrapU = t.wrapV = Texture.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = 8;
    return t;
  };

  // Rich aged 1930s Indochine dark patinated brass with crisp hammered micro-relief (never garish yellow)
  const brass = new PBRMaterial(`${prefix}_brass`, scene);
  brass.albedoTexture = tex("al_brass_bc");
  brass.bumpTexture = tex("al_brass_n");
  brass.bumpTexture.level = 0.92;
  brass.metallicTexture = tex("al_brass_r");
  brass.useRoughnessFromMetallicTextureGreen = true;
  brass.useRoughnessFromMetallicTextureAlpha = false;
  brass.useMetallnessFromMetallicTextureBlue = false;
  brass.albedoColor = Color3.FromHexString("#a4844c").toLinearSpace();
  brass.metallic = 0.85;
  brass.roughness = 0.42;
  brass.environmentIntensity = 0.82;
  brass.enableSpecularAntiAliasing = true;
  brass.maxSimultaneousLights = maxLights;

  // Crystal-clear hand-blown French Kosmos glass chimney (dark glass albedo + crisp Fresnel clearcoat
  // avoids diffuse milk-white washout under the close wick point light, matching HeldLamp glass)
  const glass = new PBRMaterial(`${prefix}_glass`, scene);
  glass.albedoColor = Color3.FromHexString("#2e271f").toLinearSpace();
  glass.emissiveColor = Color3.FromHexString("#381e08").toLinearSpace();
  glass.emissiveIntensity = 0.04;
  glass.metallic = 0.02;
  glass.roughness = 0.04;
  glass.alpha = 0.16;
  glass.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  glass.alphaMode = Constants.ALPHA_COMBINE;
  glass.backFaceCulling = true;
  glass.separateCullingPass = false;
  glass.needDepthPrePass = false;
  glass.disableDepthWrite = true;
  glass.clearCoat.isEnabled = true;
  glass.clearCoat.intensity = 0.92;
  glass.clearCoat.roughness = 0.04;
  glass.environmentIntensity = 1.15;
  glass.enableSpecularAntiAliasing = true;
  glass.maxSimultaneousLights = maxLights;

  // Warm paraffin wick teardrop flame core (name contains "flame" & "oil" for StudioLights tracking)
  const flame = new PBRMaterial(`${prefix}_oil_flame`, scene);
  flame.albedoColor = Color3.Black();
  flame.emissiveColor = FLAME_COLOR.scale(2.65);
  flame.disableLighting = true;
  flame.backFaceCulling = false;

  return { brass, glass, flame };
}

/**
 * Builds the 3 world-space meshes (`body`, `glass`, `flame`) of a compact, refined 1930s
 * French-Indochine miniature antique brass oil lamp (~22–24 cm tall, ~8.8 cm wide):
 * - Stepped weighted turned brass beaded saucer pedestal foot
 * - Compact 24-flute gadrooned antique brass oil fount with double shoulder molding, tight C-scroll
 *   finger ring handle, and angled kerosene filler cap
 * - Detailed Kosmos brass burner collar, knurled spoked wick-winder thumbwheel, pierced gallery
 *   crown with 16 fine spring prongs, slotted burner dome, and braided cotton wick stub
 * - Slender crystal-clear hand-blown French Kosmos glass chimney with subtle waisted bulb & rim
 * - Warm sculpted paraffin teardrop flame glowing cleanly inside the clear glass
 */
export function buildKeroseneTableLamp(
  scene: Scene,
  mats: KeroseneLampMaterials,
  opts: {
    bodyName: string;
    glassName: string;
    flameName: string;
    footWorld: Vector3;
    flameY: number;
    yaw?: number;
  },
): { body: Mesh; glass: Mesh; flame: Mesh; compactFlameY: number } {
  const rawFlameH = Math.max(0.11, opts.flameY - opts.footWorld.y);
  // Keep every wall-mounted and tabletop lamp authentically compact (~13.5–15.5 cm to flame,
  // ~21–24 cm total height) so it never looks oversized on wall brackets or small tables.
  const hFlame = Math.max(COMPACT_MIN_FLAME_H, Math.min(rawFlameH, COMPACT_MAX_FLAME_H));
  const rScale = hFlame * 0.84;
  const y = (f: number) => f * hFlame;
  const r = (f: number) => f * rScale;

  // ------------------------------------------------------------------ 1. Antique brass lamp body
  const bodyWork = new TurnedWork(true);

  // Stepped beaded foot -> compact waisted stem -> refined 24-flute brass fount -> Kosmos burner
  const pedestalAndFount: Turn[] = [
    [0, y(0.0), 1.0],
    [r(0.28), y(0.0), 0.99],
    [r(0.292), y(0.012), 0.97],
    [r(0.278), y(0.026), 0.95],
    [r(0.232), y(0.042), 0.92],
    [r(0.244), y(0.052), 0.9], // stepped foot bead
    [r(0.195), y(0.068), 0.87],
    [r(0.125), y(0.102), 0.83],
    [r(0.095), y(0.135), 0.79],
    [r(0.118), y(0.154), 0.76], // turned central knop ring
    [r(0.092), y(0.175), 0.73],
    [r(0.122), y(0.215), 0.69],
    [r(0.242), y(0.275), 0.62], // compact lower belly swell
    [r(0.326), y(0.355), 0.54],
    [r(0.348), y(0.45), 0.45], // widest gadrooned fount waist (~8.8 cm diameter)
    [r(0.332), y(0.545), 0.36],
    [r(0.268), y(0.63), 0.28],
    [r(0.192), y(0.685), 0.22], // crisp double-beaded shoulder molding
    [r(0.208), y(0.702), 0.2],
    [r(0.178), y(0.72), 0.18],
    [r(0.16), y(0.768), 0.14], // threaded brass Kosmos collar
    [r(0.192), y(0.788), 0.12], // pierced gallery tray flange
    [r(0.202), y(0.812), 0.1],
    [r(0.176), y(0.822), 0.08],
    [r(0.136), y(0.842), 0.06], // pierced burner dome
    [r(0.108), y(0.888), 0.03],
    [r(0.066), y(0.922), 0.015],
    [r(0.038), y(0.938), 0.005],
    [0, y(0.938), 0.0],
  ];

  bodyWork.lathe(pedestalAndFount, Vector3.Zero(), {
    segments: 60,
    repeats: 2,
    // Fine 24-flute gadrooned classical ribbing across the oil reservoir (y 0.27..0.64)
    swell: (round, py) => {
      const fy = py / hFlame;
      if (fy < 0.27 || fy > 0.64) return 0;
      const env = Math.sin(((fy - 0.27) / 0.37) * Math.PI);
      return r(0.011) * env * Math.cos(round * Math.PI * 48);
    },
  });

  // 16 fine curved brass spring gallery prongs rising from the burner rim to cradle the glass chimney
  const prongs = 16;
  for (let i = 0; i < prongs; i++) {
    const a = (i / prongs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    bodyWork.rod(
      [
        v3(ca * r(0.182), y(0.812), sa * r(0.182)),
        v3(ca * r(0.188), y(0.865), sa * r(0.188)),
        v3(ca * r(0.178), y(0.925), sa * r(0.178)),
        v3(ca * r(0.192), y(0.955), sa * r(0.192)),
      ],
      r(0.0068),
      0.15,
      5,
    );
  }

  // Refined tight C-scroll brass finger-ring handle tucked neatly against the -X side of the fount
  const handlePts: Vector3[] = [
    v3(-r(0.23), y(0.64), 0),
    v3(-r(0.37), y(0.655), 0),
    v3(-r(0.445), y(0.56), 0),
    v3(-r(0.45), y(0.435), 0),
    v3(-r(0.405), y(0.325), 0),
    v3(-r(0.32), y(0.265), 0),
    v3(-r(0.205), y(0.265), 0),
  ];
  bodyWork.bar(handlePts, r(0.032), r(0.012), v3(0, 0, 1), 0.22);
  // Delicate scrolled thumb-rest spur on top of the finger handle
  bodyWork.rod(
    [v3(-r(0.355), y(0.655), 0), v3(-r(0.4), y(0.7), 0), v3(-r(0.435), y(0.692), 0)],
    r(0.01),
    0.1,
    6,
  );

  // Angled kerosene filler neck & knurled brass screw cap on the +X shoulder of the fount
  const fillAngle = 0.55;
  const fillStart = v3(Math.cos(fillAngle) * r(0.23), y(0.61), Math.sin(fillAngle) * r(0.23));
  const fillTip = v3(Math.cos(fillAngle) * r(0.3), y(0.685), Math.sin(fillAngle) * r(0.3));
  bodyWork.rod([fillStart, fillTip], r(0.032), 0.14, 14);
  bodyWork.ball(
    fillTip,
    v3(r(0.04), r(0.02), r(0.04)),
    v3(Math.cos(fillAngle) * 0.65, 0.76, Math.sin(fillAngle) * 0.65),
    10,
    14,
  );

  // Mechanical brass wick-raiser horizontal shaft + spoked knurled thumbwheel gear
  const winderA = -0.35;
  const wdx = Math.cos(winderA);
  const wdz = Math.sin(winderA);
  const wStart = v3(wdx * r(0.15), y(0.842), wdz * r(0.15));
  const wEnd = v3(wdx * r(0.295), y(0.842), wdz * r(0.295));
  bodyWork.rod([wStart, wEnd], r(0.012), 0.12, 8);
  const wheelNormal = v3(wdx, 0, wdz);
  const wheelU = v3(-wdz, 0, wdx);
  const wheelRing: Vector3[] = [];
  for (let k = 0; k <= 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    wheelRing.push(
      wEnd
        .add(wheelU.scale(Math.cos(a) * r(0.044)))
        .addInPlaceFromFloats(0, Math.sin(a) * r(0.044), 0),
    );
  }
  bodyWork.rod(wheelRing, r(0.009), 0.08, 6);
  // 4 delicate spokes inside the brass wick-adjuster thumbwheel
  for (let s = 0; s < 4; s++) {
    const a = (s / 4) * Math.PI;
    const d = wheelU
      .scale(Math.cos(a) * r(0.042))
      .addInPlaceFromFloats(0, Math.sin(a) * r(0.042), 0);
    bodyWork.rod([wEnd.subtract(d), wEnd.add(d)], r(0.0055), 0.05, 4);
  }
  bodyWork.ball(wEnd, v3(r(0.017), r(0.017), r(0.017)), wheelNormal, 6, 10);

  // Flat braided cotton wick stub emerging cleanly out of the slotted brass dome
  bodyWork.bar([v3(0, y(0.92), 0), v3(0, y(0.968), 0)], r(0.052), r(0.014), v3(0, 0, 1), 0.05);

  // ------------------------------------------------------------------ 2. Slender crystal-clear Kosmos glass chimney
  const glassWork = new TurnedWork(true);
  const chimneyOuter: Turn[] = [
    [r(0.165), y(0.822), 1.0], // seated cleanly inside the 16 brass gallery prongs
    [r(0.168), y(0.88), 0.92],
    [r(0.214), y(0.96), 0.78], // slender graceful French Kosmos flame bulb (compact, never bulbous!)
    [r(0.228), y(1.035), 0.66],
    [r(0.212), y(1.115), 0.54],
    [r(0.155), y(1.2), 0.42],
    [r(0.12), y(1.29), 0.3], // crisp narrow chimney flue
    [r(0.114), y(1.41), 0.16],
    [r(0.118), y(1.505), 0.06],
    [r(0.132), y(1.555), 0.01], // delicate fire-polished top lip
    [r(0.124), y(1.56), 0.0],
  ];
  glassWork.lathe(chimneyOuter, Vector3.Zero(), {
    segments: 44,
    repeats: 2,
    // Subtle vertical optical rib on the clear glass bulb
    swell: (round, py) => {
      const fy = py / hFlame;
      if (fy <= 0.9 || fy >= 1.24) return 0;
      return r(0.0032) * Math.sin(((fy - 0.9) / 0.34) * Math.PI) * Math.cos(round * Math.PI * 24);
    },
  });

  // ------------------------------------------------------------------ 3. Glowing sculpted teardrop flame
  const flameWork = new TurnedWork(true);
  const flameProfile: Turn[] = [
    [0, y(0.955), 1.0],
    [r(0.027), y(0.975), 0.85],
    [r(0.036), y(1.005), 0.62],
    [r(0.03), y(1.045), 0.4],
    [r(0.016), y(1.09), 0.18],
    [0, y(1.132), 0.0],
  ];
  flameWork.lathe(flameProfile, Vector3.Zero(), { segments: 18, repeats: 1 });

  // Rotate around Y & position at `footWorld`
  const yaw = opts.yaw ?? 0.65;
  const rot = Matrix.RotationY(yaw);
  const placeWork = (work: TurnedWork) => {
    work.reshape(
      (p) => Vector3.TransformCoordinates(p, rot).addInPlace(opts.footWorld),
      (n) => Vector3.TransformNormal(n, rot),
    );
  };
  placeWork(bodyWork);
  placeWork(glassWork);
  placeWork(flameWork);

  const body = bodyWork.build(opts.bodyName, scene);
  body.material = mats.brass;
  body.isPickable = false;
  body.receiveShadows = true;

  const glass = glassWork.build(opts.glassName, scene);
  glass.material = mats.glass;
  glass.isPickable = false;
  glass.receiveShadows = false;

  const flame = flameWork.build(opts.flameName, scene);
  flame.material = mats.flame;
  flame.isPickable = false;
  flame.receiveShadows = false;

  return { body, glass, flame, compactFlameY: opts.footWorld.y + hFlame };
}

/**
 * Replaces EVERY `vintage_oil_lamp*` instance inside an `AssetContainer` (works identically
 * for Studio AND Village, before static batching!) with the compact, detailed antique brass &
 * crystal-clear glass Kosmos oil lamp, and upgrades wall-bracket reflectors to burnished brass.
 */
export function replaceVintageOilLampsInContainer(
  scene: Scene,
  container: AssetContainer,
  maxLights = 8,
): number {
  const bodies = container.meshes.filter(
    (m): m is Mesh =>
      m instanceof Mesh && !m.isDisposed() && /^vintage_oil_lamp(\.\d+)?$/.test(m.name),
  );
  if (!bodies.length) return 0;

  const mats = createKeroseneLampMaterials(scene, "M_ep1_brass_oil_lamp", maxLights);
  let replaced = 0;

  // Subtle tarnished antique brass/tin patina for wall-bracket reflectors (never flat grey or bright yellow)
  const reflectorMat = new PBRMaterial("M_ep1_wall_lamp_reflector_brass", scene);
  reflectorMat.albedoTexture = mats.brass.albedoTexture;
  reflectorMat.bumpTexture = mats.brass.bumpTexture;
  reflectorMat.metallicTexture = mats.brass.metallicTexture;
  reflectorMat.useRoughnessFromMetallicTextureGreen = true;
  reflectorMat.useRoughnessFromMetallicTextureAlpha = false;
  reflectorMat.useMetallnessFromMetallicTextureBlue = false;
  reflectorMat.albedoColor = Color3.FromHexString("#7b6747").toLinearSpace();
  reflectorMat.metallic = 0.86;
  reflectorMat.roughness = 0.36;
  reflectorMat.environmentIntensity = 0.72;
  reflectorMat.maxSimultaneousLights = maxLights;
  for (const m of container.meshes) {
    if (m instanceof Mesh && !m.isDisposed() && /_tin_reflector$/.test(m.name)) {
      m.material = reflectorMat;
    }
  }

  for (let idx = 0; idx < bodies.length; idx++) {
    const oldBody = bodies[idx];
    const suffix = oldBody.name.slice("vintage_oil_lamp".length); // "" or ".001" etc.
    const glassName = `vintage_oil_lamp_glass${suffix}`;
    const flameName = `vintage_oil_lamp_flame${suffix}`;
    const oldGlass = container.meshes.find(
      (m): m is Mesh => m instanceof Mesh && !m.isDisposed() && m.name === glassName,
    );
    const oldFlame = container.meshes.find(
      (m): m is Mesh => m instanceof Mesh && !m.isDisposed() && m.name === flameName,
    );

    oldBody.computeWorldMatrix(true);
    const bodyBox = oldBody.getBoundingInfo().boundingBox;
    const footWorld = new Vector3(
      bodyBox.centerWorld.x,
      bodyBox.minimumWorld.y,
      bodyBox.centerWorld.z,
    );

    let flameY = bodyBox.maximumWorld.y + 0.015;
    if (oldFlame) {
      oldFlame.computeWorldMatrix(true);
      flameY = oldFlame.getBoundingInfo().boundingBox.centerWorld.y;
    }

    const parent = oldBody.parent;
    const parentWorld = parent ? parent.computeWorldMatrix(true) : Matrix.Identity();
    const invParent = Matrix.Invert(parentWorld);

    // Dispose old meshes cleanly and remove them from container.meshes
    const toRemove = [oldBody, ...(oldGlass ? [oldGlass] : []), ...(oldFlame ? [oldFlame] : [])];
    for (const old of toRemove) {
      const i = container.meshes.indexOf(old);
      if (i >= 0) container.meshes.splice(i, 1);
      old.dispose(false, false);
    }

    // Build compact replacement in world space, then bake into `parent`'s local space so parenting
    // preserves animations like `fall_altar_lamp` or `mountSokLamp` with zero negative-scale flips.
    const built = buildKeroseneTableLamp(scene, mats, {
      bodyName: `vintage_oil_lamp${suffix}`,
      glassName,
      flameName,
      footWorld,
      flameY,
      yaw: 0.65 + idx * 0.9,
    });

    // Align any matching `light_flame_*` marker to the compact flame center so point-light glow
    // radiates directly out of the new wick rather than hovering above the compact chimney.
    for (const node of container.transformNodes) {
      if (!node.name.startsWith("light_flame_")) continue;
      node.computeWorldMatrix(true);
      const pos = node.getAbsolutePosition();
      if (
        Math.hypot(pos.x - footWorld.x, pos.z - footWorld.z) < 0.16 &&
        Math.abs(pos.y - flameY) < 0.22
      ) {
        node.setAbsolutePosition(new Vector3(footWorld.x, built.compactFlameY, footWorld.z));
        node.computeWorldMatrix(true);
      }
    }

    for (const mesh of [built.body, built.glass, built.flame]) {
      if (parent) {
        mesh.bakeTransformIntoVertices(invParent);
        mesh.parent = parent;
      }
      mesh.refreshBoundingInfo();
      mesh.computeWorldMatrix(true);
      container.meshes.push(mesh);
    }
    replaced++;
  }

  return replaced;
}
