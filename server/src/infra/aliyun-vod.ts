import Client, {
  UploadMediaByURLRequest,
  GetURLUploadInfosRequest,
  CreateUploadVideoRequest,
  RefreshUploadVideoRequest,
  GetVideoInfoRequest,
  GetPlayInfoRequest,
  GetVideoPlayAuthRequest,
  DeleteVideoRequest,
} from '@alicloud/vod20170321';
import { $OpenApiUtil } from '@alicloud/openapi-core';
import { RetryOptions, RuntimeOptions } from '@darabonba/typescript';
import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Env } from '../config/env';
import type { VodProvider } from './providers';
import { BizException } from '../common/errors/biz.exception';

export class AliyunVod implements VodProvider {
  async importMedia(input: Parameters<VodProvider['importMedia']>[0]) {
    const result = await this.request(() =>
      this.client.uploadMediaByURLWithOptions(
        new UploadMediaByURLRequest({
          uploadURLs: encodeURIComponent(input.sourceUrl),
          sessionId: input.requestId,
          templateGroupId: input.templateGroupId || this.env.get('VOD_TRANSCODE_TEMPLATE_GROUP_ID'),
          uploadMetadatas: JSON.stringify([{ SourceURL: input.sourceUrl, Title: input.title }]),
        }),
        this.runtime(),
      ),
    );
    const id = result.body?.uploadJobs?.[0]?.jobId;
    if (!id) throw this.unavailable();
    return id;
  }
  async importedMedia(
    ref: Parameters<VodProvider['importedMedia']>[0],
  ): ReturnType<VodProvider['importedMedia']> {
    const result = await this.request(() =>
      this.client.getURLUploadInfosWithOptions(
        new GetURLUploadInfosRequest(
          ref.jobId ? { jobIds: ref.jobId } : { uploadURLs: encodeURIComponent(ref.sourceUrl!) },
        ),
        this.runtime(),
      ),
    );
    const row = result.body?.URLUploadInfoList?.find((r) =>
      ref.jobId ? r.jobId === ref.jobId : r.uploadURL === ref.sourceUrl,
    );
    if (!row) return { status: 'MISSING' };
    const videoId = row.mediaId || row.registeredMediaId;
    if (videoId) this.validId(videoId);
    return {
      status:
        row.status === 'FAIL'
          ? 'FAILED'
          : row.status === 'SUCCESS' && videoId
            ? 'READY'
            : 'PENDING',
      videoId,
      jobId: row.jobId,
    };
  }
  private readonly client: Client;
  private readonly playOrigin: string;
  constructor(private readonly env: Env) {
    this.client = new Client(
      new $OpenApiUtil.Config({
        accessKeyId: env.get('VOD_ACCESS_KEY_ID'),
        accessKeySecret: env.get('VOD_ACCESS_KEY_SECRET'),
        endpoint: 'vod.ap-southeast-1.aliyuncs.com',
        regionId: 'ap-southeast-1',
        protocol: 'HTTPS',
        retryOptions: new RetryOptions({ retryable: false }),
      }),
    );
    this.playOrigin = new URL(env.get('VOD_PLAY_DOMAIN')).origin;
  }
  private runtime() {
    return new RuntimeOptions({ connectTimeout: 3000, readTimeout: 7000 });
  }
  private unavailable(reason = 'ALIYUN_VOD_RESPONSE') {
    return new BizException('UPSTREAM_UNAVAILABLE', 503, { reason });
  }
  private async request<T>(action: () => Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      const code = String((error as { code?: string })?.code ?? '');
      throw this.unavailable(
        /InvalidAccessKeyId|SignatureDoesNotMatch|Forbidden|InvalidSecurityToken/.test(code)
          ? 'ALIYUN_VOD_AUTH'
          : 'ALIYUN_VOD_UNAVAILABLE',
      );
    }
  }
  private validId(id: string) {
    if (!/^[a-f0-9]{32}$/i.test(id)) throw new BizException('VALIDATION_FAILED');
  }
  private uploadResult(
    body: { videoId?: string; uploadAddress?: string; uploadAuth?: string } | undefined,
    expectedId?: string,
  ) {
    if (
      !body?.videoId ||
      !/^[a-f0-9]{32}$/i.test(body.videoId) ||
      (expectedId && body.videoId !== expectedId) ||
      !body.uploadAuth ||
      !body.uploadAddress
    )
      throw this.unavailable();
    try {
      const auth = JSON.parse(Buffer.from(body.uploadAuth, 'base64').toString()) as Record<
        string,
        unknown
      >;
      const address = JSON.parse(Buffer.from(body.uploadAddress, 'base64').toString()) as Record<
        string,
        unknown
      >;
      const endpoint = new URL(String(address.Endpoint));
      const expiresAt = new Date(String(auth.Expiration));
      if (
        !['http:', 'https:'].includes(endpoint.protocol) ||
        endpoint.hostname !== 'oss-ap-southeast-1.aliyuncs.com' ||
        endpoint.username ||
        endpoint.password ||
        endpoint.port ||
        endpoint.pathname !== '/' ||
        endpoint.search ||
        endpoint.hash ||
        !['AccessKeyId', 'AccessKeySecret', 'SecurityToken'].every(
          (key) => typeof auth[key] === 'string' && auth[key],
        ) ||
        !Number.isFinite(expiresAt.getTime()) ||
        expiresAt.getTime() <= Date.now() ||
        typeof address.Bucket !== 'string' ||
        !/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/.test(address.Bucket) ||
        typeof address.FileName !== 'string' ||
        !address.FileName
      )
        throw new Error('Invalid upload credential');
      // The browser must never send temporary upload credentials over plaintext HTTP.
      address.Endpoint = 'https://oss-ap-southeast-1.aliyuncs.com';
      return {
        videoId: body.videoId,
        uploadAuth: body.uploadAuth,
        uploadAddress: Buffer.from(JSON.stringify(address)).toString('base64'),
        expiresAt,
      };
    } catch {
      throw this.unavailable();
    }
  }
  async createUploadAuth(p: Parameters<VodProvider['createUploadAuth']>[0]) {
    const result = await this.request(() =>
      this.client.createUploadVideoWithOptions(
        new CreateUploadVideoRequest({
          title: p.title,
          fileName: p.fileName,
          fileSize: p.size,
          templateGroupId: p.templateGroupId || this.env.get('VOD_TRANSCODE_TEMPLATE_GROUP_ID'),
          enableFirstFrameCover: true,
        }),
        this.runtime(),
      ),
    );
    return this.uploadResult(result.body);
  }
  async refreshUploadAuth(videoId: string) {
    this.validId(videoId);
    const result = await this.request(() =>
      this.client.refreshUploadVideoWithOptions(
        new RefreshUploadVideoRequest({ videoId }),
        this.runtime(),
      ),
    );
    return this.uploadResult(result.body, videoId);
  }
  async getVideoInfo(videoId: string): ReturnType<VodProvider['getVideoInfo']> {
    this.validId(videoId);
    const result = await this.request(() =>
      this.client.getVideoInfoWithOptions(new GetVideoInfoRequest({ videoId }), this.runtime()),
    );
    const video = result.body?.video;
    if (!video || video.videoId !== videoId) throw this.unavailable();
    const states = {
      Uploading: 'UPLOADING',
      UploadSucc: 'TRANSCODING',
      Transcoding: 'TRANSCODING',
      Normal: 'READY',
      UploadFail: 'FAILED',
      TranscodeFail: 'FAILED',
      Blocked: 'FAILED',
    } as const;
    const status =
      video.auditStatus === 'Blocked' ? 'FAILED' : states[video.status as keyof typeof states];
    if (!status) throw this.unavailable();
    const cover = video.coverURL || video.snapshots?.snapshot?.[0];
    let snapshotUrl: string | undefined;
    if (cover) {
      try {
        const url = new URL(cover);
        const storageHost = video.storageLocation;
        if (
          ['http:', 'https:'].includes(url.protocol) &&
          !url.username &&
          !url.password &&
          (url.hostname === new URL(this.playOrigin).hostname ||
            (url.hostname === storageHost &&
              /^[a-z0-9-]+\.oss-ap-southeast-1\.aliyuncs\.com$/.test(storageHost)))
        )
          snapshotUrl = this.playOrigin + url.pathname;
      } catch {
        /* No usable automatic cover; an editor can upload a cover image. */
      }
    }
    return {
      status,
      ...(Number.isFinite(video.duration) && video.duration! >= 0
        ? { durationSec: video.duration }
        : {}),
      ...(snapshotUrl ? { snapshotUrl } : {}),
    };
  }
  private signedUrl(raw: string, ttl: number) {
    const url = new URL(raw);
    if (url.origin !== this.playOrigin) throw this.unavailable('ALIYUN_VOD_PLAY_DOMAIN');
    const expiresAt = new Date(Math.floor(Date.now() / 1000 + ttl) * 1000);
    const timestamp =
      expiresAt.getTime() / 1000 - Number(this.env.get('VOD_URL_AUTH_VALIDITY_SECONDS'));
    const rand = randomUUID().replaceAll('-', ''),
      uid = '0';
    const hash = createHash('md5')
      .update(`${url.pathname}-${timestamp}-${rand}-${uid}-${this.env.get('VOD_PLAY_AUTH_KEY')}`)
      .digest('hex');
    url.search = '';
    url.searchParams.set('auth_key', `${timestamp}-${rand}-${uid}-${hash}`);
    return { url: url.toString(), expiresAt };
  }
  async playAuth(videoId: string, ttlSec: number) {
    this.validId(videoId);
    const timeout = Math.min(Math.max(ttlSec, 100), 3000);
    const result = await this.request(() =>
      this.client.getVideoPlayAuthWithOptions(
        new GetVideoPlayAuthRequest({ videoId, authInfoTimeout: timeout }),
        this.runtime(),
      ),
    );
    if (result.body?.videoMeta?.videoId !== videoId || !result.body.playAuth)
      throw this.unavailable('ALIYUN_VOD_NOT_READY');
    return { playAuth: result.body.playAuth, expiresAt: new Date(Date.now() + timeout * 1000) };
  }
  async signPlayUrl(videoId: string, ttlSec: number) {
    const result = await this.signedStream(videoId, ttlSec, 'm3u8');
    return { hlsUrl: result.url, expiresAt: result.expiresAt };
  }
  async signAnalysisUrl(videoId: string) {
    const result = await this.signedStream(videoId, 300, 'mp4');
    return { url: result.url, expiresAt: result.expiresAt, durationSec: result.durationSec };
  }
  private async signedStream(videoId: string, ttlSec: number, format: 'm3u8' | 'mp4') {
    this.validId(videoId);
    const result = await this.request(() =>
      this.client.getPlayInfoWithOptions(
        new GetPlayInfoRequest({
          videoId,
          formats: format,
          streamType: 'video',
          outputType: 'cdn',
          authTimeout: ttlSec,
          playConfig: JSON.stringify({
            PlayDomain: new URL(this.playOrigin).hostname,
            EncryptType: 'Unencrypted',
          }),
        }),
        this.runtime(),
      ),
    );
    if (result.body?.videoBase?.videoId !== videoId || result.body.videoBase.status !== 'Normal')
      throw this.unavailable('ALIYUN_VOD_NOT_READY');
    const candidates =
      result.body.playInfoList?.playInfo?.filter(
        (p) => p.format === format && p.status === 'Normal' && !p.encrypt,
      ) ?? [];
    // Never ask VOD to create a new rendition, fetch the original, or remove encryption.
    const stream =
      format === 'mp4'
        ? candidates
            .filter(
              (p) =>
                Number(p.duration) > 0 &&
                Number(p.duration) <= 600 &&
                Number(p.size) > 0 &&
                Number(p.size) <= 100 * 1024 * 1024,
            )
            .sort((a, b) => Number(a.size) - Number(b.size))[0]
        : candidates[0];
    if (!stream?.playURL)
      throw this.unavailable(
        format === 'mp4' ? 'CLINIC_MP4_RENDITION_REQUIRED' : 'ALIYUN_VOD_HLS_REQUIRED',
      );
    try {
      const url = new URL(stream.playURL);
      if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.port)
        throw new Error('Invalid playback URL');
      url.protocol = 'https:';
      if (url.origin !== this.playOrigin) throw new Error('Unexpected playback domain');
      // Refuse permanent or differently configured URLs, rather than claiming they expire.
      const match = /^(\d{10})-([a-zA-Z0-9]+)-(\d+)-([a-f0-9]{32})$/.exec(
        url.searchParams.get('auth_key') ?? '',
      );
      if (!match) throw new Error('Type A signing required');
      const expected = createHash('md5')
        .update(
          `${url.pathname}-${match[1]}-${match[2]}-${match[3]}-${this.env.get('VOD_PLAY_AUTH_KEY')}`,
        )
        .digest();
      if (!timingSafeEqual(expected, Buffer.from(match[4], 'hex')))
        throw new Error('Signing key mismatch');
      const signed = this.signedUrl(url.toString(), ttlSec);
      return { url: signed.url, expiresAt: signed.expiresAt, durationSec: Number(stream.duration) };
    } catch {
      throw this.unavailable('ALIYUN_VOD_PLAY_AUTH');
    }
  }
  signSnapshotUrl(url: string, ttlSec: number) {
    return this.signedUrl(url, ttlSec).url;
  }
  verifyCallback(headers: Record<string, string>, _rawBody: string) {
    const timestamp = headers['x-vod-timestamp'] ?? '',
      signature = headers['x-vod-signature'] ?? '';
    if (
      !/^\d{10}$/.test(timestamp) ||
      !/^[a-f0-9]{32}$/i.test(signature) ||
      Math.abs(Date.now() / 1000 - Number(timestamp)) > 300
    )
      return false;
    const url =
      this.env.get('APP_BASE_URL').replace(/\/$/, '') + '/api/internal/vod/aliyun/callback';
    const expected = createHash('md5')
      .update(`${url}|${timestamp}|${this.env.get('VOD_CALLBACK_SECRET')}`)
      .digest();
    return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
  }
  async deleteVideo(videoId: string) {
    this.validId(videoId);
    const result = await this.request(() =>
      this.client.deleteVideoWithOptions(
        new DeleteVideoRequest({ videoIds: videoId }),
        this.runtime(),
      ),
    );
    if (!result.body || result.body.forbiddenVideoIds?.length)
      throw this.unavailable('ALIYUN_VOD_DELETE_DENIED');
    // Non-existent IDs are an idempotent success, as documented by DeleteVideo.
  }
}
