import { NodeIO, type Document } from "@gltf-transform/core";
import { ALL_EXTENSIONS } from "@gltf-transform/extensions";
import { MeshoptDecoder } from "meshoptimizer";
import { beforeAll, describe, expect, it } from "vitest";
import { CANDLE_SQUARE, KNOTS } from "@/episodes/ep1/data/shrineRite";
import { VOTIVES, WATCHERS } from "@/episodes/ep1/data/oldShrine";
import { SHRINE_LINES } from "@/episodes/ep1/data/shrineStrings";
import { shrineGrain } from "@/episodes/ep1/village/shrineDetail";
import { assetByteSize, isLfsPointer } from "./lfsAsset";

const path = (name: string) => `public/assets/ep1/${name}.glb`;
const MODELS = ["old_shrine", "shrine_rite", "ting_mong"];

describe("the old shrine's models", () => {
  it.each(MODELS)("keeps %s small enough to load with the village", (name) => {
    expect(assetByteSize(path(name))).toBeLessThan(40 * 1024 * 1024);
  });
});

describe.skipIf(MODELS.some((name) => isLfsPointer(path(name))))("the old shrine up close", () => {
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const read = new Map<string, Document>();
  beforeAll(async () => {
    await MeshoptDecoder.ready;
    io.registerDependencies({ "meshopt.decoder": MeshoptDecoder });
    for (const name of MODELS) read.set(name, await io.read(path(name)));
  });
  const root = (name: string) => read.get(name)!.getRoot();
  const names = (name: string) =>
    root(name)
      .listNodes()
      .map((node) => node.getName());

  it.each(MODELS)("holds %s's maps compressed on the graphics card", (name) => {
    for (const texture of root(name).listTextures()) {
      // tools/optimize-assets.mjs leaves anything this small as it is.
      if (texture.getImage()!.byteLength < 16_384 && texture.getMimeType() === "image/png")
        continue;
      expect(texture.getMimeType(), texture.getName()).toBe("image/ktx2");
    }
  });

  it("gives every solid surface its own relief and roughness, not a flat colour", () => {
    for (const name of MODELS)
      for (const material of root(name).listMaterials()) {
        expect(material.getBaseColorTexture(), material.getName()).toBeTruthy();
        if (/_(hair|straw)$/.test(material.getName())) continue;
        expect(material.getNormalTexture(), material.getName()).toBeTruthy();
        expect(material.getMetallicRoughnessTexture(), material.getName()).toBeTruthy();
      }
  });

  it("hangs each door on its own side, so that they part in the middle", () => {
    const hinge = (side: string) =>
      root("old_shrine")
        .listNodes()
        .find((node) => node.getName() === `old_shrine_door_${side}`)!
        .getTranslation()[0];
    expect(hinge("left")).toBeLessThan(-0.2);
    expect(hinge("right")).toBeGreaterThan(0.2);
    // The torn cotton goes with the leaf that it is tied to.
    expect(names("old_shrine")).toEqual(
      expect.arrayContaining(["old_shrine_parted_left", "old_shrine_parted_right"]),
    );
  });

  it("tears the cloth over the doors in two, each half on its own door", () => {
    const nodes = root("old_shrine").listNodes();
    const at = (name: string) => nodes.find((node) => node.getName() === name)!.getTranslation();
    for (const side of ["left", "right"]) {
      const [door, cloth] = [at(`old_shrine_door_${side}`), at(`old_shrine_cloth_${side}`)];
      for (const k of [0, 1, 2]) expect(cloth[k]).toBeCloseTo(door[k], 3);
    }
  });

  it("is bound with cord that can give way, and cords that can be led off to the trees", () => {
    const shrine = names("old_shrine");
    for (const part of ["face", "cords", "hangings", "web", "ends", "held", "cut"])
      expect(shrine).toContain(`old_shrine_${part}`);
    for (const { tie } of SHRINE_LINES) expect(shrine).toContain(`old_shrine_tie_${tie}`);
    for (let k = 0; k < 12; k++) expect(shrine).toContain(`old_shrine_strip_${k}`);
    for (const k of [0, 1]) expect(shrine).toContain(`old_shrine_effigy_${k}`);
    const yantra = root("old_shrine")
      .listMaterials()
      .find((material) => material.getName() === "M_old_shrine_yantra")!;
    // Its frayed edges are cut out, and it is written on cloth that can be seen from behind.
    expect(yantra.getAlphaMode()).toBe("MASK");
    expect(yantra.getDoubleSided()).toBe(true);
  });

  it("has every clay person and candle that the clearing sets out", () => {
    const shrine = names("old_shrine");
    for (const { kind } of VOTIVES) expect(shrine).toContain(`old_shrine_votive_${kind}`);
    expect(shrine.filter((name) => /^old_shrine_wick_\d+$/.test(name)).length).toBeGreaterThan(20);
  });

  it("has a body and a head that turns for everybody who stands there", () => {
    const people = names("ting_mong");
    const who = [...WATCHERS.map(({ kind }) => kind), "offering_sitting", "offering_standing"];
    for (const one of who)
      expect(people).toEqual(
        expect.arrayContaining([`ting_mong_${one}_body`, `ting_mong_${one}_head`]),
      );
    const neck = root("ting_mong")
      .listNodes()
      .find((node) => node.getName() === "ting_mong_man_head")!
      .getTranslation();
    expect(neck[1]).toBeGreaterThan(1);
  });

  it("lays close grain over the roots, the stone and the clothes", () => {
    const grained = MODELS.flatMap((name) =>
      root(name)
        .listMaterials()
        .map((material) => material.getName())
        .filter((material) => shrineGrain(material)),
    ).join(" ");
    for (const one of ["roots", "platform", "votive_0", "man_body", "offering_sitting_body"])
      expect(grained).toContain(one);
  });

  it("has every part of the bamboo gate and the candle altar that moves or is used", () => {
    const rite = names("shrine_rite");
    for (const part of ["gate", "hurdle", "strip", "altar", "cloth", "fallen", "tin", "page"])
      expect(rite).toContain(`shrine_rite_${part}`);
    for (let k = 0; k < KNOTS; k++) expect(rite).toContain(`shrine_rite_knot_${k}`);
    CANDLE_SQUARE.forEach((_, i) => {
      expect(rite).toContain(`shrine_rite_candle_${i}`);
      expect(rite).toContain(`shrine_rite_wick_${i}`);
    });
  });

  it("sets the wicks out as the board is cut: three rows of three, over the board", () => {
    const at = (i: number) =>
      root("shrine_rite")
        .listNodes()
        .find((node) => node.getName() === `shrine_rite_wick_${i}`)!
        .getWorldTranslation();
    for (const row of [0, 3, 6]) {
      expect(at(row)[0]).toBeLessThan(at(row + 1)[0]);
      expect(at(row + 1)[0]).toBeLessThan(at(row + 2)[0]);
    }
    // glTF's +z is the side they are used from.
    for (const col of [0, 1, 2]) {
      expect(at(col)[2]).toBeLessThan(at(col + 3)[2]);
      expect(at(col + 3)[2]).toBeLessThan(at(col + 6)[2]);
    }
    for (let i = 0; i < 9; i++) expect(at(i)[1]).toBeGreaterThan(0.55);
  });
});
