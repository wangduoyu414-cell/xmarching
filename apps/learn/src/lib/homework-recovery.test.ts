import { MutationObserver, onlineManager, QueryClient } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { describe, expect, it } from 'vitest';
import type { Homework } from './homework';
import {
  homeworkAction,
  recheckHomeworkAccess,
  recordingDraftKey,
  temporaryHomeworkError,
} from './homework-recovery';
import {
  submissionAttempt,
  submissionLifetime,
  type PendingSubmission,
} from './submission-attempt';

const task = {
  id: 'homework',
  version: 1,
  scopeType: 'SECTION',
  scopeId: 'team',
  sectionCode: 'BRASS',
  kind: 'AUDIO',
  status: 'OPEN',
  mediaEnabled: true,
  recordingConsent: 'APPROVED',
  requiresRecordingConsent: true,
  viewers: 'TEAM_TEACHERS',
  retentionDays: 30,
  dueAt: '2027-01-03T08:00:00.000Z',
} as Homework;

describe('离线暂停与重新核对', () => {
  it('离线操作直接结束，切回在线后没有待恢复的写入', async () => {
    const previous = onlineManager.isOnline();
    const client = new QueryClient();
    const lifetime = submissionLifetime();
    client.mount();
    try {
      onlineManager.setOnline(false);
      lifetime.stop();
      const operation = new MutationObserver(client, {
        ...homeworkAction,
        mutationFn: async () => {
          lifetime.signal().throwIfAborted();
          client.setQueryData(['receipt'], task.id);
        },
      });
      const result = operation.mutate().catch((error: unknown) => error);
      expect(operation.getCurrentResult().isPaused).toBe(false);
      await expect(result).resolves.toMatchObject({ name: 'AbortError' });
      lifetime.start();
      onlineManager.setOnline(true);
      await client.resumePausedMutations();
      expect(client.getQueryData(['receipt'])).toBeUndefined();
      await operation.mutate();
      expect(client.getQueryData(['receipt'])).toBe(task.id);
    } finally {
      client.unmount();
      client.clear();
      onlineManager.setOnline(previous);
    }
  });

  it('离开页面或再次断网后，前一次核权无法继续，重新核对时先后确认身份', async () => {
    const lifetime = submissionLifetime();
    const start = lifetime.signal();
    const steps: string[] = [];
    const verify = async () => {
      steps.push('account');
    };
    const reload = async (signal: AbortSignal) => {
      signal.throwIfAborted();
      steps.push('homework');
    };
    const pending = recheckHomeworkAccess(start, verify, reload);
    lifetime.stop();
    lifetime.start();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    expect(steps).toEqual(['account']);
    expect(start.aborted).toBe(true);
    await recheckHomeworkAccess(lifetime.signal(), verify, reload);
    expect(steps).toEqual(['account', 'account', 'homework', 'account']);
  });

  it('资料重读期间换号，身份复查失败时保持锁定', async () => {
    const client = new QueryClient();
    client.setQueryData(['actor'], 'first');
    try {
      await expect(
        recheckHomeworkAccess(
          submissionLifetime().signal(),
          async () => {
            if (client.getQueryData(['actor']) !== 'first')
              throw new ApiError(401, 'UNAUTHENTICATED', '账号已变更');
          },
          async () => {
            client.setQueryData(['actor'], 'another');
          },
        ),
      ).rejects.toMatchObject({ status: 401 });
    } finally {
      client.clear();
    }
  });
});

describe('同一页面的练习草稿', () => {
  it('只在网络中断、超时、限流或临时服务错误时保留内存草稿', () => {
    expect(temporaryHomeworkError(new ApiError(0, 'NETWORK_ERROR', '离线'))).toBe(true);
    for (const status of [408, 429, 500, 502, 503, 504])
      expect(temporaryHomeworkError(new ApiError(status, 'INTERNAL_ERROR', '暂时不可用'))).toBe(
        true,
      );
    for (const status of [0, 400, 401, 403, 404, 409, 410, 422, 501])
      expect(temporaryHomeworkError(new ApiError(status, 'INTERNAL_ERROR', '已变化'))).toBe(false);
    expect(temporaryHomeworkError(new ApiError(403, 'FEATURE_DISABLED', '已关闭'))).toBe(false);
    expect(temporaryHomeworkError(new DOMException('已中止', 'AbortError'))).toBe(false);
  });

  it('刷新同一作业不受配图临时链接影响，换身份、范围、授权和收件状态都清除旧草稿', () => {
    const key = recordingDraftKey('student', task);
    expect(recordingDraftKey('student', { ...task, imageUrls: ['new-link'] })).toBe(key);
    expect(recordingDraftKey('other', task)).not.toBe(key);
    const edits: Partial<Homework>[] = [
      { id: 'another' },
      { version: 2 },
      { kind: 'VIDEO' },
      { scopeId: 'other' },
      { sectionCode: 'PERCUSSION' },
      { status: 'CLOSED' },
      { dueAt: '2027-01-01' },
      { recordingConsent: 'REQUIRED' },
      { recordingConsent: 'OFFLINE' },
      { recordingConsent: 'OFFLINE_DONE' },
      { mediaEnabled: false },
      { viewers: 'TEAM' },
      { retentionDays: 21 },
      { submissionId: 'receipt' },
      { submissionStatus: 'RETURNED' },
      { submissionExpired: true },
    ];
    for (const edit of edits)
      expect(recordingDraftKey('student', { ...task, ...edit })).not.toBe(key);
  });
});

describe('临时中断后核对实际收件', () => {
  type Body = { fileId: string; note: string };
  function workspace(receipts: Map<string, Body>, memory: PendingSubmission<Body>) {
    return submissionAttempt({
      memory,
      key: () => crypto.randomUUID(),
      assertSession: async () => {
        if (!task.mediaEnabled) throw new Error('作业不可用');
      },
      receipt: async () => receipts.keys().next().value ?? null,
      send: async (body: Body, key) => {
        receipts.set(key, body);
        return key;
      },
    });
  }
  const body = { fileId: 'original', note: '请听第五拍' };
  it('上一次请求已有回执时返回该回执，未增加新提交', async () => {
    const receipts = new Map([['accepted', body]]);
    const active = workspace(receipts, { request: { body, key: 'first' } });
    expect(active.attempted).toBe(true);
    expect(await active.submit({ fileId: 'another', note: '' })).toBe('accepted');
    expect(receipts.size).toBe(1);
  });
  it('原请求未收件时使用原键、原附件、原留言，重新打开表单不会自行发送', async () => {
    const receipts = new Map<string, Body>();
    const memory = { request: { body, key: 'first' } };
    const active = workspace(receipts, memory);
    expect(receipts.size).toBe(0);
    expect(await active.submit({ fileId: 'another', note: '' })).toBe('first');
    expect([...receipts.entries()]).toEqual([['first', body]]);
    expect(workspace(receipts, {}).attempted).toBe(false);
  });
});
