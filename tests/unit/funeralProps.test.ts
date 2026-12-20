import { statSync } from "node:fs";
import { AssetContainer } from "@babylonjs/core/assetContainer";
import { NullEngine } from "@babylonjs/core/Engines/nullEngine";
import { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { CreateBox } from "@babylonjs/core/Meshes/Builders/boxBuilder";
import { CreateGround } from "@babylonjs/core/Meshes/Builders/groundBuilder";
import type { Mesh } from "@babylonjs/core/Meshes/mesh";
import { TransformNode } from "@babylonjs/core/Meshes/transformNode";
import { Scene } from "@babylonjs/core/scene";
import { NodeIO } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { beforeAll, describe, expect, it } from "vitest";
import { COFFIN } from "@/episodes/ep1/data/funeral";
import {
  FLIES,
  FUNERAL_PLACES,
  MONKS_VASES,
  type FuneralPlace,
} from "@/episodes/ep1/data/funeralProps";
import { RITUAL_BURNER } from "@/episodes/ep1/data/ritual";
import { MONKS } from "@/episodes/ep1/data/villageHaunts";
import { FuneralFlies } from "@/episodes/ep1/village/FuneralFlies";
import { clearOldFuneral, heightOver } from "@/episodes/ep1/village/FuneralProps";
import { isLfsPointer } from "./lfsAsset";

/** Half width and half depth as the prop lies: turned, and at its size. */
function extent({ half, turn = 0, scale = 1 }: FuneralPlace): { x: number; z: number } {
  const c = Math.abs(Math.cos(turn));
  const s = Math.abs(Math.sin(turn));
  return { x: (half[0] * c + half[1] * s) * scale, z: (half[0] * s + half[1] * c) * scale };
}

const solid = FUNERAL_PLACES.filter((p) => !p.lift && !p.prop.startsWith("fu_petals"));
const within = (p: FuneralPlace, box: Box): boolean => {
  const { x, z } = extent(p);
  return p.x - x >= box.x[0] && p.x + x <= box.x[1] && p.z - z >= box.z[0] && p.z + z <= box.z[1];
};
const meets = (p: FuneralPlace, box: Box): boolean => {
  const { x, z } = extent(p);
  return p.x + x > box.x[0] && p.x - x < box.x[1] && p.z + z > box.z[0] && p.z - z < box.z[1];
};

/** Its span along x and along z. */
interface Box {
  x: [number, number];
  z: [number, number];
}

describe("what is set out for Uncle Sok", () => {
  it("stands on its table, not over the edge", () => {
    for (const place of solid.filter((p) => p.on === "table"))
      expect(within(place, { x: [-2.12, -0.9], z: [-15.35, -14.65] }), place.prop).toBe(true);
    for (const place of solid.filter((p) => p.on === "monks"))
      expect(within(place, { x: [1.05, 1.95], z: [-16.2, -15.6] }), place.prop).toBe(true);
  });

  it("leaves the corner Sora lays her own offering on, and the monks' note, clear", () => {
    const { x, z } = RITUAL_BURNER;
    const corner: Box = { x: [x - 0.2, x + 0.2], z: [z - 0.2, z + 0.2] };
    const note: Box = { x: [1.05, 1.33], z: [-15.88, -15.6] };
    for (const place of solid) {
      if (place.on === "table") expect(meets(place, corner), place.prop).toBe(false);
      if (place.on === "monks") expect(meets(place, note), place.prop).toBe(false);
    }
  });

  it("leaves the cloth before the coffin bare, as the user asked", () => {
    const ledge: Box = { x: [COFFIN.x - 1.2, COFFIN.x + 1.2], z: [-17.4, -17.15] };
    for (const place of FUNERAL_PLACES) expect(meets(place, ledge), place.prop).toBe(false);
  });

  it("leaves the monks' cup room to slide to the table's edge", () => {
    const saucer = 0.064;
    const others = solid.filter((p) => p.on === "monks");
    for (let step = 0; step <= 1; step += 0.05) {
      const at = MONKS.cup.add(MONKS.cupSlide.scale(step));
      expect(at.z + saucer).toBeLessThan(-15.598);
      for (const p of others) {
        const gap = Math.hypot(at.x - p.x, at.z - p.z) - saucer - Math.max(...p.half);
        expect(gap, `${p.prop} at ${step}`).toBeGreaterThan(0);
      }
    }
  });

  it("puts nothing on the floor where Sora walks, or where a puzzle's pieces lie", () => {
    const floor = solid.filter((p) => p.on === "floor");
    const kept: Record<string, Box> = {
      "Chanthou's bundle beside the coffin": { x: [0.95, 1.55], z: [-17.7, -17.2] },
      "the ward pieces on the mats": { x: [0.05, 1.0], z: [-17.2, -14.6] },
      "the trapdoor": { x: [1.9, 2.8], z: [-12.7, -11.8] },
      "the way in from the yard": { x: [-5, 5], z: [-14, -11] },
      "the lamp oil": { x: [-3.85, -3.55], z: [-14.65, -14.35] },
    };
    for (const place of floor)
      for (const [what, box] of Object.entries(kept))
        expect(meets(place, box), `${place.prop} on ${what}`).toBe(false);
  });

  it("stands no prop inside another", () => {
    for (const [i, a] of solid.entries())
      for (const b of solid.slice(i + 1)) {
        if (a.on !== b.on) continue;
        const ea = extent(a);
        const eb = extent(b);
        // Round things: their corners are empty.
        const apart = Math.hypot(a.x - b.x, a.z - b.z);
        const boxes = Math.abs(a.x - b.x) < ea.x + eb.x && Math.abs(a.z - b.z) < ea.z + eb.z;
        const rounds =
          apart < Math.min(...a.half) * (a.scale ?? 1) + Math.min(...b.half) * (b.scale ?? 1);
        expect(boxes && rounds, `${a.prop} and ${b.prop}`).toBe(false);
      }
  });
});

describe("the level's old funeral pieces", () => {
  const level = () => {
    const scene = new Scene(new NullEngine());
    const container = new AssetContainer(scene);
    const material = new PBRMaterial("M_test", scene);
    const box = (name: string, x: number, y: number, z: number, size: number): Mesh => {
      const mesh = CreateBox(name, { size }, scene);
      mesh.position.set(x, y, z);
      mesh.material = material;
      mesh.computeWorldMatrix(true);
      container.meshes.push(mesh);
      return mesh;
    };
    return { scene, container, box };
  };

  it("takes the hair at the coffin away, and leaves the coffin and its stand", () => {
    const { scene, container, box } = level();
    const gone = [
      "coffin_lid_hair_fu_hair",
      "coffin_garland_offering_jasmine",
      "coffin_stand_fu_coffin_gilt",
      "fu_wreath_flowers_primitive0",
      "fu_wreath_flowers_primitive1",
      "fu_monks_flowers_0.25_primitive0",
      "fu_monks_flowers_-0.25_primitive11",
      "fu_table_bananas",
      "fu_table_things_fu_red_glass",
    ];
    const kept = [
      "coffin_body_fu_coffin_wood",
      "coffin_lid_fu_coffin_wood",
      "coffin_stand_fu_white_cotton",
      "fu_incense_candles_phra_phum_beeswax",
      "fu_portrait_frame",
    ];
    for (const name of [...gone, ...kept]) box(name, 0, 0, 0, 1);
    const wreath = new TransformNode("fu_wreath_flowers", scene);
    container.transformNodes.push(wreath);
    for (const mesh of container.meshes)
      if (mesh.name.startsWith("fu_wreath_flowers")) mesh.parent = wreath;
    clearOldFuneral(scene, container, () => 0);
    expect(container.meshes.map((m) => m.name).sort()).toEqual([...kept].sort());
    expect(container.transformNodes).toHaveLength(0);
    scene.getEngine().dispose();
  });

  it("reads the height things rest at from the highest cloth under them", () => {
    const { scene, box } = level();
    const table = box("fu_table_top", -1.5, 0, -15, 1);
    const cloth = CreateGround("fu_table_cloth", { width: 0.5, height: 0.5 }, scene);
    cloth.position.set(-1.5, 0.56, -15);
    expect(heightOver([table, cloth], -1.5, -15)).toBeCloseTo(0.56);
    expect(heightOver([table, cloth], -1.1, -15)).toBeCloseTo(0.5);
    expect(heightOver([table, cloth], 3, -15)).toBeNull();
    scene.getEngine().dispose();
  });

  it("sets everything on its own cloth, and on the ground where there is none", () => {
    const { scene, container, box } = level();
    box("fu_table_top", -1.5, 0, -15, 2);
    box("fu_monks_table", 1.5, -0.5, -15.9, 2);
    const { rests } = clearOldFuneral(scene, container, () => 0.07);
    FUNERAL_PLACES.forEach((place, i) => {
      const wanted = place.on === "table" ? 1 : place.on === "monks" ? 0.5 : 0.07;
      expect(rests[i], place.prop).toBeCloseTo(wanted);
    });
    scene.getEngine().dispose();
  });
});

describe("the flies on the spoiled food", () => {
  const flies = () => {
    const scene = new Scene(new NullEngine());
    const at = [0, 0.02, -0.02].map((x) => ({ at: new Vector3(x, 0.6, 0), up: Vector3.Up() }));
    return { scene, flies: new FuneralFlies(scene, at) };
  };
  const spend = (it: FuneralFlies, seconds: number, eye: (t: number) => Vector3): void => {
    for (let t = 0; t < seconds; t += 1 / 30) it.update(1 / 30, eye(t));
  };

  it("sit still until Sora walks up, whatever the time", () => {
    const { scene, flies: swarm } = flies();
    spend(swarm, 60, () => new Vector3(0, 1.6, 3));
    expect(swarm.aloft).toBe(0);
    spend(swarm, 2, (t) => new Vector3(0, 1.6, 3 - t * 1.2));
    expect(swarm.aloft).toBe(3);
    scene.getEngine().dispose();
  });

  it("come down again once she stands still beside them", () => {
    const { scene, flies: swarm } = flies();
    spend(swarm, 2, (t) => new Vector3(0, 1.6, 3 - t * 1.2));
    spend(swarm, 12, () => new Vector3(0, 1.6, 0.6));
    expect(swarm.aloft).toBe(0);
    scene.getEngine().dispose();
  });

  it("are not drawn from across the yard", () => {
    const { scene, flies: swarm } = flies();
    swarm.update(1 / 30, new Vector3(0, 1.6, FLIES.seen + 1));
    expect(swarm.mesh.isEnabled()).toBe(false);
    swarm.update(1 / 30, new Vector3(0, 1.6, 2));
    expect(swarm.mesh.isEnabled()).toBe(true);
    scene.getEngine().dispose();
  });
});

const FILES = ["funeral_flowers", "funeral_food", "funeral_things"].map(
  (name) => `public/assets/ep1/${name}.glb`,
);

describe.skipIf(FILES.some(isLfsPointer))("the funeral's models", () => {
  const nodes = new Map<string, { lo: number[]; hi: number[] }>();
  beforeAll(async () => {
    await MeshoptDecoder.ready;
    const io = new NodeIO()
      .registerExtensions(ALL_EXTENSIONS)
      .registerDependencies({ "meshopt.decoder": MeshoptDecoder });
    for (const path of FILES) {
      expect(statSync(path).size).toBeLessThan(11 * 1024 * 1024);
      const root = (await io.read(path)).getRoot();
      for (const texture of root.listTextures()) expect(texture.getMimeType()).toBe("image/ktx2");
      for (const material of root.listMaterials()) {
        expect(material.getBaseColorTexture(), path).toBeTruthy();
        expect(material.getNormalTexture(), path).toBeTruthy();
        expect(material.getMetallicRoughnessTexture(), path).toBeTruthy();
      }
      for (const node of root.listNodes()) {
        const mesh = node.getMesh();
        if (!mesh) continue;
        const lo = [Infinity, Infinity, Infinity];
        const hi = [-Infinity, -Infinity, -Infinity];
        const m = node.getWorldMatrix();
        for (const primitive of mesh.listPrimitives()) {
          const position = primitive.getAttribute("POSITION")!;
          const p = [0, 0, 0];
          for (let i = 0; i < position.getCount(); i++) {
            position.getElement(i, p);
            for (let k = 0; k < 3; k++) {
              const v = m[k] * p[0] + m[4 + k] * p[1] + m[8 + k] * p[2] + m[12 + k];
              lo[k] = Math.min(lo[k], v);
              hi[k] = Math.max(hi[k], v);
            }
          }
        }
        nodes.set(node.getName(), { lo, hi });
      }
    }
  });

  it("have every prop the layout asks for, the size it thinks it is", () => {
    for (const place of FUNERAL_PLACES) {
      const box = nodes.get(place.prop);
      expect(box, place.prop).toBeTruthy();
      if (place.prop.startsWith("fu_")) continue;
      for (const [k, half] of [
        [0, place.half[0]],
        [2, place.half[1]],
      ])
        expect((box!.hi[k] - box!.lo[k]) / 2, place.prop).toBeLessThan(half + 0.045);
      expect(box!.lo[1], place.prop).toBeGreaterThan(place.lift ? -0.02 : -0.012);
    }
  });

  it("have the pieces that keep their old names", () => {
    for (const name of [
      "fu_wreath_flowers",
      "fu_wreath_bow_l",
      "fu_monks_flowers_0.25",
      "fu_monks_flowers_-0.25",
      "coffin_garland_flowers",
      "fo_vase",
      "fo_monks_cup",
      "fo_fire_pot",
    ])
      expect(nodes.has(name), name).toBe(true);
    for (const k of [0, 1, 2]) expect(nodes.has(`fu_leaf_cup_${k}`)).toBe(true);
    // The flowers stand in the jars' mouths.
    expect(nodes.get("fo_vase")!.hi[1]).toBeCloseTo(MONKS_VASES.mouth, 1);
    // The garland lies along the coffin, inside its length.
    const garland = nodes.get("coffin_garland_flowers")!;
    expect(garland.hi[0] - garland.lo[0]).toBeLessThan(2.06);
  });
});
