import { Injectable } from '@nestjs/common';
import { Env } from '../config/env';
import { BizException } from '../common/errors/biz.exception';
export class WecomError extends BizException {
  constructor(readonly vendorCode: number | 'UNCERTAIN') {
    super('UPSTREAM_UNAVAILABLE', 503, { provider: 'WECOM_KF', reason: String(vendorCode) });
  }
}
@Injectable()
export class WecomKf {
  private token?: { value: string; expiresAt: number };
  constructor(private readonly env: Env) {}
  async request(path: string, data?: Record<string, unknown>) {
    if (this.env.get('WECOM_CS_MODE') !== 'LIVE') throw new WecomError('UNCERTAIN');
    if (!['gettoken', 'kf/sync_msg', 'kf/send_msg_on_event'].includes(path))
      throw new WecomError('UNCERTAIN');
    const url = new URL('https://qyapi.weixin.qq.com/cgi-bin/' + path);
    if (path === 'gettoken')
      url.search = new URLSearchParams({
        corpid: this.env.get('WECOM_CORP_ID'),
        corpsecret: this.env.get('WECOM_KF_SECRET'),
      }).toString();
    else {
      if (!this.token || this.token.expiresAt <= Date.now()) {
        const result = await this.request('gettoken');
        if (
          typeof result.access_token !== 'string' ||
          result.access_token.length > 2048 ||
          !Number.isInteger(result.expires_in) ||
          Number(result.expires_in) < 120
        )
          throw new WecomError('UNCERTAIN');
        this.token = {
          value: result.access_token,
          expiresAt: Date.now() + (Math.min(7200, Number(result.expires_in)) - 60) * 1000,
        };
      }
      url.searchParams.set('access_token', this.token.value);
    }
    try {
      const response = await fetch(url, {
        method: data ? 'POST' : 'GET',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        ...(data
          ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }
          : {}),
      });
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new WecomError('UNCERTAIN');
      }
      const reader = response.body.getReader(),
        chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > 1024 * 1024) throw new WecomError('UNCERTAIN');
          chunks.push(value);
        }
      } finally {
        await reader.cancel();
      }
      const result = JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>;
      if (!result || !Number.isInteger(result.errcode)) throw new WecomError('UNCERTAIN');
      if (result.errcode !== 0) {
        if ([40014, 42001].includes(Number(result.errcode))) this.token = undefined;
        throw new WecomError(Number(result.errcode));
      }
      return result;
    } catch (error) {
      if (error instanceof WecomError) throw error;
      throw new WecomError('UNCERTAIN');
    }
  }
}
