import { Env } from '../src/config/env';
import { RichText } from '../src/domain/content/rich-text';
import { validateLText } from '../src/common/i18n';
describe('Content sanitization and multilingual writes', () => {
  const env = {
    get: (key: string) =>
      ({ CDN_BASE_URL: 'https://cdn.example.test/assets', VOD_PLAY_DOMAIN: 'video.example.test' })[
        key
      ] ?? '',
  } as Env;
  const rich = new RichText(env);
  test('removes scripts, event handlers, foreign images and iframe lookalike hosts', () => {
    const html = rich.clean(
      '<script>alert(1)</script><style>body{}</style><p onclick="bad()">Safe<img src="https://cdn.example.test/assets/a.png" onerror="bad()"><img src="https://cdn.example.test.evil/assets/a.png"><img src="https://cdn.example.test/other/a.png"><iframe src="https://video.example.test.evil/watch"></iframe><iframe src="https://video.example.test/watch"></iframe></p>',
    );
    expect(html).not.toMatch(/script|onerror|onclick|style|evil|other/);
    expect(html).toContain('https://cdn.example.test/assets/a.png');
    expect(html).toContain('https://video.example.test/watch');
  });
  test('limits links and CSS; new tabs cannot control their opener', () => {
    const html = rich.clean(
      '<a href="javascript:alert(1)">bad</a><a href="/relative">relative</a><a href="https://example.test" target="_blank">good</a><span style="color: red; background-image:url(https://evil.test); text-align:center;position:absolute">text</span>',
    );
    expect(html).not.toMatch(/javascript|href="\/|background-image|position/);
    expect(html).toContain('rel="noopener noreferrer"');
    expect(html).toContain('color:red');
    expect(html).toContain('text-align:center');
  });
  test.each(['_blank', '_BLANK', '_bLaNk', 'helpWindow'])(
    'blocks explicit opener opt-in for target %s',
    (target) => {
      const html = rich.clean(
        `<a href="https://example.test" target="${target}" rel="opener">Open</a>`,
      );
      expect(html).toContain('rel="noopener noreferrer"');
      expect(html).not.toContain('rel="opener"');
    },
  );
  test('known disabled languages can be edited, unknown languages cannot', () => {
    const locales = [
      { code: 'zh-CN', enabled: true, isDefault: true, fallbackChain: [] },
      { code: 'ja', enabled: false, isDefault: false, fallbackChain: ['zh-CN'] },
    ];
    expect(() => validateLText({ 'zh-CN': '内容', ja: '内容' }, locales, true)).not.toThrow();
    expect(() => validateLText({ 'zh-CN': '内容', xx: 'Bad' }, locales, true)).toThrow();
  });
});
