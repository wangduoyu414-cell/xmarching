import { renderTemplate } from '../src/domain/notifications/notifications';
describe('notification template variables', () => {
  it('only renders own supplied string values', () => {
    expect(renderTemplate('{{constructor}}/{{__proto__}}/{{missing}}', {}, true)).toBe('//');
    expect(
      renderTemplate('{{constructor}}', Object.fromEntries([['constructor', 'explicit']]), true),
    ).toBe('explicit');
  });
  it('escapes HTML variables once and leaves plain text readable', () => {
    const value = '<b>"A&B"</b>';
    expect(renderTemplate('<p>{{ name }}</p>', { name: value }, true)).toBe(
      '<p>&lt;b&gt;&quot;A&amp;B&quot;&lt;/b&gt;</p>',
    );
    expect(renderTemplate('{{name}}', { name: value })).toBe(value);
  });
});
