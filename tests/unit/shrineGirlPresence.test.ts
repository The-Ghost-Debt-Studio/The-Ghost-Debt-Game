import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { describe, expect, it } from "vitest";
import {
  GIRL_PRESENCE,
  ShrineGirlPresence,
  ShrineGirlState,
  computeColdChill,
  computePresenceVisuals,
  computeTargetHeadAngles,
  styleShrineGirlMaterial,
} from "@/episodes/ep1/village/ShrineGirlPresence";
import { shrineGrain } from "@/episodes/ep1/village/shrineDetail";
import {
  buildChamberBindings,
  defaultSeatedAnchors,
  planChamberBindings,
  slack,
} from "@/episodes/ep1/village/shrineStrings";

describe("ShrineGirlPresence smooth appear/disappear choreography", () => {
  it("materializes strictly monotonically from 0 to 1 with transient mist that clears once solid", () => {
    const state = new ShrineGirlState("standing");
    state.appear();
    expect(state.phase).toBe("appearing");

    let t = 0;
    const dt = 1 / 60;
    const alphas: number[] = [];
    let peakMist = 0;
    let prevAlpha = 0;
    for (let i = 0; i < 90; i++) {
      t += dt;
      const step = state.step({ dt, time: t, lookedAt: false, distance: 4 });
      expect(step.alpha).toBeGreaterThanOrEqual(prevAlpha);
      prevAlpha = step.alpha;
      alphas.push(step.alpha);
      peakMist = Math.max(peakMist, step.mist);
    }

    expect(alphas[0]).toBeGreaterThan(0);
    expect(alphas[0]).toBeLessThan(0.15);
    expect(peakMist).toBeGreaterThan(0.5);
    expect(state.phase).toBe("present");
    expect(alphas[alphas.length - 1]).toBe(1);
    const settled = state.step({ dt, time: t + dt, lookedAt: false, distance: 4 });
    expect(settled.mist).toBe(0);
    expect(settled.drift).toBe(0);
    expect(settled.snap).toBe(0);
  });

  it("scary vanish holds with micro head-snap, dissolves strictly monotonically with C1/C2 continuity, lingers mist, then hides", () => {
    expect(GIRL_PRESENCE.appearSeconds.standing).toBeLessThanOrEqual(0.3);
    expect(GIRL_PRESENCE.vanishScarySeconds).toBeLessThanOrEqual(0.5);
    expect(GIRL_PRESENCE.vanishScarySeconds).toBeGreaterThanOrEqual(0.25);
    expect(GIRL_PRESENCE.vanishSlipSeconds).toBeGreaterThanOrEqual(0.15);

    const state = new ShrineGirlState("standing");
    state.appear(true);
    state.vanish("scary");
    expect(state.phase).toBe("vanishing");

    // During initial anticipation hold she stays solid with a smooth micro head-snap while mist gathers.
    const duringHold = computePresenceVisuals(
      "vanishing",
      GIRL_PRESENCE.vanishHoldSeconds * 0.75,
      "scary",
      1.2,
    );
    expect(duringHold.alpha).toBe(1);
    expect(duringHold.mist).toBeGreaterThan(0.05);
    expect(duringHold.drift).toBe(0);
    expect(duringHold.snap).toBeGreaterThan(0.95);

    let t = 1;
    const dt = 1 / 60;
    let sawMidFade = false;
    let sawLingerMistAfterGone = false;
    let maxDrift = 0;
    let peakSnap = 0;
    let prevAlpha = 1;
    let prevMist = 0;
    let prevDrift = 0;
    let maxAlphaStep = 0;
    let maxMistStep = 0;
    let maxDriftStep = 0;
    for (let i = 0; i < 240 && state.active; i++) {
      t += dt;
      const step = state.step({ dt, time: t, lookedAt: true, distance: 3 });
      // Strictly non-increasing opacity (zero strobing or alpha rebounds anywhere!).
      expect(step.alpha).toBeLessThanOrEqual(prevAlpha);
      maxAlphaStep = Math.max(maxAlphaStep, Math.abs(step.alpha - prevAlpha));
      maxMistStep = Math.max(maxMistStep, Math.abs(step.mist - prevMist));
      // Strictly non-decreasing receding drift while vanishing (resets to 0 once hidden).
      if (state.active) {
        expect(step.drift).toBeGreaterThanOrEqual(prevDrift);
        maxDriftStep = Math.max(maxDriftStep, Math.abs(step.drift - prevDrift));
        prevDrift = step.drift;
      }
      prevAlpha = step.alpha;
      prevMist = step.mist;
      if (step.alpha > 0.15 && step.alpha < 0.85) sawMidFade = true;
      if (step.alpha === 0 && step.mist > 0.05) sawLingerMistAfterGone = true;
      maxDrift = Math.max(maxDrift, step.drift);
      peakSnap = Math.max(peakSnap, step.snap);
    }

    expect(sawMidFade).toBe(true);
    expect(sawLingerMistAfterGone).toBe(true);
    expect(maxDrift).toBeGreaterThan(0.95);
    expect(peakSnap).toBeGreaterThan(0.95);
    // C2 continuity: per-frame steps stay smooth across fast hold, fade, and mist linger boundaries.
    expect(maxAlphaStep).toBeLessThan(0.1);
    expect(maxMistStep).toBeLessThan(0.12);
    expect(maxDriftStep).toBeLessThan(0.1);
    expect(state.phase).toBe("hidden");
    expect(state.active).toBe(false);
  });

  it("unseen slip vanish fades strictly monotonically without mist, drift, or head-snap", () => {
    const state = new ShrineGirlState("seated");
    state.appear(true);
    state.vanish("slip");

    const dt = 1 / 60;
    let t = 0;
    let sawMid = false;
    let prevAlpha = 1;
    let maxAlphaStep = 0;
    for (let i = 0; i < 60 && state.active; i++) {
      t += dt;
      const step = state.step({ dt, time: t, lookedAt: false, distance: 5 });
      expect(step.mist).toBe(0);
      expect(step.drift).toBe(0);
      expect(step.snap).toBe(0);
      expect(step.alpha).toBeLessThanOrEqual(prevAlpha);
      maxAlphaStep = Math.max(maxAlphaStep, Math.abs(step.alpha - prevAlpha));
      prevAlpha = step.alpha;
      if (step.alpha > 0.1 && step.alpha < 0.9) sawMid = true;
    }

    expect(sawMid).toBe(true);
    expect(maxAlphaStep).toBeLessThan(0.18);
    expect(state.phase).toBe("hidden");
  });

  it("seated girl starts bowed deep in shadow, lifts into a Kubrick stare, cocks crookedly, and fires one cock cue", () => {
    const before = computeTargetHeadAngles("seated", { x: 0.1, y: 1.5, z: 2.2 }, 0.72, false, 0, 1);
    expect(before.pitch).toBeGreaterThanOrEqual(0.32);

    const lifting = computeTargetHeadAngles(
      "seated",
      { x: 0.1, y: 1.5, z: 2.2 },
      0.72,
      true,
      2.2,
      3.2,
    );
    expect(lifting.pitch).toBeLessThan(-0.24);
    expect(lifting.roll).toBeGreaterThanOrEqual(0.22);

    const state = new ShrineGirlState("seated");
    state.appear(true);
    let cockCues = 0;
    for (let i = 0; i < 90; i++) {
      const step = state.step({ dt: 1 / 60, time: i / 60, lookedAt: true, distance: 2.3 });
      if (step.shouldPlayCockCue) cockCues++;
    }
    expect(cockCues).toBe(1);
  });

  it("standing girl approached from behind cranks her neck over her shoulder with coupled torso twist and one turn cue", () => {
    const state = new ShrineGirlState("standing");
    state.appear(true);

    // First frame spotted from behind fires turn cue once; subsequent frames do not.
    const first = state.step({
      dt: 0.05,
      time: 1.0,
      lookedAt: true,
      distance: 3.4,
      fromBehind: true,
    });
    expect(first.shouldPlayTurnCue).toBe(true);

    let t = 1.05;
    for (let i = 0; i < 60; i++) {
      t += 1 / 60;
      const step = state.step({
        dt: 1 / 60,
        time: t,
        lookedAt: true,
        distance: 3.4,
        fromBehind: true,
      });
      expect(step.shouldPlayTurnCue).toBe(false);
    }

    // Slow-then-snap over-the-shoulder lock-on when Sora stands directly behind her (-Z).
    const early = computeTargetHeadAngles(
      "standing",
      { x: 0.25, y: 1.55, z: -3.5 },
      1.27,
      true,
      0.16,
      1.2,
      { turnSign: -1 },
    );
    const locked = computeTargetHeadAngles(
      "standing",
      { x: -0.25, y: 1.55, z: -3.5 },
      1.27,
      true,
      0.72,
      1.85,
      { turnSign: -1, snap: 0.8 },
    );
    // Slow initial start, then snapped past -2.25 rad over her LEFT shoulder toward Sora's lamp (zero ±π flip!).
    expect(early.yaw).toBeLessThan(0);
    expect(early.yaw).toBeGreaterThan(-0.8);
    expect(locked.yaw).toBeLessThan(-2.25);
    expect(locked.torsoYaw).toBeLessThan(-0.32);
    expect(Math.abs(locked.roll)).toBeGreaterThan(0.28);

    // Face-on standing keeps front gaze clamped with zero torso twist.
    const front = computeTargetHeadAngles(
      "standing",
      { x: 0.3, y: 1.55, z: 3.5 },
      1.27,
      true,
      1.5,
      2.5,
    );
    expect(Math.abs(front.yaw)).toBeLessThan(0.5);
    expect(front.torsoYaw).toBe(0);
    expect(front.roll).toBeLessThan(-0.18);

    // Even if a scary dissolve triggers right after spotting, stareTime keeps advancing so she finishes turning.
    const quick = new ShrineGirlState("standing");
    quick.appear(true);
    quick.step({ dt: 0.1, time: 0.1, lookedAt: true, distance: 1.8, fromBehind: true });
    const stareAtVanish = quick.stareTime;
    quick.vanish("scary");
    for (let i = 0; i < 30; i++) {
      quick.step({
        dt: 1 / 60,
        time: 0.1 + i / 60,
        lookedAt: false,
        distance: 1.8,
        fromBehind: true,
      });
    }
    expect(quick.stareTime).toBeGreaterThan(stareAtVanish + 0.5);
  });

  it("gate passer fires one turn cue when spotted and turns over her shoulder toward Sora", () => {
    const state = new ShrineGirlState("passer");
    state.appear(true);

    const idleStep = state.step({ dt: 0.1, time: 1, lookedAt: false, distance: 6 });
    expect(idleStep.shouldPlayTurnCue).toBe(false);
    const awayAngles = computeTargetHeadAngles(
      "passer",
      { x: -0.6, y: 1.5, z: -6 },
      1.27,
      false,
      0,
      1,
    );
    expect(Math.abs(awayAngles.yaw)).toBeLessThan(0.15);

    const firstLook = state.step({ dt: 0.05, time: 1.05, lookedAt: true, distance: 6 });
    expect(firstLook.shouldPlayTurnCue).toBe(true);
    let t = 1.05;
    for (let i = 0; i < 60; i++) {
      t += 1 / 60;
      const step = state.step({ dt: 1 / 60, time: t, lookedAt: true, distance: 6 });
      expect(step.shouldPlayTurnCue).toBe(false);
    }

    const turnedAngles = computeTargetHeadAngles(
      "passer",
      { x: -0.8, y: 1.5, z: -6 },
      1.27,
      true,
      state.stareTime,
      t,
    );
    expect(Math.abs(turnedAngles.yaw)).toBeGreaterThan(2.0);
    expect(Math.abs(turnedAngles.roll)).toBeGreaterThan(0.18);
    expect(Math.abs(turnedAngles.torsoYaw)).toBeGreaterThan(0.25);
  });

  it("emits intensified proximity/stare/dissolve cold chill and resets cleanly on retry", () => {
    expect(computeColdChill(0, 1.5, true)).toBe(0);
    expect(computeColdChill(1, GIRL_PRESENCE.chillRange + 1, true)).toBe(0);
    const glancing = computeColdChill(1, 2.5, false);
    const staring = computeColdChill(1, 2.5, true);
    const dissolving = computeColdChill(0.9, 3.8, true, true);
    const steady = computeColdChill(0.9, 3.8, true, false);
    expect(staring).toBeGreaterThan(glancing);
    expect(dissolving).toBeGreaterThan(steady);
    expect(staring).toBeLessThanOrEqual(0.96);

    const state = new ShrineGirlState("seated");
    state.appear(true);
    state.step({ dt: 0.5, time: 1, lookedAt: true, distance: 2 });
    expect(state.engaged).toBe(true);
    state.hideInstant();
    expect(state.phase).toBe("hidden");
    expect(state.engaged).toBe(false);
    expect(state.stareTime).toBe(0);
  });

  it("calibrates WebGPU horror PBR materials for wet eyes, grounded corpse skin, damp hair, and cotton folds", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const make = (name: string) => {
        const m = new PBRMaterial(name, scene);
        styleShrineGirlMaterial(m);
        return m;
      };

      const eyes = make("M_ting_mong_offering_sitting_eyes");
      expect(eyes.clearCoat.isEnabled).toBe(true);
      expect(eyes.clearCoat.intensity).toBe(1);
      expect(eyes.clearCoat.roughness).toBeLessThanOrEqual(0.06);
      expect(eyes.clearCoat.indexOfRefraction).toBeGreaterThanOrEqual(1.5);
      expect(eyes.roughness).toBe(1);
      expect(eyes.enableSpecularAntiAliasing).toBe(false);
      expect(eyes.useRadianceOverAlpha).toBe(false);
      expect(eyes.useSpecularOverAlpha).toBe(false);

      const face = make("M_ting_mong_offering_sitting_face");
      expect(face.albedoColor.r).toBeLessThanOrEqual(0.84);
      expect(face.subSurface.isTranslucencyEnabled).toBe(true);
      expect(face.subSurface.translucencyIntensity).toBeLessThanOrEqual(0.07);
      expect(face.clearCoat.isEnabled).toBe(true);
      expect(face.useRadianceOverAlpha).toBe(false);
      expect(face.transparencyMode).toBeNull();
      // Verify hardware alpha blending engages automatically when `mesh.visibility < 1` and stays opaque at 1!
      const probe = CreateBox("probe_face", { size: 0.2 }, scene);
      probe.material = face;
      probe.visibility = 1;
      expect(face.needAlphaBlendingForMesh(probe)).toBe(false);
      probe.visibility = 0.5;
      expect(face.needAlphaBlendingForMesh(probe)).toBe(true);

      const hair = make("M_ting_mong_offering_standing_hair");
      expect(hair.transparencyMode).toBe(PBRMaterial.PBRMATERIAL_ALPHATESTANDBLEND);
      expect(hair.twoSidedLighting).toBe(false);
      expect(hair.anisotropy.isEnabled).toBe(true);
      expect(hair.anisotropy.intensity).toBeGreaterThanOrEqual(0.78);
      expect(hair.metallicF0Factor).toBeGreaterThanOrEqual(0.24);
      const hairPlugin = hair.pluginManager?.getPlugin("ShrineHairSolidFade");
      expect(hairPlugin).toBeTruthy();
      expect(hairPlugin?.getCustomCode("fragment", ShaderLanguage.WGSL)).toEqual({
        CUSTOM_FRAGMENT_BEFORE_FOG: "finalColor = vec4f(finalColor.rgb, 1.0);",
      });
      expect(hairPlugin?.getCustomCode("fragment", ShaderLanguage.GLSL)).toEqual({
        CUSTOM_FRAGMENT_BEFORE_FOG: "finalColor.a = 1.0;",
      });
      probe.material = hair;
      probe.visibility = 1;
      expect(hair.needAlphaTestingForMesh(probe)).toBe(true);
      expect(hair.needAlphaBlendingForMesh(probe)).toBe(true);
      probe.visibility = 0.2;
      expect(hair.needAlphaTestingForMesh(probe)).toBe(true);
      expect(hair.needAlphaBlendingForMesh(probe)).toBe(true);

      const body = make("M_ting_mong_offering_sitting_body");
      expect(body.albedoColor.r).toBeCloseTo(0.7, 2);
      expect(body.sheen.isEnabled).toBe(true);
      expect(body.sheen.intensity).toBeGreaterThanOrEqual(0.24);
      expect(body.sheen.albedoScaling).toBe(true);
      expect(body.subSurface.isTranslucencyEnabled).toBe(true);
      expect(body.subSurface.translucencyIntensity).toBeCloseTo(0.075, 3);
      expect(body.subSurface.useAlbedoToTintTranslucency).toBe(true);
      expect(body.detailMap.isEnabled).toBe(true);
      expect(body.detailMap.texture?.name).toBe("T_old_shrine_girl_cotton_weave");
      expect(body.detailMap.diffuseBlendLevel).toBeGreaterThanOrEqual(0.25);
      expect(body.detailMap.bumpLevel).toBeGreaterThanOrEqual(0.55);
      expect(body.metallicF0Factor).toBeGreaterThanOrEqual(0.2);
      expect(body.useRadianceOverAlpha).toBe(false);
      expect(body.useSpecularOverAlpha).toBe(false);

      const buttons = make("M_ting_mong_offering_sitting_buttons");
      expect(buttons.clearCoat.isEnabled).toBe(true);
      expect(buttons.detailMap.isEnabled).toBe(false);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it("excludes hair permanently and fading body materials from PrePassRenderer MRT depth writes", () => {
    const engine = new NullEngine();
    // Node vitest lacks OffscreenCanvas; provide a minimal 2D canvas stub for DynamicTexture.
    const fakeCtx = {
      clearRect: () => {},
      createRadialGradient: () => ({ addColorStop: () => {} }),
      fillRect: () => {},
      fillStyle: "",
    };
    engine.createCanvas = ((width: number, height: number) => ({
      width,
      height,
      getContext: () => fakeCtx,
    })) as unknown as typeof engine.createCanvas;
    const scene = new Scene(engine);
    try {
      const excludedMaterials: PBRMaterial[] = [];
      Object.defineProperty(scene, "prePassRenderer", {
        configurable: true,
        value: { excludedMaterials },
      });

      const root = new TransformNode("girl_root", scene);
      const body = new TransformNode("girl_body", scene);
      body.parent = root;
      const head = new TransformNode("girl_head", scene);
      head.parent = root;

      const bodyMat = new PBRMaterial("M_ting_mong_offering_standing_body", scene);
      styleShrineGirlMaterial(bodyMat);
      const faceMat = new PBRMaterial("M_ting_mong_offering_standing_face", scene);
      styleShrineGirlMaterial(faceMat);
      const hairMat = new PBRMaterial("M_ting_mong_offering_standing_hair", scene);
      styleShrineGirlMaterial(hairMat);
      const teethMat = new PBRMaterial("M_ting_mong_offering_standing_teeth", scene);
      styleShrineGirlMaterial(teethMat);

      const bodyMesh = CreateBox("m_body", { size: 0.4 }, scene);
      bodyMesh.material = bodyMat;
      const faceMesh = CreateBox("m_face", { size: 0.2 }, scene);
      faceMesh.material = faceMat;
      const hairMesh = CreateBox("m_hair", { size: 0.25 }, scene);
      hairMesh.material = hairMat;
      const teethMesh = CreateBox("m_teeth", { size: 0.1 }, scene);
      teethMesh.material = teethMat;

      const presence = new ShrineGirlPresence(
        scene,
        { root, body, head, meshes: [bodyMesh, faceMesh, hairMesh, teethMesh] },
        "standing",
      );

      // Deterministic alphaIndex ordering prevents interior bleed-through during dissolve.
      expect(bodyMesh.alphaIndex).toBe(10);
      expect(faceMesh.alphaIndex).toBe(10);
      expect(teethMesh.alphaIndex).toBe(14);
      expect(hairMesh.alphaIndex).toBe(16);

      // Solid warm pass: `_hair` is excluded from PREPASS_DEPTH, opaque body/face still write depth.
      presence.setWarmMode("solid");
      expect(excludedMaterials).toContain(hairMat);
      expect(excludedMaterials).not.toContain(bodyMat);
      expect(excludedMaterials).not.toContain(faceMat);

      // Fading warm pass: ALL offering materials are excluded (zero black hair cutout, zero 0.40 fog jump).
      presence.setWarmMode("fading");
      expect(excludedMaterials).toContain(hairMat);
      expect(excludedMaterials).toContain(bodyMat);
      expect(excludedMaterials).toContain(faceMat);
      expect(excludedMaterials).toContain(teethMat);

      // Hidden restores non-hair materials cleanly while keeping hair excluded until dispose.
      presence.setWarmMode("hidden");
      expect(excludedMaterials).toContain(hairMat);
      expect(excludedMaterials).not.toContain(bodyMat);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });

  it("applies cloth grain only to cloned offering dress materials and never to skin, eyes, or hair", () => {
    for (const dress of [
      "M_ting_mong_offering_sitting_body",
      "M_ting_mong_offering_standing_body",
      "M_ting_mong_offering_passer_body",
    ]) {
      expect(shrineGrain(dress)?.map).toBe("os_cloth");
    }
    for (const nonCloth of [
      "M_ting_mong_offering_sitting_skin",
      "M_ting_mong_offering_sitting_face",
      "M_ting_mong_offering_standing_eyes",
      "M_ting_mong_offering_passer_hair",
      "M_ting_mong_offering_passer_hair_base",
      "M_ting_mong_offering_sitting_lashes",
      "M_ting_mong_offering_sitting_brows",
      "M_ting_mong_offering_sitting_teeth",
      "M_ting_mong_offering_sitting_cord",
    ]) {
      expect(shrineGrain(nonCloth)).toBeNull();
    }
  });

  it("routes shrine interior red binding cords strictly outside torso, lap, stomach, arms, and hair", () => {
    const anchors = defaultSeatedAnchors();
    const plan = planChamberBindings(anchors);

    expect(plan.wristTethers.length).toBeGreaterThanOrEqual(4);
    expect(plan.waistTethers).toHaveLength(2);
    expect(plan.backdropWeb.length).toBeGreaterThanOrEqual(4);

    // 1. Every wrist tether must stay strictly forward of torso/chest/sleeves (`z >= 0.365`)
    //    and never pass through her kneeling lap (`y < 0.34, |x| < 0.21, z < 0.415`).
    for (const tether of plan.wristTethers) {
      for (let i = 1; i <= 20; i++) {
        const pt = slack(tether.from, tether.to, tether.sag, i / 20);
        expect(pt.z).toBeGreaterThanOrEqual(0.365);
        const insideLap = pt.y < 0.34 && Math.abs(pt.x) < 0.21 && pt.z < 0.415;
        expect(insideLap).toBe(false);
        const insideHead = pt.y > 0.67 && Math.abs(pt.x) < 0.14 && pt.z < 0.36;
        expect(insideHead).toBe(false);
      }
    }

    // 2. Exterior waist loop wraps strictly outside her waistband profile (>= 5 mm radial clearance).
    const bins = anchors.waistProfile.length;
    for (const pt of plan.waistLoop) {
      const dx = pt.x - anchors.waistCenter.x;
      const dz = pt.z - anchors.waistCenter.z;
      const r = Math.hypot(dx, dz);
      const a = ((Math.atan2(dz, dx) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      const bin = Math.round((a / (Math.PI * 2)) * bins) % bins;
      expect(r - anchors.waistProfile[bin]).toBeGreaterThanOrEqual(0.005);
    }

    // 3. Waist side-hip tethers pull strictly outward away from her torso (zero stomach/lap pierce).
    for (const tether of plan.waistTethers) {
      const sign = Math.sign(tether.to.x);
      for (let i = 0; i <= 16; i++) {
        const pt = slack(tether.from, tether.to, tether.sag, i / 16);
        expect((pt.x - anchors.waistCenter.x) * sign).toBeGreaterThanOrEqual(0.15);
      }
    }

    // 4. Background & overhead shrine web stays >= 10 cm behind her back OR >= 8 cm above her crown.
    for (const cord of plan.backdropWeb) {
      for (let i = 0; i <= 20; i++) {
        const pt = slack(cord.from, cord.to, cord.sag, i / 20);
        const clearBehind = pt.z <= -0.32;
        const clearAbove = pt.y >= 0.99;
        expect(clearBehind || clearAbove).toBe(true);
      }
    }
  });

  it("builds procedural chamber held & cut binding meshes cleanly with valid floor clearance", () => {
    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const seat = new TransformNode("test_seat", scene);
      const cordMat = new PBRMaterial("M_old_shrine_cord", scene);
      const { held, cut } = buildChamberBindings(scene, seat, cordMat, defaultSeatedAnchors());
      expect(held.getTotalVertices()).toBeGreaterThan(500);
      expect(cut.getTotalVertices()).toBeGreaterThan(500);
      expect(held.isEnabled()).toBe(true);
      expect(cut.isEnabled()).toBe(false);

      // Verify severed dangling wall cords in `cut` never sink below the shrine floor (`y >= 0`).
      const cutPos = cut.getVerticesData("position")!;
      let minCutY = Infinity;
      for (let i = 1; i < cutPos.length; i += 3) minCutY = Math.min(minCutY, cutPos[i]);
      expect(minCutY).toBeGreaterThanOrEqual(0);

      // Verify clean `letGo` / `holdAgain` toggle parity.
      held.setEnabled(false);
      cut.setEnabled(true);
      expect(held.isEnabled()).toBe(false);
      expect(cut.isEnabled()).toBe(true);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  });
});
