import { expect, it } from "vitest";
import { Flags } from "@/core/Flags";
import { Inventory } from "@/systems/inventory/Inventory";
import { notebookContent } from "@/ui/notebook/notebookContent";
import { mapSvg } from "@/ui/notebook/NotebookMap";

const at = { x: -3, y: 0, z: -0.7 };
const model = (flags: Flags, inventory: Inventory, ids: string[] = []) =>
  notebookContent(flags, inventory, new Set(ids), at, "Studio checkpoint · 20:00");
it("keeps the objective live while retaining historical instructions as notes", () => {
  const flags = new Flags(),
    inventory = new Inventory();
  flags.load({ "ep1.checkpoint": "CP1", "ep1.act2.started": true });
  const content = model(flags, inventory, ["SB-02"]);
  expect(content.entries.find((e) => e.id === "live:objective")?.heading).toBe("Search Sok’s room");
  expect(content.entries.find((e) => e.id === "SB-02")?.section).toBe("notes");
  expect(
    content.entries.filter((e) => e.section === "now").every((e) => e.id.startsWith("live:")),
  ).toBe(true);
});
it("derives checklist progress after state changes and a checkpoint reload, without modifying saves", () => {
  const flags = new Flags(),
    inventory = new Inventory();
  flags.set("ep1.illustration.inked", true);
  inventory.add("sketchbook");
  const stored = { flags: flags.toJSON(), inventory: inventory.toJSON(), written: ["SB-01"] };
  const before = model(flags, inventory, stored.written);
  inventory.add("matches", 10);
  expect(
    model(flags, inventory, stored.written).entries.find((e) => e.id === "live:task:2")?.text,
  ).toMatch(/^✓/);
  flags.load(stored.flags);
  inventory.load(stored.inventory);
  expect(model(flags, inventory, stored.written)).toEqual(before);
  expect(stored.written).toEqual(["SB-01"]);
  expect(flags.toJSON()).toEqual(stored.flags);
});
it("shares discovered clue text, keeps lore separate, and hides undiscovered people", () => {
  const flags = new Flags(),
    inventory = new Inventory();
  const content = model(flags, inventory, ["SB-03b", "L4"]);
  expect(content.entries.find((e) => e.id === "SB-03b")?.text).toContain("back: candle");
  expect(content.entries.find((e) => e.id === "L4")?.section).toBe("lore");
  expect(content.loreFound).toBe(1);
  expect(content.entries.some((e) => e.heading === "Vuthy")).toBe(false);
  expect(content.entries.find((e) => e.id === "P-SORA")?.section).toBe("people");
  flags.set("ep1.arrival.callComplete", true);
  expect(model(flags, inventory).entries.some((e) => e.heading === "Vuthy")).toBe(true);
});
it("renders the same current-position map in the physical and readable views", () => {
  const flags = new Flags(),
    inventory = new Inventory();
  const studio = model(flags, inventory).map;
  expect(studio.shapes.find((s) => s.kind === "you")).toMatchObject({ x: -3, y: -0.7 });
  expect(mapSvg(studio)).toContain('cx="-3" cy="-0.7"');
  flags.set("ep1.checkpoint", "CP1");
  const village = notebookContent(flags, inventory, new Set(), { x: 3, y: 0, z: 50 }, "").map;
  expect(village.title).toContain("Approach");
  expect(village.shapes.find((s) => s.kind === "you")).toMatchObject({ x: -3, y: 50 });
  expect(mapSvg(village)).toContain('cx="-3" cy="50"');
});

it("keeps the recorded night circles available to both presentations", () => {
  const content = model(new Flags(), new Inventory(), ["SB-08"]);
  expect(content.nights).toEqual(["pencil", "pencil", "ink", "empty", "empty", "empty", "empty"]);
});

it("shows the farm north up with the player where the world has them, the house indoors", () => {
  const flags = new Flags();
  flags.set("ep1.checkpoint", "CP1");
  const at = (x: number, y: number, z: number) =>
    notebookContent(flags, new Inventory(), new Set(), { x, y, z }, "").map;
  const label = (map: ReturnType<typeof at>, text: string) =>
    map.shapes.find((s) => s.kind === "label" && s.text === text) as { x: number; y: number };

  const farm = at(4, 0, -16);
  expect(farm.title).toContain("farm");
  // The world's +x is west: the kitchen house is on the left, the rice barn on the right.
  expect(farm.shapes.find((s) => s.kind === "you")).toMatchObject({ x: -4, y: -16 });
  expect(label(farm, "Kitchen house").x).toBeLessThan(-15);
  expect(label(farm, "Servants’ hut").x).toBeLessThan(-30);
  expect(label(farm, "Rice barn").x).toBeGreaterThan(15);
  expect(label(farm, "Stupas").y).toBeLessThan(label(farm, "HOUSE").y);
  expect(mapSvg(farm)).toContain('cx="-4" cy="-16"');

  const house = at(4, 2.5, -16);
  expect(house.title).toContain("house");
  expect(label(house, "Front room").x).toBeGreaterThan(0);
  expect(label(house, "Attic stairs")).toBeDefined();
  expect(house.shapes.find((s) => s.kind === "you")).toMatchObject({ x: -4, y: -16 });

  const road = at(0, 0, 50);
  expect(road.title).toContain("Approach");
  expect(label(road, "Tailor shop")).toBeDefined();

  expect(label(farm, "Forest trail")).toBeDefined();
  const forest = at(-65, 0, -58);
  expect(forest.title).toContain("Old Forest");
  expect(label(forest, "Bamboo gate")).toBeDefined();
  expect(label(forest, "OLD FOREST SHRINE")).toBeDefined();
  expect(forest.shapes.find((s) => s.kind === "you")).toMatchObject({ x: 65, y: -58 });
});

