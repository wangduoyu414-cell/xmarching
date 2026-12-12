import { resultPublication } from '../registrations/publication';
import { Injectable } from '@nestjs/common';
import { randomBytes } from 'node:crypto';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { RateLimit } from '../../common/redis-tools';
import { Env } from '../../config/env';
import { Follow, ShareCard } from '../../generated/prisma/client';
import { Providers } from '../../infra/providers';
import { Principal } from '../auth/sessions';
import { analyticsEnabled, recordActivity } from './activity-facts';
import { CommunityAccess } from './community-access';
import { GraphAccess, GraphTx } from './graph-access';
import { publicGearWhere } from './gear';
import {
  FollowDeleteInputDto,
  FollowDto,
  FollowInputDto,
  ShareCardDto,
  ShareCardInputDto,
  VerifyResultDto,
} from './graph.dto';
import { EcosystemPolicies } from './policies';
import { schoolRecord } from './school-access';
import { renderSharePoster } from './share-poster';
import { PlanListQueryDto } from './shared.dto';
import { currentResumeExport, resumeSources } from './resume-sources';

const label = (value: unknown): string => {
  if (typeof value === 'string') return value;
  const text = value as Record<string, string> | null;
  return text?.['zh-CN'] ?? text?.en ?? Object.values(text ?? {})[0] ?? '';
};
const followView = (r: Follow): FollowDto => ({
  ...schoolRecord(r),
  targetType: r.targetType as FollowDto['targetType'],
  targetId: r.targetId,
  level: r.level as FollowDto['level'],
});
type PublicRecord = { title: string; path: string; source: string };

@Injectable()
export class GraphSharing {
  constructor(
    private readonly access: GraphAccess,
    private readonly community: CommunityAccess,
    private readonly providers: Providers,
    private readonly env: Env,
    private readonly policies: EcosystemPolicies,
    private readonly rate: RateLimit,
  ) {}

