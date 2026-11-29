import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { resolveText } from '../../common/i18n';
import { pageResult } from '../../common/pagination';
import { IndustryReport, Prisma } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { GraphAccess, GraphTx } from './graph-access';
import { schoolRecord } from './school-access';
import { annualYear, annualRange } from './annual-data';
import { communityText } from './community-rules';
import {
  IndustryReportInputDto,
  IndustryReportPatchDto,
  IndustryReportStatusDto,
  IndustryReportQueryDto,
} from './industry-reports.dto';
type Aggregate = { code: string; count: bigint | number; participants: bigint | number };
type Counts = {
  publicTeams: number;
  shows: number;
  gear: { code: string; count: number }[];
  requests: { code: string; count: number }[];
};
export function industryGroups(rows: Aggregate[], minimum: number) {
  return rows
    .filter((r) => Number(r.participants) >= minimum)
    .map((r) => ({ code: r.code, count: Number(r.count) }));
}
@Injectable()
export class IndustryReports {
  constructor(private readonly graph: GraphAccess) {}
  private run<T>(p: Principal | undefined, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    if (p) {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      return this.graph.run(p, fn, 'ecosystem_operations', write, 'yearbook');
    }
    return this.graph.db.client.$transaction(async (tx) => {
      await this.graph.feature(tx, 'yearbook');
      return fn(tx);
    });
  }
  private async row(tx: GraphTx, id: string) {
    const r = await tx.industryReport.findUnique({ where: { id } });
    if (!r) throw new BizException('NOT_FOUND');
    return r;
  }
  private async view(tx: GraphTx, r: IndustryReport, lang = 'zh-CN') {
    const data = r.data as unknown as Counts,
      [locales, gear, categories] = await Promise.all([
        tx.locale.findMany(),
        tx.gearCategory.findMany({ where: { code: { in: (data.gear ?? []).map((g) => g.code) } } }),
        tx.orgCategory.findMany({
          where: { code: { in: (data.requests ?? []).map((g) => g.code) } },
        }),
      ]);
    const groups = (
      rows: { code: string; count: number }[],
      names: { code: string; name: unknown }[],
    ) =>
      rows.map((g) => ({
        ...g,
        label: (() => {
          const name = names.find((n) => n.code === g.code)?.name;
          return typeof name === 'string'
            ? name
            : resolveText(name ?? { 'zh-CN': g.code }, lang, locales).value;
        })(),
      }));
    return {
      ...schoolRecord(r),
      year: r.year,
      title: r.title,
      summary: r.summary,
      minGroupSize: r.minGroupSize,
      status: r.status,
      ...(r.generatedAt ? { generatedAt: r.generatedAt.toISOString() } : {}),
      ...(r.publishedAt ? { publishedAt: r.publishedAt.toISOString() } : {}),
      publicTeams: data.publicTeams ?? 0,
      shows: data.shows ?? 0,
      gear: groups(data.gear ?? [], gear),
      requests: groups(data.requests ?? [], categories),
      methodology: lang.startsWith('zh')
        ? '平台登记样本，截至生成时间：公开乐团、报告年度公开节目、起用年不晚于报告年的已确认现用装备及报告年首次发布需求。装备按乐团/型号去重；分类须达到最低独立乐团或买方数，不展示小样本或个人明细。非全行业普查，现存状态不能重建历史全貌。'
        : 'Platform records as of generation: public teams, public season shows, verified equipment currently in use since no later than the report year, and requests first published in the year. Equipment is deduplicated by team/model. Categories require the minimum distinct teams or buyers; small groups and personal details are omitted. This is not an industry census or a reconstruction of historical state.',
    };
  }
  private async aggregate(tx: GraphTx, year: number, minGroupSize: number): Promise<Counts> {
    const range = annualRange(year),
      publicTeam = { status: 'PUBLISHED' as const, deletedAt: null, mergedIntoId: null };
    const [publicTeams, shows, gear, requests] = await Promise.all([
      tx.team.count({ where: { ...publicTeam, createdAt: { lt: range.lt } } }),
      tx.$queryRaw<
        { count: bigint }[]
      >`SELECT COUNT(*) AS count FROM shows s JOIN seasons se ON se.id=s.season_id JOIN teams t ON t.id=s.team_id WHERE s.status='PUBLISHED' AND s.deleted_at IS NULL AND s.merged_into_id IS NULL AND se.year=${year} AND se.status='PUBLISHED' AND se.deleted_at IS NULL AND t.status='PUBLISHED' AND t.deleted_at IS NULL AND t.merged_into_id IS NULL`,
      tx.$queryRaw<
        Aggregate[]
      >`SELECT g.category_code AS code, COUNT(DISTINCT CONCAT(tg.team_id,':',tg.gear_model_id)) AS count, COUNT(DISTINCT tg.team_id) AS participants FROM team_gear tg JOIN gear_models g ON g.id=tg.gear_model_id JOIN teams t ON t.id=tg.team_id JOIN gear_categories gc ON gc.code=g.category_code WHERE gc.enabled=1 AND tg.status='IN_USE' AND tg.verified=1 AND g.status='PUBLISHED' AND g.deleted_at IS NULL AND g.merged_into_id IS NULL AND t.status='PUBLISHED' AND t.deleted_at IS NULL AND t.merged_into_id IS NULL AND (tg.since_year<=${year} OR (tg.since_year IS NULL AND tg.created_at<${range.lt})) GROUP BY g.category_code ORDER BY g.category_code`,
      tx.$queryRaw<
        Aggregate[]
      >`SELECT category_code AS code, COUNT(*) AS count, COUNT(DISTINCT CONCAT(buyer_type,':',buyer_id)) AS participants FROM matching_requests WHERE published_at>=${range.gte} AND published_at<${range.lt} GROUP BY category_code ORDER BY category_code`,
    ]);
    return {
      publicTeams,
      shows: Number(shows[0]?.count ?? 0),
      gear: industryGroups(gear, minGroupSize),
      requests: industryGroups(requests, minGroupSize),
    };
  }
  list(p: Principal | undefined, q: IndustryReportQueryDto, id?: string) {
    return this.run(p, false, async (tx) => {
      if (id) {
        const r = p
          ? await this.row(tx, id)
          : await tx.industryReport.findFirst({
              where: { year: annualYear(id), status: 'PUBLISHED' },
            });
        if (!r) throw new BizException('NOT_FOUND');
        return this.view(tx, r, q.lang);
      }
      const where: Prisma.IndustryReportWhereInput = {
        ...(p ? (q.status ? { status: q.status } : {}) : { status: 'PUBLISHED' }),
        ...(q.q ? { title: { contains: q.q } } : {}),
      };
      const rows = await tx.industryReport.findMany({
        where,
        orderBy: { year: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      });
      return pageResult(
        await Promise.all(rows.map((r) => this.view(tx, r, q.lang))),
        await tx.industryReport.count({ where }),
        q,
      );
    });
  }
  save(
    p: Principal,
    input: IndustryReportInputDto | IndustryReportPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.run(p, true, async (tx) => {
      const old = id ? await this.row(tx, id) : null;
      if (old && old.version !== (input as IndustryReportPatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      const v = { ...old, ...input } as IndustryReportInputDto,
        year = annualYear(v.year),
        minGroupSize = v.minGroupSize ?? 5;
      if ((old && year !== old.year) || minGroupSize < 5 || minGroupSize > 100)
        throw new BizException('VALIDATION_FAILED');
      if (!old && (await tx.industryReport.count({ where: { year } })))
        throw new BizException('VERSION_CONFLICT');
      const data = {
        year,
        title: communityText(v.title, 200),
        summary: communityText(v.summary, 20000),
        minGroupSize,
        data: (await this.aggregate(tx, year, minGroupSize)) as unknown as Prisma.InputJsonValue,
        generatedAt: new Date(),
        publishedAt: null,
        status: 'DRAFT',
      };
      const r = old
        ? await tx.industryReport.update({
            where: { id: old.id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.industryReport.create({ data: { ...data, id: ulid() } });
      await this.graph.log(
        tx,
        p,
        actor,
        'industry_report.generate',
        'INDUSTRY_REPORT',
        r.id,
        old ? { version: old.version, status: old.status } : null,
        { version: r.version, year, minGroupSize, status: r.status },
      );
      return this.view(tx, r);
    });
  }
  status(p: Principal, id: string, input: IndustryReportStatusDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const old = await this.row(tx, id);
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (input.status === old.status || (input.status === 'PUBLISHED' && !old.generatedAt))
        throw new BizException('INVALID_STATE_TRANSITION');
      const r = await tx.industryReport.update({
        where: { id },
        data: {
          status: input.status,
          publishedAt: input.status === 'PUBLISHED' ? new Date() : null,
          version: { increment: 1 },
        },
      });
      await this.graph.log(
        tx,
        p,
        actor,
        'industry_report.status',
        'INDUSTRY_REPORT',
        id,
        { status: old.status },
        { status: r.status },
      );
      return this.view(tx, r);
    });
  }
}
