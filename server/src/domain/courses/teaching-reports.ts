import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { workbook } from '../../common/exports';
import { resolveText } from '../../common/i18n';
import { pageResult } from '../../common/pagination';
import { Prisma, TeachingReport } from '../../generated/prisma/client';
import { Principal } from '../auth/sessions';
import { analyticsEnabled } from '../ecosystem/activity-facts';
import { GraphAccess, GraphTx } from '../ecosystem/graph-access';
import { policyMinor } from '../ecosystem/policies';
import { schoolRecord } from '../ecosystem/school-access';
import { beijingDay, dayNumber } from './checkin-rules';
import {
  TeachingReportCreateDto,
  TeachingReportDto,
  TeachingReportMetricDto,
  TeachingReportPatchDto,
  TeachingReportQueryDto,
} from './teaching-reports.dto';

export function teachingPeriod(from: string, to: string, today = beijingDay()) {
  const startDay = dayNumber(from),
    endDay = dayNumber(to);
  if (endDay < startDay || endDay - startDay >= 366 || endDay > dayNumber(today))
    throw new BizException('VALIDATION_FAILED', 400, {
      field: 'toDate',
      reason: 'REPORT_PERIOD_INVALID',
    });
  return {
    start: new Date(startDay * 86400000 - 8 * 3600000),
    end: new Date((endDay + 1) * 86400000 - 8 * 3600000),
  };
}
const methodology =
  '按北京日期统计本团及声部，生成后统计快照固定，老师只编辑总结。打卡按账号与日期去重，不等同核验出勤；作业按本周期截止时间选取，提交取生成时每人每份作业的最新尝试，退回未重交不计有效提交，评分为生成时状态。课时完成只计归属本团的服务端完成事件（分析关闭时不提供）。点评技能统计当前保留的已发布点评，不等同技能诊断。缺少历史应出勤/应交人数，不推算出勤率和作业完成率；不包含学生姓名、名单、点评正文或媒体。';
