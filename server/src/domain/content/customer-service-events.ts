import { Injectable, OnApplicationBootstrap } from '@nestjs/common';
import { ulid } from 'ulid';
import { Env } from '../../config/env';
import { Db } from '../../infra/prisma';
import { RedisStore } from '../../infra/redis';
import { Jobs } from '../../jobs/jobs';
import { WecomKf, WecomError } from '../../infra/wecom-kf';
import { decryptWechat, wechatXml } from '../../infra/wechat-crypto';
import { encrypt, decrypt, token, sha256 } from '../../common/crypto';
import { BizException } from '../../common/errors/biz.exception';
import { PaginationDto, pageResult } from '../../common/pagination';
import { CustomerServices } from './customer-services';
@Injectable()
export class CustomerServiceEvents implements OnApplicationBootstrap {
  constructor(
    private readonly env: Env,
    private readonly db: Db,
    private readonly redis: RedisStore,
    private readonly jobs: Jobs,
    private readonly provider: WecomKf,
    private readonly services: CustomerServices,
  ) {
    jobs.register('wecom.sync', (data) => this.sync((data as { kfId?: string }).kfId));
  }
  async onApplicationBootstrap() {
    if (process.env.OPENAPI_EXPORT !== 'true') await this.jobs.schedule('wecom.sync', 60000);
  }
  decode(query: Record<string, unknown>, encrypted: string) {
    if (this.env.get('WECOM_CS_MODE') !== 'LIVE') throw new BizException('NOT_FOUND');
    return decryptWechat({
      encrypted,
      token: this.env.get('WECOM_CALLBACK_TOKEN'),
      aesKey: this.env.get('WECOM_CALLBACK_AES_KEY'),
      receiver: this.env.get('WECOM_CORP_ID'),
      timestamp: String(query.timestamp ?? ''),
      nonce: String(query.nonce ?? ''),
      signature: String(query.msg_signature ?? ''),
    });
  }
  private mapping(): Record<string, string> {
    return JSON.parse(this.env.get('WECOM_KF_SERVICES') || '{}');
  }
  async callback(query: Record<string, unknown>, xml: string) {
    const outer = wechatXml(xml);
    if (typeof outer.Encrypt !== 'string') throw new BizException('FORBIDDEN');
    const body = wechatXml(this.decode(query, outer.Encrypt));
    if (body.ToUserName !== this.env.get('WECOM_CORP_ID')) throw new BizException('FORBIDDEN');
    if (body.MsgType !== 'event' || body.Event !== 'kf_msg_or_event') return;
    const kfId = String(body.OpenKfId ?? ''),
      value = String(body.Token ?? '');
    if (!this.mapping()[kfId] || !/^[\x21-\x7e]{1,128}$/.test(value))
      throw new BizException('FORBIDDEN');
    const data = {
      tokenCipher: encrypt(value, this.env),
      tokenExpiresAt: new Date(Date.now() + 540000),
    };
    await this.db.client.customerServiceCursor.upsert({
      where: { kfId },
      create: { kfId, ...data },
      update: data,
    });
    await this.jobs.kick('wecom.sync', { kfId });
  }
  async sync(only?: string) {
    const db = this.db.client;
    await db.customerServiceEvent.deleteMany({ where: { expiresAt: { lte: new Date() } } });
    await db.customerServiceCursor.updateMany({
      where: { tokenExpiresAt: { lte: new Date() }, tokenCipher: { not: null } },
      data: { tokenCipher: null },
    });
    if (this.env.get('WECOM_CS_MODE') !== 'LIVE') return;
    const mapping = this.mapping();
    await db.customerServiceEvent.updateMany({
      where: { status: 'SENDING', createdAt: { lt: new Date(Date.now() - 60000) } },
      data: { status: 'UNCERTAIN', errorCode: 'RESPONSE_MISSING' },
    });
    const states = await db.customerServiceCursor.findMany({
      where: { kfId: { in: only ? [only].filter((k) => mapping[k]) : Object.keys(mapping) } },
    });
    for (const state of states) {
      const lock = 'wecom:sync:' + sha256(this.env.get('WECOM_CORP_ID') + state.kfId),
        owner = token();
      if (!(await this.redis.client.set(lock, owner, 'EX', 180, 'NX'))) continue;
      try {
        let cursor = state.cursor;
        for (let page = 0; page < 3; page++) {
          const response = await this.provider.request('kf/sync_msg', {
            ...(cursor ? { cursor } : {}),
            ...(state.tokenCipher && state.tokenExpiresAt && state.tokenExpiresAt > new Date()
              ? { token: decrypt(state.tokenCipher, this.env) }
              : {}),
            open_kfid: state.kfId,
            limit: 50,
            voice_format: 0,
          });
          if (
            !Array.isArray(response.msg_list) ||
            response.msg_list.length > 50 ||
            typeof response.next_cursor !== 'string' ||
            response.next_cursor.length > 64 ||
            ![0, 1].includes(response.has_more as number)
          )
            throw new WecomError('UNCERTAIN');
          for (const item of response.msg_list)
            await this.receive(mapping[state.kfId], state.kfId, item);
          if ((await this.redis.client.get(lock)) !== owner) throw new WecomError('UNCERTAIN');
          await db.customerServiceCursor.update({
            where: { kfId: state.kfId },
            data: { cursor: response.next_cursor },
          });
          if (!response.has_more) break;
          if (cursor === response.next_cursor) throw new WecomError('UNCERTAIN');
          cursor = response.next_cursor;
        }
      } finally {
        await this.redis.client.eval(
          "if redis.call('get',KEYS[1])==ARGV[1] then return redis.call('del',KEYS[1]) end return 0",
          1,
          lock,
          owner,
        );
      }
    }
  }
  private async receive(serviceId: string, kfId: string, raw: unknown) {
    if (!raw || typeof raw !== 'object') return;
    const item = raw as Record<string, unknown>,
      event = item.event as Record<string, unknown> | undefined;
    if (item.msgtype !== 'event' || !event) return;
    if (event.event_type === 'msg_send_fail' && typeof event.fail_msgid === 'string') {
      await this.db.client.customerServiceEvent.updateMany({
        where: { id: event.fail_msgid, kfId },
        data: { status: 'FAILED', errorCode: 'VENDOR_REJECTED' },
      });
      return;
    }
    if (
      event.event_type !== 'enter_session' ||
      event.open_kfid !== kfId ||
      typeof item.msgid !== 'string' ||
      !item.msgid ||
      item.msgid.length > 128 ||
      typeof event.external_userid !== 'string' ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(event.external_userid) ||
      typeof event.scene_param !== 'string' ||
      !Number.isInteger(item.send_time)
    )
      return;
    const db = this.db.client;
    if (await db.customerServiceEvent.count({ where: { vendorEventId: item.msgid } })) return;
    let context: Awaited<ReturnType<CustomerServices['context']>>;
    try {
      context = await this.services.context(serviceId, event.scene_param);
    } catch (error) {
      if (error instanceof BizException || error instanceof URIError) return;
      throw error;
    }
    const code = event.welcome_code,
      fresh =
        typeof code === 'string' &&
        /^[\x21-\x7e]{1,128}$/.test(code) &&
        Date.now() / 1000 - Number(item.send_time) < 15 &&
        Number(item.send_time) <= Date.now() / 1000 + 5;
    const row = await db.customerServiceEvent.create({
      data: {
        id: ulid(),
        vendorEventId: item.msgid,
        serviceId,
        kfId,
        customerCipher: encrypt(event.external_userid, this.env),
        ...context,
        status: fresh ? 'SENDING' : 'CONTEXT_ONLY',
        expiresAt: new Date(Date.now() + 30 * 86400000),
      },
    });
    if (!fresh) return;
    try {
      const reply = await this.provider.request('kf/send_msg_on_event', {
        code,
        msgid: row.id,
        msgtype: 'text',
        text: {
          content: `咨询来源：${context.scene}${context.targetId ? '，编号：' + context.targetId : ''}。客服将参考此信息答复。`,
        },
      });
      if (reply.msgid !== row.id) throw new WecomError('UNCERTAIN');
      await db.customerServiceEvent.update({ where: { id: row.id }, data: { status: 'SENT' } });
    } catch (error) {
      await db.customerServiceEvent.update({
        where: { id: row.id },
        data: {
          status:
            error instanceof WecomError && error.vendorCode !== 'UNCERTAIN'
              ? 'FAILED'
              : 'UNCERTAIN',
          errorCode: error instanceof WecomError ? String(error.vendorCode) : 'RESPONSE_MISSING',
        },
      });
    }
  }
  async list(q: PaginationDto) {
    const where = { expiresAt: { gt: new Date() } };
    const [rows, count] = await Promise.all([
      this.db.client.customerServiceEvent.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
      }),
      this.db.client.customerServiceEvent.count({ where }),
    ]);
    return pageResult(
      rows.map((r) => ({
        id: r.id,
        serviceId: r.serviceId,
        kfId: r.kfId,
        customerId: decrypt(r.customerCipher, this.env),
        scene: r.scene,
        ...(r.targetId ? { targetId: r.targetId } : {}),
        lang: r.lang,
        status: r.status,
        ...(r.errorCode ? { errorCode: r.errorCode } : {}),
        createdAt: r.createdAt.toISOString(),
      })),
      count,
      q,
    );
  }
}
