import {
  RETENTION_METRICS,
  GOVERNANCE_METRICS,
  OPS_METRICS,
  teamRetention,
  governanceMetrics,
  operationsMetrics,
} from './metrics-v2';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Jobs } from '../../jobs/jobs';
import { Prisma } from '../../generated/prisma/client';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { lockConfiguration } from '../site/configuration';
import { analyticsEnabled, MEMBER_ACTIVITY_TYPES } from './activity-facts';
import { ACTIVITY_EVENTS } from './activity.catalog';
import { requireOperator } from './operations';
import { MetricsQueryDto, MetricReportDto } from './operations.dto';

const DAY = 86400000;
export const PERSONA_METRIC_LABELS: Record<string, string> = {
  STUDENT: '学员',
  PARENT: '家长',
  TEACHER: '老师',
  COACH: '教练',
  CHOREOGRAPHER: '编导',
  ARRANGER: '编曲',
  PERFORMER: '表演者',
  EXPERT: '专家',
  JUDGE: '裁判',
  ORG_MEMBER: '机构成员',
  ENTHUSIAST: '爱好者',
};
export const NORTH_METRICS: Record<string, string> = {
  north_star_teams: '赛季活跃乐团',
  season_updated_teams: '本赛季档案有更新的乐团',
  member_active_teams_30d: '近 30 天成员活跃乐团',
  claims_approved: '本赛季认领通过数',
  lesson_starts: '本赛季课程开始次数',
  lesson_completions: '本赛季课节完成数',
  learning_users: '本赛季学习账号数',
};
export const COHORT_METRICS: Record<string, string> = {
  cohort_current_users: '本赛季注册账号',
  cohort_current_active: '本赛季注册且有真实行为的账号',
  cohort_current_active_rate: '本赛季新账号活跃率（%）',
  cohort_previous_users: '上赛季注册账号',
  cohort_previous_returned: '上赛季注册且本季回访账号',
  cohort_previous_return_rate: '上赛季账号本季回访率（%）',
};
export function beijingDay(now = new Date()) {
  return new Date(+now + 8 * 3600000).toISOString().slice(0, 10);
}
export function dayStart(day: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new BizException('VALIDATION_FAILED');
  const date = new Date(day + 'T00:00:00+08:00');
  if (!Number.isFinite(+date) || beijingDay(date) !== day)
    throw new BizException('VALIDATION_FAILED');
  return date;
}
export function yesterday(now = new Date()) {
  return beijingDay(new Date(+now - DAY));
}
export function fallbackSeasonYear(day: string) {
  const year = Number(day.slice(0, 4));
  return year + (Number(day.slice(5, 7)) >= 12 ? 1 : 0);
}
export const percent = (part: number, total: number) =>
  total ? Math.round((part / total) * 10000) / 100 : 0;

