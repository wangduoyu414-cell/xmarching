import OSS from 'ali-oss';
import { createHmac } from 'node:crypto';
import { AliyunOss } from '../src/infra/aliyun-oss';
import { Env, validateEnv } from '../src/config/env';
import { testEnv } from './env';

const settings = () => ({
  ...testEnv(),
  STORAGE_PROVIDER: 'OSS',
  STORAGE_REGION: 'ap-southeast-1',
  STORAGE_ENDPOINT: 'https://oss-ap-southeast-1-internal.aliyuncs.com',
  STORAGE_PUBLIC_ENDPOINT: 'https://oss-ap-southeast-1.aliyuncs.com',
  STORAGE_ACCESS_KEY_ID: 'fixture-id',
  STORAGE_ACCESS_KEY_SECRET: 'fixture-secret',
  STORAGE_PUBLIC_BUCKET: 'fixture-public',
  STORAGE_PRIVATE_BUCKET: 'fixture-private',
  CDN_BASE_URL: 'https://cdn.example.test',
});
const make = () => {
  const config = validateEnv(settings());
  return new AliyunOss({ get: (key: string) => config[key] ?? '' } as Env);
};
type Request = {
  method: string;
  object?: string;
  bucket?: string;
  headers: Record<string, string>;
};
type NativeClient = OSS & {
  request(p: Request): Promise<unknown>;
  options: Record<string, unknown>;
};
describe('native OSS adapter', () => {
  afterEach(() => {
    jest.restoreAllMocks();
    jest.useRealTimers();
  });
  it('rejects foreign/non-TLS endpoints, mismatched regions and shared buckets', () => {
    expect(() => validateEnv(settings())).not.toThrow();
    for (const patch of [
      { STORAGE_ENDPOINT: 'https://oss-ap-southeast-1.aliyuncs.com.attacker.test' },
      { STORAGE_ENDPOINT: undefined },
      { STORAGE_ENDPOINT: 'http://oss-ap-southeast-1.aliyuncs.com' },
      { STORAGE_PUBLIC_ENDPOINT: 'https://cdn.example.test' },
      { STORAGE_REGION: 'cn-hongkong' },
      { STORAGE_PRIVATE_BUCKET: 'fixture-public' },
    ])
      expect(() => validateEnv({ ...settings(), ...patch })).toThrow('STORAGE_');
  });
  it('signs exact private upload policies and short-lived downloads using native V4', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-11-02T12:34:56.000Z'));
    const storage = make();
    const result = await storage.createPostPolicy({
      bucket: 'PUBLIC',
      objectKey: 'pending/avatar/a.png',
      contentType: 'image/png',
      maxBytes: 1024,
      expiresInSec: 600,
    });
    expect(result.url).toBe('https://fixture-public.oss-ap-southeast-1.aliyuncs.com');
    const policy = JSON.parse(Buffer.from(result.fields.policy, 'base64').toString());
    expect(policy.expiration).toBe('2026-11-02T12:44:56.000Z');
    expect(policy.conditions).toEqual(
      expect.arrayContaining([
        { bucket: 'fixture-public' },
        ['eq', '$key', 'pending/avatar/a.png'],
        ['eq', '$Content-Type', 'image/png'],
        ['eq', '$x-oss-object-acl', 'private'],
        ['content-length-range', 1, 1024],
      ]),
    );
    // Verify the policy signature independently from the SDK helper.
    let key: Buffer = Buffer.from('aliyun_v4fixture-secret');
    for (const text of ['20261102', 'ap-southeast-1', 'oss', 'aliyun_v4_request'])
      key = createHmac('sha256', key).update(text).digest();
    expect(result.fields['x-oss-signature']).toBe(
      createHmac('sha256', key).update(result.fields.policy).digest('hex'),
    );
    expect(result.fields['x-oss-credential']).toBe(
      'fixture-id/20261102/ap-southeast-1/oss/aliyun_v4_request',
    );
    const url = new URL(await storage.signGetUrl('PRIVATE', 'cert/证件.pdf', 300));
    expect(url.origin).toBe('https://fixture-private.oss-ap-southeast-1.aliyuncs.com');
    expect(decodeURIComponent(url.pathname)).toBe('/cert/证件.pdf');
    expect(url.searchParams.get('x-oss-signature-version')).toBe('OSS4-HMAC-SHA256');
    expect(url.searchParams.get('x-oss-expires')).toBe('300');
    expect(storage.publicUrl('avatar/空 格.png')).toBe(
      'https://cdn.example.test/avatar/%E7%A9%BA%20%E6%A0%BC.png',
    );
    expect(JSON.stringify(result)).not.toContain('fixture-secret');
  });
  it('preserves conditional inspection/promotion and hides provider error data', async () => {
    const request = jest.spyOn(OSS.prototype as NativeClient, 'request');
    const storage = make(),
      headers = { 'content-length': '4', 'content-type': 'image/png', etag: '"etag"' };
    request.mockResolvedValueOnce({ status: 200, headers, res: { headers } });
    expect(await storage.headObject('PRIVATE', 'pending/cert.png')).toEqual({
      size: 4,
      contentType: 'image/png',
      etag: '"etag"',
    });
    request.mockResolvedValueOnce({ status: 206, data: Buffer.from('test'), res: { headers } });
    expect(await storage.readRange('PRIVATE', 'pending/cert.png', 0, 3, '"etag"')).toEqual(
      Buffer.from('test'),
    );
    expect(request.mock.calls[1][0].headers).toMatchObject({
      Range: 'bytes=0-3',
      'If-Match': '"etag"',
    });
    request.mockResolvedValue({ status: 200, data: { ETag: '"etag"' }, res: { headers } });
    await storage.copyObject('PUBLIC', 'pending/avatar.png', 'avatar.png', '"etag"');
    expect(request.mock.calls[2][0]).toMatchObject({
      method: 'PUT',
      object: 'avatar.png',
      bucket: 'fixture-public',
      headers: { 'x-oss-copy-source-if-match': '"etag"', 'x-oss-object-acl': 'public-read' },
    });
    await storage.copyObject('PRIVATE', 'pending/cert.png', 'cert.png', '"etag"');
    expect(request.mock.calls[3][0].headers['x-oss-object-acl']).toBe('private');
    const client = request.mock.contexts[0] as NativeClient;
    expect(client.options).toMatchObject({
      authorizationV4: true,
      secure: true,
      retryMax: 0,
      timeout: 5000,
    });
    request.mockRejectedValueOnce({
      status: 412,
      message: 'private provider response',
      params: { secret: 'fixture-secret' },
    });
    await expect(
      storage.copyObject('PRIVATE', 'pending/cert.png', 'cert.png', '"old"'),
    ).rejects.toMatchObject({
      message: 'OSS_REQUEST_FAILED',
      $metadata: { httpStatusCode: 412 },
    });
    request.mockRejectedValueOnce({ status: 404 });
    expect(await storage.headObject('PRIVATE', 'missing')).toBeNull();
    await storage.deleteObject('PRIVATE', 'cert.png');
    expect(request.mock.calls.at(-1)![0]).toMatchObject({
      method: 'DELETE',
      object: 'cert.png',
      bucket: 'fixture-private',
    });
  });
  it('checks both buckets and refuses a public default ACL', async () => {
    const acl = jest
      .spyOn(OSS.prototype, 'getBucketACL')
      .mockResolvedValue({ acl: 'private', res: {} } as Awaited<ReturnType<OSS['getBucketACL']>>);
    await make().healthy();
    expect(acl.mock.calls.map(([name]) => name)).toEqual(['fixture-public', 'fixture-private']);
    acl.mockResolvedValueOnce({ acl: 'public-read', res: {} } as Awaited<
      ReturnType<OSS['getBucketACL']>
    >);
    await expect(make().healthy()).rejects.toThrow('OSS_BUCKET_MUST_BE_PRIVATE');
  });
});