  /** Resolve afresh for both issuance and every verification/redirect; never trust poster snapshots. */
  async target(tx: GraphTx, type: string, id: string): Promise<PublicRecord | null> {
    if (!(await tx.featureFlag.findUnique({ where: { key: 'graph' } }))?.enabled) return null;
    const base = { id, deletedAt: null, status: 'PUBLISHED' };
    switch (type) {
      case 'RESUME_EXPORT': {
        const current = await currentResumeExport(tx, id, this.access, this.policies);
        if (!current) return null;
        if (current.row.visibility === 'PUBLIC') {
          const person = await tx.person.findFirst({ where: { userId: current.row.userId } });
          if (!person || !(await this.access.personPublic(tx, person))) return null;
          return {
            title: current.resume.displayName,
            path: '/people/' + person.slug,
            source: '联盟核验 · ' + current.items.length + ' 项当前有效来源记录',
          };
        }
        return {
          title: '联盟核验',
          path: '/verify/' + current.row.verifyCode,
          source: current.items.length + ' 项当前有效来源记录；个人信息不公开',
        };
      }
      case 'CERTIFICATE': {
        const certificate = await tx.resumeCertificate.findUnique({ where: { id } });
        if (!certificate) return null;
        const person = await tx.person.findFirst({ where: { userId: certificate.userId } });
        if (!person || !(await this.access.personPublic(tx, person))) return null;
        const item = (
          await resumeSources(tx, certificate.userId, this.access, this.policies)
        ).items.find((i) => i.key === 'CERTIFICATE:' + id && i.visibility === 'PUBLIC');
        return item
          ? {
              title: person.displayName + ' · ' + item.title,
              path: '/people/' + person.slug,
              source: item.source.label,
            }
          : null;
      }
      case 'POST': {
        if (!(await tx.featureFlag.findUnique({ where: { key: 'community' } }))?.enabled)
          return null;
        try {
          const r = await this.community.post(tx, undefined, id);
          return {
            title: r.title || '社区内容',
            path: '/api/v1/posts/' + r.id,
            source: '公开社区内容',
          };
        } catch (error) {
          if (error instanceof BizException && error.code === 'NOT_FOUND') return null;
          throw error;
        }
      }
      case 'ANNUAL_REVIEW': {
        if (!(await tx.featureFlag.findUnique({ where: { key: 'yearbook' } }))?.enabled)
          return null;
        const r = await tx.annualReview.findUnique({ where: { id } });
        if (!r || r.subjectType !== 'TEAM') return null;
        const book = await tx.yearbook.findUnique({ where: { year: r.year } });
        if (!book?.publishedAt || !(book.entries as { id: string }[]).some((e) => e.id === id))
          return null;
        const team = await this.target(tx, 'TEAM', r.subjectId);
        return team
          ? {
              title: team.title + ' · ' + r.year + ' 年度回顾',
              path: '/community/yearbook/' + r.year,
              source: '已发布年鉴中的乐团年度回顾',
            }
          : null;
      }
      case 'GEAR': {
        if (!(await tx.featureFlag.findUnique({ where: { key: 'gear' } }))?.enabled) return null;
        const r = await tx.gearModel.findFirst({ where: { ...publicGearWhere(), id } });
        return r ? { title: label(r.name), path: '/gear/' + r.slug, source: '装备公开档案' } : null;
      }
      case 'TEAM': {
        const r = await tx.team.findFirst({ where: { ...base, status: 'PUBLISHED' } });
        return r
          ? { title: label(r.name), path: '/teams/' + r.slug, source: '乐团公开档案' }
          : null;
      }
      case 'SHOW': {
        const r = await tx.show.findFirst({ where: { ...base, mergedIntoId: null } });
        return r && (await this.target(tx, 'TEAM', r.teamId))
          ? { title: label(r.title), path: '/shows/' + r.id, source: '节目公开档案' }
          : null;
      }
      case 'PERSON': {
        const r = await tx.person.findUnique({ where: { id } });
        return r && (await this.access.personPublic(tx, r))
          ? { title: r.displayName, path: '/people/' + r.id, source: '人物公开档案' }
          : null;
      }
      case 'ORG': {
        if (!(await tx.featureFlag.findUnique({ where: { key: 'organizations' } }))?.enabled)
          return null;
        const r = await tx.organization.findFirst({ where: { ...base, mergedIntoId: null } });
        return r ? { title: label(r.name), path: '/orgs/' + r.slug, source: '机构公开档案' } : null;
      }
      case 'EVENT': {
        const r = await tx.event.findFirst({
          where: { id, deletedAt: null, status: { in: ['PUBLISHED', 'ARCHIVED'] } },
        });
        return r
          ? { title: label(r.name), path: '/events/' + r.slug, source: '赛事公开档案' }
          : null;
      }
      case 'CREDIT': {
        const r = await tx.credit.findFirst({ where: { id, status: 'CONFIRMED' } });
        if (!r?.subjectId || !['PERSON', 'ORG'].includes(r.subjectType)) return null;
        if (r.subjectType === 'PERSON') {
          const person = await tx.person.findUnique({ where: { id: r.subjectId } });
          if (person?.userId) {
            const privacy = await tx.resumePrivacy.findUnique({
              where: { userId_itemKey: { userId: person.userId, itemKey: 'CREDIT:' + r.id } },
            });
            if (privacy && privacy.visibility !== 'PUBLIC') return null;
          }
        }
        const [show, subject] = await Promise.all([
          this.target(tx, 'SHOW', r.showId),
          this.target(tx, r.subjectType, r.subjectId),
        ]);
        return show && subject
          ? {
              title: subject.title + ' · ' + show.title,
              path: show.path,
              source: '双方确认的合作署名',
            }
          : null;
      }
      case 'PARTICIPATION_CARD': {
        const r = await tx.eventResult.findFirst({ where: { id, published: true } });
        if (!r) return null;
        if ((await resultPublication(tx, [r.eventId]))(r.eventId, r.teamId) !== null) return null;
        const [team, event] = await Promise.all([
          this.target(tx, 'TEAM', r.teamId),
          this.target(tx, 'EVENT', r.eventId),
        ]);
        return team && event
          ? {
              title: team.title,
              path: event.path + '#results',
              source:
                label((await tx.event.findUniqueOrThrow({ where: { id: r.eventId } })).name) +
                ' · 已发布参演记录',
            }
          : null;
      }
      default:
        return null;
    }
  }
  async follow(p: Principal, input: FollowInputDto | FollowDeleteInputDto, remove = false) {
    return this.access.run(
      p,
      async (tx) => {
        if (p.typ !== 'user') throw new BizException('FORBIDDEN');
        const key = { userId: p.id, targetType: input.targetType, targetId: input.targetId };
        if (remove) {
          await tx.follow.deleteMany({ where: key });
          return { ok: true };
        }
        if (['SPACE', 'POST'].includes(input.targetType)) {
          await this.access.feature(tx, 'community');
          if (input.targetType === 'SPACE') await this.community.space(tx, p, input.targetId);
          else await this.community.post(tx, p, input.targetId);
        } else if (!(await this.target(tx, input.targetType, input.targetId)))
          throw new BizException('NOT_FOUND');
        const level = (input as FollowInputDto).level;
        const old = await tx.follow.findUnique({ where: { userId_targetType_targetId: key } });
        const row =
          old?.level === level
            ? old
            : await tx.follow.upsert({
                where: { userId_targetType_targetId: key },
                create: { ...key, id: ulid(), level },
                update: { level, version: { increment: 1 } },
              });
        return followView(row);
      },
      'ecosystem_graph',
      true,
      ['SPACE', 'POST'].includes(input.targetType) ? 'community' : 'graph',
    );
  }
  async follows(p: Principal, q: PlanListQueryDto) {
    return this.access.run(
      p,
      async (tx) => {
        const where = {
          userId: p.typ === 'user' ? p.id : q.scopeId,
          targetType: q.targetType,
          targetId: q.targetId,
        };
        const [rows, count] = await Promise.all([
          tx.follow.findMany({
            where,
            orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
            take: q.pageSize,
            skip: (q.page - 1) * q.pageSize,
          }),
          tx.follow.count({ where }),
        ]);
        return pageResult(rows.map(followView), count, q);
      },
      'ecosystem_graph',
      false,
      ['SPACE', 'POST'].includes(q.targetType ?? '') ? 'community' : 'graph',
    );
  }
  shareUrl(code: string) {
    return new URL('/api/v1/go/' + code, this.env.get('APP_BASE_URL')).href;
  }
  async targets(p: Principal, q: PlanListQueryDto) {
    return this.access.run(
      p,
      async (tx) => {
        const args = {
          take: q.pageSize,
          skip: (q.page - 1) * q.pageSize,
          orderBy: { id: 'desc' as const },
        };
        const type = q.targetType ?? 'TEAM';
        const [rows, total] =
          type === 'TEAM'
            ? await Promise.all([
                tx.team.findMany({ ...args, where: { deletedAt: null, status: 'PUBLISHED' } }),
                tx.team.count({ where: { deletedAt: null, status: 'PUBLISHED' } }),
              ])
            : type === 'SHOW'
              ? await Promise.all([
                  tx.show.findMany({
                    ...args,
                    where: { deletedAt: null, mergedIntoId: null, status: 'PUBLISHED' },
                  }),
                  tx.show.count({
                    where: { deletedAt: null, mergedIntoId: null, status: 'PUBLISHED' },
                  }),
                ])
              : type === 'PERSON'
                ? await Promise.all([
                    tx.person.findMany({
                      ...args,
                      where: {
                        deletedAt: null,
                        mergedIntoId: null,
                        status: 'PUBLISHED',
                        visibility: 'PUBLIC',
                        isMinor: false,
                      },
                    }),
                    tx.person.count({
                      where: {
                        deletedAt: null,
                        mergedIntoId: null,
                        status: 'PUBLISHED',
                        visibility: 'PUBLIC',
                        isMinor: false,
                      },
                    }),
                  ])
                : type === 'ORG'
                  ? await Promise.all([
                      tx.organization.findMany({
                        ...args,
                        where: { deletedAt: null, mergedIntoId: null, status: 'PUBLISHED' },
                      }),
                      tx.organization.count({
                        where: { deletedAt: null, mergedIntoId: null, status: 'PUBLISHED' },
                      }),
                    ])
                  : type === 'CREDIT'
                    ? await Promise.all([
                        tx.credit.findMany({ ...args, where: { status: 'CONFIRMED' } }),
                        tx.credit.count({ where: { status: 'CONFIRMED' } }),
                      ])
                    : type === 'PARTICIPATION_CARD'
                      ? await Promise.all([
                          tx.eventResult.findMany({ ...args, where: { published: true } }),
                          tx.eventResult.count({ where: { published: true } }),
                        ])
                      : type === 'GEAR'
                        ? await Promise.all([
                            tx.gearModel.findMany({ ...args, where: publicGearWhere() }),
                            tx.gearModel.count({ where: publicGearWhere() }),
                          ])
                        : type === 'POST'
                          ? await Promise.all([
                              tx.communityPost.findMany({
                                ...args,
                                where: {
                                  AND: [
                                    await this.community.postWhere(tx),
                                    { status: 'PUBLISHED' },
                                  ],
                                },
                              }),
                              tx.communityPost.count({
                                where: {
                                  AND: [
                                    await this.community.postWhere(tx),
                                    { status: 'PUBLISHED' },
                                  ],
                                },
                              }),
                            ])
                          : type === 'ANNUAL_REVIEW'
                            ? await Promise.all([
                                tx.annualReview.findMany({
                                  ...args,
                                  where: { subjectType: 'TEAM' },
                                }),
                                tx.annualReview.count({ where: { subjectType: 'TEAM' } }),
                              ])
                            : ([[], 0] as const);
        const items = [];
        for (const row of rows) {
          const record = await this.target(tx, type, row.id);
          if (record) items.push({ id: row.id, name: record.title + ' · ' + record.source });
        }
        return pageResult(items, total, q);
      },
      'ecosystem_graph',
      false,
    );
  }
  private async view(r: ShareCard): Promise<ShareCardDto> {
    const f = await this.access.db.client.file.findFirst({
      where: { id: r.fileId, status: 'READY' },
    });
    return {
      id: r.id,
      file: {
        id: r.fileId,
        ...(f
          ? {
              url: await this.providers.storage.signGetUrl('PRIVATE', f.objectKey, 300),
              expiresAt: new Date(Date.now() + 300000).toISOString(),
            }
          : {}),
      },
      sourceCode: r.sourceCode,
      ...(r.verifyCode ? { verifyCode: r.verifyCode } : {}),
      shareUrl: this.shareUrl(r.sourceCode),
    };
  }
  async create(p: Principal, input: ShareCardInputDto, actor: AuditActor): Promise<ShareCardDto> {
    if (
      ![
        'TEAM',
        'SHOW',
        'PERSON',
        'ORG',
        'CREDIT',
        'PARTICIPATION_CARD',
        'CERTIFICATE',
        'GEAR',
        'POST',
        'ANNUAL_REVIEW',
      ].includes(input.targetType)
    )
      throw new BizException('VALIDATION_FAILED');
    if ((input.targetType === 'PARTICIPATION_CARD') !== (input.template === 'PARTICIPATION'))
      throw new BizException('VALIDATION_FAILED');
    await this.rate.check('share-card:' + p.typ + ':' + p.id, 10, 60000);
    const resolve = async (tx: GraphTx) => {
      await this.access.feature(tx);
      if (p.typ === 'user') {
        const policy = await this.policies.forDomain(tx, 'share.poster', p.id);
        if (policy.value.fields?.find((f) => f.key === 'enabled')?.value !== 'true')
          throw new BizException('FORBIDDEN');
      }
      const record = await this.target(tx, input.targetType, input.targetId);
      if (!record) throw new BizException('NOT_FOUND');
      return record;
    };
    const record = await this.access.run(p, resolve);
    const id = ulid(),
      fileId = ulid(),
      code = randomBytes(18).toString('base64url'),
      sourceCode = 'share-' + randomBytes(12).toString('hex');
    const body = await renderSharePoster(record.title, record.source, this.shareUrl(sourceCode));
    const objectKey = 'share-posters/' + fileId + '.png';
    // Upload to a private object before persisting references; compensate only our new object on failure.
    await this.providers.storage.putObject('PRIVATE', objectKey, body, 'image/png');
    let row: ShareCard;
    try {
      row = await this.access.run(p, async (tx) => {
        const latest = await resolve(tx);
        if (JSON.stringify(latest) !== JSON.stringify(record))
          throw new BizException('VERSION_CONFLICT');
        await tx.file.create({
          data: {
            id: fileId,
            bucket: 'PRIVATE',
            objectKey,
            purpose: 'SHARE_POSTER',
            originalName: 'xmarching-' + id + '.png',
            mime: 'image/png',
            size: body.length,
            width: 1080,
            height: 1440,
            ownerType: p.typ === 'admin' ? 'ADMIN' : 'USER',
            ownerId: p.id,
            status: 'READY',
            readyAt: new Date(),
          },
        });
        await tx.verifyCode.create({
          data: {
            code,
            targetType: input.targetType,
            targetId: input.targetId,
            issuedTo: p.typ === 'user' ? p.id : null,
          },
        });
        await tx.marketingSource.create({
          data: {
            code: sourceCode,
            name: record.title.slice(0, 120),
            channel: 'SHARE_CARD',
            targetType: 'SHARE_CARD',
            targetId: id,
            enabled: true,
            updatedBy: p.id,
          },
        });
        const saved = await tx.shareCard.create({
          data: {
            id,
            ...input,
            fileId,
            sourceCode,
            verifyCode: code,
            createdBy: p.id,
            creatorType: p.typ.toUpperCase(),
          },
        });
        if (await analyticsEnabled(tx))
          await recordActivity(tx, {
            type: 'share_created',
            userId: p.typ === 'user' ? p.id : undefined,
            targetType: input.targetType,
            targetId: input.targetId,
            dedupeKey: id,
          });
        await this.access.log(tx, p, actor, 'share.create', 'share_cards', id, null, saved);
        return saved;
      });
    } catch (error) {
      await this.providers.storage.deleteObject('PRIVATE', objectKey).catch(() => undefined);
      throw error;
    }
    return this.view(row);
  }
  async verification(tx: GraphTx, code: string): Promise<VerifyResultDto> {
    const r = /^[A-Za-z0-9_-]{24}$/.test(code)
      ? await tx.verifyCode.findUnique({ where: { code } })
      : null;
    if (!r) throw new BizException('NOT_FOUND');
    const unavailable: VerifyResultDto = {
      valid: false,
      targetType: 'UNAVAILABLE',
      status: 'UNAVAILABLE',
    };
    if (!(await tx.featureFlag.findUnique({ where: { key: 'graph' } }))?.enabled)
      return unavailable;
    if (r.revokedAt)
      return { ...unavailable, status: 'REVOKED', revokedAt: r.revokedAt.toISOString() };
    const record = await this.target(tx, r.targetType, r.targetId);
    return record
      ? {
          valid: true,
          status: 'ACTIVE',
          targetType: r.targetType,
          targetId: r.targetId,
          displayName: record.title,
          source: record.source,
          sourcePath: record.path,
          issuedAt: r.createdAt.toISOString(),
        }
      : unavailable;
  }
  async verify(code: string, visitor: string) {
    await this.rate.check('verify:' + visitor, 120, 60000);
    return this.access.db.client.$transaction(async (tx) => {
      const result = await this.verification(tx, code);
      if (result.valid && (await analyticsEnabled(tx)))
        await recordActivity(tx, {
          type: 'verify_scanned',
          targetType: result.targetType,
          targetId: result.targetId,
          dedupeKey: sha256(code + ':' + visitor + ':' + Math.floor(Date.now() / 1800000)),
        });
      return result;
    });
  }
  async destination(tx: GraphTx, id: string) {
    const card = await tx.shareCard.findUnique({ where: { id } });
    if (!card?.verifyCode) return null;
    const result = await this.verification(tx, card.verifyCode);
    return result.valid
      ? {
          type: 'SHARE_CARD' as const,
          id,
          title: result.displayName!,
          path: '/verify/' + card.verifyCode + '?source=' + card.sourceCode,
        }
      : null;
  }
  async list(p: Principal, q: PlanListQueryDto, codes = false) {
    return this.access.run(
      p,
      async (tx) => {
        const where = { targetType: q.targetType, targetId: q.targetId };
        if (codes) {
          const filter = {
            ...where,
            ...(q.status === 'REVOKED'
              ? { revokedAt: { not: null } }
              : q.status === 'ACTIVE'
                ? { revokedAt: null }
                : {}),
          };
          const [rows, total] = await Promise.all([
            tx.verifyCode.findMany({
              where: filter,
              orderBy: { createdAt: 'desc' },
              take: q.pageSize,
              skip: (q.page - 1) * q.pageSize,
            }),
            tx.verifyCode.count({ where: filter }),
          ]);
          return pageResult(
            rows.map((r) => ({
              ...schoolRecord({ ...r, id: r.code }),
              code: r.code,
              targetType: r.targetType,
              targetId: r.targetId,
              ...(r.issuedTo ? { issuedTo: r.issuedTo } : {}),
              status: r.revokedAt ? 'REVOKED' : 'ACTIVE',
              ...(r.reason ? { reason: r.reason } : {}),
            })),
            total,
            q,
          );
        }
        const [rows, total] = await Promise.all([
          tx.shareCard.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            take: q.pageSize,
            skip: (q.page - 1) * q.pageSize,
          }),
          tx.shareCard.count({ where }),
        ]);
        const items = [];
        for (const r of rows) {
          const valid = r.verifyCode && (await this.verification(tx, r.verifyCode)).valid;
          const data = valid
            ? await this.view(r)
            : {
                id: r.id,
                file: { id: r.fileId },
                sourceCode: r.sourceCode,
                verifyCode: r.verifyCode ?? undefined,
                shareUrl: this.shareUrl(r.sourceCode),
              };
          items.push({
            ...data,
            targetType: r.targetType,
            targetId: r.targetId,
            template: r.template,
            createdBy: r.createdBy,
            createdAt: r.createdAt.toISOString(),
            status: valid ? 'ACTIVE' : 'UNAVAILABLE',
          });
        }
        return pageResult(items, total, q);
      },
      'ecosystem_graph',
      false,
    );
  }
  async revoke(p: Principal, code: string, reason: string, actor: AuditActor) {
    return this.access.run(p, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      if (!reason.trim()) throw new BizException('VALIDATION_FAILED');
      const before = await tx.verifyCode.findUnique({ where: { code } });
      if (!before) throw new BizException('NOT_FOUND');
      if (!before.revokedAt) {
        await tx.verifyCode.update({
          where: { code },
          data: { revokedAt: new Date(), reason: reason.slice(0, 200), version: { increment: 1 } },
        });
        const card = await tx.shareCard.findUnique({ where: { verifyCode: code } });
        if (card) {
          await tx.marketingSource.update({
            where: { code: card.sourceCode },
            data: { enabled: false, version: { increment: 1 } },
          });
          await tx.file.update({ where: { id: card.fileId }, data: { status: 'DELETED' } });
        }
        await this.access.log(
          tx,
          p,
          actor,
          'verify.revoke',
          'verify_codes',
          code,
          before,
          { status: 'REVOKED' },
          reason,
        );
      }
      return { ok: true };
    });
  }
}
