import { createHash, createHmac } from 'node:crypto';
import type { Env } from '../config/env';

export class TrtcApiError extends Error {
  constructor(readonly code: string) {
    super(code);
  }
}
export function trtcAuthorization(
  secretId: string,
  secretKey: string,
  action: string,
  body: string,
  timestamp: number,
) {
  const hash = (v: string) => createHash('sha256').update(v).digest('hex');
  const hmac = (key: string | Buffer, v: string) => createHmac('sha256', key).update(v).digest();
  const date = new Date(timestamp * 1000).toISOString().slice(0, 10);
  const signed = 'content-type;host;x-tc-action';
  const headers = `content-type:application/json; charset=utf-8\nhost:trtc.tencentcloudapi.com\nx-tc-action:${action.toLowerCase()}\n`;
  const canonical = ['POST', '/', '', headers, signed, hash(body)].join('\n');
  const scope = `${date}/trtc/tc3_request`;
  const key = hmac(hmac(hmac('TC3' + secretKey, date), 'trtc'), 'tc3_request');
  const signature = hmac(
    key,
    ['TC3-HMAC-SHA256', timestamp, scope, hash(canonical)].join('\n'),
  ).toString('hex');
  return `TC3-HMAC-SHA256 Credential=${secretId}/${scope}, SignedHeaders=${signed}, Signature=${signature}`;
}
/** Fixed official endpoint; callers decide whether an operation is safe to retry. */
export class TrtcApi {
  constructor(
    private readonly env: Env,
    private readonly send: typeof fetch = fetch,
  ) {}
  async call(action: string, input: Record<string, unknown>) {
    const body = JSON.stringify({ SdkAppId: Number(this.env.get('TRTC_SDK_APP_ID')), ...input });
    const timestamp = Math.floor(Date.now() / 1000);
    try {
      const response = await this.send('https://trtc.tencentcloudapi.com/', {
        method: 'POST',
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'X-TC-Action': action,
          'X-TC-Version': '2019-07-22',
          'X-TC-Region': this.env.get('TRTC_REGION'),
          'X-TC-Timestamp': String(timestamp),
          Authorization: trtcAuthorization(
            this.env.get('TRTC_SECRET_ID'),
            this.env.get('TRTC_SECRET_KEY'),
            action,
            body,
            timestamp,
          ),
        },
        body,
      });
      if (!response.ok || !response.body) {
        await response.body?.cancel();
        throw new TrtcApiError('UPSTREAM_UNAVAILABLE');
      }
      const reader = response.body.getReader(),
        chunks: Uint8Array[] = [];
      let bytes = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          bytes += value.length;
          if (bytes > 65536) throw new TrtcApiError('UPSTREAM_UNAVAILABLE');
          chunks.push(value);
        }
      } finally {
        await reader.cancel();
      }
      const result: unknown = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if (
        !result ||
        typeof result !== 'object' ||
        !('Response' in result) ||
        !result.Response ||
        typeof result.Response !== 'object' ||
        Array.isArray(result.Response)
      )
        throw new TrtcApiError('UPSTREAM_UNAVAILABLE');
      const data = result.Response as Record<string, unknown>;
      if (data.Error) {
        const code = (data.Error as { Code?: unknown }).Code;
        throw new TrtcApiError(
          typeof code === 'string' && /^[A-Za-z0-9.]{1,120}$/.test(code)
            ? code
            : 'UPSTREAM_UNAVAILABLE',
        );
      }
      return data;
    } catch (error) {
      if (error instanceof TrtcApiError) throw error;
      throw new TrtcApiError('UPSTREAM_UNAVAILABLE');
    }
  }
}
