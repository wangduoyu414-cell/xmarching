import { MutationObserver, QueryClient } from '@tanstack/react-query';
import { ApiError, type Schemas } from '@xmarching/api-types';
import { describe, expect, it } from 'vitest';
import { homeworkAction } from '../../lib/homework-recovery';
import { commentWindow } from '../../lib/review-timing';
import { formatShape } from '../../lib/shapes';
import { submissionLifetime } from '../../lib/submission-attempt';
import {
  canRetryComment,
  commentEditorState,
  reviewCommentAttempt,
  ReviewReceiptExpired,
} from './review-comment';

type Comment = Schemas['HomeworkReviewInputDto'];

describe('同一页面的教师点评', () => {
  it.each(['文字', '语音'])(
    '%s点评交出后中断，重连不自动发出，手动核对沿用原请求',
    async (kind) => {
      const client = new QueryClient();
      const lifetime = submissionLifetime();
      const attempt = reviewCommentAttempt();
      const draft: Comment = {
        body: '抬手时看指挥',
        anchor: {
          ...commentWindow(2500, 8800)!,
          count: 3,
          shapes: [formatShape({ kind: 'circle', x: 12, y: 40, r: 9 })],
        },
        skillTags: ['BEAT'],
      };
      const recordings: Blob[] = [];
      const requests: Request[] = [];
      const prepare = async () => {
        if (kind === '语音') {
          recordings.push(new Blob(['点评'], { type: 'audio/webm' }));
          draft.audioFileId = 'voice-1';
        }
        return draft;
      };
      const mutation = new MutationObserver(client, {
        ...homeworkAction,
        mutationFn: (action: 'save' | 'check') => {
          const signal = lifetime.signal();
          return attempt.submit({
            signal,
            verify: async () => signal.throwIfAborted(),
            prepare: action === 'save' ? prepare : undefined,
            send: async (body, key) => {
              requests.push(
                new Request('https://example.invalid/api/v1/homework-submissions/first/comments', {
                  method: 'POST',
                  headers: { 'Idempotency-Key': key },
                  body: JSON.stringify(body),
                  signal,
                }),
              );
              if (requests.length === 1) lifetime.stop();
              signal.throwIfAborted();
            },
          });
        },
      });
      try {
        await expect(mutation.mutate('save')).rejects.toMatchObject({ name: 'AbortError' });
        expect(attempt.unconfirmed).toBe(true);
        const original = structuredClone(draft);
        draft.body = '新内容';
        draft.skillTags?.push('POSTURE');
        draft.anchor!.shapes!.length = 0;
        draft.audioFileId = 'another';
        lifetime.start();
        await client.resumePausedMutations();
        expect(requests).toHaveLength(1);
        await expect(mutation.mutate('save')).rejects.toThrow('请先核对上一条点评');
        await expect(mutation.mutate('check')).resolves.toBe(true);
        expect(attempt.unconfirmed).toBe(false);
        expect(recordings).toHaveLength(kind === '语音' ? 1 : 0);
        expect(requests).toHaveLength(2);
        const [first, last] = requests;
        expect(first.signal.aborted).toBe(true);
        expect(last.signal.aborted).toBe(false);
        expect(first.headers.get('Idempotency-Key')).toMatch(
          /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/i,
        );
        expect(last.headers.get('Idempotency-Key')).toBe(first.headers.get('Idempotency-Key'));
        expect(await first.json()).toEqual(original);
        expect(await last.json()).toEqual(original);
        await expect(mutation.mutate('check')).rejects.toThrow('当前没有待核对的点评');
        expect(requests).toHaveLength(2);
      } finally {
        client.clear();
      }
    },
  );

  it('连续保存只准备一次，确定拒绝后允许重录并换键', async () => {
    const signal = submissionLifetime().signal();
    const attempt = reviewCommentAttempt();
    const recordings = new Set<Blob>();
    const sent = new Map<string, string>();
    const write = (name: string) =>
      attempt.submit({
        signal,
        verify: async () => signal.throwIfAborted(),
        prepare: async () => {
          recordings.add(new Blob([name]));
          return { body: '', audioFileId: name };
        },
        send: async (body, key) => {
          sent.set(key, body.audioFileId!);
          if (name === 'first') throw new ApiError(400, 'VALIDATION_FAILED', '无效的语音');
        },
      });
    const first = write('first');
    expect(write('duplicate')).toBe(first);
    await expect(first).rejects.toMatchObject({ status: 400 });
    expect(attempt.unconfirmed).toBe(false);
    await write('second');
    expect([...sent.values()]).toEqual(['first', 'second']);
    expect(recordings.size).toBe(2);
  });

  it('第一次准备中断，或重新联网前的授权检查被取消，都不会进入待核对状态', async () => {
    const lifetime = submissionLifetime();
    const attempt = reviewCommentAttempt();
    const sent = new Set<string>();
    for (const stage of ['prepare', 'verify']) {
      const signal = lifetime.signal();
      const stop = () => {
        lifetime.stop();
        lifetime.start();
      };
      await expect(
        attempt.submit({
          signal,
          prepare: async () => {
            if (stage === 'prepare') stop();
            return { body: '听低音' };
          },
          verify: async () => {
            if (stage === 'verify') stop();
          },
          send: async (_, key) => {
            sent.add(key);
          },
        }),
      ).rejects.toMatchObject({ name: 'AbortError' });
      expect(attempt.unconfirmed).toBe(false);
    }
    expect(sent.size).toBe(0);
  });

  it('回执保留期留出一分钟，系统时间回退后停止重试', () => {
    const start = Date.parse('2026-12-30T12:34:00Z');
    expect(canRetryComment(start, start)).toBe(true);
    expect(canRetryComment(start, start - 1)).toBe(false);
    expect(canRetryComment(start, start + 86_339_999)).toBe(true);
    expect(canRetryComment(start, start + 86_340_000)).toBe(false);
    expect(canRetryComment(start, start + 86_400_000)).toBe(false);
  });

  it('传输失败、限流和服务异常都保留原键，键冲突后停止复发', async () => {
    const signal = submissionLifetime().signal();
    const attempt = reviewCommentAttempt();
    const sent: string[] = [];
    const errors = [
      new ApiError(0, 'NETWORK_ERROR', '连接中断'),
      new ApiError(408, 'NETWORK_ERROR', '超时'),
      new ApiError(429, 'RATE_LIMITED', '限流'),
      new ApiError(503, 'UPSTREAM_UNAVAILABLE', '暂时不可用'),
      new ApiError(409, 'IDEMPOTENCY_CONFLICT', '请求不一致'),
    ];
    for (const [index, error] of errors.entries()) {
      await expect(
        attempt.submit({
          signal,
          verify: async () => signal.throwIfAborted(),
          prepare: index === 0 ? async () => ({ body: '保持站姿' }) : undefined,
          send: async (_, key) => {
            sent.push(key);
            throw error;
          },
        }),
      ).rejects.toBe(error);
      expect(attempt.unconfirmed).toBe(true);
    }
    await expect(
      attempt.submit({
        signal,
        verify: async () => signal.throwIfAborted(),
        send: async (_, key) => {
          sent.push(key);
        },
      }),
    ).rejects.toBeInstanceOf(ReviewReceiptExpired);
    expect(sent).toHaveLength(errors.length);
    expect(new Set(sent).size).toBe(1);
  });

  it('明确回执之后断网仍然结清原键，后续相同文字属于新点评', async () => {
    const lifetime = submissionLifetime();
    const attempt = reviewCommentAttempt();
    const sent = new Set<string>();
    for (const accepted of [false, true]) {
      const signal = lifetime.signal();
      const save = attempt.submit({
        signal,
        verify: async () => signal.throwIfAborted(),
        prepare: async () => ({ body: '听指挥' }),
        send: async (_, key) => {
          sent.add(key);
          lifetime.stop();
          if (!accepted) throw new ApiError(400, 'VALIDATION_FAILED', '已拒绝');
        },
      });
      if (accepted) await expect(save).resolves.toBe(true);
      else await expect(save).rejects.toMatchObject({ status: 400 });
      expect(attempt.unconfirmed).toBe(false);
      lifetime.start();
    }
    expect(sent.size).toBe(2);
  });

  it('处理中保留原键，核验权限失败时不复发，新工作区无法取得原键', async () => {
    const signal = submissionLifetime().signal();
    const attempt = reviewCommentAttempt();
    const sent: string[] = [];
    const input = {
      signal,
      verify: async () => signal.throwIfAborted(),
      send: async (_: Comment, key: string) => {
        sent.push(key);
        throw new ApiError(409, 'IDEMPOTENCY_IN_PROGRESS', '处理中');
      },
    };
    await expect(
      attempt.submit({ ...input, prepare: async () => ({ body: '落拍' }) }),
    ).rejects.toMatchObject({ status: 409 });
    expect(attempt.unconfirmed).toBe(true);
    await expect(attempt.submit(input)).rejects.toMatchObject({ status: 409 });
    expect(sent).toEqual([sent[0], sent[0]]);
    const revoked = AbortSignal.abort(new ApiError(403, 'FORBIDDEN', '已撤权'));
    await expect(
      attempt.submit({ ...input, verify: async () => revoked.throwIfAborted() }),
    ).rejects.toMatchObject({ status: 403 });
    await expect(reviewCommentAttempt().submit(input)).rejects.toThrow('当前没有待核对的点评');
    expect(sent).toHaveLength(2);
    attempt.discard();
    expect(attempt.unconfirmed).toBe(false);
    await expect(attempt.submit(input)).rejects.toThrow('当前没有待核对的点评');
  });
});

