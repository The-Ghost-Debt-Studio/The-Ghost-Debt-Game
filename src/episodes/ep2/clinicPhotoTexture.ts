import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import type { Scene } from "@babylonjs/core/scene";

function seeded(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Procedural 1920s sepia contact print of the Tonle Sap floating clinic
 * (replaces deleted `public/assets/ep2/clinic_photo.webp`).
 */
export function createClinicPhotoTexture(
  scene: Scene,
  name = "T_ep2_clinic_photo",
): DynamicTexture {
  const W = 512;
  const H = 384;
  const tex = new DynamicTexture(name, { width: W, height: H }, scene, true);
  tex.wrapU = DynamicTexture.CLAMP_ADDRESSMODE;
  tex.wrapV = DynamicTexture.CLAMP_ADDRESSMODE;
  tex.anisotropicFilteringLevel = 4;

  const ctx = tex.getContext() as CanvasRenderingContext2D | null;
  if (!ctx || typeof ctx.createLinearGradient !== "function") {
    return tex;
  }

  const rng = seeded(192004);

  // Cream silver-gelatin print border
  ctx.fillStyle = "#c8b99c";
  ctx.fillRect(0, 0, W, H);

  const M = 18;
  const iw = W - M * 2;
  const ih = H - M * 2;
  ctx.save();
  ctx.beginPath();
  ctx.rect(M, M, iw, ih);
  ctx.clip();

  // Overcast sepia river sky
  const sky = ctx.createLinearGradient(0, M, 0, H * 0.68);
  sky.addColorStop(0, "#9b8c72");
  sky.addColorStop(0.65, "#bba98a");
  sky.addColorStop(1, "#a79578");
  ctx.fillStyle = sky;
  ctx.fillRect(M, M, iw, ih);

  // Distant Tonle Sap treeline silhouette
  ctx.fillStyle = "#5d4e3b";
  ctx.beginPath();
  ctx.moveTo(M, H * 0.66);
  for (let x = M; x <= W - M; x += 12) {
    const h = 10 + Math.sin(x * 0.045) * 6 + rng() * 11;
    ctx.lineTo(x, H * 0.66 - h);
  }
  ctx.lineTo(W - M, H * 0.66);
  ctx.closePath();
  ctx.fill();

  // Dark river water & horizontal ripples
  const water = ctx.createLinearGradient(0, H * 0.66, 0, H - M);
  water.addColorStop(0, "#504231");
  water.addColorStop(0.45, "#3e3225");
  water.addColorStop(1, "#2a2118");
  ctx.fillStyle = water;
  ctx.fillRect(M, H * 0.66, iw, H - M - H * 0.66);

  ctx.strokeStyle = "rgba(210, 192, 160, 0.18)";
  ctx.lineWidth = 1.2;
  for (let i = 0; i < 24; i++) {
    const ry = H * 0.68 + rng() * (H - M - H * 0.7);
    const rx = M + rng() * iw;
    const len = 18 + rng() * 68;
    ctx.beginPath();
    ctx.moveTo(rx, ry);
    ctx.lineTo(rx + len, ry);
    ctx.stroke();
  }

  // Wooden stilts & floating timber pontoon beneath the clinic
  const deckY = 266;
  ctx.fillStyle = "#2b2117";
  for (const sx of [96, 152, 256, 360, 416]) {
    ctx.fillRect(sx - 5, deckY + 12, 10, 74);
  }
  ctx.fillStyle = "#3f3224";
  ctx.fillRect(68, deckY, 376, 14);
  ctx.fillStyle = "#5c4a35";
  ctx.fillRect(68, deckY, 376, 3);

  // Clinic timber plank wall
  const wallX = 88;
  const wallY = 122;
  const wallW = 336;
  const wallH = deckY - wallY;
  ctx.fillStyle = "#483a2a";
  ctx.fillRect(wallX, wallY, wallW, wallH);
  ctx.strokeStyle = "rgba(28, 20, 12, 0.48)";
  ctx.lineWidth = 1.2;
  for (let py = wallY + 9; py < deckY; py += 9) {
    ctx.beginPath();
    ctx.moveTo(wallX, py);
    ctx.lineTo(wallX + wallW, py);
    ctx.stroke();
  }

  // Roof eaves & porch posts
  ctx.fillStyle = "#2f2419";
  ctx.beginPath();
  ctx.moveTo(56, 124);
  ctx.lineTo(94, 80);
  ctx.lineTo(418, 80);
  ctx.lineTo(456, 124);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "#3a2d1f";
  for (const px of [84, 428]) {
    ctx.fillRect(px - 6, 120, 12, deckY - 120);
  }

  // Weathered painted wooden signboard: TONLE SAP · 1920
  ctx.fillStyle = "#d0c1a3";
  ctx.fillRect(148, 100, 216, 36);
  ctx.strokeStyle = "#4a3a27";
  ctx.lineWidth = 2;
  ctx.strokeRect(150, 102, 212, 32);
  ctx.fillStyle = "#302418";
  ctx.font = "bold 16px Georgia, serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("TONLE SAP · 1920", W / 2, 119);

  // Subtle recessed dark doorway & shuttered window
  ctx.fillStyle = "#241b12";
  ctx.fillRect(128, 162, 42, 104);
  ctx.fillRect(344, 174, 46, 48);
  ctx.strokeStyle = "#5c4a36";
  ctx.lineWidth = 2;
  ctx.strokeRect(344, 174, 46, 48);

  // Silhouettes standing on the porch: Uncle Sok in his white coat beside Sora's pregnant mother
  // Uncle Sok (left)
  ctx.fillStyle = "#3b2e22";
  ctx.beginPath();
  ctx.arc(224, 172, 11.5, 0, Math.PI * 2); // head
  ctx.fill();
  ctx.fillStyle = "#d8cbb1"; // doctor's white coat
  ctx.beginPath();
  ctx.moveTo(211, 186);
  ctx.lineTo(237, 186);
  ctx.lineTo(242, 238);
  ctx.lineTo(206, 238);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#4e3e2c";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(224, 186);
  ctx.lineTo(224, 238);
  ctx.stroke();
  ctx.fillStyle = "#362a1e"; // trousers
  ctx.fillRect(212, 238, 10, 28);
  ctx.fillRect(226, 238, 10, 28);

  // Sora's mother (right, pregnant silhouette)
  ctx.fillStyle = "#36291e";
  ctx.beginPath();
  ctx.arc(286, 179, 10.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#d2c4a8"; // blouse
  ctx.beginPath();
  ctx.ellipse(286, 211, 17, 21, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#7b654a"; // sampot skirt
  ctx.beginPath();
  ctx.moveTo(271, 224);
  ctx.lineTo(301, 224);
  ctx.lineTo(304, 266);
  ctx.lineTo(268, 266);
  ctx.closePath();
  ctx.fill();

  // Warm photographic film grain & age foxing
  for (let i = 0; i < 1600; i++) {
    const gx = M + rng() * iw;
    const gy = M + rng() * ih;
    const bright = rng() > 0.5;
    ctx.fillStyle = bright
      ? `rgba(235, 220, 186, ${0.03 + rng() * 0.05})`
      : `rgba(38, 26, 14, ${0.04 + rng() * 0.06})`;
    ctx.fillRect(gx, gy, 2, 2);
  }
  for (let i = 0; i < 38; i++) {
    const fx = M + rng() * iw;
    const fy = M + rng() * ih;
    const fr = 1 + rng() * 3.8;
    ctx.fillStyle = `rgba(92, 60, 30, ${0.08 + rng() * 0.16})`;
    ctx.beginPath();
    ctx.arc(fx, fy, fr, 0, Math.PI * 2);
    ctx.fill();
  }

  // Classic lens corner vignette
  const vig = ctx.createRadialGradient(W / 2, H / 2, 95, W / 2, H / 2, 300);
  vig.addColorStop(0, "rgba(0,0,0,0)");
  vig.addColorStop(1, "rgba(32,20,10,0.48)");
  ctx.fillStyle = vig;
  ctx.fillRect(M, M, iw, ih);

  ctx.restore();

  // Subtle recessed edge shadow around the mounted print
  ctx.strokeStyle = "rgba(62, 44, 24, 0.55)";
  ctx.lineWidth = 2;
  ctx.strokeRect(M, M, iw, ih);

  tex.update();
  return tex;
}
