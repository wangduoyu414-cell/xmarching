import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { RedisStore } from '../src/infra/redis';
import { Jobs } from '../src/jobs/jobs';
import { Search } from '../src/domain/search/search';
import { ExchangeRates } from '../src/domain/site/fx';
import { Prisma, Locale, Currency, Country, SiteSetting } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';
import { seed } from '../prisma/seed';
import { DEFAULT_SETTINGS } from '../prisma/seed/defaults';
import { HomeHeroSettingDto } from '../src/domain/site/home-hero.dto';
describe('P1 settings and dictionaries', () => {
  let app: INestApplication,
    db: Db,
    api: ReturnType<typeof contractRequest>,
    admin: string[],
    adminId: string;
  let originals: SiteSetting[], locales: Locale[], currencies: Currency[], country: Country;
  const username = 'settings_' + randomUUID().slice(0, 8),
    password = 'SettingsPassword123';
  const eventId = ulid(),
    seasonId = ulid(),
    pageVersionId = ulid();
  const headers = { Origin: 'http://localhost:3002', 'X-Requested-With': 'xmarching-admin' };
  const get = (p: string) => api.get('/api/admin/v1/' + p).set('Cookie', admin);
  const put = (p: string, body: object) =>
    api
      .put('/api/admin/v1/' + p)
      .set(headers)
      .set('Cookie', admin)
      .send(body);
  const patch = (p: string, body: object) =>
    api
      .patch('/api/admin/v1/' + p)
      .set(headers)
      .set('Cookie', admin)
      .send(body);
  const post = (p: string, body: object) =>
    api
      .post('/api/admin/v1/' + p)
      .set(headers)
      .set('Cookie', admin)
      .send(body);
  const del = (p: string) =>
    api
      .delete('/api/admin/v1/' + p)
      .set(headers)
      .set('Cookie', admin);
  const setting = async (key: string, value: unknown) => {
    const r = await get('settings/' + key).expect(200);
    return put('settings/' + key, { version: r.body.data.version, value });
  };
  beforeAll(async () => {
    process.env.ADMIN_BOOTSTRAP_USERNAME = username;
    process.env.ADMIN_BOOTSTRAP_PASSWORD = password;
    app = await createApp();
    db = app.get(Db);
    await app.get(RedisStore).client.flushdb();
    await seed(db.client);
    originals = await db.client.siteSetting.findMany();
    locales = await db.client.locale.findMany();
    currencies = await db.client.currency.findMany();
    country = await db.client.country.findUniqueOrThrow({ where: { code: 'CN' } });
    await app.init();
    api = contractRequest(app);
    const r = await api
      .post('/api/admin/v1/auth/login')
      .set(headers)
      .send({ username, password, captchaTicket: 'dev-pass' })
      .expect(200);
    admin = r.headers['set-cookie'] as unknown as string[];
    adminId = r.body.data.admin.id;
    await put('auth/password', {
      oldPassword: password,
      newPassword: 'SettingsChangedPassword456',
    }).expect(204);
    await app.get(ExchangeRates).refresh(false);
  });
  afterAll(async () => {
    jest.restoreAllMocks();
    if (app) await app.close();
    if (db) {
      await db.client.$connect();
      for (const row of originals ?? [])
        await db.client.siteSetting.update({
          where: { key: row.key },
          data: {
            value: row.value as Prisma.InputJsonValue,
            version: row.version,
            updatedBy: row.updatedBy,
          },
        });
      for (const { code, createdAt: _c, updatedAt: _u, ...data } of locales ?? [])
        await db.client.locale.update({
          where: { code },
          data: { ...data, fallbackChain: data.fallbackChain as Prisma.InputJsonValue },
        });
      for (const { code, createdAt: _c, updatedAt: _u, ...data } of currencies ?? [])
        await db.client.currency.update({
          where: { code },
          data: {
            ...data,
            name: data.name as Prisma.InputJsonValue,
            translationMeta: (data.translationMeta as Prisma.InputJsonValue) ?? Prisma.DbNull,
          },
        });
      if (country)
        await db.client.country.update({
          where: { code: 'CN' },
          data: {
            name: country.name as Prisma.InputJsonValue,
            sort: country.sort,
            lat: country.lat,
            lng: country.lng,
            translationMeta: (country.translationMeta as Prisma.InputJsonValue) ?? Prisma.DbNull,
          },
        });
      await db.client.event.deleteMany({ where: { id: eventId } });
      await db.client.season.deleteMany({ where: { id: seasonId } });
      await db.client.pageVersion.deleteMany({ where: { id: pageVersionId } });
      await db.client.locale.deleteMany({ where: { code: 'zz' } });
      await db.client.currency.deleteMany({ where: { code: 'ZZZ' } });
      await db.client.exchangeRateSnapshot.deleteMany({ where: { createdBy: adminId } });
      await db.client.$disconnect();
    }
  });
  it('round trips all typed settings and enforces versions and nested structures', async () => {
    await api.get('/api/admin/v1/settings').expect(401);
    const all = await get('settings').expect(200);
    expect(all.body.data).toHaveLength(Object.keys(DEFAULT_SETTINGS).length);
    for (const row of all.body.data) {
      const saved = await put('settings/' + row.key, {
        version: row.version,
        value: row.value,
      }).expect(200);
      expect(saved.body.data.version).toBe(row.version + 1);
      expect(saved.body.data.value).toEqual(row.value);
    }
    const basic = await get('settings/site.basic').expect(200);
    await put('settings/site.basic', {
      version: basic.body.data.version - 1,
      value: basic.body.data.value,
    }).expect(409);
    await put('settings/unknown', { version: 0, value: {} }).expect(404);
    await setting('features', {
      ...(originals.find((x) => x.key === 'features')!.value as object),
      onlinePayment: 'yes',
    }).then((r) => expect(r.status).toBe(400));
    await setting('site.basic', { name: { 'zh-CN': 'X' }, faviconFileId: null }).then((r) =>
      expect(r.status).toBe(400),
    );
    await setting('site.basic', { name: { xx: 'X' }, logoFileId: null, faviconFileId: null }).then(
      (r) => expect(r.status).toBe(400),
    );
    const policy = originals.find((x) => x.key === 'auth.policy')!.value as object;
    expect((await setting('auth.policy', { ...policy, passwordMinLength: 33 })).status).toBe(400);
    expect(
      (
        await setting('retention.config', {
          ...(originals.find((x) => x.key === 'retention.config')!.value as object),
          notificationDays: 2147483647,
        })
      ).status,
    ).toBe(400);
    expect((await setting('vote.config', { anomaly: [] })).status).toBe(400);
    const upload = structuredClone(
      originals.find((x) => x.key === 'upload.limits')!.value,
    ) as Record<string, { bucket: string }>;
    expect((await setting('upload.limits', { ...upload, AVATAR: [] })).status).toBe(400);
    upload.REGISTRATION_ATTACHMENT.bucket = 'PUBLIC';
    await setting('upload.limits', upload).then((r) => expect(r.status).toBe(400));
    await setting('vote.config', {
      anomaly: {
        ipDailyVotes: 1,
        ipDistinctUsers: 2,
        deviceDistinctUsers: 3,
        newAccountHours: 4,
        extra: true,
      },
    }).then((r) => expect(r.status).toBe(400));
  });
  it('publishes calibrated home imagery only after a valid versioned save', async () => {
    const id = ulid();
    const value = structuredClone(DEFAULT_SETTINGS.homeHero) as unknown as HomeHeroSettingDto;
    expect((await api.get('/api/v1/home').expect(200)).body.data.hero).toBeNull();
    await db.client.file.create({
      data: {
        id,
        objectKey: 'test/home-hero/' + id,
        originalName: 'hero.png',
        purpose: 'CONTENT_IMAGE',
        ownerType: 'ADMIN',
        ownerId: adminId,
        bucket: 'PUBLIC',
        status: 'READY',
        mime: 'image/png',
        size: 123,
        width: 800,
        height: 500,
      },
    });
    Object.assign(value, {
      imageFileId: id,
      width: 800,
      height: 500,
      performers: [{ x: 400, y: 250, section: 'd' }],
      caption: { 'zh-CN': '联调主图', en: 'Test hero' },
    });
    try {
      const saved = await setting('homeHero', value);
      expect(saved.status).toBe(200);
      expect(saved.body.data.imageUrls[id]).toBeTruthy();
      const published = (await api.get('/api/v1/home?lang=en').expect(200)).body.data.hero;
      expect(published).toMatchObject({
        image: { id, width: 800, height: 500 },
        width: 800,
        height: 500,
        performers: value.performers,
        caption: 'Test hero',
      });
      expect(published.imageFileId).toBeUndefined();
      await put('settings/homeHero', { version: saved.body.data.version - 1, value }).expect(409);
      for (const invalid of [
        { ...value, performers: [{ x: 801, y: 250, section: 'd' }] },
        {
          ...value,
          lenses: { ...value.lenses, guard: { x: 10, y: 10, scale: 2, markX: 0, markY: 501 } },
        },
        { ...value, width: 799 },
        { ...value, lenses: {} },
      ])
        expect((await setting('homeHero', invalid)).status).toBe(400);
      await db.client.file.update({ where: { id }, data: { bucket: 'PRIVATE' } });
      expect((await setting('homeHero', value)).status).toBe(400);
      expect((await api.get('/api/v1/home?lang=en').expect(200)).body.data.hero).toBeNull();
      await db.client.file.update({ where: { id }, data: { bucket: 'PUBLIC' } });
      expect((await setting('homeHero', { ...value, imageFileId: null })).status).toBe(200);
      expect((await api.get('/api/v1/home?lang=en').expect(200)).body.data.hero).toBeNull();
    } finally {
      await setting('homeHero', DEFAULT_SETTINGS.homeHero);
      await db.client.file.deleteMany({ where: { id } });
    }
  });
  it('invalidates the site response and sanitizes payment rich text before saving', async () => {
    await api.get('/api/v1/site?lang=en').expect(200);
    const value = {
      name: { 'zh-CN': '设置测试', en: 'Updated settings' },
      logoFileId: null,
      faviconFileId: null,
    };
    const saved = await setting('site.basic', value);
    expect(saved.status).toBe(200);
    const site = await api.get('/api/v1/site?lang=en').expect(200);
    expect(site.body.data.name).toBe('Updated settings');
    const registration = originals.find((x) => x.key === 'registration.config')!.value as object;
    const rich = await setting('registration.config', {
      ...registration,
      paymentInstructions: { 'zh-CN': '<p>Bank</p><script>alert(1)</script>' },
    });
    expect(rich.status).toBe(200);
    expect(rich.body.data.value.paymentInstructions['zh-CN']).toBe('<p>Bank</p>');
    const audit = await db.client.auditLog.findFirst({
      where: { adminId, resourceId: 'site.basic', action: 'setting.update' },
    });
    expect(audit).not.toBeNull();
  });
  it('publishes ordered social profiles with bounded placements and only the right public media', async () => {
    const socialWrite = async (value: unknown) => {
      const now = (await get('settings/site.social')).body.data.version;
      return put('settings/site.social', { value, version: now, socialFormat: 2 });
    };
    const publicSocial = () =>
      api.get('/api/v1/site').set('X-XMarching-Social-View', 'placements').expect(200);
    const ids = [ulid(), ulid(), ulid()];
    const base = {
      ownerType: 'ADMIN' as const,
      ownerId: adminId,
      mime: 'image/png',
      size: 123,
      status: 'READY' as const,
    };
    await db.client.file.createMany({
      data: ids.map((id, i) => ({
        ...base,
        id,
        objectKey: 'test/social/' + id,
        originalName: 'logo.png',
        bucket: i === 2 ? 'PRIVATE' : 'PUBLIC',
        purpose: i === 0 ? 'CONTENT_IMAGE' : 'QR_CODE',
      })),
    });
    const legacy = { platform: 'WECHAT_OFFICIAL', accountName: '联盟', enabled: true };
    const profiles = [
      {
        platform: 'CUSTOM',
        id: 'partner',
        label: '社区',
        url: 'https://example.test/community',
        iconFileId: ids[0],
        qrFileId: ids[1],
        enabled: true,
        placements: ['ABOUT', 'DETAIL'],
      },
      legacy,
      {
        platform: 'WECHAT_OFFICIAL',
        id: 'alternate',
        accountName: 'Second channel',
        placements: ['QUICK'],
        enabled: true,
      },
      { platform: 'YOUTUBE', id: 'hidden', enabled: false, placements: [] },
    ];
    try {
      expect((await socialWrite(profiles)).status).toBe(200);
      const published = (await publicSocial()).body.data.social;
      const compatible = (await api.get('/api/v1/site').expect(200)).body.data.social;
      expect(compatible.map((s: { id: string }) => s.id)).toEqual(['WECHAT_OFFICIAL']);
      const stored = (await get('settings/site.social')).body.data;
      expect(Object.keys(stored.imageUrls).sort()).toEqual(ids.slice(0, 2).sort());
      await put('settings/site.social', { version: stored.version, value: [legacy] }).expect(409);
      expect(published.map((s: { id: string }) => s.id)).toEqual([
        'partner',
        'WECHAT_OFFICIAL',
        'alternate',
      ]);
      expect(published[0]).toMatchObject({
        placements: ['ABOUT', 'DETAIL'],
        icon: { id: ids[0] },
        qr: { id: ids[1] },
      });
      expect(published[1]).toMatchObject({
        placements: ['QUICK', 'FOOTER', 'ABOUT', 'DETAIL'],
        accountName: '联盟',
      });
      for (const invalid of [
        [legacy, legacy],
        [{ ...legacy, url: 'javascript:alert(1)' }],
        [{ ...legacy, placements: [] }],
        [{ ...legacy, placements: ['QUICK', 'QUICK'] }],
        [{ ...legacy, qrFileId: ids[2] }],
        [{ ...legacy, iconFileId: ids[1] }],
        [{ ...legacy, platform: 'CUSTOM' }],
      ])
        expect((await socialWrite(invalid)).status).toBeGreaterThanOrEqual(400);
      const version = (await get('settings/site.social')).body.data.version;
      await put('settings/site.social', { version: version - 1, value: [] }).expect(409);
      expect((await publicSocial()).body.data.social).toEqual(published);
      expect((await socialWrite([])).status).toBe(200);
      expect((await publicSocial()).body.data.social).toEqual([]);
    } finally {
      await db.client.file.deleteMany({ where: { id: { in: ids } } });
    }
  });
  it('keeps exactly one default locale and mirrors default changes through either entry point', async () => {
    await patch('locales/zh-CN', { enabled: false }).expect(422);
    await patch('locales/en', { isDefault: true }).expect(200);
    expect((await get('settings/i18n.config')).body.data.value.defaultLocale).toBe('en');
    expect(await db.client.locale.count({ where: { isDefault: true } })).toBe(1);
    const i18n = (await get('settings/i18n.config')).body.data.value;
    expect((await setting('i18n.config', { ...i18n, defaultLocale: 'zh-CN' })).status).toBe(200);
    const site = await api.get('/api/v1/site').expect(200);
    expect(site.body.data.defaultLocale).toBe('zh-CN');
    await patch('locales/en', { enabled: false }).expect(400);
    await patch('locales/ja', { fallbackChain: ['unknown'] }).expect(400);
    await patch('locales/ja', { code: 'jp' }).expect(400);
  });
  it('builds and removes a newly enabled language search index with real Meilisearch', async () => {
    const search = app.get(Search),
      request = jest.spyOn(search, 'requestRebuild');
    await patch('locales/it', { enabled: true }).expect(200);
    expect(request).toHaveBeenCalled();
    await search.rebuild();
    const settings = await search.client.index(search.prefix + 'it').getSettings();
    expect(settings.localizedAttributes?.[0].locales).toEqual(['ita']);
    await patch('locales/it', { enabled: false }).expect(200);
    await search.rebuild();
    await expect(search.client.getIndex(search.prefix + 'it')).rejects.toThrow();
    await del('locales/it').expect(422); // Seeded translations still refer to Italian.
  });
  it('supports unused dictionary creation/deletion, protects money defaults and preserves localized names', async () => {
    await post('locales', {
      code: 'en-ABCD',
      nativeName: 'Bad',
      englishName: 'Bad',
      enabled: true,
      isDefault: false,
      fallbackChain: ['en'],
      defaultCurrency: 'CNY',
      direction: 'LTR',
    }).expect(400);
    await post('locales', {
      code: 'zz',
      nativeName: 'Test',
      englishName: 'Test',
      enabled: false,
      isDefault: false,
      fallbackChain: ['en'],
      defaultCurrency: 'CNY',
      direction: 'LTR',
    }).expect(201);
    await del('locales/zz').expect(204);
    await post('currencies', {
      code: 'ZZZ',
      symbol: 'Z',
      name: { 'zh-CN': '测试', en: 'Test' },
      exponent: 2,
      roundingUnit: 1,
      enabled: false,
    }).expect(201);
    await patch('currencies/ZZZ', { enabled: true }).expect(200);
    expect(
      (await api.get('/api/v1/exchange-rates').expect(200)).body.data.rates.ZZZ,
    ).toBeUndefined();
    await patch('currencies/ZZZ', { enabled: false }).expect(200);
    await del('currencies/ZZZ').expect(204);
    await patch('currencies/CNY', { enabled: false }).expect(422);
    await patch('currencies/CNY', { exponent: 0 }).expect(422);
    await patch('currencies/USD', { enabled: false }).expect(400);
    const cn = await patch('countries/CN', {
      name: { en: 'China configuration test' },
      lat: 35.125,
      lng: 104.25,
    }).expect(200);
    expect(cn.body.data.lat).toBe(35.125);
    expect(cn.body.data.name['zh-CN']).toBe((country.name as Record<string, string>)['zh-CN']);
    await put('countries/sort', { items: [{ id: 'CN', sort: -1 }] }).expect(204);
    const list = await get('countries?enabled=true&sort=sort&pageSize=100').expect(200);
    expect(list.body.data.items[0].code).toBe('CN');
    await get('currencies?enabled=true').expect(200);
    await get('locales?enabled=false').expect(200);
  });
  it('protects canonical default membership codes and historical / nested dictionary references', async () => {
    const cfg = originals.find((x) => x.key === 'membership.config')!.value as {
      defaultLevelCode: string;
    };
    const saved = await setting('membership.config', {
      ...cfg,
      defaultLevelCode: cfg.defaultLevelCode.toLowerCase(),
    });
    expect(saved.status).toBe(200);
    expect(saved.body.data.value.defaultLevelCode).toBe(cfg.defaultLevelCode);
    const level = await db.client.membershipLevel.findUniqueOrThrow({
      where: { code: cfg.defaultLevelCode },
    });
    await patch('membership-levels/' + level.id, {
      version: level.version,
      code: 'RENAMED_DEFAULT',
    }).expect(400);
    await patch('membership-levels/' + level.id, { version: level.version, enabled: false }).expect(
      400,
    );
    await post('locales', {
      code: 'zz',
      nativeName: 'Test',
      englishName: 'Test',
      enabled: false,
      isDefault: false,
      fallbackChain: ['en'],
      defaultCurrency: 'CNY',
      direction: 'LTR',
    }).expect(201);
    const page = await db.client.page.findFirstOrThrow();
    await db.client.pageVersion.create({
      data: {
        id: pageVersionId,
        pageKey: page.key,
        versionNo: 999999,
        title: { zz: 'Historical title' },
        content: { zz: 'Historical content' },
        requireReconsent: false,
        publishedAt: new Date(),
        publishedBy: adminId,
      },
    });
    await del('locales/zz').expect(422);
    await db.client.pageVersion.delete({ where: { id: pageVersionId } });
    await del('locales/zz').expect(204);
    await post('currencies', {
      code: 'ZZZ',
      symbol: 'Z',
      name: { 'zh-CN': '测试', en: 'Test' },
      exponent: 2,
      roundingUnit: 1,
      enabled: false,
    }).expect(201);
    const unusedYear = (await db.client.season.aggregate({ _max: { year: true } }))._max.year! + 1;
    await db.client.season.create({
      data: {
        id: seasonId,
        year: unusedYear,
        name: { 'zh-CN': '测试赛季' },
        isCurrent: false,
        notice: {},
        scheduleNote: {},
        status: 'DRAFT',
      },
    });
    await db.client.event.create({
      data: {
        id: eventId,
        seasonId,
        slug: 'settings-' + eventId,
        name: { 'zh-CN': '测试赛事' },
        summary: {},
        description: {},
        startAt: new Date(),
        endAt: new Date(Date.now() + 86400000),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: {},
        venue: {},
        divisions: [
          {
            code: 'OPEN',
            name: { 'zh-CN': '公开组' },
            priceBase: 100,
            priceOverrides: { ZZZ: 200 },
          },
        ],
        priceOverrides: {},
        allowInvitationLetter: false,
        notes: {},
        featured: false,
        status: 'DRAFT',
        seo: {},
      },
    });
    await del('currencies/ZZZ').expect(422);
    await db.client.event.delete({ where: { id: eventId } });
    await db.client.season.delete({ where: { id: seasonId } });
    await del('currencies/ZZZ').expect(204);
  });
  it('reschedules FX on configuration writes and uses the manual snapshot when locked', async () => {
    const rates = Object.fromEntries(
      (await db.client.currency.findMany({ where: { enabled: true, code: { not: 'CNY' } } })).map(
        (c) => [c.code, '1'],
      ),
    );
    const manual = await post('fx/manual', { rates }).expect(201);
    await patch('currencies/THB', { enabled: true }).expect(200);
    expect(
      (await setting('fx.config', { refreshMinutes: 7, staleAfterCycles: 2, locked: true })).status,
    ).toBe(400);
    await patch('currencies/THB', { enabled: false }).expect(200);
    const schedule = jest.spyOn(app.get(Jobs), 'schedule');
    expect(
      (await setting('fx.config', { refreshMinutes: 7, staleAfterCycles: 2, locked: true })).status,
    ).toBe(200);
    expect(schedule).toHaveBeenCalledWith('fx.refresh', 420000);
    expect((await get('fx/current').expect(200)).body.data.snapshotId).toBe(manual.body.data.id);
    expect(
      (await setting('fx.config', { refreshMinutes: 10, staleAfterCycles: 3, locked: false }))
        .status,
    ).toBe(200);
  });
});
