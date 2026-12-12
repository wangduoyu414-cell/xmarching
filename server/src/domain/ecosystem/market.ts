import { Injectable } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { encrypt } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { Env } from '../../config/env';
import { CreatorProfile, MarketItem, Prisma } from '../../generated/prisma/client';
import { Providers } from '../../infra/providers';
import { PlatformFinance } from '../../infra/platform-finance';
import { SettlementProviders } from '../../infra/settlement-provider';
import { Principal } from '../auth/sessions';
import { Curriculum } from '../courses/curriculum';
import { MARKET_TIMELINE_MAX_BYTES, validMarketTimeline } from '../courses/timeline';
import { GraphTx } from './graph-access';
import { MarketAccess } from './market-access';
import { communityText } from './community-rules';
import { schoolRecord } from './school-access';
import {
  CreatorProfileInputDto,
  CreatorProfilePatchDto,
  MarketItemInputDto,
  MarketItemPatchDto,
} from './market.dto';
import { PlanDecisionDto, PlanListQueryDto, PlanVersionDto } from './shared.dto';
@Injectable()
export class Market {
  constructor(
    readonly access: MarketAccess,
    private readonly env: Env,
    private readonly providers: Providers,
    private readonly settlements: SettlementProviders,
    private readonly curriculum: Curriculum,
    private readonly platform: PlatformFinance,
  ) {}
  private async profileView(tx: GraphTx, row: CreatorProfile, verified: boolean) {
    return {
      ...this.access.profileView(row, verified),
      payoutReady:
        this.env.get('PAYMENT_MODE') === 'MOCK'
          ? !!row.payoutRefCipher
          : await this.platform.anyAccount(tx, 'CREATOR', row.id),
    };
  }
  async view(tx: GraphTx, r: MarketItem, privateFiles = false) {
    const profile = await tx.creatorProfile.findUniqueOrThrow({ where: { id: r.creatorId } });
    return {
      ...schoolRecord(r),
      creatorId: r.creatorId,
      creatorName: profile.displayName,
      kind: r.kind,
      title: r.title,
      description: r.description,
      price: r.price,
      currency: r.currency,
      status: r.status,
      fileCount: (r.fileIds as string[]).length,
      fileIds: privateFiles ? r.fileIds : [],
      ...(r.previewTimelineId ? { previewTimelineId: r.previewTimelineId } : {}),
      ...(privateFiles && r.reason ? { reason: r.reason } : {}),
    };
  }
  async files(tx: GraphTx, ids: string[], p?: Principal, oldIds: string[] = []) {
    if (!ids.length || ids.length > 10 || new Set(ids).size !== ids.length)
      throw new BizException('VALIDATION_FAILED');
    const rows = await tx.file.findMany({
      where: { id: { in: ids }, purpose: 'MARKET_ASSET', bucket: 'PRIVATE', status: 'READY' },
    });
    if (
      rows.length !== ids.length ||
      rows.reduce((n, f) => n + f.size, 0) > 50 * 1024 * 1024 ||
      rows.some(
        (f) =>
          !['application/pdf', 'model/gltf-binary', 'application/json'].includes(f.mime) ||
          (p?.typ === 'user' &&
            !oldIds.includes(f.id) &&
            (f.ownerType !== 'USER' || f.ownerId !== p.id)),
      )
    )
      throw new BizException('FILE_NOT_READY');
    return rows;
  }
  private async reviewFiles(tx: GraphTx, ids: string[]) {
    const files = await this.files(tx, ids);
    for (const file of files) {
      if (file.mime !== 'application/json') continue;
      if (file.size > MARKET_TIMELINE_MAX_BYTES) throw new BizException('FILE_TOO_LARGE');
      const head = await this.providers.storage.headObject('PRIVATE', file.objectKey);
      if (!head?.etag || head.size !== file.size) throw new BizException('FILE_NOT_READY');
      const bytes = await this.providers.storage.readRange(
        'PRIVATE',
        file.objectKey,
        0,
        head.size - 1,
        head.etag,
      );
      if (!validMarketTimeline(bytes)) throw new BizException('FILE_TYPE_NOT_ALLOWED');
    }
  }
  async previewLesson(tx: GraphTx, id: string) {
    const t = await tx.lessonTimeline.findFirst({ where: { id, status: 'PUBLISHED' } }),
      l = t
        ? await tx.lesson.findFirst({
            where: { id: t.lessonId, timelineId: t.id, deletedAt: null },
          })
        : null,
      c = l
        ? await tx.course.findFirst({
            where: {
              id: l.courseId,
              deletedAt: null,
              status: 'PUBLISHED',
              publishedAt: { lte: new Date() },
            },
          })
        : null;
    if (!t || !l || !c || (!l.freePreview && c.learnAccess !== 'FREE'))
      throw new BizException('VALIDATION_FAILED', 400, {
        reason: 'PUBLIC_PREVIEW_LESSON_REQUIRED',
      });
    return l.id;
  }
  async publicItem(tx: GraphTx, id: string) {
    await this.access.graph.feature(tx, 'market');
    const r = await tx.marketItem.findFirst({ where: { id, status: 'PUBLISHED' } });
    if (!r) throw new BizException('NOT_FOUND');
    await this.access.profile(tx, r.creatorId, undefined, true);
    return r;
  }
  async list(p: Principal | undefined, q: PlanListQueryDto, studio = false) {
    const fn = async (tx: GraphTx) => {
      if (!studio) await this.access.graph.feature(tx, 'market');
      const creators = studio
          ? (
              await tx.creatorProfile.findMany({
                where: await this.access.mine(tx, p!),
                select: { id: true },
              })
            ).map((r) => r.id)
          : await this.access.visibleCreatorIds(tx),
        where: Prisma.MarketItemWhereInput = {
          creatorId: { in: creators },
          ...(studio ? (q.status ? { status: q.status } : {}) : { status: 'PUBLISHED' }),
          ...(q.q
            ? { OR: [{ title: { contains: q.q } }, { description: { contains: q.q } }] }
            : {}),
          ...(q.category ? { kind: q.category } : {}),
        },
        rows = await tx.marketItem.findMany({
          where,
          orderBy: { id: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        });
      return pageResult(
        await Promise.all(rows.map((r) => this.view(tx, r, studio))),
        await tx.marketItem.count({ where }),
        q,
      );
    };
    return studio ? this.access.run(p!, false, fn) : this.access.graph.db.client.$transaction(fn);
  }
  detail(p: Principal | undefined, id: string, studio = false) {
    const fn = async (tx: GraphTx) => {
      const r = studio ? await this.ownedItem(tx, p!, id) : await this.publicItem(tx, id);
      return this.view(tx, r, studio);
    };
    return studio ? this.access.run(p!, false, fn) : this.access.graph.db.client.$transaction(fn);
  }
  async ownedItem(tx: GraphTx, p: Principal, id: string, write = false) {
    const row = await tx.marketItem.findUnique({ where: { id } });
    if (!row) throw new BizException('NOT_FOUND');
    await this.access.profile(tx, row.creatorId, p, write);
    return row;
  }
  authorizeItem(p: Principal, id: string) {
    return this.access.run(p, false, (tx) => this.ownedItem(tx, p, id));
  }
  save(
    p: Principal,
    input: MarketItemInputDto | MarketItemPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.access.run(p, true, async (tx) => {
      const old = id ? await this.ownedItem(tx, p, id, true) : null;
      if (old && old.version !== (input as MarketItemPatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      if (old?.status === 'PENDING_REVIEW') throw new BizException('INVALID_STATE_TRANSITION');
      const creatorId = old?.creatorId ?? input.creatorId!;
      if (input.creatorId && input.creatorId !== creatorId)
        throw new BizException('VALIDATION_FAILED');
      await this.access.profile(tx, creatorId, p, true);
      const fileIds = input.fileIds ?? (old!.fileIds as string[]);
      await this.files(tx, fileIds, p, old?.fileIds as string[] | undefined);
      const previewTimelineId =
        input.previewTimelineId === undefined
          ? old?.previewTimelineId
          : input.previewTimelineId || null;
      if (previewTimelineId) await this.previewLesson(tx, previewTimelineId);
      const price = input.price ?? old!.price,
        currency = input.currency ?? old!.currency;
      if (!Number.isSafeInteger(price) || price < 0 || price > 100000000 || currency !== 'CNY')
        throw new BizException('VALIDATION_FAILED');
      const data = {
          creatorId,
          kind: input.kind ?? old!.kind,
          title: communityText(input.title ?? old!.title, 200),
          description: communityText(input.description ?? old!.description, 20000),
          fileIds,
          previewTimelineId,
          price,
          currency,
          status: 'DRAFT',
          reason: null,
          reviewedAt: null,
          reviewedBy: null,
        },
        row = old
          ? await tx.marketItem.update({
              where: { id: old.id },
              data: { ...data, version: { increment: 1 } },
            })
          : await tx.marketItem.create({ data: { id: ulid(), ...data } });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'market.item.save',
        'market_items',
        row.id,
        old ? { status: old.status, version: old.version } : null,
        { status: row.status, version: row.version },
      );
      return this.view(tx, row, true);
    });
  }
  submit(p: Principal, id: string, input: PlanVersionDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      const old = await this.ownedItem(tx, p, id, true);
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (!['DRAFT', 'OFFLINE'].includes(old.status))
        throw new BizException('INVALID_STATE_TRANSITION');
      await this.reviewFiles(tx, old.fileIds as string[]);
      const row = await tx.marketItem.update({
        where: { id },
        data: { status: 'PENDING_REVIEW', version: { increment: 1 }, reason: null },
      });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'market.item.submit',
        'market_items',
        id,
        { status: old.status },
        { status: row.status },
      );
      return this.view(tx, row, true);
    });
  }
  review(p: Principal, id: string, input: PlanDecisionDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      const old = await this.ownedItem(tx, p, id);
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      const status = input.decision === 'APPROVE' ? 'PUBLISHED' : 'OFFLINE';
      if (input.decision === 'APPROVE') {
        if (old.status !== 'PENDING_REVIEW') throw new BizException('INVALID_STATE_TRANSITION');
        await this.access.profile(tx, old.creatorId, undefined, true);
        await this.reviewFiles(tx, old.fileIds as string[]);
        if (old.previewTimelineId) await this.previewLesson(tx, old.previewTimelineId);
      }
      const reason = communityText(input.reason ?? '', 500);
      const row = await tx.marketItem.update({
        where: { id },
        data: {
          status,
          reason,
          reviewedBy: p.id,
          reviewedAt: new Date(),
          version: { increment: 1 },
        },
      });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'market.item.review',
        'market_items',
        id,
        { status: old.status },
        { status, reason },
      );
      return this.view(tx, row, true);
    });
  }
  profiles(p: Principal, q: PlanListQueryDto) {
    return this.access.run(p, false, async (tx) => {
      const where = await this.access.mine(tx, p),
        rows = await tx.creatorProfile.findMany({
          where,
          orderBy: { id: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        });
      return pageResult(
        await Promise.all(
          rows.map(async (r) =>
            this.profileView(tx, r, await this.access.verified(tx, r.ownerType, r.ownerId)),
          ),
        ),
        await tx.creatorProfile.count({ where }),
        q,
      );
    });
  }
  profileCreate(p: Principal, input: CreatorProfileInputDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      await this.access.owned(tx, p, input.ownerType, input.ownerId);
      if (!(await this.access.verified(tx, input.ownerType, input.ownerId)))
        throw new BizException('POLICY_DENIED', 403, { reason: 'CREATOR_VERIFICATION_REQUIRED' });
      const row = await tx.creatorProfile.upsert({
        where: { ownerType_ownerId: { ownerType: input.ownerType, ownerId: input.ownerId } },
        update: {},
        create: {
          id: ulid(),
          ownerType: input.ownerType,
          ownerId: input.ownerId,
          displayName: communityText(input.displayName, 200),
        },
      });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'market.creator.create',
        'creator_profiles',
        row.id,
        null,
        { ownerType: row.ownerType, ownerId: row.ownerId },
      );
      return this.profileView(tx, row, true);
    });
  }
  profilePatch(p: Principal, id: string, input: CreatorProfilePatchDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      const old = await this.access.profile(tx, id, p);
      if (old.version !== input.version) throw new BizException('VERSION_CONFLICT');
      const reason = communityText(input.reason, 500);
      let payoutRefCipher = old.payoutRefCipher;
      if (input.payoutReady) {
        if (
          this.env.get('PAYMENT_MODE') !== 'MOCK' ||
          !(await this.access.verified(tx, old.ownerType, old.ownerId))
        )
          throw new BizException('POLICY_DENIED', 403, { reason: 'CREATOR_PAYOUT_NOT_READY' });
        payoutRefCipher = encrypt((await this.settlements.adapter.open(id)).accountRef, this.env);
      } else if (input.payoutReady === false) payoutRefCipher = null;
      const row = await tx.creatorProfile.update({
        where: { id },
        data: {
          status: input.status,
          payoutRefCipher,
          contractRef: input.contractRef === undefined ? undefined : input.contractRef || null,
          taxInfoCipher:
            input.taxInfo === undefined
              ? undefined
              : input.taxInfo
                ? encrypt(input.taxInfo, this.env)
                : null,
          version: { increment: 1 },
        },
      });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'market.creator.update',
        'creator_profiles',
        id,
        { status: old.status },
        { status: row.status, payoutReady: !!payoutRefCipher, reason },
      );
      return this.profileView(tx, row, await this.access.verified(tx, row.ownerType, row.ownerId));
    });
  }
  asset(p: Principal, id: string, fileId: string) {
    return this.access.run(p, false, async (tx) => {
      const row = await this.ownedItem(tx, p, id);
      if (!(row.fileIds as string[]).includes(fileId)) throw new BizException('NOT_FOUND');
      const file = (await this.files(tx, row.fileIds as string[])).find((f) => f.id === fileId)!;
      return {
        id: file.id,
        url: await this.providers.storage.signGetUrl('PRIVATE', file.objectKey, 60),
        expiresAt: new Date(Date.now() + 60000).toISOString(),
      };
    });
  }
  async preview(id: string) {
    const lesson = await this.access.graph.db.client.$transaction(async (tx) => {
      const item = await this.publicItem(tx, id);
      if (!item.previewTimelineId) throw new BizException('NOT_FOUND');
      return this.previewLesson(tx, item.previewTimelineId);
    });
    return this.curriculum.publicLesson(lesson, undefined, 'zh-CN', true);
  }
}
