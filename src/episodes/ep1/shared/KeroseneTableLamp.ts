import type { AssetContainer } from "@babylonjs/core/assetContainer";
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

/** Creates realistic PBR antique brass, clear fluted glass, and warm flame materials. */
export function createKeroseneLampMaterials(
  scene: Scene,
  prefix = "M_ep1_brass_oil_lamp",
  maxLights = 8,
): KeroseneLampMaterials {
  const existingBrass = scene.getMaterialByName(`${prefix}_brass`);
  const existingGlass = scene.getMaterialByName(`${prefix}_glass`);
  const existingFlame = scene.getMaterialByName(`${prefix}_flame`);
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
    t.anisotropicFilteringLevel = 4;
    return t;
  };

  // Aged 1930s Indochine turned antique brass with subtle hammered patina & normal relief
  const brass = new PBRMaterial(`${prefix}_brass`, scene);
  brass.albedoTexture = tex("al_brass_bc");
  brass.bumpTexture = tex("al_brass_n");
  brass.bumpTexture.level = 0.85;
  brass.metallicTexture = tex("al_brass_r");
  brass.useRoughnessFromMetallicTextureGreen = true;
  brass.useRoughnessFromMetallicTextureAlpha = false;
  brass.useMetallnessFromMetallicTextureBlue = false;
  brass.albedoColor = Color3.FromHexString("#cfb176").toLinearSpace();
  brass.metallic = 0.86;
  brass.roughness = 0.44;
  brass.environmentIntensity = 0.95;
  brass.enableSpecularAntiAliasing = true;
  brass.maxSimultaneousLights = maxLights;

  // Hand-blown clear fluted kerosene glass chimney with subtle smoky warmth & clearcoat sheen
  const glass = new PBRMaterial(`${prefix}_glass`, scene);
  glass.albedoColor = Color3.FromHexString("#f3ebd8").toLinearSpace();
  glass.emissiveColor = Color3.FromHexString("#4a2d12").toLinearSpace();
  glass.emissiveIntensity = 0.22;
  glass.metallic = 0.04;
  glass.roughness = 0.09;
  glass.alpha = 0.32;
  glass.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
  glass.backFaceCulling = false;
  glass.separateCullingPass = true;
  glass.needDepthPrePass = false;
  glass.clearCoat.isEnabled = true;
  glass.clearCoat.intensity = 0.92;
  glass.clearCoat.roughness = 0.06;
  glass.environmentIntensity = 1.15;
  glass.enableSpecularAntiAliasing = true;
  glass.maxSimultaneousLights = maxLights;

  // Warm paraffin wick teardrop flame core (name contains "flame" & "oil" for StudioLights tracking)
  const flame = new PBRMaterial(`${prefix}_oil_flame`, scene);
  flame.albedoColor = Color3.Black();
  flame.emissiveColor = FLAME_COLOR.scale(2.4);
  flame.disableLighting = true;
  flame.backFaceCulling = false;

  return { brass, glass, flame };
}

