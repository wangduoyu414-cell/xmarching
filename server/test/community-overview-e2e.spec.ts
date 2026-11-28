import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { ulid } from 'ulid';
import { createApp } from '../src/bootstrap';
import { Db } from '../src/infra/prisma';
import { FeatureFlag } from '../src/generated/prisma/client';
import { contractRequest } from './support/openapi-contract';

describe('public community overview', () => {
  let app: INestApplication, db: Db;
  let http: ReturnType<typeof contractRequest>;
  const id = ulid(),
    teamId = ulid(),
    orgId = ulid();
  const keys = ['graph', 'organizations', 'claims', 'analytics', 'yearbook'];
  let flags: FeatureFlag[] = [],
    current: string[] = [],
    year: number;
  beforeAll(async () => {
    app = await createApp();
    db = app.get(Db);
    flags = await db.client.featureFlag.findMany({ where: { key: { in: keys } } });
    current = (await db.client.season.findMany({ where: { isCurrent: true } })).map((s) => s.id);
    const used = (await db.client.season.findMany({ select: { year: true } })).map((s) => s.year);
    year = Array.from({ length: 150 }, (_, i) => 2050 + i).find((y) => !used.includes(y))!;
    await db.client.season.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } });
    await db.client.season.create({
      data: {
        id,
        year,
        name: { 'zh-CN': '概览测试' },
        notice: {},
        scheduleNote: {},
        isCurrent: true,
        status: 'PUBLISHED',
      },
    });
    const now = Date.now();
    await db.client.seasonPhase.create({
      data: {
        id,
        year,
        phase: 'REVIEW',
        startsAt: new Date(now - 86400000),
        endsAt: new Date(now + 86400000),
        modules: [],
      },
    });
    await db.client.team.create({
      data: {
        id: teamId,
        slug: 'overview-' + id.toLowerCase(),
        name: { 'zh-CN': '概览乐团' },
        country: 'CN',
        city: {},
        type: 'OTHER',
        socials: [],
        status: 'PUBLISHED',
      },
    });
    await db.client.show.create({
      data: {
        id,
        teamId,
        seasonId: id,
        title: { 'zh-CN': '节目' },
        source: 'MANUAL',
        status: 'PUBLISHED',
      },
    });
    await db.client.organization.create({
      data: {
        id: orgId,
        slug: 'overview-' + id.toLowerCase(),
        name: { 'zh-CN': '机构' },
        type: 'OTHER',
        categories: [],
        regionCode: 'CN',
        status: 'PUBLISHED',
        claimStatus: 'CLAIMED',
      },
    });
    await db.client.claim.create({
      data: {
        id,
        subjectType: 'ORG',
        subjectId: orgId,
        claimantId: ulid(),
        evidenceFileIds: [],
        status: 'APPROVED',
        reviewedAt: new Date(),
      },
    });
    await db.client.metricSnapshot.create({
      data: {
        id,
        metric: 'north_star_teams',
        scope: 'PLATFORM',
        seasonYear: year,
        date: new Date('2026-11-28'),
        value: 7,
      },
    });
    await db.client.yearbook.create({ data: { year, entries: {}, publishedAt: new Date() } });
    await db.client.event.create({
      data: {
        id,
        slug: 'overview-' + id.toLowerCase(),
        seasonId: id,
        name: { 'zh-CN': '测试赛事', en: 'Test event' },
        summary: {},
        description: {},
        startAt: new Date('2026-11-29T02:00:00Z'),
        endAt: new Date('2026-11-29T04:00:00Z'),
        registrationClosesAt: new Date('2026-11-28T02:00:00Z'),
        timezone: 'America/New_York',
        country: 'US',
        city: {},
        venue: {},
        divisions: [],
        priceOverrides: {},
        allowInvitationLetter: false,
        notes: {},
        featured: false,
        status: 'PUBLISHED',
        seo: {},
      },
    });
    await app.init();
    http = contractRequest(app);
  });
  afterAll(async () => {
    try {
      if (!db) return;
      await db.client.event.deleteMany({ where: { id } });
      await db.client.yearbook.deleteMany({ where: { year } });
      await db.client.metricSnapshot.deleteMany({ where: { id } });
      await db.client.claim.deleteMany({ where: { id } });
      await db.client.organization.deleteMany({ where: { id: orgId } });
      await db.client.show.deleteMany({ where: { id } });
      await db.client.team.deleteMany({ where: { id: teamId } });
      await db.client.seasonPhase.deleteMany({ where: { id } });
      await db.client.season.deleteMany({ where: { id } });
      await db.client.season.updateMany({
        where: { id: { in: current } },
        data: { isCurrent: true },
      });
      for (const flag of flags)
        await db.client.featureFlag.update({
          where: { key: flag.key },
          data: { enabled: flag.enabled },
        });
    } finally {
      await app?.close();
    }
  });
  it('keeps unavailable counts null and exposes the published calendar in event time', async () => {
    await db.client.featureFlag.updateMany({
      where: { key: { in: keys } },
      data: { enabled: false },
    });
    const res = await http.get('/api/v1/community/overview?lang=en').expect(200);
    expect(res.headers['cache-control']).toContain('no-store');
    expect(res.body.data).toMatchObject({
      year,
      phase: { code: 'REVIEW', name: 'Season review' },
      yearbookPublished: false,
      counts: { activeTeams: null, shows: null, answeredQuestions: null, newOrgs: null },
      keyDates: [
        { date: '2026-11-27', label: 'Test event · Registration closes' },
        { date: '2026-11-28', label: 'Test event · Starts' },
      ],
    });
  });
  it('uses real snapshots and current public records, excluding withdrawn records immediately', async () => {
    await db.client.featureFlag.updateMany({
      where: { key: { in: keys } },
      data: { enabled: true },
    });
    const res = await http.get('/api/v1/community/overview').expect(200);
    expect(res.body.data).toMatchObject({
      counts: { activeTeams: 7, shows: 1, answeredQuestions: null, newOrgs: 1 },
      activeTeamsAsOf: '2026-11-28',
      yearbookPublished: true,
    });
    await db.client.team.update({ where: { id: teamId }, data: { deletedAt: new Date() } });
    await db.client.organization.update({ where: { id: orgId }, data: { status: 'DRAFT' } });
    await db.client.event.update({ where: { id }, data: { status: 'DRAFT' } });
    await db.client.metricSnapshot.delete({ where: { id } });
    const hidden = await http.get('/api/v1/community/overview').expect(200);
    expect(hidden.body.data).toMatchObject({
      counts: { activeTeams: null, shows: 0, answeredQuestions: null, newOrgs: 0 },
      activeTeamsAsOf: null,
      keyDates: [],
    });
  });
});
