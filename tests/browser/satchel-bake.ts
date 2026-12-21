/**
 * Dev-only headless 3D portrait baker for Sora's Satchel: renders every item in SATCHEL_CATALOG
 * using its actual in-game 3D PBR model (`itemModels.ts` / `shared_lamp.glb`) onto a true
 * alpha-transparent 512x512 canvas and POSTs each PNG to `tools/bake-satchel-icons.mjs`.
 */
import "@babylonjs/loaders/glTF";
import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { Constants } from "@babylonjs/core/Engines/constants";
import { Engine } from "@babylonjs/core/Engines/engine";
import { HemisphericLight } from "@babylonjs/core/Lights/hemisphericLight";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { SpotLight } from "@babylonjs/core/Lights/spotLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { RawCubeTexture } from "@babylonjs/core/Materials/Textures/rawCubeTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { CubeMapToSphericalPolynomialTools } from "@babylonjs/core/Misc/HighDynamicRange/cubemapToSphericalPolynomial";
import { ToHalfFloat } from "@babylonjs/core/Misc/textureTools";
import { LoadAssetContainerAsync } from "@babylonjs/core/Loading/sceneLoader";
import { Scene } from "@babylonjs/core/scene";
import { useLocalDecoders } from "@/render/decoders";
import { softenReflection } from "@/episodes/ep1/village/lampReflection";
import { SATCHEL_CATALOG } from "@/ui/html/satchelCatalog";
import { buildInspectItem, normalizeInspectBounds } from "@/ui/inspect/itemModels";

/** Warm museum-studio HDR cubemap so antique silver, forged iron, chased brass & glaze gleam cleanly. */
function createStudioReflection(scene: Scene): RawCubeTexture {
  const size = 64;
  const dir = new Vector3();
  const lobe = (x: number, y: number, z: number, sharpness: number): number =>
    Math.exp(
      sharpness * ((dir.x * x + dir.y * y + dir.z * z) / Math.sqrt(x * x + y * y + z * z) - 1),
    );
  const aim: ((u: number, v: number) => Vector3)[] = [
    (u, v) => dir.set(1, -v, -u),
    (u, v) => dir.set(-1, -v, u),
    (u, v) => dir.set(u, 1, v),
    (u, v) => dir.set(u, -1, -v),
    (u, v) => dir.set(u, -v, 1),
    (u, v) => dir.set(-u, -v, -1),
  ];
  const faces = aim.map((point) => {
    const face = new Float32Array(size * size * 4);
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        point(((i + 0.5) / size) * 2 - 1, ((j + 0.5) / size) * 2 - 1).normalize();
        const keySoft = 3.4 * lobe(-0.55, 0.72, -0.58, 5.5) + 8.5 * lobe(-0.55, 0.72, -0.58, 28);
        const fillSoft = 1.65 * lobe(0.75, 0.35, -0.55, 4.0);
        const topSky = 0.85 * Math.max(0, dir.y) + 0.32;
        const rimStrip = 2.4 * lobe(0.25, 0.65, 0.8, 9.0);
        const bounce = 0.35 * Math.max(0, -dir.y);
        face.set(
          [
            topSky * 0.92 + keySoft * 1.0 + fillSoft * 0.78 + rimStrip * 1.0 + bounce * 0.78,
            topSky * 0.88 + keySoft * 0.89 + fillSoft * 0.86 + rimStrip * 0.9 + bounce * 0.66,
            topSky * 0.82 + keySoft * 0.72 + fillSoft * 1.0 + rimStrip * 0.74 + bounce * 0.52,
            1,
          ],
          (j * size + i) * 4,
        );
      }
    return face;
  });
  const cube = new RawCubeTexture(
    scene,
    faces.map((face) => Uint16Array.from(face, ToHalfFloat)),
    size,
    Constants.TEXTUREFORMAT_RGBA,
    Constants.TEXTURETYPE_HALF_FLOAT,
    true,
    false,
    Texture.TRILINEAR_SAMPLINGMODE,
  );
  cube.name = "T_satchel_studio_reflection";
  cube.gammaSpace = false;
  cube.sphericalPolynomial = CubeMapToSphericalPolynomialTools.ConvertCubeMapToSphericalPolynomial({
    size,
    right: faces[0],
    left: faces[1],
    up: faces[2],
    down: faces[3],
    front: faces[4],
    back: faces[5],
    format: Constants.TEXTUREFORMAT_RGBA,
    type: Constants.TEXTURETYPE_FLOAT,
    gammaSpace: false,
  });
  return cube;
}

