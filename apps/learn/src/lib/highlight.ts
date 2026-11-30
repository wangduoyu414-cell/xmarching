const ENTITIES: Record<string, string> = {
  '&amp;': '&',
  '&lt;': '<',
  '&gt;': '>',
  '&quot;': '"',
  '&#39;': "'",
};
const decode = (text: string) =>
  text.replace(/&(?:amp|lt|gt|quot|#39);/g, (entity) => ENTITIES[entity]!);

/**
 * 搜索高亮：后端把文字转义后用 <mark> 标出命中的词（server/src/domain/search/search.ts）。
 * 这里拆成“普通 / 命中”片段并还原转义，交给 React 当文本渲染，不直接插入 HTML。
 */
export function highlightParts(html: string): { text: string; hit: boolean }[] {
  return html
    .split(/(<mark>[\s\S]*?<\/mark>)/)
    .filter(Boolean)
    .map((part) =>
      part.startsWith('<mark>') && part.endsWith('</mark>')
        ? { text: decode(part.slice(6, -7)), hit: true }
        : { text: decode(part), hit: false },
    );
}
