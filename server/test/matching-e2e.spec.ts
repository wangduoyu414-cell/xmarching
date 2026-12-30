import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Response } from 'express';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { Workbook } from 'exceljs';
import { PDFDocument } from 'pdf-lib';
import request from 'supertest';
import { ulid } from 'ulid';
import { createApp, document } from '../src/bootstrap';
import { Sessions } from '../src/domain/auth/sessions';
import { Matching } from '../src/domain/ecosystem/matching';
import { mergeMatchingParty } from '../src/domain/ecosystem/matching-merge';
import { FeatureFlag } from '../src/generated/prisma/client';
import { Db } from '../src/infra/prisma';
import { ResponseContract } from './support/openapi-contract';

describe('private RFQ, matching and transaction reviews', () => {
  let app: INestApplication,
    db: Db,
    contract: ResponseContract,
    flags: FeatureFlag[],
    template: string;
  const run = ulid(),
    admin = ulid(),
    role = ulid(),
    buyer = ulid(),
    provider = ulid(),
    other = ulid(),
    third = ulid(),
    minor = ulid(),
    team = ulid(),
    plan = ulid(),
    category = 'match-' + run;
  const org = ulid(),
    otherOrg = ulid(),
    thirdOrg = ulid(),
    users = [buyer, provider, other, third, minor],
    cookies: Record<string, string[]> = {},
    keys = ['matching', 'organizations', 'community', 'graph'];
  const ua = 'matching-e2e-' + run,
    files: string[] = [];
  const tomorrow = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
  const fields = [
    { key: 'description', label: '需求说明', type: 'TEXT', required: true },
    { key: 'size', label: '尺寸', type: 'DIMENSIONS', required: false },
  ];
  function http(who: string | null, method: 'get' | 'post' | 'patch', path: string, body?: object) {
    const back = who === admin,
      url = (back ? '/api/admin/v1/' : '/api/v1/') + path;
    const r = request(app.getHttpServer())
      [method](url)
      .set('Cookie', who ? cookies[who] : [])
      .set({
        Origin: back ? 'http://localhost:3002' : 'http://localhost:3001',
        'X-Requested-With': back ? 'xmarching-admin' : 'xmarching-web',
        'Idempotency-Key': randomUUID(),
        'User-Agent': ua,
      });
    if (body) r.send(body);
    return r.expect((res) => {
      if (res.status < 300 && !path.includes('/comparison'))
        contract.assert(method, url.split('?')[0], res);
    });
  }
  async function draft(extra: object = {}) {
    return (
      await http(buyer, 'post', 'requests', {
        buyerType: 'TEAM',
        buyerId: team,
        categoryCode: category,
        templateVersion: 1,
        fields: [{ key: 'description', text: '春季演出旗面' }],
        quantity: 20,
        deliveryDate: tomorrow,
        currency: 'CNY',
        regionCode: 'CN-BJ',
        attachments: [],
        audience: 'ALL',
        anonymous: true,
        ...extra,
      }).expect(200)
    ).body.data;
  }
  async function publish(r: { id: string; version: number }) {
    return (
      await http(buyer, 'post', 'requests/' + r.id + '/publish', { version: r.version }).expect(200)
    ).body.data;
  }
  async function quote(
    requestId: string,
    who = provider,
    providerId = org,
    attachments: string[] = [],
  ) {
    return (
      await http(who, 'post', 'requests/' + requestId + '/quotes', {
        providerType: 'ORG',
        providerId,
        amount: 125000,
        currency: 'CNY',
        leadTimeDays: 7,
        sampleOffered: true,
        notes: '按样品确认',
        attachments,
        validUntil: new Date(Date.now() + 86400000).toISOString(),
      }).expect(200)
    ).body.data;
  }
  async function moderate(type: string, id: string, decision = 'APPROVE') {
    const c = await db.client.moderationCase.findFirstOrThrow({
      where: { targetType: type, targetId: id, status: 'OPEN' },
    });
    return (
      await http(admin, 'post', 'moderation/cases/' + c.id + '/decide', {
        version: c.version,
        decision,
        reason: '人工核验',
      }).expect(200)
    ).body.data;
  }
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    flags = await db.client.featureFlag.findMany({ where: { key: { in: keys } } });
    for (const key of keys)
      await db.client.featureFlag.upsert({
        where: { key },
        create: { key, enabled: key !== 'community' },
        update: { enabled: key !== 'community' },
      });
    await db.client.admin.create({
      data: {
        id: admin,
        username: 'matching-' + run,
        displayName: 'Matching test',
        passwordHash: 'unused',
        status: 'ACTIVE',
        mustChangePassword: false,
        totpEnabled: false,
      },
    });
    await db.client.role.create({
      data: {
        id: role,
        code: 'matching-' + run,
        name: 'Matching test',
        builtIn: false,
        permissions: [
          'ecosystem_matching:read',
          'ecosystem_matching:write',
          'ecosystem_moderation:read',
          'ecosystem_moderation:write',
          'ecosystem_organizations:read',
          'file:write',
        ],
      },
    });
    await db.client.adminRole.create({ data: { adminId: admin, roleId: role } });
    for (const id of users) {
      await db.client.user.create({
        data: {
          id,
          nickname: id === buyer ? '私密采购老师' : '对接测试',
          realName: 'Test',
          locale: 'zh-CN',
          status: 'ACTIVE',
          birthDate: new Date(id === minor ? '2012-01-01' : '1990-01-01'),
          isMinor: id === minor,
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
    }
    const pages = await db.client.page.findMany({
      where: { key: { in: ['USER_AGREEMENT', 'PRIVACY_POLICY'] } },
    });
    await db.client.consent.createMany({
      data: users.flatMap((userId) =>
        pages.map((p) => ({
          id: ulid(),
          userId,
          docKey: p.key as 'USER_AGREEMENT' | 'PRIVACY_POLICY',
          version: p.currentVersion,
          locale: 'zh-CN',
          acceptedAt: new Date(),
          ip: '127.0.0.1',
          ua,
        })),
      ),
    });
    await db.client.team.create({
      data: {
        id: team,
        slug: 'matching-' + run.toLowerCase(),
        name: { 'zh-CN': '需求测试团' },
        country: 'CN',
        city: { 'zh-CN': '北京' },
        type: 'SCHOOL',
        socials: [],
        status: 'PUBLISHED',
      },
    });
    for (const userId of [buyer, minor])
      await db.client.scopeRole.create({
        data: {
          id: ulid(),
          userId,
          role: 'TEAM_ADMIN',
          scopeType: 'TEAM',
          scopeId: team,
          status: 'ACTIVE',
          assignedBy: admin,
        },
      });
    await db.client.orgCategory.create({
      data: { id: ulid(), code: category, name: { 'zh-CN': '对接测试' }, defaultLeadDays: 7 },
    });
    const benefits = {
      monthlyQuotes: 10,
      products: 5,
      weeklyBrandPosts: 1,
      memberSeats: 5,
      analyticsTier: 'BASIC',
      publishOpportunities: true,
    };
    await db.client.orgPlan.create({
      data: {
        id: plan,
        code: 'matching-' + run,
        name: 'Test plan',
        annualPrice: 0,
        currency: 'CNY',
        benefits,
        enabled: true,
      },
    });
    for (const [id, userId] of [
      [org, provider],
      [otherOrg, other],
      [thirdOrg, third],
    ]) {
      await db.client.organization.create({
        data: {
          id,
          slug: 'matching-' + id.toLowerCase(),
          name: { 'zh-CN': id === org ? '旗面工作室' : '演出服工作室' },
          type: 'SERVICE',
          categories: [category],
          regionCode: 'CN-BJ',
          status: 'PUBLISHED',
          claimStatus: 'CLAIMED',
        },
      });
      await db.client.orgMember.create({
        data: { id: ulid(), orgId: id, userId, role: 'OWNER', status: 'ACTIVE' },
      });
      await db.client.orgSubscription.create({
        data: {
          id: ulid(),
          orgId: id,
          userId,
          planId: plan,
          status: 'ACTIVE',
          paidAt: new Date(),
          startAt: new Date(Date.now() - 86400000),
          endAt: new Date(Date.now() + 30 * 86400000),
          graceUntil: new Date(Date.now() + 60 * 86400000),
          months: 12,
          graceDays: 30,
          listPrice: 0,
          payAmount: 0,
          amountBase: 0,
          currency: 'CNY',
          snapshot: { benefits },
          paymentDeadlineAt: new Date(),
          remindedAt: [],
        },
      });
    }
    await app.init();
    contract = new ResponseContract(document(app));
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
    template = (
      await http(admin, 'post', 'rfq-templates', {
        categoryCode: category,
        fields,
        requiredAttachments: [],
        enabled: true,
      }).expect(200)
    ).body.data.id;
  });
  afterAll(async () => {
    try {
      const requests = await db.client.matchingRequest.findMany({
          where: { buyerId: team },
          select: { id: true },
        }),
        ids = requests.map((r) => r.id);
      const quotes = await db.client.matchingQuote.findMany({
          where: { requestId: { in: ids } },
          select: { id: true },
        }),
        qids = quotes.map((q) => q.id);
      const deals = await db.client.matchingDeal.findMany({
          where: { requestId: { in: ids } },
          select: { id: true },
        }),
        dids = deals.map((d) => d.id);
      const comments = await db.client.comment.findMany({
        where: { targetType: 'QUOTE', targetId: { in: qids } },
        select: { id: true },
      });
      const reviews = await db.client.dealReview.findMany({
        where: { dealId: { in: dids } },
        select: { id: true },
      });
      const cases = await db.client.moderationCase.findMany({
          where: { targetId: { in: [...comments.map((c) => c.id), ...reviews.map((r) => r.id)] } },
          select: { id: true },
        }),
        cids = cases.map((c) => c.id);
      await db.client.communityAppeal.deleteMany({ where: { caseId: { in: cids } } });
      await db.client.communityReport.deleteMany({ where: { caseId: { in: cids } } });
      await db.client.opsTask.deleteMany({ where: { refId: { in: cids } } });
      await db.client.moderationCase.deleteMany({ where: { id: { in: cids } } });
      await db.client.comment.deleteMany({ where: { id: { in: comments.map((c) => c.id) } } });
      await db.client.dealReview.deleteMany({ where: { dealId: { in: dids } } });
      await db.client.matchingDeal.deleteMany({ where: { id: { in: dids } } });
      await db.client.matchingQuote.deleteMany({ where: { id: { in: qids } } });
      await db.client.matchingRequest.deleteMany({ where: { id: { in: ids } } });
      await db.client.orgCategory.update({
        where: { code: category },
        data: { rfqTemplateId: null },
      });
      await db.client.rfqTemplate.deleteMany({ where: { categoryCode: category } });
      await db.client.orgCategory.deleteMany({ where: { code: category } });
      await db.client.orgSubscription.deleteMany({ where: { planId: plan } });
      await db.client.orgPlan.deleteMany({ where: { id: plan } });
      await db.client.orgMember.deleteMany({ where: { orgId: { in: [org, otherOrg, thirdOrg] } } });
      await db.client.organization.deleteMany({ where: { id: { in: [org, otherOrg, thirdOrg] } } });
      await db.client.scopeRole.deleteMany({ where: { scopeType: 'TEAM', scopeId: team } });
      await db.client.team.deleteMany({ where: { id: team } });
      await db.client.file.deleteMany({ where: { id: { in: files } } });
      await db.client.notification.deleteMany({ where: { userId: { in: users } } });
      await db.client.activityEvent.deleteMany({
        where: {
          OR: [
            { userId: { in: users } },
            { targetId: { in: [...ids, ...qids, ...dids, ...reviews.map((r) => r.id)] } },
          ],
        },
      });
      await db.client.contributionLedger.deleteMany({ where: { userId: { in: users } } });
      await db.client.person.deleteMany({ where: { userId: { in: users } } });
      await db.client.verification.deleteMany({ where: { applicantId: { in: users } } });
      await db.client.userPersona.deleteMany({ where: { userId: { in: users } } });
      await db.client.consent.deleteMany({ where: { userId: { in: users } } });
      await db.client.userSession.deleteMany({ where: { userId: { in: users } } });
      await db.client.user.deleteMany({ where: { id: { in: users } } });
      await db.client.adminSession.deleteMany({ where: { adminId: admin } });
      await db.client.auditLog.deleteMany({ where: { OR: [{ ua }, { adminId: admin }] } });
      await db.client.adminRole.deleteMany({ where: { adminId: admin } });
      await db.client.role.deleteMany({ where: { id: role } });
      await db.client.admin.deleteMany({ where: { id: admin } });
      for (const key of keys) {
        const old = flags.find((f) => f.key === key);
        if (old)
          await db.client.featureFlag.update({ where: { key }, data: { enabled: old.enabled } });
        else await db.client.featureFlag.deleteMany({ where: { key } });
      }
    } finally {
      await app?.close();
    }
  });
  test('legacy matching requests expose only known text, keeping the original snapshot and access rules', async () => {
    const item = await draft();
    const legacy = {
      title: '合排用旗',
      description: '旧版需求说明',
      internal: '隐藏',
      fileIds: [ulid()],
    };
    await db.client.matchingRequest.update({ where: { id: item.id }, data: { fields: legacy } });
    const path = 'requests/' + item.id;
    await http(provider, 'get', path).expect(404);
    const result = (await http(buyer, 'get', path).expect(200)).body.data;
    expect(result.fields).toEqual([
      { key: 'title', text: legacy.title },
      { key: 'description', text: legacy.description },
    ]);
    expect(result.templateFields).toEqual(fields);
    await http(buyer, 'get', path + '/files/' + legacy.fileIds[0]).expect(404);
    expect(
      (await db.client.matchingRequest.findUniqueOrThrow({ where: { id: item.id } })).fields,
    ).toEqual(legacy);
  });
  test('anonymous request → private quotes and files → comparison → two-party completion → moderated review', async () => {
    await db.client.featureFlag.update({ where: { key: 'matching' }, data: { enabled: false } });
    await http(null, 'get', 'rfq-templates').expect(403);
    await db.client.featureFlag.update({ where: { key: 'matching' }, data: { enabled: true } });
    await http(minor, 'get', 'requests').expect(403);
    const r = await publish(await draft());
    const inbox = (await http(provider, 'get', 'org-center/' + org + '/requests').expect(200)).body
      .data.items;
    expect(inbox.find((x: { id: string }) => x.id === r.id)).not.toHaveProperty('buyerId');
    await http(provider, 'get', 'org-center/' + org + '/requests?buyerId=' + team).expect(400);
    await http(provider, 'get', 'org-center/' + org + '/requests?buyerId=' + org).expect(400);
    const reqView = (await http(provider, 'get', 'requests/' + r.id).expect(200)).body.data;
    expect(reqView).not.toHaveProperty('createdBy');
    expect(reqView.templateFields).toEqual(fields);
    const f = ulid();
    files.push(f);
    await db.client.file.create({
      data: {
        id: f,
        bucket: 'PRIVATE',
        objectKey: 'matching-test/' + f + '.pdf',
        purpose: 'MATCHING_ATTACHMENT',
        originalName: '报价.pdf',
        mime: 'application/pdf',
        size: 100,
        ownerType: 'USER',
        ownerId: provider,
        status: 'READY',
      },
    });
    const q = await quote(r.id, provider, org, [f]);
    const competitor = await quote(r.id, other, otherOrg);
    await quote(r.id, third, thirdOrg);
    await http(other, 'get', 'quotes/' + q.id).expect(404);
    await http(other, 'get', 'quotes/' + q.id + '/files/' + f).expect(404);
    const signed = (await http(buyer, 'get', 'quotes/' + q.id + '/files/' + f).expect(200)).body
      .data;
    expect(signed.url).toContain('matching-test');
    await http(provider, 'get', 'files/' + f + '/url').expect(404);
    const comment = (
      await http(buyer, 'post', 'comments', {
        targetType: 'QUOTE',
        targetId: q.id,
        body: '样品可以先确认吗？',
        visibility: 'PARTIES',
        skillTags: [],
      }).expect(200)
    ).body.data;
    await moderate('COMMENT', comment.id);
    await db.client.orgMember.create({
      data: { id: ulid(), orgId: org, userId: buyer, role: 'ADMIN', status: 'ACTIVE' },
    });
    const discussion = (
      await http(provider, 'get', 'comments?targetType=QUOTE&targetId=' + q.id).expect(200)
    ).body.data.items;
    expect(discussion[0].authorUserId).toBeNull();
    expect(discussion[0].personaSnapshot.userId).toBe('ANONYMOUS');
    expect(JSON.stringify(discussion)).not.toContain(buyer);
    await db.client.orgMember.delete({ where: { orgId_userId: { orgId: org, userId: buyer } } });
    await http(other, 'get', 'comments?targetType=QUOTE&targetId=' + q.id).expect(404);
    await http(admin, 'get', 'quotes/' + q.id + '/comments').expect(200);
    const binary = (format: string) =>
      http(buyer, 'get', 'requests/' + r.id + '/comparison?format=' + format)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c) => chunks.push(Buffer.from(c)));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        });
    const xlsx = await binary('xlsx').expect(200);
    const book = new Workbook();
    await book.xlsx.load(xlsx.body);
    expect(book.worksheets[0].rowCount).toBe(4);
    expect(book.worksheets[0].getCell('D2').value).toBe(1250);
    const pdf = await binary('pdf').expect(200);
    expect((await PDFDocument.load(pdf.body)).getPageCount()).toBeGreaterThan(0);
    writeFileSync('.local/full-plan/matching-comparison.pdf', pdf.body);
    await http(other, 'get', 'requests/' + r.id + '/comparison?format=xlsx').expect(403);
    await expect(
      db.client.$transaction((tx) => mergeMatchingParty(tx, 'ORG', org, otherOrg)),
    ).rejects.toThrow(expect.objectContaining({ code: 'INVALID_STATE_TRANSITION' }));
    const d = (
      await http(buyer, 'post', 'requests/' + r.id + '/award', {
        version: r.version,
        quoteId: q.id,
        mode: 'MATCH_ONLY',
        expectedAmount: q.amount,
      }).expect(200)
    ).body.data;
    expect((await http(provider, 'get', 'requests/' + r.id).expect(200)).body.data.buyerId).toBe(
      team,
    );
    expect((await http(other, 'get', 'quotes/' + competitor.id).expect(200)).body.data.status).toBe(
      'DECLINED',
    );
    await http(buyer, 'post', 'deals/' + d.id + '/reviews', {
      quality: 5,
      timeliness: 5,
      communication: 5,
      value: 4,
      text: '提前评价',
    }).expect(422);
    const delivered = (
      await http(provider, 'post', 'deals/' + d.id + '/deliver', {
        version: d.version,
        note: '交付已签收',
        attachmentIds: [],
      }).expect(200)
    ).body.data;
    await http(admin, 'post', 'deals/' + d.id + '/confirm', { version: delivered.version }).expect(
      404,
    );
    const half = (
      await http(provider, 'post', 'deals/' + d.id + '/confirm', {
        version: delivered.version,
      }).expect(200)
    ).body.data;
    expect(half.status).toBe('DELIVERED');
    const done = (
      await http(buyer, 'post', 'deals/' + d.id + '/confirm', { version: half.version }).expect(200)
    ).body.data;
    expect(done.status).toBe('COMPLETED');
    const review = (
      await http(buyer, 'post', 'deals/' + d.id + '/reviews', {
        quality: 5,
        timeliness: 5,
        communication: 5,
        value: 4,
        text: '做工和沟通符合约定',
      }).expect(200)
    ).body.data;
    expect(
      (await http(null, 'get', 'reviews?providerType=ORG&providerId=' + org).expect(200)).body.data
        .total,
    ).toBe(0);
    await moderate('REVIEW', review.id);
    const pub = (await http(null, 'get', 'reviews/' + review.id).expect(200)).body.data;
    expect(pub).not.toHaveProperty('reviewerUserId');
    await http(provider, 'post', 'reviews/' + review.id + '/reply', { text: '感谢合作' }).expect(
      200,
    );
    expect(
      (await http(null, 'get', 'reviews/' + review.id).expect(200)).body.data,
    ).not.toHaveProperty('reply');
    await moderate('REVIEW_REPLY', review.id);
    expect((await http(null, 'get', 'reviews/' + review.id).expect(200)).body.data.reply).toBe(
      '感谢合作',
    );
    const report = (
      await http(provider, 'post', 'reports', {
        targetType: 'REVIEW',
        targetId: review.id,
        reason: '希望核实内容',
        detail: '交付记录可以补充',
      }).expect(200)
    ).body.data;
    expect(report.caseId).toBeTruthy();
    await moderate('REVIEW', review.id, 'HIDE');
    await http(null, 'get', 'reviews/' + review.id).expect(404);
    const ownCases = (
      await http(buyer, 'get', 'me/moderation-cases?targetId=' + review.id).expect(200)
    ).body.data.items;
    expect(ownCases.length).toBeGreaterThan(0);
    expect(ownCases).toContainEqual(
      expect.objectContaining({ id: report.caseId, targetType: 'REVIEW', canAppeal: true }),
    );
    const replies = (
      await http(provider, 'get', 'me/moderation-cases?targetId=' + review.id).expect(200)
    ).body.data.items;
    expect(replies).toContainEqual(
      expect.objectContaining({
        targetType: 'REVIEW_REPLY',
        decision: 'APPROVE',
        canAppeal: false,
      }),
    );
    await http(provider, 'get', 'me/moderation-cases/' + report.caseId).expect(404);
    const stats = (await http(provider, 'get', 'org-center/' + org + '/stats').expect(200)).body
      .data;
    expect(stats.completedDeals).toBe(1);
    expect(stats.responseRate).toBe(1);
    await db.client.orgMember.updateMany({
      where: { orgId: org, userId: provider },
      data: { status: 'REMOVED' },
    });
    await http(provider, 'get', 'deals/' + d.id).expect(404);
    await http(provider, 'get', 'quotes/' + q.id + '/files/' + f).expect(404);
    await db.client.orgMember.updateMany({
      where: { orgId: org, userId: provider },
      data: { status: 'ACTIVE' },
    });
  });
  test('template versions, quote quota, cancellation and expired deadlines remain enforced', async () => {
    const old = await draft();
    await http(admin, 'patch', 'rfq-templates/' + template, {
      version: 1,
      fields: [...fields, { key: 'notes', label: '补充', type: 'TEXT', required: false }],
    }).expect(200);
    await http(buyer, 'post', 'requests/' + old.id + '/publish', { version: old.version }).expect(
      409,
    );
    const r = await publish(await draft({ templateVersion: 2 })),
      q = await quote(r.id);
    const sub = await db.client.orgSubscription.findFirstOrThrow({ where: { orgId: org } });
    const snapshot = sub.snapshot as Record<string, unknown>;
    await db.client.orgSubscription.update({
      where: { id: sub.id },
      data: {
        snapshot: {
          ...snapshot,
          benefits: {
            monthlyQuotes: 0,
            products: 5,
            weeklyBrandPosts: 1,
            memberSeats: 5,
            analyticsTier: 'BASIC',
            publishOpportunities: true,
          },
        },
      },
    });
    const another = await publish(await draft({ templateVersion: 2 }));
    await http(provider, 'post', 'requests/' + another.id + '/quotes', {
      providerType: 'ORG',
      providerId: org,
      amount: 1,
      currency: 'CNY',
      leadTimeDays: 1,
      sampleOffered: false,
      attachments: [],
      validUntil: new Date(Date.now() + 86400000).toISOString(),
    }).expect(403);
    await db.client.orgSubscription.update({
      where: { id: sub.id },
      data: { snapshot: sub.snapshot as never },
    });
    const d = (
      await http(buyer, 'post', 'requests/' + r.id + '/award', {
        version: r.version,
        quoteId: q.id,
        mode: 'MATCH_ONLY',
        expectedAmount: q.amount,
      }).expect(200)
    ).body.data;
    const pending = (
      await http(buyer, 'post', 'deals/' + d.id + '/cancel', {
        version: d.version,
        reason: '计划变更',
      }).expect(200)
    ).body.data;
    expect(pending.status).toBe('AWARDED');
    const cancelled = (
      await http(provider, 'post', 'deals/' + d.id + '/cancel', {
        version: pending.version,
        reason: '同意取消',
      }).expect(200)
    ).body.data;
    expect(cancelled.status).toBe('CANCELLED');
    const person = ulid(),
      proof = ulid();
    await db.client.person.create({
      data: {
        id: person,
        slug: 'matching-person-' + run.toLowerCase(),
        displayName: '认证编曲',
        userId: third,
        isMinor: false,
        status: 'PUBLISHED',
        visibility: 'PUBLIC',
      },
    });
    await db.client.verification.create({
      data: {
        id: proof,
        subjectType: 'USER',
        subjectId: third,
        type: 'ARRANGER',
        applicantId: third,
        evidenceFileIds: [],
        status: 'APPROVED',
        validTo: new Date(Date.now() + 86400000),
      },
    });
    await db.client.userPersona.create({
      data: {
        id: ulid(),
        userId: third,
        persona: 'ARRANGER',
        status: 'VERIFIED',
        primary: false,
        verificationId: proof,
      },
    });
    const feed = (
      await http(third, 'get', 'requests?providerType=PERSON&providerId=' + person).expect(200)
    ).body.data.items;
    expect(feed.some((v: { id: string }) => v.id === another.id)).toBe(true);
    const personal = (
      await http(third, 'post', 'requests/' + another.id + '/quotes', {
        providerType: 'PERSON',
        providerId: person,
        amount: 3000,
        currency: 'CNY',
        leadTimeDays: 3,
        sampleOffered: false,
        attachments: [],
        validUntil: new Date(Date.now() + 86400000).toISOString(),
      }).expect(200)
    ).body.data;
    await db.client.person.update({ where: { id: person }, data: { visibility: 'PRIVATE' } });
    await http(third, 'patch', 'quotes/' + personal.id, {
      version: personal.version,
      notes: '修改说明',
    }).expect(403);
    await db.client.matchingRequest.update({
      where: { id: another.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    await app.get(Matching).expire();
    expect((await http(buyer, 'get', 'requests/' + another.id).expect(200)).body.data.status).toBe(
      'EXPIRED',
    );
  });
});
