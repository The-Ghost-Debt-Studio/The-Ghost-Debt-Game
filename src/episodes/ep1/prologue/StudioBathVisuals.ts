import { FreeCamera } from "@babylonjs/core/Cameras/freeCamera";
import { PointLight } from "@babylonjs/core/Lights/pointLight";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { StandardMaterial } from "@babylonjs/core/Materials/standardMaterial";
import { DynamicTexture } from "@babylonjs/core/Materials/Textures/dynamicTexture";
import { RenderTargetTexture } from "@babylonjs/core/Materials/Textures/renderTargetTexture";
import { Color3, Color4 } from "@babylonjs/core/Maths/math.color";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateCylinder } from "@babylonjs/core/Meshes/Builders/cylinderBuilder";
import { CreatePlane } from "@babylonjs/core/Meshes/Builders/planeBuilder";
import type { AbstractMesh } from "@babylonjs/core/Meshes/abstractMesh";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import type { Scene } from "@babylonjs/core/scene";
import { seededRandom } from "@/audio/synth";
import { CreateTube } from "@babylonjs/core/Meshes/Builders/tubeBuilder";
import { Mesh as MeshClass } from "@babylonjs/core/Meshes/mesh";
import {
  FOOTFALL_TIMES,
  FOOTPRINTS,
  footprintHeading,
  footprintWetness,
  runtime,
} from "../data/studioScares";

interface RippleRing {
  mesh: Mesh;
  age: number;
  delay: number;
  active: boolean;
}

/**
 * Photorealistic runtime visual effects for the 1932 Phnom Penh bathroom:
 * - Clean, tarnished live 3D `RenderTargetTexture` reflection in the antique mirror
 *   synced to the flickering Edison pendant bulb (zero 2D cartoon cracks or painted arms).
 * - Running cold tap water, expanding dark cistern ripples, wet bare footprints from
 *   the bathroom door to the bed (beat 3) that dry slowly in the humid night, and long
 *   black hair, wet, hanging from the dipper over the cistern's edge.
 */
export class StudioBathVisuals {
  readonly mirrorSteam: Mesh;
  private readonly mirrorTex: RenderTargetTexture | null = null;
  private readonly mirrorCam: FreeCamera | null = null;
  private readonly mirrorMat: StandardMaterial | null = null;
  private readonly mirrorRoomFill: PointLight | null = null;
  private readonly mirrorAt: Vector3;
  private readonly faucetStream: Mesh;
  private readonly faucetSplash: Mesh;
  private readonly faucetMat: PBRMaterial;
  private readonly ripples: RippleRing[] = [];
  private readonly footprints: Mesh[] = [];
  private mirrorLightGain = 1;
  private mirrorActive = false;
  private mirrorFastRefresh = false;
  private faucetRunning = false;
  private footprintRevealT = -1;
  /** Seconds since the footprints were laid (they dry: footprintWetness), or -1. */
  private footprintAge = -1;
  private hair: MeshClass | null = null;
  private clock = 0;

