import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import HavokPhysics from "@babylonjs/havok";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { Mesh } from "@babylonjs/core/Meshes/mesh";
import { VertexData } from "@babylonjs/core/Meshes/mesh.vertexData";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Quaternion, Vector3 } from "@babylonjs/core/Maths/math.vector";
import { PhysicsRaycastResult } from "@babylonjs/core/Physics/physicsRaycastResult";
import type { PhysicsEngine } from "@babylonjs/core/Physics/v2/physicsEngine";
import { HavokPlugin } from "@babylonjs/core/Physics/v2/Plugins/havokPlugin";
import {
  CharacterSupportedState,
  PhysicsCharacterController,
} from "@babylonjs/core/Physics/v2/characterController";
import "@babylonjs/core/Physics/joinedPhysicsEngineComponent";
import "@babylonjs/core/Physics/v2/physicsEngineComponent";
import { buildLevel } from "@/core/levelBuilder";
import { GRAVITY } from "@/core/physics";
import { DEFAULT_PLAYER_CONFIG } from "@/player/PlayerConfig";
import { isLfsPointer } from "./lfsAsset";

const VILLAGE_GLB = fileURLToPath(
  new URL("../../public/assets/ep1/ep1_area_village.glb", import.meta.url),
);

describe.skipIf(isLfsPointer(VILLAGE_GLB))("Attic stair Havok physics walkthrough", () => {
  it("lets Sora walk smoothly from both loom room doors up the steps, landing, flight into the attic and back down", async () => {
    await MeshoptDecoder.ready;
    const doc = await new NodeIO()
      .registerExtensions(ALL_EXTENSIONS)
      .registerDependencies({ "meshopt.decoder": MeshoptDecoder })
      .read(VILLAGE_GLB);

    const engine = new NullEngine();
    const scene = new Scene(engine);
    try {
      const wasmPath = path.resolve(
        process.cwd(),
        "node_modules/@babylonjs/havok/lib/esm/HavokPhysics.wasm",
      );
      const wasmBytes = fs.readFileSync(wasmPath);
      const wasmBinary = wasmBytes.buffer.slice(
        wasmBytes.byteOffset,
        wasmBytes.byteOffset + wasmBytes.byteLength,
      );
      const havok = await HavokPhysics({ wasmBinary });
      const plugin = new HavokPlugin(true, havok);
      scene.enablePhysics(GRAVITY.clone(), plugin);

      // Match Babylon glTF loader __root__ handedness flip: (x,y,z)_gltf -> (-x, y, z)_babylon.
      const gltfRoot = new TransformNode("__root__", scene);
      gltfRoot.rotationQuaternion = new Quaternion(0, 1, 0, 0);
      gltfRoot.scaling.set(1, 1, -1);

      const colMeshes: Mesh[] = [];
      for (const n of doc.getRoot().listNodes()) {
        const name = n.getName();
        if (!name.startsWith("col_") || !n.getMesh()) continue;
        const wm = n.getWorldMatrix();
        const prim = n.getMesh()!.listPrimitives()[0];
        const posAcc = prim.getAttribute("POSITION");
        const idxAcc = prim.getIndices();
        if (!posAcc || !idxAcc) continue;
        const positions = new Float32Array(posAcc.getCount() * 3);
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (let i = 0; i < posAcc.getCount(); i++) {
          const p = posAcc.getElement(i, [0, 0, 0]);
          const gx = wm[0] * p[0] + wm[4] * p[1] + wm[8] * p[2] + wm[12];
          const gy = wm[1] * p[0] + wm[5] * p[1] + wm[9] * p[2] + wm[13];
          const gz = wm[2] * p[0] + wm[6] * p[1] + wm[10] * p[2] + wm[14];
          positions[i * 3] = gx;
          positions[i * 3 + 1] = gy;
          positions[i * 3 + 2] = gz;
          if (gx < minX) minX = gx;
          if (gx > maxX) maxX = gx;
          if (gz < minZ) minZ = gz;
          if (gz > maxZ) maxZ = gz;
        }
        if (maxX < -9 || minX > 9 || maxZ < -36 || minZ > -9) continue;
        const m = new Mesh(name, scene);
        m.parent = gltfRoot;
        const vd = new VertexData();
        vd.positions = positions;
        vd.indices = Array.from(idxAcc.getArray()!);
        vd.applyToMesh(m);
        m.metadata = { gltf: { extras: n.getExtras() } };
        colMeshes.push(m);
      }

      const level = buildLevel(scene, colMeshes);
      expect(level.colliders.find((c) => c.name === "col_attic_stair")?.shape).toBe("mesh");
      expect(level.colliders.find((c) => c.name === "col_attic_stair_steps")?.shape).toBe("mesh");
      expect(level.colliders.find((c) => c.name === "col_attic_stair_rail_e")?.shape).toBe("mesh");

      const half = DEFAULT_PLAYER_CONFIG.standHeight / 2;
      const physics = scene.getPhysicsEngine() as PhysicsEngine;
      const ray = new PhysicsRaycastResult();
      const rayFrom = new Vector3();
      const rayTo = new Vector3();
      const walk = (
        label: string,
        start: [number, number, number],
        waypoints: [number, number][],
      ) => {
        const ctrl = new PhysicsCharacterController(
          new Vector3(start[0], start[1] + half, start[2]),
          {
            capsuleHeight: DEFAULT_PLAYER_CONFIG.standHeight,
            capsuleRadius: DEFAULT_PLAYER_CONFIG.radius,
          },
          scene,
        );
        ctrl.maxSlopeCosine = Math.cos((DEFAULT_PLAYER_CONFIG.maxSlopeDeg * Math.PI) / 180);
        ctrl.acceleration = 1;
        ctrl.maxAcceleration = DEFAULT_PLAYER_CONFIG.acceleration;
        ctrl.maxCastIterations = 10;
        const dt = 1 / 60;
        const speed = DEFAULT_PLAYER_CONFIG.walkSpeed;
        let wi = 0;
        let stuckTicks = 0;
        let peakFeetY = start[1];

        for (let step = 0; step < 60 * 20 && wi < waypoints.length; step++) {
          const pos = ctrl.getPosition();
          peakFeetY = Math.max(peakFeetY, pos.y - half);
          const [tx, tz] = waypoints[wi];
          const dx = tx - pos.x;
          const dz = tz - pos.z;
          const dist = Math.hypot(dx, dz);
          if (dist < 0.16) {
            wi++;
            stuckTicks = 0;
            continue;
          }
          const fx = dx / dist;
          const fz = dz / dist;
          const forward = new Vector3(fx, 0, fz);
          const support = ctrl.checkSupport(dt, Vector3.Down());
          const supported = support.supportedState === CharacterSupportedState.SUPPORTED;
          if (supported) {
            const desired = new Vector3(fx * speed, 0, fz * speed);
            const vel = ctrl.calculateMovement(
              dt,
              forward,
              support.averageSurfaceNormal,
              ctrl.getVelocity(),
              support.averageSurfaceVelocity,
              desired,
              Vector3.Up(),
            );
            if (vel.dot(Vector3.Up()) > 1e-3) {
              const len = vel.length();
              vel.normalizeFromLength(len);
              const horizLen = len / support.averageSurfaceNormal.dot(Vector3.Up());
              const side = support.averageSurfaceNormal.cross(vel);
              side.cross(Vector3.Up()).scaleToRef(horizLen, vel);
            }
            ctrl.setVelocity(vel);
          } else {
            const cur = ctrl.getVelocity();
            ctrl.setVelocity(new Vector3(fx * speed, cur.y + GRAVITY.y * dt, fz * speed));
          }
          const before = pos.clone();
          ctrl.integrate(dt, support, GRAVITY);
          if (supported && support.averageSurfaceNormal.y >= 0.98) {
            const p = ctrl.getPosition();
            const feetY = p.y - half;
            rayFrom.set(p.x, feetY + DEFAULT_PLAYER_CONFIG.radius, p.z);
            rayTo.set(p.x, feetY - DEFAULT_PLAYER_CONFIG.groundSnap, p.z);
            physics.raycastToRef(rayFrom, rayTo, ray);
            if (ray.hasHit && ray.hitNormalWorld.y >= 0.98) {
              const gap = feetY - ray.hitPointWorld.y;
              if (gap > ctrl.keepDistance + 0.01 && gap < DEFAULT_PLAYER_CONFIG.groundSnap) {
                p.y -= gap - ctrl.keepDistance;
                ctrl.setPosition(p);
              }
            }
          }
          if (Vector3.Distance(before, ctrl.getPosition()) < 0.002) {
            stuckTicks++;
          } else {
            stuckTicks = 0;
          }
          if (stuckTicks > 45) {
            const p = ctrl.getPosition();
            throw new Error(
              `${label} got STUCK heading to wp ${wi} (${tx}, ${tz}) at feet=(${p.x.toFixed(3)}, ${(p.y - half).toFixed(3)}, ${p.z.toFixed(3)}) support=${support.supportedState} normal=(${support.averageSurfaceNormal.x.toFixed(2)},${support.averageSurfaceNormal.y.toFixed(2)},${support.averageSurfaceNormal.z.toFixed(2)})`,
            );
          }
        }
        expect(wi, `${label} completed all waypoints`).toBe(waypoints.length);
        return { finalFeet: ctrl.getPosition().subtract(new Vector3(0, half, 0)), peakFeetY };
      };

      // Route 1: From Yay Mey's room doorway -> north past loom -> up steps -> landing -> up flight -> attic -> back down
      const r1 = walk(
        "YayMeyDoor -> Attic -> BackDown",
        [4.85, 2.52, -16.1],
        [
          [4.85, -18.8],
          [3.65, -20.5],
          [3.65, -21.52],
          [5.38, -21.52],
          [5.38, -18.2],
          [4.0, -16.5],
          // Walk back down into loom room
          [5.38, -18.2],
          [5.38, -21.52],
          [3.65, -21.52],
          [4.85, -19.0],
        ],
      );
      expect(r1.peakFeetY).toBeGreaterThan(5.2);
      expect(r1.finalFeet.y).toBeGreaterThan(2.45);
      expect(r1.finalFeet.y).toBeLessThan(2.6);

      // Route 2: From West Gallery doorway -> straight into loom room -> up steps -> landing -> attic
      const r2 = walk(
        "WestGallery -> Attic",
        [6.2, 2.52, -19.15],
        [
          [4.8, -19.15],
          [3.65, -21.52],
          [5.38, -21.52],
          [5.38, -18.0],
        ],
      );
      expect(r2.finalFeet.y).toBeGreaterThan(5.2);

      // Route 3: From Image 6 vantage point (standing between loom & stair) -> up steps -> attic
      const r3 = walk(
        "Image6Spot -> Attic",
        [4.55, 2.52, -19.35],
        [
          [3.65, -21.52],
          [5.38, -21.52],
          [5.38, -18.0],
        ],
      );
      expect(r3.finalFeet.y).toBeGreaterThan(5.2);
    } finally {
      scene.dispose();
      engine.dispose();
    }
  }, 60000);
});
