import { createHash, randomInt, timingSafeEqual } from 'node:crypto';
import { createRequire } from 'node:module';
import { Env } from '../config/env';
import { BizException } from '../common/errors/biz.exception';
import type { ImProvider } from './im-provider';
const { Api } = createRequire(__filename)('tls-sig-api-v2/TLSSigAPIv2.js') as {
  Api: new (id: number, key: string) => { genUserSig(user: string, ttl: number): string };
};
export class TencentImError extends BizException {
  constructor(readonly vendorCode: number | 'UNCERTAIN') {
    super('UPSTREAM_UNAVAILABLE', 503, { provider: 'TENCENT_IM', reason: String(vendorCode) });
  }
}
export class TencentIm implements ImProvider {
  readonly provider = 'TENCENT_IM' as const;
  private readonly signer: InstanceType<typeof Api>;
  constructor(
    private readonly env: Env,
    private readonly send: typeof fetch = fetch,
  ) {
    this.signer = new Api(Number(env.get('IM_SDK_APP_ID')), env.get('IM_USER_SIG_KEY'));
  }
  async api(path: string, input: Record<string, unknown>) {
    if (!/^[a-z_]+\/[a-z_]+$/.test(path)) throw new TencentImError('UNCERTAIN');
    const url = new URL('https://console.tim.qq.com/v4/' + path);
    url.search = new URLSearchParams({
      sdkappid: this.env.get('IM_SDK_APP_ID'),
      identifier: this.env.get('IM_ADMIN_ID'),
      usersig: this.signer.genUserSig(this.env.get('IM_ADMIN_ID'), 300),
      random: String(randomInt(0, 0x100000000)),
      contenttype: 'json',
    }).toString();
    try {
      const response = await this.send(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new TencentImError('UNCERTAIN');
      }
      const reader = response.body.getReader(),
        chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > 262144) throw new TencentImError('UNCERTAIN');
          chunks.push(value);
        }
      } finally {
        await reader.cancel();
      }
      const result = JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>;
      if (!result || !Number.isInteger(result.ErrorCode)) throw new TencentImError('UNCERTAIN');
      if (result.ErrorCode !== 0) throw new TencentImError(result.ErrorCode as number);
      if (result.ActionStatus !== 'OK' || result.MsgDropReason)
        throw new TencentImError('UNCERTAIN');
      return result;
    } catch (error) {
      if (error instanceof TencentImError) throw error;
      throw new TencentImError('UNCERTAIN');
    }
  }
  async importUser(userId: string) {
    await this.api('im_open_login_svc/account_import', { UserID: userId });
  }
  async credentials(userId: string) {
    if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(userId)) throw new BizException('VALIDATION_FAILED');
    await this.importUser(userId);
    return {
      provider: this.provider,
      sdkAppId: this.env.get('IM_SDK_APP_ID'),
      userId,
      userSig: this.signer.genUserSig(userId, 300),
      expiresAt: new Date((Math.floor(Date.now() / 1000) + 300) * 1000).toISOString(),
    };
  }
  async group(spaceId: string) {
    const groupId = 'xm_' + spaceId;
    try {
      await this.api('group_open_http_svc/create_group', {
        GroupId: groupId,
        Type: 'Public',
        Name: groupId,
        ApplyJoinOption: 'DisableApply',
        InviteJoinOption: 'DisableInvite',
      });
    } catch (error) {
      if (!(error instanceof TencentImError) || error.vendorCode !== 10025) throw error;
    }
    return groupId;
  }
  async addMember(groupId: string, userId: string) {
    await this.importUser(userId);
    const result = await this.api('group_open_http_svc/add_group_member', {
      GroupId: groupId,
      Silence: 1,
      MemberList: [{ Member_Account: userId }],
    });
    const members = result.MemberList as { Member_Account?: string; Result?: number }[] | undefined;
    if (!members?.some((m) => m.Member_Account === userId && [1, 2].includes(m.Result ?? -1)))
      throw new TencentImError('UNCERTAIN');
  }
  async members(groupId: string, offset: number) {
    const result = await this.api('group_open_http_svc/get_group_member_info', {
      GroupId: groupId,
      Limit: 100,
      Offset: offset,
    });
    const members = result.MemberList as { Member_Account?: unknown }[] | undefined;
    if (
      !Array.isArray(members) ||
      members.length > 100 ||
      members.some((m) => typeof m.Member_Account !== 'string')
    )
      throw new TencentImError('UNCERTAIN');
    return members.map((m) => m.Member_Account as string);
  }
  async removeMembers(groupId: string, users: string[]) {
    if (users.length)
      await this.api('group_open_http_svc/delete_group_member', {
        GroupId: groupId,
        Silence: 1,
        MemberToDel_Account: users,
      });
  }
  async deliver(input: Parameters<ImProvider['deliver']>[0]) {
    await this.importUser(input.senderId);
    if (input.receiverId) await this.importUser(input.receiverId);
    // The vendor carries an opaque invalidation notice. Authorized API reads remain the source of text/media.
    const notice = JSON.stringify({
      type: 'xmarching.message',
      id: input.messageId,
      hash: input.payloadHash,
    });
    const base = {
      From_Account: input.senderId,
      MsgBody: [{ MsgType: 'TIMCustomElem', MsgContent: { Data: notice } }],
      CloudCustomData: notice,
      OfflinePushInfo: { PushFlag: 1 },
      ForbidCallbackControl: ['ForbidBeforeSendMsgCallback'],
    };
    const random = createHash('sha256').update(input.messageId).digest().readUInt32BE(0);
    const result = input.groupId
      ? await this.api('group_open_http_svc/send_group_msg', {
          ...base,
          GroupId: input.groupId,
          Random: random,
          SendMsgControl: ['NoUnread'],
        })
      : await this.api('openim/sendmsg', {
          ...base,
          To_Account: input.receiverId,
          MsgRandom: random,
          SyncOtherMachine: 1,
        });
    const messageId = input.groupId ? result.MsgSeq : result.MsgKey;
    if (
      input.groupId
        ? !Number.isSafeInteger(messageId) || Number(messageId) < 1
        : typeof messageId !== 'string' || !/^[0-9_]{1,100}$/.test(messageId)
    )
      throw new TencentImError('UNCERTAIN');
    return { provider: this.provider, messageId: String(messageId) };
  }
  async recall(
    messageId: string,
    target?: { senderId: string; receiverId?: string; groupId?: string },
  ) {
    if (!target) throw new TencentImError('UNCERTAIN');
    if (target.groupId) {
      const result = await this.api('group_open_http_svc/group_msg_recall', {
        GroupId: target.groupId,
        MsgSeqList: [{ MsgSeq: Number(messageId) }],
      });
      const results = result.RecallRetList as { MsgSeq?: number; RetCode?: number }[] | undefined;
      const outcome = results?.find((r) => r.MsgSeq === Number(messageId));
      // A previously withdrawn/expired message may no longer exist in roaming history.
      if (!outcome || ![0, 10030].includes(outcome.RetCode ?? -1))
        throw new TencentImError(outcome?.RetCode ?? 'UNCERTAIN');
    } else {
      try {
        await this.api('openim/admin_msgwithdraw', {
          From_Account: target.senderId,
          To_Account: target.receiverId,
          MsgKey: messageId,
        });
      } catch (error) {
        if (
          !(error instanceof TencentImError) ||
          ![20022, 20023].includes(Number(error.vendorCode))
        )
          throw error;
      }
    }
  }
  verifyNative(appId: string, requestTime: string, sign: string) {
    if (
      appId !== this.env.get('IM_SDK_APP_ID') ||
      !/^\d{10}$/.test(requestTime) ||
      !/^[a-f0-9]{64}$/.test(sign) ||
      Math.abs(Date.now() / 1000 - Number(requestTime)) > 60
    )
      return false;
    return timingSafeEqual(
      createHash('sha256')
        .update(this.env.get('IM_CALLBACK_TOKEN') + requestTime)
        .digest(),
      Buffer.from(sign, 'hex'),
    );
  }
  verifyCallback() {
    return false;
  }
  async protectedPreview(): ReturnType<ImProvider['protectedPreview']> {
    throw new BizException('UPSTREAM_UNAVAILABLE', 503, { reason: 'PROTECTED_PREVIEW_NOT_READY' });
  }
}
