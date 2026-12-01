import type { Scene } from "@babylonjs/core/scene";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { CreateLathe } from "@babylonjs/core/Meshes/Builders/latheBuilder";
import { CreateTorus } from "@babylonjs/core/Meshes/Builders/torusBuilder";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreateDisc } from "@babylonjs/core/Meshes/Builders/discBuilder";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Color3 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { seededRandom } from "@/audio/synth";

/**
 * Vintage 1932 French Indochine PTT single-ear magneto receiver on its hook and in Sora's hand.
 * Metres, Y up. Sculpted Bakelite/ebonite grip & flared acoustic cup, burnished antique brass
 * rings/ferrule/hook-loop, and a recessed perforated acoustic speaker diaphragm — merged to
 * 3 draw calls (`body`, `fittings`, `grille`).
 */
export function createTelephoneReceiver(scene: Scene, name: string): TransformNode {
  const root = new TransformNode(name, scene);

  const rubber = new PBRMaterial(`${name}_ebonite`, scene);
  rubber.albedoColor = Color3.FromHexString("#201d19").toLinearSpace();
  rubber.metallic = 0.06;
  rubber.roughness = 0.28;
  rubber.clearCoat.isEnabled = true;
  rubber.clearCoat.intensity = 0.56;
  rubber.clearCoat.roughness = 0.18;
  rubber.enableSpecularAntiAliasing = true;

  const brass = new PBRMaterial(`${name}_nickel_brass`, scene);
  brass.albedoColor = Color3.FromHexString("#ae9562").toLinearSpace();
  brass.metallic = 0.82;
  brass.roughness = 0.32;
  brass.clearCoat.isEnabled = true;
  brass.clearCoat.intensity = 0.18;
  brass.clearCoat.roughness = 0.28;
  brass.environmentIntensity = 0.85;
  brass.enableSpecularAntiAliasing = true;

  const grilleMat = new PBRMaterial(`${name}_acoustic_grille`, scene);
  grilleMat.albedoColor = Color3.FromHexString("#161412").toLinearSpace();
  grilleMat.metallic = 0.35;
  grilleMat.roughness = 0.42;
  grilleMat.enableSpecularAntiAliasing = true;

  if (typeof document !== "undefined") {
    const { albedo: bakeliteAlbedo, bump: bakeliteBump } = makeBakeliteTextures(scene, name);
    rubber.albedoTexture = bakeliteAlbedo;
    rubber.albedoColor.set(1, 1, 1);
    rubber.bumpTexture = bakeliteBump;
    rubber.bumpTexture.level = 0.22;

    const { albedo: brassAlbedo, bump: brassBump } = makeAntiqueBrassTextures(scene, name);
    brass.albedoTexture = brassAlbedo;
    brass.albedoColor.set(1, 1, 1);
    brass.bumpTexture = brassBump;
    brass.bumpTexture.level = 0.26;

    const { albedo: grilleAlbedo, bump: grilleBump } = makeAcousticGrilleTextures(scene, name);
    grilleMat.albedoTexture = grilleAlbedo;
    grilleMat.albedoColor.set(1, 1, 1);
    grilleMat.bumpTexture = grilleBump;
    grilleMat.bumpTexture.level = 0.72;
  }

  for (const mat of [rubber, brass, grilleMat]) mat.maxSimultaneousLights = 8;

  const lathe = (part: string, profile: number[][], at: number[], material = rubber) => {
    const mesh = CreateLathe(
      `${name}_${part}`,
      { shape: profile.map(([r, y]) => new Vector3(r, y, 0)), tessellation: 48 },
      scene,
    );
    mesh.parent = root;
    mesh.position.set(at[0], at[1], at[2]);
    mesh.material = material;
    return mesh;
  };

  // Sculpted turned Bakelite grip with crisp ergonomic shoulder beads and dome bell-cap
  lathe(
    "turned_grip",
    [
      [0, -0.103],
      [0.0085, -0.103],
      [0.0115, -0.1],
      [0.016, -0.092],
      [0.0185, -0.08],
      [0.0175, -0.068],
      [0.0142, -0.056],
      [0.0128, -0.04],
      [0.0126, 0.028],
      [0.0145, 0.044],
      [0.0178, 0.058],
      [0.0218, 0.068],
      [0.0222, 0.086],
      [0.0195, 0.092],
      [0.011, 0.095],
      [0, 0.096],
    ],
    [0, 0, 0],
  );

  // Flared acoustic ear shell with stepped exterior moulding, rounded comfort lip & deep chamber
  const cup = lathe(
    "ear_shell",
    [
      [0, -0.014],
      [0.022, -0.014],
      [0.028, -0.008],
      [0.04, 0.002],
      [0.047, 0.014],
      [0.051, 0.027],
      [0.0515, 0.039],
      [0.0485, 0.046],
      [0.0435, 0.0475],
      [0.0395, 0.041],
      [0.0365, 0.033],
      [0.033, 0.029],
      [0, 0.0275],
    ],
    [0, 0.092, 0],
  );
  cup.rotation.x = Math.PI / 2;
  // Keep the listening cup in proportion to an adult hand; its neck still
  // meets the original grip while the shell is an 80 mm earpiece.
  cup.scaling.setAll(0.8);

  // Recessed perforated speaker diaphragm seated cleanly inside the concave ear chamber
  const grille = CreateDisc(`${name}_diaphragm`, { radius: 0.0295, tessellation: 40 }, scene);
  grille.parent = root;
  grille.position.set(0, 0.092, 0.0246);
  grille.rotation.y = Math.PI;
  grille.material = grilleMat;

  // Turned antique brass collars along the grip barrel & bell neck
  for (const [y, diameter, thickness] of [
    [-0.092, 0.0315, 0.0019],
    [-0.062, 0.031, 0.0022],
    [0.056, 0.0365, 0.0024],
    [0.068, 0.0445, 0.0018],
  ]) {
    const band = CreateTorus(
      `${name}_grip_collar_${y}`,
      { diameter, thickness, tessellation: 40 },
      scene,
    );
    band.parent = root;
    band.position.y = y;
    band.material = brass;
  }

  // Threaded antique brass retaining collar where the ear cup meets the Bakelite housing
  const cupCollar = CreateTorus(
    `${name}_cup_collar`,
    { diameter: 0.042, thickness: 0.0028, tessellation: 40 },
    scene,
  );
  cupCollar.parent = root;
  cupCollar.position.set(0, 0.092, 0.001);
  cupCollar.rotation.x = Math.PI / 2;
  cupCollar.material = brass;

  // Outer brass ear rim bezel + inner acoustic diaphragm retaining ring
  const rim = CreateTorus(
    `${name}_ear_rim`,
    { diameter: 0.0755, thickness: 0.0022, tessellation: 48 },
    scene,
  );
  rim.parent = root;
  rim.position.set(0, 0.092, 0.0365);
  rim.rotation.x = Math.PI / 2;
  rim.material = brass;

  const innerRing = CreateTorus(
    `${name}_grille_ring`,
    { diameter: 0.0585, thickness: 0.0015, tessellation: 40 },
    scene,
  );
  innerRing.parent = root;
  innerRing.position.set(0, 0.092, 0.0252);
  innerRing.rotation.x = Math.PI / 2;
  innerRing.material = brass;

  // Authentic French PTT switch-hook hanging loop at the top of the receiver bell housing
  const hookLoop = CreateTorus(
    `${name}_hook_loop`,
    { diameter: 0.019, thickness: 0.0022, tessellation: 24 },
    scene,
  );
  hookLoop.parent = root;
  hookLoop.position.set(0, 0.104, -0.014);
  hookLoop.rotation.y = Math.PI / 2;
  hookLoop.material = brass;

  // Pair of small machined brass housing assembly screw heads on the rear bell cap
  for (const sx of [-0.011, 0.011]) {
    const screw = CreateCylinder(
      `${name}_cap_screw_${sx}`,
      { diameter: 0.0038, height: 0.0022, tessellation: 12 },
      scene,
    );
    screw.parent = root;
    screw.position.set(sx, 0.092, -0.012);
    screw.rotation.x = Math.PI / 2;
    screw.material = brass;
  }

  // Stepped antique brass cord ferrule & strain-relief bushing feeding into the cloth lead (y = -0.116)
  const socket = lathe(
    "cord_socket",
    [
      [0.0052, -0.011],
      [0.0068, -0.008],
      [0.0074, -0.002],
      [0.0112, 0.001],
      [0.0118, 0.006],
      [0.0098, 0.009],
    ],
    [0, -0.106, 0],
    brass,
  );
  socket.rotation.z = Math.PI;

  // Three clean draw calls (`body`, `fittings`, `grille`) shared across wall & handheld presentations.
  for (const [material, suffix] of [
    [rubber, "body"],
    [brass, "fittings"],
    [grilleMat, "grille"],
  ] as const) {
    const parts = root
      .getChildMeshes()
      .filter((m): m is Mesh => m instanceof Mesh && m.material === material);
    if (!parts.length) continue;
    const merged = parts.length > 1 ? Mesh.MergeMeshes(parts, true, true)! : parts[0];
    merged.name = `${name}_${suffix}`;
    merged.setParent(root);
    merged.isPickable = false;
  }
  return root;
}

