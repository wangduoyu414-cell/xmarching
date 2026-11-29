import sanitizeHtml from 'sanitize-html';
export const companionPlain = (text: string) =>
  sanitizeHtml(text, { allowedTags: [], allowedAttributes: {} }).replace(/\s+/g, ' ').trim();
const stop = new Set([
  '练习',
  '基础',
  '注意',
  '要注意',
  'practice',
  'learning',
  '什么',
  '怎么',
  '如何',
  '为什么',
  '可以',
  '这个',
  '那个',
  '一个',
  '请问',
  '一下',
  '我们',
  '我的',
  '请',
  '的',
  '了',
  '是',
  '吗',
  'what',
  'how',
  'why',
  'the',
  'and',
  'can',
  'you',
  'please',
]);
export function companionTerms(text: string) {
  const terms: string[] = [];
  let short = '';
  const flush = () => {
    if (short.length > 1) terms.push(short);
    short = '';
  };
  for (const s of new Intl.Segmenter('zh-CN', { granularity: 'word' }).segment(
    text.toLowerCase(),
  )) {
    if (!s.isWordLike || stop.has(s.segment)) {
      flush();
      continue;
    }
    // ICU can split music terms such as 长音 and 双吐 into single characters.
    if (/^\p{Script=Han}$/u.test(s.segment)) {
      short += s.segment;
      continue;
    }
    flush();
    if (s.segment.length > 1) terms.push(s.segment);
  }
  flush();
  return [...new Set(terms)].slice(0, 12);
}
export function companionScore(text: string, terms: string[]) {
  const body = text.toLowerCase();
  return terms.filter((t) => body.includes(t)).length;
}
export function companionDay(now = new Date()) {
  return new Date(Math.floor((+now + 8 * 3600000) / 86400000) * 86400000 - 8 * 3600000);
}
