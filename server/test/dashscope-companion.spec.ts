import { validateCompanion } from '../src/config/companion';
import { AiSource, CompanionProviders } from '../src/infra/companion-provider';
import { DashscopeCompanion } from '../src/infra/dashscope-companion';
import { Env } from '../src/config/env';
import { CONTENT_PACK_LANGUAGES, ContentPackProviders } from '../src/infra/content-pack-provider';
const source: AiSource = {
  type: 'LESSON',
  id: 'lesson-1',
  title: '起步准备',
  excerpt: '先观察示范，再按老师要求练习。',
  href: '/learn/example',
  authorName: 'not-sent',
  sourceVersion: '1',
};
const options = {
  baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
  apiKey: 'test-only-key',
  model: 'test-enabled-model',
};
const input = { question: '如何开始？', sources: [source], courseOnly: true, scopeMatched: true };
const newsInput = {
  eventId: 'event-1',
  eventNames: { en: 'Test event' },
  results: 1,
  works: 0,
  facts: [{ id: 'result-1', type: 'RESULT', title: 'Published team', place: 1, score: '90' }],
};
const reply = (value: unknown, finish = 'stop') =>
  Response.json({
    choices: [{ finish_reason: finish, message: { content: JSON.stringify(value) } }],
  });
test('live configuration requires an official domestic endpoint, matching credentials and model', () => {
  const valid = {
    NODE_ENV: 'production',
    COMPANION_MODE: 'DASHSCOPE',
    COMPANION_BASE_URL: options.baseUrl,
    COMPANION_API_KEY: options.apiKey,
    COMPANION_MODEL: options.model,
  };
  const errors: string[] = [];
  validateCompanion(valid, errors);
  expect(errors).toEqual([]);
  for (const url of [
    'http://localhost/compatible-mode/v1',
    'https://dashscope-intl.aliyuncs.com/compatible-mode/v1',
    'https://dashscope.aliyuncs.com.evil.test/compatible-mode/v1',
    'https://user:pass@dashscope.aliyuncs.com/compatible-mode/v1',
  ]) {
    const bad: string[] = [];
    validateCompanion({ ...valid, COMPANION_BASE_URL: url }, bad);
    expect(bad).not.toHaveLength(0);
  }
  const defaults: Record<string, string> = { NODE_ENV: 'production' };
  validateCompanion(defaults, []);
  expect(defaults.COMPANION_MODE).toBe('OFF');
  const bad: string[] = [];
  validateCompanion({ ...valid, COMPANION_MODE: 'MOCK' }, bad);
  expect(bad).not.toHaveLength(0);
});
test('live request separates source data and returns only known citations', async () => {
  let calls = 0;
  const adapter = new DashscopeCompanion(options, async (url, init) => {
    calls++;
    expect(url).toBe(options.baseUrl + '/chat/completions');
    expect(init?.redirect).toBe('error');
    const body = JSON.parse(String(init?.body));
    expect(body.response_format).toEqual({ type: 'json_object' });
    expect(body.stream).toBe(false);
    expect(body.messages[0].content).not.toContain(source.excerpt);
    expect(body.messages[1].content).toContain(source.excerpt);
    expect(body.messages[1].content).not.toContain(source.authorName);
    return reply({ status: 'ANSWERED', answer: source.excerpt, sourceIds: [source.id] });
  });
  expect(await adapter.generate(input)).toEqual({
    provider: 'DASHSCOPE',
    status: 'ANSWERED',
    answer: source.excerpt,
    sourceIds: [source.id],
  });
  expect(calls).toBe(1);
});
test('missing evidence or a question outside the course never invokes a paid model', async () => {
  const send = jest.fn(async () => reply({}));
  const adapter = new DashscopeCompanion(options, send);
  expect((await adapter.generate({ ...input, scopeMatched: false })).status).toBe('OUT_OF_SCOPE');
  expect((await adapter.generate({ ...input, sources: [] })).status).toBe('NO_EVIDENCE');
  expect(send).not.toHaveBeenCalled();
});
test('unknown citations, truncation and upstream failure do not fall back to a fake successful answer', async () => {
  for (const response of [
    reply({ status: 'ANSWERED', answer: 'invented', sourceIds: ['unseen'] }),
    reply({ status: 'ANSWERED', answer: source.excerpt, sourceIds: [source.id] }, 'length'),
    new Response('upstream secret must not be forwarded', { status: 500 }),
  ]) {
    let calls = 0;
    const adapter = new DashscopeCompanion(options, async () => {
      calls++;
      return response;
    });
    await expect(adapter.generate(input)).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
    expect(calls).toBe(1);
  }
});
test('draft generation uses the selected adapter and OFF refuses instead of simulating', async () => {
  const adapter = new DashscopeCompanion(options, async () =>
    reply({ summary: '起步准备', keyPoints: [source.excerpt], sourceIds: [source.id] }),
  );
  expect(await adapter.draft({ sources: [source] })).toEqual({
    provider: 'DASHSCOPE',
    summary: '起步准备',
    keyPoints: [source.excerpt],
  });
  const env = {
    get: (key: string) =>
      ({
        COMPANION_MODE: 'DASHSCOPE',
        COMPANION_BASE_URL: options.baseUrl,
        COMPANION_API_KEY: options.apiKey,
        COMPANION_MODEL: options.model,
      })[key],
  } as unknown as Env;
  const providers = new CompanionProviders(env);
  expect(providers.model).toBeInstanceOf(DashscopeCompanion);
  expect(providers.cards).toBe(providers.model);
  await expect(
    new CompanionProviders({ get: () => 'OFF' } as unknown as Env).model.generate(input),
  ).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
});
test('news requires a complete eight-language draft and known facts, without paid retries', async () => {
  const newsDrafts = Object.fromEntries(
    CONTENT_PACK_LANGUAGES.map((lang) => [lang, 'Draft ' + lang]),
  );
  const adapter = new DashscopeCompanion(options, async (_url, init) => {
    const request = JSON.parse(String(init?.body));
    expect(request.max_tokens).toBe(6000);
    expect(JSON.parse(request.messages[1].content).facts).toEqual(newsInput.facts);
    return reply({ newsDrafts, sourceIds: ['event-1', 'result-1'] });
  });
  expect(await adapter.news(newsInput, CONTENT_PACK_LANGUAGES)).toEqual({
    provider: 'DASHSCOPE',
    newsDrafts,
  });
  for (const output of [
    { newsDrafts: { en: 'Only one language' }, sourceIds: ['event-1'] },
    { newsDrafts, sourceIds: ['private-unprovided-person'] },
  ]) {
    const send = jest.fn(async () => reply(output));
    await expect(
      new DashscopeCompanion(options, send).news(newsInput, CONTENT_PACK_LANGUAGES),
    ).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
    expect(send).toHaveBeenCalledTimes(1);
  }
});
test('news has an independent default-OFF production switch and validates shared model credentials', async () => {
  const defaults: Record<string, string> = { NODE_ENV: 'production' };
  validateCompanion(defaults, []);
  expect(defaults.CONTENT_PACK_AI_MODE).toBe('OFF');
  expect(new ContentPackProviders({ get: () => 'OFF' } as unknown as Env).enabled).toBe(false);
  const errors: string[] = [];
  validateCompanion(
    { NODE_ENV: 'production', COMPANION_MODE: 'OFF', CONTENT_PACK_AI_MODE: 'DASHSCOPE' },
    errors,
  );
  expect(errors).toContain('COMPANION_API_KEY: required for DASHSCOPE');
  await expect(
    new ContentPackProviders({ get: () => 'OFF' } as unknown as Env).news.draft(newsInput),
  ).rejects.toMatchObject({ code: 'UPSTREAM_UNAVAILABLE' });
});
