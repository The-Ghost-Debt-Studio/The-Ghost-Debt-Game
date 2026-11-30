import { describe, expect, it } from "vitest";
import en from "@/data/strings/en.json";
import km from "@/data/strings/km.json";
import { chooseLanguage, format, lookup, type StringKey } from "@/data/strings";
import { checkpointName, placeName } from "@/systems/saves/Checkpoints";
import { newGameSave } from "@/systems/saves/SaveData";

/** `{name}` placeholders, which a translation must keep (in any order). */
const placeholders = (text: string) => (text.match(/\{\w+\}/g) ?? []).sort();

/** Keys and controls a hint names, which a translation must keep exactly. */
const CONTROLS = /\b(?:W A S D|Enter|Tab|Esc|CP\d|[EFQC])\b|←|→/g;
const controls = (text: string) => (text.match(CONTROLS) ?? []).sort();

describe("string tables", () => {
  it("has no Khmer keys that English lacks", () => {
    const extra = Object.keys(km).filter((key) => !(key in en));
    expect(extra).toEqual([]);
  });

  it("has no empty Khmer entries", () => {
    const empty = Object.entries(km).filter(([, text]) => !text.trim());
    expect(empty).toEqual([]);
  });

  it("keeps every control a hint names", () => {
    const changed = Object.entries(km)
      .filter(([key, text]) => {
        const english = en[key as StringKey];
        return english && controls(english).join() !== controls(text).join();
      })
      .map(([key]) => key);
    expect(changed).toEqual([]);
  });

  it("has a Khmer draft for every English string", () => {
    const missing = Object.keys(en).filter((key) => !(key in km));
    expect(missing).toEqual([]);
  });

  it("keeps every placeholder in the Khmer", () => {
    const changed = Object.entries(km)
      .filter(([key, text]) => {
        const english = en[key as StringKey];
        return placeholders(english).join() !== placeholders(text).join();
      })
      .map(([key]) => key);
    expect(changed).toEqual([]);
  });

  it("fills placeholders and leaves unknown ones", () => {
    expect(format("Return to {place}.", { place: "Sok’s room" })).toBe("Return to Sok’s room.");
    expect(format("{n} / 3 · {m}", { n: 2 })).toBe("2 / 3 · {m}");
    expect(format("No braces", undefined)).toBe("No braces");
  });

  it("falls back to English for a missing entry", () => {
    expect(lookup({}, "start.enter")).toBe(en["start.enter"]);
    expect(lookup(km, "start.enter")).toBe(km["start.enter"]);
  });

  it("offers the Khmer draft only where it is available", () => {
    const base = { search: "", saved: undefined, browser: [] };
    expect(chooseLanguage({ ...base, search: "?lang=km", available: true })).toBe("km");
    expect(chooseLanguage({ ...base, search: "?lang=km", available: false })).toBe("en");
    expect(chooseLanguage({ ...base, saved: "km", available: false })).toBe("en");
    expect(chooseLanguage({ ...base, browser: ["km-KH"], available: false })).toBe("en");
  });

  it("prefers the address, then the saved setting, then the browser", () => {
    const pick = (search: string, saved: unknown, browser: string[]) =>
      chooseLanguage({ search, saved, browser, available: true });
    expect(pick("", undefined, [])).toBe("en");
    expect(pick("", undefined, ["en-US", "km"])).toBe("en");
    expect(pick("", undefined, ["km-KH", "en"])).toBe("km");
    expect(pick("", "en", ["km-KH"])).toBe("en");
    expect(pick("", "km", ["en-GB"])).toBe("km");
    expect(pick("?lang=en", "km", ["km"])).toBe("en");
    expect(pick("?lang=fr", "km", [])).toBe("km");
    expect(pick("", "fr", [])).toBe("en");
  });

  it("shows known checkpoint places through the table and keeps unknown ones", () => {
    expect(placeName("Village · Flooded road")).toBe(en["checkpoint.CP1"]);
    expect(placeName("Somewhere new")).toBe("Somewhere new");
    expect(checkpointName({ ...newGameSave(), checkpoint: "CP3" })).toBe(en["checkpoint.CP3"]);
  });
});
