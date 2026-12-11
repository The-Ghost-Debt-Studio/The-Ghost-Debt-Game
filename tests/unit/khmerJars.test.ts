import { afterAll, describe, expect, it } from "vitest";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { Scene } from "@babylonjs/core/scene";
import { Ray } from "@babylonjs/core/Culling/ray";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { buildKhmerJar, JAR_WARES } from "@/shared/KhmerJars";

const engine = new NullEngine();
const scene = new Scene(engine);
afterAll(() => {
  scene.dispose();
  engine.dispose();
});

describe("a Khmer jar", () => {
  it.each(JAR_WARES)("is one closed wall of %s, lip and all, open at the mouth", (ware) => {
    const jar = buildKhmerJar(scene, `jar_${ware}`, { height: 0.86, radius: 0.35, ware, seed: 2 });
    jar.computeWorldMatrix(true);
    const down = (r: number, a: number) => {
      const from = new Vector3(Math.cos(a) * r, 2, Math.sin(a) * r);
      const hit = new Ray(from, Vector3.Down(), 3).intersectsMesh(jar);
      return hit.hit ? 2 - hit.distance : null;
    };
    for (let a = 0; a < Math.PI * 2; a += 0.37) {
      // All the way over the lip there is clay near the top, with no slit to see through.
      for (let r = 0.2; r < 0.226; r += 0.002)
        expect(down(r, a), `lip at ${r}`).toBeGreaterThan(0.8);
      const floor = down(0.05, a);
      expect(floor).not.toBeNull();
      expect(floor!).toBeLessThan(0.15);
    }
    jar.dispose();
  });
});
