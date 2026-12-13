type Dictionary = Record<string, unknown>;
type Entry = { slot: string; value: { text?: string; url?: string; alt?: string } };
function set(tree: Dictionary, path: string, value: string) {
  const parts = path.split('.');
  if (parts.some((p) => !p || p === '__proto__' || p === 'constructor' || p === 'prototype'))
    return;
  for (const key of parts.slice(0, -1)) {
    if (tree[key] === undefined) tree[key] = {};
    if (!tree[key] || typeof tree[key] !== 'object') return;
    tree = tree[key] as Dictionary;
  }
  tree[parts.at(-1)!] = value;
}

/** Never mutate a module-cached locale or borrow unpublished text from a different language. */
export function applyWebsite<T extends Dictionary>(original: T, entries: Entry[]): T {
  if (!entries.length) return original;
  const out: Dictionary = structuredClone(original);
  const home = original.home as Dictionary;
  const nav = original.nav as Dictionary;
  if (home && out.about) {
    Object.assign(out.about, { storyTitle: home.storyTitle, story: structuredClone(home.story) });
    if (nav)
      for (const key of ['events', 'academy', 'community', 'experts', 'about']) {
        const title = nav[key === 'academy' ? 'aboutAcademy' : key];
        if (typeof title === 'string') set(out, 'home.tile.' + key, title);
      }
  }
  if (nav && out.footer)
    for (const key of ['academy', 'community', 'experts', 'education']) {
      if (typeof nav[key] === 'string') set(out, 'footer.quick.' + key, nav[key]);
    }
  for (const { slot, value } of entries) {
    if (!/^[a-zA-Z][a-zA-Z0-9_.-]{0,159}$/.test(slot)) continue;
    if (slot.startsWith('image.')) {
      if (value.url && /^https?:\/\//.test(value.url)) {
        set(out, slot + '.src', value.url);
        if (value.alt) set(out, slot + '.alt', value.alt);
      }
    } else if (value.text) set(out, slot, value.text);
  }
  return out as T;
}
