import { Prisma } from '../../generated/prisma/client';
import { MEMBER_ACTIVITY_TYPES } from './activity-facts';
type Tx = Prisma.TransactionClient;
type Bounds = { start: Date; end: Date };
const ratio = (part: number, total: number) =>
  total ? Math.round((part / total) * 10000) / 100 : 0;
const round = (value: unknown) => Math.round(Number(value ?? 0) * 100) / 100;
export const RETENTION_METRICS = {
  retention_previous_teams: '上赛季活跃乐团',
  retention_current_teams: '本赛季活跃乐团',
  retention_returned_teams: '两季均活跃乐团',
  retention_team_rate: '乐团续季率（%）',
};
export const GOVERNANCE_METRICS = {
  governance_reports: '本季举报',
  governance_valid_reports: '已确认有效举报',
  governance_cases: '本季审核案件',
  governance_resolved: '已裁定案件',
  governance_mean_hours: '裁定平均处理时长（小时）',
  governance_sanctions: '本季处罚记录',
  governance_appeals: '本季申诉',
  governance_minor_cases: '涉及当前未成年账号的案件',
};
export const OPS_METRICS = {
  ops_created: '本季新增待办',
  ops_closed: '本季完成或关闭待办',
  ops_backlog: '未结待办',
  ops_overdue: '逾期待办',
  ops_mean_hours: '待办平均处理时长（小时）',
  ops_oldest_hours: '最久未结待办（小时）',
};
export function retentionValues(previous: number, current: number, returned: number) {
  return {
    retention_previous_teams: previous,
    retention_current_teams: current,
    retention_returned_teams: returned,
    retention_team_rate: ratio(returned, previous),
  };
}
// Whole-season activity, independent of daily browser visits; only server facts count.
export async function teamRetention(
  tx: Tx,
  current: Bounds,
  previous: Bounds,
  scope = Prisma.sql`1=1`,
) {
  const active = (b: Bounds) =>
    Prisma.sql`EXISTS(SELECT 1 FROM team_activity_changes c WHERE c.team_id=t.id AND c.at>=${b.start} AND c.at<${b.end}) AND EXISTS(SELECT 1 FROM activity_event_teams l JOIN activity_events e ON e.id=l.event_id JOIN users u ON u.id=e.user_id WHERE l.team_id=t.id AND e.origin='SERVER' AND e.type IN (${Prisma.join([...MEMBER_ACTIVITY_TYPES])}) AND e.at>=${b.start} AND e.at<${b.end} AND u.status='ACTIVE')`;
  const [r] = await tx.$queryRaw<{ previous: bigint; current: bigint; returned: bigint }[]>(
    Prisma.sql`SELECT COALESCE(SUM(p),0) AS previous,COALESCE(SUM(c),0) AS current,COALESCE(SUM(p AND c),0) AS returned FROM (SELECT (${active(previous)}) AS p,(${active(current)}) AS c FROM teams t WHERE t.deleted_at IS NULL AND t.merged_into_id IS NULL AND t.status='PUBLISHED' AND ${scope}) eligible`,
  );
  return retentionValues(Number(r.previous), Number(r.current), Number(r.returned));
}
export async function governanceMetrics(tx: Tx, start: Date, end: Date) {
  const [cases] = await tx.$queryRaw<
    { total: bigint; resolved: bigint; hours: Prisma.Decimal | null; minors: bigint }[]
  >(
    Prisma.sql`SELECT COUNT(*) AS total,COUNT(CASE WHEN c.decided_at<${end} THEN 1 END) AS resolved,AVG(CASE WHEN c.decided_at<${end} THEN GREATEST(0,TIMESTAMPDIFF(SECOND,c.created_at,c.decided_at))/3600 END) AS hours,COUNT(CASE WHEN u.is_minor=1 THEN 1 END) AS minors FROM moderation_cases c LEFT JOIN users u ON u.id=c.author_user_id WHERE c.created_at>=${start} AND c.created_at<${end}`,
  );
  const where = { createdAt: { gte: start, lt: end } };
  return {
    governance_reports: await tx.communityReport.count({ where }),
    governance_valid_reports: await tx.communityReport.count({ where: { ...where, valid: true } }),
    governance_cases: Number(cases.total),
    governance_resolved: Number(cases.resolved),
    governance_mean_hours: round(cases.hours),
    governance_sanctions: await tx.sanction.count({ where }),
    governance_appeals: await tx.communityAppeal.count({ where }),
    governance_minor_cases: Number(cases.minors),
  };
}
export async function operationsMetrics(tx: Tx, start: Date, end: Date) {
  const [r] = await tx.$queryRaw<
    {
      created: bigint;
      closed: bigint;
      backlog: bigint;
      overdue: bigint;
      hours: Prisma.Decimal | null;
      oldest: Prisma.Decimal | null;
    }[]
  >(
    Prisma.sql`SELECT COUNT(CASE WHEN created_at>=${start} THEN 1 END) AS created,COUNT(CASE WHEN closed_at>=${start} AND closed_at<${end} THEN 1 END) AS closed,COUNT(CASE WHEN closed_at IS NULL OR closed_at>=${end} THEN 1 END) AS backlog,COUNT(CASE WHEN (closed_at IS NULL OR closed_at>=${end}) AND sla_due_at<${end} THEN 1 END) AS overdue,AVG(CASE WHEN closed_at>=${start} AND closed_at<${end} THEN GREATEST(0,TIMESTAMPDIFF(SECOND,created_at,closed_at))/3600 END) AS hours,MAX(CASE WHEN closed_at IS NULL OR closed_at>=${end} THEN GREATEST(0,TIMESTAMPDIFF(SECOND,created_at,${end}))/3600 END) AS oldest FROM ops_tasks WHERE created_at<${end}`,
  );
  return {
    ops_created: Number(r.created),
    ops_closed: Number(r.closed),
    ops_backlog: Number(r.backlog),
    ops_overdue: Number(r.overdue),
    ops_mean_hours: round(r.hours),
    ops_oldest_hours: round(r.oldest),
  };
}