/**
 * Builds the 3 world-space meshes (`body`, `glass`, `flame`) of a detailed 1930s French-Indochine
 * antique brass finger-handle kerosene table lamp:
 * - Stepped weighted turned brass saucer pedestal foot
 * - Wide 16-flute ribbed brass oil reservoir fount with shoulder molding, C-shaped brass finger
 *   carry handle, and angled kerosene filler spout with knurled screw cap
 * - Mechanical brass burner collar, projecting wick-winder shaft with spoked thumbwheel gear,
 *   slotted burner dome, and 12 individual curved brass spring gallery prongs
 * - Wide pear-bellied hand-blown fluted clear glass chimney with scalloped/crimped top rim
 * - Glowing sculpted paraffin teardrop flame inside the wide glass belly
 *
 * `footWorld` is the center of the lamp's base resting flush on its table/bracket; `flameY` is
 * the exact target Y of the flame center (preserving every light marker & shadow alignment).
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
): { body: Mesh; glass: Mesh; flame: Mesh } {
  const hFlame = Math.max(0.14, opts.flameY - opts.footWorld.y);
  // Keep horizontal radius realistic on both Studio tables (hFlame ~0.21m) and taller Village
  // stands/brackets (hFlame ~0.40-0.50m) so brackets never clip into walls.
  const rScale = Math.min(hFlame, 0.305);
  const y = (f: number) => f * hFlame;
  const r = (f: number) => f * rScale;

  // ------------------------------------------------------------------ 1. Antique brass lamp body
  const bodyWork = new TurnedWork(true);

  // Pedestal foot -> collared stem -> wide squat ribbed oil fount -> mechanical burner dome
  const pedestalAndFount: Turn[] = [
    [0, y(0.0), 1.0],
    [r(0.285), y(0.0), 0.99],
    [r(0.295), y(0.012), 0.97],
    [r(0.285), y(0.028), 0.95],
    [r(0.245), y(0.044), 0.92],
    [r(0.225), y(0.056), 0.9],
    [r(0.155), y(0.092), 0.85],
    [r(0.105), y(0.135), 0.8],
    [r(0.122), y(0.152), 0.78], // turned decorative stem knop ring
    [r(0.096), y(0.172), 0.75],
    [r(0.125), y(0.215), 0.71],
    [r(0.235), y(0.27), 0.64], // lower swell of wide oil fount
    [r(0.325), y(0.35), 0.56],
    [r(0.358), y(0.45), 0.46], // widest fluted reservoir belly
    [r(0.348), y(0.55), 0.36],
    [r(0.29), y(0.64), 0.28],
    [r(0.205), y(0.705), 0.22], // shoulder ledge
    [r(0.218), y(0.72), 0.2], // crisp shoulder bead molding
    [r(0.185), y(0.735), 0.18],
    [r(0.168), y(0.775), 0.14], // threaded brass burner collar
    [r(0.198), y(0.795), 0.12], // flared gallery tray rim
    [r(0.206), y(0.818), 0.1],
    [r(0.182), y(0.822), 0.08],
    [r(0.142), y(0.835), 0.06], // pierced burner dome
    [r(0.118), y(0.885), 0.03],
    [r(0.072), y(0.92), 0.015],
    [r(0.042), y(0.935), 0.005],
    [0, y(0.935), 0.0],
  ];

  bodyWork.lathe(pedestalAndFount, Vector3.Zero(), {
    segments: 56,
    repeats: 2,
    // Crisp 16-flute classical ribbing across the brass oil reservoir belly (y 0.26..0.68)
    swell: (round, py) => {
      const fy = py / hFlame;
      if (fy < 0.26 || fy > 0.68) return 0;
      const env = Math.sin(((fy - 0.26) / 0.42) * Math.PI);
      return r(0.012) * env * Math.cos(round * Math.PI * 32);
    },
  });

  // 12 slender curved brass spring gallery prongs rising from the burner rim to cradle the glass chimney
  const prongs = 12;
  for (let i = 0; i < prongs; i++) {
    const a = (i / prongs) * Math.PI * 2;
    const ca = Math.cos(a);
    const sa = Math.sin(a);
    bodyWork.rod(
      [
        v3(ca * r(0.186), y(0.815), sa * r(0.186)),
        v3(ca * r(0.194), y(0.875), sa * r(0.194)),
        v3(ca * r(0.184), y(0.935), sa * r(0.184)),
        v3(ca * r(0.198), y(0.965), sa * r(0.198)),
      ],
      r(0.0085),
      0.15,
      5,
    );
  }

  // Curved C-shaped brass finger-loop carry handle on the -X side of the oil fount (classic table lamp!)
  const handlePts: Vector3[] = [
    v3(-r(0.24), y(0.655), 0),
    v3(-r(0.41), y(0.675), 0),
    v3(-r(0.49), y(0.575), 0),
    v3(-r(0.5), y(0.44), 0),
    v3(-r(0.45), y(0.32), 0),
    v3(-r(0.35), y(0.255), 0),
    v3(-r(0.21), y(0.255), 0),
  ];
  bodyWork.bar(handlePts, r(0.038), r(0.014), v3(0, 0, 1), 0.22);
  // Small scrolled thumb-rest spur on top of the handle
  bodyWork.rod(
    [v3(-r(0.39), y(0.675), 0), v3(-r(0.44), y(0.72), 0), v3(-r(0.48), y(0.71), 0)],
    r(0.012),
    0.1,
    6,
  );

  // Angled kerosene filler neck & knurled brass screw cap on the +X shoulder of the fount
  const fillAngle = 0.52;
  const fillStart = v3(Math.cos(fillAngle) * r(0.24), y(0.63), Math.sin(fillAngle) * r(0.24));
  const fillTip = v3(Math.cos(fillAngle) * r(0.32), y(0.71), Math.sin(fillAngle) * r(0.32));
  bodyWork.rod([fillStart, fillTip], r(0.036), 0.14, 14);
  bodyWork.ball(
    fillTip,
    v3(r(0.044), r(0.022), r(0.044)),
    v3(Math.cos(fillAngle) * 0.65, 0.76, Math.sin(fillAngle) * 0.65),
    10,
    14,
  );

  // Mechanical brass wick-raiser horizontal shaft + spoked thumbwheel gear projecting from burner
  const winderA = -0.35;
  const wdx = Math.cos(winderA);
  const wdz = Math.sin(winderA);
  const wStart = v3(wdx * r(0.155), y(0.845), wdz * r(0.155));
  const wEnd = v3(wdx * r(0.31), y(0.845), wdz * r(0.31));
  bodyWork.rod([wStart, wEnd], r(0.014), 0.12, 8);
  // Knurled thumbwheel disc at shaft end
  const wheelNormal = v3(wdx, 0, wdz);
  const wheelU = v3(-wdz, 0, wdx);
  const wheelRing: Vector3[] = [];
  for (let k = 0; k <= 16; k++) {
    const a = (k / 16) * Math.PI * 2;
    wheelRing.push(
      wEnd
        .add(wheelU.scale(Math.cos(a) * r(0.046)))
        .addInPlaceFromFloats(0, Math.sin(a) * r(0.046), 0),
    );
  }
  bodyWork.rod(wheelRing, r(0.01), 0.08, 6);
  bodyWork.ball(wEnd, v3(r(0.02), r(0.02), r(0.02)), wheelNormal, 6, 10);

  // Flat braided cotton wick stub emerging slightly out of the slotted brass dome
  bodyWork.bar([v3(0, y(0.92), 0), v3(0, y(0.968), 0)], r(0.056), r(0.016), v3(0, 0, 1), 0.05);

  // ------------------------------------------------------------------ 2. Fluted wide-bellied glass chimney
  const glassWork = new TurnedWork(true);
  const chimneyOuter: Turn[] = [
    [r(0.172), y(0.822), 1.0], // seated firmly inside brass gallery prongs
    [r(0.176), y(0.885), 0.92],
    [r(0.245), y(0.965), 0.78], // bold classical bulbous kerosene belly swelling around the flame!
    [r(0.278), y(1.045), 0.66],
    [r(0.268), y(1.135), 0.54],
    [r(0.215), y(1.23), 0.42],
    [r(0.158), y(1.325), 0.3], // graceful narrow chimney throat
    [r(0.145), y(1.44), 0.18],
    [r(0.152), y(1.54), 0.09],
    [r(0.178), y(1.615), 0.02], // flared pearl-crimped top mouth
    [r(0.168), y(1.622), 0.0],
    [r(0.142), y(1.54), 0.08], // inner wall return for visible rim thickness
    [r(0.136), y(1.44), 0.18],
  ];
  glassWork.lathe(chimneyOuter, Vector3.Zero(), {
    segments: 48,
    repeats: 2,
    // Soft vertical optical fluting on belly + vintage pie-crust crimp wave at the top mouth!
    swell: (round, py) => {
      const fy = py / hFlame;
      const flute =
        fy > 0.9 && fy < 1.32
          ? r(0.0055) * Math.sin(((fy - 0.9) / 0.42) * Math.PI) * Math.cos(round * Math.PI * 24)
          : 0;
      const crimp = fy > 1.52 ? r(0.009) * ((fy - 1.52) / 0.1) * Math.cos(round * Math.PI * 16) : 0;
      return flute + crimp;
    },
  });

  // ------------------------------------------------------------------ 3. Glowing sculpted teardrop flame
  const flameWork = new TurnedWork(true);
  const flameProfile: Turn[] = [
    [0, y(0.955), 1.0],
    [r(0.028), y(0.972), 0.85],
    [r(0.036), y(0.998), 0.62],
    [r(0.031), y(1.032), 0.4],
    [r(0.017), y(1.07), 0.18],
    [0, y(1.105), 0.0],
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

  return { body, glass, flame };
}

/**
 * Replaces EVERY `vintage_oil_lamp*` instance inside an `AssetContainer` (works identically
 * for Studio AND Village, before static batching!) with the new detailed antique brass &
 * fluted-glass table oil lamp, preserving:
 * - exact parent hierarchy (`fall_altar_lamp`, `dress_bedroom_lamp`, `study_desk_lamp`, etc.)
 * - exact mesh names (`vintage_oil_lamp[.NNN]`, `vintage_oil_lamp_glass[.NNN]`,
 *   `vintage_oil_lamp_flame[.NNN]`) so `Studio.ts` exclusions, `StudioScares.ts` falling altar
 *   lamp, `VillagePropsPass.ts` (`mountSokLamp`, `lampInHutDoorway`), `PreaySightings.ts`, and
 *   `ShopHaunts.ts` all seamlessly inherit the new lamp!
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

    // Build replacement in world space, then bake into `parent`'s local space so parenting
    // preserves animations like `fall_altar_lamp` or `mountSokLamp` with zero negative-scale flips.
    const built = buildKeroseneTableLamp(scene, mats, {
      bodyName: `vintage_oil_lamp${suffix}`,
      glassName,
      flameName,
      footWorld,
      flameY,
      yaw: 0.65 + idx * 0.9,
    });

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
