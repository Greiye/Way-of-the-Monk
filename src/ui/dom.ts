type Attrs = Record<string, string | number | boolean | ((e: Event) => void) | undefined>;

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...kids: (Node | string | null | undefined | false)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (typeof v === 'function') el.addEventListener(k.replace(/^on/, '').toLowerCase(), v as EventListener);
    else if (k === 'class') el.className = String(v);
    else if (k === 'style') el.setAttribute('style', String(v));
    else (el as unknown as Record<string, unknown>)[k] = v === true ? true : v;
  }
  for (const c of kids) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export function bar(label: string, value: number, cls = ''): HTMLElement {
  return h('div', { class: `bar ${cls}` }, h('span', {}, label), h('div', { class: 'track' }, h('div', { class: 'fill', style: `width:${Math.round(Math.max(0, Math.min(1, value)) * 100)}%` })));
}
