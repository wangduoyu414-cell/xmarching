import sanitizeHtml from 'sanitize-html';
// Canonical tags and attributes must survive a provider response unchanged.
export function htmlStructure(html: string) {
  return sanitizeHtml(html, {
    allowedTags: false,
    allowedAttributes: false,
    allowVulnerableTags: true,
    textFilter: () => '',
    parseStyleAttributes: false,
  });
}
export function mockTranslation(
  text: string,
  to: string,
  format: 'text' | 'html',
  glossary: { source: string; target: string }[],
) {
  const escape = (value: string) =>
    value.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
  const replace = (value: string) => {
    const terms = glossary
      .filter((g) => g.source)
      .map((g) => (format === 'html' ? { source: escape(g.source), target: escape(g.target) } : g))
      .sort((a, b) => b.source.length - a.source.length);
    if (!terms.length) return value;
    const pattern = terms.map((g) => g.source.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|');
    return value.replace(
      new RegExp(pattern, 'g'),
      (source) => terms.find((g) => g.source === source)!.target,
    );
  };
  return format === 'text'
    ? `[${to}] ${replace(text)}`
    : sanitizeHtml(text, {
        allowedTags: false,
        allowedAttributes: false,
        allowVulnerableTags: true,
        parseStyleAttributes: false,
        textFilter: (value) => (value.trim() ? `[${to}] ${replace(value)}` : value),
      });
}
