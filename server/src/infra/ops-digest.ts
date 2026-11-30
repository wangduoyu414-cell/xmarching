import { Injectable } from '@nestjs/common';
import { Env } from '../config/env';
import { Db } from './prisma';
import { Providers } from './providers';
import { DeliveryError } from './delivery-error';
import { BizException } from '../common/errors/biz.exception';
import type { OpsDigestProvider } from '../domain/ecosystem/ops-digests';

@Injectable()
export class OpsDigestAdapter implements OpsDigestProvider {
  constructor(
    private readonly env: Env,
    private readonly db: Db,
    private readonly providers: Providers,
  ) {}
  get enabled() {
    return this.env.get('OPS_DIGEST_MODE') !== 'OFF';
  }
  validateSettings(input: { enabled: boolean; channels: string[]; recipientAdminIds: string[] }) {
    if (!input.enabled || this.env.get('OPS_DIGEST_MODE') !== 'LIVE') return;
    if (input.channels[0] === 'EMAIL' && this.env.get('EMAIL_PROVIDER') !== 'SMTP')
      throw new BizException('VALIDATION_FAILED', 400, { reason: 'DIGEST_SMTP_REQUIRED' });
    if (
      input.channels[0] === 'WECOM' &&
      (!this.env.get('OPS_DIGEST_WECOM_WEBHOOK') || input.recipientAdminIds.length !== 1)
    )
      throw new BizException('VALIDATION_FAILED', 400, {
        reason: 'DIGEST_WECOM_ONE_OWNER_REQUIRED',
      });
  }
  async send(input: Parameters<OpsDigestProvider['send']>[0]) {
    const mode = this.env.get('OPS_DIGEST_MODE');
    if (mode === 'MOCK')
      return { provider: 'MOCK', messageId: 'mock-ops-' + input.idempotencyKey, simulated: true };
    if (mode !== 'LIVE') throw new DeliveryError('DIGEST_DISABLED');
    this.validateSettings({
      enabled: true,
      channels: [input.channel],
      recipientAdminIds: [input.recipientAdminId],
    });
    const names: Record<string, string> = {
      VERIFICATION: '认证',
      CLAIM: '认领',
      SCHOOL: '学校',
      MODERATION: '审核',
      ORG: '机构',
      DEAL: '对接',
      INQUIRY: '问询',
      CONTENT: '内容',
      SYSTEM: '系统',
    };
    const text =
      `${input.day} 运营摘要\n待办 ${input.summary.open} 项，超时 ${input.summary.overdue} 项。\n` +
      input.summary.sources
        .map((s) => `${names[s.source] ?? '其他'}：${s.open} 项（超时 ${s.overdue}）`)
        .join('\n') +
      `\n后台：${this.env.get('ADMIN_ORIGIN')}/ecosystem/operations\n记录：${input.idempotencyKey}`;
    if (input.channel === 'EMAIL') {
      const admin = await this.db.client.admin.findFirst({
        where: { id: input.recipientAdminId, status: 'ACTIVE', deletedAt: null },
        select: { email: true },
      });
      if (!admin?.email || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(admin.email))
        throw new DeliveryError('DIGEST_EMAIL_MISSING');
      const receipt = await this.providers.email.send({
        to: admin.email,
        subject: `${input.day} 运营摘要`,
        text,
        html:
          '<pre>' +
          text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;') +
          '</pre>',
        messageId: `<ops-${input.idempotencyKey}@${new URL(this.env.get('ADMIN_ORIGIN')).hostname}>`,
      });
      return { provider: 'SMTP', messageId: receipt.messageId, simulated: false };
    }
    if (Buffer.byteLength(text) > 2048) throw new DeliveryError('DIGEST_TOO_LARGE');
    try {
      const response = await fetch(this.env.get('OPS_DIGEST_WECOM_WEBHOOK'), {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(10000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ msgtype: 'text', text: { content: text } }),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new DeliveryError('DELIVERY_UNCERTAIN');
      }
      if (!response.body) throw new DeliveryError('DELIVERY_UNCERTAIN');
      const reader = response.body.getReader(),
        chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > 8192) throw new DeliveryError('DELIVERY_UNCERTAIN');
          chunks.push(value);
        }
      } finally {
        await reader.cancel();
      }
      const result: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (
        !result ||
        typeof result !== 'object' ||
        !('errcode' in result) ||
        typeof result.errcode !== 'number'
      )
        throw new DeliveryError('DELIVERY_UNCERTAIN');
      if (result.errcode !== 0) throw new DeliveryError('DIGEST_WECOM_REJECTED');
      // The robot API returns no message ID; never fabricate a supplier receipt.
      return { provider: 'WECOM', messageId: null, simulated: false };
    } catch (error) {
      if (error instanceof DeliveryError) throw error;
      throw new DeliveryError('DELIVERY_UNCERTAIN');
    }
  }
}
