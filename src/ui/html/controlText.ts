import { t, type StringKey } from "@/data/strings";

const TOUCH_LABELS: Partial<Record<string, StringKey>> = {
  E: "touch.button.use",
  F: "touch.button.lamp",
  Q: "touch.button.notebook",
  Tab: "satchel.title",
  C: "touch.button.crouch",
  Esc: "touch.button.close",
};

/** Render control names consistently while preserving the original localized text. */
export function setControlText(node: HTMLElement, text: string, touch = false): void {
  const pattern = /(·\s+)([AD])\b|\b(W A S D|C \/ Ctrl|Enter|Shift|Ctrl|Tab|Esc|[EFQCR])\b/g;
  const parts: (string | HTMLElement)[] = [];
  let from = 0;
  for (const match of text.matchAll(pattern)) {
    parts.push(text.slice(from, match.index));
    const prefix = match[1];
    const token = match[2] ?? match[3];
    if (prefix) parts.push(prefix);
    const key = document.createElement("kbd");
    const touchKey = touch ? TOUCH_LABELS[token] : undefined;
    key.textContent = touchKey ? t(touchKey) : token;
    parts.push(key);
    from = match.index + match[0].length;
  }
  parts.push(text.slice(from));
  node.replaceChildren(...parts);
}
