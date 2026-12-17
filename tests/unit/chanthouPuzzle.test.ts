import { existsSync } from "node:fs";
import { ShaderLanguage } from "@babylonjs/core/Materials/shaderLanguage";
import type { PBRMaterial } from "@babylonjs/core/Materials/PBR/pbrMaterial";
import { Vector3 } from "@babylonjs/core/Maths/math.vector";
import { describe, expect, it } from "vitest";
import { EventBus } from "@/core/EventBus";
import { Flags } from "@/core/Flags";
import { Inventory } from "@/systems/inventory/Inventory";
import {
  CHANTHOU_FLAGS,
  ChanthouPuzzleProgress,
  FUNERAL_SLIP_DOC,
  HOUSEHOLD_TALLY_DOC,
  SHRINE_OFFERING_SLIP_DOC,
  TAILOR_SLIP_DOC,
  TORN_DRAWING_DOC,
  WELL_NAME_CHOICES,
  chanthouStoryThreads,
  hasAnyChanthouDiscovery,
} from "@/episodes/ep1/data/chanthouPuzzle";
import { WellAbyssPlugin } from "@/episodes/ep1/village/WellAbyss";
import { ITEMS } from "@/episodes/ep1/data/items";
import { EP1_SKETCHBOOK } from "@/episodes/ep1/data/sketchbook";
import { WalkerBrain } from "@/episodes/ep1/act2/WalkerBrain";
import { RoamerBrain } from "@/episodes/ep1/act3/RoamerBrain";
import { HOUSE_ARENA } from "@/episodes/ep1/data/hunt";
import {
  villageBrandTextureUrl,
  type VillageBrandId,
} from "@/episodes/ep1/village/VillageBrandLibrary";
import { seededRandom } from "@/audio/synth";
import {
  atticCollarTurn,
  loomBeaterClack,
  sewingDeadStop,
  sewingTreadleBurst,
  shutterWetKnock,
  silkWebSnap,
  wellAppeasementSigh,
  wetBucketSlap,
} from "@/episodes/ep1/audio/chanthouSounds";