type Tx = Prisma.TransactionClient;
@Injectable()
export class EcosystemMetrics implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly jobs: Jobs,
    private readonly audit: Audit,
  ) {
    jobs.register('analytics.daily', async () => {
      if (!(await analyticsEnabled(this.db.client))) return { skipped: 'FEATURE_DISABLED' };
      return this.compute(yesterday());
    });
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('analytics.daily', '15 0 * * *');
  }
  async seasonFor(day: string, tx: Tx = this.db.client) {
    const instant = dayStart(day);
    const phase = await tx.seasonPhase.findFirst({
      where: { startsAt: { lte: instant }, endsAt: { gt: instant } },
    });
    if (phase) return phase.year;
    const year = fallbackSeasonYear(day),
      bounds = await this.seasonBounds(year, tx);
    if (instant < bounds.start || instant >= bounds.end)
      throw new BizException('INVALID_STATE_TRANSITION', 422, {
        reason: 'SEASON_CALENDAR_GAP',
        date: day,
      });
    return year;
  }
  async seasonBounds(year: number, tx: Tx = this.db.client) {
    const bounds = await tx.seasonPhase.aggregate({
      where: { year },
      _min: { startsAt: true },
      _max: { endsAt: true },
    });
    return {
      start: bounds._min.startsAt ?? dayStart(`${year - 1}-12-01`),
      end: bounds._max.endsAt ?? dayStart(`${year}-12-01`),
    };
  }
  async compute(day: string, actor?: AuditActor, now = new Date()) {
    const start = dayStart(day),
      dayEnd = new Date(+start + DAY);
    if (day > yesterday(now) || Number(day.slice(0, 4)) < 2000)
      throw new BizException('VALIDATION_FAILED', 400, {
        reason: 'Only completed Beijing business days can be computed',
      });
    return this.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        if (actor) await requireOperator(tx, actor.adminId, true);
        if (!(await analyticsEnabled(tx)))
          throw new BizException('FEATURE_DISABLED', 403, { feature: 'analytics' });
        const year = await this.seasonFor(day, tx),
          season = await this.seasonBounds(year, tx),
          previous = await this.seasonBounds(year - 1, tx);
        const end = new Date(Math.min(+dayEnd, +season.end));
        const since30 = new Date(+end - 30 * DAY),
          since7 = new Date(+end - 7 * DAY),
          types = Prisma.join([...MEMBER_ACTIVITY_TYPES]);
        const count = async (query: Prisma.Sql) =>
          Number((await tx.$queryRaw<{ value: bigint }[]>(query))[0]?.value ?? 0n);
        const values: Record<string, number> = {};
        const updateCondition = Prisma.sql`EXISTS(SELECT 1 FROM team_activity_changes c WHERE c.team_id=t.id AND c.at>=${season.start} AND c.at<${end})`;
        const memberCondition = Prisma.sql`EXISTS(SELECT 1 FROM activity_event_teams l JOIN activity_events e ON e.id=l.event_id JOIN users u ON u.id=e.user_id WHERE l.team_id=t.id AND e.origin='SERVER' AND e.type IN (${types}) AND e.at>=${since30} AND e.at<${end} AND u.status='ACTIVE')`;
        values.north_star_teams = await count(
          Prisma.sql`SELECT COUNT(*) AS value FROM teams t WHERE t.deleted_at IS NULL AND t.status='PUBLISHED' AND ${updateCondition} AND ${memberCondition}`,
        );
        values.season_updated_teams = await count(
          Prisma.sql`SELECT COUNT(*) AS value FROM teams t WHERE t.deleted_at IS NULL AND t.status='PUBLISHED' AND ${updateCondition}`,
        );
        values.member_active_teams_30d = await count(
          Prisma.sql`SELECT COUNT(*) AS value FROM teams t WHERE t.deleted_at IS NULL AND t.status='PUBLISHED' AND ${memberCondition}`,
        );
        for (const [metric, type] of [
          ['claims_approved', 'claim_approved'],
          ['lesson_starts', 'lesson_started'],
          ['lesson_completions', 'lesson_completed'],
        ] as const)
          values[metric] = await tx.activityEvent.count({
            where: { type, origin: 'SERVER', at: { gte: season.start, lt: end } },
          });
        values.learning_users = await count(
          Prisma.sql`SELECT COUNT(DISTINCT e.user_id) AS value FROM activity_events e JOIN users u ON u.id=e.user_id WHERE e.type IN (${Prisma.join([...ACTIVITY_EVENTS.learning])}) AND e.origin='SERVER' AND e.at>=${season.start} AND e.at<${end} AND u.status='ACTIVE'`,
        );
        const roles = await tx.$queryRaw<
          { persona: string; total: bigint; active: bigint }[]
        >(Prisma.sql`
    SELECT p.persona, COUNT(DISTINCT u.id) AS total,
    COUNT(DISTINCT CASE WHEN EXISTS(SELECT 1 FROM activity_events e WHERE e.user_id=u.id AND e.origin='SERVER' AND e.type IN (${types}) AND e.at>=${since7} AND e.at<${end}) THEN u.id END) AS active
    FROM user_personas p JOIN users u ON u.id=p.user_id
    WHERE p.status<>'REVOKED' AND u.status='ACTIVE' AND p.created_at<${end} AND u.created_at<${end} GROUP BY p.persona`);
        for (const persona of Object.keys(PERSONA_METRIC_LABELS)) {
          const role = roles.find((r) => r.persona === persona);
          const total = Number(role?.total ?? 0),
            active = Number(role?.active ?? 0);
          values[`role_${persona}_total`] = total;
          values[`role_${persona}_active_7d`] = active;
          values[`role_${persona}_rate`] = percent(active, total);
        }
        for (const [name, bounds] of [
          ['current', season],
          ['previous', previous],
        ] as const) {
          const total = await tx.user.count({
            where: {
              status: 'ACTIVE',
              createdAt: { gte: bounds.start, lt: name === 'current' ? end : bounds.end },
            },
          });
          const active = await count(
            Prisma.sql`SELECT COUNT(*) AS value FROM users u WHERE u.status='ACTIVE' AND u.created_at>=${bounds.start} AND u.created_at<${name === 'current' ? end : bounds.end} AND EXISTS(SELECT 1 FROM activity_events e WHERE e.user_id=u.id AND e.origin='SERVER' AND e.type IN (${types}) AND e.at>=${season.start} AND e.at<${end})`,
          );
          values[`cohort_${name}_users`] = total;
          values[name === 'current' ? 'cohort_current_active' : 'cohort_previous_returned'] =
            active;
          values[
            name === 'current' ? 'cohort_current_active_rate' : 'cohort_previous_return_rate'
          ] = percent(active, total);
        }
        Object.assign(
          values,
          await teamRetention(tx, { start: season.start, end }, previous),
          await governanceMetrics(tx, season.start, end),
          await operationsMetrics(tx, season.start, end),
        );
        const date = new Date(day + 'T00:00:00Z');
        // A calendar correction moves this day's facts to their newly resolved season.
        const reassigned = await tx.metricSnapshot.deleteMany({
          where: {
            scope: 'PLATFORM',
            date,
            metric: { in: Object.keys(values) },
            seasonYear: { not: year },
          },
        });
        for (const [metric, value] of Object.entries(values))
          await tx.metricSnapshot.upsert({
            where: {
              metric_scope_date_seasonYear: { metric, scope: 'PLATFORM', date, seasonYear: year },
            },
            create: {
              id: ulid(),
              metric,
              scope: 'PLATFORM',
              date,
              seasonYear: year,
              value,
              computedAt: now,
            },
            update: { value, computedAt: now },
          });
        if (actor)
          await this.audit.write(
            {
              ...actor,
              action: 'metrics.recompute',
              resourceType: 'metric_snapshots',
              resourceId: day,
              after: {
                seasonYear: year,
                snapshots: Object.keys(values).length,
                reassignedSnapshots: reassigned.count,
              },
            },
            tx,
          );
        return { date: day, seasonYear: year, snapshots: Object.keys(values).length };
      },
      { isolationLevel: 'RepeatableRead', timeout: 30000 },
    );
  }
  async report(
    kind: 'north-star' | 'cohorts' | 'roles' | 'retention' | 'governance' | 'operations',
    query: MetricsQueryDto,
  ): Promise<MetricReportDto> {
    const year = query.year ?? (await this.seasonFor(yesterday())),
      season = await this.seasonBounds(year);
    const lastSeasonDay = beijingDay(new Date(+season.end - 1));
    const latestDay = lastSeasonDay < yesterday() ? lastSeasonDay : yesterday();
    const to = query.to ?? latestDay,
      from = query.from ?? beijingDay(new Date(+dayStart(to) - 29 * DAY));
    if (
      dayStart(from) > dayStart(to) ||
      +dayStart(to) - +dayStart(from) > 365 * DAY ||
      to > yesterday()
    )
      throw new BizException('VALIDATION_FAILED');
    const labels: Record<string, string> =
      kind === 'retention'
        ? RETENTION_METRICS
        : kind === 'governance'
          ? GOVERNANCE_METRICS
          : kind === 'operations'
            ? OPS_METRICS
            : kind === 'north-star'
              ? NORTH_METRICS
              : kind === 'cohorts'
                ? COHORT_METRICS
                : Object.fromEntries(
                    Object.entries(PERSONA_METRIC_LABELS).flatMap(([key, label]) => [
                      [`role_${key}_total`, `${label}身份账号`],
                      [`role_${key}_active_7d`, `${label}近 7 天活跃账号`],
                      [`role_${key}_rate`, `${label}周活跃率（%）`],
                    ]),
                  );
    const rows = await this.db.client.metricSnapshot.findMany({
      where: {
        scope: 'PLATFORM',
        seasonYear: year,
        metric: { in: Object.keys(labels) },
        date: { gte: new Date(from + 'T00:00:00Z'), lte: new Date(to + 'T00:00:00Z') },
      },
      orderBy: [{ date: 'asc' }, { metric: 'asc' }],
    });
    const dates = [...new Set(rows.map((r) => r.date.toISOString().slice(0, 10)))];
    const series = dates.map((date) => ({
      date,
      metrics: Object.entries(labels).map(([key, label]) => ({
        key,
        label,
        value: Number(
          rows.find((r) => r.metric === key && r.date.toISOString().startsWith(date))?.value ?? 0,
        ),
      })),
    }));
    const latest = series.at(-1);
    return {
      from,
      to,
      seasonYear: year,
      available: !!latest,
      featureEnabled: await analyticsEnabled(this.db.client),
      ...(latest ? { snapshotDate: latest.date } : {}),
      metrics: latest?.metrics ?? [],
      series,
      ...(latest
        ? {
            computedAt: new Date(
              Math.max(
                ...rows
                  .filter((r) => r.date.toISOString().startsWith(latest.date))
                  .map((r) => +r.computedAt),
              ),
            ).toISOString(),
          }
        : {}),
    };
  }
}