@Injectable()
export class TeachingReports {
  constructor(private readonly graph: GraphAccess) {}
  private run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.graph.run(p, fn, 'ecosystem_learning', write, 'learning');
  }
  private async team(tx: GraphTx, p: Principal, teamId: string) {
    if (p.typ === 'user') {
      const user = await tx.user.findUniqueOrThrow({ where: { id: p.id } });
      if (policyMinor(user)) throw new BizException('FORBIDDEN');
    }
    const team = await this.graph.manageTeam(tx, p, teamId);
    if (team.mergedIntoId) throw new BizException('NOT_FOUND');
    return team;
  }
  private async row(tx: GraphTx, p: Principal, id: string) {
    const row = await tx.teachingReport.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    await this.team(tx, p, row.teamId);
    return row;
  }
  private async view(tx: GraphTx, row: TeachingReport, lang = 'zh-CN'): Promise<TeachingReportDto> {
    const team = await this.graph.team(tx, row.teamId);
    return {
      ...schoolRecord(row),
      teamId: row.teamId,
      teamName: resolveText(team.name, lang, await tx.locale.findMany()).value,
      fromDate: row.fromDate,
      toDate: row.toDate,
      title: row.title,
      summary: row.summary,
      achievements: row.achievements,
      nextSteps: row.nextSteps,
      methodology: row.methodology,
      metrics: row.metrics as unknown as TeachingReportMetricDto[],
      generatedAt: row.generatedAt.toISOString(),
    };
  }
  async authorizeMutation(p: Principal, teamId?: string, reportId?: string) {
    await this.run(p, true, async (tx) => {
      if (teamId) await this.team(tx, p, teamId);
      else await this.row(tx, p, reportId!);
    });
  }
  list(p: Principal, q: TeachingReportQueryDto) {
    return this.run(p, false, async (tx) => {
      if (!q.teamId && p.typ !== 'admin')
        throw new BizException('VALIDATION_FAILED', 400, { field: 'teamId' });
      if (q.teamId) await this.team(tx, p, q.teamId);
      const where = { teamId: q.teamId };
      const [rows, total] = await Promise.all([
        tx.teachingReport.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.teachingReport.count({ where }),
      ]);
      const items: TeachingReportDto[] = [];
      for (const row of rows) {
        // Deleted/merged teams must never expose an old report through the admin list.
        const team = await tx.team.findFirst({
          where: { id: row.teamId, deletedAt: null, mergedIntoId: null },
        });
        if (team) items.push(await this.view(tx, row, q.lang));
      }
      return pageResult(items, total, q);
    });
  }
  get(p: Principal, id: string) {
    return this.run(p, false, async (tx) => this.view(tx, await this.row(tx, p, id)));
  }
  async create(p: Principal, input: TeachingReportCreateDto, actor: AuditActor) {
    const period = teachingPeriod(input.fromDate, input.toDate);
    return this.run(p, true, async (tx) => {
      const team = await this.team(tx, p, input.teamId);
      const scope = Prisma.sql`h.scope_type IN ('TEAM','SECTION') AND h.scope_id=${team.id} AND h.status<>'CANCELLED' AND h.due_at>=${period.start} AND h.due_at<${period.end}`;
      const [practice] = await tx.$queryRaw<{ participants: bigint; days: bigint }[]>(Prisma.sql`
        SELECT COUNT(DISTINCT user_id) participants, COUNT(DISTINCT CONCAT(user_id,':',date)) days
        FROM check_ins WHERE team_id=${team.id} AND date>=${input.fromDate} AND date<=${input.toDate}`);
      const assignments = await tx.homework.count({
        where: {
          scopeType: { in: ['TEAM', 'SECTION'] },
          scopeId: team.id,
          status: { not: 'CANCELLED' },
          dueAt: { gte: period.start, lt: period.end },
        },
      });
      const [homework] = await tx.$queryRaw<
        { submitted: bigint; graded: bigint; average: number | null }[]
      >(Prisma.sql`
        SELECT COUNT(*) submitted, COALESCE(SUM(s.status='GRADED'),0) graded, AVG(CASE WHEN s.status='GRADED' THEN s.grade END) average
        FROM homework_submissions s JOIN homework h ON h.id=s.homework_id
        WHERE ${scope} AND s.status IN ('SUBMITTED','GRADED') AND s.recording_revoked_at IS NULL
        AND NOT EXISTS(SELECT 1 FROM homework_submissions n WHERE n.homework_id=s.homework_id AND n.user_id=s.user_id AND n.attempt>s.attempt)`);
      let lessons: number | null = null;
      if (await analyticsEnabled(tx)) {
        const [row] = await tx.$queryRaw<{ n: bigint }[]>(Prisma.sql`
          SELECT COUNT(DISTINCT e.id) n FROM activity_events e JOIN activity_event_teams t ON t.event_id=e.id
          WHERE t.team_id=${team.id} AND e.type='lesson_completed' AND e.origin='SERVER' AND e.at>=${period.start} AND e.at<${period.end}`);
        lessons = Number(row.n);
      }
      const skills = await tx.$queryRaw<{ code: string; label: string; n: bigint }[]>(Prisma.sql`
        SELECT j.code, k.name label, COUNT(DISTINCT c.id) n FROM comments c
        JOIN homework_submissions s ON s.id=c.target_id JOIN homework h ON h.id=s.homework_id
        JOIN JSON_TABLE(c.skill_tags, '$[*]' COLUMNS(code VARCHAR(200) PATH '$')) j ON TRUE
        JOIN skill_nodes k ON k.code=j.code
        WHERE ${scope} AND c.target_type='HOMEWORK_SUBMISSION' AND c.status='PUBLISHED' AND s.recording_revoked_at IS NULL
        GROUP BY j.code,k.name ORDER BY n DESC,j.code LIMIT 10`);
      const metrics: TeachingReportMetricDto[] = [
        { key: 'practice_participants', label: '打卡人数', value: Number(practice.participants) },
        { key: 'practice_days', label: '打卡人天', value: Number(practice.days) },
        { key: 'assignments', label: '本周期截止作业数', value: assignments },
        {
          key: 'submissions',
          label: '有效提交份数（重交去重）',
          value: Number(homework.submitted),
        },
        { key: 'graded', label: '已评分份数', value: Number(homework.graded) },
        {
          key: 'average_grade',
          label: '已评分作业平均分',
          value: homework.average == null ? null : Math.round(Number(homework.average) * 100) / 100,
        },
        { key: 'lesson_completions', label: '课时完成人次', value: lessons },
        ...skills.map((s) => ({
          key: 'skill:' + s.code,
          label: '点评涉及：' + s.label,
          value: Number(s.n),
        })),
      ];
      const teamName = resolveText(team.name, 'zh-CN', await tx.locale.findMany()).value;
      const row = await tx.teachingReport.create({
        data: {
          id: ulid(),
          teamId: team.id,
          fromDate: input.fromDate,
          toDate: input.toDate,
          title: `${teamName} · 学期汇报`.slice(0, 200),
          summary: `${input.fromDate} 至 ${input.toDate}，本团记录打卡 ${practice.participants} 人、${practice.days} 人天；本周期截止作业 ${assignments} 份，有效提交 ${homework.submitted} 份，其中已评分 ${homework.graded} 份。`,
          achievements: '',
          nextSteps: '',
          metrics: metrics as unknown as Prisma.InputJsonValue,
          methodology,
          createdBy: p.id,
          generatedAt: new Date(),
        },
      });
      await this.graph.log(
        tx,
        p,
        actor,
        'teaching-report.create',
        'teaching-reports',
        row.id,
        null,
        { teamId: row.teamId, version: row.version },
      );
      return this.view(tx, row);
    });
  }
  update(p: Principal, id: string, input: TeachingReportPatchDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const old = await this.row(tx, p, id);
      const data: Prisma.TeachingReportUpdateManyMutationInput = { version: { increment: 1 } };
      for (const key of ['title', 'summary', 'achievements', 'nextSteps'] as const)
        if (input[key] !== undefined) {
          if (input[key] === null) throw new BizException('VALIDATION_FAILED');
          data[key] = input[key]!.trim();
        }
      if (data.title === '') throw new BizException('VALIDATION_FAILED');
      if (
        !(await tx.teachingReport.updateMany({ where: { id, version: input.version }, data })).count
      )
        throw new BizException('VERSION_CONFLICT');
      await this.graph.log(
        tx,
        p,
        actor,
        'teaching-report.update',
        'teaching-reports',
        id,
        { version: old.version },
        { version: old.version + 1 },
      );
      return this.view(tx, await tx.teachingReport.findUniqueOrThrow({ where: { id } }));
    });
  }
  async export(p: Principal, id: string, actor: AuditActor) {
    const row = await this.run(p, false, async (tx) => {
      const row = await this.view(tx, await this.row(tx, p, id));
      await this.graph.log(tx, p, actor, 'teaching-report.export', 'teaching-reports', id, null, {
        version: row.version,
      });
      return row;
    });
    return workbook(
      ['项目', '内容'],
      [
        ['标题', row.title],
        ['乐团', row.teamName],
        ['北京日期（含首尾）', `${row.fromDate} 至 ${row.toDate}`],
        ['统计生成时间', row.generatedAt],
        ['总结', row.summary],
        ['教学成果', row.achievements],
        ['后续计划', row.nextSteps],
        ...row.metrics.map((m) => [m.label, m.value ?? '无数据'] as [string, string | number]),
        ['统计口径', row.methodology],
      ],
    );
  }
}
