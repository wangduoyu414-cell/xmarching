import { Injectable } from '@nestjs/common';
import { BizException } from '../../common/errors/biz.exception';
import { Prisma } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { GraphAccess } from './graph-access';
import { MatchingAccess } from './matching-access';
import { analyticsEnabled, MEMBER_ACTIVITY_TYPES } from './activity-facts';
import { policyMinor } from './policies';
import { EcosystemMetrics, beijingDay, percent } from './metrics';
import { RETENTION_METRICS, teamRetention } from './metrics-v2';
import { ScopedMetricReportDto, ScopedMetricsQueryDto } from './operations.dto';
@Injectable()
export class ScopedMetrics {
  constructor(
    private readonly graph: GraphAccess,
    private readonly access: MatchingAccess,
    private readonly metrics: EcosystemMetrics,
  ) {}
  report(
    p: Principal,
    type: string,
    id: string,
    q: ScopedMetricsQueryDto,
  ): Promise<ScopedMetricReportDto> {
    if (!['TEAM', 'SCHOOL', 'ORG'].includes(type)) throw new BizException('VALIDATION_FAILED');
    return this.graph.run(
      p,
      async (tx) => {
        if (p.typ === 'user') {
          const user = await tx.user.findUniqueOrThrow({ where: { id: p.id } });
          if (policyMinor(user) || !(await this.access.owns(tx, p, type, id)))
            throw new BizException('FORBIDDEN');
          if (type !== 'TEAM')
            await this.graph.feature(tx, type === 'ORG' ? 'organizations' : 'schools');
        } else {
          const exists =
            type === 'TEAM'
              ? await tx.team.count({ where: { id, deletedAt: null, mergedIntoId: null } })
              : type === 'SCHOOL'
                ? await tx.school.count({ where: { id, status: 'ACTIVE', mergedIntoId: null } })
                : await tx.organization.count({
                    where: { id, deletedAt: null, mergedIntoId: null },
                  });
          if (!exists) throw new BizException('NOT_FOUND');
        }
        const now = new Date(),
          year = q.year ?? (await this.metrics.seasonFor(beijingDay(now), tx)),
          season = await this.metrics.seasonBounds(year, tx),
          previous = await this.metrics.seasonBounds(year - 1, tx);
        if (season.start >= now)
          throw new BizException('VALIDATION_FAILED', 400, { reason: 'SEASON_NOT_STARTED' });
        const end = new Date(Math.min(+now, +season.end)),
          values: Record<string, number> = {},
          labels: Record<string, string> = {};
        if (type === 'ORG') {
          const quotes = await tx.matchingQuote.count({
            where: {
              providerType: 'ORG',
              providerId: id,
              createdAt: { gte: season.start, lt: end },
            },
          });
          const awarded = await tx.matchingQuote.count({
            where: {
              providerType: 'ORG',
              providerId: id,
              createdAt: { gte: season.start, lt: end },
              deal: { is: { status: { not: 'CANCELLED' }, createdAt: { lt: end } } },
            },
          });
          const completed = await tx.matchingQuote.count({
            where: {
              providerType: 'ORG',
              providerId: id,
              createdAt: { gte: season.start, lt: end },
              deal: { is: { status: { in: ['COMPLETED', 'SETTLED'] }, createdAt: { lt: end } } },
            },
          });
          const [response] = await tx.$queryRaw<{ timely: bigint; total: bigint }[]>(
            Prisma.sql`SELECT COUNT(CASE WHEN q.created_at<=DATE_ADD(r.created_at, INTERVAL 7 DAY) THEN 1 END) AS timely,COUNT(*) AS total FROM matching_quotes q JOIN matching_requests r ON r.id=q.request_id WHERE q.provider_type='ORG' AND q.provider_id=${id} AND q.created_at>=${season.start} AND q.created_at<${end}`,
          );
          const money = await tx.matchingSettlement.aggregate({
            where: {
              providerId: id,
              status: 'SUCCEEDED',
              currency: 'CNY',
              settledAt: { gte: season.start, lt: end },
            },
            _sum: { grossAmount: true, commission: true, netAmount: true },
          });
          Object.assign(values, {
            org_quotes: quotes,
            org_awards: awarded,
            org_completed: completed,
            org_quote_conversion_rate: percent(awarded, quotes),
            org_seven_day_quote_rate: percent(Number(response.timely), Number(response.total)),
            org_gross_cny: money._sum.grossAmount ?? 0,
            org_commission_cny: money._sum.commission ?? 0,
            org_net_cny: money._sum.netAmount ?? 0,
          });
          Object.assign(labels, {
            org_quotes: '本季报价',
            org_awards: '本季报价中已选定且未取消',
            org_completed: '本季报价中已完成',
            org_quote_conversion_rate: '报价成交率（%）',
            org_seven_day_quote_rate: '需求发布 7 天内提交的报价占比（%）',
            org_gross_cny: '本季已结算成交额（人民币分）',
            org_commission_cny: '本季已结算佣金（人民币分）',
            org_net_cny: '本季已结算净额（人民币分）',
          });
        } else {
          const scope = type === 'TEAM' ? Prisma.sql`t.id=${id}` : Prisma.sql`t.school_id=${id}`;
          Object.assign(
            values,
            await teamRetention(tx, { start: season.start, end }, previous, scope),
          );
          Object.assign(labels, RETENTION_METRICS);
          const [r] = await tx.$queryRaw<
            { users: bigint; practice_days: bigint; lessons: bigint; homework: bigint }[]
          >(
            Prisma.sql`SELECT COUNT(DISTINCT e.user_id) AS users,COUNT(DISTINCT CASE WHEN e.type='checkin' THEN CONCAT(e.user_id,':',DATE(DATE_ADD(e.at,INTERVAL 8 HOUR))) END) AS practice_days,COUNT(DISTINCT CASE WHEN e.type='lesson_completed' THEN e.id END) AS lessons,COUNT(DISTINCT CASE WHEN e.type='homework_submitted' THEN e.id END) AS homework FROM activity_events e JOIN users u ON u.id=e.user_id WHERE e.origin='SERVER' AND e.type IN (${Prisma.join([...MEMBER_ACTIVITY_TYPES])}) AND e.at>=${season.start} AND e.at<${end} AND u.status='ACTIVE' AND EXISTS(SELECT 1 FROM activity_event_teams l JOIN teams t ON t.id=l.team_id WHERE l.event_id=e.id AND t.deleted_at IS NULL AND t.merged_into_id IS NULL AND ${scope})`,
          );
          Object.assign(values, {
            scope_active_users: Number(r.users),
            scope_practice_days: Number(r.practice_days),
            scope_lesson_completions: Number(r.lessons),
            scope_homework_submissions: Number(r.homework),
          });
          Object.assign(labels, {
            scope_active_users: '本季真实行为账号',
            scope_practice_days: '本季练习人天（北京日期去重）',
            scope_lesson_completions: '本季课节完成',
            scope_homework_submissions: '本季作业提交',
          });
        }
        return {
          scopeType: type as ScopedMetricReportDto['scopeType'],
          scopeId: id,
          available: true,
          featureEnabled: await analyticsEnabled(tx),
          from: beijingDay(season.start),
          to: beijingDay(new Date(+end - 1)),
          seasonYear: year,
          computedAt: now.toISOString(),
          metrics: Object.entries(labels).map(([key, label]) => ({
            key,
            label,
            value: values[key] ?? 0,
          })),
          series: [],
        };
      },
      'ecosystem_operations',
      false,
      'analytics',
    );
  }
}