  constructor(
    private readonly scene: Scene,
    anchors: {
      mirrorAt: Vector3;
      faucetAt: Vector3;
      tankAt: Vector3;
    },
  ) {
    this.mirrorAt = anchors.mirrorAt.clone();

    // 0. Live 3D reflection on the antique bathroom mirror (`bath_mirror_glass`).
    //    Only sees normal visible room geometry (never any ghost model!) and refreshes
    //    only while Sora is inside the bathroom.
    const mirrorGlass = scene.getMeshByName("bath_mirror_glass");
    if (mirrorGlass) {
      const camPos = new Vector3(this.mirrorAt.x, this.mirrorAt.y, this.mirrorAt.z + 0.03);
      const cam = new FreeCamera("bath_mirror_eye", camPos, scene);
      cam.setTarget(new Vector3(this.mirrorAt.x, this.mirrorAt.y - 0.05, this.mirrorAt.z + 2.2));
      cam.fov = 0.82;
      cam.minZ = 0.05;
      cam.maxZ = 14;
      cam.inputs.clear();
      cam.layerMask = 0x0fffffff;
      this.mirrorCam = cam;

      const rtt = new RenderTargetTexture(
        "bath_mirror_rtt",
        { width: 384, height: 480 },
        scene,
        false,
      );
      rtt.activeCamera = cam;
      rtt.clearColor = new Color4(0.015, 0.02, 0.02, 1);
      rtt.noPrePassRenderer = true;
      rtt.renderParticles = false;
      rtt.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
      rtt.uScale = -1;
      rtt.uOffset = 1;
      rtt.vScale = -1;
      rtt.vOffset = 1;
      rtt.level = 1.3;
      scene.customRenderTargets.push(rtt);
      this.mirrorTex = rtt;

      // Subtle mirror-pass fill synced to the real Edison bulb so the reflected room
      // stays legible in the tarnished silvering and flickers authentically with the bulb.
      const roomFill = new PointLight(
        "bath_mirror_room_fill",
        new Vector3(this.mirrorAt.x, 2.05, this.mirrorAt.z + 1.35),
        scene,
      );
      roomFill.diffuse.set(0.74, 0.8, 0.76);
      roomFill.specular.set(0.06, 0.07, 0.06);
      roomFill.intensity = 0;
      roomFill.range = 4.6;
      roomFill.shadowEnabled = false;
      this.mirrorRoomFill = roomFill;

      rtt.onBeforeRenderObservable.add(() => {
        roomFill.intensity = 1.35 * this.mirrorLightGain;
      });
      rtt.onAfterRenderObservable.add(() => {
        roomFill.intensity = 0;
      });

      const mat = new StandardMaterial("M_bath_live_mirror", scene);
      mat.diffuseTexture = rtt;
      mat.emissiveColor.set(0.64, 0.7, 0.67);
      mat.specularColor = Color3.Black();
      mat.disableLighting = true;
      mat.backFaceCulling = false;
      mirrorGlass.material = mat;
      this.mirrorMat = mat;

      this.populateMirrorRenderList(mirrorGlass);
    }

    // 1. Subtle antique tarnished silvering & monsoon humidity veil over the live reflection
    this.mirrorSteam = CreatePlane("bath_mirror_steam", { width: 0.53, height: 0.69 }, scene);
    this.mirrorSteam.position.set(
      anchors.mirrorAt.x,
      anchors.mirrorAt.y,
      anchors.mirrorAt.z + 0.0025,
    );
    this.mirrorSteam.rotation.y = Math.PI;
    this.mirrorSteam.material = this.makeMirrorPatinaMaterial();
    this.mirrorSteam.isPickable = false;

    // 2. Running cold water stream from left brass faucet into porcelain basin
    this.faucetMat = new PBRMaterial("M_bath_faucet_stream", scene);
    this.faucetMat.albedoColor = new Color3(0.76, 0.84, 0.86);
    this.faucetMat.emissiveColor = new Color3(0.06, 0.08, 0.09);
    this.faucetMat.metallic = 0;
    this.faucetMat.roughness = 0.06;
    this.faucetMat.alpha = 0.44;
    this.faucetMat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    this.faucetMat.disableDepthWrite = true;

    const streamLen = 0.175;
    this.faucetStream = CreateCylinder(
      "bath_faucet_stream",
      { diameterTop: 0.0065, diameterBottom: 0.0095, height: streamLen, tessellation: 10 },
      scene,
    );
    this.faucetStream.position.set(
      anchors.faucetAt.x,
      anchors.faucetAt.y - streamLen / 2,
      anchors.faucetAt.z,
    );
    this.faucetStream.material = this.faucetMat;
    this.faucetStream.isPickable = false;
    this.faucetStream.isVisible = false;

    this.faucetSplash = CreatePlane("bath_faucet_splash", { size: 0.055 }, scene);
    this.faucetSplash.position.set(
      anchors.faucetAt.x,
      anchors.faucetAt.y - streamLen + 0.005,
      anchors.faucetAt.z,
    );
    this.faucetSplash.rotation.x = Math.PI / 2;
    this.faucetSplash.material = this.makeRippleMaterial("M_bath_faucet_splash", 0.36);
    this.faucetSplash.isPickable = false;
    this.faucetSplash.isVisible = false;

    // 3. Concentric ripples on the dark tiled water cistern (1 shared material + mesh.visibility)
    const sharedRippleMat = this.makeRippleMaterial("M_bath_tank_ripple", 1);
    for (let i = 0; i < 3; i++) {
      const mesh = CreatePlane(`bath_tank_ripple_${i}`, { size: 0.68 }, scene);
      mesh.position.set(anchors.tankAt.x, anchors.tankAt.y + 0.003 + i * 0.0004, anchors.tankAt.z);
      mesh.rotation.x = Math.PI / 2;
      mesh.material = sharedRippleMat;
      mesh.isPickable = false;
      mesh.isVisible = false;
      mesh.visibility = 0;
      this.ripples.push({ mesh, age: 0, delay: i * 0.48, active: false });
    }

    // 4. Wet bare footprints leading from the bathroom doorway out into the bedroom & hall
    this.buildFootprints();
  }