const statusEl = document.getElementById("status")!;
const canvas = document.getElementById("bake-canvas") as HTMLCanvasElement;
const postBase = new URLSearchParams(location.search).get("post") ?? "";

function log(msg: string): void {
  statusEl.textContent = msg;
  console.info("[satchel-bake]", msg);
}

async function waitTexturesReady(scene: Scene, timeoutMs = 6000): Promise<void> {
  const start = performance.now();
  while (performance.now() - start < timeoutMs) {
    const pending = scene.textures.filter((t) => !t.isReady());
    if (pending.length === 0) break;
    await new Promise((r) => setTimeout(r, 25));
  }
  await scene.whenReadyAsync();
  for (let i = 0; i < 4; i++) {
    scene.render();
    await new Promise((r) => requestAnimationFrame(r));
  }
}

async function buildHeroLamp(
  scene: Scene,
): Promise<{ root: TransformNode; yaw: number; pitch: number }> {
  const url = `${import.meta.env.BASE_URL}assets/shared/shared_lamp.glb`;
  const container = await LoadAssetContainerAsync(url, scene);
  container.addAllToScene();
  const root = new TransformNode("bake_hero_lamp_root", scene);
  const holder = new TransformNode("bake_hero_lamp_holder", scene);
  holder.parent = root;
  for (const r of container.rootNodes) r.parent = holder;

  holder.computeWorldMatrix(true);
  for (const m of holder.getChildMeshes(false)) {
    m.computeWorldMatrix(true);
    m.isPickable = false;
    const mat = m.material;
    if (mat instanceof PBRMaterial) {
      mat.maxSimultaneousLights = 6;
      mat.environmentIntensity = Math.max(0.85, mat.environmentIntensity);
      mat.directIntensity = 1.15;
    }
  }
  const bounds = holder.getHierarchyBoundingVectors(true);
  const { offset, scale } = normalizeInspectBounds(
    [bounds.min.x, bounds.min.y, bounds.min.z],
    [bounds.max.x, bounds.max.y, bounds.max.z],
    2.45,
  );
  holder.scaling.setAll(scale);
  holder.position.set(offset[0], offset[1], offset[2]);

  // Add subtle warm teardrop flame inside the glass chimney so the brass lamp glows warmly
  const flameMat = new PBRMaterial("M_bake_lamp_flame", scene);
  flameMat.albedoColor = new Color3(1.0, 0.72, 0.25);
  flameMat.emissiveColor = new Color3(1.0, 0.65, 0.18);
  flameMat.emissiveIntensity = 2.6;
  flameMat.unlit = true;
  const flame = CreateLathe(
    "bake_lamp_flame",
    {
      shape: [
        new Vector3(0, 0, 0),
        new Vector3(0.055, 0.04, 0),
        new Vector3(0.085, 0.14, 0),
        new Vector3(0.06, 0.25, 0),
        new Vector3(0.02, 0.34, 0),
        new Vector3(0, 0.38, 0),
      ],
      tessellation: 16,
      closed: true,
    },
    scene,
  );
  flame.parent = root;
  flame.position.set(0, -0.34, 0);
  flame.material = flameMat;

  const glow = new PointLight("bake_lamp_glow", new Vector3(0, -0.18, -0.1), scene);
  glow.diffuse = new Color3(1.0, 0.72, 0.34);
  glow.intensity = 1.6;
  glow.range = 3.5;

  return { root, yaw: 0.32, pitch: 0.12 };
}