describe('普通点评与按拍点评', () => {
  const empty = {
    startMs: null,
    voice: null,
    body: '',
    tags: [],
    plainOpen: false,
    saving: false,
    unconfirmed: false,
    allowPlain: false,
  };

  it('普通草稿在播放器恢复后可直接修改，清空重录时仍可取消，取消后开放定位和评分', () => {
    expect(commentEditorState({ ...empty, allowPlain: true })).toMatchObject({
      showComposer: true,
      drafting: false,
    });
    for (const edit of [
      { body: '重新起拍' },
      { voice: new Blob(['练习']) },
      { tags: ['BEAT'] },
      { plainOpen: true },
    ]) {
      expect(commentEditorState({ ...empty, ...edit })).toEqual({
        showComposer: true,
        drafting: true,
        locked: false,
        canLocate: false,
      });
    }
    expect(commentEditorState(empty)).toEqual({
      showComposer: false,
      drafting: false,
      locked: false,
      canLocate: true,
    });
  });

  it('首拍零毫秒保持定位，保存中或回执不明时不接受编辑', () => {
    expect(commentEditorState({ ...empty, startMs: 0 })).toMatchObject({
      showComposer: true,
      drafting: true,
      canLocate: false,
    });
    for (const state of [{ saving: true }, { unconfirmed: true }])
      expect(commentEditorState({ ...empty, ...state })).toEqual({
        showComposer: true,
        drafting: true,
        locked: true,
        canLocate: false,
      });
  });
});
