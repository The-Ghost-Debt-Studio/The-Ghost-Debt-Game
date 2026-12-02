import { describe, expect, it } from "vitest";
import { appendMissingShaderAttributes } from "@/render/createEngine";

describe("appendMissingShaderAttributes", () => {
  it("appends shader-declared attributes omitted by Babylon's material attribute list in location order", () => {
    const attributesNames = [
      "position",
      "normal",
      "color",
      "world0",
      "world1",
      "world2",
      "world3",
      "instanceColor",
    ];
    // Matches the WebGPU thin-instanced PREPASS_VELOCITY_LINEAR shader where
    // PrepareAttributesForInstances omits previousWorld0..3.
    const availableAttributes: Record<string, number> = {
      position: 0,
      normal: 1,
      color: 2,
      world0: 3,
      world1: 4,
      world2: 5,
      world3: 6,
      instanceColor: 7,
      previousWorld3: 11,
      previousWorld1: 9,
      previousWorld0: 8,
      previousWorld2: 10,
      unusedAttr: -1,
    };

    appendMissingShaderAttributes(attributesNames, availableAttributes);

    expect(attributesNames).toEqual([
      "position",
      "normal",
      "color",
      "world0",
      "world1",
      "world2",
      "world3",
      "instanceColor",
      "previousWorld0",
      "previousWorld1",
      "previousWorld2",
      "previousWorld3",
    ]);

    // Safe and idempotent when called again.
    appendMissingShaderAttributes(attributesNames, availableAttributes);
    expect(attributesNames).toHaveLength(12);
  });

  it("is a no-op when availableAttributes is undefined or already covered", () => {
    const attributesNames = ["position", "normal"];
    appendMissingShaderAttributes(attributesNames, undefined);
    appendMissingShaderAttributes(attributesNames, { position: 0, normal: 1 });
    expect(attributesNames).toEqual(["position", "normal"]);
  });
});
