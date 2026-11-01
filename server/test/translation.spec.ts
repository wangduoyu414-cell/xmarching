import { htmlStructure, mockTranslation } from '../src/domain/content/translation-html';
import {
  ContentRow,
  textFields,
  translatedColumns,
  TRANSLATABLE,
} from '../src/domain/content/translation-store';
test('HTML translation preserves tags and attributes; glossary targets are text', () => {
  const input =
    '<p><a href="https://example.test/?q=行进乐团" target="_blank" rel="noopener noreferrer">行进乐团 &amp; friends</a><img src="https://cdn.test/行进乐团.png" alt="行进乐团" /></p>';
  const output = mockTranslation(input, 'ja', 'html', [
    { source: '行进乐团', target: '<translated & term>' },
  ]);
  expect(htmlStructure(output)).toBe(htmlStructure(input));
  expect(output).toContain('&lt;translated &amp; term&gt;');
  expect(output).toContain('q=行进乐团');
  expect(output).toContain('alt="行进乐团"');
});
test('nested translation patches preserve sibling languages, specs and scalar codes', () => {
  const row = {
    updatedAt: new Date(),
    translationMeta: null,
    name: { 'zh-CN': 'T恤' },
    specs: [
      {
        code: 'size',
        name: { 'zh-CN': '尺码' },
        values: [{ code: 'S', name: { 'zh-CN': '小', en: 'Small' } }],
      },
    ],
  } as ContentRow;
  const fields = textFields(row, TRANSLATABLE.PRODUCT);
  expect(fields.map((f) => f.pattern)).toEqual([
    'name',
    'subtitle',
    'description',
    'specs[].name',
    'specs[].values[].name',
  ]);
  const value = fields.find((f) => f.pattern === 'specs[].values[].name')!;
  const data = translatedColumns(row, [{ field: value, locale: 'ja', text: '小さい' }]);
  expect(data).toEqual({
    specs: [
      {
        code: 'size',
        name: { 'zh-CN': '尺码' },
        values: [{ code: 'S', name: { 'zh-CN': '小', en: 'Small', ja: '小さい' } }],
      },
    ],
  });
  expect(row.specs).not.toEqual(data.specs);
});
