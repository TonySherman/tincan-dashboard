export function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`No element with id "${id}"`);
  return node as T;
}
export const input = (id: string) => $<HTMLInputElement>(id);
export const button = (id: string) => $<HTMLButtonElement>(id);

type Child = Node | string | null | undefined;

// Names come from other people's accounts, so everything is set as text, never HTML.
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children.filter((c) => c != null));
  return node;
}

export function faceFor({ name, avatar }: { name: string; avatar?: string }): HTMLElement {
  return avatar?.startsWith("https://cdn.shopify.com/")
    ? el("img", { className: "face", src: avatar, alt: "" })
    : el("span", { className: "face", ariaHidden: "true", textContent: (name || "?").charAt(0).toUpperCase() });
}
