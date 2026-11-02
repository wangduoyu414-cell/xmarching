import { AzureTranslator } from '../src/infra/azure-translator';
import { TranslationProviderError } from '../src/infra/translation-error';
import { Env, validateEnv } from '../src/config/env';
import { testEnv } from './env';
import { htmlStructure } from '../src/domain/content/translation-html';

describe('Azure Translator protocol and content boundaries', () => {
  const env = {
    get: (key: string) =>
      (
        ({
          TRANSLATE_ENDPOINT: 'https://api.cognitive.microsofttranslator.com',
          TRANSLATE_API_KEY: 'fixture-key',
          TRANSLATE_REGION: 'eastasia',
        }) as Record<string, string>
      )[key] ?? '',
  } as Env;
  const input = {
    texts: ['friends & band'],
    from: 'zh-CN',
    to: 'zh-TW',
    format: 'text' as const,
    glossary: [],
  };
  const respond = (change: (text: string) => string = (text) => text) =>
    jest.spyOn(global, 'fetch').mockImplementation(async (url, options) => {
      const to = new URL(String(url)).searchParams.get('to');
      return Response.json(
        (JSON.parse(options!.body as string) as { Text: string }[]).map((row) => ({
          translations: [{ to, text: change(row.Text) }],
        })),
      );
    });
  afterEach(() => jest.restoreAllMocks());
  it('requires an Azure key and keeps credentials off non-Azure endpoints', () => {
    const config = { ...testEnv(), TRANSLATE_PROVIDER: 'AZURE', TRANSLATE_API_KEY: 'fixture-key' };
    expect(validateEnv(config).TRANSLATE_ENDPOINT).toBe(
      'https://api.cognitive.microsofttranslator.com',
    );
    expect(() => validateEnv({ ...config, TRANSLATE_API_KEY: '' })).toThrow('TRANSLATE_API_KEY');
    for (const endpoint of [
      'http://api.cognitive.microsofttranslator.com',
      'https://evil.test',
      'https://api.cognitive.microsofttranslator.com@evil.test',
    ])
      expect(() => validateEnv({ ...config, TRANSLATE_ENDPOINT: endpoint })).toThrow(
        'TRANSLATE_ENDPOINT',
      );
  });
  it('maps Chinese locales, sends credentials only in headers and decodes plain text', async () => {
    const fetcher = respond((text) => text.replace('friends', 'amis'));
    expect(await new AzureTranslator(env).translate(input)).toEqual(['amis & band']);
    const url = new URL(String(fetcher.mock.calls[0][0]));
    expect(url.searchParams.get('from')).toBe('zh-Hans');
    expect(url.searchParams.get('to')).toBe('zh-Hant');
    expect(fetcher.mock.calls[0][1]?.headers).toMatchObject({
      'Ocp-Apim-Subscription-Key': 'fixture-key',
      'Ocp-Apim-Subscription-Region': 'eastasia',
    });
  });
  it('protects glossary targets as text without translating attributes or changing HTML', async () => {
    respond((text) => text.replaceAll('friends', 'amis'));
    const text = '<p><a href="https://example.test/band">band &amp; friends</a></p>';
    const glossary = [{ source: 'band', target: '<B & B>' }];
    const [rich] = await new AzureTranslator(env).translate({
      ...input,
      texts: [text],
      format: 'html',
      glossary,
    });
    expect(rich).toBe(
      '<p><a href="https://example.test/band">&lt;B &amp; B&gt; &amp; amis</a></p>',
    );
    expect(htmlStructure(rich)).toBe(htmlStructure(text));
    expect(await new AzureTranslator(env).translate({ ...input, glossary })).toEqual([
      'amis & <B & B>',
    ]);
  });
  it('rejects edited markup, changed terms and incomplete/incorrect target responses', async () => {
    const fetcher = respond((text) => text.replace('<div>', '<div onclick="bad()">'));
    await expect(new AzureTranslator(env).translate(input)).rejects.toThrow('HTML_CHANGED');
    fetcher.mockRestore();
    respond((text) => text.replace('protected', 'changed'));
    await expect(
      new AzureTranslator(env).translate({
        ...input,
        glossary: [{ source: 'band', target: 'protected' }],
      }),
    ).rejects.toThrow('GLOSSARY_CHANGED');
    jest.restoreAllMocks();
    const invalid = jest.spyOn(global, 'fetch');
    for (const body of [[], [{ translations: [{ to: 'en', text: '<div>wrong</div>' }] }], null]) {
      invalid.mockResolvedValueOnce(Response.json(body));
      await expect(new AzureTranslator(env).translate(input)).rejects.toThrow('AZURE_RESPONSE');
    }
  });
  it('batches within the 50000-character/1000-item limits and preflights oversized fields', async () => {
    const fetcher = respond();
    const texts = Array.from({ length: 3 }, () => 'a'.repeat(20000));
    expect(await new AzureTranslator(env).translate({ ...input, texts })).toEqual(texts);
    expect(fetcher).toHaveBeenCalledTimes(2);
    fetcher.mockClear();
    await expect(
      new AzureTranslator(env).translate({ ...input, texts: ['short', 'a'.repeat(50000)] }),
    ).rejects.toThrow('AZURE_FIELD_TOO_LONG');
    expect(fetcher).not.toHaveBeenCalled();
  });
  it('does not retry permanent credential/quota errors or leak upstream response details', async () => {
    const fetcher = jest.spyOn(global, 'fetch');
    for (const [status, retryable] of [
      [401, false],
      [403, false],
      [429, true],
      [503, true],
    ] as const) {
      fetcher.mockResolvedValueOnce(new Response('private error details', { status }));
      const error = await new AzureTranslator(env)
        .translate(input)
        .catch((e) => e as TranslationProviderError);
      expect(error).toMatchObject({ message: `AZURE_HTTP_${status}`, retryable });
    }
  });
});
