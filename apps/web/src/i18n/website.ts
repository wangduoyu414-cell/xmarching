type Dictionary = Record<string, unknown>;

export function websiteMetadata(
  read: (key: string) => string | undefined,
  site: {
    seo: { title: string; description: string; keywords: string };
    favicon: { url: string } | null;
  },
  original: { title: string; description: string },
) {
  return {
    title: read('published.meta.title') || site.seo.title.trim() || original.title,
    description:
      read('published.meta.description') || site.seo.description.trim() || original.description,
    keywords: site.seo.keywords.trim() || undefined,
    icon: read('image.meta.favicon.src') || site.favicon?.url || '/icon.svg',
  };
}
export function websiteImageSource(
  override: string | undefined,
  site: string | undefined,
  original: string,
  failed: string[],
) {
  return (
    [override, site].find((url) => url && /^https?:\/\//.test(url) && !failed.includes(url)) ||
    original
  );
}
type Entry = {
  slot: string;
  value: {
    text?: string;
    url?: string;
    alt?: string;
    nodes?: { year: string; title: string; text: string }[];
    eventId?: string;
    eventSlug?: string;
  };
};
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
    if (slot === 'home.storyNodes' || slot === 'about.storyNodes') {
      const { nodes } = value;
      if (
        !Array.isArray(nodes) ||
        !nodes.length ||
        nodes.length > 30 ||
        !nodes.every(
          (n) =>
            typeof n?.year === 'string' &&
            /^(?:\d{4})?$/.test(n.year) &&
            typeof n.title === 'string' &&
            n.title.trim() &&
            typeof n.text === 'string' &&
            n.text.trim(),
        )
      )
        continue;
      set(out, slot + '.count', String(nodes.length));
      nodes.forEach(({ year, title, text }, i) => {
        set(out, slot + '.' + i + '.year', year);
        set(out, slot + '.' + i + '.title', title);
        set(out, slot + '.' + i + '.text', text);
      });
    } else if (slot === 'home.partnerEvent') {
      if (
        value.eventId &&
        /^[0-9A-HJKMNP-TV-Z]{26}$/.test(value.eventId) &&
        value.eventSlug &&
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value.eventSlug)
      ) {
        set(out, slot + '.id', value.eventId);
        set(out, slot + '.slug', value.eventSlug);
      }
    } else if (slot.startsWith('image.')) {
      if (value.url && /^https?:\/\//.test(value.url)) {
        set(out, slot + '.src', value.url);
        if (value.alt) set(out, slot + '.alt', value.alt);
      }
    } else if (value.text) {
      set(out, slot, value.text);
      if (slot === 'meta.title' || slot === 'meta.description')
        set(out, 'published.' + slot, value.text);
    }
  }
  return out as T;
}
