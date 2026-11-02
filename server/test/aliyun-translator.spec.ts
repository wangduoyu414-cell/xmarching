import Client, { GetBatchTranslateResponse } from '@alicloud/alimt20181012';
import { AliyunTranslator } from '../src/infra/aliyun-translator';
import { Env, validateEnv } from '../src/config/env';
import { testEnv } from './env';
import { htmlStructure } from '../src/domain/content/translation-html';

const config = () => ({
  ...testEnv(),
  TRANSLATE_PROVIDER: 'ALIYUN',
  TRANSLATE_ACCESS_KEY_ID: 'fixture-access-key',
  TRANSLATE_ACCESS_KEY_SECRET: 'fixture-secret',
});
const adapter = () => {
  const values = validateEnv(config());
  return new AliyunTranslator({ get: (key: string) => values[key] ?? '' } as Env);
};
const input = {
  texts: ['band & friends', 'welcome'],
  from: 'zh-CN',
  to: 'en',
  format: 'text' as const,
  glossary: [],
};
const response = (texts: Record<string, string>, change = (text: string) => text) =>
  new GetBatchTranslateResponse({
    body: {
      code: 200,
      translatedList: Object.entries(texts)
        .map(([index, text]) => ({ index, code: '200', translated: change(text) }))
        .reverse(),
    },
  });
const respond = (change?: (text: string) => string) =>
  jest
    .spyOn(Client.prototype, 'getBatchTranslateWithOptions')
    .mockImplementation(async (request) => response(JSON.parse(request.sourceText!), change));

