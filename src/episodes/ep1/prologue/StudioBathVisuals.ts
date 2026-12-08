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

/**
 * Runtime visuals for the 1932 Phnom Penh bathroom:
 * - Clean, tarnished live 3D `RenderTargetTexture` reflection in the antique mirror
 *   synced to the bathroom pendant bulb (active only while Sora is inside the bathroom).
 * - User-toggleable running cold tap water stream into the porcelain basin.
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
  private mirrorLightGain = 1;
  private readonly mirrorTargetTmp = new Vector3();
  private mirrorGlass: AbstractMesh | null = null;
  private faucetRunning = false;
  private clock = 0;

  constructor(
    private readonly scene: Scene,
    anchors: {
      mirrorAt: Vector3;
      faucetAt: Vector3;
    },
  ) {
    this.mirrorAt = anchors.mirrorAt.clone();

    // Live 3D reflection on the antique bathroom mirror (`bath_mirror_glass`).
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
        { width: 192, height: 240 },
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
      this.mirrorGlass = mirrorGlass;

      this.populateMirrorRenderList(mirrorGlass);
      scene.onDisposeObservable.addOnce(() => {
        const idx = scene.customRenderTargets.indexOf(rtt);
        if (idx >= 0) scene.customRenderTargets.splice(idx, 1);
        rtt.dispose();
        cam.dispose();
        roomFill.dispose();
      });
    }

    // Antique tarnished silvering & humid mist veil over the mirror glass.
    this.mirrorSteam = CreatePlane("bath_mirror_steam", { width: 0.53, height: 0.69 }, scene);
    this.mirrorSteam.position.set(
      anchors.mirrorAt.x,
      anchors.mirrorAt.y,
      anchors.mirrorAt.z + 0.0025,
    );
    this.mirrorSteam.rotation.y = Math.PI;
    this.mirrorSteam.material = this.makeMirrorPatinaMaterial();
    this.mirrorSteam.isPickable = false;

    // Running cold water stream from the brass faucet into the basin.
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
    this.faucetSplash.material = this.makeSplashMaterial();
    this.faucetSplash.isPickable = false;
    this.faucetSplash.isVisible = false;
  }

  /** Enables live mirror rendering only while Sora is inside the bathroom (zero cost outside). */
  setMirrorActive(active: boolean, eye?: Vector3, power = 1): void {
    if (!this.mirrorTex || !this.mirrorCam) return;
    // Babylon's refreshRate setter unconditionally calls resetRefreshCounter(), forcing a full
    // RTT render every frame. Only assign on state transitions so outside-bathroom cost is 0.
    if (!active) {
      if (this.mirrorTex.refreshRate !== RenderTargetTexture.REFRESHRATE_RENDER_ONCE) {
        this.mirrorTex.refreshRate = RenderTargetTexture.REFRESHRATE_RENDER_ONCE;
      }
      return;
    }
    if (this.mirrorTex.refreshRate !== 4) {
      this.mirrorTex.refreshRate = 4;
    }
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
      this.mirrorTargetTmp.set(
        this.mirrorAt.x - dx * 0.65,
        this.mirrorAt.y - dy * 0.35 - 0.04,
        this.mirrorAt.z + 2.15,
      );
      this.mirrorCam.setTarget(this.mirrorTargetTmp);
    }
  }

  /** Rebuilds the mirror RTT renderList after late rigid-hierarchy merging so no disposed meshes stay. */
  refreshMirrorRenderList(): void {
    if (this.mirrorGlass && !this.mirrorGlass.isDisposed()) {
      this.populateMirrorRenderList(this.mirrorGlass);
    }
  }

  warmupMeshes(): AbstractMesh[] {
    return [this.mirrorSteam, this.faucetStream, this.faucetSplash];
  }

  setFaucetRunning(on: boolean): void {
    this.faucetRunning = on;
    this.faucetStream.isVisible = on;
    this.faucetSplash.isVisible = on;
  }

  update(dt: number): void {
    if (!this.faucetRunning) return;
    this.clock += dt;
    const pulse = 0.88 + 0.12 * Math.sin(this.clock * 31) + 0.06 * Math.sin(this.clock * 53);
    this.faucetStream.scaling.set(pulse, 1, 2 - pulse);
    this.faucetMat.alpha = 0.38 + 0.08 * Math.sin(this.clock * 41);
    const sp = 0.82 + 0.28 * Math.abs(Math.sin(this.clock * 23));
    this.faucetSplash.scaling.set(sp, sp, 1);
    this.faucetSplash.rotation.y = this.clock * 2.4;
  }

  private populateMirrorRenderList(mirrorGlass: AbstractMesh): void {
    const rtt = this.mirrorTex;
    if (!rtt) return;
    const list: AbstractMesh[] = [];
    for (const m of this.scene.meshes) {
      if (m === mirrorGlass || m.isDisposed()) continue;
      if (!m.isVisible || !m.isEnabled() || m.getTotalVertices() === 0) continue;
      if (/^bath_mirror_|pickup_volume|_contact_shadow|^vfx_|^studio_phone_cord/.test(m.name))
        continue;
      const b = m.getBoundingInfo().boundingBox;
      if (b.minimumWorld.z <= -13.6 && b.maximumWorld.z >= this.mirrorAt.z + 0.02) {
        list.push(m);
      }
    }
    rtt.renderList = list;
    if (this.mirrorRoomFill) this.mirrorRoomFill.includedOnlyMeshes = [...list];
  }

  private makeMirrorPatinaMaterial(): PBRMaterial {
    const tex = new DynamicTexture(
      "T_bath_mirror_steam",
      { width: 256, height: 320 },
      this.scene,
      true,
    );
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    const rand = seededRandom(19325);
    c.clearRect(0, 0, 256, 320);

    const edge = c.createRadialGradient(128, 155, 72, 128, 160, 178);
    edge.addColorStop(0, "rgba(18, 22, 20, 0)");
    edge.addColorStop(0.68, "rgba(14, 18, 16, 0.18)");
    edge.addColorStop(0.92, "rgba(10, 12, 11, 0.56)");
    edge.addColorStop(1, "rgba(6, 8, 7, 0.78)");
    c.fillStyle = edge;
    c.fillRect(0, 0, 256, 320);

    for (let i = 0; i < 120; i++) {
      const x = rand() * 256;
      const y = rand() * 320;
      const nearBorder = x < 28 || x > 228 || y < 28 || y > 292;
      const r = nearBorder ? 1 + rand() * 4 : 0.6 + rand() * 1.4;
      c.fillStyle = nearBorder
        ? `rgba(18, 20, 17, ${0.14 + rand() * 0.24})`
        : `rgba(165, 176, 170, ${0.02 + rand() * 0.04})`;
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }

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

  private makeSplashMaterial(): PBRMaterial {
    const tex = new DynamicTexture("T_M_bath_faucet_splash", 128, this.scene, true);
    const c = tex.getContext() as unknown as CanvasRenderingContext2D;
    c.clearRect(0, 0, 128, 128);
    const g = c.createRadialGradient(64, 64, 36, 64, 64, 60);
    g.addColorStop(0, "rgba(180, 205, 200, 0)");
    g.addColorStop(0.6, "rgba(205, 224, 218, 0.75)");
    g.addColorStop(0.85, "rgba(160, 184, 180, 0.35)");
    g.addColorStop(1, "rgba(140, 165, 162, 0)");
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
    tex.hasAlpha = true;
    tex.update();

    const mat = new PBRMaterial("M_bath_faucet_splash", this.scene);
    mat.albedoTexture = tex;
    mat.opacityTexture = tex;
    mat.emissiveColor = new Color3(0.28, 0.34, 0.34);
    mat.disableLighting = true;
    mat.alpha = 0.36;
    mat.transparencyMode = PBRMaterial.PBRMATERIAL_ALPHABLEND;
    mat.disableDepthWrite = true;
    mat.zOffset = -2;
    return mat;
  }
}
