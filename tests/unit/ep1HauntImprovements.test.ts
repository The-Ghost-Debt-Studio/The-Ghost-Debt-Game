import { afterEach, describe, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { AssetContainer } from "@babylonjs/core/assetContainer";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import type { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { ghostDissolveCurves, wearWhiteGhostLook } from "@/episodes/ep1/entities/whiteGhostLook";
import { Preay } from "@/episodes/ep1/entities/Preay";
import {
  hauntFlag,
  indoorScareAllowed,
  mistakeEscalation,
} from "@/episodes/ep1/data/villageHaunts";
import {
  PROCESSION_MILESTONES,
  TokenProcession,
  type ProcessionCue,
} from "@/episodes/ep1/data/oldShrine";
import { WellAbyss, WellShaftDread } from "@/episodes/ep1/village/WellAbyss";
import { VillageDoor } from "@/episodes/ep1/act1/VillageDoor";
import { NeakTa } from "@/episodes/ep1/entities/NeakTa";
import { VigilGhostBrain } from "@/episodes/ep1/village/VigilGhostBrain";
import {
  TAXI_STANDERS,
  taxiPass,
  taxiPassBeat,
  taxiSpiritAt,
} from "@/episodes/ep1/travel/taxiApparitions";

describe("Episode 1 unified Preay dissolve, hair solid-fade & shadow-mist", () => {
  let engine: NullEngine | null = null;
  afterEach(() => {
    engine?.dispose();
    engine = null;
  });

  it("computes strictly monotonic C2 dissolve curves with a mid-fade dark mist bell", () => {
    const start = ghostDissolveCurves(0);
    const end = ghostDissolveCurves(1);
    expect(start.alpha).toBe(0);
    expect(start.mist).toBe(0);
    expect(end.alpha).toBe(1);
    expect(end.mist).toBe(0);

    let prevEase = -1;
    let prevTone = -1;
    let peakMist = 0;
    for (let i = 0; i <= 50; i++) {
      const c = ghostDissolveCurves(i / 50);
      expect(c.fadeEase).toBeGreaterThanOrEqual(prevEase);
      expect(c.tone).toBeGreaterThanOrEqual(prevTone);
      prevEase = c.fadeEase;
      prevTone = c.tone;
      peakMist = Math.max(peakMist, c.mist);
    }
    expect(peakMist).toBeGreaterThan(0.75);
  });

  it("configures zero-recompile PBR materials upfront and preserves pipeline flags across dissolves", () => {
    engine = new NullEngine();
    const scene = new Scene(engine);
    const asset = new AssetContainer(scene);

    const dressMesh = CreateBox("ghost_dress", { size: 0.4 }, scene);
    const dressMat = new PBRMaterial("ghost_dress_mat", scene);
    dressMesh.material = dressMat;

    const faceMesh = CreateBox("ghost_face", { size: 0.2 }, scene);
    const faceMat = new PBRMaterial("ghost_face_mat", scene);
    faceMesh.material = faceMat;

    const hairMesh = CreateBox("ghost_hair", { size: 0.25 }, scene);
    const hairMat = new PBRMaterial("ghost_hair_mat", scene);
    hairMesh.material = hairMat;

    asset.meshes.push(dressMesh, faceMesh, hairMesh);
    asset.materials.push(dressMat, faceMat, hairMat);

    // Check wearWhiteGhostLook directly on fresh materials
    const directHair = new PBRMaterial("test_hair", scene);
    wearWhiteGhostLook(directHair);
    expect(directHair.transparencyMode).toBe(PBRMaterial.PBRMATERIAL_ALPHATESTANDBLEND);
    expect(directHair.needDepthPrePass).toBe(true);
    expect(directHair.useRadianceOverAlpha).toBe(false);
    expect(directHair.useSpecularOverAlpha).toBe(false);
    expect(directHair.pluginManager?.getPlugin("GhostHairSolidFade")).toBeTruthy();

    const directFace = new PBRMaterial("test_face", scene);
    wearWhiteGhostLook(directFace);
    expect(directFace.transparencyMode).toBeNull();
    expect(directFace.needDepthPrePass).toBe(true);
    expect(directFace.clearCoat.isEnabled).toBe(true);
    expect(directFace.clearCoat.intensity).toBeGreaterThan(0.15);

    const preay = new Preay(asset, "test_preay");
    const clonedMats = preay.figure.meshes
      .map((m) => m.material)
      .filter((m): m is PBRMaterial => m instanceof PBRMaterial);
    const initialModes = clonedMats.map((m) => ({
      mode: m.transparencyMode,
      prepass: m.needDepthPrePass,
      cutoff: m.alphaCutOff,
    }));

    // Sweep presence through solid -> fading -> hidden -> solid: pipeline flags must NEVER mutate!
    for (const v of [1, 0.72, 0.35, 0, 0.5, 1]) {
      preay.setPresence(v);
      clonedMats.forEach((m, idx) => {
        expect(m.transparencyMode).toBe(initialModes[idx].mode);
        expect(m.needDepthPrePass).toBe(initialModes[idx].prepass);
        expect(m.alphaCutOff).toBe(initialModes[idx].cutoff);
      });
    }

    preay.setWarmMode("fading");
    expect(preay.presence).toBeCloseTo(0.5, 2);
    expect(preay.isEnabled()).toBe(true);
    preay.setWarmMode("hidden");
    expect(preay.presence).toBe(0);
    expect(preay.isEnabled()).toBe(false);

    // Regression: setEnabled(false) while presence === 1 must not block subsequent setPresence(1) re-enable.
    preay.setPresence(1, 0);
    expect(preay.isEnabled()).toBe(true);
    preay.setEnabled(false);
    expect(preay.isEnabled()).toBe(false);
    preay.setPresence(1, 0);
    expect(preay.isEnabled()).toBe(true);
    preay.dispose();
  });
});

describe("Episode 1 mistake escalation and Act I -> II -> III indoor scare pacing", () => {
  it("escalates pace tightening, ambient chill, and restless creaks monotonically up to tier 3", () => {
    const t0 = mistakeEscalation(0);
    const t1 = mistakeEscalation(1);
    const t2 = mistakeEscalation(2);
    const t3 = mistakeEscalation(3);
    const t9 = mistakeEscalation(9);

    expect(t0).toEqual({
      level: 0,
      paceScale: 1,
      ambientChill: 0,
      creakInterval: Infinity,
    });
    expect(t1.paceScale).toBeLessThan(t0.paceScale);
    expect(t2.paceScale).toBeLessThan(t1.paceScale);
    expect(t3.paceScale).toBeLessThan(t2.paceScale);
    expect(t1.ambientChill).toBeGreaterThan(0);
    expect(t3.ambientChill).toBeGreaterThan(t2.ambientChill);
    expect(t3.creakInterval).toBeLessThan(t1.creakInterval);
    expect(t9).toEqual(t3);
  });

  it("holds heavier face-to-face indoor scares until vigil/Act II or ritual mistakes", () => {
    const earlyClean = {
      houseTime: 6,
      callComplete: false,
      vigilStarted: false,
      act2Started: false,
      mistakes: 0,
    };
    expect(indoorScareAllowed("housePass", earlyClean)).toBe(false);
    expect(indoorScareAllowed("houseDoorway", earlyClean)).toBe(false);
    expect(indoorScareAllowed("houseFlash", earlyClean)).toBe(false);

    // Peripheral pass unlocks after 12s clean upstairs (or 5s after a ritual mistake).
    expect(indoorScareAllowed("housePass", { ...earlyClean, houseTime: 12 })).toBe(true);
    expect(indoorScareAllowed("housePass", { ...earlyClean, mistakes: 1 })).toBe(true);

    // Doorway scare unlocks once vigil/call begins (or a mistake) and Sora has been upstairs >= 10s.
    expect(
      indoorScareAllowed("houseDoorway", { ...earlyClean, houseTime: 11, callComplete: true }),
    ).toBe(true);
    expect(indoorScareAllowed("houseDoorway", { ...earlyClean, houseTime: 11, mistakes: 1 })).toBe(
      true,
    );

    // Close-up flash scare stays held in early Act I, unlocking in Act II, deep vigil, or mistakes >= 2.
    expect(
      indoorScareAllowed("houseFlash", { ...earlyClean, houseTime: 20, callComplete: true }),
    ).toBe(false);
    expect(
      indoorScareAllowed("houseFlash", { ...earlyClean, houseTime: 36, vigilStarted: true }),
    ).toBe(true);
    expect(indoorScareAllowed("houseFlash", { ...earlyClean, act2Started: true })).toBe(true);
    expect(indoorScareAllowed("houseFlash", { ...earlyClean, mistakes: 2 })).toBe(true);

    expect(hauntFlag("portraitSkew")).toBe("ep1.haunt.portraitSkew");
    expect(hauntFlag("shedDoor")).toBe("ep1.haunt.shedDoor");
  });
});

describe("Act III Bronze Token dread procession along the old forest trail", () => {
  it("stays quiet when inactive and fires vacuum -> tremor -> cordGust -> ringAwake in order", () => {
    const proc = new TokenProcession();
    expect(
      proc.update(0.1, {
        active: false,
        trailDistance: 0.5,
        trailAlong: 20,
        clearingDistance: 30,
      }),
    ).toEqual([]);
    expect(proc.dread).toBe(0);
    expect(proc.silence).toBe(0);

    const seen: ProcessionCue[] = [];
    const walk = (trailAlong: number, clearingDistance: number, steps = 20) => {
      for (let i = 0; i < steps; i++) {
        seen.push(
          ...proc.update(0.05, {
            active: true,
            trailDistance: 0.6,
            trailAlong,
            clearingDistance,
          }),
        );
      }
    };

    walk(PROCESSION_MILESTONES.gate + 1, 38);
    expect(seen).toEqual(["vacuum"]);
    const gateDread = proc.dread;
    expect(gateDread).toBeGreaterThan(0.18);
    expect(proc.silence).toBeGreaterThan(0.4);

    walk(PROCESSION_MILESTONES.midTrail + 1, 24);
    expect(seen).toEqual(["vacuum", "tremor"]);

    walk(PROCESSION_MILESTONES.bend + 1, 14);
    expect(seen).toEqual(["vacuum", "tremor", "cordGust"]);

    walk(52, PROCESSION_MILESTONES.clearingDist - 2);
    expect(seen).toEqual(["vacuum", "tremor", "cordGust", "ringAwake"]);
    expect(proc.ringAwake).toBe(true);
    expect(proc.dread).toBeGreaterThan(gateDread);
    expect(proc.chill).toBeGreaterThan(0.4);

    // Repeating at the same spot never re-fires cues.
    walk(52, 8, 10);
    expect(seen).toEqual(["vacuum", "tremor", "cordGust", "ringAwake"]);

    // Leaving or placing the token decays all pressures smoothly to zero.
    for (let i = 0; i < 60; i++) {
      proc.update(0.05, {
        active: false,
        trailDistance: 0.5,
        trailAlong: 52,
        clearingDistance: 6,
      });
    }
    expect(proc.ringAwake).toBe(false);
    expect(proc.dread).toBeLessThan(0.01);
    expect(proc.silence).toBeLessThan(0.01);
  });
});

describe("Bottomless brick well deep-shaft dread (no pop-up)", () => {
  it("scrapes while approaching, hushes when leaning over the rim, and sinks away under direct stare", () => {
    const well = new WellShaftDread();
    let scraped = false;
    for (let t = 0; t < 7; t += 0.1) {
      const cue = well.update(0.1, {
        active: true,
        distance: 4.0,
        lookingDown: 0.1,
        facingWell: 0.8,
        lampOpen: true,
      });
      if (cue === "scrape") scraped = true;
    }
    expect(scraped).toBe(true);
    expect(well.shimmer).toBe(0);

    // Leaning over the rim immediately hushes the scrape and brings up the fleeting deep shimmer.
    const hush = well.update(0.05, {
      active: true,
      distance: 1.5,
      lookingDown: 0.72,
      facingWell: 0.9,
      lampOpen: true,
    });
    expect(hush).toBe("hush");
    expect(well.peering).toBe(true);

    let peakShimmer = 0;
    for (let i = 0; i < 14; i++) {
      well.update(0.05, {
        active: true,
        distance: 1.5,
        lookingDown: 0.72,
        facingWell: 0.9,
        lampOpen: true,
      });
      peakShimmer = Math.max(peakShimmer, well.shimmer);
    }
    expect(peakShimmer).toBeGreaterThan(0.75);
    expect(well.chill).toBeGreaterThan(0.2);
    expect(well.dread).toBeGreaterThan(0.2);

    // Continued staring lets the pale shimmer melt back into pitch black.
    for (let i = 0; i < 80; i++) {
      well.update(0.05, {
        active: true,
        distance: 1.5,
        lookingDown: 0.72,
        facingWell: 0.9,
        lampOpen: true,
      });
    }
    expect(well.shimmer).toBe(0);

    // Walking far away (> 6.5 m) rearms for a future visit.
    well.update(0.05, {
      active: true,
      distance: 8.0,
      lookingDown: 0,
      facingWell: 0,
      lampOpen: true,
    });
    const rearmedCue = well.update(0.05, {
      active: true,
      distance: 1.5,
      lookingDown: 0.72,
      facingWell: 0.9,
      lampOpen: true,
    });
    expect(rearmedCue).toBe("hush");
  });

  it("orients WellAbyss submerged reflection toward the camera from any approach side", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const abyss = new WellAbyss(scene, -9.5, 0.14, 33.0);
      abyss.update(new Vector3(-9.5, 1.5, 34.4), true, false, 1.2, 0.85);
      expect(abyss.plugin.facingXZ.x).toBeCloseTo(0, 3);
      expect(abyss.plugin.facingXZ.y).toBeCloseTo(1, 3);

      abyss.update(new Vector3(-8.1, 1.5, 33.0), true, false, 1.4, 0.85);
      expect(abyss.plugin.facingXZ.x).toBeCloseTo(1, 3);
      expect(abyss.plugin.facingXZ.y).toBeCloseTo(0, 3);
      abyss.dispose();
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});

describe("Tool shed door half-shut micro-haunt (VillageDoor.creakAjar / nudgeOpen)", () => {
  it("eases an opened door partway shut without restoring its collider and nudges back open smoothly", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const leaf = CreateBox("interact_shed_door", { width: 0.06, height: 2.0, depth: 0.9 }, scene);
      leaf.position.set(2, 1, 3);
      const padlock = CreateBox("shed_padlock", {}, scene);
      const door = new VillageDoor(
        scene,
        { name: leaf.name, position: leaf.position.clone(), yaw: 0, extras: {}, node: leaf },
        "col_shed_door",
        padlock.name,
      );
      door.open(true);
      const wideAngle = Math.abs((leaf.parent as TransformNode).rotation.y);
      expect(wideAngle).toBeGreaterThan(1.4);
      expect(door.isAjar).toBe(false);

      door.creakAjar(0.45, 0.3);
      expect(door.isAjar).toBe(true);
      for (let i = 0; i < 40; i++) door.update(0.1);
      const ajarAngle = Math.abs((leaf.parent as TransformNode).rotation.y);
      expect(ajarAngle).toBeLessThan(wideAngle * 0.6);
      expect(ajarAngle).toBeGreaterThan(wideAngle * 0.35);
      expect(padlock.isEnabled()).toBe(false);

      door.nudgeOpen(1.0);
      expect(door.isAjar).toBe(false);
      for (let i = 0; i < 30; i++) door.update(0.1);
      expect(Math.abs((leaf.parent as TransformNode).rotation.y)).toBeCloseTo(wideAngle, 2);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});

describe("Episode 1 unified smooth ghost appear/vanish transitions", () => {
  let engine: NullEngine | null = null;
  afterEach(() => {
    engine?.dispose();
    engine = null;
  });

  it("drives NeakTa fade with zero pipeline-flag mutations and dark mist mid-dissolve", () => {
    engine = new NullEngine();
    const scene = new Scene(engine);
    const asset = new AssetContainer(scene);
    const body = CreateBox("neakta_body", { size: 0.6 }, scene);
    const mat = new PBRMaterial("M_neakta_standing", scene);
    body.material = mat;
    asset.meshes.push(body);
    asset.materials.push(mat);

    const guardian = new NeakTa(asset, "test_neakta");
    guardian.setEnabled(true);
    const skin = guardian.meshes[0].material as PBRMaterial;
    const initialMode = skin.transparencyMode;
    const initialPrepass = skin.needDepthPrePass;
    expect(initialMode).toBeNull();
    expect(initialPrepass).toBe(true);

    for (const v of [0, 0.25, 0.5, 0.85, 1, 0.4, 0]) {
      guardian.fade(v);
      expect(skin.transparencyMode).toBe(initialMode);
      expect(skin.needDepthPrePass).toBe(initialPrepass);
    }

    guardian.fade(0.5);
    const midMist = scene.meshes.filter((m) => m.name.startsWith("test_neakta_shadow_mist_"));
    expect(midMist.length).toBeGreaterThan(0);
    expect(midMist.every((m) => m.isEnabled())).toBe(true);

    guardian.fade(1);
    expect(midMist.every((m) => !m.isEnabled())).toBe(true);
    guardian.dispose();
  });

  it("lingers VigilGhost dark shadow-mist briefly after body opacity hits zero", () => {
    const brain = new VigilGhostBrain();
    const darkStill = {
      feet: new Vector3(-2.4, 0, -13.5),
      speed: 0,
      lampLit: false,
      crouched: true,
      hiding: false,
      hasSight: true,
    };
    brain.summon();
    for (let i = 0; i < 60; i++) brain.update(0.05, darkStill);
    expect(brain.state).toBe("watching");

    brain.banish();
    // Advance just past body dissolve (2.22 s) into the post-vanish mist linger window (2.22..2.64 s)
    for (let i = 0; i < 47; i++) brain.update(0.05, darkStill);
    expect(brain.state).toBe("vanishing");
    expect(brain.presence).toBe(0);
    expect(brain.lightLevel).toBe(0);
    expect(brain.mistOverride).toBeGreaterThan(0.05);

    // Finishes cleanly to idle once mist clears
    for (let i = 0; i < 12; i++) brain.update(0.05, darkStill);
    expect(brain.state).toBe("idle");
    expect(brain.mistOverride).toBeUndefined();
  });

  it("ramps Taxi roadside stander and road-crossing apparitions smoothly from 0 -> 1 -> 0", () => {
    const stander = TAXI_STANDERS[0];
    const sStart = taxiSpiritAt(stander.from + 0.01)!;
    const sMid = taxiSpiritAt(30.4)!;
    const sEnd = taxiSpiritAt(stander.until - 0.01)!;
    expect(sStart.presence).toBeLessThan(0.05);
    expect(sMid.presence).toBeCloseTo(1, 3);
    expect(sEnd.presence).toBeLessThan(0.05);

    const crossing = taxiPass("crossing");
    const beat = taxiPassBeat(crossing);
    const cStart = taxiSpiritAt(crossing.start + 0.005)!;
    const cBeat = taxiSpiritAt(beat)!;
    const cEnd = taxiSpiritAt(crossing.start + crossing.seconds - 0.005)!;
    expect(cStart.presence).toBeLessThan(0.05);
    expect(cBeat.presence).toBeCloseTo(1, 3);
    expect(cEnd.presence).toBeLessThan(0.05);
  });
});
