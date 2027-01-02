import OSS from 'ali-oss';
import type { Env } from '../config/env';
import type { Bucket, StorageProvider } from './providers';

// ali-oss 6.23.0 exports this public V4 helper; @types/ali-oss omits its declaration.
type V4Client = OSS & { signPostObjectPolicyV4(policy: object, date: Date): string };

export class AliyunOss implements StorageProvider {
  private readonly clients: Record<Bucket, V4Client>;
  private readonly signing: Record<Bucket, V4Client>;
  constructor(private readonly env: Env) {
    const client = (bucket: Bucket, endpoint: string) =>
      new OSS({
        accessKeyId: env.get('STORAGE_ACCESS_KEY_ID'),
        accessKeySecret: env.get('STORAGE_ACCESS_KEY_SECRET'),
        bucket: this.bucket(bucket),
        region: 'oss-' + env.get('STORAGE_REGION'),
        endpoint,
        secure: true,
        authorizationV4: true,
        timeout: 5000,
      }) as V4Client;
    this.clients = {
      PUBLIC: client('PUBLIC', env.get('STORAGE_ENDPOINT')),
      PRIVATE: client('PRIVATE', env.get('STORAGE_ENDPOINT')),
    };
    const publicEndpoint = `https://oss-${env.get('STORAGE_REGION')}.aliyuncs.com`;
    this.signing = {
      PUBLIC: client('PUBLIC', publicEndpoint),
      PRIVATE: client('PRIVATE', publicEndpoint),
    };
  }
  private bucket(bucket: Bucket) {
    return this.env.get(bucket === 'PUBLIC' ? 'STORAGE_PUBLIC_BUCKET' : 'STORAGE_PRIVATE_BUCKET');
  }
  private async request<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      // Retain the existing storage boundary's status contract (not SDK request data).
      const status = Number((error as { status?: number })?.status);
      throw Object.assign(new Error('OSS_REQUEST_FAILED'), {
        $metadata: { httpStatusCode: Number.isInteger(status) && status >= 400 ? status : 502 },
      });
    }
  }
  async createPostPolicy(p: Parameters<StorageProvider['createPostPolicy']>[0]) {
    const now = new Date(),
      timestamp = now.toISOString().replace(/[-:]|\.\d{3}/g, ''),
      credential = `${this.env.get('STORAGE_ACCESS_KEY_ID')}/${timestamp.slice(0, 8)}/${this.env.get('STORAGE_REGION')}/oss/aliyun_v4_request`;
    const fields = {
      key: p.objectKey,
      'Content-Type': p.contentType,
      'x-oss-object-acl': 'private',
      'x-oss-signature-version': 'OSS4-HMAC-SHA256',
      'x-oss-credential': credential,
      'x-oss-date': timestamp,
      success_action_status: '204',
    };
    const policy = {
      expiration: new Date(now.getTime() + p.expiresInSec * 1000).toISOString(),
      conditions: [
        { bucket: this.bucket(p.bucket) },
        ...Object.entries(fields).map(([name, value]) => ['eq', '$' + name, value]),
        ['content-length-range', 1, p.maxBytes],
      ],
    };
    return {
      url: `https://${this.bucket(p.bucket)}.oss-${this.env.get('STORAGE_REGION')}.aliyuncs.com`,
      fields: {
        ...fields,
        policy: Buffer.from(JSON.stringify(policy)).toString('base64'),
        'x-oss-signature': this.signing[p.bucket].signPostObjectPolicyV4(policy, now),
      },
    };
  }
  async headObject(bucket: Bucket, key: string) {
    try {
      const result = await this.request(() => this.clients[bucket].head(key));
      const headers = result.res.headers as Record<string, unknown>;
      return {
        size: Number(headers['content-length'] ?? 0),
        contentType: String(headers['content-type'] ?? ''),
        etag: String(headers.etag ?? ''),
      };
    } catch (error) {
      if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404)
        return null;
      throw error;
    }
  }
  async putObject(bucket: Bucket, key: string, body: Buffer, contentType: string) {
    await this.request(() =>
      this.clients[bucket].put(key, body, {
        headers: {
          'Content-Type': contentType,
          'x-oss-object-acl': bucket === 'PUBLIC' ? 'public-read' : 'private',
        },
      }),
    );
  }
  async readRange(bucket: Bucket, key: string, start: number, end: number, ifMatch?: string) {
    const result = await this.request(() =>
      this.clients[bucket].get(key, {
        headers: { Range: `bytes=${start}-${end}`, ...(ifMatch ? { 'If-Match': ifMatch } : {}) },
      }),
    );
    if (!Buffer.isBuffer(result.content) || result.content.length > end - start + 1)
      throw new Error('OSS_INVALID_RANGE_RESPONSE');
    return result.content as Buffer;
  }
  async copyObject(bucket: Bucket, sourceKey: string, targetKey: string, ifMatch: string) {
    await this.request(() =>
      this.clients[bucket].copy(targetKey, sourceKey, {
        headers: {
          'if-match': ifMatch,
          'x-oss-object-acl': bucket === 'PUBLIC' ? 'public-read' : 'private',
        },
      }),
    );
  }
  async signGetUrl(bucket: Bucket, key: string, ttl: number, disposition?: string) {
    return this.signing[bucket].signatureUrlV4(
      'GET',
      ttl,
      disposition ? { queries: { 'response-content-disposition': disposition } } : undefined,
      key,
    );
  }
  publicUrl(key: string) {
    return (
      this.env.get('CDN_BASE_URL').replace(/\/$/, '') +
      '/' +
      key.split('/').map(encodeURIComponent).join('/')
    );
  }
  async deleteObject(bucket: Bucket, key: string) {
    await this.request(() => this.clients[bucket].delete(key));
  }
  async healthy() {
    for (const bucket of ['PUBLIC', 'PRIVATE'] as const) {
      const result = await this.request(() =>
        this.clients[bucket].getBucketACL(this.bucket(bucket)),
      );
      if (result.acl !== 'private') throw new Error('OSS_BUCKET_MUST_BE_PRIVATE');
    }
  }
}