it("withholds servant and «ច» spoilers on the road and reveals Chanthou · ចាន់ធូ only once named at the well", () => {
  const studio = model(new Flags(), new Inventory());
  expect(studio.entries.some((e) => e.id === "live:servant:head")).toBe(false);
  expect(studio.entries.some((e) => e.id === "P-SERVANT")).toBe(false);

  // On the road with only the 1920 tailor receipt, Sora still wonders if it is Mom's dress.
  const roadOnly = new Flags();
  roadOnly.load({
    "ep1.checkpoint": "CP1",
    "ep1.village.puzzlesActive": true,
    "ep1.chanthou.tailor": true,
  });
  const roadContent = notebookContent(roadOnly, new Inventory(), new Set(["SB-C5"]), at, "");
  expect(roadContent.entries.find((e) => e.id === "live:servant:head")?.heading).toBe(
    "The Woman in White",
  );
  expect(roadContent.entries.find((e) => e.id === "live:servant:head")?.khmer).toBeUndefined();
  expect(roadContent.entries.find((e) => e.id === "P-SERVANT")?.khmer).toBeUndefined();
  const roadVisibleText = roadContent.entries
    .filter((e) => e.id.startsWith("live:servant:") || e.id === "P-SERVANT" || e.id === "SB-C5")
    .flatMap((e) => [e.heading ?? "", e.subtitle ?? "", e.text ?? "", e.khmer ?? ""])
    .join(" ");
  expect(roadVisibleText).not.toMatch(
    /servant|ចាន់|Chanthou|«ច»|01:12|Rejected Offering|Fears the Spirit/i,
  );

  const flags = new Flags();
  flags.load({
    "ep1.checkpoint": "CP1",
    "ep1.village.puzzlesActive": true,
    "ep1.chanthou.tailor": true,
    "ep1.chanthou.shrineSlip": true,
  });
  const content = notebookContent(flags, new Inventory(), new Set(["SB-C5", "SB-C11"]), at, "");
  const head = content.entries.find((e) => e.id === "live:servant:head");
  expect(head?.heading).toBe("The Woman in White · «ច»");
  expect(head?.subtitle).toContain("2 of 5");
  expect(content.entries.find((e) => e.id === "live:servant:dress")?.text).toMatch(/^✓/);
  expect(content.entries.find((e) => e.id === "live:servant:deception")?.text).toMatch(/^✓/);
  expect(content.entries.find((e) => e.id === "live:servant:fear")?.text).toMatch(/^○/);

  const servant = content.entries.find((e) => e.id === "P-SERVANT");
  expect(servant?.section).toBe("people");
  expect(servant?.khmer).toBe("ច");
  expect(servant?.text).toContain("1920");
  expect(JSON.stringify(content.entries)).not.toMatch(/Chanthou|ចាន់ធូ/i);

  // Once Sora finds both halves («ចាន់…» + «…ធូ»), the notebook shows both halves without spoiling the well naming choice.
  flags.set("ep1.chanthou.washSash", true);
  flags.set("ep1.chanthou.atticDummy", true);
  flags.set("ep1.chanthou.nameDiscovered", true);
  const halves = notebookContent(flags, new Inventory(), new Set(["SB-C5", "SB-C11"]), at, "");
  expect(halves.entries.find((e) => e.id === "live:servant:head")?.heading).toBe(
    "The Woman in White · «ចាន់… / …ធូ»",
  );
  expect(halves.entries.find((e) => e.id === "P-SERVANT")?.khmer).toBe("ចាន់… · …ធូ");
  expect(JSON.stringify(halves.entries)).not.toMatch(/Chanthou|ចាន់ធូ/i);

  // Only once she is spoken by name at the well does the notebook write Chanthou · ចាន់ធូ in full.
  flags.set("ep1.chanthou.appeased", true);
  const named = notebookContent(flags, new Inventory(), new Set(["SB-C5", "SB-C11"]), at, "");
  expect(named.entries.find((e) => e.id === "live:servant:head")?.heading).toBe(
    "Chanthou · ចាន់ធូ",
  );
  expect(named.entries.find((e) => e.id === "P-SERVANT")?.khmer).toBe("ចាន់ធូ");
});

