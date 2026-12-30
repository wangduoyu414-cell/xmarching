import { permissionsForRoles } from '../auth/permissions';
import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { Db } from '../../infra/prisma';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Prisma, OpsTask, AutomationRule, OpsReplyTemplate } from '../../generated/prisma/client';
import { lockConfiguration } from '../site/configuration';
import { parseInstant } from './identity';
import {
  OpsTaskDto,
  OpsTaskInputDto,
  OpsTaskActionDto,
  OpsTaskBatchDto,
  OpsListQueryDto,
  AutomationRuleInputDto,
  AutomationRulePatchDto,
  AutomationRuleDto,
  OpsReplyTemplateInputDto,
  OpsReplyTemplatePatchDto,
  OpsReplyTemplateDto,
  OpsRuleDefinitionDto,
  OPS_SOURCES,
} from './operations.dto';
import { PlanListQueryDto } from './shared.dto';

type Tx = Prisma.TransactionClient;
export const OPS_SLA_HOURS: Record<OpsTaskDto['source'], number> = {
  VERIFICATION: 72,
  CLAIM: 72,
  SCHOOL: 72,
  MODERATION: 24,
  ORG: 72,
  DEAL: 48,
  INQUIRY: 360,
  CONTENT: 48,
  SYSTEM: 24,
};
export function defaultOpsDue(source: OpsTaskDto['source'], now = new Date()): Date {
  if (source === 'SYSTEM')
    return new Date((Math.floor((+now + 8 * 3600000) / 86400000) + 1) * 86400000 - 8 * 3600000 - 1);
  return new Date(+now + OPS_SLA_HOURS[source] * 3600000);
}
export const AUTOMATION_RULES: OpsRuleDefinitionDto[] = [
  {
    key: 'ops.sla',
    label: '各类待办默认时限（小时）',
    feature: 'operations',
    policyKey: '',
    params: Object.entries(OPS_SLA_HOURS).map(([key, hours]) => ({ key, value: String(hours) })),
  },
  {
    key: 'claim.autoApprove',
    label: '按报名记录自动认领',
    feature: 'claims',
    policyKey: 'claim.autoApprove',
    params: [{ key: 'policyKey', value: 'claim.autoApprove' }],
  },
  {
    key: 'team.inviteAutoConfirm',
    label: '邀请码入团自动确认',
    feature: 'schools',
    policyKey: 'team.inviteAutoConfirm',
    params: [{ key: 'policyKey', value: 'team.inviteAutoConfirm' }],
  },
  {
    key: 'moderation.autoHideReports',
    label: '举报达到人数自动隐藏',
    feature: 'community',
    policyKey: 'moderation.autoHideReports',
    params: [{ key: 'policyKey', value: 'moderation.autoHideReports' }],
  },
];
// Policy values have one source of truth; callers must resolve the policy for their actual scope.
export function validateAutomation(key: string, params: unknown) {
  const rule = AUTOMATION_RULES.find((r) => r.key === key);
  if (
    key === 'ops.sla' &&
    Array.isArray(params) &&
    params.length === OPS_SOURCES.length &&
    new Set(params.map((p: { key: string }) => p.key)).size === OPS_SOURCES.length &&
    params.every(
      (p: { key: string; value: string }) =>
        OPS_SOURCES.includes(p.key as (typeof OPS_SOURCES)[number]) &&
        /^\d+$/.test(p.value) &&
        Number(p.value) >= 1 &&
        Number(p.value) <= 8760,
    )
  )
    return rule!;
  if (!rule || JSON.stringify(params) !== JSON.stringify(rule.params))
    throw new BizException('VALIDATION_FAILED', 400, {
      reason: 'Use the catalog policy reference; configure business values in policies.',
    });
  return rule;
}
export function nextTaskStatus(status: string, action: OpsTaskActionDto['action']) {
  if (action === 'ASSIGN' && status === 'OPEN') return status;
  if (action === 'DONE' && status === 'OPEN') return 'DONE';
  if (action === 'DISMISS' && status === 'OPEN') return 'DISMISSED';
  if (action === 'REOPEN' && ['DONE', 'DISMISSED'].includes(status)) return 'OPEN';
  throw new BizException('INVALID_STATE_TRANSITION');
}
function validateDecision(task: OpsTask, command: OpsTaskActionDto) {
  const { decision } = command;
  if (
    command.action !== 'DONE' ||
    (task.source === 'DEAL' && task.refType === 'MATCHING_SETTLEMENT')
  ) {
    if (decision !== undefined) throw new BizException('VALIDATION_FAILED');
    return;
  }
  const decisions =
    task.source === 'MODERATION' && task.refType === 'MODERATION_CASE'
      ? ['APPROVE', 'HIDE']
      : task.source === 'CONTENT' && task.refType === 'CONTENT_PACK'
        ? ['APPROVE']
        : ['APPROVE', 'REJECT'];
  if (!decision || !decisions.includes(decision))
    throw new BizException('VALIDATION_FAILED', 400, { field: 'decision' });
}
export async function requireOperator(tx: Tx, id: string, write = false) {
  const admin = await tx.admin.findUnique({
    where: { id },
    include: { roles: { include: { role: true } } },
  });
  const permission = 'ecosystem_operations:' + (write ? 'write' : 'read');
  if (
    !admin ||
    admin.deletedAt ||
    admin.status !== 'ACTIVE' ||
    !permissionsForRoles(admin.roles.map((r) => r.role)).includes(permission)
  )
    throw new BizException('FORBIDDEN');
  return admin;
}
export interface OpsTaskHandler {
  permission: string;
  actions: OpsTaskActionDto['action'][];
  // Update the original business record and prepare its notification inside this transaction.
  apply(tx: Tx, task: OpsTask, input: OpsTaskActionDto, actor: AuditActor): Promise<void>;
}
export const opsJson = (v: unknown) => JSON.parse(JSON.stringify(v)) as Prisma.InputJsonValue;
const recordView = <T extends AutomationRule | OpsReplyTemplate>(r: T) => ({
  ...r,
  createdAt: r.createdAt.toISOString(),
  updatedAt: r.updatedAt.toISOString(),
});

