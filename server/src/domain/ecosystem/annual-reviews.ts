import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { AnnualReview, Prisma } from '../../generated/prisma/client';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { RateLimit } from '../../common/redis-tools';
import { Providers } from '../../infra/providers';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { lockAccount } from '../auth/account-state';
import { Files } from '../files/files';
import { lockConfiguration } from '../site/configuration';
import { GraphAccess, GraphTx } from './graph-access';
import {
  AnnualReviewDto,
  AnnualReviewGenerateDto,
  YearbookDto,
  YearbookTeamPatchDto,
} from './graph.dto';
import { PlanListQueryDto } from './shared.dto';
import {
  AnnualData,
  AnnualSources,
  annualData,
  annualMetric,
  annualReady,
  annualSources,
  annualYear,
  yearbookEntries,
} from './annual-data';
import { annualPdf } from './annual-export';

type PublishedEntry = { id: string; caption: string | null; coverFileId: string | null };

@Injectable()
export class AnnualReviews implements OnApplicationBootstrap {
  constructor(
    private readonly access: GraphAccess,
    private readonly files: Files,
    private readonly providers: Providers,
    private readonly jobs: Jobs,
    private readonly rate: RateLimit,
  ) {
    jobs.register('annual.reviews', () => this.generateDue());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('annual.reviews', '0 3 * 12 *');
  }
  private run<T>(p: Principal, fn: (tx: GraphTx) => Promise<T>, write = false) {
    return this.access.run(p, fn, 'ecosystem_claims', write, 'yearbook');
  }
  limitExport(key: string) {
    return this.rate.check('annual-export:' + key, 10, 60000);
  }
  async subjects(p: Principal, q: PlanListQueryDto) {
    if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
    return this.run(p, async (tx) => {
      const type = q.targetType ?? 'TEAM',
        args = { take: 50, orderBy: { id: 'asc' as const } };
      const label = (value: unknown) => {
        if (typeof value === 'string') return value;
        const map = value as Record<string, string>;
        return map?.['zh-CN'] ?? map?.en ?? Object.values(map ?? {})[0] ?? '';
      };
      if (type === 'USER')
        return (
          await tx.user.findMany({
            ...args,
            where: { status: 'ACTIVE', nickname: q.q ? { contains: q.q } : undefined },
          })
        ).map((r) => ({ id: r.id, name: r.nickname }));
      if (type === 'PERSON')
        return (
          await tx.person.findMany({
            ...args,
            where: {
              deletedAt: null,
              mergedIntoId: null,
              displayName: q.q ? { contains: q.q } : undefined,
            },
          })
        ).map((r) => ({ id: r.id, name: r.displayName }));
      const where = {
        deletedAt: null,
        mergedIntoId: null,
        ...(q.q ? { name: { path: '$."zh-CN"', string_contains: q.q } } : {}),
      };
      if (type === 'TEAM')
        return (await tx.team.findMany({ ...args, where })).map((r) => ({
          id: r.id,
          name: label(r.name),
        }));
      if (type === 'ORG')
        return (await tx.organization.findMany({ ...args, where })).map((r) => ({
          id: r.id,
          name: label(r.name),
        }));
      throw new BizException('VALIDATION_FAILED');
    });
  }
  private async save(
    tx: GraphTx,
    type: AnnualReviewDto['subjectType'],
    id: string,
    year: number,
    s: AnnualSources,
  ) {
    if (type === 'USER') await lockAccount(tx, id, { active: true });
    const data = await annualData(tx, type, id, year, s);
    const row = await tx.annualReview.upsert({
      where: { subjectType_subjectId_year: { subjectType: type, subjectId: id, year } },
      create: {
        id: ulid(),
        subjectType: type,
        subjectId: id,
        year,
        data: data as unknown as Prisma.InputJsonObject,
        generatedAt: new Date(),
      },
      update: {
        data: data as unknown as Prisma.InputJsonObject,
        generatedAt: new Date(),
        version: { increment: 1 },
      },
    });
    if (type === 'TEAM') await this.touchDraft(tx, year);
    return row;
  }
  private touchDraft(tx: GraphTx, year: number) {
    return tx.yearbook.upsert({
      where: { year },
      create: { year, entries: [] },
      update: { version: { increment: 1 } },
    });
  }
  private async cover(tx: GraphTx, id?: string | null) {
    if (!id) return undefined;
    const file = await tx.file.findFirst({
      where: { id, bucket: 'PUBLIC', status: 'READY', mime: { startsWith: 'image/' } },
    });
    return file ? { id, url: this.providers.storage.publicUrl(file.objectKey) } : undefined;
  }
  private async view(tx: GraphTx, row: AnnualReview, data?: AnnualData): Promise<AnnualReviewDto> {
    const cover = await this.cover(tx, row.coverFileId);
    return {
      id: row.id,
      subjectType: row.subjectType as AnnualReviewDto['subjectType'],
      subjectId: row.subjectId,
      year: row.year,
      version: row.version,
      ...(data ?? (row.data as unknown as AnnualData)),
      generatedAt: row.generatedAt.toISOString(),
      ...(row.caption ? { caption: row.caption } : {}),
      ...(cover ? { cover } : {}),
    };
  }
  async generate(p: Principal, input: AnnualReviewGenerateDto, actor: AuditActor) {
    if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
    const year = annualYear(input.year);
    return this.run(
      p,
      async (tx) => {
        const row = await this.save(
          tx,
          input.subjectType,
          input.subjectId,
          year,
          await annualSources(tx, year),
        );
        await this.access.log(tx, p, actor, 'annual.generate', 'annual_reviews', row.id, null, {
          subjectType: row.subjectType,
          subjectId: row.subjectId,
          year,
        });
        return this.view(tx, row);
      },
      true,
    );
  }
  async generateBook(p: Principal, rawYear: string, actor: AuditActor) {
    if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
    const year = annualYear(rawYear);
    return this.run(
      p,
      async (tx) => {
        const s = await annualSources(tx, year);
        for (const team of yearbookEntries(s, new Set()).teams)
          await this.save(tx, 'TEAM', team.id, year, s);
        await tx.yearbook.upsert({ where: { year }, create: { year, entries: [] }, update: {} });
        await this.access.log(tx, p, actor, 'yearbook.generate', 'yearbooks', String(year), null, {
          year,
        });
        return this.book(tx, year, true);
      },
      true,
    );
  }
  async list(p: Principal, q: PlanListQueryDto) {
    if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
    return this.run(p, async (tx) => {
      const where = {
        year: q.year == null ? undefined : annualYear(q.year),
        subjectType: q.targetType,
        subjectId: q.targetId,
      };
      const [rows, total] = await Promise.all([
        tx.annualReview.findMany({
          where,
          orderBy: [{ year: 'desc' }, { id: 'asc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.annualReview.count({ where }),
      ]);
      return pageResult(await Promise.all(rows.map((r) => this.view(tx, r))), total, q);
    });
  }
  private async own(tx: GraphTx, p: Principal, type: string, id: string) {
    if (type === 'USER') {
      if (p.id !== id) throw new BizException('NOT_FOUND');
    } else if (type === 'TEAM') await this.access.manageTeam(tx, p, id);
    else if (type === 'ORG') {
      if (!(await this.access.orgAllowed(tx, p, id))) throw new BizException('NOT_FOUND');
    } else if (type === 'PERSON') {
      if (
        !(await tx.person.count({
          where: { id, userId: p.id, deletedAt: null, mergedIntoId: null },
        }))
      )
        throw new BizException('NOT_FOUND');
    } else throw new BizException('VALIDATION_FAILED');
  }
  async mine(p: Principal, rawYear: string, q: PlanListQueryDto, language = 'zh-CN') {
    const year = annualYear(rawYear),
      type = (q.targetType ?? 'USER') as AnnualReviewDto['subjectType'],
      id = q.targetId ?? p.id;
    return this.run(p, async (tx) => {
      await this.own(tx, p, type, id);
      const existing = await tx.annualReview.findUnique({
        where: { subjectType_subjectId_year: { subjectType: type, subjectId: id, year } },
      });
      if (!existing && !annualReady(year)) throw new BizException('NOT_FOUND');
      const s = await annualSources(tx, year, language);
      const row = existing ?? (await this.save(tx, type, id, year, s));
      return this.view(tx, row, await annualData(tx, type, id, year, s));
    });
  }
  async detail(p: Principal, id: string) {
    if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
    return this.run(p, async (tx) => {
      const row = await tx.annualReview.findUnique({ where: { id } });
      if (!row) throw new BizException('NOT_FOUND');
      return this.view(tx, row);
    });
  }
  async editTeam(
    p: Principal,
    teamId: string,
    rawYear: string,
    input: YearbookTeamPatchDto,
    actor: AuditActor,
  ) {
    const year = annualYear(rawYear);
    return this.run(
      p,
      async (tx) => {
        if (p.typ === 'user') {
          await this.access.manageTeam(tx, p, teamId);
          if (
            !(await tx.claim.count({
              where: { subjectType: 'TEAM', subjectId: teamId, status: 'APPROVED' },
            }))
          )
            throw new BizException('FORBIDDEN');
        }
        const old = await tx.annualReview.findUnique({
          where: { subjectType_subjectId_year: { subjectType: 'TEAM', subjectId: teamId, year } },
        });
        if (!old) throw new BizException('NOT_FOUND');
        if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
        if (input.coverFileId && input.coverFileId !== old.coverFileId) {
          const file = await this.files.reference(tx, p, input.coverFileId, ['YEARBOOK_COVER']);
          if (file.bucket !== 'PUBLIC') throw new BizException('VALIDATION_FAILED');
        }
        const row = await tx.annualReview.update({
          where: { id: old.id },
          data: {
            ...(input.caption !== undefined ? { caption: input.caption?.trim() || null } : {}),
            ...(input.coverFileId !== undefined ? { coverFileId: input.coverFileId } : {}),
            version: { increment: 1 },
          },
        });
        await this.touchDraft(tx, year);
        await this.access.log(
          tx,
          p,
          actor,
          'annual.edit_team',
          'annual_reviews',
          row.id,
          { caption: old.caption, coverFileId: old.coverFileId },
          { caption: row.caption, coverFileId: row.coverFileId },
        );
        return this.view(tx, row);
      },
      true,
    );
  }
  private async book(
    tx: GraphTx,
    year: number,
    preview: boolean,
    language = 'zh-CN',
  ): Promise<YearbookDto> {
    const book = await tx.yearbook.findUnique({ where: { year } });
    if (!preview && !book?.publishedAt) throw new BizException('NOT_FOUND');
    const entries = (book?.entries ?? []) as PublishedEntry[],
      s = await annualSources(tx, year, language);
    const rows = await tx.annualReview.findMany({
      where: {
        year,
        subjectType: 'TEAM',
        ...(preview ? {} : { id: { in: entries.map((e) => e.id) } }),
        subjectId: { in: s.teams.map((t) => t.id) },
      },
      orderBy: { subjectId: 'asc' },
    });
    const reviews = await Promise.all(
      rows.map(async (row) => {
        const entry = preview ? row : entries.find((e) => e.id === row.id)!;
        return this.view(
          tx,
          { ...row, caption: entry.caption, coverFileId: entry.coverFileId },
          await annualData(tx, 'TEAM', row.subjectId, year, s),
        );
      }),
    );
    const sections = yearbookEntries(s, new Set(reviews.map((r) => r.subjectId)));
    return {
      year,
      version: book?.version ?? 0,
      status: book?.publishedAt ? 'PUBLISHED' : 'DRAFT',
      title: `${year} ${s.lang.startsWith('zh') ? '行进艺术年鉴' : 'Marching arts yearbook'}`,
      reviews,
      ...sections,
      metrics: [
        annualMetric('events', sections.events.length, '赛事', 'Events', s.lang),
        annualMetric('teams', sections.teams.length, '乐团', 'Teams', s.lang),
        annualMetric('shows', sections.shows.length, '节目', 'Shows', s.lang),
        annualMetric(
          'awards',
          sections.results.filter((r) => !!r.award).length,
          '获奖记录',
          'Awards',
          s.lang,
        ),
      ],
      ...(book?.publishedAt ? { publishedAt: book.publishedAt.toISOString() } : {}),
    };
  }
  async yearbook(p: Principal | undefined, rawYear: string, language = 'zh-CN') {
    const year = annualYear(rawYear);
    if (p?.typ === 'admin') return this.run(p, (tx) => this.book(tx, year, true, language));
    return this.access.db.client.$transaction(
      async (tx) => {
        await this.access.feature(tx, 'yearbook');
        await this.access.feature(tx, 'graph');
        return this.book(tx, year, false, language);
      },
      { isolationLevel: 'RepeatableRead', timeout: 30000 },
    );
  }
  async team(rawYear: string, id: string, language = 'zh-CN') {
    const book = await this.yearbook(undefined, rawYear, language),
      row = book.reviews.find((r) => r.subjectId === id);
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  async publish(
    p: Principal,
    rawYear: string,
    version: number,
    actor: AuditActor,
    hide = false,
    reason?: string,
  ) {
    if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
    const year = annualYear(rawYear);
    return this.run(
      p,
      async (tx) => {
        const old = await tx.yearbook.findUnique({ where: { year } });
        if ((old?.version ?? 0) !== version) throw new BizException('VERSION_CONFLICT');
        if (hide && (!old?.publishedAt || !reason?.trim()))
          throw new BizException('VALIDATION_FAILED');
        const preview = await this.book(tx, year, true);
        if (!hide && !preview.reviews.length)
          throw new BizException('INVALID_STATE_TRANSITION', 422, {
            reason: '请先生成至少一支公开乐团的年度回顾',
          });
        const entries = preview.reviews.map((r) => ({
          id: r.id,
          caption: r.caption ?? null,
          coverFileId: r.cover?.id ?? null,
        }));
        const row = await tx.yearbook.upsert({
          where: { year },
          create: { year, entries, publishedAt: hide ? null : new Date(), updatedBy: p.id },
          update: {
            entries,
            publishedAt: hide ? null : new Date(),
            updatedBy: p.id,
            version: { increment: 1 },
          },
        });
        await this.access.log(
          tx,
          p,
          actor,
          hide ? 'yearbook.hide' : 'yearbook.publish',
          'yearbooks',
          String(year),
          old,
          row,
          reason,
        );
        return this.book(tx, year, true);
      },
      true,
    );
  }
  async generateDue(now = new Date()) {
    const date = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Shanghai' }).format(now);
    if (
      date.slice(5, 7) !== '12' ||
      !(await this.access.db.client.featureFlag.findUnique({ where: { key: 'yearbook' } }))?.enabled
    )
      return;
    const year = Number(date.slice(0, 4));
    const sources = await this.access.db.client.$transaction((tx) => annualSources(tx, year));
    for (const type of ['USER', 'TEAM', 'PERSON', 'ORG'] as const) {
      let after = '';
      for (;;) {
        const base = { id: { gt: after } },
          args = { take: 100, orderBy: { id: 'asc' as const }, select: { id: true } };
        const rows =
          type === 'USER'
            ? await this.access.db.client.user.findMany({
                ...args,
                where: { ...base, status: 'ACTIVE' },
              })
            : type === 'TEAM'
              ? await this.access.db.client.team.findMany({
                  ...args,
                  where: { ...base, deletedAt: null, mergedIntoId: null, status: 'PUBLISHED' },
                })
              : type === 'PERSON'
                ? await this.access.db.client.person.findMany({
                    ...args,
                    where: { ...base, deletedAt: null, mergedIntoId: null },
                  })
                : await this.access.db.client.organization.findMany({
                    ...args,
                    where: { ...base, deletedAt: null, mergedIntoId: null },
                  });
        if (!rows.length) break;
        for (const { id } of rows)
          await this.access.db.client.$transaction(
            async (tx) => {
              await lockConfiguration(tx);
              if (!(await tx.featureFlag.findUnique({ where: { key: 'yearbook' } }))?.enabled)
                return;
              try {
                await this.save(tx, type, id, year, sources);
              } catch (e) {
                if (
                  !(e instanceof BizException) ||
                  ![
                    'NOT_FOUND',
                    'UNAUTHENTICATED',
                    'ACCOUNT_DISABLED',
                    'ACCOUNT_DELETION_PENDING',
                  ].includes(e.code)
                )
                  throw e;
              }
            },
            { isolationLevel: 'ReadCommitted', timeout: 30000 },
          );
        after = rows.at(-1)!.id;
      }
    }
  }
  async pdf(value: AnnualReviewDto | YearbookDto) {
    return annualPdf(value, async (id) => {
      const file = await this.access.db.client.file.findFirst({
        where: { id, status: 'READY', bucket: 'PUBLIC', mime: { startsWith: 'image/' } },
      });
      if (!file) return undefined;
      return this.providers.storage.readRange(file.bucket, file.objectKey, 0, file.size - 1);
    });
  }
}
