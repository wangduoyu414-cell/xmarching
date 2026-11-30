import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { createHash, timingSafeEqual } from 'node:crypto';
import { ulid } from 'ulid';
import { Env } from '../../config/env';
import { Db } from '../../infra/prisma';
import { Jobs } from '../../jobs/jobs';
import { WechatNotify, WechatNotifyError } from '../../infra/wechat-notify';
import { decryptWechat, wechatXml } from '../../infra/wechat-crypto';
import { sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { PaginationDto, pageResult } from '../../common/pagination';
import { Prisma } from '../../generated/prisma/client';
import { EcosystemPolicies } from '../ecosystem/policies';
import { inQuietHours, shanghaiClock } from '../ecosystem/ops-digests';
import { wechatFields } from './wechat-rules';

@Injectable()
export class WechatNotifications implements OnApplicationBootstrap {
  constructor(
    private readonly db: Db,
    private readonly env: Env,
    private readonly jobs: Jobs,
    private readonly provider: WechatNotify,
    private readonly policies: EcosystemPolicies,
  ) {
    jobs.register('wechat.notifications', () => this.tick());
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true')
      await this.jobs.schedule('wechat.notifications', 60000);
  }
  private get appId() {
    return this.env.get('OAUTH_WECHAT_MP_CLIENT_ID');
  }
  private enabled() {
    if (this.env.get('WECHAT_NOTIFY_MODE') !== 'LIVE') throw new BizException('NOT_FOUND');
  }
  verify(query: Record<string, unknown>) {
    this.enabled();
    const timestamp = String(query.timestamp ?? ''),
      nonce = String(query.nonce ?? ''),
      signature = String(query.signature ?? ''),
      echo = String(query.echostr ?? '');
    if (
      !/^\d{10}$/.test(timestamp) ||
      Math.abs(Date.now() / 1000 - Number(timestamp)) > 300 ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(nonce) ||
      !/^[a-f0-9]{40}$/.test(signature) ||
      !/^[A-Za-z0-9_-]{1,1024}$/.test(echo)
    )
      throw new BizException('FORBIDDEN');
    const digest = createHash('sha1')
      .update([this.env.get('WECHAT_NOTIFY_TOKEN'), timestamp, nonce].sort().join(''))
      .digest();
    if (!timingSafeEqual(digest, Buffer.from(signature, 'hex')))
      throw new BizException('FORBIDDEN');
    return echo;
  }
  async callback(query: Record<string, unknown>, xml: string) {
    this.enabled();
    const outer = wechatXml(xml);
    if (typeof outer.Encrypt !== 'string') throw new BizException('FORBIDDEN');
    const body = wechatXml(
      decryptWechat({
        encrypted: outer.Encrypt,
        token: this.env.get('WECHAT_NOTIFY_TOKEN'),
        aesKey: this.env.get('WECHAT_NOTIFY_AES_KEY'),
        receiver: this.appId,
        timestamp: String(query.timestamp ?? ''),
        nonce: String(query.nonce ?? ''),
        signature: String(query.msg_signature ?? ''),
      }),
    );
    if (body.ToUserName !== this.env.get('WECHAT_NOTIFY_ACCOUNT'))
      throw new BizException('FORBIDDEN');
    if (body.MsgType !== 'event') return;
    const event = String(body.Event ?? ''),
      openId = String(body.FromUserName ?? ''),
      at = Number(body.CreateTime);
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(openId) || !Number.isSafeInteger(at))
      throw new BizException('FORBIDDEN');
    // Old delivery retries cannot resurrect permissions after receipt records have expired.
    if (at * 1000 < Date.now() - 86400000 || at * 1000 > Date.now() + 300000) return;
    const hash = sha256(this.appId + ':' + openId),
      created = new Date(at * 1000);
    const groups: Record<string, string> = {
      subscribe_msg_popup_event: 'SubscribeMsgPopupEvent',
      subscribe_msg_change_event: 'SubscribeMsgChangeEvent',
      subscribe_msg_sent_event: 'SubscribeMsgSentEvent',
    };
    const container = body[groups[event]] as { List?: unknown } | undefined;
    const list =
      event === 'unsubscribe'
        ? [{ TemplateId: '*', SubscribeStatusString: 'reject' }]
        : container?.List
          ? Array.isArray(container.List)
            ? container.List
            : [container.List]
          : [];
    if (list.length > 10) throw new BizException('VALIDATION_FAILED');
    for (const raw of list) {
      if (!raw || typeof raw !== 'object') continue;
      const item = raw as Record<string, unknown>,
        templateId = String(item.TemplateId ?? ''),
        result = String(item.SubscribeStatusString ?? item.ErrorCode ?? ''),
        vendorMessageId = item.MsgID === undefined ? null : String(item.MsgID);
      if (
        !/^[A-Za-z0-9_*-]{1,64}$/.test(templateId) ||
        !/^(accept|reject|-?\d{1,10})$/.test(result) ||
        (vendorMessageId !== null && !/^\d{1,64}$/.test(vendorMessageId))
      )
        continue;
      if (event === 'subscribe_msg_change_event' && result !== 'reject') continue;
      const id = sha256(
        JSON.stringify([this.appId, hash, templateId, event, at, result, vendorMessageId]),
      );
      await this.db.client.$transaction(async (tx) => {
        const fresh = await tx.wechatNoticeEvent.createMany({
          data: [
            { id, appId: this.appId, openIdHash: hash, templateId, event, vendorMessageId, result },
          ],
          skipDuplicates: true,
        });
        if (!fresh.count || event === 'subscribe_msg_sent_event') return;
        const subId = sha256(this.appId + ':' + hash + ':' + templateId);
        await tx.wechatSubscription.upsert({
          where: { id: subId },
          update: {},
          create: {
            id: subId,
            appId: this.appId,
            openIdHash: hash,
            templateId,
            grantedAt: new Date(0),
          },
        });
        await tx.$queryRaw`SELECT id FROM wechat_subscriptions WHERE id=${subId} FOR UPDATE`;
        const old = await tx.wechatSubscription.findUniqueOrThrow({ where: { id: subId } });
        if (result === 'reject') {
          await tx.wechatSubscription.updateMany({
            where: {
              appId: this.appId,
              openIdHash: hash,
              ...(templateId === '*' ? {} : { templateId }),
              grantedAt: { lte: created },
              OR: [{ revokedAt: null }, { revokedAt: { lte: created } }],
            },
            data: { credits: 0, revokedAt: created },
          });
        } else if (event === 'subscribe_msg_popup_event') {
          const global = await tx.wechatSubscription.findUnique({
            where: { id: sha256(this.appId + ':' + hash + ':*') },
          });
          if (
            created >= old.grantedAt &&
            (!old.revokedAt || created > old.revokedAt) &&
            (!global?.revokedAt || created > global.revokedAt)
          )
            await tx.wechatSubscription.update({
              where: { id: subId },
              data: { credits: 1, grantedAt: created },
            });
        }
      });
    }
  }
  async subscriptions(userId: string) {
    if (this.env.get('WECHAT_NOTIFY_MODE') !== 'LIVE') return [];
    const identities = await this.db.client.userIdentity.findMany({
      where: { userId, provider: 'WECHAT_MP', verifiedAppId: this.appId },
    });
    const templates = await this.db.client.notificationTemplate.findMany({
      where: { channel: 'WECHAT_SUBSCRIBE', enabled: true },
      orderBy: [{ key: 'asc' }, { locale: 'asc' }],
    });
    const grants = await this.db.client.wechatSubscription.findMany({
      where: {
        appId: this.appId,
        openIdHash: { in: identities.map((i) => sha256(this.appId + ':' + i.openId)) },
      },
    });
    const user = await this.db.client.user.findUnique({ where: { id: userId } });
    const preferred = [...new Set(templates.map((t) => t.key))].map((key) => {
      const choices = templates.filter((t) => t.key === key);
      return (
        choices.find((t) => t.locale === user?.locale) ??
        choices.find((t) => t.locale === 'zh-CN') ??
        choices[0]
      );
    });
    return preferred.map((t) => ({
      key: t.key,
      templateId: t.providerTemplateCode!,
      requiresWechatLogin: !identities.length,
      remaining: grants.some((g) => g.templateId === t.providerTemplateCode && g.credits > 0)
        ? 1
        : 0,
    }));
  }
  async tick(now = new Date()) {
    const db = this.db.client;
    await db.wechatNotice.deleteMany({
      where: { createdAt: { lt: new Date(+now - 90 * 86400000) } },
    });
    await db.wechatNoticeEvent.deleteMany({
      where: { createdAt: { lt: new Date(+now - 90 * 86400000) } },
    });
    await db.wechatNotice.updateMany({
      where: { status: 'SENDING', updatedAt: { lt: new Date(+now - 60000) } },
      data: { status: 'UNCERTAIN', errorCode: 'RESPONSE_MISSING' },
    });
    if (this.env.get('WECHAT_NOTIFY_MODE') !== 'LIVE') return;
    const templates = await db.notificationTemplate.findMany({
      where: { channel: 'WECHAT_SUBSCRIBE', enabled: true },
      orderBy: [{ key: 'asc' }, { locale: 'asc' }],
    });
    if (!templates.length) return;
    const ids = await db.$queryRaw<{ id: string }[]>(Prisma.sql`
      SELECT n.id FROM notifications n WHERE n.created_at >= ${new Date(+now - 86400000)}
      AND n.\`key\` IN (${Prisma.join([...new Set(templates.map((t) => t.key))])})
      AND NOT EXISTS (SELECT 1 FROM wechat_notices w WHERE w.notification_id=n.id AND w.app_id=${this.appId})
      ORDER BY n.created_at ASC, n.id ASC LIMIT 100`);
    for (const { id } of ids) {
      const n = await db.notification.findUnique({ where: { id } });
      if (!n) continue;
      const user = await db.user.findUnique({ where: { id: n.userId } });
      const choices = templates.filter((t) => t.key === n.key),
        t =
          choices.find((t) => t.locale === user?.locale) ??
          choices.find((t) => t.locale === 'zh-CN') ??
          choices[0];
      await db.wechatNotice.createMany({
        data: [
          {
            id: ulid(),
            appId: this.appId,
            notificationId: id,
            templateId: t.id,
            userId: n.userId,
            notBefore: now,
            status: n.createdAt >= t.createdAt ? 'QUEUED' : 'SKIPPED',
            ...(n.createdAt < t.createdAt ? { errorCode: 'HISTORICAL_NOTIFICATION' } : {}),
          },
        ],
        skipDuplicates: true,
      });
    }
    const pending = await db.wechatNotice.findMany({
      where: { appId: this.appId, status: 'QUEUED', notBefore: { lte: now } },
      orderBy: [{ notBefore: 'asc' }, { id: 'asc' }],
      take: 50,
    });
    const accessToken = pending.length ? await this.provider.accessToken() : undefined;
    for (const row of pending) {
      const prepared = await db.$transaction(
        async (tx) => {
          await tx.$queryRaw`SELECT id FROM wechat_notices WHERE id=${row.id} FOR UPDATE`;
          if (
            (await tx.wechatNotice.findUniqueOrThrow({ where: { id: row.id } })).status !== 'QUEUED'
          )
            return;
          const n = await tx.notification.findUnique({ where: { id: row.notificationId } }),
            t = await tx.notificationTemplate.findUnique({ where: { id: row.templateId } }),
            user = await tx.user.findFirst({ where: { id: row.userId, status: 'ACTIVE' } });
          const skip = async (reason: string) => {
            await tx.wechatNotice.update({
              where: { id: row.id },
              data: { status: 'SKIPPED', errorCode: reason },
            });
          };
          if (
            !n ||
            !t?.enabled ||
            t.channel !== 'WECHAT_SUBSCRIBE' ||
            t.key !== n.key ||
            !user ||
            +n.createdAt < +now - 86400000
          )
            return skip('NO_LONGER_ELIGIBLE');
          const quiet = (await this.policies.forDomain(tx, 'notify.quietHours', user.id)).value,
            minute = shanghaiClock(now).minute;
          if (
            quiet.windows?.some((w) => minute >= w.startMinute && minute < w.endMinute) ||
            (quiet.start && quiet.end && inQuietHours(minute, quiet.start, quiet.end))
          ) {
            await tx.wechatNotice.update({
              where: { id: row.id },
              data: { notBefore: new Date(+now + 15 * 60000) },
            });
            return;
          }
          const identity = await tx.userIdentity.findFirst({
            where: { userId: user.id, provider: 'WECHAT_MP', verifiedAppId: this.appId },
            orderBy: { id: 'asc' },
          });
          if (!identity) return skip('WECHAT_IDENTITY_REQUIRED');
          const hash = sha256(this.appId + ':' + identity.openId),
            templateId = t.providerTemplateCode!;
          const used = await tx.wechatSubscription.updateMany({
            where: {
              id: sha256(this.appId + ':' + hash + ':' + templateId),
              credits: { gt: 0 },
            },
            data: { credits: 0 },
          });
          if (!used.count) return skip('SUBSCRIPTION_REQUIRED');
          const data = wechatFields(t.body, n.createdAt);
          await tx.wechatNotice.update({ where: { id: row.id }, data: { status: 'SENDING' } });
          // Fixed, authenticated inbox entry avoids forwarding private content or obsolete resource links.
          const origin = this.env.get('WEB_ORIGIN');
          return {
            touser: identity.openId,
            template_id: templateId,
            client_msg_id: row.id,
            data,
            ...(/^https:\/\//.test(origin)
              ? { page: new URL('/learn/me', origin).toString() }
              : {}),
          };
        },
        { isolationLevel: 'ReadCommitted', timeout: 30000 },
      );
      if (!prepared) continue;
      try {
        await this.provider.send(prepared, accessToken!);
        await db.wechatNotice.updateMany({
          where: { id: row.id, status: { in: ['SENDING', 'UNCERTAIN'] } },
          data: { status: 'ACCEPTED' },
        });
      } catch (error) {
        await db.wechatNotice.update({
          where: { id: row.id },
          data: {
            status:
              error instanceof WechatNotifyError && error.code !== 'UNCERTAIN'
                ? 'FAILED'
                : 'UNCERTAIN',
            errorCode: error instanceof WechatNotifyError ? String(error.code) : 'RESPONSE_MISSING',
          },
        });
      }
    }
  }
  async list(q: PaginationDto) {
    const [items, count] = await Promise.all([
      this.db.client.wechatNotice.findMany({
        orderBy: { createdAt: 'desc' },
        take: q.pageSize,
        skip: (q.page - 1) * q.pageSize,
      }),
      this.db.client.wechatNotice.count(),
    ]);
    return pageResult(items, count, q);
  }
  async events(q: PaginationDto) {
    const [items, count] = await Promise.all([
      this.db.client.wechatNoticeEvent.findMany({
        where: { event: 'subscribe_msg_sent_event' },
        orderBy: { createdAt: 'desc' },
        take: q.pageSize,
        skip: (q.page - 1) * q.pageSize,
        select: {
          id: true,
          appId: true,
          templateId: true,
          vendorMessageId: true,
          result: true,
          createdAt: true,
        },
      }),
      this.db.client.wechatNoticeEvent.count({ where: { event: 'subscribe_msg_sent_event' } }),
    ]);
    return pageResult(items, count, q);
  }
}
