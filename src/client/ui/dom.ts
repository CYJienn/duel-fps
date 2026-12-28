type Child = Node | string | null | false;

/** Text is always inserted as text, so player names can never become markup. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K, props: Partial<HTMLElementTagNameMap[K]> & { cls?: string } = {}, ...children: Child[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  const { cls, ...rest } = props;
  if (cls) el.className = cls;
  Object.assign(el, rest);
  el.append(...children.filter((c): c is Node | string => c !== null && c !== false));
  return el;
}

export const byId = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;
