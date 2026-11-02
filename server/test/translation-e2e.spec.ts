import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { Providers } from '../src/infra/providers';
import { AzureTranslator } from '../src/infra/azure-translator';
import { AliyunTranslator } from '../src/infra/aliyun-translator';
import AliyunClient, { GetBatchTranslateResponse } from '@alicloud/alimt20181012';
import { Env } from '../src/config/env';
import { RedisStore } from '../src/infra/redis';
import { Prisma } from '../src/generated/prisma/client';
import { businessDate } from '../src/domain/site/settings';
import { htmlStructure } from '../src/domain/content/translation-html';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
describe('P1 translation tasks, protected writes, quotas and glossary', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    provider: Providers,
    originalConfig: Prisma.JsonValue;
  const ids: string[] = [],
    tasks: string[] = [],
    terms: string[] = [],
    categories: string[] = [];
  const run = randomUUID().replaceAll('-', '').slice(0, 10),
    username = 'translate_' + run,
    password = 'TranslationPassword123';
  const headers = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const config = async (patch: object) =>
    db.client.siteSetting.update({
      where: { key: 'i18n.config' },
      data: { value: { ...(originalConfig as Prisma.JsonObject), ...patch } },
    });
  const create = async (suffix: string, patch: object = {}) => {
    const result = await api
      .post('/api/admin/v1/articles')
      .set(headers)
      .set('Cookie', admin)
      .send({
        slug: 'translate-' + run + suffix,
        categoryCode: 'NEWS',
        title: { 'zh-CN': '行进乐团', en: 'Editorial title' },
        content: {
          'zh-CN': '<p><a href="https://example.test/?q=行进乐团" target="_blank">行进乐团</a></p>',
          en: '<p>Human review</p>',
        },
        summary: {},
        tags: [],
        pinned: false,
        seo: { title: {}, description: {} },
        ...patch,
      })
      .expect(201);
    ids.push(result.body.data.id);
    return result.body.data;
  };
  const submit = async (entityId: string, patch: object = {}) => {
    const r = await api
      .post('/api/admin/v1/translations/run')
      .set(headers)
      .set('Cookie', admin)
      .send({ entityType: 'ARTICLE', entityId, targetLocales: ['ja'], fields: ['title'], ...patch })
      .expect(200);
    tasks.push(r.body.data.id);
    return r.body.data.id as string;
  };
  const complete = async (id: string) => {
    const deadline = Date.now() + 10000;
    for (;;) {
      const r = await api
        .get('/api/admin/v1/translations/tasks/' + id)
        .set('Cookie', admin)
        .expect(200);
      if (['DONE', 'PARTIAL', 'FAILED'].includes(r.body.data.status)) return r.body.data;
      if (Date.now() > deadline) throw new Error('Translation did not complete');
      await new Promise((resolve) => setTimeout(resolve, 40));
    }
  };
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = username;
    process.env.ADMIN_BOOTSTRAP_PASSWORD = password;
    app = await createApp();
    db = app.get(Db);
    provider = app.get(Providers);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    originalConfig = (
      await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'i18n.config' } })
    ).value;
    await app.init();
    api = contractRequest(app);
    const r = await api
      .post('/api/admin/v1/auth/login')
      .set(headers)
      .send({ username, password, captchaTicket: 'dev-pass' })
      .expect(200);
    admin = r.headers['set-cookie'] as unknown as string[];
    await api
      .put('/api/admin/v1/auth/password')
      .set(headers)
      .set('Cookie', admin)
      .send({ oldPassword: password, newPassword: 'ChangedTranslationPassword456' })
      .expect(204);
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    if (db && originalConfig) await config({});
  });
  afterAll(async () => {
    if (db) {
      await db.client.translationTask.deleteMany({
        where: { OR: [{ id: { in: tasks } }, { entityId: { in: ids } }] },
      });
      await db.client.article.deleteMany({ where: { id: { in: ids } } });
      await db.client.articleCategory.deleteMany({ where: { code: { in: categories } } });
      await db.client.glossaryTerm.deleteMany({ where: { id: { in: terms } } });
    }
    await app?.close();
  });
  test('A1-17 durable queue fills missing ja/ko and preserves reviewed en, markup and glossary', async () => {
    const row = await create('-basic');
    const task = await complete(
      await submit(row.id, { targetLocales: ['en', 'ja', 'ko'], fields: ['title', 'content'] }),
    );
    expect(task.status).toBe('DONE');
    expect(task.result.en.status).toBe('SKIPPED');
    expect(task.result.ja.status).toBe('DONE');
    expect(task.result.ko.status).toBe('DONE');
    expect(task.result).not.toHaveProperty('_claim');
    const updated = await api
      .get('/api/admin/v1/articles/' + row.id)
      .set('Cookie', admin)
      .expect(200);
    expect(updated.body.data.title.en).toBe('Editorial title');
    expect(updated.body.data.content.en).toBe('<p>Human review</p>');
    expect(updated.body.data.title.ja).toBe('[ja] 行进乐团');
    expect(htmlStructure(updated.body.data.content.ja)).toBe(htmlStructure(row.content['zh-CN']));
    expect(updated.body.data.translationStatus.ja).toBe('MACHINE');
    await api
      .post('/api/admin/v1/translations/review')
      .set(headers)
      .set('Cookie', admin)
      .send({ entityType: 'ARTICLE', entityId: row.id, locale: 'ja', reviewed: true })
      .expect(204);
    const current = await db.client.article.findUniqueOrThrow({ where: { id: row.id } });
    await api
      .patch('/api/admin/v1/articles/' + row.id)
      .set(headers)
      .set('Cookie', admin)
      .send({ version: current.version, title: { 'zh-CN': '新版行进乐团' } })
      .expect(200);
    const protect = await complete(await submit(row.id));
    expect(protect.result.ja.status).toBe('SKIPPED');
    const overwrite = await complete(await submit(row.id, { overwrite: true }));
    expect(overwrite.result.ja.status).toBe('DONE');
    await api
      .get('/api/admin/v1/translations/overview?entityType=ARTICLE&locale=ja&status=MACHINE')
      .set('Cookie', admin)
      .expect(200)
      .expect((r) =>
        expect(r.body.data.items.some((i: { entityId: string }) => i.entityId === row.id)).toBe(
          true,
        ),
      );
  });
  test('max characters and atomic daily quota reject excess work before provider calls', async () => {
    const row = await create('-quota', { title: { 'zh-CN': '额度测试' } });
    const spy = jest.spyOn(provider.translate, 'translate');
    await config({ maxCharsPerTask: 1 });
    const rejected = await complete(await submit(row.id));
    expect(rejected.status).toBe('FAILED');
    expect(rejected.result.ja.reason).toBe('CHAR_LIMIT');
    expect(spy).not.toHaveBeenCalled();
    const counter = await db.client.sequence.findUnique({
      where: { name: 'translation-day:' + businessDate() },
    });
    await config({ dailyCharLimit: Number(counter?.value ?? 0) + 4 });
    const rows = await Promise.all([
      create('-quota-a', { title: { 'zh-CN': '额度测试' } }),
      create('-quota-b', { title: { 'zh-CN': '额度测试' } }),
      create('-quota-c', { title: { 'zh-CN': '额度测试' } }),
    ]);
    const results = await Promise.all(
      (await Promise.all(rows.map((r) => submit(r.id)))).map(complete),
    );
    expect(results.filter((r) => r.status === 'DONE')).toHaveLength(1);
    expect(
      results.filter((r) => r.status === 'FAILED' && r.result.ja.reason === 'CHAR_LIMIT'),
    ).toHaveLength(2);
    expect(spy).toHaveBeenCalledTimes(1);
  });
  test('provider failure retries three times and records partial success', async () => {
    const row = await create('-partial');
    const translate = provider.translate.translate.bind(provider.translate);
    const spy = jest.spyOn(provider.translate, 'translate').mockImplementation(async (input) => {
      if (input.to === 'ja') throw new Error('simulated outage');
      return translate(input);
    });
    const result = await complete(await submit(row.id, { targetLocales: ['ja', 'ko'] }));
    expect(result.status).toBe('PARTIAL');
    expect(result.result.ja.reason).toBe('PROVIDER_UNAVAILABLE');
    expect(result.result.ko.status).toBe('DONE');
    expect(spy.mock.calls.filter(([p]) => p.to === 'ja')).toHaveLength(4);
    expect(
      (await db.client.article.findUniqueOrThrow({ where: { id: row.id } })).title,
    ).toMatchObject({ ko: '[ko] 行进乐团' });
  });
  test('translation never overwrites a source edit made while provider is running', async () => {
    const row = await create('-concurrent');
    let enter!: () => void, release!: () => void;
    const entered = new Promise<void>((resolve) => {
        enter = resolve;
      }),
      gate = new Promise<void>((resolve) => {
        release = resolve;
      });
    const translate = provider.translate.translate.bind(provider.translate);
    jest.spyOn(provider.translate, 'translate').mockImplementation(async (input) => {
      enter();
      await gate;
      return translate(input);
    });
    const task = await submit(row.id);
    try {
      await entered;
      await api
        .patch('/api/admin/v1/articles/' + row.id)
        .set(headers)
        .set('Cookie', admin)
        .send({ version: row.version, title: { 'zh-CN': '正在编辑的新版本' } })
        .expect(200);
    } finally {
      release();
    }
    const result = await complete(task);
    expect(result.status).toBe('FAILED');
    expect(result.result.ja.reason).toBe('STALE_SOURCE');
    expect(
      (await db.client.article.findUniqueOrThrow({ where: { id: row.id } })).title,
    ).not.toHaveProperty('ja');
  });
  test('a provider cannot change HTML tags or links', async () => {
    const row = await create('-html');
    jest
      .spyOn(provider.translate, 'translate')
      .mockImplementation(async (input) =>
        input.texts.map((t) => t.replace('https://example.test/', 'https://evil.test/')),
      );
    const result = await complete(await submit(row.id, { fields: ['content'] }));
    expect(result.status).toBe('FAILED');
    expect(result.result.ja.reason).toBe('HTML_CHANGED');
    expect(
      (await db.client.article.findUniqueOrThrow({ where: { id: row.id } })).content,
    ).not.toHaveProperty('ja');
  });
  test('glossary CRUD participates in translation without changing attributes', async () => {
    const term = '行进乐团' + run;
    const created = await api
      .post('/api/admin/v1/glossary-terms')
      .set(headers)
      .set('Cookie', admin)
      .send({
        sourceLocale: 'zh-CN',
        term,
        translations: { ja: 'マーチングバンド' },
        enabled: true,
      })
      .expect(201);
    terms.push(created.body.data.id);
    await api
      .get('/api/admin/v1/glossary-terms?sourceLocale=zh-CN&enabled=true&q=' + term)
      .set('Cookie', admin)
      .expect(200)
      .expect((r) => expect(r.body.data.total).toBe(1));
    await api
      .patch('/api/admin/v1/glossary-terms/' + created.body.data.id)
      .set(headers)
      .set('Cookie', admin)
      .send({ translations: { ko: '마칭 밴드' }, note: 'test' })
      .expect(200);
    const row = await create('-glossary', { title: { 'zh-CN': term } });
    const result = await complete(await submit(row.id, { targetLocales: ['ja', 'ko'] }));
    expect(result.status).toBe('DONE');
    const article = await db.client.article.findUniqueOrThrow({ where: { id: row.id } });
    expect(article.title).toMatchObject({ ja: '[ja] マーチングバンド', ko: '[ko] 마칭 밴드' });
    await api
      .get('/api/admin/v1/glossary-terms/' + created.body.data.id)
      .set('Cookie', admin)
      .expect(200);
    await api
      .delete('/api/admin/v1/glossary-terms/' + created.body.data.id)
      .set(headers)
      .set('Cookie', admin)
      .expect(204);
  });
  test('dictionary metadata supports machine, reviewed and outdated states', async () => {
    const code = 'TX_' + run.toUpperCase();
    categories.push(code);
    await api
      .post('/api/admin/v1/article-categories')
      .set(headers)
      .set('Cookie', admin)
      .send({
        code,
        channel: 'NEWS',
        name: { 'zh-CN': '翻译分类' },
        customerServiceScene: 'GENERAL',
        showAutoReply: false,
        enabled: true,
      })
      .expect(201);
    const result = await complete(
      await submit(code, { entityType: 'ARTICLE_CATEGORY', fields: ['name'] }),
    );
    expect(result.status).toBe('DONE');
    await api
      .get('/api/admin/v1/article-categories/' + code)
      .set('Cookie', admin)
      .expect(200)
      .expect((r) => expect(r.body.data.translationStatus.ja).toBe('MACHINE'));
    await api
      .post('/api/admin/v1/translations/review')
      .set(headers)
      .set('Cookie', admin)
      .send({ entityType: 'ARTICLE_CATEGORY', entityId: code, locale: 'ja', reviewed: true })
      .expect(204);
    await api
      .get('/api/admin/v1/article-categories/' + code)
      .set('Cookie', admin)
      .expect(200)
      .expect((r) => expect(r.body.data.translationStatus.ja).toBe('REVIEWED'));
    await api
      .patch('/api/admin/v1/article-categories/' + code)
      .set(headers)
      .set('Cookie', admin)
      .send({ name: { 'zh-CN': '修改后的分类' } })
      .expect(200)
      .expect((r) => expect(r.body.data.translationStatus.ja).toBe('OUTDATED'));
    await api
      .get(
        '/api/admin/v1/translations/overview?entityType=ARTICLE_CATEGORY&locale=ja&status=OUTDATED',
      )
      .set('Cookie', admin)
      .expect(200)
      .expect((r) =>
        expect(r.body.data.items.some((i: { entityId: string }) => i.entityId === code)).toBe(true),
      );
  });
  test('auto publication creates durable tasks, only for enabled non-source locales', async () => {
    const row = await create('-auto');
    await config({ autoTranslateOnPublish: true });
    await api
      .post('/api/admin/v1/articles/' + row.id + '/publish')
      .set(headers)
      .set('Cookie', admin)
      .send({})
      .expect(200);
    const task = await db.client.translationTask.findFirstOrThrow({
      where: { entityType: 'ARTICLE', entityId: row.id },
    });
    tasks.push(task.id);
    const result = await complete(task.id);
    expect(result.status).toBe('DONE');
    expect(result.targetLocales).toContain('ja');
    expect(result.targetLocales).not.toContain('zh-CN');
    expect(result.targetLocales).not.toContain('ru');
  });
  test('page translation changes draft only and retains the published snapshot', async () => {
    const before = await db.client.page.findUniqueOrThrow({ where: { key: 'ABOUT_INTRO' } });
    try {
      await api
        .patch('/api/admin/v1/pages/ABOUT_INTRO')
        .set(headers)
        .set('Cookie', admin)
        .send({
          version: before.version,
          title: { 'zh-CN': '关于我们', ja: '' },
          content: { 'zh-CN': '<p>简介</p>', ja: '' },
        })
        .expect(200);
      await api
        .post('/api/admin/v1/pages/ABOUT_INTRO/publish')
        .set(headers)
        .set('Cookie', admin)
        .send({ requireReconsent: false })
        .expect(200);
      const result = await complete(
        await submit('ABOUT_INTRO', { entityType: 'PAGE', fields: ['title', 'content'] }),
      );
      expect(result.status).toBe('DONE');
      const draft = await api
        .get('/api/admin/v1/pages/ABOUT_INTRO')
        .set('Cookie', admin)
        .expect(200);
      expect(draft.body.data.title.ja).toBe('[ja] 关于我们');
      await api
        .get('/api/v1/pages/ABOUT_INTRO?lang=ja')
        .expect(200)
        .expect((r) => expect(r.body.data.locale).not.toBe('ja'));
      await api
        .post('/api/admin/v1/pages/ABOUT_INTRO/publish')
        .set(headers)
        .set('Cookie', admin)
        .send({ requireReconsent: false })
        .expect(200);
      await api
        .get('/api/v1/pages/ABOUT_INTRO?lang=ja')
        .expect(200)
        .expect((r) => expect(r.body.data.locale).toBe('ja'));
    } finally {
      await db.client.pageVersion.deleteMany({
        where: { pageKey: before.key, versionNo: { gt: before.currentVersion } },
      });
      await db.client.page.update({
        where: { key: before.key },
        data: {
          ...before,
          title: before.title!,
          content: before.content!,
          translationMeta: before.translationMeta ?? Prisma.DbNull,
        },
      });
    }
  });
  test('filling a missing summary never revokes protection of manual title and body', async () => {
    const row = await create('-mixed', { summary: { 'zh-CN': '中文摘要' } });
    const first = await complete(await submit(row.id, { targetLocales: ['en'], fields: [] }));
    expect(first.status).toBe('DONE');
    const current = await db.client.article.findUniqueOrThrow({ where: { id: row.id } });
    await api
      .patch('/api/admin/v1/articles/' + row.id)
      .set(headers)
      .set('Cookie', admin)
      .send({ version: current.version, title: { 'zh-CN': '新的中文标题' } })
      .expect(200);
    await complete(await submit(row.id, { targetLocales: ['en'], fields: [] }));
    const updated = await api
      .get('/api/admin/v1/articles/' + row.id)
      .set('Cookie', admin)
      .expect(200);
    expect(updated.body.data.title.en).toBe('Editorial title');
    expect(updated.body.data.content.en).toBe('<p>Human review</p>');
    expect(updated.body.data.translationMeta.en.fields.title.reviewed).toBe(true);
    expect(updated.body.data.translationStatus.en).toBe('OUTDATED');
  });
  test('refreshing one machine field retains another field’s outdated status', async () => {
    const row = await create('-partial-stale');
    await complete(await submit(row.id, { fields: ['title', 'content'] }));
    const current = await db.client.article.findUniqueOrThrow({ where: { id: row.id } });
    await api
      .patch('/api/admin/v1/articles/' + row.id)
      .set(headers)
      .set('Cookie', admin)
      .send({
        version: current.version,
        title: { 'zh-CN': '新标题' },
        content: { 'zh-CN': '<p>新正文</p>' },
      })
      .expect(200);
    await complete(await submit(row.id));
    const updated = await api
      .get('/api/admin/v1/articles/' + row.id)
      .set('Cookie', admin)
      .expect(200);
    expect(updated.body.data.translationMeta.ja.fields.title.outdated).toBe(false);
    expect(updated.body.data.translationMeta.ja.fields.content.outdated).toBe(true);
    expect(updated.body.data.translationStatus.ja).toBe('OUTDATED');
  });
  test('recovery reuses the durable plan and quota reservation after infrastructure failure', async () => {
    const row = await create('-recovery', { title: { 'zh-CN': '额度测试' } });
    const counter = await db.client.sequence.findUnique({
        where: { name: 'translation-day:' + businessDate() },
      }),
      before = Number(counter?.value ?? 0);
    await config({ maxCharsPerTask: 4, dailyCharLimit: before + 4 });
    jest
      .spyOn(db.client.glossaryTerm, 'findMany')
      .mockRejectedValueOnce(new Error('Temporary database failure after reservation'));
    const providerSpy = jest.spyOn(provider.translate, 'translate');
    const result = await complete(await submit(row.id));
    expect(result.status).toBe('DONE');
    expect(result.charCount).toBe(4);
    expect(result.result).not.toHaveProperty('_plan');
    expect(providerSpy).toHaveBeenCalledTimes(1);
    expect(
      Number(
        (
          await db.client.sequence.findUniqueOrThrow({
            where: { name: 'translation-day:' + businessDate() },
          })
        ).value,
      ),
    ).toBe(before + 4);
  });
  test('lost write-commit acknowledgment reports durable success and does not translate twice', async () => {
    const row = await create('-ack');
    const translate = provider.translate.translate.bind(provider.translate),
      transaction = db.client.$transaction.bind(db.client);
    const spy = jest
      .spyOn(provider.translate, 'translate')
      .mockImplementationOnce(async (input) => {
        const output = await translate(input);
        jest.spyOn(db.client, '$transaction').mockImplementationOnce(async (...args) => {
          await Reflect.apply(transaction, db.client, args);
          throw new Error('Simulated commit acknowledgment loss');
        });
        return output;
      });
    const result = await complete(await submit(row.id));
    expect(result.status).toBe('DONE');
    expect(result.result.ja.status).toBe('DONE');
    expect(spy).toHaveBeenCalledTimes(1);
    expect(
      (await db.client.article.findUniqueOrThrow({ where: { id: row.id } })).title,
    ).toMatchObject({ ja: '[ja] 行进乐团' });
    expect(
      await db.client.auditLog.count({
        where: { action: 'translation.write', resourceId: row.id },
      }),
    ).toBe(1);
  });
  test('Azure adapter runs through the durable workflow and does not retry permanent quota failures', async () => {
    const row = await create('-azure');
    const azure = new AzureTranslator({
      get: (key: string) =>
        (
          ({
            TRANSLATE_ENDPOINT: 'https://api.cognitive.microsofttranslator.com',
            TRANSLATE_API_KEY: 'fixture-key',
          }) as Record<string, string>
        )[key] ?? '',
    } as Env);
    const nativeFetch = global.fetch;
    let calls = 0,
      exhausted = false;
    jest.spyOn(global, 'fetch').mockImplementation(async (url, options) => {
      if (!String(url).startsWith('https://api.cognitive.microsofttranslator.com/translate'))
        return nativeFetch(url, options);
      calls++;
      if (exhausted) return new Response('', { status: 403 });
      return Response.json(
        (JSON.parse(options!.body as string) as { Text: string }[]).map((item) => ({
          translations: [{ to: 'ja', text: item.Text.replaceAll('行进乐团', 'translated band') }],
        })),
      );
    });
    jest
      .spyOn(provider.translate, 'translate')
      .mockImplementation((input) => azure.translate(input));
    expect((await complete(await submit(row.id))).status).toBe('DONE');
    const translated = await db.client.article.findUniqueOrThrow({ where: { id: row.id } });
    expect(translated.title).toMatchObject({ ja: 'translated band', en: 'Editorial title' });
    exhausted = true;
    calls = 0;
    const failed = await complete(await submit(row.id, { overwrite: true }));
    expect(failed.status).toBe('FAILED');
    expect(failed.result.ja.reason).toBe('AZURE_HTTP_403');
    expect(calls).toBe(1);
    expect((await db.client.article.findUniqueOrThrow({ where: { id: row.id } })).title).toEqual(
      translated.title,
    );
  });
  test('Alibaba adapter writes reviewable translations through the queue and preserves content on account failure', async () => {
    const row = await create('-aliyun');
    const aliyun = new AliyunTranslator({ get: (_key: string) => 'fixture-key' } as Env);
    const sdk = jest
      .spyOn(AliyunClient.prototype, 'getBatchTranslateWithOptions')
      .mockImplementation(
        async (request) =>
          new GetBatchTranslateResponse({
            body: {
              code: 200,
              translatedList: Object.entries(
                JSON.parse(request.sourceText!) as Record<string, string>,
              ).map(([index, text]) => ({
                index,
                code: '200',
                translated: text.replaceAll('行进乐团', 'translated band'),
              })),
            },
          }),
      );
    jest
      .spyOn(provider.translate, 'translate')
      .mockImplementation((input) => aliyun.translate(input));
    const result = await complete(
      await submit(row.id, { targetLocales: ['en', 'ja'], fields: ['title', 'content'] }),
    );
    expect(result.status).toBe('DONE');
    expect(result.result.en.status).toBe('SKIPPED');
    const translated = await db.client.article.findUniqueOrThrow({ where: { id: row.id } });
    expect(translated.title).toMatchObject({ ja: 'translated band', en: 'Editorial title' });
    expect(htmlStructure((translated.content as Record<string, string>).ja)).toBe(
      htmlStructure(row.content['zh-CN']),
    );
    const view = await api
      .get('/api/admin/v1/articles/' + row.id)
      .set('Cookie', admin)
      .expect(200);
    expect(view.body.data.translationStatus.ja).toBe('MACHINE');
    sdk.mockClear();
    sdk.mockRejectedValue({
      code: 'System.AccountNotActivatedOrInArrears',
      message: 'private service details',
    });
    const failed = await complete(await submit(row.id, { overwrite: true }));
    expect(failed.status).toBe('FAILED');
    expect(failed.result.ja.reason).toBe('ALIYUN_ACCOUNT');
    expect(sdk).toHaveBeenCalledTimes(1);
    expect((await db.client.article.findUniqueOrThrow({ where: { id: row.id } })).title).toEqual(
      translated.title,
    );
  });
  test('task scope rejects unknown locales/fields and requires admin access', async () => {
    const row = await create('-validation');
    for (const patch of [{ targetLocales: ['xx'] }, { fields: ['slug'] }, { entityType: 'USER' }])
      await api
        .post('/api/admin/v1/translations/run')
        .set(headers)
        .set('Cookie', admin)
        .send({ entityType: 'ARTICLE', entityId: row.id, targetLocales: ['ja'], ...patch })
        .expect(400);
    await api.get('/api/admin/v1/translations/tasks/unknown').expect(401);
    await api.get('/api/admin/v1/translations/tasks/unknown').set('Cookie', admin).expect(404);
  });
});