describe('Alibaba Cloud International translation', () => {
  afterEach(() => jest.restoreAllMocks());
  it('requires dedicated credentials and restricts region/endpoint to the chosen Singapore service', () => {
    const values = validateEnv(config());
    expect(values.TRANSLATE_ENDPOINT).toBe('https://mt.ap-southeast-1.aliyuncs.com');
    expect(values.TRANSLATE_REGION).toBe('ap-southeast-1');
    for (const patch of [
      { TRANSLATE_ACCESS_KEY_ID: '' },
      { TRANSLATE_ACCESS_KEY_SECRET: '' },
      { TRANSLATE_REGION: 'cn-hangzhou' },
      { TRANSLATE_ENDPOINT: 'https://evil.test' },
      { TRANSLATE_ENDPOINT: 'http://mt.ap-southeast-1.aliyuncs.com' },
    ])
      expect(() => validateEnv({ ...config(), ...patch })).toThrow('TRANSLATE_');
  });
  it('uses official standard batch translation, maps locale and restores responses by ID', async () => {
    const spy = respond((text) => text.replace('friends', 'amis'));
    expect(await adapter().translate({ ...input, to: 'zh-TW' })).toEqual([
      'band & amis',
      'welcome',
    ]);
    const [request, runtime] = spy.mock.calls[0];
    expect(request).toMatchObject({
      apiType: 'translate_standard',
      formatType: 'text',
      scene: 'general',
      sourceLanguage: 'zh',
      targetLanguage: 'zh-tw',
    });
    expect(runtime.readTimeout).toBeLessThanOrEqual(7500);
    const client = spy.mock.contexts[0] as unknown as Client;
    expect(client._endpoint).toBe('mt.ap-southeast-1.aliyuncs.com');
    expect(client._protocol).toBe('HTTPS');
    expect(client._retryOptions.retryable).toBe(false);
    spy.mockClear();
    await expect(adapter().translate({ ...input, from: 'en', to: 'zh-TW' })).rejects.toThrow(
      'ALIYUN_LANGUAGE_PAIR',
    );
    expect(spy).not.toHaveBeenCalled();
  });
  it('preserves markup, URLs and glossary exactly; treats provider markup as text', async () => {
    const spy = respond((text) => text.replace('friends', '<img src=x onerror=bad()>'));
    const source =
      '<p><a href="https://example.test/band">band &amp; friends</a><img src="https://example.test/photo.jpg" /></p>';
    const [translated] = await adapter().translate({
      ...input,
      texts: [source],
      format: 'html',
      glossary: [{ source: 'band', target: '<B & B>' }],
    });
    expect(translated).toContain('&lt;B &amp; B&gt;');
    expect(translated).toContain('&lt;img src=x onerror=bad()&gt;');
    expect(htmlStructure(translated)).toBe(htmlStructure(source));
    const sent = spy.mock.calls.map(([req]) => req.sourceText).join('');
    expect(sent).not.toContain('example.test');
    expect(sent).not.toContain('band');
    expect(sent).not.toContain('<B & B>');
    expect(
      await adapter().translate({
        ...input,
        texts: ['band'],
        glossary: [{ source: 'band', target: '<B & B>' }],
      }),
    ).toEqual(['<B & B>']);
    expect(spy).toHaveBeenCalledTimes(1);
  });
  it('splits long text losslessly within all limits and reuses repeated fragments', async () => {
    const spy = respond();
    const long = 'a'.repeat(999) + '🎵' + 'b'.repeat(2000);
    const texts = [
      long,
      long,
      ...Array.from({ length: 60 }, (_, i) => `${i} ` + '音乐'.repeat(400)),
    ];
    expect(await adapter().translate({ ...input, texts })).toEqual(texts);
    expect(spy.mock.calls.length).toBeGreaterThan(1);
    for (const [req] of spy.mock.calls) {
      const rows = Object.values(JSON.parse(req.sourceText!)) as string[];
      expect(rows.length).toBeLessThanOrEqual(50);
      expect(rows.reduce((sum, text) => sum + text.length, 0)).toBeLessThanOrEqual(8000);
      for (const text of rows) {
        expect(text.length).toBeLessThanOrEqual(1000);
        expect(text).not.toMatch(/^[\uDC00-\uDFFF]|[\uD800-\uDBFF]$/);
      }
    }
    const all = spy.mock.calls.flatMap(([req]) => Object.values(JSON.parse(req.sourceText!)));
    expect(new Set(all).size).toBe(all.length);
  });
  it('rejects missing, duplicate, foreign and failed response rows', async () => {
    const spy = respond();
    for (const rows of [
      [],
      [
        { index: '0', code: '200', translated: 'ok' },
        { index: '0', code: '200', translated: 'duplicate' },
      ],
      [
        { index: '0', code: '200', translated: 'ok' },
        { index: '2', code: '200', translated: 'foreign' },
      ],
      [
        { index: '0', code: '200', translated: '' },
        { index: '1', code: '200', translated: 'ok' },
      ],
    ]) {
      spy.mockResolvedValueOnce(
        new GetBatchTranslateResponse({ body: { code: 200, translatedList: rows } }),
      );
      await expect(adapter().translate(input)).rejects.toThrow('ALIYUN_RESPONSE');
    }
    spy.mockResolvedValueOnce(
      new GetBatchTranslateResponse({
        body: {
          code: 200,
          translatedList: [
            { index: '0', code: '10013' },
            { index: '1', code: '200', translated: 'ok' },
          ],
        },
      }),
    );
    await expect(adapter().translate(input)).rejects.toMatchObject({
      message: 'ALIYUN_ACCOUNT',
      retryable: false,
    });
  });
  it('classifies account/auth failures safely and limits retry eligibility', async () => {
    const spy = respond();
    for (const [code, message, retryable] of [
      ['InvalidAccessKeyId.NotFound', 'ALIYUN_AUTH', false],
      ['System.AccountNotActivatedOrInArrears', 'ALIYUN_ACCOUNT', false],
      ['System.LanguageNotSupported', 'ALIYUN_LANGUAGE_PAIR', false],
      ['Throttling.User', 'ALIYUN_RATE_LIMIT', true],
      ['System.Error', 'PROVIDER_UNAVAILABLE', true],
    ] as const) {
      spy.mockRejectedValueOnce(Object.assign(new Error('private upstream details'), { code }));
      await expect(adapter().translate(input)).rejects.toMatchObject({ message, retryable });
    }
    spy.mockResolvedValueOnce(
      new GetBatchTranslateResponse({ body: { code: 10013, message: 'private upstream details' } }),
    );
    await expect(adapter().translate(input)).rejects.toMatchObject({
      message: 'ALIYUN_ACCOUNT',
      retryable: false,
    });
  });
  it('does not retry already translated batches or send further requests after the deadline', async () => {
    const texts = Array.from({ length: 9 }, (_, i) => String(i).repeat(1000));
    const spy = respond();
    spy.mockImplementationOnce(async (req) => response(JSON.parse(req.sourceText!)));
    spy.mockRejectedValueOnce({ code: 'Throttling.User' });
    await expect(adapter().translate({ ...input, texts })).rejects.toMatchObject({
      message: 'ALIYUN_RATE_LIMIT',
      retryable: false,
    });
    let time = 1000;
    jest.spyOn(Date, 'now').mockImplementation(() => time);
    spy.mockClear();
    spy.mockImplementationOnce(async (req) => {
      time += 16000;
      return response(JSON.parse(req.sourceText!));
    });
    await expect(adapter().translate({ ...input, texts })).rejects.toThrow('PROVIDER_TIMEOUT');
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
