import { ApiError, type Schemas } from '@xmarching/api-types';
import { idempotencyKey } from '../../lib/client';
import { submissionAttempt, type PendingSubmission } from '../../lib/submission-attempt';

type Comment = Schemas['HomeworkReviewInputDto'];
type Save = {
  signal: AbortSignal;
  verify: () => Promise<void>;
  prepare?: () => Promise<Comment>;
  send: (body: Comment, key: string) => Promise<void>;
};

// 服务端保留幂等回执 24 小时，给最后一次请求留出一分钟传输时间。
export function canRetryComment(startedAt: number, now: number) {
  const elapsed = now - startedAt;
  return elapsed >= 0 && elapsed < (24 * 60 - 1) * 60_000;
}

export class ReviewReceiptExpired extends Error {}

function rejected(error: unknown) {
  return (
    error instanceof ApiError &&
    error.status >= 400 &&
    error.status < 500 &&
    ![408, 429].includes(error.status) &&
    error.code !== 'IDEMPOTENCY_IN_PROGRESS' &&
    error.code !== 'IDEMPOTENCY_CONFLICT'
  );
}

export function reviewCommentAttempt() {
  const memory: PendingSubmission<Comment> = {};
  let startedAt = Number.NaN;
  let pending: Promise<true> | undefined;

  async function run({ signal, verify, prepare, send }: Save): Promise<true> {
    signal.throwIfAborted();
    if (prepare && memory.request) throw new Error('请先核对上一条点评。');
    const body = prepare ? await prepare() : memory.request?.body;
    if (!body) throw new Error('当前没有待核对的点评。');
    if (!prepare && !canRetryComment(startedAt, Date.now())) throw new ReviewReceiptExpired();
    signal.throwIfAborted();
    await verify();
    signal.throwIfAborted();
    let sending = false;
    const attempt = submissionAttempt<Comment, true>({
      memory,
      rejected,
      key: () => {
        startedAt = Date.now();
        return idempotencyKey();
      },
      assertSession: async () => {
        // 发送前始终检查本次信号。已经收到的明确回执不因后续离线而丢失。
        if (!sending) signal.throwIfAborted();
      },
      // 同一提交允许多条相同点评。只有原键的 POST 能核对回执，不能在异常回调里自动重发。
      receipt: async () => null,
      send: async (original, key) => {
        signal.throwIfAborted();
        if (!canRetryComment(startedAt, Date.now())) throw new ReviewReceiptExpired();
        sending = true;
        try {
          await send(original, key);
        } catch (error) {
          if (error instanceof ApiError && error.code === 'IDEMPOTENCY_CONFLICT')
            startedAt = Number.NaN;
          throw error;
        }
        return true as const;
      },
    });
    try {
      const confirmed = await attempt.submit(body);
      memory.request = undefined;
      return confirmed;
    } finally {
      if (prepare && !sending) memory.request = undefined;
    }
  }

  return {
    get unconfirmed() {
      return Boolean(memory.request);
    },
    submit(input: Save) {
      pending ??= run(input).finally(() => {
        pending = undefined;
      });
      return pending;
    },
    discard() {
      if (!pending) memory.request = undefined;
    },
  };
}

export function commentEditorState(input: {
  startMs: number | null;
  body: string;
  voice: Blob | null;
  tags: string[];
  plainOpen: boolean;
  saving: boolean;
  unconfirmed: boolean;
  allowPlain: boolean;
}) {
  const locked = input.saving || input.unconfirmed;
  const drafting =
    locked ||
    input.startMs !== null ||
    Boolean(input.body || input.voice || input.tags.length || input.plainOpen);
  return {
    locked,
    drafting,
    showComposer: drafting || input.allowPlain,
    canLocate: !drafting,
  };
}
