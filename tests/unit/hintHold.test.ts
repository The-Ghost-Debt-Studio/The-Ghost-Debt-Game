import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { t, type StringKey } from "@/data/strings";
import { Hints } from "@/ui/html/StoryUi";

/** Just enough of a page element for Hints to write in. */
class Node {
  textContent = "";
  className = "";
  classList = { add() {}, remove() {} };
  replaceChildren(...parts: (string | Node)[]): void {
    this.textContent = parts.map((p) => (typeof p === "string" ? p : p.textContent)).join("");
  }
}
let line = new Node();
const onScreen = (key: StringKey) => line.textContent === t(key);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
  vi.stubGlobal("document", {
    createElement: () => new Node(),
    body: {
      appendChild: (node: Node) => {
        line = node;
      },
    },
  });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("lets a pickup's note be read before the prompt of what is now in focus", () => {
  const hints = new Hints();
  hints.show("note.barnKey", 4);
  hints.prompts(
    () => true,
    () => hints.show("hint.village.barnGate", 4),
  );
  expect(onScreen("note.barnKey")).toBe(true);
  vi.advanceTimersByTime(4100);
  expect(onScreen("hint.village.barnGate")).toBe(true);
});

it("drops the waiting prompt once she looks away, or another note comes", () => {
  const hints = new Hints();
  let focused = true;
  const prompt = () =>
    hints.prompts(
      () => focused,
      () => hints.show("hint.village.barnGate", 4),
    );
  hints.show("note.barnKey", 6);
  prompt();
  focused = false;
  vi.advanceTimersByTime(4100);
  expect(onScreen("hint.village.barnGate")).toBe(false);
  focused = true;
  hints.show("note.barnKey", 6);
  prompt();
  hints.show("note.noMatches", 6);
  vi.advanceTimersByTime(4100);
  expect(onScreen("hint.village.barnGate")).toBe(false);
});

it("shows a prompt at once when no note is on screen", () => {
  const hints = new Hints();
  hints.prompts(
    () => true,
    () => hints.show("hint.village.barnGate", 4),
  );
  expect(onScreen("hint.village.barnGate")).toBe(true);
});