async function renderOneItem(engine: Engine, itemId: string): Promise<string> {
  const scene = new Scene(engine);
  scene.clearColor = new Color4(0, 0, 0, 0);
  scene.ambientColor = new Color3(0.18, 0.16, 0.14);

  const img = scene.imageProcessingConfiguration;
  img.toneMappingEnabled = true;
  img.toneMappingType = 1; // ACES
  img.exposure = 1.28;
  img.contrast = 1.08;

  const reflection = createStudioReflection(scene);
  await softenReflection(scene, reflection);
  scene.environmentTexture = reflection;
  scene.environmentIntensity = 0.85;

  const camera = new FreeCamera("bake_cam", new Vector3(0, 0.12, -4.35), scene);
  camera.fov = 0.62;
  camera.minZ = 0.05;
  camera.maxZ = 40;
  camera.setTarget(Vector3.Zero());

  // Studio 3-point warm-key + soft-fill + cool-amber back-rim lighting so every dark metal,
  // carved wood, ceramic glaze, flower petal, and parchment reads with vivid 3D realism!
  const hemi = new HemisphericLight("bake_hemi", new Vector3(0.2, 1, -0.35), scene);
  hemi.diffuse = new Color3(1.0, 0.94, 0.84);
  hemi.groundColor = new Color3(0.36, 0.3, 0.24);
  hemi.intensity = 1.3;

  const keyPos = new Vector3(-3.2, 3.0, -4.0);
  const key = new SpotLight(
    "bake_key",
    keyPos,
    Vector3.Zero().subtract(keyPos).normalize(),
    1.3,
    2.1,
    scene,
  );
  key.diffuse = new Color3(1.0, 0.88, 0.68);
  key.specular = new Color3(1.0, 0.92, 0.78);
  key.intensity = 190;

  const fillPos = new Vector3(3.4, 1.2, -3.4);
  const fill = new SpotLight(
    "bake_fill",
    fillPos,
    Vector3.Zero().subtract(fillPos).normalize(),
    1.35,
    2.3,
    scene,
  );
  fill.diffuse = new Color3(0.88, 0.92, 1.0);
  fill.intensity = 90;

  const rimPos = new Vector3(2.4, 3.2, 4.0);
  const rim = new SpotLight(
    "bake_rim",
    rimPos,
    Vector3.Zero().subtract(rimPos).normalize(),
    1.3,
    2.4,
    scene,
  );
  rim.diffuse = new Color3(1.0, 0.9, 0.72);
  rim.intensity = 155;

  let root: TransformNode;
  let yaw: number;
  let pitch: number;
  let roll = 0;
  if (itemId === "lamp") {
    const built = await buildHeroLamp(scene);
    root = built.root;
    yaw = built.yaw;
    pitch = -0.14;
  } else {
    const built = buildInspectItem(scene, itemId, reflection);
    root = built.root;
    yaw = built.initialYaw;
    // In Babylon's left-handed coords with camera at -Z looking at +Z, NEGATIVE rotation.x tilts
    // the TOP (+Y) surface of an object TOWARD the camera so tops of bowls, dials & labels show!
    pitch = -Math.abs(built.initialPitch);

    if (itemId === "matches" || itemId === "blessed_matches") {
      yaw = Math.PI - 0.32;
      pitch = -0.82;
    } else if (itemId === "sketchbook") {
      yaw = -0.44;
      pitch = -0.26;
    } else if (itemId === "letters" || itemId === "folded_slip") {
      yaw = -0.24;
      pitch = -0.82;
    } else if (
      itemId === "sok_journal" ||
      itemId === "sok_journal_b" ||
      itemId === "sok_shrine_page" ||
      itemId === "family_record"
    ) {
      yaw = -0.18;
      pitch = -0.24;
    } else if (
      itemId === "torn_drawing_half" ||
      itemId === "seal_map" ||
      itemId === "clinic_photo" ||
      itemId === "tailor_slip" ||
      itemId === "household_tally"
    ) {
      yaw = 0.08;
      pitch = -0.1;
    } else if (itemId === "white_silk_sash") {
      yaw = 0.28;
      pitch = -0.58;
    } else if (itemId === "servant_hairpin") {
      yaw = 0.22;
      pitch = -0.18;
      roll = 0.62;
    } else if (itemId === "wooden_comb") {
      yaw = 0.18;
      pitch = -0.26;
      roll = 0.34;
    } else if (itemId === "betel_tray" || itemId === "ward_marigold" || itemId === "betel") {
      yaw = 0.25;
      pitch = -0.58;
    } else if (
      itemId === "well_water" ||
      itemId === "water" ||
      itemId === "rice" ||
      itemId === "clay_bowl"
    ) {
      yaw = 0.24;
      pitch = -0.56;
    } else if (itemId === "areca" || itemId === "lime") {
      yaw = 0.3;
      pitch = -0.38;
    } else if (itemId === "incense") {
      yaw = 0.22;
      pitch = -0.35;
      roll = 0.45;
    } else if (itemId === "sacred_thread" || itemId === "blessed_thread") {
      yaw = 0.28;
      pitch = -0.52;
    } else if (itemId === "brass_compass") {
      yaw = Math.PI + 0.14;
      pitch = 0.84;
    } else if (itemId === "silver_inlay") {
      yaw = 0.22;
      pitch = -0.74;
    } else if (itemId === "clinic_supplies") {
      yaw = 0.34;
      pitch = -0.58;
      roll = 0.22;
    } else if (itemId === "burnt_rubber") {
      yaw = 0.34;
      pitch = -0.48;
    } else if (itemId === "silver_betel_box" || itemId === "terracotta_jar") {
      yaw = 0.32;
      pitch = -0.28;
    } else if (itemId === "shrine_soil") {
      yaw = 0.32;
      pitch = -0.62;
    } else if (itemId === "lotus") {
      yaw = 0.25;
      pitch = -0.26;
      roll = -0.22;
    } else if (itemId === "thorny_bamboo" || itemId === "yellow_candle" || itemId === "candle") {
      yaw = 0.28;
      pitch = -0.18;
      roll = 0.22;
    } else if (itemId === "clock_pendulum" || itemId === "brass_fuse") {
      yaw = 0.24;
      pitch = -0.16;
    } else if (itemId === "oil") {
      yaw = -1.46;
      pitch = -0.14;
    } else if (itemId === "iron_crowbar" || itemId === "crowbar") {
      yaw = 0.36;
      pitch = -0.22;
      roll = 0.54;
      scene.environmentIntensity = 1.65;
      fill.intensity = 220;
      rim.intensity = 260;
    } else if (itemId === "shed_key" || itemId === "barn_gate_key" || itemId === "well_hook") {
      yaw = 0.28;
      pitch = itemId === "well_hook" ? -0.22 : -0.34;
      roll = itemId === "well_hook" ? 0.1 : 0.42;
      scene.environmentIntensity = 1.5;
      fill.intensity = 185;
      rim.intensity = 230;
    } else if (itemId.includes("key")) {
      yaw = 0.26;
      pitch = -0.34;
      roll = 0.42;
    }
  }
  root.rotation.set(pitch, yaw, roll);

  await waitTexturesReady(scene);
  const dataUrl = canvas.toDataURL("image/png");
  scene.dispose();
  return dataUrl;
}

async function main(): Promise<void> {
  useLocalDecoders();
  const engine = new Engine(canvas, true, {
    alpha: true,
    premultipliedAlpha: false,
    preserveDrawingBuffer: true,
    antialias: true,
    stencil: true,
  });
  engine.setHardwareScalingLevel(1);
  engine.resize();

  const ids = Object.keys(SATCHEL_CATALOG);
  log(`Rendering ${ids.length} satchel items...`);
  for (let i = 0; i < ids.length; i++) {
    const id = ids[i];
    log(`[${i + 1}/${ids.length}] ${id}`);
    const png = await renderOneItem(engine, id);
    if (postBase) {
      await fetch(`${postBase}/item?id=${encodeURIComponent(id)}`, {
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: png,
      });
    }
  }
  if (postBase) {
    await fetch(`${postBase}/done`, { method: "POST" });
  }
  log(`DONE (${ids.length} items)`);
  engine.dispose();
}

main().catch(async (err) => {
  console.error(err);
  log(`ERROR: ${String(err)}`);
  if (postBase) {
    await fetch(`${postBase}/error`, { method: "POST", body: String(err) }).catch(() => {});
  }
});
