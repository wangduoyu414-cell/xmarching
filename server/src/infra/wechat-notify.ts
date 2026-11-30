import { Injectable } from '@nestjs/common';
import { Env } from '../config/env';
export class WechatNotifyError extends Error {
  constructor(readonly code: number | 'UNCERTAIN') {
    super('WeChat notification request failed');
  }
}
@Injectable()
export class WechatNotify {
  private token?: { value: string; until: number };
  constructor(private readonly env: Env) {}
  private async json(path: string, body: unknown, token?: string) {
    if (this.env.get('WECHAT_NOTIFY_MODE') !== 'LIVE') throw new WechatNotifyError('UNCERTAIN');
    const url = new URL('https://api.weixin.qq.com/cgi-bin/' + path);
    if (token) url.searchParams.set('access_token', token);
    try {
      const response = await fetch(url, {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new WechatNotifyError('UNCERTAIN');
      }
      const reader = response.body.getReader(),
        chunks: Uint8Array[] = [];
      let size = 0;
      try {
        while (true) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.length;
          if (size > 65536) throw new WechatNotifyError('UNCERTAIN');
          chunks.push(value);
        }
      } finally {
        await reader.cancel();
      }
      const data = JSON.parse(Buffer.concat(chunks).toString()) as Record<string, unknown>;
      if (!data || typeof data !== 'object') throw new WechatNotifyError('UNCERTAIN');
      if (data.errcode !== undefined && data.errcode !== 0) {
        if (!Number.isInteger(data.errcode)) throw new WechatNotifyError('UNCERTAIN');
        if ([40001, 40014, 42001].includes(Number(data.errcode))) this.token = undefined;
        throw new WechatNotifyError(Number(data.errcode));
      }
      return data;
    } catch (error) {
      if (error instanceof WechatNotifyError) throw error;
      throw new WechatNotifyError('UNCERTAIN');
    }
  }
  async accessToken() {
    if (!this.token || this.token.until <= Date.now()) {
      const data = await this.json('stable_token', {
        grant_type: 'client_credential',
        appid: this.env.get('OAUTH_WECHAT_MP_CLIENT_ID'),
        secret: this.env.get('OAUTH_WECHAT_MP_CLIENT_SECRET'),
        force_refresh: false,
      });
      if (
        typeof data.access_token !== 'string' ||
        data.access_token.length > 2048 ||
        !Number.isInteger(data.expires_in) ||
        Number(data.expires_in) < 60
      )
        throw new WechatNotifyError('UNCERTAIN');
      this.token = {
        value: data.access_token,
        until: Date.now() + (Math.min(7200, Number(data.expires_in)) - 30) * 1000,
      };
    }
    return this.token.value;
  }
  async send(
    body: {
      touser: string;
      template_id: string;
      client_msg_id: string;
      page?: string;
      data: Record<string, { value: string }>;
    },
    token: string,
  ) {
    const result = await this.json('message/subscribe/bizsend', body, token);
    if (result.errcode !== 0) throw new WechatNotifyError('UNCERTAIN');
  }
}
