import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Env } from '../../config/env';
import { Assessment, Prisma } from '../../generated/prisma/client';
import { Providers } from '../../infra/providers';
import { Jobs } from '../../jobs/jobs';
import { lockAccount } from '../auth/account-state';
import { Principal } from '../auth/sessions';
import { GraphAccess, GraphTx } from '../ecosystem/graph-access';
import { AssessmentInputDto, AssessmentDto } from '../ecosystem/learning.dto';
import { Files } from '../files/files';
import { lockConfiguration } from '../site/configuration';
import { ASSESSMENT_NOTICES, AssessmentAccess } from './assessment-access';
import { AssessmentConsentInputDto, AssessmentQueryDto } from './assessments.dto';
import { CheckIns } from './checkins';
import { curriculumAccess, lessonReady } from './curriculum-access';
const metricLimits: Record<string, Record<string, [number, number]>> = {
  POSE: { durationSeconds: [0, 86400], sampleCount: [0, 10000000] },
  RHYTHM: {
    durationSeconds: [0, 86400],
    beatCount: [0, 100000],
    bpm: [1, 400],
    meanOffsetMs: [-10000, 10000],
    meanAbsoluteErrorMs: [0, 10000],
    maxErrorMs: [0, 10000],
  },
  PITCH: {
    durationSeconds: [0, 86400],
    noteCount: [0, 100000],
    meanCents: [-2400, 2400],
    correctPercent: [0, 100],
  },
};
export function assessmentMetrics(kind: string, fields: { key: string; value: string }[]) {
  const limits = metricLimits[kind];
  if (
    !limits ||
    fields.length > Object.keys(limits).length ||
    new Set(fields.map((f) => f.key)).size !== fields.length
  )
    throw new BizException('VALIDATION_FAILED');
  return fields.map((f) => {
    const bound = limits[f.key],
      value = Number(f.value);
    if (
      !bound ||
      !f.value.trim() ||
      !Number.isFinite(value) ||
      value < bound[0] ||
      value > bound[1] ||
      (/Count$/.test(f.key) && !Number.isInteger(value))
    )
      throw new BizException('VALIDATION_FAILED', 400, { field: 'metrics', key: f.key });
    return { key: f.key, value: String(value) };
  });
}
const view = (r: Assessment): AssessmentDto => ({
  id: r.id,
  userId: r.userId,
  lessonId: r.lessonId,
  kind: r.kind,
  score: r.score,
  metrics: r.metrics as unknown as AssessmentDto['metrics'],
  source: 'CLIENT_REPORTED',
  checkInIds: r.checkInIds as string[],
  ...(r.completion !== null ? { completion: r.completion } : {}),
  ...(r.rawFileId && r.rawExpiresAt && r.rawExpiresAt > new Date()
    ? { rawFileId: r.rawFileId, rawExpiresAt: r.rawExpiresAt.toISOString() }
    : {}),
  createdAt: r.createdAt.toISOString(),
});
@Injectable()
export class Assessments implements OnApplicationBootstrap {
  constructor(
    private readonly graph: GraphAccess,
    private readonly access: AssessmentAccess,
    private readonly files: Files,
    private readonly checkins: CheckIns,
    private readonly env: Env,
    private readonly providers: Providers,
    private readonly jobs: Jobs,
  ) {
    jobs.register('assessments.cleanup', () => this.cleanup());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('assessments.cleanup', 3600000);
  }
  private run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    if (p.typ === 'admin') return this.graph.run(p, fn, 'ecosystem_learning', write, 'learning');
    // Privacy controls and deletion stay available even when learning is switched off.
    return this.graph.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        await lockAccount(tx, p.id, { active: true, sessionId: p.sessionId });
        return fn(tx);
      },
      { isolationLevel: 'ReadCommitted', timeout: 30000 },
    );
  }
  private async lesson(tx: GraphTx, userId: string, id: string) {
    const lesson = await tx.lesson.findFirst({ where: { id, deletedAt: null } }),
      course = lesson
        ? await tx.course.findFirst({
            where: {
              id: lesson.courseId,
              deletedAt: null,
              status: 'PUBLISHED',
              publishedAt: { lte: new Date() },
            },
          })
        : null;
    if (!lesson || !course || !(await lessonReady(tx, lesson, this.env.get('VOD_PROVIDER'))))
      throw new BizException('NOT_FOUND');
    const allowed = await curriculumAccess(tx, course, userId, lesson);
    if (allowed !== 'OK') throw new BizException('FORBIDDEN', 403, { reason: allowed });
  }
  authorize(p: Principal, input: AssessmentInputDto) {
    return this.run(p, false, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      await this.graph.feature(tx, 'learning');
      await this.lesson(tx, p.id, input.lessonId);
      await this.access.require(
        tx,
        p.id,
        input.kind === 'POSE' ? 'CAMERA' : 'AUDIO',
        input.kind === 'POSE' ? input.consentId : undefined,
      );
      if (input.rawFileId) await this.access.require(tx, p.id, 'RAW_AUDIO', input.consentId);
    });
  }
  create(p: Principal, input: AssessmentInputDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      await this.graph.feature(tx, 'learning');
      await this.lesson(tx, p.id, input.lessonId);
      const state = await this.access.require(
          tx,
          p.id,
          input.kind === 'POSE' ? 'CAMERA' : 'AUDIO',
          input.kind === 'POSE' ? input.consentId : undefined,
        ),
        metrics = assessmentMetrics(input.kind, input.metrics);
      if (input.kind === 'POSE' && input.rawFileId) throw new BizException('VALIDATION_FAILED');
      let rawExpiresAt: Date | undefined,
        consentId = state.consent?.id;
      if (input.rawFileId) {
        const consent = await this.access.require(tx, p.id, 'RAW_AUDIO', input.consentId);
        consentId = consent.consent?.id;
        const file = await this.files.reference(tx, p, input.rawFileId, ['ASSESSMENT_AUDIO']);
        if (file.bucket !== 'PRIVATE' || !file.mime.startsWith('audio/'))
          throw new BizException('VALIDATION_FAILED');
        if (await tx.assessment.count({ where: { rawFileId: file.id } }))
          throw new BizException('VERSION_CONFLICT');
        const storage = await this.access.policies.forDomain(tx, 'assessment.storage', p.id),
          days = Number(storage.value.fields!.find((f) => f.key === 'rawRetentionDays')!.value);
        rawExpiresAt = new Date(Date.now() + days * 86400000);
      } else if (input.kind !== 'POSE' && input.consentId)
        throw new BizException('VALIDATION_FAILED');
      const completion = input.completion ?? (input.kind === 'POSE' ? input.score : undefined),
        checkInIds =
          completion === undefined
            ? []
            : await this.checkins.onAssessment(tx, p.id, input.lessonId, input.kind, completion);
      const row = await tx.assessment.create({
        data: {
          id: ulid(),
          userId: p.id,
          lessonId: input.lessonId,
          kind: input.kind,
          score: input.score,
          metrics,
          completion,
          rawFileId: input.rawFileId,
          rawExpiresAt,
          consentId,
          checkInIds,
        },
      });
      await this.graph.log(tx, p, actor, 'assessment.create', 'assessments', row.id, null, {
        kind: row.kind,
        lessonId: row.lessonId,
      });
      return view(row);
    });
  }
  list(p: Principal, q: AssessmentQueryDto) {
    return this.run(p, false, async (tx) => {
      const where: Prisma.AssessmentWhereInput = {
          ...(p.typ === 'user' ? { userId: p.id } : {}),
          ...(q.lessonId ? { lessonId: q.lessonId } : {}),
          ...(q.kind ? { kind: q.kind } : {}),
        },
        rows = await tx.assessment.findMany({
          where,
          orderBy: { id: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        });
      return pageResult(
        rows.map((r) => {
          const v = view(r);
          if (p.typ === 'admin') {
            delete v.rawFileId;
            delete v.rawExpiresAt;
          }
          return v;
        }),
        await tx.assessment.count({ where }),
        q,
      );
    });
  }
  private async owned(tx: GraphTx, p: Principal, id: string) {
    if (p.typ !== 'user') throw new BizException('FORBIDDEN');
    const row = await tx.assessment.findFirst({ where: { id, userId: p.id } });
    if (!row) throw new BizException('NOT_FOUND');
    return row;
  }
  media(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      const row = await this.owned(tx, p, id);
      await this.access.require(tx, p.id, 'RAW_AUDIO');
      if (!row.rawFileId || !row.rawExpiresAt || row.rawExpiresAt <= new Date())
        throw new BizException('NOT_FOUND');
      const file = await this.files.reference(tx, p, row.rawFileId, ['ASSESSMENT_AUDIO']);
      const seconds = Math.min(60, Math.floor((+row.rawExpiresAt - Date.now()) / 1000));
      if (seconds <= 0) throw new BizException('NOT_FOUND');
      return {
        url: await this.providers.storage.signGetUrl('PRIVATE', file.objectKey, seconds),
        expiresAt: new Date(Date.now() + seconds * 1000),
      };
    });
  }
  remove(p: Principal, id: string, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      const row = await this.owned(tx, p, id);
      if (row.rawFileId)
        await tx.file.updateMany({ where: { id: row.rawFileId }, data: { status: 'DELETED' } });
      await tx.assessment.delete({ where: { id } });
      await this.graph.log(
        tx,
        p,
        actor,
        'assessment.delete',
        'assessments',
        id,
        { kind: row.kind },
        null,
      );
      return { ok: true };
    });
  }
  consent(p: Principal, input?: AssessmentConsentInputDto, actor?: AuditActor) {
    return this.run(p, !!input, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      if (input) {
        const old = await tx.assessmentConsent.findUnique({
          where: { userId_kind: { userId: p.id, kind: input.kind } },
        });
        if ((old?.version ?? 0) !== input.version) throw new BizException('VERSION_CONFLICT');
        const state = await this.access.state(tx, p.id, input.kind);
        if (
          input.accepted &&
          (!state.enabled || (state.guardianRequired && !state.guardianApproved))
        )
          throw new BizException('POLICY_DENIED', 403, {
            reason: !state.enabled ? 'ASSESSMENT_DISABLED' : 'GUARDIAN_CONSENT_REQUIRED',
          });
        await tx.assessmentConsent.upsert({
          where: { userId_kind: { userId: p.id, kind: input.kind } },
          create: { id: ulid(), userId: p.id, kind: input.kind, accepted: input.accepted },
          update: { accepted: input.accepted, version: { increment: 1 } },
        });
        if (!input.accepted && input.kind === 'RAW_AUDIO') {
          await tx.file.updateMany({
            where: { ownerId: p.id, ownerType: 'USER', purpose: 'ASSESSMENT_AUDIO' },
            data: { status: 'DELETED' },
          });
          await tx.assessment.updateMany({
            where: { userId: p.id },
            data: { rawFileId: null, rawExpiresAt: null },
          });
        }
        await this.graph.log(
          tx,
          p,
          actor!,
          'assessment.consent',
          'assessment_consents',
          p.id,
          old ? { kind: old.kind, accepted: old.accepted } : null,
          { kind: input.kind, accepted: input.accepted, noticeVersion: 1 },
        );
      }
      return Promise.all(
        (['CAMERA', 'RAW_AUDIO'] as const).map(async (kind) => {
          const { consent, enabled, guardianRequired, guardianApproved } = await this.access.state(
            tx,
            p.id,
            kind,
          );
          return {
            kind,
            accepted: consent?.accepted ?? false,
            version: consent?.version ?? 0,
            noticeVersion: consent?.noticeVersion ?? 1,
            notice: ASSESSMENT_NOTICES[kind],
            enabled,
            guardianRequired,
            guardianApproved,
            ...(consent ? { id: consent.id, updatedAt: consent.updatedAt.toISOString() } : {}),
          };
        }),
      );
    });
  }
  async cleanup() {
    const db = this.graph.db.client,
      now = new Date();
    await db.$transaction(async (tx) => {
      await lockConfiguration(tx);
      const rows = await tx.assessment.findMany({
        where: { rawFileId: { not: null }, rawExpiresAt: { lte: now } },
        take: 200,
      });
      await tx.file.updateMany({
        where: { id: { in: rows.map((r) => r.rawFileId!) } },
        data: { status: 'DELETED' },
      });
      await tx.assessment.updateMany({
        where: { id: { in: rows.map((r) => r.id) } },
        data: { rawFileId: null, rawExpiresAt: null },
      });
      const candidates = await tx.$queryRaw<
        { id: string }[]
      >`SELECT f.id FROM files f LEFT JOIN assessments a ON a.raw_file_id=f.id WHERE f.purpose='ASSESSMENT_AUDIO' AND f.status='READY' AND f.created_at<${new Date(+now - 86400000)} AND a.id IS NULL ORDER BY f.id LIMIT 200`;
      await tx.file.updateMany({
        where: { id: { in: candidates.map((f) => f.id) } },
        data: { status: 'DELETED' },
      });
    });
  }
}