  /** Enables live mirror rendering only while Sora is inside the bathroom (zero cost outside). */
  setMirrorActive(active: boolean, fastRefresh = false, eye?: Vector3, power = 1): void {
    this.mirrorActive = active;
    this.mirrorFastRefresh = fastRefresh;
    if (!this.mirrorTex || !this.mirrorCam) return;
    if (!active) {
      this.mirrorTex.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
      return;
    }
    this.mirrorTex.refreshRate = fastRefresh ? 1 : 2;
    this.mirrorLightGain = Math.max(0.04, Math.min(1.25, power));
    if (this.mirrorMat) {
      const gain = Math.max(0.06, Math.min(1.1, power));
      this.mirrorMat.emissiveColor.set(0.64 * gain, 0.7 * gain, 0.67 * gain);
    }
    if (eye) {
      const dx = Math.max(-0.55, Math.min(0.55, eye.x - this.mirrorAt.x));
      const dy = Math.max(-0.35, Math.min(0.35, eye.y - this.mirrorAt.y));
      this.mirrorCam.position.set(
        this.mirrorAt.x + dx * 0.14,
        this.mirrorAt.y + dy * 0.14,
        this.mirrorAt.z + 0.035,
      );
      this.mirrorCam.setTarget(
        new Vector3(
          this.mirrorAt.x - dx * 0.65,
          this.mirrorAt.y - dy * 0.35 - 0.04,
          this.mirrorAt.z + 2.15,
        ),
      );
    }
  }

  /** Meshes to reveal momentarily during scene warmup so shaders never compile mid-scare. */
  warmupMeshes(): AbstractMesh[] {
    return [
      this.mirrorSteam,
      this.faucetStream,
      this.faucetSplash,
      ...this.ripples.map((r) => r.mesh),
      ...this.footprints,
    ];
  }

  setFaucetRunning(on: boolean): void {
    this.faucetRunning = on;
    this.faucetStream.isVisible = on;
    this.faucetSplash.isVisible = on;
  }

  triggerTankRipples(): void {
    for (const r of this.ripples) {
      r.age = -r.delay;
      r.active = true;
      r.mesh.scaling.set(0.14, 0.14, 1);
      r.mesh.visibility = 0;
      r.mesh.isVisible = false;
    }
  }

  /**
   * Lays the wet footprints: at once (they are found already there), or stepping in
   * one after another (`gradual`). `age`: seconds since they were made (a checkpoint
   * restored later finds them drier, or gone).
   */
  showWetFootprints(visible: boolean, gradual = false, age = 0): void {
    this.footprintRevealT = visible && gradual ? 0 : -1;
    this.footprintAge = visible ? age : -1;
    for (const fp of this.footprints) {
      fp.isVisible = visible && !gradual;
      fp.visibility = visible && !gradual ? 1 : 0;
    }
  }

  /** Long black hair, wet, hanging from the dipper over the edge of the cistern. */
  showHair(visible: boolean): void {
    if (visible && !this.hair) this.hair = this.buildHair();
    this.hair?.setEnabled(visible);
  }