function ruleView(r: AutomationRule): AutomationRuleDto {
  validateAutomation(r.key, r.params);
  return { ...recordView(r), params: r.params as unknown as AutomationRuleDto['params'] };
}

@Injectable()
export class EcosystemOperations {
  private readonly handlers = new Map<string, OpsTaskHandler>();
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
  ) {}
  register(source: OpsTaskDto['source'], refType: string, handler: OpsTaskHandler) {
    const key = `${source}:${refType}`;
    if (source === 'SYSTEM' && refType === 'MANUAL')
      throw new Error('Reserved manual task handler');
    if (!handler.permission) throw new Error('Domain permission required');
    if (this.handlers.has(key)) throw new Error('Duplicate operation task handler: ' + key);
    this.handlers.set(key, handler);
  }
  private manual(task: OpsTask) {
    return task.source === 'SYSTEM' && task.refType === 'MANUAL';
  }
  private handler(task: OpsTask) {
    return this.handlers.get(task.source + ':' + task.refType);
  }
  private view(
    task: OpsTask,
    permissions: string[],
    names: Map<string, string>,
    now: Date,
  ): OpsTaskDto {
    const manual = this.manual(task),
      handler = this.handler(task);
    const canWrite = permissions.includes('ecosystem_operations:write');
    const canProcess =
      canWrite && (manual || (!!handler && permissions.includes(handler.permission)));
    const actions: string[] = canWrite && task.status === 'OPEN' ? ['ASSIGN'] : [];
    if (canProcess) {
      const allowed = manual ? ['DONE', 'DISMISS', 'REOPEN'] : handler!.actions;
      actions.push(
        ...allowed.filter(
          (a) => a !== 'ASSIGN' && (task.status === 'OPEN' ? a !== 'REOPEN' : a === 'REOPEN'),
        ),
      );
    }
    return {
      id: task.id,
      version: task.version,
      createdAt: task.createdAt.toISOString(),
      updatedAt: task.updatedAt.toISOString(),
      source: task.source as OpsTaskDto['source'],
      refType: task.refType,
      refId: task.refId,
      title: task.title,
      priority: task.priority,
      slaDueAt: task.slaDueAt.toISOString(),
      status: task.status as OpsTaskDto['status'],
      ...(task.assigneeAdminId
        ? { assigneeAdminId: task.assigneeAdminId, assigneeName: names.get(task.assigneeAdminId) }
        : {}),
      canProcess,
      availableActions: actions,
      overdue: task.status === 'OPEN' && task.slaDueAt <= now,
    };
  }
  private async views(tx: Tx, rows: OpsTask[], permissions: string[]) {
    const ids = [...new Set(rows.flatMap((r) => (r.assigneeAdminId ? [r.assigneeAdminId] : [])))];
    const [flag, assignees] = await Promise.all([
      tx.featureFlag.findUnique({ where: { key: 'operations' } }),
      ids.length ? this.findAssignees(tx, ids) : [],
    ]);
    const names = new Map(assignees.map((a) => [a.id, a.displayName]));
    const now = new Date();
    return rows.map((row) => this.view(row, flag?.enabled ? permissions : [], names, now));
  }
  async assignees() {
    return this.findAssignees(this.db.client);
  }
  private async findAssignees(tx: Tx, ids?: string[]) {
    const admins = await tx.admin.findMany({
      where: { status: 'ACTIVE', deletedAt: null, ...(ids ? { id: { in: ids } } : {}) },
      include: { roles: { include: { role: true } } },
      orderBy: { displayName: 'asc' },
    });
    return admins
      .filter((a) =>
        permissionsForRoles(a.roles.map((r) => r.role)).includes('ecosystem_operations:read'),
      )
      .map((a) => ({ id: a.id, displayName: a.displayName }));
  }
  async list(query: OpsListQueryDto, permissions: string[]) {
    if (query.status && !['OPEN', 'DONE', 'DISMISSED'].includes(query.status))
      throw new BizException('VALIDATION_FAILED');
    const where: Prisma.OpsTaskWhereInput = {
      ...(query.eventId
        ? { refType: 'MANUAL', refId: { startsWith: 'event:' + query.eventId + ':' } }
        : {}),
      ...(query.source ? { source: query.source } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.assigneeAdminId ? { assigneeAdminId: query.assigneeAdminId } : {}),
      ...(query.q
        ? { OR: [{ title: { contains: query.q } }, { refId: { contains: query.q } }] }
        : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.client.opsTask.findMany({
        where,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        orderBy: [{ priority: 'desc' }, { slaDueAt: 'asc' }, { id: 'asc' }],
      }),
      this.db.client.opsTask.count({ where }),
    ]);
    return pageResult(await this.views(this.db.client, rows, permissions), total, query);
  }
  async detail(id: string, permissions: string[]) {
    const row = await this.db.client.opsTask.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return (await this.views(this.db.client, [row], permissions))[0];
  }
  async enqueue(
    tx: Tx,
    input: Omit<OpsTaskInputDto, 'slaDueAt'> & {
      slaDueAt?: string;
      ownerScopeType?: string;
      ownerScopeId?: string;
    },
  ) {
    if (
      !OPS_SOURCES.includes(input.source) ||
      !input.title.trim() ||
      input.title.length > 200 ||
      !input.refType.trim() ||
      input.refType.length > 40 ||
      !input.refId ||
      input.refId.length > 64 ||
      !Number.isSafeInteger(input.priority) ||
      input.priority < 0 ||
      input.priority > 5
    )
      throw new BizException('VALIDATION_FAILED');
    if (input.assigneeAdminId !== undefined && input.assigneeAdminId !== null)
      await requireOperator(tx, input.assigneeAdminId);
    const { slaDueAt, ...rest } = input;
    const slaRule = slaDueAt
      ? null
      : await tx.automationRule.findUnique({ where: { key: 'ops.sla' } });
    const configured =
      slaRule?.enabled &&
      Array.isArray(slaRule.params) &&
      (await tx.featureFlag.findUnique({ where: { key: 'operations' } }))?.enabled
        ? (slaRule.params as { key: string; value: string }[]).find((p) => p.key === input.source)
            ?.value
        : undefined;
    const slaHours = configured ? Number(configured) : OPS_SLA_HOURS[input.source];
    return tx.opsTask.upsert({
      where: {
        source_refType_refId: { source: input.source, refType: input.refType, refId: input.refId },
      },
      create: {
        id: ulid(),
        ...rest,
        title: input.title.trim(),
        slaDueAt: slaDueAt
          ? parseInstant(slaDueAt)
          : configured
            ? new Date(Date.now() + slaHours * 3600000)
            : defaultOpsDue(input.source),
      },
      update: {},
    });
  }
  async completeFromDomain(
    tx: Tx,
    source: OpsTaskDto['source'],
    refType: string,
    refId: string,
    actor: Omit<AuditActor, 'adminId'> & { adminId: string | null },
    reason: string,
  ) {
    await lockConfiguration(tx);
    const task = await tx.opsTask.findUnique({
      where: { source_refType_refId: { source, refType, refId } },
    });
    if (!task || task.status !== 'OPEN') return;
    const row = await tx.opsTask.update({
      where: { id: task.id },
      data: { status: 'DONE', closedAt: new Date(), version: { increment: 1 } },
    });
    await this.audit.write(
      {
        ...actor,
        action: 'ops.domain_complete',
        resourceType: 'ops_tasks',
        resourceId: row.id,
        before: task,
        after: row,
        reason: [...reason].slice(0, 200).join(''),
      },
      tx,
    );
  }
  async createManual(input: OpsTaskInputDto, actor: AuditActor) {
    if (
      input.source !== 'SYSTEM' ||
      input.refType !== 'MANUAL' ||
      !input.refId.trim() ||
      input.refId !== input.refId.trim() ||
      /^(event|knowledge):/i.test(input.refId)
    )
      throw new BizException('VALIDATION_FAILED');
    return this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      const acting = await requireOperator(tx, actor.adminId, true);
      if (
        input.assigneeAdminId != null &&
        !(await tx.featureFlag.findUnique({ where: { key: 'operations' } }))?.enabled
      )
        throw new BizException('FEATURE_DISABLED', 403, { feature: 'operations' });
      if (
        await tx.opsTask.findUnique({
          where: {
            source_refType_refId: {
              source: input.source,
              refType: input.refType,
              refId: input.refId,
            },
          },
        })
      )
        throw new BizException('VERSION_CONFLICT');
      const row = await this.enqueue(tx, input);
      await this.audit.write(
        {
          ...actor,
          action: 'ops.create',
          resourceType: 'ops_tasks',
          resourceId: row.id,
          after: row,
        },
        tx,
      );
      return (await this.views(tx, [row], permissionsForRoles(acting.roles.map((r) => r.role))))[0];
    });
  }
  async transition(id: string, input: OpsTaskActionDto, actor: AuditActor) {
    return (
      await this.batch({ tasks: [{ id, version: input.version }], command: input }, actor)
    )[0];
  }
  async batch(input: OpsTaskBatchDto, actor: AuditActor) {
    const { command, tasks } = input;
    const assigning = command.action === 'ASSIGN';
    if (
      !command.reason?.trim() ||
      new Set(tasks.map((t) => t.id.toUpperCase())).size !== tasks.length ||
      (assigning &&
        (command.decision !== undefined ||
          (command.assigneeAdminId !== null && !command.assigneeAdminId?.trim()))) ||
      (!assigning && command.assigneeAdminId !== undefined)
    )
      throw new BizException('VALIDATION_FAILED');
    return this.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        const acting = await requireOperator(tx, actor.adminId, true);
        const permissions = permissionsForRoles(acting.roles.map((r) => r.role));
        if (!(await tx.featureFlag.findUnique({ where: { key: 'operations' } }))?.enabled)
          throw new BizException('FEATURE_DISABLED', 403, { feature: 'operations' });
        const assignee = command.assigneeAdminId
          ? await requireOperator(tx, command.assigneeAdminId)
          : null;
        const locked = new Map<string, OpsTask>();
        // Lock in stable order and validate the complete batch before invoking a domain handler.
        for (const item of [...tasks].sort((a, b) => a.id.localeCompare(b.id))) {
          await tx.$queryRaw`SELECT id FROM ops_tasks WHERE id=${item.id} FOR UPDATE`;
          const old = await tx.opsTask.findUnique({ where: { id: item.id } });
          if (!old) throw new BizException('NOT_FOUND');
          if (old.version !== item.version) throw new BizException('VERSION_CONFLICT');
          locked.set(item.id, old);
        }
        const rows = tasks.map((item) => locked.get(item.id)!);
        if (
          !assigning &&
          rows.some((row) => row.source !== rows[0].source || row.refType !== rows[0].refType)
        )
          throw new BizException('VALIDATION_FAILED', 400, { reason: 'MIXED_TASK_TYPES' });
        const changes = rows.map((old) => {
          const status = nextTaskStatus(old.status, command.action);
          if (assigning || this.manual(old)) {
            if (command.decision !== undefined) throw new BizException('VALIDATION_FAILED');
            return { old, status, handler: undefined };
          }
          const handler = this.handler(old);
          if (!handler?.actions.includes(command.action))
            throw new BizException('INVALID_STATE_TRANSITION', 422, {
              reason: 'Process this task in its owning domain.',
            });
          if (!permissions.includes(handler.permission)) throw new BizException('FORBIDDEN');
          validateDecision(old, command);
          return { old, status, handler };
        });
        const result: OpsTask[] = [];
        for (const { old, status, handler } of changes) {
          await handler?.apply(
            tx,
            old,
            { ...command, reason: command.reason.trim(), version: old.version },
            actor,
          );
          const saved = await tx.opsTask.update({
            where: { id: old.id },
            data: {
              status,
              ...(status !== old.status ? { closedAt: status === 'OPEN' ? null : new Date() } : {}),
              version: { increment: 1 },
              ...(assigning ? { assigneeAdminId: assignee?.id ?? null } : {}),
            },
          });
          const inquiryDecision =
            old.source === 'INQUIRY' &&
            old.refType === 'RESULTS_INQUIRY' &&
            command.action === 'DONE';
          await this.audit.write(
            {
              ...actor,
              action: 'ops.' + command.action.toLowerCase(),
              resourceType: 'ops_tasks',
              resourceId: old.id,
              before: old,
              after: inquiryDecision ? { ...saved, decision: command.decision } : saved,
              reason: inquiryDecision ? undefined : command.reason.trim(),
            },
            tx,
          );
          result.push(saved);
        }
        return this.views(tx, result, permissions);
      },
      { timeout: 30000 },
    );
  }
  async rules(query: PlanListQueryDto) {
    const where = query.q ? { key: { contains: query.q } } : {};
    const [rows, total] = await Promise.all([
      this.db.client.automationRule.findMany({
        where,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        orderBy: { key: 'asc' },
      }),
      this.db.client.automationRule.count({ where }),
    ]);
    return pageResult(
      rows.map((r) => ruleView(r)),
      total,
      query,
    );
  }
  async rule(id: string) {
    const row = await this.db.client.automationRule.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    return ruleView(row);
  }
  async saveRule(
    id: string | null,
    input: AutomationRuleInputDto | AutomationRulePatchDto,
    actor: AuditActor,
  ) {
    return this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      await requireOperator(tx, actor.adminId, true);
      const old = id ? await tx.automationRule.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && (input as AutomationRulePatchDto).version !== old.version)
        throw new BizException('VERSION_CONFLICT');
      const key = input.key === undefined ? old?.key : input.key,
        params = input.params === undefined ? old?.params : input.params;
      if (!key || (old && old.key !== key) || input.enabled === null)
        throw new BizException('VALIDATION_FAILED');
      validateAutomation(key, params);
      if (!id && (await tx.automationRule.findUnique({ where: { key } })))
        throw new BizException('VERSION_CONFLICT');
      const data = {
        key,
        enabled: input.enabled ?? old?.enabled ?? false,
        params: opsJson(params),
        updatedBy: actor.adminId,
      };
      const row = old
        ? await tx.automationRule.update({
            where: { id: old.id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.automationRule.create({ data: { id: ulid(), ...data } });
      await this.audit.write(
        {
          ...actor,
          action: 'automation.update',
          resourceType: 'automation_rules',
          resourceId: row.id,
          before: old,
          after: row,
        },
        tx,
      );
      return ruleView(row);
    });
  }
  async automationEnabled(key: string, tx: Tx = this.db.client) {
    const definition = AUTOMATION_RULES.find((r) => r.key === key);
    if (!definition) return false;
    const [rule, flags] = await Promise.all([
      tx.automationRule.findUnique({ where: { key } }),
      tx.featureFlag.findMany({
        where: { key: { in: ['operations', definition.feature] }, enabled: true },
      }),
    ]);
    return !!rule?.enabled && flags.length === new Set(['operations', definition.feature]).size;
  }
  async templates(query: OpsListQueryDto) {
    const where: Prisma.OpsReplyTemplateWhereInput = {
      ...(query.source ? { source: { in: ['ALL', query.source] } } : {}),
      ...(query.q ? { name: { contains: query.q } } : {}),
    };
    const [rows, total] = await Promise.all([
      this.db.client.opsReplyTemplate.findMany({
        where,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
        orderBy: { name: 'asc' },
      }),
      this.db.client.opsReplyTemplate.count({ where }),
    ]);
    return pageResult(
      rows.map((r) => recordView(r) as OpsReplyTemplateDto),
      total,
      query,
    );
  }
  async saveTemplate(
    id: string | null,
    input: OpsReplyTemplateInputDto | OpsReplyTemplatePatchDto,
    actor: AuditActor,
  ) {
    return this.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      await requireOperator(tx, actor.adminId, true);
      const old = id ? await tx.opsReplyTemplate.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && (input as OpsReplyTemplatePatchDto).version !== old.version)
        throw new BizException('VERSION_CONFLICT');
      const value = {
        name: input.name === undefined ? old?.name : input.name,
        source: input.source === undefined ? old?.source : input.source,
        body: input.body === undefined ? old?.body : input.body,
        enabled: input.enabled === undefined ? old?.enabled : input.enabled,
      };
      if (
        !value.name?.trim() ||
        !value.body?.trim() ||
        !value.source ||
        !['ALL', ...OPS_SOURCES].includes(value.source) ||
        typeof value.enabled !== 'boolean'
      )
        throw new BizException('VALIDATION_FAILED');
      const data = {
        name: value.name.trim(),
        source: value.source,
        body: value.body.trim(),
        enabled: value.enabled,
        updatedBy: actor.adminId,
      };
      const row = old
        ? await tx.opsReplyTemplate.update({
            where: { id: old.id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.opsReplyTemplate.create({ data: { id: ulid(), ...data } });
      await this.audit.write(
        {
          ...actor,
          action: 'ops.template_update',
          resourceType: 'ops_reply_templates',
          resourceId: row.id,
          before: old,
          after: row,
        },
        tx,
      );
      return recordView(row) as OpsReplyTemplateDto;
    });
  }
}
