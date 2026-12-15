import { describe, expect, it } from "vitest";
import { studioBetween, studioTargetAllowedFrom } from "@/episodes/ep1/data/studioSight";
import type { StudioDoorId } from "@/episodes/ep1/data/studioScares";

describe("studio wall sight occlusion", () => {
  const phone = { x: -2.95, y: 1.47, z: -6.12 };
  const lantern = { x: -2.42, y: 1.5, z: -6.24 };

  it("blocks answering the telephone or grabbing the lantern from the front studio side of the partition", () => {
    const frontShelfEye = { x: -3.28, y: 1.55, z: -4.95 };
    expect(studioBetween(frontShelfEye, phone, () => true)).toBe(true);
    expect(studioBetween(frontShelfEye, lantern, () => true)).toBe(true);
    expect(studioTargetAllowedFrom("interact_telephone", frontShelfEye)).toBe(false);
    expect(studioTargetAllowedFrom("interact_lamp", frontShelfEye)).toBe(false);
  });

  it("allows answering the telephone and grabbing the lantern from the airwell/hall side", () => {
    const hallEye = { x: -2.95, y: 1.55, z: -7.1 };
    expect(studioBetween(hallEye, phone, () => false)).toBe(false);
    expect(studioBetween(hallEye, lantern, () => false)).toBe(false);
    expect(studioTargetAllowedFrom("interact_telephone", hallEye)).toBe(true);
    expect(studioTargetAllowedFrom("interact_lamp", hallEye)).toBe(true);
  });

  it("permits sight through an open doorway and blocks through a closed doorway", () => {
    const frontDoorwayEye = { x: -0.65, y: 1.55, z: -5.2 };
    const hallBehindDoor = { x: -0.65, y: 1.4, z: -7.0 };
    const openOnly = (open: StudioDoorId | null) => (id: StudioDoorId) => id === open;
    expect(studioBetween(frontDoorwayEye, hallBehindDoor, openOnly("haunt_partition_door"))).toBe(
      false,
    );
    expect(studioBetween(frontDoorwayEye, hallBehindDoor, openOnly(null))).toBe(true);
  });

  it("always allows interacting with a closed room door itself from either side", () => {
    const hallEye = { x: -0.6, y: 1.55, z: -8.3 };
    const closedBedroomDoorHandle = { x: -0.95, y: 1.05, z: -9.23 };
    expect(studioBetween(hallEye, closedBedroomDoorHandle, () => false)).toBe(false);
    // Objects deeper inside the closed back bedroom stay obstructed
    const bedroomSatchel = { x: -3.8, y: 0.64, z: -12.3 };
    expect(studioBetween(hallEye, bedroomSatchel, () => false)).toBe(true);
  });

  it("blocks cross-wall interaction between the back bedroom and the closed bathroom", () => {
    const bedroomEye = { x: -2.4, y: 1.55, z: -13.1 };
    const bathFaucet = { x: -1.72, y: 1.0, z: -16.1 };
    expect(studioBetween(bedroomEye, bathFaucet, () => false)).toBe(true);
    // Through the open bathroom doorway (-2.86..-1.98) at x = -2.35
    const straightThroughDoor = { x: -2.35, y: 1.2, z: -15.2 };
    expect(studioBetween(bedroomEye, straightThroughDoor, (id) => id === "haunt_bath_door")).toBe(
      false,
    );
  });
});
