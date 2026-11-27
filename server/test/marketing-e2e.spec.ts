import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { seed } from '../prisma/seed';
import { Editorial } from '../src/domain/marketing/editorial';
import { Sources, acquisitionCode } from '../src/domain/marketing/sources';
import { SourceReports } from '../src/domain/marketing/report';
import { sha256 } from '../src/common/crypto';

describe('Published editorial links and first-party sources', () => {
  let app: INestApplication, db: Db, eventId: string, adminId: string;
  const article = ulid(),
    orderId = ulid(),
    code = 'qa-' + ulid().toLowerCase(),
    slug = 'qa-editorial-' + article;
  const actor = () => ({ adminId, ip: '127.0.0.1', ua: 'marketing integration' });
  const seasonId = ulid();
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    await seed(db.client);
    await app.init();
    const name = { 'zh-CN': '测试赛季' };
    await db.client.season.create({
      data: {
        id: seasonId,
        year: 2099,
        name,
        notice: {},
        scheduleNote: {},
        isCurrent: false,
        status: 'PUBLISHED',
      },
    });
    eventId = ulid();
    await db.client.event.create({
      data: {
        id: eventId,
        slug: 'qa-event-' + eventId.toLowerCase(),
        seasonId,
        name,
        summary: {},
        description: {},
        startAt: new Date(),
        endAt: new Date(),
        timezone: 'Asia/Shanghai',
        country: 'CN',
        city: {},
        venue: {},
        divisions: [],
        priceOverrides: {},
        allowInvitationLetter: false,
        notes: {},
        featured: false,
        status: 'PUBLISHED',
        seo: {},
        publishedAt: new Date(),
      },
    });
    adminId = (
      await db.client.admin.findUniqueOrThrow({
        where: { username: process.env.ADMIN_BOOTSTRAP_USERNAME! },
      })
    ).id;
    const cat = await db.client.articleCategory.findFirstOrThrow({ where: { channel: 'NEWS' } });
    await db.client.article.create({
      data: {
        id: article,
        slug,
        categoryCode: cat.code,
        title: { 'zh-CN': '来源测试' },
        summary: {},
        content: {},
        tags: [],
        pinned: false,
        seo: {},
        status: 'PUBLISHED',
        publishedAt: new Date(),
      },
    });
  });
  afterAll(async () => {
    if (db) {
      await db.client.order.deleteMany({ where: { id: orderId } });
      await db.client.marketingVisit.deleteMany({ where: { code } });
      await db.client.marketingSignal.deleteMany({ where: { code } });
      await db.client.marketingSource.deleteMany({ where: { code } });
      await db.client.editorialRelation.deleteMany({ where: { targetId: article } });
      await db.client.article.deleteMany({ where: { id: article } });
      if (eventId) await db.client.event.deleteMany({ where: { id: eventId } });
      await db.client.season.deleteMany({ where: { id: seasonId } });
    }
    if (app) await app.close();
  });
  it('checks named links in both directions, rejects duplicate edits and removes unpublished material', async () => {
    const edit = app.get(Editorial),
      input = {
        ownerType: 'EVENT' as const,
        ownerId: eventId,
        targetType: 'ARTICLE' as const,
        targetId: article,
        evidence: 'isolated test only',
        enabled: true,
        sort: 0,
      };
    const saved = await edit.save(input, actor(), 'zh-CN');
    await expect(edit.save(input, actor(), 'zh-CN')).rejects.toMatchObject({
      code: 'VERSION_CONFLICT',
    });
    expect(await edit.publicLinks('EVENT', eventId, 'zh-CN')).toContainEqual({
      id: article,
      type: 'ARTICLE',
      title: '来源测试',
      path: '/learning/' + slug,
    });
    const reverse = await request(app.getHttpServer())
      .get('/api/v1/editorial-links/ARTICLE/' + article)
      .expect(200);
    expect(reverse.headers['cache-control']).toContain('no-store');
    expect(reverse.body.data.map((r: { id: string }) => r.id)).toEqual([eventId]);
    await edit.save({ enabled: false, version: saved.version }, actor(), 'zh-CN', saved.id);
    await expect(
      edit.save({ enabled: true, version: saved.version }, actor(), 'zh-CN', saved.id),
    ).rejects.toMatchObject({ code: 'VERSION_CONFLICT' });
    expect(await edit.publicLinks('ARTICLE', article, 'zh-CN')).toEqual([]);
    await edit.save({ enabled: true, version: saved.version + 1 }, actor(), 'zh-CN', saved.id);
    await db.client.article.update({
      where: { id: article },
      data: { publishedAt: new Date(Date.now() + 3600000) },
    });
    expect((await edit.publicLinks('EVENT', eventId, 'zh-CN')).some((r) => r.id === article)).toBe(
      false,
    );
    await db.client.article.update({ where: { id: article }, data: { publishedAt: new Date() } });
    await request(app.getHttpServer()).get('/api/admin/v1/editorial-relations').expect(401);
  });
  it('attributes valid inbound visits once and groups receipts/refunds on their effective dates', async () => {
    const sources = app.get(Sources);
    await sources.save(
      {
        code,
        name: 'QA link',
        channel: 'test',
        targetType: 'ARTICLE',
        targetId: article,
        enabled: true,
      },
      actor(),
      'zh-CN',
    );
    const relation = await db.client.editorialRelation.findFirstOrThrow({
      where: { targetId: article },
    });
    await app
      .get(Editorial)
      .save({ version: relation.version, targetSource: code }, actor(), 'zh-CN', relation.id);
    expect(await app.get(Editorial).publicLinks('EVENT', eventId, 'zh-CN')).toContainEqual(
      expect.objectContaining({ id: article, sourceCode: code }),
    );
    const endpoint = '/api/v1/go/' + code + '?lang=en',
      http = request(app.getHttpServer());
    await http.head(endpoint).expect(302);
    expect(await db.client.marketingVisit.count({ where: { code } })).toBe(0);
    await http.get(endpoint).set('Sec-Fetch-Dest', 'image').expect(302);
    expect(await db.client.marketingVisit.count({ where: { code } })).toBe(0);
    const visit = await http.get(endpoint).expect(302);
    expect(visit.headers.location).toMatch('/en/learning/' + slug);
    const cookie = (visit.headers['set-cookie'] as unknown as string[])[0].split(';')[0],
      token = cookie.split('=')[1];
    await http.get(endpoint).set('Cookie', cookie).expect(302);
    expect(await db.client.marketingVisit.count({ where: { code } })).toBe(1);
    const impression = { instanceId: 'd0873c62-46e5-4db5-aa44-beae97727dfd', kind: 'IMPRESSION' };
    const send = (kind: string) =>
      http
        .post('/api/v1/marketing-sources/' + code + '/signals')
        .set({ Origin: 'http://localhost:3001', 'X-Requested-With': 'xmarching-web' })
        .send({ ...impression, kind });
    await send('IMPRESSION').expect(204);
    await send('IMPRESSION').expect(204);
    await send('CLICK').expect(204);
    expect((await app.get(SourceReports).report({})).find((r) => r.code === code)).toMatchObject({
      visits: 1,
      impressions: 1,
      clicks: 1,
      channel: 'test',
    });
    const req = (value: string) => ({ cookies: { xm_ref: value } });
    expect(await acquisitionCode(db.client, req(code))).toBeNull();
    expect(await acquisitionCode(db.client, req(token))).toBe(code);
    await db.client.order.create({
      data: {
        id: orderId,
        orderNo: 'QA' + orderId.slice(-18),
        userId: ulid(),
        status: 'REFUNDED',
        sourceCode: code,
        subtotalBase: 850,
        shippingFeeBase: 0,
        discountBase: 0,
        totalBase: 850,
        displayCurrency: 'CNY',
        displayTotal: 850,
        rateSnapshotId: ulid(),
        contact: {},
        shipping: {},
        stockLocked: false,
        restocked: false,
        locale: 'en',
        createdAt: new Date('2026-04-01T04:00:00Z'),
        paidCurrency: 'CNY',
        paidAmount: 850,
        paidAmountBase: 850,
        paidAt: new Date('2026-04-01T05:00:00Z'),
        refundAmount: 200,
        refundAmountBase: 200,
        refundedAt: new Date('2026-04-02T01:00:00Z'),
      },
    });
    const reports = app.get(SourceReports),
      day = (date: string) =>
        reports.report({ from: date, to: date }).then((rows) => rows.find((v) => v.code === code));
    expect(await day('2026-04-01')).toMatchObject({
      orders: 1,
      payments: 1,
      paidBase: 850,
      refunds: 0,
      byCurrency: [{ currency: 'CNY', paid: 850, refunds: 0 }],
    });
    expect(await day('2026-04-02')).toMatchObject({ orders: 0, refunds: 1, netBase: -200 });
    await db.client.marketingVisit.update({
      where: { tokenHash: sha256(token) },
      data: { createdAt: new Date(0) },
    });
    expect(await acquisitionCode(db.client, req(token))).toBeNull();
    await sources.save({ enabled: false, version: 1 }, actor(), 'zh-CN', code);
    await http.get(endpoint).expect(404);
  });
});
