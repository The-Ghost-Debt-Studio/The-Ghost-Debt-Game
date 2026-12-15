import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { Texture } from "@babylonjs/core/Materials/Textures/texture";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";
import {
  STUDIO_BRAND_IDS,
  studioBrandTextureUrl,
  type StudioBrandId,
} from "@/shared/brandTextures";

export { STUDIO_BRAND_IDS, studioBrandTextureUrl, type StudioBrandId };

/** Loads and caches real weathered studio brand `.webp` textures for a Babylon scene. */
export class StudioBrandLibrary {
  private readonly cache = new Map<string, Texture>();

  constructor(private readonly scene: Scene) {}

  /** Loads one real branded product WebP texture with trilinear + 8x anisotropic filtering. */
  brand(id: StudioBrandId): Texture {
    const existing = this.cache.get(id);
    if (existing) return existing;
    const tex = new Texture(
      studioBrandTextureUrl(id),
      this.scene,
      false,
      true,
      Texture.TRILINEAR_SAMPLINGMODE,
    );
    tex.name = `T_studio_brand_${id}`;
    tex.anisotropicFilteringLevel = 8;
    tex.wrapU = Texture.CLAMP_ADDRESSMODE;
    tex.wrapV = Texture.CLAMP_ADDRESSMODE;
    this.cache.set(id, tex);
    return tex;
  }

  /** Wooden 30 cm metric drafting ruler with clean engraved millimeter & centimeter markings. */
  rulerMetric(): DynamicTexture {
    const key = "__ruler_metric";
    const existing = this.cache.get(key);
    if (existing) return existing as DynamicTexture;
    const tex = new DynamicTexture(
      "T_studio_ruler_metric",
      { width: 1024, height: 128 },
      this.scene,
      true,
    );
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    const rand = seededRandom(4211);
    const wood = c.createLinearGradient(0, 0, 0, 128);
    wood.addColorStop(0, "#b89056");
    wood.addColorStop(0.5, "#a97e46");
    wood.addColorStop(1, "#976d39");
    c.fillStyle = wood;
    c.fillRect(0, 0, 1024, 128);
    for (let y = 0; y < 128; y += 2) {
      c.fillStyle = `rgba(60,36,16,${0.03 + rand() * 0.05})`;
      c.fillRect(0, y, 1024, 1);
    }
    // Bevel shadow along graduated edge
    c.fillStyle = "rgba(42,26,12,0.18)";
    c.fillRect(0, 0, 1024, 10);
    // 300 millimeter ticks across 960 px (32 px per cm)
    c.fillStyle = "#221810";
    c.font = "bold 20px Georgia, serif";
    c.textAlign = "center";
    const startX = 32;
    const pxPerCm = 32;
    for (let mm = 0; mm <= 300; mm++) {
      const x = startX + (mm * pxPerCm) / 10;
      const isCm = mm % 10 === 0;
      const isHalf = mm % 5 === 0 && !isCm;
      const len = isCm ? 46 : isHalf ? 32 : 20;
      c.fillRect(x - (isCm ? 1 : 0.5), 6, isCm ? 2 : 1, len);
      if (isCm) {
        c.fillText(String(mm / 10), x, 74);
      }
    }
    // Lower inch-style decorative rule & subtle brass edge highlight
    c.fillStyle = "rgba(255,238,200,0.16)";
    c.fillRect(0, 118, 1024, 10);
    tex.update(true);
    tex.anisotropicFilteringLevel = 8;
    this.cache.set(key, tex);
    return tex;
  }

