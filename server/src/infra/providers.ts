import { Frankfurter } from './frankfurter';
import { Turnstile } from './turnstile';
import { AzureTranslator } from './azure-translator';
import { AliyunTranslator } from './aliyun-translator';
import { AliyunSms } from './aliyun-sms';
import { SmtpEmail } from './smtp-email';
import { AliyunOss } from './aliyun-oss';
import { AliyunVod } from './aliyun-vod';
import { mockVideoSignature } from '../domain/review/mock-video';
import { mockTranslation } from '../domain/content/translation-html';
import { Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  S3Client,
  PutObjectCommand,
  HeadObjectCommand,
  CopyObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadBucketCommand,
} from '@aws-sdk/client-s3';
import { createPresignedPost } from '@aws-sdk/s3-presigned-post';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { ulid } from 'ulid';
import { Env } from '../config/env';
import { BizException } from '../common/errors/biz.exception';

export interface SmsProvider {
  send(p: {
    phoneE164: string;
    templateKey: string;
    locale: string;
    params: Record<string, string>;
    text?: string;
    businessKey?: string;
    deliveryId?: string;
    validitySeconds?: number;
  }): Promise<{ messageId: string }>;
}
export interface EmailProvider {
  send(p: {
    to: string;
    subject: string;
    html: string;
    text?: string;
    messageId?: string;
  }): Promise<{ messageId: string }>;
}
export interface CaptchaProvider {
  verify(p: { ticket: string; ip: string; scene: string }): Promise<boolean>;
}
export type Bucket = 'PUBLIC' | 'PRIVATE';
export interface StorageProvider {
  putObject(bucket: Bucket, objectKey: string, body: Buffer, contentType: string): Promise<void>;
  createPostPolicy(p: {
    bucket: Bucket;
    objectKey: string;
    contentType: string;
    maxBytes: number;
    expiresInSec: number;
  }): Promise<{ url: string; fields: Record<string, string> }>;
  headObject(
    bucket: Bucket,
    objectKey: string,
  ): Promise<{ size: number; contentType: string; etag: string } | null>;
  readRange(
    bucket: Bucket,
    objectKey: string,
    start: number,
    end: number,
    ifMatch?: string,
  ): Promise<Buffer>;
  copyObject(bucket: Bucket, sourceKey: string, targetKey: string, ifMatch: string): Promise<void>;
  signGetUrl(
    bucket: Bucket,
    objectKey: string,
    expiresInSec: number,
    disposition?: string,
  ): Promise<string>;
  publicUrl(objectKey: string): string;
  deleteObject(bucket: Bucket, objectKey: string): Promise<void>;
}
export interface FxProvider {
  fetchRates(p: {
    base: 'CNY';
    symbols: string[];
  }): Promise<{ rates: Record<string, string>; asOf: Date }>;
}
export interface TranslateProvider {
  translate(p: {
    texts: string[];
    from: string;
    to: string;
    format: 'text' | 'html';
    glossary: { source: string; target: string }[];
  }): Promise<string[]>;
}
export interface VodProvider {
  importMedia(input: {
    sourceUrl: string;
    title: string;
    requestId: string;
    templateGroupId?: string;
  }): Promise<string>;
  importedMedia(ref: { jobId?: string; sourceUrl?: string }): Promise<{
    status: 'MISSING' | 'PENDING' | 'READY' | 'FAILED';
    videoId?: string;
    jobId?: string;
  }>;
  createUploadAuth(p: {
    title: string;
    fileName: string;
    size: number;
    /** Overrides the default transcoding template group (course videos). */
    templateGroupId?: string;
  }): Promise<{ videoId: string; uploadAddress: string; uploadAuth: string; expiresAt: Date }>;
  refreshUploadAuth(videoId: string): ReturnType<VodProvider['createUploadAuth']>;
  signSnapshotUrl(url: string, ttlSec: number): string;
  getVideoInfo(videoId: string): Promise<{
    status: 'UPLOADING' | 'TRANSCODING' | 'READY' | 'FAILED';
    durationSec?: number;
    snapshotUrl?: string;
  }>;
  signPlayUrl(videoId: string, ttlSec: number): Promise<{ hlsUrl: string; expiresAt: Date }>;
  /** Backend-only, bounded MP4 rendition for an explicitly enabled video-analysis provider. */
  signAnalysisUrl?(videoId: string): Promise<{ url: string; durationSec: number; expiresAt: Date }>;
  /**
   * Player credential for Alibaba Cloud private encryption: only the Alibaba web player holding this
   * short-lived credential can fetch the decryption key, so downloaded segments are unusable.
   */
  playAuth?(videoId: string, ttlSec: number): Promise<{ playAuth: string; expiresAt: Date }>;
  verifyCallback(headers: Record<string, string>, rawBody: string): boolean;
  deleteVideo(videoId: string): Promise<void>;
}
export const MOCK_RATES: Record<string, string> = {
  CNY: '1',
  USD: '0.13889',
  EUR: '0.12821',
  JPY: '21.0',
  KRW: '190.5',
  TWD: '4.5',
  HKD: '1.08',
  GBP: '0.10989',
};
@Injectable()
export class Providers {
  readonly sms: SmsProvider = { send: async () => ({ messageId: 'mock-' + ulid() }) };
  readonly captcha: CaptchaProvider = { verify: async (p) => p.ticket === 'dev-pass' };
  readonly fx: FxProvider = {
    fetchRates: async (p) => ({
      rates: Object.fromEntries(
        p.symbols.filter((s) => MOCK_RATES[s]).map((s) => [s, MOCK_RATES[s]]),
      ),
      asOf: new Date(),
    }),
  };
  readonly translate: TranslateProvider = {
    translate: async (p) => p.texts.map((t) => mockTranslation(t, p.to, p.format, p.glossary)),
  };
  readonly email: EmailProvider;
  readonly s3: S3Client;
  readonly storage: StorageProvider;
  readonly vod: VodProvider;
  constructor(private readonly env: Env) {
    if (env.fxEnabled && env.get('FX_PROVIDER') === 'FRANKFURTER') this.fx = new Frankfurter();
    if (env.get('CAPTCHA_PROVIDER') === 'TURNSTILE') this.captcha = new Turnstile(env);
    if (env.get('TRANSLATE_PROVIDER') === 'AZURE') this.translate = new AzureTranslator(env);
    if (env.get('TRANSLATE_PROVIDER') === 'ALIYUN') this.translate = new AliyunTranslator(env);
    if (env.get('SMS_PROVIDER') === 'ALIYUN') this.sms = new AliyunSms(env);
    this.email = new SmtpEmail(env);
    this.s3 = new S3Client({
      endpoint: env.get('STORAGE_ENDPOINT'),
      region: env.get('STORAGE_REGION'),
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.get('STORAGE_ACCESS_KEY_ID'),
        secretAccessKey: env.get('STORAGE_ACCESS_KEY_SECRET'),
      },
    });
    const signingClient = new S3Client({
      endpoint: env.get('STORAGE_PUBLIC_ENDPOINT') || env.get('STORAGE_ENDPOINT'),
      region: env.get('STORAGE_REGION'),
      forcePathStyle: true,
      credentials: {
        accessKeyId: env.get('STORAGE_ACCESS_KEY_ID'),
        secretAccessKey: env.get('STORAGE_ACCESS_KEY_SECRET'),
      },
    });
    const bucket = (b: Bucket) =>
      env.get(b === 'PUBLIC' ? 'STORAGE_PUBLIC_BUCKET' : 'STORAGE_PRIVATE_BUCKET');
    this.storage = {
      putObject: async (b, k, body, contentType) => {
        await this.s3.send(
          new PutObjectCommand({ Bucket: bucket(b), Key: k, Body: body, ContentType: contentType }),
        );
      },
      createPostPolicy: async (p) =>
        createPresignedPost(signingClient, {
          Bucket: bucket(p.bucket),
          Key: p.objectKey,
          Expires: p.expiresInSec,
          Fields: { 'Content-Type': p.contentType },
          Conditions: [
            ['eq', '$key', p.objectKey],
            ['eq', '$Content-Type', p.contentType],
            ['content-length-range', 1, p.maxBytes],
          ],
        }),
      headObject: async (b, k) => {
        try {
          const r = await this.s3.send(new HeadObjectCommand({ Bucket: bucket(b), Key: k }));
          return {
            size: r.ContentLength ?? 0,
            contentType: r.ContentType ?? '',
            etag: r.ETag ?? '',
          };
        } catch (e) {
          if ((e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404)
            return null;
          throw e;
        }
      },
      readRange: async (b, k, start, end, ifMatch) => {
        const r = await this.s3.send(
          new GetObjectCommand({
            Bucket: bucket(b),
            Key: k,
            Range: `bytes=${start}-${end}`,
            IfMatch: ifMatch,
          }),
        );
        return Buffer.from(await r.Body!.transformToByteArray());
      },
      copyObject: async (b, sourceKey, targetKey, ifMatch) => {
        await this.s3.send(
          new CopyObjectCommand({
            Bucket: bucket(b),
            Key: targetKey,
            CopySource: bucket(b) + '/' + sourceKey.split('/').map(encodeURIComponent).join('/'),
            CopySourceIfMatch: ifMatch,
          }),
        );
      },
      signGetUrl: async (b, k, ttl, disposition) =>
        getSignedUrl(
          signingClient,
          new GetObjectCommand({
            Bucket: bucket(b),
            Key: k,
            ResponseContentDisposition: disposition,
          }),
          {
            expiresIn: ttl,
          },
        ),
      publicUrl: (k) =>
        env.get('CDN_BASE_URL').replace(/\/$/, '') +
        '/' +
        k.split('/').map(encodeURIComponent).join('/'),
      deleteObject: async (b, k) => {
        await this.s3.send(new DeleteObjectCommand({ Bucket: bucket(b), Key: k }));
      },
    };
    if (env.get('STORAGE_PROVIDER') === 'OSS') this.storage = new AliyunOss(env);
    // MOCK state lives in works.video; it must survive application restarts.
    const showcaseVideoCache = new Map<string, number>();
    // A refresh must see a replacement MP4 even if the playback URL is cached.
    const showcaseDuration = async (id: string): Promise<number | null> => {
      try {
        const { Metadata } = await this.s3.send(
          new HeadObjectCommand({
            Bucket: env.get('STORAGE_PUBLIC_BUCKET'),
            Key: `showcase-videos/${id}.mp4`,
          }),
        );
        showcaseVideoCache.set(id, Date.now() + 300_000);
        const raw = Metadata?.['duration-sec'] ?? '';
        const seconds = Number(raw);
        return /^[1-9]\d*$/.test(raw) && Number.isSafeInteger(seconds) ? seconds : 10;
      } catch (error) {
        if (
          (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404
        )
          return null;
        throw error;
      }
    };
    this.vod = {
      importMedia: async (input) => input.requestId,
      importedMedia: async ({ jobId }) =>
        jobId ? { status: 'READY', videoId: jobId, jobId } : { status: 'MISSING' },
      createUploadAuth: async () => {
        const videoId = ulid();
        return {
          videoId,
          uploadAddress: env.get('STORAGE_ENDPOINT'),
          uploadAuth: 'mock-' + videoId,
          expiresAt: new Date(Date.now() + 3600000),
        };
      },
      refreshUploadAuth: async (videoId) => ({
        videoId,
        uploadAddress: env.get('STORAGE_ENDPOINT'),
        uploadAuth: 'mock-' + videoId,
        expiresAt: new Date(Date.now() + 3600000),
      }),
      signSnapshotUrl: (url) => url,
      getVideoInfo: async (id) => ({
        status: /^[0-9A-HJKMNP-TV-Z]{26}$/.test(id) ? 'READY' : 'FAILED',
        durationSec: (await showcaseDuration(id)) ?? 4,
      }),
      signPlayUrl: async (id, ttl) => {
        if (!/^[0-9A-HJKMNP-TV-Z]{26}$/.test(id)) throw new BizException('NOT_FOUND');
        const cached = (showcaseVideoCache.get(id) ?? 0) > Date.now();
        if (cached || (await showcaseDuration(id).catch(() => null)) !== null) {
          return {
            hlsUrl: this.storage.publicUrl(`showcase-videos/${id}.mp4`),
            expiresAt: new Date(Date.now() + ttl * 1000),
          };
        }
        const expires = Math.floor(Date.now() / 1000) + ttl;
        const url = `${env.get('APP_BASE_URL').replace(/\/$/, '')}/api/internal/mock-video/${id}/index.m3u8?expires=${expires}&signature=${mockVideoSignature(env, id, expires)}`;
        return {
          hlsUrl: env.get('VOD_MOCK_HLS_URL') || url,
          expiresAt: new Date(Date.now() + ttl * 1000),
        };
      },
      verifyCallback: (h, body) => {
        const secret = env.get('VOD_CALLBACK_SECRET');
        if (!secret) return false;
        const actual = Buffer.from(h['x-signature'] ?? '', 'hex');
        const expected = createHmac('sha256', secret).update(body).digest();
        return actual.length === expected.length && timingSafeEqual(actual, expected);
      },
      deleteVideo: async () => undefined,
    };
    if (env.get('VOD_PROVIDER') === 'ALIYUN') this.vod = new AliyunVod(env);
  }
  async storageHealthy() {
    if (this.storage instanceof AliyunOss) return this.storage.healthy();
    await Promise.all(
      ['STORAGE_PUBLIC_BUCKET', 'STORAGE_PRIVATE_BUCKET'].map((k) =>
        this.s3.send(new HeadBucketCommand({ Bucket: this.env.get(k) })),
      ),
    );
  }
}