/** Moulded dark espresso Bakelite texture with subtle phenolic mottling & lathe-turned sheen. */
function makeBakeliteTextures(
  scene: Scene,
  prefix: string,
): { albedo: DynamicTexture; bump: DynamicTexture } {
  const size = 256;
  const albedo = new DynamicTexture(`T_${prefix}_bakelite`, size, scene, true);
  const c = albedo.getContext() as unknown as CanvasRenderingContext2D;
  const rand = seededRandom(193251);
  c.fillStyle = "#1d1a16";
  c.fillRect(0, 0, size, size);
  // Subtle warm mahogany-amber Bakelite swirl & palm-rubbed lustre bands
  for (let i = 0; i < 480; i++) {
    const y = rand() * size;
    c.fillStyle =
      i % 3 === 0
        ? `rgba(62,48,34,${(0.03 + rand() * 0.055).toFixed(3)})`
        : `rgba(10,9,8,${(0.05 + rand() * 0.09).toFixed(3)})`;
    c.fillRect(0, y, size, 1 + rand() * 2.5);
  }
  for (let i = 0; i < 1600; i++) {
    c.fillStyle =
      i % 4 === 0
        ? `rgba(88,74,56,${(0.025 + rand() * 0.04).toFixed(3)})`
        : `rgba(6,5,5,${(0.04 + rand() * 0.06).toFixed(3)})`;
    c.fillRect(rand() * size, rand() * size, 1 + rand() * 3, 1 + rand() * 2);
  }
  albedo.update();

  const bump = new DynamicTexture(`T_${prefix}_bakelite_bump`, size, scene, true);
  const b = bump.getContext() as unknown as CanvasRenderingContext2D;
  b.fillStyle = "rgb(128,128,255)";
  b.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 3) {
    const v = 128 + Math.round((rand() - 0.5) * 18);
    b.fillStyle = `rgb(128,${v},248)`;
    b.fillRect(0, y, size, 1);
  }
  for (let i = 0; i < 1200; i++) {
    const dx = Math.round(128 + (rand() - 0.5) * 20);
    const dy = Math.round(128 + (rand() - 0.5) * 20);
    b.fillStyle = `rgb(${dx},${dy},248)`;
    b.fillRect(rand() * size, rand() * size, 2, 1);
  }
  bump.update();
  return { albedo, bump };
}

