import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { CloudBandMix, CloudBandTrack, Challenge, Prisma } from '../../generated/prisma/client';
import { Providers } from '../../infra/providers';
import { RedisStore } from '../../infra/redis';
import { renderCloudBand, CloudRenderInput } from '../../infra/cloud-band-renderer';
import { Jobs } from '../../jobs/jobs';
import { Principal } from '../auth/sessions';
import { permissionsForRoles } from '../auth/permissions';
import { Files } from '../files/files';
import { GraphAccess, GraphTx } from '../ecosystem/graph-access';
import { EcosystemPolicies, policyMinor } from '../ecosystem/policies';
import { currentMemberWhere } from '../ecosystem/activity-facts';
import { schoolRecord } from '../ecosystem/school-access';
import {
  CloudMixCreateDto,
  CloudQueryDto,
  CloudTrackCreateDto,
  CloudTrackPatchDto,
} from './cloud-band.dto';
type Input = { trackId: string; version: number; fileId: string; offsetMs: number; gain: number };
@Injectable()
export class CloudBand implements OnApplicationBootstrap {
  constructor(
    private readonly graph: GraphAccess,
    private readonly policies: EcosystemPolicies,
    private readonly files: Files,
    private readonly providers: Providers,
    private readonly jobs: Jobs,
    private readonly redis: RedisStore,
  ) {
    this.jobs.register('cloud-band.process', () => this.process());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT === 'true') return;
    await this.jobs.schedule('cloud-band.process', 60000);
  }
  private run<T>(p: Principal, write: boolean, fn: (tx: GraphTx) => Promise<T>) {
    return this.graph.run(
      p,
      async (tx) => {
        if (p.typ === 'user') await this.graph.feature(tx, 'learning');
        return fn(tx);
      },
      'ecosystem_learning',
      write,
      'cloudBand',
    );
  }
  private async challenge(tx: GraphTx, id: string) {
    await tx.$queryRaw`SELECT id FROM challenges WHERE id=${id} FOR UPDATE`;
    const c = await tx.challenge.findUnique({ where: { id } });
    if (!c || c.kind !== 'CLOUD_BAND' || !['TEAM', 'SECTION', 'CAMP'].includes(c.scopeType))
      throw new BizException('NOT_FOUND');
    return c;
  }
  private async manager(tx: GraphTx, p: Principal, c: Challenge) {
    if (p.typ === 'admin') return true;
    const u = await tx.user.findUniqueOrThrow({ where: { id: p.id } });
    return (
      !policyMinor(u) &&
      (c.scopeType === 'CAMP'
        ? await this.graph.campAllowed(tx, p, c.scopeId)
        : await this.graph.teamAllowed(tx, p, c.scopeId))
    );
  }
  private async member(tx: GraphTx, userId: string, c: Challenge) {
    if (c.status === 'DRAFT' || !(await tx.user.count({ where: { id: userId, status: 'ACTIVE' } })))
      return false;
    if (c.scopeType === 'CAMP') return this.graph.campMember(tx, userId, c.scopeId);
    const team = await tx.team.findFirst({
      where: { id: c.scopeId, deletedAt: null, mergedIntoId: null },
    });
    if (
      !team ||
      (team.schoolId &&
        !(await tx.school.count({
          where: { id: team.schoolId, status: 'ACTIVE', mergedIntoId: null },
        })))
    )
      return false;
    return !!(await tx.teamMember.count({
      where: {
        ...currentMemberWhere(userId),
        teamId: team.id,
        ...(c.scopeType === 'SECTION' ? { sectionCode: c.sectionCode } : {}),
      },
    }));
  }
  private async access(tx: GraphTx, p: Principal, c: Challenge, manage = false) {
    const manager = await this.manager(tx, p, c);
    if (!manager && (manage || !(await this.member(tx, p.id, c))))
      throw new BizException('FORBIDDEN');
    return manager;
  }
  private async rules(tx: GraphTx, c: Challenge) {
    const r = await this.policies.forScope(
      tx,
      'cloudBand.limits',
      c.scopeType === 'CAMP'
        ? { scopeType: 'PLATFORM', scopeId: 'PLATFORM' }
        : { scopeType: 'TEAM', scopeId: c.scopeId },
    );
    return Object.fromEntries(r.value.fields!.map((f) => [f.key, Number(f.value)]));
  }
  async authorize(p: Principal, id: string, manage = false) {
    await this.run(p, manage, async (tx) => {
      await this.access(tx, p, await this.challenge(tx, id), manage);
    });
  }
  permissions(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      const c = await this.challenge(tx, id);
      const canManage = await this.access(tx, p, c);
      const canViewMixes = canManage || !!(await this.contribution(tx, c.id, p.id));
      const { maxDurationSeconds, maxTracks } = await this.rules(tx, c);
      const now = new Date();
      const canSubmit =
        p.typ === 'user' &&
        c.status === 'OPEN' &&
        c.startAt <= now &&
        c.endAt > now &&
        (!canManage || (await this.member(tx, p.id, c))) &&
        !(await tx.cloudBandTrack.count({
          where: { challengeId: id, userId: p.id, status: { not: 'WITHDRAWN' } },
        }));
      const selectedCount = canManage
        ? await tx.cloudBandTrack.count({
            where: { challengeId: id, status: 'SELECTED', retainUntil: { gt: now } },
          })
        : undefined;
      return { canManage, canViewMixes, canSubmit, maxDurationSeconds, maxTracks, selectedCount };
    });
  }
  // Only one non-withdrawn track per member is allowed by submit().
  private contribution(tx: GraphTx, challengeId: string, userId: string) {
    return tx.cloudBandTrack.findFirst({
      where: { challengeId, userId, status: 'SELECTED', retainUntil: { gt: new Date() } },
      select: { id: true, version: true, fileId: true },
    });
  }
  private async allowedMixes(
    tx: GraphTx,
    c: Challenge,
    userId: string,
  ): Promise<Prisma.CloudBandMixWhereInput> {
    const track = await this.contribution(tx, c.id, userId);
    if (!track) return { id: { in: [] } };
    // Filter before count and pagination. A re-upload never authorizes old mixes.
    return {
      challengeId: c.id,
      status: 'READY',
      objectKey: { not: null },
      retainUntil: { gt: new Date() },
      inputs: {
        array_contains: [{ trackId: track.id, version: track.version, fileId: track.fileId }],
      },
    };
  }
  private async assertMixRead(tx: GraphTx, p: Principal, c: Challenge, id: string) {
    if (await this.access(tx, p, c)) return;
    const where = await this.allowedMixes(tx, c, p.id);
    if (!(await tx.cloudBandMix.count({ where: { AND: [{ id }, where] } })))
      throw new BizException('FORBIDDEN');
  }
  private async trackView(tx: GraphTx, p: Principal, t: CloudBandTrack, c: Challenge) {
    const u = await tx.user.findUnique({ where: { id: t.userId } });
    return {
      ...schoolRecord(t),
      challengeId: c.id,
      challengeTitle: c.title,
      displayName: u ? (policyMinor(u) ? u.nickname.slice(0, 1) + '**' : u.nickname) : '已注销成员',
      note: t.note,
      status: t.status,
      offsetMs: t.offsetMs,
      ...(t.suggestedOffsetMs != null ? { suggestedOffsetMs: t.suggestedOffsetMs } : {}),
      gain: t.gain,
      retainUntil: t.retainUntil.toISOString(),
      canWithdraw: p.typ === 'user' && p.id === t.userId && t.status !== 'WITHDRAWN',
    };
  }
  private mixView(m: CloudBandMix, c: Challenge) {
    return {
      ...schoolRecord(m),
      challengeId: c.id,
      challengeTitle: c.title,
      status: m.status,
      trackCount: (m.inputs as unknown as Input[]).length,
      durationSeconds: m.durationSeconds,
      errorCode: m.errorCode,
      retainUntil: m.retainUntil.toISOString(),
    };
  }
  list(p: Principal, q: CloudQueryDto, kind: 'tracks' | 'mixes') {
    return this.run(p, false, async (tx) => {
      if (!q.challengeId && p.typ !== 'admin')
        throw new BizException('VALIDATION_FAILED', 400, { field: 'challengeId' });
      const c = q.challengeId ? await this.challenge(tx, q.challengeId) : null;
      const manager = c ? await this.access(tx, p, c) : true;
      const where = {
        challengeId: q.challengeId,
        ...(kind === 'tracks' && !manager ? { userId: p.id } : {}),
      };
      const page = {
        where,
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        orderBy: { createdAt: 'desc' as const },
      };
      if (kind === 'tracks') {
        const [rows, total] = await Promise.all([
          tx.cloudBandTrack.findMany(page),
          tx.cloudBandTrack.count({ where }),
        ]);
        return pageResult(
          await Promise.all(
            rows.map(async (t) =>
              this.trackView(tx, p, t, c ?? (await this.challenge(tx, t.challengeId))),
            ),
          ),
          total,
          q,
        );
      }
      const mixWhere =
        !manager && c ? await this.allowedMixes(tx, c, p.id) : { challengeId: q.challengeId };
      const [rows, total] = await Promise.all([
        tx.cloudBandMix.findMany({ ...page, where: mixWhere }),
        tx.cloudBandMix.count({ where: mixWhere }),
      ]);
      return pageResult(
        await Promise.all(
          rows.map(async (r) => this.mixView(r, c ?? (await this.challenge(tx, r.challengeId)))),
        ),
        total,
        q,
      );
    });
  }
  submit(p: Principal, id: string, input: CloudTrackCreateDto, actor: AuditActor) {
    return this.run(p, true, async (tx) => {
      if (p.typ !== 'user' || !input.rightsConfirmed) throw new BizException('FORBIDDEN');
      const c = await this.challenge(tx, id);
      if (!(await this.member(tx, p.id, c))) throw new BizException('FORBIDDEN');
      const now = new Date();
      if (c.status !== 'OPEN' || c.startAt > now || c.endAt <= now)
        throw new BizException('INVALID_STATE_TRANSITION');
      if (
        await tx.cloudBandTrack.count({
          where: { challengeId: id, userId: p.id, status: { not: 'WITHDRAWN' } },
        })
      )
        throw new BizException('INVALID_STATE_TRANSITION', 409, {
          reason: 'WITHDRAW_PREVIOUS_TRACK_FIRST',
        });
      const file = await this.files.reference(tx, p, input.fileId, ['CLOUD_BAND_MEDIA']);
      if (
        file.bucket !== 'PRIVATE' ||
        !file.mime.match(/^(audio|video)\//) ||
        file.size > 30 * 1024 * 1024
      )
        throw new BizException('FILE_TYPE_NOT_ALLOWED');
      const limits = await this.rules(tx, c);
      const t = await tx.cloudBandTrack.create({
        data: {
          id: ulid(),
          challengeId: id,
          userId: p.id,
          fileId: file.id,
          suggestedOffsetMs: input.suggestedOffsetMs ?? null,
          note: input.note?.trim() ?? '',
          retainUntil: new Date(+now + limits.retentionDays * 86400000),
        },
      });
      await this.graph.log(tx, p, actor, 'cloud-track.submit', 'cloud-band-tracks', t.id, null, {
        challengeId: id,
        rightsConfirmed: true,
      });
      return this.trackView(tx, p, t, c);
    });
  }
  private async invalidate(tx: GraphTx, challengeId: string) {
    await tx.cloudBandMix.updateMany({
      where: { challengeId, status: { in: ['QUEUED', 'RUNNING', 'READY'] } },
      data: { status: 'CANCELLED', errorCode: 'TRACKS_CHANGED', version: { increment: 1 } },
    });
  }
  async authorizeTrack(p: Principal, id: string, withdraw = false) {
    await this.run(p, true, async (tx) => {
      const t = await tx.cloudBandTrack.findUnique({ where: { id } });
      if (!t) throw new BizException('NOT_FOUND');
      if (withdraw) {
        if (p.typ !== 'user' || t.userId !== p.id) throw new BizException('FORBIDDEN');
      } else await this.access(tx, p, await this.challenge(tx, t.challengeId), true);
    });
  }
  track(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      const t = await tx.cloudBandTrack.findUnique({ where: { id } });
      if (!t) throw new BizException('NOT_FOUND');
      const c = await this.challenge(tx, t.challengeId);
      const manage = await this.access(tx, p, c);
      if (!manage && t.userId !== p.id) throw new BizException('FORBIDDEN');
      return this.trackView(tx, p, t, c);
    });
  }
  update(p: Principal, id: string, input: CloudTrackPatchDto, actor: AuditActor, withdraw = false) {
    return this.run(p, true, async (tx) => {
      const t = await tx.cloudBandTrack.findUnique({ where: { id } });
      if (!t) throw new BizException('NOT_FOUND');
      const c = await this.challenge(tx, t.challengeId);
      if (withdraw) {
        if (p.typ !== 'user' || p.id !== t.userId) throw new BizException('FORBIDDEN');
      } else await this.access(tx, p, c, true);
      if (t.status === 'WITHDRAWN' || (!withdraw && t.retainUntil <= new Date()))
        throw new BizException('INVALID_STATE_TRANSITION');
      const data = {
        status: withdraw ? 'WITHDRAWN' : input.status,
        offsetMs: input.offsetMs,
        gain: input.gain,
        version: { increment: 1 },
      };
      if (input.status === null || input.offsetMs === null || input.gain === null)
        throw new BizException('VALIDATION_FAILED');
      if (
        !(await tx.cloudBandTrack.updateMany({ where: { id, version: input.version }, data })).count
      )
        throw new BizException('VERSION_CONFLICT');
      await this.invalidate(tx, c.id);
      if (withdraw)
        await tx.file.updateMany({ where: { id: t.fileId }, data: { status: 'DELETED' } });
      await this.graph.log(
        tx,
        p,
        actor,
        withdraw ? 'cloud-track.withdraw' : 'cloud-track.select',
        'cloud-band-tracks',
        id,
        { version: t.version },
        { version: t.version + 1 },
      );
      return this.trackView(tx, p, await tx.cloudBandTrack.findUniqueOrThrow({ where: { id } }), c);
    });
  }
  async createMix(p: Principal, id: string, input: CloudMixCreateDto, actor: AuditActor) {
    const result = await this.run(p, true, async (tx) => {
      const c = await this.challenge(tx, id);
      await this.access(tx, p, c, true);
      const now = new Date(),
        rules = await this.rules(tx, c);
      if (input.durationSeconds > rules.maxDurationSeconds)
        throw new BizException('VALIDATION_FAILED');
      if (
        await tx.cloudBandMix.count({
          where: { challengeId: id, status: { in: ['QUEUED', 'RUNNING'] } },
        })
      )
        throw new BizException('INVALID_STATE_TRANSITION', 409, { reason: 'MIX_ALREADY_RUNNING' });
      if (
        (await tx.cloudBandMix.count({
          where: { challengeId: id, createdAt: { gte: new Date(+now - 86400000) } },
        })) >= rules.maxRendersPerDay
      )
        throw new BizException('RATE_LIMITED');
      const tracks = await tx.cloudBandTrack.findMany({
        where: { challengeId: id, status: 'SELECTED', retainUntil: { gt: now } },
        orderBy: { id: 'asc' },
      });
      if (!tracks.length || tracks.length > rules.maxTracks)
        throw new BizException('VALIDATION_FAILED', 400, { reason: 'MIX_TRACK_COUNT' });
      const inputs = tracks.map((t) => ({
        trackId: t.id,
        version: t.version,
        fileId: t.fileId,
        offsetMs: t.offsetMs,
        gain: t.gain,
      }));
      if (!(await this.validInputs(tx, c, inputs)))
        throw new BizException('INVALID_STATE_TRANSITION');
      const m = await tx.cloudBandMix.create({
        data: {
          id: ulid(),
          challengeId: id,
          createdBy: p.id,
          creatorType: p.typ,
          durationSeconds: input.durationSeconds,
          inputs: inputs as Prisma.InputJsonValue,
          retainUntil: new Date(
            Math.min(...tracks.map((t) => +t.retainUntil), +now + rules.retentionDays * 86400000),
          ),
        },
      });
      await this.graph.log(tx, p, actor, 'cloud-mix.create', 'cloud-band-mixes', m.id, null, {
        challengeId: id,
        tracks: tracks.length,
      });
      return this.mixView(m, c);
    });
    // The minute scheduler recovers a kick failure without losing the committed request.
    await this.jobs.kick('cloud-band.process').catch(() => undefined);
    return result;
  }
  private async validInputs(tx: GraphTx, c: Challenge, inputs: Input[]) {
    if (!inputs.length || inputs.length > 8) return false;
    for (const i of inputs) {
      const t = await tx.cloudBandTrack.findFirst({
        where: {
          id: i.trackId,
          challengeId: c.id,
          status: 'SELECTED',
          version: i.version,
          fileId: i.fileId,
          retainUntil: { gt: new Date() },
        },
      });
      if (
        !t ||
        !(await this.member(tx, t.userId, c)) ||
        !(await tx.file.count({
          where: {
            id: t.fileId,
            ownerId: t.userId,
            ownerType: 'USER',
            status: 'READY',
            bucket: 'PRIVATE',
            purpose: 'CLOUD_BAND_MEDIA',
          },
        }))
      )
        return false;
    }
    return true;
  }
  mix(p: Principal, id: string) {
    return this.run(p, false, async (tx) => {
      const m = await tx.cloudBandMix.findUnique({ where: { id } });
      if (!m) throw new BizException('NOT_FOUND');
      const c = await this.challenge(tx, m.challengeId);
      await this.assertMixRead(tx, p, c, m.id);
      return this.mixView(m, c);
    });
  }
  media(p: Principal, kind: 'track' | 'mix', id: string) {
    return this.run(p, false, async (tx) => {
      if (kind === 'track') {
        const t = await tx.cloudBandTrack.findUnique({ where: { id } });
        if (!t || t.status === 'WITHDRAWN' || t.retainUntil <= new Date())
          throw new BizException('NOT_FOUND');
        const c = await this.challenge(tx, t.challengeId),
          manager = await this.access(tx, p, c);
        if (!(await this.member(tx, t.userId, c))) throw new BizException('NOT_FOUND');
        if (!manager && t.userId !== p.id) throw new BizException('FORBIDDEN');
        const f = await tx.file.findFirst({
          where: { id: t.fileId, bucket: 'PRIVATE', status: 'READY', purpose: 'CLOUD_BAND_MEDIA' },
        });
        if (!f) throw new BizException('NOT_FOUND');
        return { objectKey: f.objectKey, size: f.size, mime: f.mime };
      }
      const m = await tx.cloudBandMix.findUnique({ where: { id } });
      if (!m) throw new BizException('NOT_FOUND');
      const c = await this.challenge(tx, m.challengeId);
      await this.assertMixRead(tx, p, c, m.id);
      if (
        m.status !== 'READY' ||
        !m.objectKey ||
        m.retainUntil <= new Date() ||
        !(await this.validInputs(tx, c, m.inputs as unknown as Input[]))
      )
        throw new BizException('NOT_FOUND');
      return { objectKey: m.objectKey, size: m.size!, mime: 'video/mp4' };
    });
  }
  async bytes(p: Principal, kind: 'track' | 'mix', id: string, range?: string) {
    const media = await this.media(p, kind, id);
    let start = 0,
      end = media.size - 1;
    if (range) {
      const m = /^bytes=(\d+)-(\d*)$/.exec(range);
      if (!m) throw new BizException('VALIDATION_FAILED');
      start = Number(m[1]);
      end = Math.min(m[2] ? Number(m[2]) : end, end);
      if (start > end || start < 0 || !Number.isSafeInteger(start))
        throw new BizException('VALIDATION_FAILED');
    }
    const data = await this.providers.storage.readRange('PRIVATE', media.objectKey, start, end);
    return { ...media, data, start, end, partial: !!range };
  }
  private async runnable(tx: GraphTx, m: CloudBandMix, c: Challenge) {
    if (
      m.retainUntil <= new Date() ||
      (await tx.featureFlag.count({
        where: { key: { in: ['cloudBand', 'learning'] }, enabled: true },
      })) !== 2
    )
      return false;
    if (!(await this.validInputs(tx, c, m.inputs as unknown as Input[]))) return false;
    if (m.creatorType === 'admin') {
      const a = await tx.admin.findFirst({
        where: { id: m.createdBy, status: 'ACTIVE', deletedAt: null },
        include: { roles: { include: { role: true } } },
      });
      return (
        !!a && permissionsForRoles(a.roles.map((r) => r.role)).includes('ecosystem_learning:write')
      );
    }
    if (!(await tx.user.count({ where: { id: m.createdBy, status: 'ACTIVE' } }))) return false;
    return this.manager(tx, { typ: 'user', id: m.createdBy, sessionId: '', permissions: [] }, c);
  }
  async process() {
    const token = ulid();
    if (!(await this.redis.client.set('cloud-band:render-lock', token, 'EX', 900, 'NX'))) return;
    let job: CloudBandMix | null = null;
    const heartbeat = setInterval(() => {
      void this.redis.client
        .eval(
          "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('EXPIRE',KEYS[1],900) end return 0",
          1,
          'cloud-band:render-lock',
          token,
        )
        .catch(() => undefined);
    }, 60000);
    heartbeat.unref();
    try {
      await this.cleanup();
      if (
        !(await this.graph.db.client.featureFlag.findUnique({ where: { key: 'cloudBand' } }))
          ?.enabled
      )
        return;
      job = await this.graph.db.client.$transaction(async (tx) => {
        const next = await tx.cloudBandMix.findFirst({
          where: { status: 'QUEUED', retainUntil: { gt: new Date() } },
          orderBy: { createdAt: 'asc' },
        });
        if (!next) return null;
        const c = await this.challenge(tx, next.challengeId);
        if (!(await this.runnable(tx, next, c))) {
          await tx.cloudBandMix.update({
            where: { id: next.id },
            data: {
              status: 'CANCELLED',
              errorCode: 'ACCESS_OR_TRACKS_CHANGED',
              version: { increment: 1 },
            },
          });
          return null;
        }
        return tx.cloudBandMix.update({
          where: { id: next.id },
          data: {
            status: 'RUNNING',
            objectKey: `cloud-band/${next.id}.mp4`,
            version: { increment: 1 },
          },
        });
      });
      if (!job) return;
      const source: CloudRenderInput[] = [];
      for (const input of job.inputs as unknown as Input[]) {
        const f = await this.graph.db.client.file.findUniqueOrThrow({
            where: { id: input.fileId },
          }),
          head = await this.providers.storage.headObject('PRIVATE', f.objectKey);
        if (!head || head.size > 30 * 1024 * 1024) throw new Error('CLOUD_RENDER_MEDIA_INVALID');
        source.push({
          bytes: await this.providers.storage.readRange(
            'PRIVATE',
            f.objectKey,
            0,
            head.size - 1,
            head.etag,
          ),
          offsetMs: input.offsetMs,
          gain: input.gain,
        });
      }
      const output = await renderCloudBand(source, job.durationSeconds),
        key = `cloud-band/${job.id}.mp4`;
      await this.providers.storage.putObject('PRIVATE', key, output, 'video/mp4');
      const saved = await this.graph.db.client.$transaction(async (tx) => {
        const c = await this.challenge(tx, job!.challengeId),
          current = await tx.cloudBandMix.findUniqueOrThrow({ where: { id: job!.id } });
        if (
          current.status !== 'RUNNING' ||
          !(await this.runnable(tx, current, c)) ||
          (await this.redis.client.get('cloud-band:render-lock')) !== token
        ) {
          await tx.cloudBandMix.updateMany({
            where: { id: current.id, status: 'RUNNING' },
            data: {
              status: 'CANCELLED',
              errorCode: 'ACCESS_OR_TRACKS_CHANGED',
              version: { increment: 1 },
            },
          });
          return false;
        }
        await tx.cloudBandMix.update({
          where: { id: current.id },
          data: { status: 'READY', objectKey: key, size: output.length, version: { increment: 1 } },
        });
        return true;
      });
      if (!saved) await this.providers.storage.deleteObject('PRIVATE', key);
    } catch (error) {
      if (job)
        await this.graph.db.client.cloudBandMix.updateMany({
          where: { id: job.id, status: 'RUNNING' },
          data: {
            status: 'FAILED',
            errorCode:
              error instanceof Error &&
              [
                'CLOUD_RENDER_LIMIT',
                'CLOUD_RENDER_DISK_LOW',
                'CLOUD_RENDER_MEDIA_INVALID',
              ].includes(error.message)
                ? error.message
                : 'CLOUD_RENDER_FAILED',
            version: { increment: 1 },
          },
        });
    } finally {
      clearInterval(heartbeat);
      await this.redis.client.eval(
        "if redis.call('GET',KEYS[1])==ARGV[1] then return redis.call('DEL',KEYS[1]) end return 0",
        1,
        'cloud-band:render-lock',
        token,
      );
    }
  }
  private async cleanup() {
    const db = this.graph.db.client,
      now = new Date();
    await db.cloudBandMix.updateMany({
      where: { status: 'RUNNING', updatedAt: { lt: new Date(+now - 900000) } },
      data: { status: 'FAILED', errorCode: 'WORKER_INTERRUPTED', version: { increment: 1 } },
    });
    await db.$executeRaw`UPDATE files f LEFT JOIN cloud_band_tracks t ON t.file_id=f.id
      SET f.status='DELETED',f.updated_at=NOW(3) WHERE f.purpose='CLOUD_BAND_MEDIA' AND f.status='READY'
      AND f.created_at < ${new Date(+now - 86400000)} AND t.id IS NULL`;
    const expired = await db.cloudBandTrack.findMany({
      where: { status: { not: 'WITHDRAWN' }, retainUntil: { lte: now } },
      take: 100,
    });
    for (const t of expired)
      await db.$transaction(async (tx) => {
        await this.challenge(tx, t.challengeId);
        await tx.cloudBandTrack.update({
          where: { id: t.id },
          data: { status: 'WITHDRAWN', note: '', version: { increment: 1 } },
        });
        await tx.file.updateMany({ where: { id: t.fileId }, data: { status: 'DELETED' } });
        await this.invalidate(tx, t.challengeId);
      });
    const mixes = await db.cloudBandMix.findMany({
      where: {
        OR: [
          { status: { in: ['CANCELLED', 'FAILED'] }, objectKey: { not: null } },
          { retainUntil: { lte: now }, status: { not: 'CANCELLED' } },
        ],
      },
      take: 100,
    });
    for (const m of mixes) {
      if (m.objectKey) await this.providers.storage.deleteObject('PRIVATE', m.objectKey);
      await db.cloudBandMix.update({
        where: { id: m.id },
        data: {
          status: m.retainUntil <= now ? 'CANCELLED' : m.status,
          objectKey: null,
          version: { increment: 1 },
        },
      });
    }
  }
}