describe("Chanthou expanded multi-room Episode 1 puzzle", () => {
  const setup = () => {
    const flags = new Flags();
    const inventory = new Inventory(new EventBus());
    return { flags, inventory, progress: new ChanthouPuzzleProgress(flags, inventory) };
  };

  it("awards the wet silk sash and Yay Mey's brass key at the Funeral Room bundle beside Sok's coffin", () => {
    const { inventory, progress } = setup();
    expect(progress.washSashTaken).toBe(false);
    expect(inventory.has("white_silk_sash")).toBe(false);
    expect(inventory.has("yaymey_cabinet_key")).toBe(false);

    expect(progress.tryTakeWashSash(true)).toBe("taken");
    expect(progress.washSashTaken).toBe(true);
    expect(progress.nameDiscovered).toBe(false);
    expect(inventory.has("white_silk_sash")).toBe(true);
    expect(inventory.has("yaymey_cabinet_key")).toBe(true);
    expect(progress.tryTakeWashSash(false)).toBe("already_taken");
  });

  it("remembers her once both halves («ចាន់…» and «…ធូ») and her comb are found, and validates well name choices", () => {
    const { inventory, progress } = setup();
    expect(progress.nameDiscovered).toBe(false);
    progress.tryTakeWashSash(true);
    expect(progress.nameDiscovered).toBe(false);

    expect(progress.takeAtticHairpin()).toBe(true);
    expect(progress.nameDiscovered).toBe(false);

    // Her comb, a plain pickup from the camphor chest in the attic, brings the memory back.
    expect(progress.takeAtticComb()).toBe(true);
    expect(progress.atticCombTaken).toBe(true);
    expect(inventory.has("wooden_comb")).toBe(true);
    expect(progress.nameDiscovered).toBe(true);
    expect(progress.takeAtticComb()).toBe(false);

    expect(WELL_NAME_CHOICES.map((c) => c.id)).toEqual(["kanha", "channy", "chanthou"]);
    expect(progress.trySpeakWellName("kanha")).toBe("wrong_kanha");
    expect(progress.trySpeakWellName("channy")).toBe("wrong_other");
    expect(progress.trySpeakWellName("chanthou")).toBe("correct");
  });

  it("unlocks Yay Mey's antique lacquer box only with the Washing Room brass key and awards supplies", () => {
    const { inventory, progress } = setup();
    expect(progress.tryOpenYayMeyBox()).toBe("locked");
    expect(inventory.has("household_tally")).toBe(false);

    progress.tryTakeWashSash(false);
    expect(progress.tryOpenYayMeyBox()).toBe("opened");
    expect(progress.yaymeyBoxOpened).toBe(true);
    // Her burnt plea to the Neak Ta is folded inside the diary.
    expect(progress.shrineSlipSeen).toBe(true);
    expect(inventory.has("yaymey_cabinet_key")).toBe(false);
    expect(inventory.has("household_tally")).toBe(true);
    expect(inventory.count("oil")).toBe(1);
    expect(inventory.count("matches")).toBe(3);
    expect(progress.tryOpenYayMeyBox()).toBe("already_open");
  });

  it("requires inspecting the loom shuttle before clearing the snagged white-silk attic stair web", () => {
    const { flags, progress } = setup();
    expect(progress.loomWebCleared).toBe(false);
    expect(progress.tryClearLoomWeb()).toBe("need_shuttle");
    expect(progress.loomWebCleared).toBe(false);

    expect(progress.inspectLoomShuttle()).toBe(true);
    expect(progress.tryClearLoomWeb()).toBe("cleared");
    expect(progress.loomWebCleared).toBe(true);
    expect(flags.get(CHANTHOU_FLAGS.loomWebCleared, false)).toBe(true);
    expect(progress.tryClearLoomWeb()).toBe("already_cleared");

    expect(progress.atticHauntSurvived).toBe(false);
    expect(progress.markAtticHauntSurvived()).toBe(true);
    expect(progress.atticHauntSurvived).toBe(true);
    expect(progress.markAtticHauntSurvived()).toBe(false);
  });

  it("completes the full multi-room chain through the Wellside Memorial and appeases the ghost", () => {
    const { flags, inventory, progress } = setup();

    expect(progress.takeTailorSlip()).toBe(true);
    expect(inventory.has("tailor_slip")).toBe(true);
    expect(progress.inspectLoomShuttle()).toBe(true);
    expect(inventory.count("matches")).toBe(2);

    expect(progress.tryOfferAtWell()).toBe("missing_sash");
    progress.tryTakeWashSash(false);
    expect(progress.tryOfferAtWell()).toBe("missing_keepsake");

    expect(progress.takeAtticHairpin()).toBe(true);
    expect(inventory.has("servant_hairpin")).toBe(true);
    expect(progress.canOfferAtWell).toBe(false);
    expect(progress.tryOfferAtWell()).toBe("missing_comb");

    expect(progress.takeAtticComb()).toBe(true);
    expect(progress.canOfferAtWell).toBe(true);

    expect(progress.tryOfferAtWell()).toBe("appeased");
    expect(flags.get(CHANTHOU_FLAGS.appeased, false)).toBe(true);
    expect(inventory.has("white_silk_sash")).toBe(false);
    expect(inventory.has("servant_hairpin")).toBe(false);
    expect(inventory.has("wooden_comb")).toBe(false);
    expect(progress.tryOfferAtWell()).toBe("already_appeased");
  });

  it("blocks completing the Wellside Memorial until sash, hairpin, and comb are all collected", () => {
    const { inventory, progress } = setup();
    progress.tryTakeWashSash(false);
    inventory.add("wooden_comb");
    expect(progress.canOfferAtWell).toBe(false);
    expect(progress.tryOfferAtWell()).toBe("missing_keepsake");
    expect(progress.takeAtticHairpin()).toBe(true);
    expect(progress.canOfferAtWell).toBe(true);
    expect(progress.tryOfferAtWell()).toBe("appeased");
    expect(inventory.has("wooden_comb")).toBe(false);
    expect(inventory.has("servant_hairpin")).toBe(false);
  });

  it("tangibly softens Act II (WalkerBrain) and Act III (RoamerBrain) chase pressure when appeased", () => {
    const normalWalker = new WalkerBrain();
    const calmWalker = new WalkerBrain();
    calmWalker.appeased = true;
    normalWalker.start();
    calmWalker.start();

    const soraSpot = normalWalker.position.add(new Vector3(0, 0, -2.5));
    const target = { feet: soraSpot, lampOpen: true };
    // Run 0.8s: normal walker finishes 0.7s alert and begins chasing; appeased walker is still hesitating
    normalWalker.update(0.8, target);
    calmWalker.update(0.8, target);
    expect(normalWalker.state).toBe("chasing");
    expect(calmWalker.state).toBe("alerted");

    // Act III RoamerBrain: appeased roamer has shorter lamp detection range (8.8m vs 10.5m)
    const normalRoamer = new RoamerBrain();
    const calmRoamer = new RoamerBrain();
    calmRoamer.appeased = true;
    normalRoamer.start(HOUSE_ARENA);
    calmRoamer.start(HOUSE_ARENA);
    const farSora = new Vector3(
      normalRoamer.position.x,
      HOUSE_ARENA.floor,
      normalRoamer.position.z - 9.5,
    );
    normalRoamer.update(0.1, farSora, true, true);
    calmRoamer.update(0.1, farSora, true, true);
    expect(normalRoamer.state).toBe("chasing");
    expect(calmRoamer.state).not.toBe("chasing");
  });

  it("tracks the 5-pillar reconstruction and writes Chanthou (ចាន់ធូ) only once she is named at the well", () => {
    const { flags, progress } = setup();
    expect(hasAnyChanthouDiscovery(flags)).toBe(false);
    expect(chanthouStoryThreads(flags).every((t) => !t.found)).toBe(true);

    progress.takeTailorSlip();
    expect(hasAnyChanthouDiscovery(flags)).toBe(true);
    expect(chanthouStoryThreads(flags).find((t) => t.id === "dress")?.found).toBe(true);

    expect(progress.markShrineSlipSeen()).toBe(true);
    expect(progress.shrineSlipSeen).toBe(true);
    expect(progress.markShrineSlipSeen()).toBe(false);
    expect(chanthouStoryThreads(flags).find((t) => t.id === "deception")?.found).toBe(true);

    flags.set("ep1.puzzle.well.hauled", true);
    expect(chanthouStoryThreads(flags).find((t) => t.id === "well")?.found).toBe(true);

    progress.takeAtticHairpin();
    expect(chanthouStoryThreads(flags).find((t) => t.id === "erasure")?.found).toBe(true);

    expect(progress.markStandoffSeen()).toBe(true);
    expect(progress.standoffSeen).toBe(true);
    expect(progress.markStandoffSeen()).toBe(false);
    expect(chanthouStoryThreads(flags).find((t) => t.id === "fear")?.found).toBe(true);

    // With only the attic half («…ធូ») and not the funeral room slip («ចាន់…»), full name stays unrevealed.
    const partialThreads = chanthouStoryThreads(flags);
    expect(partialThreads.every((t) => t.found)).toBe(true);
    expect(partialThreads.map((t) => `${t.title} ${t.text}`).join(" ")).not.toMatch(
      /Chanthou|ចាន់ធូ/i,
    );

    // With the funeral room half and her comb too, the notebook shows both halves but leaves
    // joining them to the player.
    progress.tryTakeWashSash(true);
    progress.takeAtticComb();
    expect(progress.nameDiscovered).toBe(true);
    const halvesCopy = chanthouStoryThreads(flags)
      .map((t) => `${t.title} ${t.text}`)
      .join(" ");
    expect(halvesCopy).toContain("«ចាន់…»");
    expect(halvesCopy).toContain("«…ធូ»");
    expect(halvesCopy).not.toMatch(/Chanthou|ចាន់ធូ/i);

    // Only once she is named at the well does the notebook write Chanthou (ចាន់ធូ) in full.
    flags.set("ep1.chanthou.appeased", true);
    const fullCopy = chanthouStoryThreads(flags)
      .map((t) => `${t.title} ${t.text}`)
      .join(" ");
    expect(fullCopy).toContain("Chanthou");
    expect(fullCopy).toContain("ចាន់ធូ");
  });

  it("splits Chanthou's name cleanly across archival clues («ច» + «ចាន់…» + «…ធូ») without spoiling the full name in any single document", () => {
    const docText = [
      ...TAILOR_SLIP_DOC,
      ...FUNERAL_SLIP_DOC,
      ...HOUSEHOLD_TALLY_DOC,
      ...SHRINE_OFFERING_SLIP_DOC,
      ...TORN_DRAWING_DOC,
    ]
      .flatMap((p) => [p.title ?? "", p.titleKm ?? "", p.khmer ?? "", p.text, p.textKm ?? ""])
      .concat(
        [
          "tailor_slip",
          "white_silk_sash",
          "yaymey_cabinet_key",
          "household_tally",
          "servant_hairpin",
          "wooden_comb",
          "torn_drawing_half",
        ].flatMap((id) => [ITEMS[id]?.name ?? "", ITEMS[id]?.note ?? ""]),
      )
      .join(" ");
    expect(docText).not.toMatch(/Chanthou|ចាន់ធូ/i);
    expect(FUNERAL_SLIP_DOC[0].text).toContain("ចាន់");
    expect(ITEMS.servant_hairpin?.note).toContain("ធូ");
    // The plea now lives in Yay Mey's red box with her diary, not behind the Neak Ta shrine.
    expect(SHRINE_OFFERING_SLIP_DOC[0].title).toContain("Plea");
    expect(HOUSEHOLD_TALLY_DOC.map((p) => p.text).join(" ")).toMatch(/camphor chest/);
    expect(HOUSEHOLD_TALLY_DOC.map((p) => p.text).join(" ")).not.toMatch(/Neak Ta|guardian’s seat/);
    expect(docText).toContain("ច");

    // Sketchbook memorial entry (SB-C10, unlocked only upon naming her at the well) records her full name.
    const memorialEntry = EP1_SKETCHBOOK.entries.find((e) => e.id === "SB-C10");
    expect(memorialEntry?.text).toContain("Chanthou");
    expect(memorialEntry?.khmer).toContain("ចាន់ធូ");
  });

  it("provides both WGSL and GLSL bottomless raytraced shaft shaders in WellAbyssPlugin", () => {
    const fakeMat = {
      pluginManager: { _addPlugin: () => {} },
    } as unknown as PBRMaterial;
    const wgsl = WellAbyssPlugin.prototype.getCustomCode.call(
      fakeMat,
      "fragment",
      ShaderLanguage.WGSL,
    );
    const glsl = WellAbyssPlugin.prototype.getCustomCode.call(
      fakeMat,
      "fragment",
      ShaderLanguage.GLSL,
    );
    expect(wgsl?.CUSTOM_FRAGMENT_DEFINITIONS).toContain("fn wellAbyssColor");
    expect(wgsl?.CUSTOM_FRAGMENT_BEFORE_FOG).toContain("scene.vEyePosition.xyz");
    expect(glsl?.CUSTOM_FRAGMENT_DEFINITIONS).toContain("vec3 wellAbyssColor");
    expect(glsl?.CUSTOM_FRAGMENT_BEFORE_FOG).toContain("vEyePosition.xyz");
    expect(
      WellAbyssPlugin.prototype.getCustomCode.call(fakeMat, "vertex", ShaderLanguage.WGSL),
    ).toBeNull();
  });

  it("ships all 39 PBR prop textures, the realistic well_memorial sketchbook plate, and all satchel WebPs", () => {
    const texIds: VillageBrandId[] = [
      "sok_seal_map_bc",
      "sok_seal_map_n",
      "sok_seal_map_r",
      "chanthou_tailor_slip_bc",
      "chanthou_tailor_slip_n",
      "chanthou_tailor_slip_r",
      "chanthou_silk_sash_bc",
      "chanthou_silk_sash_n",
      "chanthou_silk_sash_r",
      "chanthou_tally_ledger_bc",
      "chanthou_tally_ledger_n",
      "chanthou_tally_ledger_r",
      "chanthou_lacquer_box_bc",
      "chanthou_lacquer_box_n",
      "chanthou_lacquer_box_r",
      "chanthou_attic_tag_bc",
      "chanthou_attic_tag_n",
      "chanthou_attic_tag_r",
      "chanthou_trunk_note_bc",
      "chanthou_trunk_note_n",
      "chanthou_trunk_note_r",
      "chanthou_dummy_linen_bc",
      "chanthou_dummy_linen_n",
      "chanthou_dummy_linen_r",
      "chanthou_hol_silk_bc",
      "chanthou_hol_silk_n",
      "chanthou_hol_silk_r",
      "chanthou_wound_silk_bc",
      "chanthou_wound_silk_n",
      "chanthou_wound_silk_r",
      "chanthou_red_cord_bc",
      "chanthou_red_cord_n",
      "chanthou_red_cord_r",
      "chanthou_cursed_cloth_bc",
      "chanthou_cursed_cloth_n",
      "chanthou_cursed_cloth_r",
      "chanthou_ward_slip_bc",
      "chanthou_ward_slip_n",
      "chanthou_ward_slip_r",
    ];
    for (const id of texIds) {
      expect(existsSync(`public/${villageBrandTextureUrl(id)}`), `Missing ${id}`).toBe(true);
    }
    expect(existsSync("public/assets/ui/sketchbook/well_memorial.webp")).toBe(true);
    for (const item of [
      "tailor_slip",
      "white_silk_sash",
      "yaymey_cabinet_key",
      "household_tally",
      "servant_hairpin",
      "wooden_comb",
    ]) {
      expect(existsSync(`public/assets/ui/satchel/${item}.webp`), `Missing satchel ${item}`).toBe(
        true,
      );
    }
  });

  it("synthesizes all 8 cinema-grade Foley SFX cleanly without NaN or clipping", () => {
    const rand = seededRandom(1920);
    const rate = 22050;
    const foley: [string, Float32Array][] = [
      ["sewingTreadleBurst", sewingTreadleBurst(rate, rand)],
      ["sewingDeadStop", sewingDeadStop(rate, rand)],
      ["wetBucketSlap", wetBucketSlap(rate, rand)],
      ["loomBeaterClack", loomBeaterClack(rate, rand)],
      ["silkWebSnap", silkWebSnap(rate, rand)],
      ["shutterWetKnock", shutterWetKnock(rate, rand)],
      ["atticCollarTurn", atticCollarTurn(rate, rand)],
      ["wellAppeasementSigh", wellAppeasementSigh(rate, rand)],
    ];
    for (const [name, samples] of foley) {
      expect(samples.length, `${name} length`).toBeGreaterThan(rate * 0.5);
      let peak = 0;
      for (const s of samples) {
        expect(Number.isFinite(s), `${name} finite`).toBe(true);
        const a = Math.abs(s);
        if (a > peak) peak = a;
      }
      expect(peak, `${name} audible`).toBeGreaterThan(0.5);
      expect(peak, `${name} unclipped`).toBeLessThanOrEqual(0.95);
    }
  });
});