  /** Concentric spiral rolled-paper cross-section for open ends of drawing rolls in the wicker basket. */
  paperSpiralEnd(): DynamicTexture {
    const key = "__paper_spiral_end";
    const existing = this.cache.get(key);
    if (existing) return existing as DynamicTexture;
    const tex = new DynamicTexture(
      "T_studio_paper_spiral_end",
      { width: 256, height: 256 },
      this.scene,
      true,
    );
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    c.fillStyle = "#cfc3a8";
    c.fillRect(0, 0, 256, 256);
    const cx = 128;
    const cy = 128;
    // Hollow dark center cavity
    const cavity = c.createRadialGradient(cx, cy, 4, cx, cy, 46);
    cavity.addColorStop(0, "#1d1812");
    cavity.addColorStop(0.68, "#31281f");
    cavity.addColorStop(1, "#7b6e59");
    c.fillStyle = cavity;
    c.beginPath();
    c.arc(cx, cy, 46, 0, Math.PI * 2);
    c.fill();
    // Tight Archimedean spiral paper layers
    c.strokeStyle = "rgba(62,50,36,0.58)";
    c.lineWidth = 2.6;
    c.beginPath();
    const turns = 6.5;
    const steps = 280;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const ang = t * turns * Math.PI * 2;
      const r = 40 + t * 84;
      const x = cx + Math.cos(ang) * r;
      const y = cy + Math.sin(ang) * r;
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    }
    c.stroke();
    tex.update(true);
    tex.anisotropicFilteringLevel = 8;
    this.cache.set(key, tex);
    return tex;
  }

  /** Aged Cambodian airmail envelope front with subtle ink address lines & postmark rings (real stamp sits on a crisp mesh above it). */
  airmailEnvelope(variant: number): DynamicTexture {
    const key = `__airmail_env_${variant}`;
    const existing = this.cache.get(key);
    if (existing) return existing as DynamicTexture;
    const tex = new DynamicTexture(
      `T_studio_airmail_env_${variant}`,
      { width: 512, height: 320 },
      this.scene,
      true,
    );
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    const rand = seededRandom(5100 + variant * 17);
    c.fillStyle = variant % 2 === 0 ? "#cfc19f" : "#c7b690";
    c.fillRect(0, 0, 512, 320);

    // Classic international Par Avion red & blue diagonal border chevrons
    const stripe = 12;
    for (let x = -16; x < 530; x += 28) {
      c.fillStyle = ((x / 28) & 1) === 0 ? "rgba(150,42,38,0.68)" : "rgba(38,68,118,0.68)";
      for (const y of [0, 320 - stripe]) {
        c.beginPath();
        c.moveTo(x, y);
        c.lineTo(x + 15, y);
        c.lineTo(x + 9, y + stripe);
        c.lineTo(x - 6, y + stripe);
        c.closePath();
        c.fill();
      }
    }

    // Subtle handwritten address lines (Sora · Phnom Penh)
    c.fillStyle = "#363a3e";
    c.font = "italic 28px Georgia, serif";
    c.fillText(variant === 0 ? "Sora" : "Mlle. Sora", 136, 174);
    c.font = "italic 20px Georgia, serif";
    c.fillText("Phnom Penh, Cambodge", 136, 208);
    c.fillStyle = "rgba(56,58,60,0.45)";
    c.fillRect(136, 224, 210, 2);
    c.fillRect(136, 244, 155, 2);

    // Circular Phnom Penh postal cancellation wave mark beside the stamp corner
    c.strokeStyle = "rgba(44,46,48,0.42)";
    c.lineWidth = 2.2;
    c.beginPath();
    c.arc(380, 96, 36, 0, Math.PI * 2);
    c.stroke();
    c.beginPath();
    c.arc(380, 96, 24, 0, Math.PI * 2);
    c.stroke();
    c.font = "bold 9px sans-serif";
    c.fillStyle = "rgba(44,46,48,0.5)";
    c.textAlign = "center";
    c.fillText("PHNOM PENH", 380, 72);
    c.fillText("POSTES", 380, 124);

    // Paper aging grain
    for (let i = 0; i < 650; i++) {
      c.fillStyle = `rgba(74,56,34,${0.04 + rand() * 0.08})`;
      c.fillRect(rand() * 512, rand() * 320, 1 + rand() * 2, 1 + rand() * 2);
    }
    tex.update(true);
    tex.anisotropicFilteringLevel = 8;
    this.cache.set(key, tex);
    return tex;
  }

  /** Perforated toilet paper sheet texture with subtle diamond quilting & tear-perforation dots. */
  toiletPaper(): DynamicTexture {
    const key = "__toilet_paper";
    const existing = this.cache.get(key);
    if (existing) return existing as DynamicTexture;
    const tex = new DynamicTexture(
      "T_studio_toilet_paper",
      { width: 256, height: 256 },
      this.scene,
      true,
    );
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    const rand = seededRandom(7731);
    c.fillStyle = "#cbc3b1";
    c.fillRect(0, 0, 256, 256);
    c.strokeStyle = "rgba(110,102,88,0.16)";
    c.lineWidth = 1;
    for (let i = -256; i < 512; i += 22) {
      c.beginPath();
      c.moveTo(i, 0);
      c.lineTo(i + 256, 256);
      c.stroke();
      c.beginPath();
      c.moveTo(i + 256, 0);
      c.lineTo(i, 256);
      c.stroke();
    }
    // Horizontal tear-line perforations
    c.fillStyle = "rgba(75,68,58,0.45)";
    for (let x = 6; x < 256; x += 12) {
      c.fillRect(x, 126, 5, 2);
    }
    for (let i = 0; i < 500; i++) {
      c.fillStyle = `rgba(88,80,68,${0.03 + rand() * 0.06})`;
      c.fillRect(rand() * 256, rand() * 256, 1 + rand() * 2, 1);
    }
    tex.update(true);
    tex.anisotropicFilteringLevel = 8;
    this.cache.set(key, tex);
    return tex;
  }
}