  update(dt: number): void {
    this.clock += dt;
    if (this.faucetRunning) {
      const pulse = 0.88 + 0.12 * Math.sin(this.clock * 31) + 0.06 * Math.sin(this.clock * 53);
      this.faucetStream.scaling.set(pulse, 1, 2 - pulse);
      this.faucetMat.alpha = 0.38 + 0.08 * Math.sin(this.clock * 41);
      const sp = 0.82 + 0.28 * Math.abs(Math.sin(this.clock * 23));
      this.faucetSplash.scaling.set(sp, sp, 1);
      this.faucetSplash.rotation.y = this.clock * 2.4;
    }

    if (this.footprintAge >= 0) {
      this.footprintAge += dt;
      if (this.footprintRevealT >= 0) this.footprintRevealT += dt;
      const n = this.footprints.length;
      this.footprints.forEach((fp, i) => {
        // Stepping in, one after another, as each heel lands; then drying, the oldest first.
        const stepped =
          this.footprintRevealT < 0
            ? 1
            : Math.max(0, Math.min(1, (this.footprintRevealT - FOOTFALL_TIMES[i]) / 0.09));
        const wet = footprintWetness(this.footprintAge, i, n) * stepped;
        fp.isVisible = wet > 0.01;
        fp.visibility = wet;
      });
    }

    for (const r of this.ripples) {
      if (!r.active) continue;
      r.age += dt;
      if (r.age < 0) continue;
      const life = 2.1;
      const p = r.age / life;
      if (p >= 1) {
        r.active = false;
        r.mesh.isVisible = false;
        r.mesh.visibility = 0;
        continue;
      }
      r.mesh.isVisible = true;
      const scale = 0.12 + 0.92 * Math.pow(p, 0.72);
      r.mesh.scaling.set(scale, scale, 1);
      // Faint: rings on dark water show only where they catch the bulb.
      r.mesh.visibility = Math.sin(p * Math.PI) * (1 - p) * 0.13;
    }

    if (this.mirrorTex && !this.mirrorActive) {
      this.mirrorTex.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
    } else if (this.mirrorTex && this.mirrorFastRefresh) {
      this.mirrorTex.refreshRate = 1;
    }
  }

  private populateMirrorRenderList(mirrorGlass: AbstractMesh): void {
    const rtt = this.mirrorTex;
    if (!rtt) return;
    const list: AbstractMesh[] = [];
    for (const m of this.scene.meshes) {
      if (m === mirrorGlass) continue;
      if (!m.isVisible || m.getTotalVertices() === 0) continue;
      if (/^bath_mirror_|pickup_volume|_contact_shadow|^vfx_|^studio_phone_cord/.test(m.name))
        continue;
      const b = m.getBoundingInfo().boundingBox;
      if (b.minimumWorld.z <= -11.5 && b.maximumWorld.z >= this.mirrorAt.z + 0.02) {
        list.push(m);
      }
    }
    rtt.renderList = list;
    if (this.mirrorRoomFill) {
      this.mirrorRoomFill.includedOnlyMeshes = [...list];
    }
  }

  /** Delicate tarnished mercury-glass foxing around the frame edges & humid bathroom mist. */
  private makeMirrorPatinaMaterial(): PBRMaterial {
    const tex = new DynamicTexture(
      "T_bath_mirror_steam",
      { width: 512, height: 640 },
      this.scene,
      true,
    );
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    const rand = seededRandom(19325);
    c.clearRect(0, 0, 512, 640);

    const edge = c.createRadialGradient(256, 310, 145, 256, 320, 355);
    edge.addColorStop(0, "rgba(18, 22, 20, 0)");
    edge.addColorStop(0.68, "rgba(14, 18, 16, 0.18)");
    edge.addColorStop(0.92, "rgba(10, 12, 11, 0.56)");
    edge.addColorStop(1, "rgba(6, 8, 7, 0.78)");
    c.fillStyle = edge;
    c.fillRect(0, 0, 512, 640);

    for (let i = 0; i < 240; i++) {
      const x = rand() * 512;
      const y = rand() * 640;
      const nearBorder = x < 55 || x > 457 || y < 55 || y > 585;
      const r = nearBorder ? 2 + rand() * 8 : 1 + rand() * 2.5;
      c.fillStyle = nearBorder
        ? `rgba(18, 20, 17, ${0.14 + rand() * 0.24})`
        : `rgba(165, 176, 170, ${0.02 + rand() * 0.04})`;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }

    const mist = c.createLinearGradient(0, 420, 0, 640);
    mist.addColorStop(0, "rgba(180, 192, 186, 0)");
    mist.addColorStop(1, "rgba(176, 188, 182, 0.16)");
    c.fillStyle = mist;
    c.fillRect(0, 420, 512, 220);

    tex.hasAlpha = true;
    tex.update();

    const mat = new PBRMaterial("M_bath_mirror_steam", this.scene);
    mat.albedoTexture = tex;
    mat.opacityTexture = tex;
    mat.emissiveTexture = tex;
    mat.emissiveColor = new Color3(0.45, 0.48, 0.46);
    mat.disableLighting = true;
    mat.alpha = 0.72;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    mat.disableDepthWrite = true;
    mat.backFaceCulling = false;
    mat.zOffset = -1;
    return mat;
  }

