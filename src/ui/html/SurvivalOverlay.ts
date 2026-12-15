import { t } from "@/data/strings";
import "./survival.css";

export interface SurvivalHudState {
  /** 0–1 remaining sprint stamina. */
  stamina: number;
  /** True while Sora is winded and recovering. */
  exhausted: boolean;
  /** True while actively sprinting. */
  sprinting: boolean;
  /** True while hiding inside a wardrobe and an inspection/breath check is relevant. */
  inWardrobe: boolean;
  /** True while the ghost is right outside the wardrobe listening at the slats. */
  wardrobeDanger: boolean;
  /** True while holding Space / Breath button inside the wardrobe. */
  holdingBreath: boolean;
  /** 0–1 remaining lung capacity while holding breath. */
  breath: number;
  /** 0–1 horror danger intensity (chase, Krasue red lock-on, wardrobe inspection). */
  danger: number;
  /** 0–1 instantaneous cardiac thump amplitude from SurvivalAudio. */
  pulse: number;
  /** True when reduced motion is enabled (suppresses rhythmic vignette pulsing). */
  reducedMotion: boolean;
  /** Optional urgent chase banner text (e.g. during Act III Escape Run). */
  banner?: string;
  /** True on touch devices (adjusts Space prompt to Breath button). */
  touchEnabled?: boolean;
  /** True when HUD should be suppressed (cutscenes, pause, menus). */
  hidden?: boolean;
  /** 0–1 hurricane lamp kerosene tank level. */
  lampOil?: number;
  /** Current hurricane lamp state ("open" | "shuttered" | "out"). */
  lampState?: "open" | "shuttered" | "out";
  /** Ordinary matches remaining in Sora's satchel. */
  matchesLeft?: number;
  /** Ordinary matches struck/used so far to light the lamp or incense. */
  matchesUsed?: number;
}

/**
 * Minimalist, diegetic horror survival overlay for Episode 1:
 * surfaces stamina/breath during chases, plus a subtle diegetic Lamp & Matches
 * readout showing lamp oil % and exact % of matches used for lighting the lamp.
 */
export class SurvivalOverlay {
  private readonly vignette = document.createElement("div");
  private readonly meter = document.createElement("div");
  private readonly label = document.createElement("div");
  private readonly track = document.createElement("div");
  private readonly fill = document.createElement("div");
  private readonly banner = document.createElement("div");
  private readonly gear = document.createElement("div");
  private readonly lampValue = document.createElement("span");
  private readonly lampFill = document.createElement("div");
  private readonly matchValue = document.createElement("span");
  private readonly matchFill = document.createElement("div");
  private lastMatchesUsed = -1;
  private matchPulseTimer: ReturnType<typeof setTimeout> | null = null;
  // Dirty-checking cache so steady frames perform zero DOM writes or style invalidations.
  private lastHidden: boolean | null = null;
  private lastVigOpacity = "";
  private lastBreathHold = false;
  private lastMeterVisible = false;
  private lastFillTransform = "";
  private lastFillClass = "";
  private lastLabelText = "";
  private lastLabelClass = "";
  private lastBannerText = "";
  private lastBannerHidden = true;
  private lastGearHidden = true;
  private lastLampText = "";
  private lastLampTransform = "";
  private lastLampClass = "";
  private lastMatchText = "";
  private lastMatchTransform = "";
  private lastMatchClass = "";

  constructor() {
    this.vignette.className = "survival-vignette";
    this.meter.className = "survival-meter";
    this.label.className = "survival-label";
    this.track.className = "survival-track";
    this.fill.className = "survival-fill";
    this.track.append(this.fill);
    this.meter.append(this.label, this.track);
    this.banner.className = "escape-banner";
    this.banner.hidden = true;

    // Bottom-right diegetic Lamp & Matches status panel
    this.gear.className = "survival-gear";
    this.gear.hidden = true;

    const lampRow = document.createElement("div");
    lampRow.className = "survival-gear-row";
    const lampMeta = document.createElement("div");
    lampMeta.className = "survival-gear-meta";
    const lampTitle = document.createElement("span");
    lampTitle.className = "survival-gear-name";
    lampTitle.textContent = t("survival.lamp");
    this.lampValue.className = "survival-gear-val";
    lampMeta.append(lampTitle, this.lampValue);
    const lampTrack = document.createElement("div");
    lampTrack.className = "survival-gear-track";
    this.lampFill.className = "survival-gear-fill lamp";
    lampTrack.append(this.lampFill);
    lampRow.append(lampMeta, lampTrack);

    const matchRow = document.createElement("div");
    matchRow.className = "survival-gear-row";
    const matchMeta = document.createElement("div");
    matchMeta.className = "survival-gear-meta";
    const matchTitle = document.createElement("span");
    matchTitle.className = "survival-gear-name";
    matchTitle.textContent = t("survival.matches");
    this.matchValue.className = "survival-gear-val";
    matchMeta.append(matchTitle, this.matchValue);
    const matchTrack = document.createElement("div");
    matchTrack.className = "survival-gear-track";
    this.matchFill.className = "survival-gear-fill matches";
    matchTrack.append(this.matchFill);
    matchRow.append(matchMeta, matchTrack);

    this.gear.append(lampRow, matchRow);
    document.body.append(this.vignette, this.meter, this.banner, this.gear);
  }

