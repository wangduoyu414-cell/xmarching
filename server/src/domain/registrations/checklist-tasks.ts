import { Injectable, Logger } from '@nestjs/common';
import { IsBoolean, IsEmpty, IsInt, Min } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Db } from '../../infra/prisma';
import { Audit, AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { Prisma } from '../../generated/prisma/client';
import { lockConfigurationForRead } from '../site/configuration';
import { generateChecklist } from '../ecosystem/checklists';

type Tx = Prisma.TransactionClient;
const states = ['PENDING', 'DONE', 'FAILED', 'SKIPPED', 'NONE'] as const;
export class RegistrationChecklistDto {
  @ApiProperty({ enum: [...states] }) status!: string;
  @ApiProperty() retryable!: boolean;
  @ApiPropertyOptional() missingTemplates?: boolean;
}
async function versions(tx: Tx) {
  const templates = await tx.checklistTemplate.findMany({
    where: { enabled: true },
    select: { id: true, version: true },
    orderBy: { id: 'asc' },
  });
  return templates.map((t) => t.id + ':' + t.version);
}
export class EventChecklistPolicyDto {
  @ApiPropertyOptional({ readOnly: true }) @IsEmpty() templatesReady?: boolean;
  @ApiPropertyOptional({ readOnly: true }) @IsEmpty() serviceEnabled?: boolean;
  @ApiProperty() @IsBoolean() enabled!: boolean;
  @ApiProperty({ type: 'integer' }) @IsInt() @Min(0) version!: number;
}
async function enabled(tx: Tx, eventId: string) {
  return (
    !!(await tx.eventChecklistPolicy.findUnique({ where: { eventId } }))?.enabled &&
    !!(await tx.featureFlag.findUnique({ where: { key: 'matching' } }))?.enabled
  );
}
@Injectable()
export class RegistrationChecklistTasks {
  private readonly logger = new Logger(RegistrationChecklistTasks.name);
  constructor(
    private readonly db: Db,
    private readonly audit: Audit,
  ) {}
  async policy(eventId: string, input?: EventChecklistPolicyDto, actor?: AuditActor) {
    return this.db.client.$transaction(
      async (tx) => {
        if (input) {
          await lockConfigurationForRead(tx);
          await tx.$queryRaw`SELECT id FROM events WHERE id=${eventId} FOR UPDATE`;
        }
        const event = await tx.event.findFirst({
          where: { id: eventId, deletedAt: null },
          select: { checklistPolicy: { select: { version: true, enabled: true } } },
        });
        if (!event) throw new BizException('NOT_FOUND');
        const current = event.checklistPolicy ?? { version: 0, enabled: false };
        const serviceEnabled = !!(await tx.featureFlag.findUnique({ where: { key: 'matching' } }))
          ?.enabled;
        const templatesReady = !!(await tx.checklistTemplate.findFirst({
          where: { enabled: true },
          select: { id: true },
        }));
        if (!input || !actor) return { ...current, serviceEnabled, templatesReady };
        if (input.version !== current.version) throw new BizException('VERSION_CONFLICT');
        if (input.enabled && !serviceEnabled) throw new BizException('FEATURE_DISABLED');
        const next = { version: current.version + 1, enabled: input.enabled };
        await tx.eventChecklistPolicy.upsert({
          where: { eventId },
          create: { eventId, ...next },
          update: next,
        });
        await this.audit.write(
          {
            ...actor,
            action: 'event.checklist.configure',
            resourceType: 'events',
            resourceId: eventId,
            before: current,
            after: next,
          },
          tx,
        );
        return { ...next, serviceEnabled, templatesReady };
      },
      { isolationLevel: 'ReadCommitted' },
    );
  }
  async enqueue(tx: Tx, registrationId: string, teamId: string, eventId: string) {
    if (!(await enabled(tx, eventId))) return;
    const templates = await versions(tx);
    await tx.registrationChecklistTask.create({
      data: {
        registrationId,
        teamId,
        eventId,
        templates,
        status: templates.length ? 'PENDING' : 'FAILED',
      },
    });
  }
  async state(registrationId: string) {
    const row = await this.db.client.registration.findFirst({
      where: { id: registrationId, targetType: 'EVENT' },
      select: { teamId: true, targetId: true, status: true, checklistTask: true },
    });
    if (!row) throw new BizException('NOT_FOUND');
    const task = row.checklistTask;
    const status = task?.status ?? 'NONE';
    const retryable =
      status === 'FAILED' &&
      task?.teamId === row.teamId &&
      task?.eventId === row.targetId &&
      ['AWAITING_PAYMENT', 'CONFIRMED'].includes(row.status) &&
      (await enabled(this.db.client, row.targetId));
    if (
      retryable &&
      !(await this.db.client.checklistTemplate.findFirst({
        where: { enabled: true },
        select: { id: true },
      }))
    ) {
      return { status, retryable: false, missingTemplates: true };
    }
    return { status, retryable };
  }
  private async run(registrationId: string, actor?: AuditActor) {
    await this.db.client.$transaction(
      async (tx) => {
        await lockConfigurationForRead(tx);
        const link = await tx.registrationChecklistTask.findUnique({
          where: { registrationId },
          select: { eventId: true },
        });
        if (!link && !actor) return;
        if (link) await tx.$queryRaw`SELECT id FROM events WHERE id=${link.eventId} FOR UPDATE`;
        await tx.$queryRaw`SELECT id FROM registrations WHERE id=${registrationId} FOR UPDATE`;
        const task = await tx.registrationChecklistTask.findUnique({ where: { registrationId } });
        if (!task || task.status !== (actor ? 'FAILED' : 'PENDING')) {
          if (actor && task?.status !== 'DONE') throw new BizException('INVALID_STATE_TRANSITION');
          return;
        }
        const { teamId, eventId } = task;
        const valid =
          (await tx.registration.count({
            where: {
              id: registrationId,
              targetType: 'EVENT',
              targetId: eventId,
              teamId,
              status: { in: ['AWAITING_PAYMENT', 'CONFIRMED'] },
            },
          })) &&
          (await enabled(tx, eventId)) &&
          (await tx.team.count({ where: { id: teamId, deletedAt: null } })) &&
          (await tx.event.count({ where: { id: eventId, deletedAt: null } }));
        if (!valid) {
          if (actor) throw new BizException('INVALID_STATE_TRANSITION');
          await tx.registrationChecklistTask.update({
            where: { registrationId },
            data: { status: 'SKIPPED' },
          });
          return;
        }
        const templates = await versions(tx);
        if (
          !templates.length ||
          (!actor && JSON.stringify(templates) !== JSON.stringify(task.templates))
        )
          throw new BizException('VERSION_CONFLICT');
        const row = await generateChecklist(tx, teamId, eventId);
        if (!row) throw new BizException('INVALID_STATE_TRANSITION');
        await tx.registrationChecklistTask.update({
          where: { registrationId },
          data: { status: 'DONE', templates },
        });
        if (actor)
          await this.audit.write(
            {
              ...actor,
              action: 'registration.checklist.repair',
              resourceType: 'registrations',
              resourceId: registrationId,
              before: { templates: task.templates },
              after: { checklistId: row.id, templates },
            },
            tx,
          );
      },
      { isolationLevel: 'ReadCommitted', timeout: 7000, maxWait: 2000 },
    );
  }
  async repair(id: string, actor: AuditActor) {
    await this.run(id, actor);
    return this.state(id);
  }
  async dispatch(registrationId: string) {
    try {
      await this.run(registrationId);
    } catch {
      this.logger.warn({ registrationId }, 'Checklist pending manual repair');
      await this.db.client.registrationChecklistTask
        .updateMany({ where: { registrationId, status: 'PENDING' }, data: { status: 'FAILED' } })
        .catch(() => this.logger.warn('Checklist will be retried'));
    }
  }
  async recover() {
    const tasks = await this.db.client.registrationChecklistTask.findMany({
      where: { status: 'PENDING', updatedAt: { lt: new Date(Date.now() - 60000) } },
      select: { registrationId: true },
      orderBy: { updatedAt: 'asc' },
      take: 10,
    });
    for (const t of tasks) await this.dispatch(t.registrationId);
  }
}