  private makeRippleMaterial(name: string, alpha: number): PBRMaterial {
    const tex = new DynamicTexture(`T_${name}`, 256, this.scene, true);
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    c.clearRect(0, 0, 256, 256);
    const g = c.createRadialGradient(128, 128, 72, 128, 128, 122);
    g.addColorStop(0, "rgba(180, 205, 200, 0)");
    g.addColorStop(0.55, "rgba(195, 218, 212, 0.72)");
    g.addColorStop(0.72, "rgba(225, 238, 232, 0.92)");
    g.addColorStop(0.86, "rgba(160, 184, 180, 0.35)");
    g.addColorStop(1, "rgba(140, 165, 162, 0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 256, 256);
    tex.hasAlpha = true;
    tex.update();

    const mat = new PBRMaterial(name, this.scene);
    mat.albedoTexture = tex;
    mat.opacityTexture = tex;
    mat.emissiveColor = new Color3(0.28, 0.34, 0.34);
    mat.disableLighting = true;
    mat.alpha = alpha;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    mat.disableDepthWrite = true;
    mat.zOffset = -2;
    return mat;
  }

  /**
   * A wet bare footprint as it lies on old boards: the heel, the outer edge of the sole
   * (the arch leaves nothing), the ball, and five toes apart from it, the big one
   * largest; water gathered darker round the rims, and drips fallen beside it. A left
   * foot, toes up the texture; the right is the same mirrored.
   */
  private buildFootprints(): void {
    const W = 160;
    const H = 360;
    const tex = new DynamicTexture(
      "T_bath_wet_footprint",
      { width: W, height: H },
      this.scene,
      true,
    );
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    const rand = seededRandom(1405);
    c.clearRect(0, 0, W, H);
    const pad = (x: number, y: number, rx: number, ry: number, rot: number, a: number) => {
      c.save();
      c.translate(x, y);
      c.rotate(rot);
      // Damp all through, wetter at the rim where the water gathers.
      const g = c.createRadialGradient(0, 0, 0, 0, 0, Math.max(rx, ry));
      g.addColorStop(0, `rgba(0,0,0,${a * 0.86})`);
      g.addColorStop(0.72, `rgba(0,0,0,${a * 0.92})`);
      g.addColorStop(0.9, `rgba(0,0,0,${a})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = g;
      c.beginPath();
      c.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      c.fill();
      c.restore();
    };
    c.filter = "blur(1.4px)";
    // Heel.
    pad(78, 302, 27, 36, 0.04, 0.85);
    // The outer edge of the sole, heel to ball (the left foot's outside is on the left).
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      pad(
        56 + 4 * Math.sin(t * Math.PI),
        268 - t * 120,
        14 - 3 * Math.sin(t * Math.PI),
        16,
        0.1,
        0.72,
      );
    }
    // Ball of the foot, wide, slanting down to the little toe's side.
    pad(80, 132, 40, 27, -0.14, 0.88);
    // Toes, big toe on the inside (right), apart from the ball by a dry gap.
    const toes: [number, number, number, number, number][] = [
      [112, 70, 14, 18, 0.88],
      [86, 62, 9, 11.5, 0.8],
      [68, 68, 8, 10.5, 0.78],
      [52, 80, 7.5, 9.5, 0.75],
      [38, 96, 6.5, 8, 0.7],
    ];
    for (const [x, y, rx, ry, a] of toes) pad(x, y, rx, ry, -0.1, a);
    // Drips that fell beside it as she walked.
    for (let k = 0; k < 7; k++) {
      const r = 1.5 + rand() * 3;
      pad(20 + rand() * 120, 30 + rand() * 300, r, r * (0.9 + rand() * 0.3), 0, 0.5 + rand() * 0.4);
    }
    c.filter = "none";
    tex.hasAlpha = true;
    tex.update();

    const mat = new PBRMaterial("M_bath_wet_footprint", this.scene);
    // Water darkens wood and lies on it glossy.
    mat.albedoColor = new Color3(0.012, 0.011, 0.01);
    mat.opacityTexture = tex;
    mat.metallic = 0;
    mat.roughness = 0.05;
    // Standing water mirrors what light there is: the prints show by their sheen.
    mat.environmentIntensity = 1.8;
    mat.alpha = 0.9;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    mat.disableDepthWrite = true;
    mat.backFaceCulling = false;
    mat.zOffset = -2;

    // From the bathroom door to the bed's west side (FOOTPRINTS), each pointing on.
    FOOTPRINTS.forEach(([bx, by, foot], i) => {
      const fp = CreatePlane(`bath_wet_footprint_${i}`, { width: 0.105, height: 0.25 }, this.scene);
      const heading = footprintHeading(i);
      // Toes towards the heading (Blender), in the game's axes.
      const toX = -Math.cos(heading);
      const toZ = -Math.sin(heading);
      // Each foot a little to its own side of the line walked ((-toZ, toX) is her left).
      const side = -foot * 0.045;
      const pos = runtime(bx, by, 0.004);
      pos.x += -toZ * side;
      pos.z += toX * side;
      fp.position.copyFrom(pos);
      fp.rotation.set(Math.PI / 2, Math.atan2(toX, toZ), 0);
      fp.scaling.x = foot === -1 ? 1 : -1;
      fp.material = mat;
      fp.isPickable = false;
      fp.isVisible = false;
      fp.visibility = 0;
      this.footprints.push(fp);
    });
  }

  /**
   * Wet hair: a clump lying in the dipper's bowl, over its rim, and down the front of
   * the cistern, clinging to the tiles as wet hair clings, strands parting as they fall.
   */
  private buildHair(): MeshClass {
    const rand = seededRandom(1932_14);
    const strands: MeshClass[] = [];
    // The dipper on the cistern's front rim (tools/areas/studio_bathroom.py: bowl centre
    // (0.58, 15.77), rim 0.978 m up, radius 9.6 cm; the cistern's face at y 15.712).
    const bowl = { x: 0.58, y: 15.77, z: 0.88 };
    // Wet hair clumps into locks: each strand follows its lock, a little apart from it.
    const locks = Array.from({ length: 9 }, (_, k) => ({
      spread: (k / 8 - 0.5) * 2 + (rand() - 0.5) * 0.3,
      fall: 0.14 + rand() * 0.3,
      wander: (rand() - 0.5) * 0.05,
    }));
    for (let k = 0; k < 90; k++) {
      const lock = locks[k % locks.length];
      const spread = lock.spread + (rand() - 0.5) * 0.12;
      const x0 = bowl.x + spread * 0.035 + (rand() - 0.5) * 0.004;
      const fall = lock.fall * (0.8 + rand() * 0.3);
      const wander = lock.wander + (rand() - 0.5) * 0.008;
      const pts = [
        // In the bowl, lying in the water left in it.
        runtime(x0 + (rand() - 0.5) * 0.03, bowl.y + (rand() - 0.3) * 0.04, bowl.z + 0.004),
        runtime(x0, bowl.y - 0.05, bowl.z + 0.05),
        // Over the bowl's south rim.
        runtime(x0 + spread * 0.008, 15.672, 0.982),
        runtime(x0 + spread * 0.014, 15.668, 0.95),
        // Down the cistern's face, clinging, gathering into locks as it falls.
        runtime(x0 + spread * 0.02 + wander * 0.3, 15.705, 0.9),
        runtime(x0 + spread * 0.016 + wander * 0.6, 15.706, 0.86 - fall * 0.3),
        runtime(x0 + spread * 0.01 + wander, 15.706, 0.86 - fall * 0.7),
        runtime(x0 + spread * 0.006 + wander * 1.2, 15.705, 0.86 - fall),
      ];
      const tube = CreateTube(
        `bath_hair_${k}`,
        { path: pts, radius: 0.00038 + rand() * 0.00022, tessellation: 3, cap: 0 },
        this.scene,
      );
      strands.push(tube);
    }
    const hair = MeshClass.MergeMeshes(strands, true, true) ?? strands[0];
    hair.name = "bath_wet_hair";
    const mat = new PBRMaterial("M_bath_wet_hair", this.scene);
    mat.albedoColor = new Color3(0.012, 0.01, 0.009);
    mat.metallic = 0;
    // Wet: a tight, bright sheen along each strand.
    mat.roughness = 0.28;
    mat.backFaceCulling = false;
    hair.material = mat;
    hair.isPickable = false;
    hair.receiveShadows = true;
    return hair;
  }
}
