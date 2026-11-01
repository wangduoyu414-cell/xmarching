import { describe, expect, it } from 'vitest';
import { ApiError, unwrap } from './index';

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'X-Request-Id': 'req-header' },
  });

describe('unwrap', () => {
  it('去掉成功响应的 { data } 外层', async () => {
    await expect(
      unwrap(Promise.resolve({ data: { data: { id: '1' } }, response: json(200) })),
    ).resolves.toEqual({
      id: '1',
    });
  });

  it('204 没有响应体时返回 undefined', async () => {
    await expect(
      unwrap(Promise.resolve({ data: undefined, response: json(204) })),
    ).resolves.toBeUndefined();
  });

  it('失败时抛出带错误码、详情和请求编号的 ApiError', async () => {
    const body = {
      error: {
        code: 'VALIDATION_FAILED',
        message: 'bad',
        details: [{ field: 'name', message: 'x' }],
      },
      requestId: 'req-body',
    };
    const error = await unwrap(Promise.resolve({ error: body, response: json(400) })).catch(
      (e) => e,
    );
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status: 400, code: 'VALIDATION_FAILED', requestId: 'req-body' });
    expect(error.details).toEqual([{ field: 'name', message: 'x' }]);
  });

  it('带上 Retry-After 的等待秒数', async () => {
    const response = new Response(
      JSON.stringify({
        error: { code: 'CODE_SEND_TOO_FREQUENT', message: 'wait' },
        requestId: 'r',
      }),
      {
        status: 429,
        headers: { 'Content-Type': 'application/json', 'Retry-After': '42' },
      },
    );
    const error = await unwrap(
      Promise.resolve({ error: await response.clone().json(), response }),
    ).catch((e) => e);
    expect(error).toMatchObject({ status: 429, code: 'CODE_SEND_TOO_FREQUENT', retryAfter: 42 });
  });

  it('网络错误转成 NETWORK_ERROR', async () => {
    const error = await unwrap(Promise.reject(new TypeError('Failed to fetch'))).catch((e) => e);
    expect(error).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });
});