  update(s: SurvivalHudState): void {
    const hidden = Boolean(s.hidden);
    if (hidden) {
      if (this.lastHidden !== true) {
        this.lastHidden = true;
        if (this.lastVigOpacity !== "0") {
          this.lastVigOpacity = "0";
          this.vignette.style.opacity = "0";
        }
        if (this.lastMeterVisible) {
          this.lastMeterVisible = false;
          this.meter.classList.remove("visible");
        }
        if (!this.lastBannerHidden) {
          this.lastBannerHidden = true;
          this.banner.hidden = true;
        }
        if (!this.lastGearHidden) {
          this.lastGearHidden = true;
          this.gear.hidden = true;
        }
      }
      return;
    }
    this.lastHidden = false;

    // 1. Subtle peripheral heartbeat / tunnel-vision vignette
    const pulseBoost = s.reducedMotion ? 0 : s.pulse * 0.28;
    const fatigueTint = s.exhausted ? 0.34 : Math.max(0, (0.35 - s.stamina) / 0.35) * 0.2;
    const breathTint = s.holdingBreath ? 0.3 + (1 - s.breath) * 0.45 : 0;
    const dangerTint = s.danger * 0.55;
    const vigOpacity = Math.min(0.88, Math.max(dangerTint + pulseBoost, fatigueTint, breathTint));
    const vigStr = vigOpacity > 0.02 ? vigOpacity.toFixed(2) : "0";
    if (vigStr !== this.lastVigOpacity) {
      this.lastVigOpacity = vigStr;
      this.vignette.style.opacity = vigStr;
    }
    const breathHold = s.holdingBreath && s.danger < 0.7;
    if (breathHold !== this.lastBreathHold) {
      this.lastBreathHold = breathHold;
      this.vignette.classList.toggle("breath-hold", breathHold);
    }

    // 2. Whisper-thin stamina OR wardrobe breath meter (hidden when full & calm)
    if (s.inWardrobe && (s.wardrobeDanger || s.holdingBreath || s.breath < 0.98)) {
      if (!this.lastMeterVisible) {
        this.lastMeterVisible = true;
        this.meter.classList.add("visible");
      }
      const low = s.breath < 0.28;
      const fillTransform = `scaleX(${Math.max(0, Math.min(1, s.breath)).toFixed(3)})`;
      if (fillTransform !== this.lastFillTransform) {
        this.lastFillTransform = fillTransform;
        this.fill.style.transform = fillTransform;
      }
      const fillClass = `survival-fill ${low ? "breath-low" : "breath"}`;
      if (fillClass !== this.lastFillClass) {
        this.lastFillClass = fillClass;
        this.fill.className = fillClass;
      }
      let labelText: string;
      let labelClass: string;
      if (s.holdingBreath) {
        labelText = t(low ? "survival.almostOut" : "survival.holding");
        labelClass = `survival-label ${low ? "urgent" : ""}`;
      } else if (s.wardrobeDanger) {
        labelText = t(s.touchEnabled ? "survival.atDoorTouch" : "survival.atDoor");
        labelClass = "survival-label urgent";
      } else {
        labelText = t("survival.catching");
        labelClass = "survival-label";
      }
      if (labelText !== this.lastLabelText) {
        this.lastLabelText = labelText;
        this.label.textContent = labelText;
      }
      if (labelClass !== this.lastLabelClass) {
        this.lastLabelClass = labelClass;
        this.label.className = labelClass;
      }
    } else if (s.sprinting || s.exhausted || s.stamina < 0.97) {
      if (!this.lastMeterVisible) {
        this.lastMeterVisible = true;
        this.meter.classList.add("visible");
      }
      const fillTransform = `scaleX(${Math.max(0, Math.min(1, s.stamina)).toFixed(3)})`;
      if (fillTransform !== this.lastFillTransform) {
        this.lastFillTransform = fillTransform;
        this.fill.style.transform = fillTransform;
      }
      const fillClass = `survival-fill ${s.exhausted ? "exhausted" : ""}`;
      if (fillClass !== this.lastFillClass) {
        this.lastFillClass = fillClass;
        this.fill.className = fillClass;
      }
      const labelText = s.exhausted ? t("survival.outOfBreath") : "";
      if (labelText !== this.lastLabelText) {
        this.lastLabelText = labelText;
        this.label.textContent = labelText;
      }
      const labelClass = `survival-label ${s.exhausted ? "urgent" : ""}`;
      if (labelClass !== this.lastLabelClass) {
        this.lastLabelClass = labelClass;
        this.label.className = labelClass;
      }
    } else if (this.lastMeterVisible) {
      this.lastMeterVisible = false;
      this.meter.classList.remove("visible");
    }

    // 3. Urgent escape banner (Act III Escape Run or Krasue Red Lock-On)
    if (s.banner) {
      if (s.banner !== this.lastBannerText) {
        this.lastBannerText = s.banner;
        this.banner.textContent = s.banner;
      }
      if (this.lastBannerHidden) {
        this.lastBannerHidden = false;
        this.banner.hidden = false;
      }
    } else if (!this.lastBannerHidden) {
      this.lastBannerHidden = true;
      this.banner.hidden = true;
    }

    // 4. Diegetic Lamp Oil & Matches % readout (shows % used when lighting the lamp)
    if (s.lampOil !== undefined && s.matchesLeft !== undefined) {
      if (this.lastGearHidden) {
        this.lastGearHidden = false;
        this.gear.hidden = false;
      }
      const oil = Math.max(0, Math.min(1, s.lampOil));
      const oilPct = Math.round(oil * 100);
      const stateTag =
        s.lampState === "open"
          ? t("survival.lit")
          : s.lampState === "shuttered"
            ? t("survival.shuttered")
            : t("survival.out");
      const lampText = `${oilPct}% · ${stateTag}`;
      if (lampText !== this.lastLampText) {
        this.lastLampText = lampText;
        this.lampValue.textContent = lampText;
      }
      const lampTransform = `scaleX(${oil.toFixed(3)})`;
      if (lampTransform !== this.lastLampTransform) {
        this.lastLampTransform = lampTransform;
        this.lampFill.style.transform = lampTransform;
      }
      const lampClass = `survival-gear-fill lamp ${oil < 0.25 ? "low" : s.lampState === "out" ? "out" : ""}`;
      if (lampClass !== this.lastLampClass) {
        this.lastLampClass = lampClass;
        this.lampFill.className = lampClass;
      }

      const left = Math.max(0, Math.round(s.matchesLeft));
      const used = Math.max(0, Math.round(s.matchesUsed ?? 0));
      const total = Math.max(1, left + used);
      const usedPct = Math.round((used / total) * 100);
      const remainFrac = Math.max(0, Math.min(1, left / total));
      const matchText = t("survival.matchesUsed", { used: usedPct, left, total });
      if (matchText !== this.lastMatchText) {
        this.lastMatchText = matchText;
        this.matchValue.textContent = matchText;
      }
      const matchTransform = `scaleX(${remainFrac.toFixed(3)})`;
      if (matchTransform !== this.lastMatchTransform) {
        this.lastMatchTransform = matchTransform;
        this.matchFill.style.transform = matchTransform;
      }
      const matchClass = `survival-gear-fill matches ${left <= 2 ? "low" : ""}`;
      if (matchClass !== this.lastMatchClass) {
        this.lastMatchClass = matchClass;
        this.matchFill.className = matchClass;
      }

      if (this.lastMatchesUsed >= 0 && used > this.lastMatchesUsed) {
        this.gear.classList.add("match-struck");
        if (this.matchPulseTimer) clearTimeout(this.matchPulseTimer);
        this.matchPulseTimer = setTimeout(() => {
          this.gear.classList.remove("match-struck");
        }, 1200);
      }
      this.lastMatchesUsed = used;
    } else if (!this.lastGearHidden) {
      this.lastGearHidden = true;
      this.gear.hidden = true;
    }
  }

  dispose(): void {
    if (this.matchPulseTimer) clearTimeout(this.matchPulseTimer);
    this.vignette.remove();
    this.meter.remove();
    this.banner.remove();
    this.gear.remove();
  }
}
