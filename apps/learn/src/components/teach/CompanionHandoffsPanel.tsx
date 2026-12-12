'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { MessageSquareReply, Send } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Empty, ErrorState, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { handoffDetailKey, handoffListKey, type HandoffTask, useHandoffs } from '@/lib/handoffs';
import { useMe } from '@/lib/session';

type Task = HandoffTask;
/** 我问老师的（学员视角）、学员问我的（被指派的老师视角） */
type Side = 'asker' | 'teacher';

const STATUS_LABEL: Record<Side, Record<string, { label: string; cls: string }>> = {
  asker: {
    PENDING: { label: '等老师接手', cls: 'text-teng-text' },
    ASSIGNED: { label: '老师在看', cls: 'text-navy' },
    RESOLVED: { label: '老师已回复', cls: 'text-lv-deep' },
    CANCELLED: { label: '已取消', cls: 'text-muted' },
  },
  teacher: {
    PENDING: { label: '待分派', cls: 'text-teng-text' },
    ASSIGNED: { label: '待回复', cls: 'text-zhu' },
    RESOLVED: { label: '已回复', cls: 'text-lv-deep' },
    CANCELLED: { label: '已取消', cls: 'text-muted' },
  },
};

function statusOf(side: Side, status: string) {
  return STATUS_LABEL[side][status] ?? { label: status, cls: 'text-muted' };
}

/**
 * 请老师答疑（WP2.10 / FR-56，B12 统一叫法）：
 * GET /api/v1/me/companion-handoffs 同时返回“我问老师的”和“指派给我的”，按 teacherUserId 分开。
 * 只有被指派的老师、且状态是“待回复”时才能回复（服务端同样这样限制）。
 * - view="teacher"（教师工作台的标签）：只列学员问我的；
 * - view="me"（“我的 → 请老师答疑”）：先列我问老师的，有学员问我的再另起一段。
 */
export function CompanionHandoffsPanel({ view }: { view: 'teacher' | 'me' }) {
  const { me } = useMe();
  const list = useHandoffs(me);

  const items = list.data?.items ?? [];
  const toMe = items.filter((t) => me && t.teacherUserId === me.id);
  const asked = items.filter((t) => !me || t.teacherUserId !== me.id);

  if (!me || list.isPending)
    return (
      <div className="px-4 pt-4">
        <Skeleton rows={2} />
      </div>
    );
  if (list.isError)
    return (
      <div className="px-4 pt-4">
        <ErrorState error={list.error} retry={() => void list.refetch()} />
      </div>
    );

  if (view === 'teacher')
    return (
      <section className="px-4 pt-4">
        <Heading title="学员请老师答疑">
          这里只显示学员勾选并转交给你的问答。回复后学员会收到通知。
        </Heading>
        {toMe.length ? (
          <HandoffList key={me.id} userId={me.id} side="teacher" items={toMe} />
        ) : (
          <Empty title="还没有学员请你答疑" body="学员在 AI 伴学里请你答疑时，会出现在这里。" />
        )}
      </section>
    );

  return (
    <>
      <section className="px-4 pt-4">
        <Heading title="我问老师的">
          在 AI 伴学里选好课时，勾选问答和老师，预览后确认发送。老师回复后会通知你。
        </Heading>
        {asked.length ? (
          <HandoffList key={me.id} userId={me.id} side="asker" items={asked} />
        ) : (
          <Empty
            title="还没有请老师答疑"
            body="先问问 AI 伴学；它说不清楚的，再请老师看。"
            action={
              <Link href="/companion" className="btn btn-ghost btn-sm">
                去问 AI 伴学
              </Link>
            }
          />
        )}
      </section>
      {toMe.length > 0 && (
        <section className="px-4 pt-8">
          <Heading title="学员问我的">学员请你答疑的问题，回复后学员会收到通知。</Heading>
          <HandoffList key={me.id} userId={me.id} side="teacher" items={toMe} />
        </section>
      )}
    </>
  );
}

function Heading({ title, children }: { title: string; children: ReactNode }) {
  return (
    <>
      <h2 className="title flex items-center gap-1.5 text-[1.0625rem]">
        <MessageSquareReply aria-hidden="true" className="size-4 text-navy" />
        {title}
      </h2>
      <p className="mt-0.5 text-xs text-muted">{children}</p>
    </>
  );
}

