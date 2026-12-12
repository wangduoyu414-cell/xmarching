import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { PDFDocument } from 'pdf-lib';
import { unzipSync, strFromU8 } from 'fflate';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { marketDeletionBlockers } from '../src/domain/ecosystem/market-deletion';
import { MockPayments } from '../src/domain/payments/mock-payments';
import { MarketRoyalties } from '../src/domain/ecosystem/market-royalties';
import { Db } from '../src/infra/prisma';
import { Env } from '../src/config/env';
import { Providers } from '../src/infra/providers';
import { pendingObjectKey } from '../src/domain/files/files';
import { FeatureFlag, Prisma } from '../src/generated/prisma/client';
import { ResponseContract } from './support/openapi-contract';
describe('creator market purchase, private licensed assets and monthly payout', () => {
  let app: INestApplication,
    db: Db,
    contract: ResponseContract,
    flag: FeatureFlag | null,
    features: Prisma.JsonValue;
  const admin = ulid(),
    role = ulid(),
    creator = ulid(),
    buyer = ulid(),
    child = ulid(),
    outsider = ulid(),
    person = ulid(),
    team = ulid(),
    childTeam = ulid(),
    season = ulid(),
    binding = ulid(),
    users = [creator, buyer, child, outsider],
    files: string[] = [],
    cookies: Record<string, string[]> = {},
    ua = 'market-' + admin;
  let creatorId = '';
  function http(
    who: string,
    method: 'get' | 'post' | 'patch',
    path: string,
    body?: object,
    key = randomUUID(),
  ) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path,
      r = request(app.getHttpServer())
        [method](url)
        .set('Cookie', cookies[who] ?? [])
        .set({
          Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
          'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
          'User-Agent': ua,
          'Idempotency-Key': key,
        });
    if (body) r.send(body);
    return r.expect((res) => {
      if (res.status < 300 && !path.endsWith('/file'))
        contract.assert(method, url.split('?')[0], res);
    });
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    contract = new ResponseContract(document(app));
    jest.spyOn(app.get(MarketRoyalties), 'monthly').mockResolvedValue(undefined);
    flag = await db.client.featureFlag.findUnique({ where: { key: 'market' } });
    await db.client.featureFlag.upsert({
      where: { key: 'market' },
      create: { key: 'market', enabled: true },
      update: { enabled: true },
    });
    const feature = await db.client.siteSetting.findUniqueOrThrow({ where: { key: 'features' } });
    features = feature.value;
    await db.client.siteSetting.update({
      where: { key: 'features' },
      data: { value: { ...(features as object), onlinePayment: true } },
    });
    await db.client.admin.create({
      data: {
        id: admin,
        username: ua,
        displayName: 'Market fixture',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: ua,
        name: 'Market fixture',
        builtIn: false,
        permissions: ['ecosystem_market:read', 'ecosystem_market:write'],
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    const pages = await db.client.page.findMany({
      where: { key: { in: ['USER_AGREEMENT', 'PRIVACY_POLICY'] } },
    });
    for (const id of users) {
      await db.client.user.create({
        data: {
          id,
          nickname: 'Market fixture',
          status: 'ACTIVE',
          isMinor: id === child,
          birthDate: new Date(id === child ? '2012-01-01' : '1990-01-01'),
          locale: 'zh-CN',
          registerChannel: 'EMAIL',
          registeredIp: '127.0.0.1',
        },
      });
      await db.client.userPersona.create({
        data: {
          id: ulid(),
          userId: id,
          persona: 'ENTHUSIAST',
          primary: true,
          status: 'SELF_DECLARED',
        },
      });
      await db.client.consent.createMany({
        data: pages.map((p) => ({
          id: ulid(),
          userId: id,
          docKey: p.key as 'USER_AGREEMENT' | 'PRIVACY_POLICY',
          version: p.currentVersion,
          locale: 'zh-CN',
          acceptedAt: new Date(),
          ip: '127.0.0.1',
          ua,
        })),
      });
    }
    await db.client.person.create({
      data: {
        id: person,
        slug: 'market-' + person.toLowerCase(),
        displayName: 'Market creator fixture',
        userId: creator,
        isMinor: false,
        visibility: 'PUBLIC',
        status: 'PUBLISHED',
      },
    });
    await db.client.verification.create({
      data: {
        id: ulid(),
        subjectType: 'PERSON',
        subjectId: person,
        type: 'REAL_NAME',
        applicantId: creator,
        evidenceFileIds: [],
        status: 'APPROVED',
      },
    });
    for (const id of [team, childTeam])
      await db.client.team.create({
        data: {
          id,
          slug: 'market-' + id.toLowerCase(),
          name: { 'zh-CN': 'Market team' },
          country: 'CN',
          city: { 'zh-CN': '北京' },
          type: 'SCHOOL',
          socials: [],
          status: 'PUBLISHED',
        },
      });
    for (const [userId, teamId] of [
      [buyer, team],
      [child, childTeam],
    ])
      await db.client.teamMember.create({
        data: {
          id: ulid(),
          teamId,
          userId,
          role: 'MEMBER',
          status: 'CONFIRMED',
          joinMethod: 'ADMIN',
          fromYear: 2026,
        },
      });
    const years = (await db.client.season.findMany({ select: { year: true } })).map((s) => s.year);
    await db.client.season.create({
      data: {
        id: season,
        year: Array.from({ length: 150 }, (_, i) => 2050 + i).find((y) => !years.includes(y))!,
        name: { 'zh-CN': 'Market fixture' },
        notice: {},
        scheduleNote: {},
        isCurrent: false,
        status: 'PUBLISHED',
      },
    });
    await db.client.guardianBinding.create({
      data: {
        id: binding,
        childUserId: child,
        guardianUserId: buyer,
        relationship: 'PARENT',
        status: 'APPROVED',
        boundAt: new Date(),
      },
    });
    for (const id of [admin, ...users]) {
      cookies[id] = [];
      await app.get(Sessions).issue(
        id === admin ? 'admin' : 'user',
        id,
        {
          cookie(n: string, v: string) {
            cookies[id].push(n + '=' + v);
            return this;
          },
        } as Response,
        '127.0.0.1',
        ua,
      );
    }
    await app.init();
  });
  afterAll(async () => {
    try {
      const stored = await db.client.file.findMany({ where: { id: { in: files } } });
      for (const f of stored) {
        await app.get(Providers).storage.deleteObject(f.bucket, f.objectKey);
        await app.get(Providers).storage.deleteObject(f.bucket, pendingObjectKey(f.objectKey));
      }
      const payments = await db.client.payment.findMany({
          where: { userId: { in: users }, businessType: 'MARKET_ORDER' },
          select: { id: true },
        }),
        paymentIds = payments.map((p) => p.id);
      await db.client.mockPaymentLedger.deleteMany({ where: { paymentId: { in: paymentIds } } });
      await db.client.payment.deleteMany({ where: { id: { in: paymentIds } } });
      await db.client.sequence.deleteMany({
        where: { name: { in: paymentIds.map((id) => 'mock-pay:' + id) } },
      });
      await db.client.marketLicense.deleteMany({ where: { buyerUserId: { in: users } } });
      await db.client.creatorSettlement.deleteMany({ where: { creatorId } });
      const items = await db.client.marketItem.findMany({
        where: { creatorId },
        select: { id: true },
      });
      await db.client.revenueShareRule.deleteMany({
        where: {
          OR: [
            { level: 'ITEM', refId: { in: items.map((i) => i.id) } },
            { level: 'CONTRACT', refId: ua },
          ],
        },
      });
      await db.client.marketPurchaseConsent.deleteMany({ where: { childUserId: child } });
      await db.client.marketItem.deleteMany({ where: { creatorId } });
      await db.client.creatorProfile.deleteMany({ where: { id: creatorId } });
      await db.client.file.deleteMany({ where: { id: { in: files } } });
      await db.client.verification.deleteMany({ where: { applicantId: creator } });
      await db.client.person.deleteMany({ where: { id: person } });
      await db.client.guardianBinding.deleteMany({ where: { id: binding } });
      await db.client.teamMember.deleteMany({ where: { teamId: { in: [team, childTeam] } } });
      await db.client.team.deleteMany({ where: { id: { in: [team, childTeam] } } });
      await db.client.season.deleteMany({ where: { id: season } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.userPersona.deleteMany({ where: { userId: { in: users } } });
      await db.client.consent.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.adminRole.deleteMany({ where: { adminId: admin } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      if (flag)
        await db.client.featureFlag.update({
          where: { key: 'market' },
          data: { enabled: flag.enabled },
        });
      else await db.client.featureFlag.deleteMany({ where: { key: 'market' } });
      if (features)
        await db.client.siteSetting.update({
          where: { key: 'features' },
          data: { value: features as Prisma.InputJsonValue },
        });
    } finally {
      await app?.close();
    }
  });
  async function callback(id: string, status: 'PAID' | 'REFUNDED', repeat = false) {
    const payment = await db.client.payment.findUniqueOrThrow({ where: { id } }),
      event = await app.get(MockPayments).settle(payment, status),
      raw = JSON.stringify(event);
    for (let n = 0; n < (repeat ? 2 : 1); n++)
      await request(app.getHttpServer())
        .post('/api/v1/payments/callback/' + payment.provider)
        .set('Content-Type', 'application/json')
        .set('X-Signature', app.get(MockPayments).signature(raw))
        .send(raw)
        .expect(200);
  }
  test('verified listing, scoped guardian approval, immutable license, refunds and monthly net split', async () => {
    let profile = (
      await http(creator, 'post', 'studio/creators', {
        ownerType: 'PERSON',
        ownerId: person,
        displayName: 'Fixture creator',
      }).expect(200)
    ).body.data;
    creatorId = profile.id;
    profile = (
      await http(admin, 'patch', 'creator-profiles/' + creatorId, {
        version: profile.version,
        payoutReady: true,
        contractRef: ua,
        reason: 'MOCK fixture',
      }).expect(200)
    ).body.data;
    expect(profile.payoutReady).toBe(true);
    expect(profile).not.toHaveProperty('payoutRefCipher');
    const pdf = await PDFDocument.create();
    pdf.addPage([595, 842]).drawText('Eight-beat score');
    const bytes = Buffer.from(await pdf.save());
    const uploadInput = {
      purpose: 'MARKET_ASSET',
      fileName: 'score.pdf',
      contentType: 'application/pdf',
      size: bytes.length,
    };
    await http(child, 'post', 'uploads/policy', uploadInput).expect(403);
    const upload = (await http(creator, 'post', 'uploads/policy', uploadInput).expect(200)).body
      .data;
    files.push(upload.fileId);
    const stored = await db.client.file.findUniqueOrThrow({ where: { id: upload.fileId } });
    await app
      .get(Providers)
      .storage.putObject('PRIVATE', pendingObjectKey(stored.objectKey), bytes, 'application/pdf');
    await http(creator, 'post', 'uploads/' + stored.id + '/complete').expect(200);
    await http(creator, 'get', 'files/' + stored.id + '/url').expect(404);
    const drill = Buffer.from(
      JSON.stringify({
        bpm: 120,
        sets: [
          { id: 'A', count: 0 },
          { id: 'B', count: 8 },
        ],
      }),
    );
    const uploadDrill = async (content: Buffer, status: number) => {
      const policy = (
        await http(creator, 'post', 'uploads/policy', {
          ...uploadInput,
          fileName: 'drill.json',
          contentType: 'application/json',
          size: content.length,
        }).expect(200)
      ).body.data;
      files.push(policy.fileId);
      const file = await db.client.file.findUniqueOrThrow({ where: { id: policy.fileId } });
      await app
        .get(Providers)
        .storage.putObject(
          'PRIVATE',
          pendingObjectKey(file.objectKey),
          content,
          'application/json',
        );
      await http(creator, 'post', 'uploads/' + file.id + '/complete').expect(status);
      return file.id;
    };
    const drillId = await uploadDrill(drill, 200);
    let item = (
      await http(creator, 'post', 'studio/items', {
        creatorId,
        kind: 'SCORE',
        title: 'Fixture score',
        description: 'Licensed test score',
        fileIds: [stored.id, drillId],
        price: 10000,
        currency: 'CNY',
      }).expect(200)
    ).body.data;
    await http(outsider, 'get', 'studio/items/' + item.id).expect(403);
    item = (
      await http(creator, 'post', 'studio/items/' + item.id + '/submit', {
        version: item.version,
      }).expect(200)
    ).body.data;
    item = (
      await http(admin, 'post', 'market/items/' + item.id + '/review', {
        version: item.version,
        decision: 'APPROVE',
        reason: 'Rights checked',
      }).expect(200)
    ).body.data;
    expect(
      (await http('', 'get', 'market/items/' + item.id).expect(200)).body.data.fileIds,
    ).toEqual([]);
    await http('', 'get', 'market/items').expect(200);
    await http(admin, 'post', 'revenue-share-rules', {
      level: 'CONTRACT',
      refId: ua,
      creatorRate: 0.8,
    }).expect(200);
    const rate = (
      await http(admin, 'post', 'revenue-share-rules', {
        level: 'ITEM',
        refId: item.id,
        creatorRate: 0.75,
      }).expect(200)
    ).body.data;
    const quote = {
      itemVersion: item.version,
      teamId: team,
      seasonId: season,
      expectedAmount: 10000,
    };
    const env = app.get(Env),
      previousIntake = env.values.ORDER_INTAKE_CLOSED;
    env.values.ORDER_INTAKE_CLOSED = 'MARKET_ORDER';
    try {
      const stopped = await http(buyer, 'post', `market/items/${item.id}/purchase`, quote).expect(
        503,
      );
      expect(stopped.body.error.details.reason).toBe('ORDER_INTAKE_CLOSED');
      expect(await db.client.marketLicense.count({ where: { itemId: item.id } })).toBe(0);
      await http(creator, 'get', 'studio/items/' + item.id).expect(200);
    } finally {
      env.values.ORDER_INTAKE_CLOSED = previousIntake;
    }
    await http(buyer, 'post', `market/items/${item.id}/purchase`, {
      ...quote,
      expectedAmount: 9999,
    }).expect(409);
    const order = (await http(buyer, 'post', `market/items/${item.id}/purchase`, quote).expect(200))
      .body.data;
    expect(await marketDeletionBlockers(db.client, buyer)).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'MARKET_ORDER', refNo: order.id })]),
    );
    await http(admin, 'patch', 'revenue-share-rules/' + rate.id, {
      version: rate.version,
      creatorRate: 0.6,
    }).expect(200);
    await db.client.user.update({ where: { id: creator }, data: { status: 'DELETION_PENDING' } });
    await http(buyer, 'post', `licenses/${order.id}/pay`, { method: 'MOCK' }).expect(403);
    await db.client.user.update({ where: { id: creator }, data: { status: 'ACTIVE' } });
    const payment = (
      await http(buyer, 'post', `licenses/${order.id}/pay`, { method: 'MOCK' }).expect(200)
    ).body.data;
    await callback(payment.id, 'PAID', true);
    expect(
      (await db.client.marketLicense.findUniqueOrThrow({ where: { id: order.id } })).creatorAmount,
    ).toBe(7500);
    await http(outsider, 'get', `licenses/${order.id}/download`).expect(404);
    const result = await (async () => {
      env.values.ORDER_INTAKE_CLOSED = 'MARKET_ORDER';
      try {
        await http(buyer, 'get', `licenses/${order.id}`).expect(200);
        await http(buyer, 'get', `licenses/${order.id}/download`).expect(200);
        expect(
          (await http(buyer, 'post', `market/items/${item.id}/purchase`, quote).expect(200)).body
            .data.id,
        ).toBe(order.id);
        return await http(buyer, 'get', `licenses/${order.id}/file`)
          .buffer(true)
          .parse((res, done) => {
            const chunks: Buffer[] = [];
            res.on('data', (c) => chunks.push(Buffer.from(c)));
            res.on('end', () => done(null, Buffer.concat(chunks)));
          })
          .expect(200);
      } finally {
        env.values.ORDER_INTAKE_CLOSED = previousIntake;
      }
    })();
    const zip = unzipSync(result.body);
    expect(strFromU8(zip['LICENSE.txt'])).toContain(buyer);
    const licensedDrill = Object.entries(zip).find(([name]) => name.endsWith('.json'))![1];
    expect(JSON.parse(strFromU8(licensedDrill))).toMatchObject({
      bpm: 120,
      xmarchingLicense: { buyer, license: order.watermarkCode },
    });
    await uploadDrill(Buffer.from(licensedDrill), 400);
    const downloaded = Object.entries(zip).find(([name]) => name.endsWith('.pdf'))![1];
    expect((await PDFDocument.load(downloaded)).getSubject()).toContain(order.watermarkCode);
    await writeFile('.local/full-plan/market-watermarked.pdf', downloaded);
    expect(await marketDeletionBlockers(db.client, creator)).toEqual(
      expect.arrayContaining([expect.objectContaining({ type: 'CREATOR_SETTLEMENT' })]),
    );
    const childQuote = { ...quote, teamId: childTeam };
    await http(child, 'post', `market/items/${item.id}/purchase`, childQuote).expect(403);
    let consent = (
      await http(child, 'post', `market/items/${item.id}/consent`, {
        ...childQuote,
        guardianUserId: buyer,
      }).expect(200)
    ).body.data;
    expect(consent.itemVersion).toBe(item.version);
    await http(outsider, 'post', `market-consents/${consent.id}/decide`, {
      version: consent.version,
      decision: 'APPROVE',
    }).expect(404);
    consent = (
      await http(buyer, 'post', `market-consents/${consent.id}/decide`, {
        version: consent.version,
        decision: 'APPROVE',
      }).expect(200)
    ).body.data;
    const childOrder = (
      await http(child, 'post', `market/items/${item.id}/purchase`, {
        ...childQuote,
        guardianConsentId: consent.id,
      }).expect(200)
    ).body.data;
    const childPayment = (
      await http(child, 'post', `licenses/${childOrder.id}/pay`, { method: 'MOCK' }).expect(200)
    ).body.data;
    await callback(childPayment.id, 'PAID');
    await http(child, 'get', `licenses/${childOrder.id}/download`).expect(200);
    await http(buyer, 'post', `market-consents/${consent.id}/decide`, {
      version: consent.version,
      decision: 'REJECT',
    }).expect(200);
    await http(child, 'get', `licenses/${childOrder.id}/download`).expect(403);
    await http(admin, 'post', `market/licenses/${childOrder.id}/refund`, {
      amount: 10000,
      remark: 'Guardian revoked',
    }).expect(200);
    await callback(childPayment.id, 'REFUNDED');
    await http(child, 'get', `licenses/${childOrder.id}/download`).expect(404);
    await db.client.marketLicense.updateMany({
      where: { id: { in: [order.id, childOrder.id] } },
      data: { paidAt: new Date('2020-01-15T00:00:00Z') },
    });
    let settlement = (
      await http(admin, 'post', 'creator-settlements/build', { period: '2020-01' }).expect(200)
    ).body.data.find((s: { creatorId: string }) => s.creatorId === creatorId);
    expect(settlement).toMatchObject({
      gross: 20000,
      refunds: 10000,
      fees: 0,
      net: 10000,
      creatorAmount: 7500,
    });
    settlement = (
      await http(admin, 'patch', `creator-settlements/${settlement.id}`, {
        version: settlement.version,
        taxWithheld: 500,
        invoiceStatus: 'NOT_REQUIRED',
      }).expect(200)
    ).body.data;
    settlement = (
      await http(admin, 'post', `creator-settlements/${settlement.id}/approve`, {
        version: settlement.version,
        decision: 'APPROVE',
        reason: 'Totals checked',
      }).expect(200)
    ).body.data;
    await http(admin, 'post', `market/licenses/${order.id}/refund`, {
      amount: 10000,
      remark: 'Too late',
    }).expect(409);
    const paid = (
      await http(admin, 'post', `creator-settlements/${settlement.id}/pay`, {
        version: settlement.version,
      }).expect(200)
    ).body.data;
    expect(paid).toMatchObject({ status: 'PAID', provider: 'MOCK', taxWithheld: 500 });
    expect(
      (
        await http(admin, 'post', `creator-settlements/${settlement.id}/pay`, {
          version: settlement.version,
        }).expect(200)
      ).body.data.reference,
    ).toBe(paid.reference);
    expect(await marketDeletionBlockers(db.client, creator)).toEqual([]);
    await db.client.featureFlag.update({ where: { key: 'market' }, data: { enabled: false } });
    await http('', 'get', 'market/items').expect(403);
    await http(buyer, 'get', `licenses/${order.id}`).expect(200);
  });
});
