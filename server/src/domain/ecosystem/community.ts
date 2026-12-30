import { Env } from '../../config/env';
import { communityWrites } from '../../config/intake';
import { questionSummaries } from './community-summary';
import { Injectable } from '@nestjs/common';
import { requestLocale, resolveText } from '../../common/i18n';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { CommunityPost, Prisma, Space } from '../../generated/prisma/client';
import { Providers } from '../../infra/providers';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { recordActivity } from './activity-facts';
import { CommunityAccess } from './community-access';
import {
  answerScore,
  communityAnchor,
  communityText,
  questionTerms,
  questionMatchScore,
} from './community-rules';
import {
  certifiedCommunityUser,
  effectiveModeratorSpaceIds,
  isEffectiveSpaceModerator,
  spaceMembership,
  spaceScopeActive,
} from './community-scope';
import {
  CommunityAnswerInputDto,
  CommunityPostInputDto,
  CommunityPostPatchDto,
  CommunityQueryDto,
  SpaceInputDto,
  SpaceMemberInputDto,
  SpaceMemberPatchDto,
  SpacePatchDto,
} from './community.dto';
import { GraphTx } from './graph-access';
import { activeRoles } from './identity';
import { IdentitySnapshotDto } from './identity.dto';
import { CommunityModeration, postSubject } from './moderation';
import { policyMinor } from './policies';
import { schoolNotice, schoolRecord } from './school-access';
import { PlanListQueryDto } from './shared.dto';
import { OrgBilling } from './org-billing';

