import { statSync } from "node:fs";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { beforeAll, describe, expect, it } from "vitest";
import {
  LID_HALF_THICKNESS,
  LID_LEAN,
  LID_RADIUS,
  LID_SEATED,
  lidDirection,
  lidPose,
} from "@/episodes/ep1/act3/jarLid";
import { HUNT_AREA, HUNT_OBSTACLES, JARS } from "@/episodes/ep1/data/hunt";
import { isLfsPointer } from "./lfsAsset";

const MODELS = ["old_coffin", "wardrobe_sok", "wardrobe_kanha", "wardrobe_sora"].map(
  (name) => `public/assets/ep1/${name}.glb`,
);

describe("a hunt jar's lid", () => {
  it("starts on the lip and ends with its edge on the ground, never in the air", () => {
    expect(lidPose(0)).toEqual({ out: 0, up: LID_SEATED, lean: 0 });
    const end = lidPose(1);
    const edge = end.up - Math.sin(LID_LEAN) * LID_RADIUS - Math.cos(LID_LEAN) * LID_HALF_THICKNESS;
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(0.01);
    // On ground that rises beside the jar, it rests that much higher.
    expect(lidPose(1, 0.1).up - end.up).toBeCloseTo(0.1);
  });

  it("is clear of the jar before it comes down past the lip", () => {
    for (let t = 0; t <= 1; t += 0.02) {
      const pose = lidPose(t);
      if (pose.up < LID_SEATED) expect(pose.out).toBeGreaterThan(0.35);
    }
  });

  it("goes away from whoever opens it, and not into a post or a wall", () => {
    const free = lidDirection({ x: 0, z: 0 }, { x: -1, z: 0 }, [], {
      minX: -5,
      maxX: 5,
      minZ: -5,
      maxZ: 5,
    });
    expect(free.x).toBeCloseTo(1);
    for (const jar of JARS) {
      const at = { x: jar.at.x, z: jar.at.z };
      const from = { x: at.x + 1, z: at.z };
      const way = lidDirection(at, from, HUNT_OBSTACLES, HUNT_AREA);
      expect(Math.hypot(way.x, way.z)).toBeCloseTo(1);
    }
  });
});

describe.skipIf(MODELS.some(isLfsPointer))("the coffin and the wardrobes", () => {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  beforeAll(async () => {
    await MeshoptDecoder.ready;
    io.registerDependencies({ "meshopt.decoder": MeshoptDecoder });
  });
  const open = async (name: string) => {
    const path = `public/assets/ep1/${name}.glb`;
    expect(statSync(path).size).toBeLessThan(9 * 1024 * 1024);
    const root = (await io.read(path)).getRoot();
    // Compressed on the graphics card too: never a JPEG held there at full size.
    for (const texture of root.listTextures()) expect(texture.getMimeType()).toBe("image/ktx2");
    for (const material of root.listMaterials()) {
      expect(material.getBaseColorTexture(), name).toBeTruthy();
      expect(material.getNormalTexture(), name).toBeTruthy();
      expect(material.getMetallicRoughnessTexture(), name).toBeTruthy();
    }
    return root.listNodes().map((node) => node.getName());
  };

  it("has a coffin whose lid is a piece of its own", async () => {
    const nodes = await open("old_coffin");
    expect(nodes).toEqual(expect.arrayContaining(["old_coffin_body", "old_coffin_lid"]));
  });

  it.each(["sok", "kanha", "sora"])("has two doors on %s's wardrobe", async (who) => {
    const nodes = (await open(`wardrobe_${who}`)).join(" ");
    for (const part of ["case", "door_a", "door_b"]) expect(nodes).toContain(`_${part}`);
  });
});