/** Burnished & patinated 1932 nickel-brass fittings texture + fine brushed knurl bump. */
function makeAntiqueBrassTextures(
  scene: Scene,
  prefix: string,
): { albedo: DynamicTexture; bump: DynamicTexture } {
  const size = 256;
  const albedo = new DynamicTexture(`T_${prefix}_brass`, size, scene, true);
  const c = albedo.getContext() as unknown as CanvasRenderingContext2D;
  const rand = seededRandom(193252);
  c.fillStyle = "#ae9662";
  c.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    c.fillStyle =
      y % 4 === 0
        ? `rgba(235,214,162,${(0.04 + rand() * 0.07).toFixed(3)})`
        : `rgba(48,38,22,${(0.05 + rand() * 0.08).toFixed(3)})`;
    c.fillRect(0, y, size, 1);
  }
  for (let i = 0; i < 1400; i++) {
    c.fillStyle =
      i % 5 === 0
        ? `rgba(68,92,70,${(0.05 + rand() * 0.08).toFixed(3)})`
        : `rgba(44,34,18,${(0.04 + rand() * 0.07).toFixed(3)})`;
    c.fillRect(rand() * size, rand() * size, 2 + rand() * 7, 1 + rand() * 2);
  }
  albedo.update();

  const bump = new DynamicTexture(`T_${prefix}_brass_bump`, size, scene, true);
  const b = bump.getContext() as unknown as CanvasRenderingContext2D;
  b.fillStyle = "rgb(128,128,255)";
  b.fillRect(0, 0, size, size);
  for (let x = 0; x < size; x += 4) {
    b.fillStyle = x % 8 === 0 ? "rgb(154,128,244)" : "rgb(104,128,244)";
    b.fillRect(x, 0, 2, size);
  }
  bump.update();
  return { albedo, bump };
}

