import { afterEach, expect, it, vi } from "vitest";
import { storyClock, Subtitles } from "@/ui/html/StoryUi";
interface FakeSubtitleNode {
  hidden: boolean;
  className: string;
  innerHTML: string;
  textContent: string;
  rendered: unknown[];
  setAttribute: (...args: unknown[]) => void;
  append: (...content: unknown[]) => void;
}
function fixture() {
  const nodes: FakeSubtitleNode[] = [];
  function create(): FakeSubtitleNode {
    const node: FakeSubtitleNode = {
      hidden: false,
      className: "",
      innerHTML: "",
      textContent: "",
      rendered: [] as unknown[],
      setAttribute: vi.fn(),
      append(...content: unknown[]) {
        this.rendered = content;
      },
    };
    nodes.push(node);
    return node;
  }
  vi.stubGlobal("document", { createElement: create, body: { appendChild: vi.fn() } });
  return { subtitles: new Subtitles(), node: nodes[0] };
}
afterEach(() => {
  storyClock.paused = false;
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
it("does not let a stale timed subtitle hide or overwrite a timeline reply", async () => {
  vi.useFakeTimers();
  const { subtitles, node } = fixture();
  const old = subtitles.say(
    "Driver",
    "This first sentence is deliberately long enough to force another chunk. Do not show this next part.",
    5,
  );
  subtitles.show("Sora", "Who was that?");
  await vi.advanceTimersByTimeAsync(6000);
  await old;
  expect(node.hidden).toBe(false);
  expect(node.rendered[1]).toBe("Who was that?");
});
it("keeps the subtitle hidden after the timeline clears an older timed line", async () => {
  vi.useFakeTimers();
  const { subtitles, node } = fixture();
  const old = subtitles.say(
    "Driver",
    "Wait here. The rest of this line should not reappear after clearing the subtitle.",
    5,
  );
  subtitles.hide();
  await vi.advanceTimersByTimeAsync(6000);
  await old;
  expect(node.hidden).toBe(true);
});

it("advances timed chunks strictly with the live audio clock", async () => {
  vi.useFakeTimers();
  const { subtitles, node } = fixture();
  let audioSec = 0;
  const done = subtitles.say("Sora", "First part. Second part.", 4.2, {
    chunks: [
      { text: "First part.", at: 0 },
      { text: "Second part.", at: 1.9 },
    ],
    elapsed: () => audioSec,
  });

  expect(node.hidden).toBe(false);
  expect(node.rendered[1]).toBe("First part.");

  // Wall time moves on, but audio clock is still at 1.4s -> must stay on chunk 1.
  audioSec = 1.4;
  await vi.advanceTimersByTimeAsync(2500);
  expect(node.rendered[1]).toBe("First part.");

  // Audio clock crosses 1.9s -> switches cleanly to chunk 2.
  audioSec = 1.95;
  await vi.advanceTimersByTimeAsync(60);
  expect(node.rendered[1]).toBe("Second part.");

  // Audio clock reaches end -> hides subtitle and resolves promise.
  audioSec = 4.25;
  await vi.advanceTimersByTimeAsync(60);
  await done;
  expect(node.hidden).toBe(true);
});

it("holds synced subtitles while storyClock is paused and resumes cleanly", async () => {
  vi.useFakeTimers();
  const { subtitles, node } = fixture();
  let audioSec = 0;
  const done = subtitles.say("Sok", "Line one. Line two.", 3.5, {
    chunks: [
      { text: "Line one.", at: 0 },
      { text: "Line two.", at: 1.5 },
    ],
    elapsed: () => audioSec,
  });

  storyClock.paused = true;
  audioSec = 4.0;
  await vi.advanceTimersByTimeAsync(500);
  expect(node.hidden).toBe(false);
  expect(node.rendered[1]).toBe("Line one.");

  storyClock.paused = false;
  await vi.advanceTimersByTimeAsync(120);
  await done;
  expect(node.hidden).toBe(true);
});

it("resolves an active synced line immediately when hidden or replaced", async () => {
  vi.useFakeTimers();
  const { subtitles, node } = fixture();
  const audioSec = 0;
  let finished = false;
  const first = subtitles
    .say("Sora", "Wait a second. Did you hear that?", 6, {
      chunks: [
        { text: "Wait a second.", at: 0 },
        { text: "Did you hear that?", at: 2.5 },
      ],
      elapsed: () => audioSec,
    })
    .then(() => {
      finished = true;
    });

  // Interrupt immediately without advancing timers to 6s.
  const second = subtitles.say("Vuthy", "Sora, stay inside.", 1.5, {
    elapsed: () => 0,
  });
  await first;
  expect(finished).toBe(true);
  expect(node.hidden).toBe(false);
  expect(node.rendered[1]).toBe("Sora, stay inside.");

  subtitles.hide();
  await second;
  expect(node.hidden).toBe(true);
});