it("updates People dossiers from Act II misdirection through the Dawn twist without spoiling early", () => {
  const flags = new Flags();
  flags.load({
    "ep1.checkpoint": "CP2",
    "ep1.arrival.callComplete": true,
    "ep1.gramophone.heard": true,
  });
  const act2 = notebookContent(flags, new Inventory(), new Set(), at, "");
  expect(act2.entries.find((e) => e.id === "P-SOK")?.subtitle).toContain("Night 3 of 7");
  expect(act2.entries.find((e) => e.id === "P-SOK")?.text).toContain("save his son Vuthy");
  expect(act2.entries.find((e) => e.id === "P-VUTHY")?.text).toContain("coming for him");
  expect(act2.entries.find((e) => e.id === "P-SOK")?.text).not.toContain("scraped out");

  flags.set("ep1.slip.read", true);
  flags.set("ep1.resolution.stage", "choice");
  const dawn = notebookContent(flags, new Inventory(), new Set(), at, "");
  expect(dawn.entries.find((e) => e.id === "P-SOK")?.text).toContain("written mine over it");
  expect(dawn.entries.find((e) => e.id === "P-YAYMEY")?.text).toContain("knew my name");
  expect(dawn.entries.find((e) => e.id === "P-VUTHY")?.text).toContain("cannot come");
});

it("stores the Monks’ Offering Note cleanly in Notes with live shrine progress and organizes clues into groups", () => {
  const flags = new Flags();
  flags.load({
    "ep1.checkpoint": "CP1",
    "ep1.clue.wardGuideRead": true,
    "ep1.puzzle.ward.neakta": true,
  });
  const content = notebookContent(
    flags,
    new Inventory(),
    new Set(["SB-W1", "SB-02", "SB-A3-01", "L4"]),
    at,
    "",
  );
  const wardHead = content.entries.find((e) => e.id === "live:ward:head");
  expect(wardHead?.section).toBe("notes");
  expect(wardHead?.subtitle).toContain("1 of 3");
  expect(content.entries.find((e) => e.id === "live:ward:neakta")?.text).toMatch(/^✓/);
  expect(content.entries.find((e) => e.id === "live:ward:stupas")?.text).toMatch(/^○/);
  expect(content.entries.find((e) => e.id === "live:group:house")?.heading).toBe(
    "House & Funeral Notes",
  );
  expect(content.entries.find((e) => e.id === "live:group:ritual")?.heading).toBe(
    "Keys, Chest & Final Ritual",
  );
  // Monk note stays in Notes and never inflates optional Papers (lore) count.
  expect(content.loreFound).toBe(1);
});

it("tracks Old Forest Shrine progress, magic square, and active nine-candle ward in Notes and counts Sok’s page in Lore", () => {
  const beforeShrine = new Flags();
  beforeShrine.load({
    "ep1.checkpoint": "CP1",
    "ep1.puzzle.ward.neakta": true,
    "ep1.puzzle.ward.stupas": true,
    "ep1.puzzle.ward.ruin": true,
  });
  expect(
    notebookContent(beforeShrine, new Inventory(), new Set(), at, "").entries.some(
      (e) => e.id === "live:shrine:head",
    ),
  ).toBe(false);

  const act3 = new Flags();
  act3.load({ "ep1.checkpoint": "CP5", "ep1.ritual.coffinRefused": true });
  expect(
    notebookContent(act3, new Inventory(), new Set(), at, "").entries.some(
      (e) => e.id === "live:shrine:head",
    ),
  ).toBe(true);

  const flags = new Flags();
  flags.load({
    "ep1.checkpoint": "CP1",
    "ep1.puzzle.ward.neakta": true,
    "ep1.puzzle.ward.stupas": true,
    "ep1.puzzle.ward.ruin": true,
    "ep1.shrineGate.opened": true,
  });
  const active = notebookContent(flags, new Inventory(), new Set(["SB-SHRINE-SQUARE"]), at, "");
  const head = active.entries.find((e) => e.id === "live:shrine:head");
  expect(head?.section).toBe("notes");
  expect(head?.text).toContain("2 9 4");
  expect(active.entries.find((e) => e.id === "live:shrine:gate")?.text).toMatch(/^✓/);
  expect(active.entries.find((e) => e.id === "live:shrine:candles")?.text).toMatch(/^○/);
  // SB-SHRINE-SQUARE is folded into the structured card instead of duplicated in House Notes.
  expect(active.entries.some((e) => e.id === "SB-SHRINE-SQUARE")).toBe(false);

  flags.set("ep1.oldShrine.opened", true);
  flags.set("ep1.shrineRite.solved", true);
  flags.set("ep1.shrineRite.page", true);
  const done = notebookContent(
    flags,
    new Inventory(),
    new Set(["SB-SHRINE-SQUARE", "SB-SHRINE-PAGE", "L2", "L4", "L5"]),
    at,
    "",
  );
  expect(done.entries.find((e) => e.id === "live:shrine:head")?.subtitle).toContain(
    "Nine-candle ward active",
  );
  expect(done.loreFound).toBe(4);
  expect(done.loreTotal).toBe(4);
});