/**
 * Recessed perforated vintage French magneto acoustic earpiece face (center + inner ring +
 * outer ring acoustic holes showing fine woven brass diaphragm screen inside).
 */
function makeAcousticGrilleTextures(
  scene: Scene,
  prefix: string,
): { albedo: DynamicTexture; bump: DynamicTexture } {
  const size = 512;
  const cx = size / 2;
  const cy = size / 2;
  const albedo = new DynamicTexture(`T_${prefix}_grille`, size, scene, true);
  const c = albedo.getContext() as unknown as CanvasRenderingContext2D;

  // Concave dark ebonite/iron acoustic faceplate gradient
  const bg = c.createRadialGradient(cx, cy, 12, cx, cy, 250);
  bg.addColorStop(0, "#24211d");
  bg.addColorStop(0.72, "#191714");
  bg.addColorStop(1, "#0b0a09");
  c.fillStyle = bg;
  c.fillRect(0, 0, size, size);

  // Machined concentric acoustic rings
  for (const [r, lw, stroke] of [
    [224, 5, "rgba(186,162,112,0.34)"],
    [206, 2.5, "rgba(0,0,0,0.65)"],
    [168, 2, "rgba(170,152,118,0.18)"],
    [98, 2, "rgba(170,152,118,0.18)"],
  ] as const) {
    c.strokeStyle = stroke;
    c.lineWidth = lw;
    c.beginPath();
    c.arc(cx, cy, r, 0, Math.PI * 2);
    c.stroke();
  }

  // Acoustic hole layout: 1 center + 8 inner + 16 outer perforated holes
  const holes: [number, number, number][] = [[cx, cy, 17]];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    holes.push([cx + Math.cos(a) * 66, cy + Math.sin(a) * 66, 15]);
  }
  for (let i = 0; i < 16; i++) {
    const a = ((i + 0.5) / 16) * Math.PI * 2;
    holes.push([cx + Math.cos(a) * 134, cy + Math.sin(a) * 134, 14]);
  }

  for (const [hx, hy, hr] of holes) {
    // Chamfered rim highlight
    c.strokeStyle = "rgba(150,136,112,0.35)";
    c.lineWidth = 2.4;
    c.beginPath();
    c.arc(hx, hy, hr + 1.4, 0, Math.PI * 2);
    c.stroke();
    // Deep acoustic cavity
    c.fillStyle = "#050404";
    c.beginPath();
    c.arc(hx, hy, hr, 0, Math.PI * 2);
    c.fill();
    // Subtle dark antique brass diaphragm dust mesh glimpsed inside each perforation
    c.save();
    c.beginPath();
    c.arc(hx, hy, hr - 1.5, 0, Math.PI * 2);
    c.clip();
    c.strokeStyle = "rgba(116,96,58,0.32)";
    c.lineWidth = 1.2;
    for (let d = -hr; d <= hr; d += 5) {
      c.beginPath();
      c.moveTo(hx + d, hy - hr);
      c.lineTo(hx + d, hy + hr);
      c.moveTo(hx - hr, hy + d);
      c.lineTo(hx + hr, hy + d);
      c.stroke();
    }
    c.restore();
  }
  albedo.update();

  // Normal/bump map giving every perforation crisp recessed bevel depth under side lighting
  const bump = new DynamicTexture(`T_${prefix}_grille_bump`, size, scene, true);
  const b = bump.getContext() as unknown as CanvasRenderingContext2D;
  b.fillStyle = "rgb(128,128,255)";
  b.fillRect(0, 0, size, size);
  for (const [hx, hy, hr] of holes) {
    const grad = b.createRadialGradient(hx - 3, hy - 3, hr * 0.45, hx, hy, hr + 4);
    grad.addColorStop(0, "rgb(128,128,255)");
    grad.addColorStop(0.7, "rgb(72,72,225)");
    grad.addColorStop(0.9, "rgb(184,184,235)");
    grad.addColorStop(1, "rgb(128,128,255)");
    b.fillStyle = grad;
    b.beginPath();
    b.arc(hx, hy, hr + 4, 0, Math.PI * 2);
    b.fill();
  }
  bump.update();

  return { albedo, bump };
}
