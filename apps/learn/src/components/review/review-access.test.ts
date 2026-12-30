import { QueryClient, QueryObserver } from '@tanstack/react-query';
import { describe, expect, it } from 'vitest';
import { leadIn } from '../../lib/review-timing';
import {
  audioLifetime,
  canReviewSubmission,
  refreshedVoice,
  reviewDestination,
} from './review-access';

const first = { id: 'first', primaryCommentId: 'primary', mediaStatus: 'READY' } as const;
const notice = { submissionId: first.id, commentId: first.primaryCommentId };
const plain = { id: first.primaryCommentId };
const located = { ...plain, anchor: { startMs: 0 } };

describe('学员从通知进入主点评', () => {
  it.each(['VIDEO', 'AUDIO'] as const)('%s 的普通点评只定位内容，主动回看后才加载媒体', (kind) => {
    const list = [{ id: 'other', anchor: { startMs: 6000 } }, plain];
    expect(reviewDestination(first, notice, list, kind, false)).toEqual({
      matched: true,
      focusId: plain.id,
      loadMedia: false,
    });
    expect(reviewDestination(first, notice, list, kind, true).loadMedia).toBe(true);
    expect(reviewDestination(first, undefined, list, kind, false)).toEqual({
      matched: false,
      focusId: undefined,
      loadMedia: false,
    });
  });

  it('打卡、转码中、失效及无法转码的作业定位到主点评，不索取作业播放地址', () => {
    expect(reviewDestination(first, notice, [plain], 'CHECKIN', true)).toMatchObject({
      focusId: plain.id,
      loadMedia: false,
    });
    for (const mediaStatus of [
      'NONE',
      'PENDING',
      'IMPORTING',
      'TRANSCODING',
      'FAILED',
      'EXPIRED',
    ] as const) {
      expect(
        reviewDestination({ ...first, mediaStatus }, notice, [located], 'VIDEO', false),
      ).toMatchObject({
        focusId: plain.id,
        loadMedia: false,
      });
    }
  });

  it('先等待匹配的主点评，有效零毫秒直达，其他提交和错误定位不触发加载', () => {
    expect(reviewDestination(first, notice, [], 'VIDEO', false)).toEqual({
      matched: true,
      focusId: undefined,
      loadMedia: false,
    });
    expect(reviewDestination(first, notice, [located], 'VIDEO', false)).toEqual({
      matched: true,
      focusId: located.id,
      loadMedia: true,
    });
    expect(leadIn(located.anchor).ms).toBe(0);
    for (const startMs of [NaN, Infinity, -1, 1.5]) {
      expect(
        reviewDestination(first, notice, [{ ...plain, anchor: { startMs } }], 'VIDEO', false),
      ).toMatchObject({
        focusId: plain.id,
        loadMedia: false,
      });
    }
    for (const stale of [
      { ...notice, submissionId: 'retry' },
      { ...notice, commentId: 'discarded' },
      {},
    ]) {
      expect(reviewDestination(first, stale, [located], 'AUDIO', false)).toEqual({
        matched: false,
        focusId: undefined,
        loadMedia: false,
      });
    }
  });
});

describe('只刷新可见语音', () => {
  const now = Date.parse('2026-12-30T12:00:00Z');
  const original = {
    id: 'feedback',
    audioFileId: 'voice',
    audioUrl: 'old',
    expiresAt: new Date(now + 300_000).toISOString(),
  };
  const renewed = {
    ...original,
    audioUrl: 'new',
    expiresAt: new Date(now + 600_000).toISOString(),
  };
  it('精确到期后按新列表替换链接，无有效期交给浏览器检测播放错误', () => {
    expect(audioLifetime(original.expiresAt, now)).toBe(300_000);
    expect(audioLifetime(original.expiresAt, now + 299_999)).toBe(1);
    expect(audioLifetime(original.expiresAt, now + 300_000)).toBe(0);
    expect(audioLifetime(undefined, now)).toBeNull();
    expect(audioLifetime('invalid', now)).toBe(0);
    expect(refreshedVoice([renewed], original, now + 301_000)).toEqual({
      audioUrl: 'new',
      expiresAt: renewed.expiresAt,
    });
  });
  it('未返回、已撤回、其他点评、其他文件、空地址和仍然过期时不继续使用旧链接', () => {
    for (const list of [
      [],
      [original],
      [{ ...renewed, id: 'other' }],
      [{ ...renewed, audioFileId: 'another' }],
      [{ ...renewed, audioUrl: '' }],
    ])
      expect(refreshedVoice(list, original, now + 301_000)).toBeNull();
  });
});

describe('教师录制、上传、保存和重试共用当次提交授权', () => {
  const allowed = { id: 'first', userId: 'learner', homeworkId: 'homework', canReview: true };
  it('仅可读、未声明资格、本人、其他作业、其他提交均拒绝', () => {
    expect(canReviewSubmission(allowed, 'teacher', 'homework', 'first')).toBe(true);
    for (const current of [
      undefined,
      { ...allowed, canReview: false },
      { ...allowed, canReview: undefined },
      { ...allowed, userId: 'teacher' },
      { ...allowed, homeworkId: 'other' },
      { ...allowed, id: 'other' },
    ])
      expect(canReviewSubmission(current, 'teacher', 'homework', 'first')).toBe(false);
  });

  it('重读期间同账号同提交并发核验共用请求，撤权后不沿用授权缓存', async () => {
    const client = new QueryClient();
    const key = ['submission', 'first', 'teacher'];
    const source = ['currentRole', 'teacher', 'first'];
    client.setQueryData(key, allowed);
    client.setQueryData(source, { ...allowed, canReview: false });
    let reads = 0;
    const observer = new QueryObserver(client, {
      queryKey: key,
      enabled: false,
      staleTime: 60_000,
      queryFn: async ({ signal }) => {
        signal.throwIfAborted();
        reads++;
        return client.getQueryData<typeof allowed>(source)!;
      },
    });
    try {
      const check = () => observer.refetch({ cancelRefetch: false, throwOnError: true });
      const results = await Promise.all([check(), check()]);
      expect(reads).toBe(1);
      for (const result of results)
        expect(canReviewSubmission(result.data, 'teacher', 'homework', 'first')).toBe(false);
      client.setQueryData(source, allowed);
      expect(canReviewSubmission((await check()).data, 'teacher', 'homework', 'first')).toBe(true);
      expect(reads).toBe(2);
    } finally {
      observer.destroy();
      client.clear();
    }
  });
});