function HandoffList({ side, items, userId }: { side: Side; items: Task[]; userId: string }) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const activeId = items.some((t) => t.id === selectedId) ? selectedId : (items[0]?.id ?? null);

  return (
    <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:items-start">
      <ul className="card-flat divide-y divide-line">
        {items.map((t) => {
          const st = statusOf(side, t.status);
          const active = t.id === activeId;
          return (
            <li key={t.id}>
              <button
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedId(t.id)}
                className={clsx(
                  'block w-full border-l-2 px-4 py-3 text-left text-sm transition-colors',
                  active
                    ? 'border-l-navy bg-surface/75'
                    : 'border-l-transparent hover:bg-surface/40',
                )}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="truncate font-semibold text-ink">
                    {side === 'teacher'
                      ? t.studentName
                      : t.teacherName
                        ? `问${t.teacherName}`
                        : '问老师'}
                  </span>
                  <span className={clsx('shrink-0 text-xs font-semibold', st.cls)}>{st.label}</span>
                </div>
                <p className="mt-1 line-clamp-2 text-xs text-muted">{t.reason}</p>
              </button>
            </li>
          );
        })}
      </ul>
      {activeId && (
        <HandoffDetail key={userId + side + activeId} userId={userId} id={activeId} side={side} />
      )}
    </div>
  );
}

function HandoffDetail({ id, side, userId }: { id: string; side: Side; userId: string }) {
  const queryClient = useQueryClient();
  const [replyText, setReplyText] = useState('');
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
    };
  }, []);

  const detail = useQuery({
    queryKey: handoffDetailKey(userId, id),
    gcTime: 0,
    queryFn: () =>
      call(() => api.GET('/api/v1/companion/handoffs/{id}', { params: { path: { id } } })),
  });

  const reply = useMutation({
    mutationFn: async () => {
      const version = detail.data!.version;
      const text = replyText.trim();
      const current = await call(() => api.GET('/api/v1/me'));
      if (!active.current || current.id !== userId)
        throw new Error('登录账号已变化，请重新打开答疑后回复。');
      return call(() =>
        api.POST('/api/v1/companion/handoffs/{id}/reply', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version, text },
        }),
      );
    },
    onSuccess: () => {
      setReplyText('');
      void queryClient.invalidateQueries({ queryKey: handoffListKey(userId) });
      void queryClient.invalidateQueries({ queryKey: handoffDetailKey(userId, id) });
    },
  });

  if (detail.isPending) return <Skeleton rows={3} />;
  if (detail.isError)
    return <ErrorState error={detail.error} retry={() => void detail.refetch()} />;

  const task = detail.data;
  const st = statusOf(side, task.status);
  const asker = side === 'asker';
  const canReply = !asker && task.status === 'ASSIGNED' && !task.reply;

  return (
    <div className="card space-y-4 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div>
          <p className="title text-base text-navy">
            {asker ? '我的提问' : `${task.studentName} 的提问`}
          </p>
          <p className="mt-0.5 text-xs text-muted">想请老师看：{task.reason}</p>
        </div>
        <span className={clsx('text-xs font-semibold', st.cls)}>{st.label}</span>
      </div>

      {task.turns && task.turns.length > 0 && (
        <div className="space-y-2 rounded-[3px] bg-surface/60 p-3 text-xs">
          <p className="font-semibold text-navy">和 AI 伴学的对话</p>
          {task.turns.map((turn) => (
            <div key={turn.id} className="space-y-1.5 rounded-[3px] bg-white px-3 py-2">
              <p>
                <span className="font-semibold text-navy">
                  {asker ? '我问：' : `${task.studentName} 问：`}
                </span>
                <span className="whitespace-pre-line text-ink">{turn.question}</span>
              </p>
              <p>
                <span className="font-semibold text-muted">AI 伴学答：</span>
                <span className="whitespace-pre-line text-ink">{turn.answer}</span>
              </p>
            </div>
          ))}
        </div>
      )}

      {task.reply ? (
        <div className="rounded-[3px] border-l-2 border-lv bg-lv-soft/50 px-3.5 py-2.5">
          <p className="text-xs font-semibold text-lv-deep">
            {asker && task.teacherName ? `${task.teacherName}的回复` : '老师已回复'}
          </p>
          <p className="mt-1 whitespace-pre-line text-ink">{task.reply}</p>
        </div>
      ) : canReply ? (
        <div className="space-y-2.5">
          <label className="block font-semibold text-navy">
            回复指导意见
            <textarea
              rows={4}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              maxLength={2000}
              placeholder="针对学员卡住的地方，写下节奏或动作上怎么改…"
              className="mt-1.5 block w-full rounded-[3px] border border-line bg-surface px-3 py-2 text-sm font-normal"
            />
          </label>
          {reply.isError && <p className="text-xs text-zhu">{errorText(reply.error)}</p>}
          <button
            type="button"
            disabled={!replyText.trim() || reply.isPending}
            onClick={() => reply.mutate()}
            className="btn btn-flag btn-sm disabled:opacity-50"
          >
            <Send aria-hidden="true" className="size-4" />
            {reply.isPending ? '发送中…' : '提交回复'}
          </button>
        </div>
      ) : (
        <p className="text-xs text-muted">
          {task.status === 'CANCELLED'
            ? '这条已取消。'
            : asker
              ? task.teacherName
                ? `已经发给${task.teacherName}，回复后会通知你。`
                : '还在找能回答的老师，有老师接手后会通知你。'
              : '还没分派给你，分派后才能回复。'}
        </p>
      )}
    </div>
  );
}
