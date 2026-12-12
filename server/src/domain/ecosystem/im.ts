import { ImReadInputDto } from './im-read.dto';
import { ImSummary, emptyImSummary, imSummaries } from './im-read';
import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { AuditActor } from '../../common/audit';
import { sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { pageResult } from '../../common/pagination';
import { ImMessage, ImConversation, Prisma } from '../../generated/prisma/client';
import { Jobs } from '../../jobs/jobs';
import { ImProviders } from '../../infra/im-provider';
import { TencentIm, TencentImError } from '../../infra/tencent-im';
import { Env } from '../../config/env';
import { ImPreview } from '../../infra/im-preview';
import { CommunityProviders } from '../../infra/community-providers';
import { Providers } from '../../infra/providers';
import { Principal } from '../auth/sessions';
import { Files } from '../files/files';
import { lockConfiguration } from '../site/configuration';
import { GraphTx } from './graph-access';
import { ImAccess, ChannelWithSpace } from './im-access';
import { policyMinor } from './policies';
import { spaceScopeActive } from './community-scope';
import { currentMemberWhere } from './activity-facts';
import { parseInstant, activeRoles } from './identity';
import { liveScopes } from './live-access';
import { schoolName, schoolRecord } from './school-access';
import { imMediaKind } from './im-rules';
import {
  ImChannelInputDto,
  ImChannelPatchDto,
  ImGroupInputDto,
  ImQueryDto,
  ImMessageInputDto,
  ImConversationPatchDto,
  ImConversationInputDto,
  ImMessageDecisionDto,
  ImCallbackDto,
} from './im.dto';
export const imPayloadHash = (
  m: Pick<
    ImMessage,
    'id' | 'senderId' | 'receiverId' | 'channelId' | 'conversationId' | 'kind' | 'text' | 'fileId'
  >,
) =>
  sha256(
    JSON.stringify([
      m.id,
      m.senderId,
      m.receiverId,
      m.channelId,
      m.conversationId,
      m.kind,
      m.text,
      m.fileId,
    ]),
  );
@Injectable()
export class Im implements OnApplicationBootstrap {
  constructor(
    readonly access: ImAccess,
    private readonly providers: ImProviders,
    private readonly safety: CommunityProviders,
    private readonly media: Providers,
    private readonly files: Files,
    private readonly jobs: Jobs,
    private readonly env: Env,
    private readonly previews: ImPreview,
  ) {
    jobs.register('im.dispatch', () => this.dispatch());
    jobs.register('im.expire', () => this.expire());
    jobs.register('im.members', () => this.reconcileMembers());
    jobs.register('im.recall', (data) => this.recallVendor((data as { id: string }).id));
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true') {
      await this.jobs.schedule('im.dispatch', 5000);
      await this.jobs.schedule('im.expire', 3600000);
      await this.jobs.schedule('im.members', 60000);
    }
  }
  private async account(tx: GraphTx, userId: string) {
    await this.access.account(tx, userId);
    return tx.imAccount.upsert({
      where: { userId },
      create: { userId, vendorUserId: userId },
      update: {},
    });
  }
  async credentials(p: Principal) {
    const target = await this.access.run(p, false, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const user = await this.account(tx, p.id);
      return {
        userId: user.vendorUserId,
        channels:
          this.providers.im.provider === 'TENCENT_IM'
            ? await this.channelRows(tx, p, new ImQueryDto())
            : [],
      };
    });
    if (this.providers.im instanceof TencentIm)
      for (const channel of target.channels) {
        const groupId = await this.ensureGroup(channel);
        await this.access.run(p, false, (tx) => this.access.channel(tx, p, channel.id));
        await this.providers.im.addMember(groupId, target.userId);
      }
    await this.access.run(p, false, (tx) => this.access.account(tx, p.id));
    return this.providers.im.credentials(target.userId);
  }
  private async ensureGroup(channel: { id: string; spaceId: string; vendorGroupId: string }) {
    if (this.providers.im.provider !== 'TENCENT_IM' || channel.vendorGroupId.startsWith('xm_'))
      return channel.vendorGroupId;
    const vendorGroupId = await this.providers.im.group(channel.spaceId);
    await this.access.graph.db.client.$transaction(async (tx) => {
      await tx.imChannel.update({ where: { id: channel.id }, data: { vendorGroupId } });
      await tx.space.update({ where: { id: channel.spaceId }, data: { imGroupId: vendorGroupId } });
    });
    return vendorGroupId;
  }
  async reconcileMembers() {
    if (!(this.providers.im instanceof TencentIm)) return;
    const db = this.access.graph.db.client,
      enabled = !!(await db.featureFlag.findUnique({ where: { key: 'im' } }))?.enabled;
    const channels = await db.imChannel.findMany({
      where: { vendorGroupId: { startsWith: 'xm_' } },
      select: { id: true, vendorGroupId: true },
    });
    for (const channel of channels) {
      const remove: string[] = [];
      for (let offset = 0; offset < 10000; offset += 100) {
        let members: string[];
        try {
          members = await this.providers.im.members(channel.vendorGroupId, offset);
        } catch (error) {
          if (error instanceof TencentImError && error.vendorCode === 10010) break;
          throw error;
        }
        for (const user of members) {
          if (!enabled) {
            remove.push(user);
            continue;
          }
          try {
            await this.access.account(db, user);
            await this.access.channel(db, { typ: 'user', id: user } as Principal, channel.id);
          } catch (error) {
            if (!(error instanceof BizException)) throw error;
            remove.push(user);
          }
        }
        if (members.length < 100) break;
        if (offset === 9900) throw new BizException('UPSTREAM_UNAVAILABLE');
      }
      for (let i = 0; i < remove.length; i += 500)
        await this.providers.im.removeMembers(channel.vendorGroupId, remove.slice(i, i + 500));
    }
  }
  private async protection(tx: GraphTx, c: ChannelWithSpace, userId: string) {
    if (c.space.tier !== 'CONFIDENTIAL') return { downloadAllowed: true, forwardAllowed: true };
    const fields = Object.fromEntries(
      (
        (
          await this.access.policies.forDomain(tx, 'channel.confidential', userId, {
            scopeType: 'CHANNEL',
            scopeId: c.id,
          })
        ).value.fields ?? []
      ).map((f) => [f.key, f.value === 'true']),
    );
    return {
      downloadAllowed: fields.download === true,
      forwardAllowed: fields.forward === true,
      ...(fields.watermark !== false ? { watermark: this.access.watermark(userId) } : {}),
    };
  }
  private async channelView(tx: GraphTx, p: Principal, c: ChannelWithSpace, summary?: ImSummary) {
    let canPost = false;
    if (p.typ === 'user')
      try {
        await this.access.canSend(tx, p.id, {
          channelId: c.id,
          conversationId: null,
          kind: 'TEXT',
          text: '',
        });
        canPost = true;
      } catch (e) {
        if (!(e instanceof BizException)) throw e;
      }
    summary ??=
      p.typ === 'user' && c.status === 'ACTIVE'
        ? ((await imSummaries(tx, p.id, 'CHANNEL', [c.id])).get(c.id) ?? emptyImSummary())
        : emptyImSummary();
    if (c.space.tier === 'CONFIDENTIAL' && summary.lastMessage)
      summary = { ...summary, lastMessage: { ...summary.lastMessage, text: '保密消息' } };
    const privacy =
      p.typ === 'admin'
        ? { downloadAllowed: false, forwardAllowed: false }
        : await this.protection(tx, c, p.id);
    return {
      ...schoolRecord(c),
      ...summary,
      spaceId: c.spaceId,
      name: c.space.name,
      kind: c.space.kind,
      scopeType: c.space.scopeType,
      scopeId: c.space.scopeId,
      tier: c.space.tier,
      vendorGroupId: c.vendorGroupId,
      status: c.status,
      canPost,
      ...(c.expiresAt ? { expiresAt: c.expiresAt.toISOString() } : {}),
      ...privacy,
    };
  }
  private async channelRows(tx: GraphTx, p: Principal, q: ImQueryDto) {
    let audience: Prisma.SpaceWhereInput = {};
    if (p.typ !== 'admin') {
      const [scopes, explicit, roles, orgs, channelRoles] = await Promise.all([
        liveScopes(tx, p.id),
        tx.spaceMember.findMany({
          where: { userId: p.id, status: 'ACTIVE' },
          select: { spaceId: true },
        }),
        tx.scopeRole.findMany({
          where: { ...activeRoles(), userId: p.id, scopeType: 'SPACE', role: 'MODERATOR' },
          select: { scopeId: true },
        }),
        tx.orgMember.findMany({
          where: { userId: p.id, status: 'ACTIVE' },
          select: { orgId: true },
        }),
        tx.scopeRole.findMany({
          where: { ...activeRoles(), userId: p.id, scopeType: 'CHANNEL', role: 'CHANNEL_ADMIN' },
          select: { scopeId: true },
        }),
      ]);
      const managed = await tx.imChannel.findMany({
        where: { id: { in: channelRoles.map((r) => r.scopeId) } },
        select: { spaceId: true },
      });
      audience = {
        OR: [
          { tier: 'PUBLIC' },
          { scopeType: 'SCHOOL', scopeId: { in: scopes.schools } },
          { scopeType: 'TEAM', scopeId: { in: scopes.teams } },
          { scopeType: 'CAMP', scopeId: { in: scopes.camps } },
          { scopeType: 'ORG', scopeId: { in: orgs.map((o) => o.orgId) } },
          {
            id: {
              in: [
                ...explicit.map((m) => m.spaceId),
                ...roles.map((r) => r.scopeId),
                ...managed.map((c) => c.spaceId),
              ],
            },
          },
        ],
      };
    }
    const spaces = await tx.space.findMany({
      where: {
        ...audience,
        ...(p.typ !== 'admin' ? { status: 'ACTIVE' } : {}),
        ...(q.q ? { name: { contains: q.q } } : {}),
      },
      select: { id: true },
    });
    const rows = await tx.imChannel.findMany({
      where: {
        spaceId: { in: spaces.map((s) => s.id) },
        ...(q.status ? { status: q.status } : {}),
        ...(p.typ !== 'admin'
          ? {
              status: { in: ['ACTIVE', 'PENDING'] },
              OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
            }
          : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    const visible: ChannelWithSpace[] = [];
    for (const r of rows)
      try {
        visible.push(await this.access.channel(tx, p, r.id));
      } catch (e) {
        if (!(e instanceof BizException) || !['NOT_FOUND', 'FORBIDDEN'].includes(e.code)) throw e;
      }
    return visible;
  }
  async channels(p: Principal, q: ImQueryDto, id?: string, all = false) {
    return this.access.run(p, false, async (tx) => {
      if (id) return this.channelView(tx, p, await this.access.channel(tx, p, id));
      const visible = await this.channelRows(tx, p, q);
      const selected = all
        ? visible
        : visible.slice((q.page - 1) * q.pageSize, q.page * q.pageSize);
      const summaries =
        p.typ === 'user'
          ? await imSummaries(
              tx,
              p.id,
              'CHANNEL',
              selected.filter((c) => c.status === 'ACTIVE').map((c) => c.id),
            )
          : new Map<string, ImSummary>();
      const items = await Promise.all(
        selected.map((r) => this.channelView(tx, p, r, summaries.get(r.id) ?? emptyImSummary())),
      );
      return all ? items : pageResult(items, visible.length, q);
    });
  }
  async spaces(p: Principal, q: ImQueryDto) {
    return this.access.run(p, false, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const where = {
        status: 'ACTIVE',
        ...(q.q ? { OR: [{ id: q.q }, { name: { contains: q.q } }] } : {}),
      };
      const [rows, total] = await Promise.all([
        tx.space.findMany({
          where,
          select: { id: true, name: true },
          orderBy: { name: 'asc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.space.count({ where }),
      ]);
      return pageResult(
        rows.map((s) => ({ id: s.id, displayName: s.name })),
        total,
        q,
      );
    });
  }
  async saveChannel(
    p: Principal,
    input: ImChannelInputDto | ImChannelPatchDto,
    actor: AuditActor,
    id?: string,
  ) {
    return this.access.run(p, true, async (tx) => {
      const old = id ? await this.access.channel(tx, p, id, true) : null;
      if (old && old.version !== (input as ImChannelPatchDto).version)
        throw new BizException('VERSION_CONFLICT');
      const spaceId = input.spaceId ?? old?.spaceId,
        s = spaceId && (await tx.space.findUnique({ where: { id: spaceId } }));
      if (!s || s.status !== 'ACTIVE' || !(await spaceScopeActive(tx, s)))
        throw new BizException('NOT_FOUND');
      if (!(await this.access.manager(tx, p, s))) throw new BizException('FORBIDDEN');
      if (old && old.spaceId !== spaceId) throw new BizException('VALIDATION_FAILED');
      const config = await this.access.config(tx);
      const expiresAt = input.expiresAt
        ? parseInstant(input.expiresAt)
        : input.expiresAt === null
          ? null
          : (old?.expiresAt ??
            (s.tier === 'CONFIDENTIAL'
              ? new Date(Date.now() + config.confidentialDays * 86400000)
              : null));
      if ((s.tier === 'CONFIDENTIAL' && !expiresAt) || (expiresAt && expiresAt <= new Date()))
        throw new BizException('VALIDATION_FAILED');
      const status = (input as ImChannelPatchDto).status ?? old?.status ?? 'ACTIVE';
      if (old && ['ARCHIVED', 'REJECTED'].includes(old.status) && status === 'ACTIVE')
        throw new BizException('INVALID_STATE_TRANSITION');
      if (!old && (await tx.imChannel.count({ where: { spaceId: s.id } })))
        throw new BizException('INVALID_STATE_TRANSITION');
      const r = old
        ? await tx.imChannel.update({
            where: { id },
            data: { expiresAt, status, version: { increment: 1 } },
          })
        : await tx.imChannel.create({
            data: {
              id: ulid(),
              spaceId: s.id,
              vendorGroupId: await this.providers.im.group(s.id),
              expiresAt,
              status,
              createdBy: p.id,
            },
          });
      await tx.space.update({ where: { id: s.id }, data: { imGroupId: r.vendorGroupId } });
      await this.access.graph.log(
        tx,
        p,
        actor,
        'im.channel_save',
        'im_channels',
        r.id,
        old ? { status: old.status, expiresAt: old.expiresAt } : null,
        { status: r.status, expiresAt: r.expiresAt },
      );
      return this.channelView(tx, p, { ...r, space: s });
    });
  }
  async group(p: Principal, input: ImGroupInputDto, actor: AuditActor) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      await this.access.graph.team(tx, input.teamId);
      const isManager = await this.access.graph.teamAllowed(tx, p, input.teamId);
      if (
        !isManager &&
        !(await tx.teamMember.count({
          where: { ...currentMemberWhere(p.id), teamId: input.teamId },
        }))
      )
        throw new BizException('FORBIDDEN');
      const policy = (
        await this.access.policies.forDomain(tx, 'chat.group.create', p.id, {
          scopeType: 'TEAM',
          scopeId: input.teamId,
        })
      ).value.choice;
      if (policy === 'OFF' && !isManager)
        throw new BizException('POLICY_DENIED', 403, { key: 'chat.group.create' });
      const members = [...new Set([p.id, ...input.memberIds])],
        config = await this.access.config(tx);
      if (members.length > config.maxGroupMembers) throw new BizException('VALIDATION_FAILED');
      for (const userId of members) {
        await this.access.account(tx, userId);
        if (
          !(await tx.teamMember.count({
            where: { ...currentMemberWhere(userId), teamId: input.teamId },
          })) &&
          !(await this.access.graph.teamAllowed(
            tx,
            { typ: 'user', id: userId } as Principal,
            input.teamId,
          ))
        )
          throw new BizException('FORBIDDEN');
      }
      const id = ulid(),
        space = await tx.space.create({
          data: {
            id: ulid(),
            code: 'im-' + id.toLowerCase(),
            name: schoolName(input.name),
            kind: 'PROJECT',
            scopeType: 'TEAM',
            scopeId: input.teamId,
            tier: input.tier,
          },
        });
      await tx.spaceMember.createMany({
        data: members.map((userId) => ({
          id: ulid(),
          spaceId: space.id,
          userId,
          role: 'MEMBER',
          status: 'ACTIVE',
        })),
      });
      const r = await tx.imChannel.create({
        data: {
          id,
          spaceId: space.id,
          vendorGroupId: await this.providers.im.group(space.id),
          status: !isManager && policy === 'TEACHER_APPROVAL' ? 'PENDING' : 'ACTIVE',
          createdBy: p.id,
          expiresAt:
            input.tier === 'CONFIDENTIAL'
              ? new Date(Date.now() + config.confidentialDays * 86400000)
              : null,
        },
      });
      await tx.space.update({ where: { id: space.id }, data: { imGroupId: r.vendorGroupId } });
      await this.access.graph.log(tx, p, actor, 'im.group_request', 'im_channels', id, null, {
        status: r.status,
        spaceId: space.id,
      });
      return this.channelView(tx, p, { ...r, space });
    });
  }
  private async conversationView(
    tx: GraphTx,
    p: Principal,
    c: ImConversation,
    summary?: ImSummary,
  ) {
    const peer = c.userA === p.id ? c.userB : c.userA,
      user = await tx.user.findUnique({
        where: { id: peer },
        select: { nickname: true, status: true },
      });
    return {
      ...schoolRecord(c),
      ...(summary ??
        (c.status === 'ACTIVE'
          ? (await imSummaries(tx, p.id, 'CONVERSATION', [c.id])).get(c.id)
          : null) ??
        emptyImSummary()),
      peerUserId: peer,
      displayName: user?.status === 'ACTIVE' ? user.nickname : '已注销用户',
      status: c.status,
      requestedBy: c.requestedBy,
      ...(c.lastMessageAt ? { lastMessageAt: c.lastMessageAt.toISOString() } : {}),
    };
  }
  async conversations(p: Principal, q: ImQueryDto) {
    return this.access.run(p, false, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const where = { OR: [{ userA: p.id }, { userB: p.id }] };
      const [rows, total] = await Promise.all([
        tx.imConversation.findMany({
          where,
          orderBy: { updatedAt: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.imConversation.count({ where }),
      ]);
      const summaries = await imSummaries(
        tx,
        p.id,
        'CONVERSATION',
        rows.filter((c) => c.status === 'ACTIVE').map((c) => c.id),
      );
      return pageResult(
        await Promise.all(
          rows.map((c) => this.conversationView(tx, p, c, summaries.get(c.id) ?? emptyImSummary())),
        ),
        total,
        q,
      );
    });
  }
  unread(p: Principal) {
    return this.access.run(p, false, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      const [channels, conversations] = await Promise.all([
        this.channelRows(tx, p, new ImQueryDto()),
        tx.imConversation.findMany({
          where: { status: 'ACTIVE', OR: [{ userA: p.id }, { userB: p.id }] },
          select: { id: true },
        }),
      ]);
      const [group, dm] = await Promise.all([
        imSummaries(
          tx,
          p.id,
          'CHANNEL',
          channels.filter((c) => c.status === 'ACTIVE').map((c) => c.id),
        ),
        imSummaries(
          tx,
          p.id,
          'CONVERSATION',
          conversations.map((c) => c.id),
        ),
      ]);
      const sum = (rows: Map<string, ImSummary>) =>
        [...rows.values()].reduce((n, r) => n + r.unreadCount, 0);
      return { channels: sum(group), conversations: sum(dm), total: sum(group) + sum(dm) };
    });
  }
  markRead(p: Principal, input: ImReadInputDto) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      if (!!input.channelId === !!input.conversationId) throw new BizException('VALIDATION_FAILED');
      const targetType = input.channelId ? 'CHANNEL' : 'CONVERSATION',
        targetId = (input.channelId ?? input.conversationId)!;
      if (input.channelId) {
        if ((await this.access.channel(tx, p, targetId)).status !== 'ACTIVE')
          throw new BizException('FORBIDDEN');
      } else if (
        !(await tx.imConversation.count({
          where: { id: targetId, status: 'ACTIVE', OR: [{ userA: p.id }, { userB: p.id }] },
        }))
      )
        throw new BizException('FORBIDDEN');
      const message = await tx.imMessage.findFirst({
        where: {
          id: input.lastMessageId,
          channelId: input.channelId ?? null,
          conversationId: input.conversationId ?? null,
          status: 'SENT',
          expiresAt: { gt: new Date() },
        },
      });
      if (!message) throw new BizException('NOT_FOUND');
      const key = { userId: p.id, targetType, targetId };
      const old = await tx.imReadState.findUnique({ where: { userId_targetType_targetId: key } });
      const ahead =
        !old ||
        message.updatedAt > old.readAt ||
        (+message.updatedAt === +old.readAt && message.id > old.messageId);
      if (ahead)
        await tx.imReadState.upsert({
          where: { userId_targetType_targetId: key },
          create: { ...key, readAt: message.updatedAt, messageId: message.id },
          update: { readAt: message.updatedAt, messageId: message.id },
        });
      const summary =
        (await imSummaries(tx, p.id, targetType, [targetId])).get(targetId) ?? emptyImSummary();
      return {
        unreadCount: summary.unreadCount,
        lastReadMessageId: ahead ? message.id : old!.messageId,
      };
    });
  }
  async openConversation(p: Principal, input: ImConversationInputDto) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      if (!!input.userId === !!input.teamMemberId) throw new BizException('VALIDATION_FAILED');
      let userId = input.userId,
        teamId: string | undefined;
      if (input.teamMemberId) {
        const member = await tx.teamMember.findUnique({
          where: { id: input.teamMemberId },
          select: { id: true, userId: true, teamId: true },
        });
        if (
          !member?.userId ||
          !(await tx.teamMember.count({
            where: { ...currentMemberWhere(member.userId), id: member.id },
          }))
        )
          throw new BizException('NOT_FOUND');
        userId = member.userId;
        teamId = member.teamId;
      }
      if (!userId) throw new BizException('VALIDATION_FAILED');
      const shared = await this.access.dm(tx, p.id, userId, teamId),
        [userA, userB] = [p.id, userId].sort();
      const old = await tx.imConversation.findUnique({ where: { userA_userB: { userA, userB } } });
      if (old) return this.conversationView(tx, p, old);
      let pending = false;
      if (!shared.team && !shared.school)
        for (const id of [p.id, userId]) {
          const value = (await this.access.policies.forDomain(tx, 'social.friendRequest', id)).value
            .choice;
          if (value === 'OFF')
            throw new BizException('POLICY_DENIED', 403, { key: 'social.friendRequest' });
          if (value === 'VERIFY') pending = true;
        }
      return this.conversationView(
        tx,
        p,
        await tx.imConversation.create({
          data: {
            id: ulid(),
            userA,
            userB,
            requestedBy: p.id,
            status: pending ? 'PENDING' : 'ACTIVE',
          },
        }),
      );
    });
  }
  async decideConversation(p: Principal, id: string, input: ImConversationPatchDto) {
    return this.access.run(p, true, async (tx) => {
      const c = await tx.imConversation.findUnique({ where: { id } });
      if (!c || p.typ !== 'user' || ![c.userA, c.userB].includes(p.id))
        throw new BizException('FORBIDDEN');
      if (c.version !== input.version) throw new BizException('VERSION_CONFLICT');
      if (input.action === 'ACCEPT' && (c.status !== 'PENDING' || c.requestedBy === p.id))
        throw new BizException('FORBIDDEN');
      if (input.action === 'ACCEPT') await this.access.dm(tx, c.userA, c.userB);
      return this.conversationView(
        tx,
        p,
        await tx.imConversation.update({
          where: { id },
          data: {
            status: input.action === 'ACCEPT' ? 'ACTIVE' : 'BLOCKED',
            version: { increment: 1 },
          },
        }),
      );
    });
  }
  private async messageView(tx: GraphTx, p: Principal, m: ImMessage) {
    const user = await tx.user.findUnique({
      where: { id: m.senderId },
      select: { nickname: true, status: true },
    });
    const c = m.channelId ? await this.access.channel(tx, p, m.channelId) : undefined;
    const protection =
      c && p.typ === 'user'
        ? await this.protection(tx, c, p.id)
        : { forwardAllowed: p.typ === 'user' };
    return {
      ...schoolRecord(m),
      ...(m.channelId ? { channelId: m.channelId } : {}),
      ...(m.conversationId ? { conversationId: m.conversationId } : {}),
      senderId: m.senderId,
      displayName: user?.status === 'ACTIVE' ? user.nickname : '已注销用户',
      kind: m.kind,
      text: p.typ === 'admin' && m.status === 'UNCERTAIN' ? '' : m.text,
      silent: !!m.channelId,
      ...(m.fileId && !(p.typ === 'admin' && m.status === 'UNCERTAIN') ? { fileId: m.fileId } : {}),
      status: m.status,
      ...(m.reason ? { reason: m.reason } : {}),
      expiresAt: m.expiresAt.toISOString(),
      provider: m.provider,
      canForward: m.status === 'SENT' && protection.forwardAllowed,
      ...('watermark' in protection ? { watermark: protection.watermark } : {}),
    };
  }
  async messages(p: Principal, q: ImQueryDto) {
    return this.access.run(p, false, async (tx) => {
      if (p.typ !== 'user' || !!q.channelId === !!q.conversationId)
        throw new BizException('VALIDATION_FAILED');
      if (q.channelId) {
        const c = await this.access.channel(tx, p, q.channelId);
        if (c.space.tier === 'CONFIDENTIAL')
          await tx.imAccessLog.create({
            data: { id: ulid(), userId: p.id, channelId: c.id, action: 'READ' },
          });
      } else {
        const c = await tx.imConversation.findUnique({ where: { id: q.conversationId! } });
        if (!c || ![c.userA, c.userB].includes(p.id)) throw new BizException('FORBIDDEN');
      }
      const where: Prisma.ImMessageWhereInput = {
        channelId: q.channelId ?? null,
        conversationId: q.conversationId ?? null,
        expiresAt: { gt: new Date() },
        OR: [{ status: 'SENT' }, { senderId: p.id, status: { not: 'RECALLED' } }],
      };
      const [rows, total] = await Promise.all([
        tx.imMessage.findMany({
          where,
          orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.imMessage.count({ where }),
      ]);
      return pageResult(await Promise.all(rows.map((m) => this.messageView(tx, p, m))), total, q);
    });
  }
  async send(p: Principal, input: ImMessageInputDto) {
    return this.access.run(p, true, async (tx) => {
      if (p.typ !== 'user') throw new BizException('FORBIDDEN');
      let text = (input.text ?? '').trim(),
        fileId = input.fileId ?? null,
        kind = input.kind;
      if (input.forwardFromId) {
        const source = await this.access.readableMessage(tx, p, input.forwardFromId);
        if (source.status !== 'SENT') throw new BizException('FORBIDDEN');
        if (
          source.channelId &&
          !(await this.protection(tx, await this.access.channel(tx, p, source.channelId), p.id))
            .forwardAllowed
        )
          throw new BizException('POLICY_DENIED', 403, { reason: 'FORWARD_DISABLED' });
        text = source.text;
        fileId = source.fileId;
        kind = source.kind;
      }
      if (!text && !fileId) throw new BizException('VALIDATION_FAILED');
      if (fileId) {
        const file = input.forwardFromId
          ? await tx.file.findFirst({
              where: { id: fileId, status: 'READY', purpose: 'IM_MEDIA', bucket: 'PRIVATE' },
            })
          : await this.files.reference(tx, p, fileId, ['IM_MEDIA']);
        if (!file || file.bucket !== 'PRIVATE' || imMediaKind(file.mime) !== kind)
          throw new BizException('VALIDATION_FAILED');
      } else if (!['TEXT', 'LINK'].includes(kind)) throw new BizException('VALIDATION_FAILED');
      const target = {
          channelId: input.channelId ?? null,
          conversationId: input.conversationId ?? null,
          kind,
          text,
        },
        access = await this.access.canSend(tx, p.id, target),
        id = ulid();
      const safety = await this.safety.safety.inspect({
          requestId: id,
          text,
          imageIds: fileId && kind === 'IMAGE' ? [fileId] : [],
          attachments: fileId ? [{ fileId, kind }] : [],
        }),
        config = await this.access.config(tx);
      const expiresAt = new Date(
        Math.min(
          Date.now() + config.retentionDays * 86400000,
          access.channel?.expiresAt ? +access.channel.expiresAt : Infinity,
        ),
      );
      const row = await tx.imMessage.create({
        data: {
          id,
          ...target,
          senderId: p.id,
          receiverId: access.receiverId,
          fileId,
          safety,
          status:
            safety.verdict === 'BLOCK'
              ? 'BLOCKED'
              : safety.verdict === 'REVIEW'
                ? 'PENDING_REVIEW'
                : 'QUEUED',
          reason: safety.verdict === 'PASS' ? null : 'CONTENT_SAFETY',
          expiresAt,
        },
      });
      return this.messageView(tx, p, row);
    });
  }
  private async fileContext(p: Principal, id: string, log = false) {
    return this.access.run(p, false, async (tx) => {
      const m = await this.access.readableMessage(tx, p, id),
        f =
          m.fileId &&
          (await tx.file.findFirst({
            where: { id: m.fileId, purpose: 'IM_MEDIA', bucket: 'PRIVATE', status: 'READY' },
          }));
      if (!f) throw new BizException('NOT_FOUND');
      const c = m.channelId ? await this.access.channel(tx, p, m.channelId) : undefined,
        protection = c
          ? await this.protection(tx, c, p.id)
          : { downloadAllowed: true, forwardAllowed: true };
      if (log && c?.space.tier === 'CONFIDENTIAL')
        await tx.imAccessLog.create({
          data: { id: ulid(), userId: p.id, channelId: c.id, messageId: id, action: 'PREVIEW' },
        });
      const key = [
        p.id,
        id,
        m.version,
        f.id,
        protection.downloadAllowed,
        protection.forwardAllowed,
        'watermark' in protection,
      ].join(':');
      return { m, f, protection, key };
    });
  }
  async file(p: Principal, id: string) {
    const { m, f, protection, key } = await this.fileContext(p, id, true);
    if (!protection.downloadAllowed) {
      const mark =
        'watermark' in protection
          ? `XMARCHING USER ${p.id.slice(-8)} ${new Date().toISOString().slice(0, 19).replace('T', ' ')}`
          : '';
      const preview = await this.previews.prepare(key, f, mark, +m.expiresAt);
      if ((await this.fileContext(p, id)).key !== key) throw new BizException('FORBIDDEN');
      return {
        fileId: f.id,
        provider: 'PRIVATE_PREVIEW',
        previewUrl: `${this.env.get('APP_BASE_URL').replace(/\/$/, '')}/api/v1/im/messages/${id}/preview?token=${preview.token}`,
        previewMime: preview.mime,
        expiresAt: new Date(preview.expiresAt).toISOString(),
        ...protection,
      };
    }
    const expiresAt = new Date(Math.min(Date.now() + 60000, +m.expiresAt)).toISOString();
    return {
      fileId: f.id,
      provider: 'STORAGE',
      previewUrl: await this.media.storage.signGetUrl(
        f.bucket,
        f.objectKey,
        Math.max(1, Math.floor((+new Date(expiresAt) - Date.now()) / 1000)),
      ),
      expiresAt,
      ...protection,
    };
  }
  async preview(p: Principal, id: string, token: string, range?: string) {
    const { key } = await this.fileContext(p, id),
      item = this.previews.get(token, key);
    const size = item.data.length;
    let start = 0,
      end = size - 1;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match || (!match[1] && !match[2])) throw new BizException('VALIDATION_FAILED');
      start = match[1] ? Number(match[1]) : Math.max(0, size - Number(match[2]));
      end = match[1] && match[2] ? Math.min(size - 1, Number(match[2])) : end;
      if (![start, end].every(Number.isSafeInteger) || start < 0 || start > end)
        throw new BizException('VALIDATION_FAILED');
    }
    return {
      mime: item.mime,
      size,
      start,
      end,
      partial: !!range,
      data: item.data.subarray(start, end + 1),
    };
  }
  async recall(p: Principal, id: string, version: number) {
    const result = await this.access.run(p, true, async (tx) => {
      const m = await this.access.readableMessage(tx, p, id);
      if (m.senderId !== p.id) throw new BizException('FORBIDDEN');
      if (m.version !== version) throw new BizException('VERSION_CONFLICT');
      await tx.imMessage.update({
        where: { id },
        data: { status: 'RECALLED', text: '', version: { increment: 1 } },
      });
      return { ok: true };
    });
    try {
      await this.recallVendor(id);
    } catch (error) {
      await this.jobs.kick('im.recall', { id });
      throw error;
    }
    return result;
  }
  async recallVendor(id: string) {
    const db = this.access.graph.db.client,
      m = await db.imMessage.findUnique({ where: { id } });
    if (!m?.vendorMessageId || m.status !== 'RECALLED') return;
    const group = m.channelId
      ? await db.imChannel.findUnique({ where: { id: m.channelId } })
      : null;
    await this.providers.im.recall(m.vendorMessageId, {
      senderId: m.senderId,
      ...(m.receiverId ? { receiverId: m.receiverId } : {}),
      ...(group ? { groupId: group.vendorGroupId } : {}),
    });
  }
  async guardianContacts(p: Principal, childId: string) {
    return this.access.run(p, false, async (tx) => {
      const child = await this.access.account(tx, childId);
      if (
        p.typ !== 'user' ||
        !policyMinor(child) ||
        !(await tx.guardianBinding.count({
          where: { childUserId: childId, guardianUserId: p.id, status: 'APPROVED' },
        }))
      )
        throw new BizException('FORBIDDEN');
      if (
        (
          await this.access.policies.forDomain(tx, 'guardian.visibility', childId)
        ).value.fields?.find((f) => f.key === 'dmContactList')?.value !== 'true'
      )
        throw new BizException('POLICY_DENIED', 403, { key: 'guardian.visibility' });
      const cutoff = new Date(Date.now() - (await this.access.config(tx)).retentionDays * 86400000);
      const rows = await tx.imConversation.findMany({
        where: { OR: [{ userA: childId }, { userB: childId }], lastMessageAt: { gte: cutoff } },
        orderBy: { lastMessageAt: 'desc' },
      });
      const peers = await tx.user.findMany({
          where: { id: { in: rows.map((c) => (c.userA === childId ? c.userB : c.userA)) } },
          select: { id: true, nickname: true, status: true },
        }),
        byId = new Map(peers.map((u) => [u.id, u]));
      return rows.map((c) => {
        const userId = c.userA === childId ? c.userB : c.userA,
          u = byId.get(userId);
        return {
          userId,
          displayName: u?.status === 'ACTIVE' ? u.nickname : '已注销用户',
          lastMessageAt: c.lastMessageAt!.toISOString(),
        };
      });
    });
  }
  async moderation(p: Principal, q: ImQueryDto) {
    return this.access.graph.run(
      p,
      async (tx) => {
        if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
        const where: Prisma.ImMessageWhereInput = {
          status:
            q.status && ['PENDING_REVIEW', 'BLOCKED', 'UNCERTAIN'].includes(q.status)
              ? q.status
              : { in: ['PENDING_REVIEW', 'BLOCKED', 'UNCERTAIN'] },
          expiresAt: { gt: new Date() },
        };
        const [rows, total] = await Promise.all([
          tx.imMessage.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip: (q.page - 1) * q.pageSize,
            take: q.pageSize,
          }),
          tx.imMessage.count({ where }),
        ]);
        return pageResult(await Promise.all(rows.map((m) => this.messageView(tx, p, m))), total, q);
      },
      'ecosystem_moderation',
      false,
      'im',
    );
  }
  async review(p: Principal, id: string, input: ImMessageDecisionDto, actor: AuditActor) {
    return this.access.graph.run(
      p,
      async (tx) => {
        if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
        const m = await tx.imMessage.findUnique({ where: { id } });
        if (!m || m.expiresAt <= new Date()) throw new BizException('NOT_FOUND');
        if (m.version !== input.version) throw new BizException('VERSION_CONFLICT');
        if (
          !['PENDING_REVIEW', 'BLOCKED'].includes(m.status) ||
          (m.status === 'BLOCKED' && input.decision === 'APPROVE')
        )
          throw new BizException('FORBIDDEN');
        const row = await tx.imMessage.update({
          where: { id },
          data: {
            status: input.decision === 'APPROVE' ? 'QUEUED' : 'BLOCKED',
            reason: input.decision === 'APPROVE' ? null : 'MODERATION_REJECTED',
            version: { increment: 1 },
          },
        });
        await this.access.graph.log(
          tx,
          p,
          actor,
          'im.message_review',
          'im_messages',
          id,
          { status: m.status },
          { status: row.status },
        );
        return this.messageView(tx, p, row);
      },
      'ecosystem_moderation',
      true,
      'im',
    );
  }
  async accessLogs(p: Principal, q: ImQueryDto) {
    return this.access.run(p, false, async (tx) => {
      if (p.typ !== 'admin') throw new BizException('FORBIDDEN');
      const where = q.channelId ? { channelId: q.channelId } : {};
      const [rows, total] = await Promise.all([
        tx.imAccessLog.findMany({
          where,
          orderBy: { createdAt: 'desc' },
          skip: (q.page - 1) * q.pageSize,
          take: q.pageSize,
        }),
        tx.imAccessLog.count({ where }),
      ]);
      return pageResult(
        rows.map((r) => ({
          id: r.id,
          userId: r.userId,
          channelId: r.channelId,
          ...(r.messageId ? { messageId: r.messageId } : {}),
          action: r.action,
          createdAt: r.createdAt.toISOString(),
        })),
        total,
        q,
      );
    });
  }
  async callback(input: ImCallbackDto, timestamp: string, signature: string) {
    if (!this.providers.im.verifyCallback({ ...input, timestamp, signature }))
      throw new BizException('FORBIDDEN');
    return this.access.graph.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        if (!(await tx.featureFlag.findUnique({ where: { key: 'im' } }))?.enabled)
          return { allowed: false, reason: 'FEATURE_DISABLED' };
        const m = await tx.imMessage.findUnique({ where: { id: input.messageId } });
        if (
          !m ||
          !['QUEUED', 'SENT'].includes(m.status) ||
          m.expiresAt <= new Date() ||
          imPayloadHash(m) !== input.payloadHash
        )
          return { allowed: false, reason: 'MESSAGE_MISMATCH' };
        try {
          await this.access.canSend(tx, m.senderId, m);
          return { allowed: true };
        } catch (e) {
          if (!(e instanceof BizException)) throw e;
          return { allowed: false, reason: e.code };
        }
      },
      { timeout: 30000, isolationLevel: 'ReadCommitted' },
    );
  }
  private async resumeSafety() {
    const db = this.access.graph.db.client;
    const rows = await db.imMessage.findMany({
      where: {
        status: 'PENDING_REVIEW',
        expiresAt: { gt: new Date() },
        safety: { path: '$.pending', equals: true },
      },
      take: 20,
      orderBy: { createdAt: 'asc' },
    });
    for (const m of rows) {
      try {
        await this.access.canSend(db, m.senderId, m);
      } catch (error) {
        if (!(error instanceof BizException)) throw error;
        await db.imMessage.updateMany({
          where: { id: m.id, version: m.version, status: 'PENDING_REVIEW' },
          data: { status: 'BLOCKED', reason: error.code, version: { increment: 1 } },
        });
        continue;
      }
      const result = await this.safety.safety.inspect({
        requestId: m.id,
        text: m.text,
        imageIds: m.fileId && m.kind === 'IMAGE' ? [m.fileId] : [],
        attachments: m.fileId ? [{ fileId: m.fileId, kind: m.kind }] : [],
      });
      if (result.pending) continue;
      // A moderator's intervening decision/recall wins. Dispatch rechecks permissions before delivery.
      await db.imMessage.updateMany({
        where: {
          id: m.id,
          version: m.version,
          status: 'PENDING_REVIEW',
          expiresAt: { gt: new Date() },
        },
        data: {
          safety: result,
          status:
            result.verdict === 'PASS'
              ? 'QUEUED'
              : result.verdict === 'BLOCK'
                ? 'BLOCKED'
                : 'PENDING_REVIEW',
          reason: result.verdict === 'PASS' ? null : 'CONTENT_SAFETY',
          version: { increment: 1 },
        },
      });
    }
  }
  private async finishTencent(id: string, vendorMessageId: string) {
    const recalled = await this.access.graph.db.client.$transaction(async (tx) => {
      await lockConfiguration(tx);
      const m = await tx.imMessage.findUnique({ where: { id } });
      if (
        !m ||
        m.provider !== 'TENCENT_IM' ||
        !['SENDING', 'UNCERTAIN', 'RECALLED'].includes(m.status) ||
        (m.vendorMessageId && m.vendorMessageId !== vendorMessageId)
      )
        return false;
      await tx.imMessage.update({
        where: { id },
        data: {
          vendorMessageId,
          status: m.status === 'RECALLED' ? 'RECALLED' : 'SENT',
          reason: null,
          version: { increment: 1 },
        },
      });
      if (m.status !== 'RECALLED' && m.conversationId)
        await tx.imConversation.update({
          where: { id: m.conversationId },
          data: { lastMessageAt: m.createdAt, version: { increment: 1 } },
        });
      return m.status === 'RECALLED';
    });
    if (recalled) await this.jobs.kick('im.recall', { id });
  }
  async nativeCallback(query: Record<string, unknown>, body: Record<string, unknown>) {
    const provider = this.providers.im;
    if (!(provider instanceof TencentIm)) throw new BizException('NOT_FOUND');
    if (
      !provider.verifyNative(
        String(query.SdkAppid ?? ''),
        String(query.RequestTime ?? ''),
        String(query.Sign ?? ''),
      )
    )
      throw new BizException('FORBIDDEN');
    const command = body.CallbackCommand;
    if (typeof command !== 'string' || command !== query.CallbackCommand)
      throw new BizException('VALIDATION_FAILED');
    // REST send requests alone bypass the before-send callback. SDK sends must use our moderated API.
    if (['C2C.CallbackBeforeSendMsg', 'Group.CallbackBeforeSendMsg'].includes(command))
      return { ActionStatus: 'OK', ErrorCode: 1, ErrorInfo: 'USE_PLATFORM_API' };
    if (
      [
        'Group.CallbackBeforeCreateGroup',
        'Group.CallbackBeforeApplyJoinGroup',
        'Group.CallbackBeforeInviteJoinGroup',
      ].includes(command)
    ) {
      const allowed =
        query.OptPlatform === 'RESTAPI' && body.Operator_Account === this.env.get('IM_ADMIN_ID');
      return {
        ActionStatus: 'OK',
        ErrorCode: allowed ? 0 : 1,
        ErrorInfo: allowed ? '' : 'USE_PLATFORM_API',
      };
    }
    if (['C2C.CallbackAfterSendMsg', 'Group.CallbackAfterSendMsg'].includes(command)) {
      let data: { id?: unknown; hash?: unknown; type?: unknown };
      try {
        data = JSON.parse(String(body.CloudCustomData ?? ''));
      } catch {
        throw new BizException('VALIDATION_FAILED');
      }
      if (
        data.type !== 'xmarching.message' ||
        typeof data.id !== 'string' ||
        !/^[0-9A-HJKMNP-TV-Z]{26}$/.test(data.id)
      )
        throw new BizException('VALIDATION_FAILED');
      const db = this.access.graph.db.client,
        message = await db.imMessage.findUnique({ where: { id: data.id } });
      if (
        !message ||
        data.hash !== (message.deliveryHash ?? imPayloadHash(message)) ||
        body.From_Account !== message.senderId
      )
        throw new BizException('FORBIDDEN');
      if (message.channelId) {
        const c = await db.imChannel.findUnique({ where: { id: message.channelId } });
        if (
          command !== 'Group.CallbackAfterSendMsg' ||
          body.GroupId !== c?.vendorGroupId ||
          !Number.isSafeInteger(body.MsgSeq) ||
          Number(body.MsgSeq) < 1
        )
          throw new BizException('FORBIDDEN');
        await this.finishTencent(message.id, String(body.MsgSeq));
      } else {
        if (
          command !== 'C2C.CallbackAfterSendMsg' ||
          body.To_Account !== message.receiverId ||
          typeof body.MsgKey !== 'string' ||
          !/^[0-9_]{1,100}$/.test(body.MsgKey)
        )
          throw new BizException('FORBIDDEN');
        if (!Number.isInteger(body.SendMsgResult)) throw new BizException('VALIDATION_FAILED');
        if (body.SendMsgResult === 0) await this.finishTencent(message.id, body.MsgKey);
        else
          await db.imMessage.updateMany({
            where: {
              id: message.id,
              provider: 'TENCENT_IM',
              status: { in: ['SENDING', 'UNCERTAIN'] },
            },
            data: {
              status: 'BLOCKED',
              reason: 'VENDOR_DELIVERY_REJECTED',
              version: { increment: 1 },
            },
          });
      }
    }
    return { ActionStatus: 'OK', ErrorCode: 0, ErrorInfo: '' };
  }
  private async dispatchTencent() {
    const db = this.access.graph.db.client;
    // A dead worker may have delivered its last request; only a signed after-send event may recover it.
    await db.imMessage.updateMany({
      where: {
        provider: 'TENCENT_IM',
        status: 'SENDING',
        updatedAt: { lt: new Date(Date.now() - 60000) },
      },
      data: { status: 'UNCERTAIN', reason: 'DELIVERY_RESPONSE_MISSING' },
    });
    const rows = await db.imMessage.findMany({
      where: { status: 'QUEUED', expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'asc' },
      take: 50,
    });
    for (const row of rows) {
      const claimed = await db.$transaction(async (tx) => {
        await lockConfiguration(tx);
        if (!(await tx.featureFlag.findUnique({ where: { key: 'im' } }))?.enabled) return null;
        const m = await tx.imMessage.findUnique({ where: { id: row.id } });
        if (!m || m.status !== 'QUEUED' || m.expiresAt <= new Date()) return null;
        try {
          const target = await this.access.canSend(tx, m.senderId, m);
          await tx.imMessage.update({
            where: { id: m.id },
            data: {
              status: 'SENDING',
              provider: 'TENCENT_IM',
              deliveryHash: imPayloadHash(m),
              version: { increment: 1 },
            },
          });
          return { m, target };
        } catch (error) {
          if (!(error instanceof BizException)) throw error;
          await tx.imMessage.update({
            where: { id: m.id },
            data: { status: 'BLOCKED', reason: error.code, version: { increment: 1 } },
          });
          return null;
        }
      });
      if (!claimed) continue;
      const { m, target } = claimed;
      try {
        const groupId = target.channel ? await this.ensureGroup(target.channel) : undefined;
        // Recheck after provisioning, since it can take network round trips.
        await this.access.canSend(db, m.senderId, m);
        const delivery = await this.providers.im.deliver({
          messageId: m.id,
          senderId: m.senderId,
          ...(m.receiverId ? { receiverId: m.receiverId } : {}),
          ...(groupId ? { groupId } : {}),
          silent: !!m.channelId,
          kind: m.kind,
          text: m.text,
          ...(m.fileId ? { fileId: m.fileId } : {}),
          payloadHash: imPayloadHash(m),
        });
        await this.finishTencent(m.id, delivery.messageId);
      } catch (error) {
        const unknown = error instanceof TencentImError || !(error instanceof BizException);
        await db.imMessage.updateMany({
          where: { id: m.id, status: 'SENDING' },
          data: {
            status: unknown ? 'UNCERTAIN' : 'BLOCKED',
            reason: unknown ? 'DELIVERY_UNCERTAIN' : (error as BizException).code,
            version: { increment: 1 },
          },
        });
      }
    }
    return { processed: rows.length };
  }
  async dispatch() {
    if (
      !(await this.access.graph.db.client.featureFlag.findUnique({ where: { key: 'im' } }))?.enabled
    )
      return { processed: 0 };
    await this.resumeSafety();
    if (this.providers.im instanceof TencentIm) return this.dispatchTencent();
    const rows = await this.access.graph.db.client.imMessage.findMany({
      where: { status: 'QUEUED', expiresAt: { gt: new Date() } },
      orderBy: { createdAt: 'asc' },
      take: 100,
    });
    for (const candidate of rows)
      await this.access.graph.db.client.$transaction(
        async (tx) => {
          await lockConfiguration(tx);
          if (!(await tx.featureFlag.findUnique({ where: { key: 'im' } }))?.enabled) return;
          const m = await tx.imMessage.findUnique({ where: { id: candidate.id } });
          if (!m || m.status !== 'QUEUED' || m.expiresAt <= new Date()) return;
          let target: Awaited<ReturnType<ImAccess['canSend']>>;
          try {
            target = await this.access.canSend(tx, m.senderId, m);
          } catch (e) {
            if (!(e instanceof BizException)) throw e;
            await tx.imMessage.update({
              where: { id: m.id },
              data: { status: 'BLOCKED', reason: e.code, version: { increment: 1 } },
            });
            return;
          }
          const sender = await this.account(tx, m.senderId),
            receiver = m.receiverId ? await this.account(tx, m.receiverId) : null;
          const delivery = await this.providers.im.deliver({
            messageId: m.id,
            senderId: sender.vendorUserId,
            ...(receiver ? { receiverId: receiver.vendorUserId } : {}),
            ...(target.channel ? { groupId: target.channel.vendorGroupId } : {}),
            kind: m.kind,
            text: m.text,
            silent: !!m.channelId,
            ...(m.fileId ? { fileId: m.fileId } : {}),
            payloadHash: imPayloadHash(m),
          });
          await tx.imMessage.update({
            where: { id: m.id },
            data: {
              status: 'SENT',
              vendorMessageId: delivery.messageId,
              provider: delivery.provider,
              version: { increment: 1 },
            },
          });
          if (m.conversationId)
            await tx.imConversation.update({
              where: { id: m.conversationId },
              data: { lastMessageAt: new Date(), version: { increment: 1 } },
            });
        },
        { timeout: 30000, isolationLevel: 'ReadCommitted' },
      );
    return { processed: rows.length };
  }
  async expire() {
    return this.access.graph.db.client.$transaction(
      async (tx) => {
        await lockConfiguration(tx);
        const messages = await tx.imMessage.deleteMany({
          where: { expiresAt: { lte: new Date() } },
        });
        const channels = await tx.imChannel.updateMany({
          where: { status: { in: ['ACTIVE', 'PENDING'] }, expiresAt: { lte: new Date() } },
          data: { status: 'ARCHIVED', version: { increment: 1 } },
        });
        const days = (await this.access.config(tx)).retentionDays;
        const files = await tx.$queryRaw<
          { id: string }[]
        >`SELECT f.id FROM files f WHERE f.purpose='IM_MEDIA' AND f.status='READY' AND f.created_at < ${new Date(Date.now() - days * 86400000)} AND NOT EXISTS (SELECT 1 FROM im_messages m WHERE m.file_id=f.id) ORDER BY f.created_at LIMIT 200`;
        if (files.length)
          await tx.file.updateMany({
            where: { id: { in: files.map((f) => f.id) } },
            data: { status: 'DELETED' },
          });
        await tx.imAccessLog.deleteMany({
          where: { createdAt: { lt: new Date(Date.now() - days * 86400000) } },
        });
        return { messages: messages.count, channels: channels.count };
      },
      { timeout: 30000, isolationLevel: 'ReadCommitted' },
    );
  }
}
