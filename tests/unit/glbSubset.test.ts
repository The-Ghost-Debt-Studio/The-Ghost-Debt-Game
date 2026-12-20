import { describe, expect, it } from "vitest";
import { keepGltfNodes, type GltfNodeTree } from "@/core/glbSubset";

const file = (): GltfNodeTree => ({
  scenes: [{ nodes: [0, 1, 3] }],
  nodes: [
    { name: "shop", children: [4] },
    { name: "house", children: [2, 5] },
    { name: "shop_sign" },
    { name: "well" },
    { name: "counter" },
    { name: "bed" },
  ],
  animations: [{ channels: [] }],
});

describe("keepGltfNodes", () => {
  it("keeps named nodes whole, and only the branches that lead to one", () => {
    const gltf = file();
    expect(keepGltfNodes(gltf, (name) => name.startsWith("shop"))).toBe(2);
    expect(gltf.scenes![0].nodes).toEqual([0, 1]);
    expect(gltf.nodes![0].children).toEqual([4]);
    expect(gltf.nodes![1].children).toEqual([2]);
    expect(gltf.animations).toBeUndefined();
  });

  it("leaves node numbers as they were, so the file's other references still hold", () => {
    const gltf = file();
    keepGltfNodes(gltf, () => false);
    expect(gltf.scenes![0].nodes).toEqual([]);
    expect(gltf.nodes!.map((n) => n.name)).toEqual(file().nodes!.map((n) => n.name));
  });
});
