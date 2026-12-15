/** The little HTML the close-ups share: words, buttons and arrows laid over what the game draws. */

export function el(tag: string, className: string, text = ""): HTMLElement {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

export function button(className: string, text: string, onClick: () => void): HTMLButtonElement {
  const node = el("button", className, text) as HTMLButtonElement;
  node.type = "button";
  node.addEventListener("click", onClick);
  return node;
}

export function arrow(path: string, label: string, onClick: () => void): HTMLButtonElement {
  const node = button("gl-arrow", "", onClick);
  node.setAttribute("aria-label", label);
  node.innerHTML = `<svg viewBox="0 0 26 14" aria-hidden="true"><path d="${path}"/></svg>`;
  return node;
}

export function place(node: HTMLElement, x: number, y: number): void {
  node.style.left = `${x}px`;
  node.style.top = `${y}px`;
}

/** Where the pointer is, as shares of a full-screen element's width and height. */
export function shareOf(root: HTMLElement, e: MouseEvent): [u: number, v: number] {
  const box = root.getBoundingClientRect();
  return [(e.clientX - box.left) / box.width, (e.clientY - box.top) / box.height];
}