@Injectable()
export class Community {
  constructor(
    private readonly env: Env,
    readonly access: CommunityAccess,
    private readonly moderation: CommunityModeration,
    private readonly files: Files,
    private readonly providers: Providers,
    private readonly orgBilling: OrgBilling,
  ) {}
  private async spaceView(
    tx: GraphTx,
    p: Principal | undefined,
    s: Space,
    moderatorSpaceIds?: ReadonlySet<string>,
  ) {
    let canWrite = false;
    if (p?.typ === 'user') {
      try {
        await this.access.writeSpace(tx, p, s);
        canWrite = communityWrites(this.env, p.id);
      } catch (e) {
        if (!(e instanceof BizException)) throw e;
      }
    }
    const canModerate = moderatorSpaceIds
      ? moderatorSpaceIds.has(s.id)
      : await isEffectiveSpaceModerator(tx, p?.typ === 'user' ? p.id : undefined, s);
    return {
      ...schoolRecord(s),
      code: s.code,
      name: s.name,
      kind: s.kind,
      scopeType: s.scopeType,
      scopeId: s.scopeId,
      tier: s.tier,
      sort: s.sort,
      status: s.status,
      canWrite,
      canModerate,
      ...(s.sectionCode ? { sectionCode: s.sectionCode } : {}),
      moderatorCount: await tx.scopeRole.count({
        where: {
          scopeType: 'SPACE',
          scopeId: s.id,
          role: 'MODERATOR',
          userId: { not: null },
          ...activeRoles(),
        },
      }),
    };
  }
  spaces(p: Principal | undefined, q: PlanListQueryDto) {
    return this.access.run(p, false, async (tx) => {
      const all = (await this.access.spaces(tx, p)).filter(
        (s) => (!q.q || s.name.includes(q.q)) && (!q.status || s.status === q.status),
      );
      const moderatorSpaceIds = await effectiveModeratorSpaceIds(
        tx,
        p?.typ === 'user' ? p.id : undefined,
      );
      return pageResult(
        await Promise.all(
          all
            .slice((q.page - 1) * q.pageSize, q.page * q.pageSize)
            .map((s) => this.spaceView(tx, p, s, moderatorSpaceIds)),
        ),
        all.length,
        q,
      );
    });
  }
  space(p: Principal, id: string) {
    return this.access.run(p, false, async (tx) =>
      this.spaceView(tx, p, await this.access.space(tx, p, id)),
    );
  }
  saveSpace(p: Principal, input: SpaceInputDto | SpacePatchDto, actor: AuditActor, id?: string) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const old = id ? await tx.space.findUnique({ where: { id } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && old.version !== (input as SpacePatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      const data = {
        code: input.code ?? old!.code,
        name: communityText(input.name ?? old!.name, 200),
        kind: input.kind ?? old!.kind,
        scopeType: input.scopeType ?? old!.scopeType,
        scopeId: input.scopeId ?? old!.scopeId,
        sectionCode: input.sectionCode ?? old?.sectionCode ?? null,
        tier: input.tier ?? old!.tier,
        sort: input.sort ?? old!.sort,
        status: (input as SpacePatchDto).status ?? old?.status ?? 'ACTIVE',
      };
      if (!/^[a-z0-9][a-z0-9_-]{0,79}$/.test(data.code))
        throw new BizException('VALIDATION_FAILED');
      const types: Record<string, string> = {
        SQUARE_SECTION: 'PLATFORM',
        SCHOOL: 'SCHOOL',
        TEAM: 'TEAM',
        SECTION: 'TEAM',
        CAMP: 'CAMP',
        ORG_INTERNAL: 'ORG',
        TEACHER_CIRCLE: 'PLATFORM',
        PROJECT: 'PLATFORM',
      };
      if (
        (types[data.kind] !== data.scopeType &&
          !(data.kind === 'PROJECT' && data.scopeType === 'TEAM')) ||
        (data.scopeType === 'PLATFORM' && data.scopeId !== 'PLATFORM') ||
        (data.kind !== 'SQUARE_SECTION' && data.tier === 'PUBLIC') ||
        (data.kind === 'SQUARE_SECTION' && data.tier !== 'PUBLIC')
      )
        throw new BizException('VALIDATION_FAILED');
      if (
        data.kind === 'SQUARE_SECTION' &&
        !['general', 'brass', 'woodwind', 'percussion', 'guard', 'drill'].includes(data.code)
      )
        throw new BizException('VALIDATION_FAILED');
      if (
        data.kind === 'SECTION' &&
        (!data.sectionCode ||
          !(await tx.expertSpecialty.count({
            where: { code: data.sectionCode, enabled: true, track: true },
          })))
      )
        throw new BizException('VALIDATION_FAILED');
      if (data.kind !== 'SECTION') data.sectionCode = null;
      if (!(await spaceScopeActive(tx, { ...data, id: id ?? '' } as Space)))
        throw new BizException('NOT_FOUND');
      if (
        old &&
        ['kind', 'scopeType', 'scopeId', 'tier', 'sectionCode'].some(
          (k) => data[k as keyof typeof data] !== old[k as keyof Space],
        )
      )
        throw new BizException('INVALID_STATE_TRANSITION', 422, {
          reason: 'Create a new space to change its audience',
        });
      if (await tx.space.count({ where: { code: data.code, ...(id ? { id: { not: id } } : {}) } }))
        throw new BizException('VALIDATION_FAILED');
      const row = old
        ? await tx.space.update({ where: { id }, data: { ...data, version: { increment: 1 } } })
        : await tx.space.create({ data: { id: ulid(), ...data } });
      await this.access.access.log(
        tx,
        p,
        actor,
        'community.space_save',
        'community_spaces',
        row.id,
        old,
        row,
      );
      return this.spaceView(tx, p, row);
    });
  }
  members(p: Principal, spaceId: string, q: PlanListQueryDto) {
    return this.access.run(p, false, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      await this.access.space(tx, p, spaceId);
      const where = { spaceId };
      const rows = await tx.spaceMember.findMany({
        where,
        take: q.pageSize,
        skip: (q.page - 1) * q.pageSize,
        orderBy: { createdAt: 'desc' },
      });
      return pageResult(
        await Promise.all(
          rows.map(async (r) => ({
            ...schoolRecord(r),
            spaceId,
            userId: r.userId,
            displayName:
              (await tx.user.findUnique({ where: { id: r.userId } }))?.nickname ?? '已注销用户',
            role: r.role,
            status: r.status,
            ...(r.mutedUntil ? { mutedUntil: r.mutedUntil.toISOString() } : {}),
          })),
        ),
        await tx.spaceMember.count({ where }),
        q,
      );
    });
  }
  member(
    p: Principal,
    spaceId: string,
    input: SpaceMemberInputDto | SpaceMemberPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const space = await this.access.space(tx, p, spaceId);
      const old = id ? await tx.spaceMember.findFirst({ where: { id, spaceId } }) : null;
      if (id && !old) throw new BizException('NOT_FOUND');
      if (old && old.version !== (input as SpaceMemberPatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      const userId = input.userId ?? old!.userId;
      if (old && old.userId !== userId) throw new BizException('VALIDATION_FAILED');
      const user = await tx.user.findFirst({ where: { id: userId, status: 'ACTIVE' } });
      if (!user) throw new BizException('NOT_FOUND');
      const role = input.role ?? old!.role;
      if (
        (space.kind === 'TEACHER_CIRCLE' || ['OWNER', 'ADMIN'].includes(role)) &&
        (policyMinor(user) || !(await certifiedCommunityUser(tx, userId)))
      )
        throw new BizException('FORBIDDEN');
      if (!old && (await tx.spaceMember.count({ where: { spaceId, userId } })))
        throw new BizException('INVALID_STATE_TRANSITION');
      const data = {
        spaceId,
        userId,
        role,
        status: (input as SpaceMemberPatchDto).status ?? old?.status ?? 'ACTIVE',
        mutedUntil:
          input.mutedUntil === null
            ? null
            : input.mutedUntil
              ? new Date(input.mutedUntil)
              : (old?.mutedUntil ?? null),
      };
      const row = old
        ? await tx.spaceMember.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.spaceMember.create({ data: { ...data, id: ulid() } });
      await this.access.access.log(
        tx,
        p,
        actor,
        'community.member_save',
        'space_members',
        row.id,
        old,
        row,
      );
      return {
        ...schoolRecord(row),
        spaceId,
        userId,
        displayName: user.nickname,
        role,
        status: row.status,
        ...(row.mutedUntil ? { mutedUntil: row.mutedUntil.toISOString() } : {}),
      };
    });
  }
  async postViews(
    tx: GraphTx,
    p: Principal | undefined,
    rows: CommunityPost[],
    lang?: string,
    visible?: Prisma.CommunityPostWhereInput,
  ) {
    if (!rows.length) return [];
    const ids = rows.map((r) => r.id);
    const reactions =
      p?.typ === 'user'
        ? await tx.reaction.findMany({
            where: {
              userId: p.id,
              targetType: 'POST',
              targetId: { in: ids },
              kind: { in: ['USEFUL', 'LIKE', 'EXPERT_ENDORSE'] },
            },
            select: { targetId: true, kind: true },
          })
        : [];
    const questions = rows.filter((r) => r.type === 'QUESTION');
    const scope = questions.length
      ? { visible: visible ?? (await this.access.postWhere(tx, p)), count: 'visible' as const }
      : undefined;
    const summaries = await questionSummaries(tx, this.access, p, questions, scope);
    const fileIds = [...new Set(rows.flatMap((r) => r.fileIds as string[]))];
    const files = fileIds.length
      ? await tx.file.findMany({
          where: {
            id: { in: fileIds },
            status: 'READY',
            bucket: 'PRIVATE',
            purpose: 'COMMUNITY_IMAGE',
          },
          select: { id: true, objectKey: true },
        })
      : [];
    const byId = new Map(files.map((f) => [f.id, f]));
    const tagsForPage = await tx.entityTag.findMany({
      where: { contentType: 'POST', contentId: { in: ids } },
      orderBy: { id: 'asc' },
    });
    const locales = tagsForPage.length ? await tx.locale.findMany() : [];
    const locale = requestLocale(locales, lang);
    const writableSpaces = new Map<string, Promise<Space>>();
    const writable = (user: Principal, id: string) => {
      const existing = writableSpaces.get(id);
      if (existing) return existing;
      const check = this.access.space(tx, user, id).then(async (space) => {
        await this.access.writeSpace(tx, user, space);
        return space;
      });
      writableSpaces.set(id, check);
      return check;
    };
    return Promise.all(
      rows.map(async (r) => {
        const viewerReactions = reactions.filter((v) => v.targetId === r.id).map((v) => v.kind);
        const summary = summaries.get(r.id);
        const own = p?.typ === 'user' && p.id === r.authorUserId;
        const isAdmin = p?.typ === 'admin';
        const images = await Promise.all(
          [...new Set(r.fileIds as string[])].flatMap((id) => {
            const file = byId.get(id);
            if (!file) return [];
            return [this.signImage(file)];
          }),
        );
        const allTags = tagsForPage.filter((tag) => tag.contentId === r.id);
        const tags = [];
        for (const tag of allTags) {
          if (!isAdmin && !(await this.targetExists(tx, tag.entityType, tag.entityId))) continue;
          const where = { id: tag.entityId };
          let ref: { slug: string; name: unknown } | null = null;
          if (tag.entityType === 'TEAM')
            ref = await tx.team.findUnique({ where, select: { slug: true, name: true } });
          else if (tag.entityType === 'ORG')
            ref = await tx.organization.findUnique({ where, select: { slug: true, name: true } });
          else if (tag.entityType === 'EVENT')
            ref = await tx.event.findUnique({ where, select: { slug: true, name: true } });
          else if (tag.entityType === 'PERSON') {
            const person = await tx.person.findUnique({
              where,
              select: { slug: true, displayName: true, names: true },
            });
            if (person)
              ref = {
                slug: person.slug,
                name: {
                  'zh-CN': person.displayName,
                  ...(person.names as Record<string, string> | null),
                },
              };
          } else if (tag.entityType === 'SHOW' || tag.entityType === 'MUSIC') {
            const entity =
              tag.entityType === 'SHOW'
                ? await tx.show.findUnique({ where, select: { id: true, title: true } })
                : await tx.musicPiece.findUnique({ where, select: { id: true, title: true } });
            if (entity) ref = { slug: entity.id, name: entity.title };
          }
          tags.push({
            ...tag,
            slug: ref?.slug ?? null,
            name: ref
              ? typeof ref.name === 'string'
                ? ref.name
                : resolveText(ref.name, locale, locales).value
              : null,
          });
        }
        const structured = { ...(r.structured as Record<string, unknown>) };
        for (const [key, type] of [
          ['workId', 'WORK'],
          ['eventId', 'EVENT'],
        ])
          if (
            typeof structured[key] === 'string' &&
            !isAdmin &&
            !(await this.targetExists(tx, type, structured[key] as string))
          )
            delete structured[key];
        const c =
          own || isAdmin
            ? await tx.moderationCase.findFirst({
                where: { targetType: 'POST', targetId: r.id, status: { not: 'SUPERSEDED' } },
                orderBy: { createdAt: 'desc' },
              })
            : null;
        let canReply = false;
        if (p?.typ === 'user' && r.status === 'PUBLISHED' && r.type === 'QUESTION') {
          try {
            const s = await writable(p, r.spaceId);
            await this.access.replyTo(tx, p, r.authorUserId, s);
            canReply = communityWrites(this.env, p.id);
          } catch (e) {
            if (!(e instanceof BizException)) throw e;
          }
        }
        return {
          ...schoolRecord(r),
          spaceId: r.spaceId,
          type: r.type,
          ...(r.title ? { title: r.title } : {}),
          body: r.body,
          structured,
          visibility: r.visibility,
          isBrandContent: r.isBrandContent,
          ...(r.sponsorOrgId ? { sponsorOrgId: r.sponsorOrgId } : {}),
          locale: r.locale,
          ...(r.parentId ? { parentId: r.parentId } : {}),
          authorUserId: r.authorUserId,
          personaSnapshot: r.personaSnapshot,
          status: r.status,
          ...(r.acceptedAnswerId ? { acceptedAnswerId: r.acceptedAnswerId } : {}),
          ...(r.expertCheckedBy ? { expertCheckedBy: r.expertCheckedBy } : {}),
          ...(r.expertCheckedAt ? { expertCheckedAt: r.expertCheckedAt.toISOString() } : {}),
          usefulCount: r.usefulCount,
          viewerReactions,
          topAnswer: summary?.topAnswer ?? null,
          answerCount: summary?.answers ?? 0,
          entityTags: tags.map((t) => ({
            entityType: t.entityType,
            entityId: t.entityId,
            slug: t.slug,
            name: t.name,
            source: t.source,
            confirmed: t.confirmed,
          })),
          images,
          ...(c ? { moderationCaseId: c.id } : {}),
          canEdit:
            own &&
            communityWrites(this.env, p?.id) &&
            ['DRAFT', 'PENDING_REVIEW', 'PUBLISHED'].includes(r.status),
          canReply,
          canAccept:
            own &&
            communityWrites(this.env, p?.id) &&
            r.status === 'PUBLISHED' &&
            r.type === 'QUESTION',
        };
      }),
    );
  }
  private async signImage(file: { id: string; objectKey: string }) {
    return {
      id: file.id,
      url: await this.providers.storage.signGetUrl('PRIVATE', file.objectKey, 60),
      expiresAt: new Date(Date.now() + 60000).toISOString(),
    };
  }
  async postView(tx: GraphTx, p: Principal | undefined, r: CommunityPost, lang?: string) {
    return (await this.postViews(tx, p, [r], lang))[0]!;
  }
  async answersTx(
    tx: GraphTx,
    p: Principal | undefined,
    question: CommunityPost,
    q: PlanListQueryDto,
  ) {
    const rows = await tx.communityPost.findMany({
      where: { AND: [await this.access.postWhere(tx, p), { parentId: question.id }] },
    });
    const config = await this.access.config(tx);
    const score = (r: CommunityPost) =>
      answerScore(
        r.usefulCount,
        r.personaSnapshot as unknown as IdentitySnapshotDto,
        question.acceptedAnswerId === r.id,
        !!r.expertCheckedBy,
        config,
      );
    rows.sort((a, b) => score(b) - score(a) || a.id.localeCompare(b.id));
    return pageResult(
      await this.postViews(
        tx,
        p,
        rows.slice((q.page - 1) * q.pageSize, q.page * q.pageSize),
        q.lang,
      ),
      rows.length,
      q,
    );
  }
  answers(p: Principal | undefined, id: string, q: PlanListQueryDto) {
    return this.access.run(p, false, async (tx) =>
      this.answersTx(tx, p, await this.access.post(tx, p, id), q),
    );
  }
  detail(p: Principal | undefined, id: string, lang?: string) {
    return this.access.run(p, false, async (tx) => {
      const row = await this.access.post(tx, p, id);
      const answers =
        row.type === 'QUESTION'
          ? await this.answersTx(tx, p, row, { page: 1, pageSize: 20, lang })
          : null;
      return { ...(await this.postView(tx, p, row, lang)), answers: answers?.items ?? [] };
    });
  }
  list(p: Principal | undefined, q: CommunityQueryDto, code?: string) {
    return this.access.run(p, false, async (tx) => {
      const space = code || q.spaceId ? await this.access.space(tx, p, code ?? q.spaceId!) : null;
      const visible = await this.access.postWhere(tx, p);
      const where: Prisma.CommunityPostWhereInput = {
        AND: [
          visible,
          {
            parentId: null,
            ...(space ? { spaceId: space.id } : {}),
            ...(q.q ? { OR: [{ title: { contains: q.q } }, { body: { contains: q.q } }] } : {}),
            type: q.type,
            status: q.status,
          },
        ],
      };
      const [rows, total] = await Promise.all([
        tx.communityPost.findMany({
          where,
          take: q.pageSize,
          skip: (q.page - 1) * q.pageSize,
          orderBy: { id: 'desc' },
        }),
        tx.communityPost.count({ where }),
      ]);
      return pageResult(await this.postViews(tx, p, rows, q.lang, visible), total, q);
    });
  }
  similar(p: Principal | undefined, q: CommunityQueryDto) {
    return this.access.run(p, false, async (tx) => {
      const terms = questionTerms(q.q ?? '');
      if (!terms.length) return pageResult([], 0, q);
      const space = q.spaceId ? await this.access.space(tx, p, q.spaceId) : null;
      // Suggestions rank the most recent 200 matching visible questions.
      const visible = await this.access.postWhere(tx, p);
      const rows = await tx.communityPost.findMany({
        where: {
          AND: [
            visible,
            {
              type: 'QUESTION',
              parentId: null,
              status: 'PUBLISHED',
              ...(space ? { spaceId: space.id } : {}),
              OR: terms.flatMap((term) => [
                { title: { contains: term } },
                { body: { contains: term } },
              ]),
            },
          ],
        },
        take: 200,
        orderBy: { id: 'desc' },
      });
      const ranked = rows
        .map((row) => ({
          row,
          score: questionMatchScore((row.title ?? '') + '\n' + row.body, terms),
        }))
        .filter((item) => item.score > 0)
        .sort((a, b) => b.score - a.score || b.row.id.localeCompare(a.row.id));
      return pageResult(
        await this.postViews(
          tx,
          p,
          ranked.slice((q.page - 1) * q.pageSize, q.page * q.pageSize).map((item) => item.row),
          q.lang,
          visible,
        ),
        ranked.length,
        q,
      );
    });
  }
  async targetExists(tx: GraphTx, type: string, id: string): Promise<boolean> {
    if (
      ['TEAM', 'SHOW', 'PERSON', 'MUSIC'].includes(type) &&
      !(await tx.featureFlag.findUnique({ where: { key: 'graph' } }))?.enabled
    )
      return false;
    if (type === 'TEAM')
      return !!(await tx.team.count({
        where: { id, deletedAt: null, mergedIntoId: null, status: 'PUBLISHED' },
      }));
    if (type === 'SHOW') {
      const s = await tx.show.findFirst({
        where: { id, deletedAt: null, mergedIntoId: null, status: 'PUBLISHED' },
      });
      return (
        !!s &&
        (await this.targetExists(tx, 'TEAM', s.teamId)) &&
        !!(await tx.season.count({ where: { id: s.seasonId, status: 'PUBLISHED' } }))
      );
    }
    if (type === 'PERSON') {
      const r = await tx.person.findUnique({ where: { id } });
      return !!r && (await this.access.access.personPublic(tx, r));
    }
    if (type === 'ORG')
      return (
        !!(await tx.featureFlag.findUnique({ where: { key: 'organizations' } }))?.enabled &&
        !!(await tx.organization.count({
          where: { id, deletedAt: null, mergedIntoId: null, status: 'PUBLISHED' },
        }))
      );
    if (type === 'EVENT')
      return !!(await tx.event.count({
        where: { id, deletedAt: null, status: { in: ['PUBLISHED', 'ARCHIVED'] } },
      }));
    if (type === 'MUSIC')
      return !!(await tx.musicPiece.count({
        where: { id, deletedAt: null, mergedIntoId: null, status: 'PUBLISHED' },
      }));
    if (type === 'WORK') {
      const r = await tx.work.findFirst({ where: { id, deletedAt: null, status: 'PUBLISHED' } });
      return (
        !!r &&
        (!r.teamId || (await this.targetExists(tx, 'TEAM', r.teamId))) &&
        !!(await tx.season.count({ where: { id: r.seasonId, status: 'PUBLISHED' } }))
      );
    }
    return false;
  }
  private async validatePost(tx: GraphTx, p: Principal, s: Space, input: CommunityPostInputDto) {
    if (input.visibility === 'PUBLIC' && s.tier !== 'PUBLIC')
      throw new BizException('POLICY_DENIED', 403, { reason: 'SPACE_NOT_PUBLIC' });
    if (input.visibility === 'TEAM' && !(await spaceMembership(tx, s, p.id)))
      throw new BizException('FORBIDDEN');
    if (
      input.type === 'NOTICE' &&
      !(await tx.spaceMember.count({
        where: { spaceId: s.id, userId: p.id, status: 'ACTIVE', role: { in: ['OWNER', 'ADMIN'] } },
      })) &&
      !(s.scopeType === 'TEAM' && (await this.access.access.teamAllowed(tx, p, s.scopeId)))
    )
      throw new BizException('FORBIDDEN');
    if (input.type === 'QUESTION' && !input.title?.trim())
      throw new BizException('VALIDATION_FAILED');
    if (input.locale && !(await tx.locale.count({ where: { code: input.locale, enabled: true } })))
      throw new BizException('VALIDATION_FAILED');
    for (const file of input.fileIds ?? [])
      if ((await this.files.reference(tx, p, file, ['COMMUNITY_IMAGE'])).bucket !== 'PRIVATE')
        throw new BizException('FORBIDDEN');
    for (const t of input.entityTags ?? [])
      if (!(await this.targetExists(tx, t.entityType, t.entityId)))
        throw new BizException('NOT_FOUND');
    if (input.structured?.workId && !(await this.targetExists(tx, 'WORK', input.structured.workId)))
      throw new BizException('NOT_FOUND');
    if (
      input.structured?.eventId &&
      !(await this.targetExists(tx, 'EVENT', input.structured.eventId))
    )
      throw new BizException('NOT_FOUND');
    communityAnchor(input.structured?.anchor);
    const tags = [...new Set(input.structured?.skillTags ?? [])];
    if (tags.length !== (await tx.skillNode.count({ where: { code: { in: tags } } })))
      throw new BizException('VALIDATION_FAILED');
    const persona = await tx.userPersona.findFirst({
      where: { userId: p.id, primary: true, status: { not: 'REVOKED' } },
    });
    if (
      input.isBrandContent ||
      input.sponsorOrgId ||
      (s.tier === 'PUBLIC' && persona?.persona === 'ORG_MEMBER')
    ) {
      if (
        !input.sponsorOrgId ||
        !input.isBrandContent ||
        !(await this.access.access.orgAllowed(tx, p, input.sponsorOrgId))
      )
        throw new BizException('FORBIDDEN');
      if (!(await this.access.policies.forDomain(tx, 'community.sponsorship', p.id)).value.boolean)
        throw new BizException('POLICY_DENIED', 403, { key: 'community.sponsorship' });
      await this.orgBilling.access.feature(tx, 'organizations');
      await this.orgBilling.authorize(tx, p, input.sponsorOrgId);
      await this.orgBilling.entitlement(tx, input.sponsorOrgId);
    }
  }
  save(
    p: Principal,
    input: CommunityPostInputDto | CommunityPostPatchDto,
    actor: AuditActor,
    id?: string,
    parentId?: string,
  ) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const old = id ? await this.access.post(tx, p, id) : null;
      if (
        old &&
        (old.authorUserId !== p.id ||
          !['DRAFT', 'PENDING_REVIEW', 'PUBLISHED'].includes(old.status))
      )
        throw new BizException('FORBIDDEN');
      if (old && old.version !== (input as CommunityPostPatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      if (
        old &&
        ((input.spaceId && input.spaceId !== old.spaceId) ||
          (input.type && input.type !== old.type))
      )
        throw new BizException('VALIDATION_FAILED');
      const merged = {
        ...(old ? { ...old, structured: old.structured, fileIds: old.fileIds } : {}),
        ...input,
      } as CommunityPostInputDto;
      const space = await this.access.space(tx, p, merged.spaceId);
      await this.access.writeSpace(tx, p, space);
      const parent =
        parentId || old?.parentId
          ? await this.access.post(tx, p, parentId ?? old!.parentId!)
          : null;
      if (
        merged.type === 'ANSWER' &&
        (!parent ||
          parent.type !== 'QUESTION' ||
          parent.status !== 'PUBLISHED' ||
          parent.spaceId !== space.id)
      )
        throw new BizException('VALIDATION_FAILED');
      if (parent) {
        merged.visibility = parent.visibility as CommunityPostInputDto['visibility'];
        await this.access.replyTo(tx, p, parent.authorUserId, space);
      }
      if (!id && !parentId && merged.type === 'ANSWER') throw new BizException('VALIDATION_FAILED');
      await this.validatePost(tx, p, space, merged);
      if (
        merged.isBrandContent &&
        (!old?.isBrandContent || old.sponsorOrgId !== merged.sponsorOrgId)
      ) {
        const day = new Date(Date.now() + 8 * 3600000),
          monday = new Date(
            Date.UTC(
              day.getUTCFullYear(),
              day.getUTCMonth(),
              day.getUTCDate() - ((day.getUTCDay() + 6) % 7),
            ) -
              8 * 3600000,
          );
        const limit = Math.min(
          (await this.access.policies.forDomain(tx, 'community.orgWeeklyPostLimit', p.id)).value
            .number!,
          (await this.orgBilling.entitlement(tx, merged.sponsorOrgId!)).weeklyBrandPosts,
        );
        if (
          (await tx.communityPost.count({
            where: {
              sponsorOrgId: merged.sponsorOrgId,
              createdAt: { gte: monday },
              ...(id ? { id: { not: id } } : {}),
            },
          })) >= limit
        )
          throw new BizException('POLICY_DENIED', 403, { key: 'community.orgWeeklyPostLimit' });
      }
      const data = {
        spaceId: space.id,
        type: merged.type,
        parentId: parent?.id ?? null,
        title: merged.title?.trim() ? communityText(merged.title, 200) : null,
        body: communityText(merged.body),
        structured: (merged.structured ?? {}) as Prisma.InputJsonObject,
        fileIds: [...new Set(merged.fileIds ?? [])],
        visibility: merged.visibility,
        locale: merged.locale ?? 'zh-CN',
        isBrandContent: merged.isBrandContent ?? false,
        sponsorOrgId: merged.sponsorOrgId ?? null,
        status: 'DRAFT',
        personaSnapshot: (await this.access.snapshot(tx, p)) as unknown as Prisma.InputJsonObject,
      };
      if (old) {
        await this.moderation.discardPending(tx, postSubject(old), actor);
        await this.moderation.setStatus(tx, postSubject(old), 'DRAFT');
      }
      let row = old
        ? await tx.communityPost.update({
            where: { id },
            data: { ...data, version: { increment: 1 } },
          })
        : await tx.communityPost.create({ data: { ...data, id: ulid(), authorUserId: p.id } });
      if (input.entityTags !== undefined) {
        await tx.entityTag.deleteMany({ where: { contentType: 'POST', contentId: row.id } });
        await tx.entityTag.createMany({
          skipDuplicates: true,
          data: input.entityTags.map((t) => ({
            ...t,
            id: ulid(),
            contentType: 'POST',
            contentId: row.id,
            source: 'AUTHOR',
          })),
        });
      }
      if (!input.draft) {
        await this.moderation.prepare(
          tx,
          postSubject(row),
          actor,
          row.isBrandContent,
          merged.structured?.eventId,
        );
        row = await tx.communityPost.findUniqueOrThrow({ where: { id: row.id } });
      }
      await recordActivity(tx, {
        type: parent ? 'answer_created' : 'post_created',
        userId: p.id,
        targetType: 'POST',
        targetId: row.id,
        dedupeKey: row.id,
      });
      await this.access.access.log(
        tx,
        p,
        actor,
        old ? 'community.post_edit' : 'community.post_create',
        'community_posts',
        row.id,
        old ? { version: old.version } : null,
        { status: row.status, version: row.version },
      );
      return this.postView(tx, p, row);
    });
  }
  async answer(p: Principal, id: string, input: CommunityAnswerInputDto, actor: AuditActor) {
    const question = await this.access.run(p, false, (tx) => this.access.post(tx, p, id));
    return this.save(
      p,
      {
        ...input,
        type: 'ANSWER',
        spaceId: question.spaceId,
        visibility: question.visibility as 'PUBLIC' | 'TEAM' | 'PRIVATE',
      },
      actor,
      undefined,
      id,
    );
  }
  remove(p: Principal, id: string, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      const old = await this.access.post(tx, p, id);
      if (p.typ !== 'user' || old.authorUserId !== p.id) throw new BizException('FORBIDDEN');
      await this.moderation.setStatus(tx, postSubject(old), 'REMOVED');
      await this.moderation.discardPending(tx, postSubject(old), actor);
      await this.access.access.log(
        tx,
        p,
        actor,
        'community.post_remove',
        'community_posts',
        id,
        { status: old.status },
        { status: 'REMOVED' },
      );
      return { ok: true };
    });
  }
  accept(p: Principal, id: string, answerId: string, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      const q = await this.access.post(tx, p, id),
        a = await this.access.post(tx, p, answerId);
      if (
        p.typ !== 'user' ||
        q.authorUserId !== p.id ||
        q.type !== 'QUESTION' ||
        q.status !== 'PUBLISHED' ||
        a.status !== 'PUBLISHED' ||
        a.parentId !== id ||
        a.authorUserId === p.id
      )
        throw new BizException('FORBIDDEN');
      await this.access.writeSpace(tx, p, await this.access.space(tx, p, q.spaceId));
      if (q.acceptedAnswerId && q.acceptedAnswerId !== answerId)
        throw new BizException('INVALID_STATE_TRANSITION');
      if (!q.acceptedAnswerId) {
        await tx.communityPost.update({
          where: { id },
          data: { acceptedAnswerId: answerId, version: { increment: 1 } },
        });
        const c = await this.access.config(tx);
        await this.moderation.contribution(
          tx,
          a.authorUserId,
          'ANSWER_ACCEPTED',
          c.answerPoints,
          'POST',
          a.id,
        );
        if (c.answerMinutes)
          await tx.learningCredit.upsert({
            where: {
              userId_source_refId: { userId: a.authorUserId, source: 'ANSWER', refId: a.id },
            },
            update: {},
            create: {
              id: ulid(),
              userId: a.authorUserId,
              source: 'ANSWER',
              refId: a.id,
              hours: c.answerMinutes / 60,
              year: new Date(Date.now() + 8 * 3600000).getUTCFullYear(),
              approvedBy: p.id,
            },
          });
        for (const userId of [q.authorUserId, a.authorUserId])
          await schoolNotice(
            tx,
            userId,
            'question_answered',
            '问题已有采纳的回答',
            '可在问题页查看已采纳的回答。',
            '/learn/community/q/' + id,
          );
        await recordActivity(tx, {
          type: 'answer_accepted',
          userId: a.authorUserId,
          targetType: 'POST',
          targetId: a.id,
          dedupeKey: id,
        });
        await this.access.access.log(
          tx,
          p,
          actor,
          'community.answer_accept',
          'community_posts',
          id,
          null,
          { answerId },
        );
      }
      return this.postView(tx, p, await tx.communityPost.findUniqueOrThrow({ where: { id } }));
    });
  }
  async feedTx(tx: GraphTx, p: Principal, q: PlanListQueryDto) {
    const follows = await tx.follow.findMany({ where: { userId: p.id } });
    const { spaces, where: visible } = await this.access.postScope(tx, p);
    const selectedSpaces = spaces.filter((s) =>
      follows.some(
        (f) =>
          (f.targetType === 'SPACE' && f.targetId === s.id) ||
          (f.targetType === s.scopeType && f.targetId === s.scopeId),
      ),
    );
    const where: Prisma.CommunityPostWhereInput = {
      AND: [
        visible,
        {
          status: 'PUBLISHED',
          parentId: null,
          ...(q.cursor ? { id: { lt: q.cursor } } : {}),
          OR: [
            { spaceId: { in: selectedSpaces.map((s) => s.id) } },
            { id: { in: follows.filter((f) => f.targetType === 'POST').map((f) => f.targetId) } },
          ],
        },
      ],
    };
    const rows = await tx.communityPost.findMany({
      where,
      take: q.pageSize + 1,
      orderBy: { id: 'desc' },
    });
    const hasMore = rows.length > q.pageSize,
      items = rows.slice(0, q.pageSize);
    return {
      items: await this.postViews(tx, p, items, q.lang, visible),
      hasMore,
      end: !hasMore,
      ...(hasMore ? { nextCursor: items[items.length - 1].id } : {}),
    };
  }
  feed(p: Principal, q: PlanListQueryDto) {
    return this.access.run(p, false, (tx) => this.feedTx(tx, p, q));
  }
}
