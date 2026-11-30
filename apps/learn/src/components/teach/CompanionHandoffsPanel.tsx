'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { MessageSquareReply, Send } from 'lucide-react';
import { useState } from 'react';
import { Empty, ErrorState, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';

const STATUS_LABEL: Record<string, { label: string; cls: string }> = {
  PENDING: { label: '待分派', cls: 'text-teng-deep' },
  ASSIGNED: { label: '待回复', cls: 'text-zhu' },
  RESOLVED: { label: '已回复', cls: 'text-lv-deep' },
  CANCELLED: { label: '已取消', cls: 'text-muted' },
};

/**
 * 教师伴学转交收件箱（WP2.10 / FR-56）：
 * GET /api/v1/me/companion-handoffs → GET /api/v1/companion/handoffs/{id} → POST /reply。
 */
export function CompanionHandoffsPanel() {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const list = useQuery({
    queryKey: ['companion-handoffs'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/companion-handoffs', { params: { query: { pageSize: 50 } } })),
  });

  const items = list.data?.items ?? [];
  const activeId = selectedId ?? items[0]?.id ?? null;

  return (
    <section className="px-4 pt-4">
      <h2 className="title flex items-center gap-1.5 text-[1.0625rem]">
        <MessageSquareReply aria-hidden="true" className="size-4 text-navy" />
        伴学转交答疑
      </h2>
      <p className="mt-0.5 text-xs text-muted">
        学员在 AI 伴学里发起“转交老师”后，这里展示完整对话上下文，可直接回复指导意见。
      </p>

      {list.isPending ? (
        <div className="mt-3">
          <Skeleton rows={2} />
        </div>
      ) : list.isError ? (
        <div className="mt-3">
          <ErrorState error={list.error} retry={() => void list.refetch()} />
        </div>
      ) : !items.length ? (
        <div className="mt-3">
          <Empty title="暂无转交任务" body="学员向你转交伴学问题时，会出现在这里。" />
        </div>
      ) : (
        <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,20rem)_minmax(0,1fr)] lg:items-start">
          <ul className="card-flat divide-y divide-line">
            {items.map((t) => {
              const st = STATUS_LABEL[t.status] ?? { label: t.status, cls: 'text-muted' };
              const active = t.id === activeId;
              return (
                <li key={t.id}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    className={clsx(
                      'block w-full border-l-2 px-4 py-3 text-left text-sm transition-colors',
                      active
                        ? 'border-l-navy bg-surface/75'
                        : 'border-l-transparent hover:bg-surface/40',
                    )}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-semibold text-ink">{t.studentName}</span>
                      <span className={clsx('shrink-0 text-xs font-semibold', st.cls)}>
                        {st.label}
                      </span>
                    </div>
                    <p className="mt-1 line-clamp-2 text-xs text-muted">{t.reason}</p>
                  </button>
                </li>
              );
            })}
          </ul>
          {activeId && <HandoffDetail key={activeId} id={activeId} />}
        </div>
      )}
    </section>
  );
}

function HandoffDetail({ id }: { id: string }) {
  const queryClient = useQueryClient();
  const [replyText, setReplyText] = useState('');

  const detail = useQuery({
    queryKey: ['companion-handoff', id],
    queryFn: () =>
      call(() => api.GET('/api/v1/companion/handoffs/{id}', { params: { path: { id } } })),
  });

  const reply = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/companion/handoffs/{id}/reply', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version: detail.data!.version, text: replyText.trim() },
        }),
      ),
    onSuccess: () => {
      setReplyText('');
      void queryClient.invalidateQueries({ queryKey: ['companion-handoffs'] });
      void queryClient.invalidateQueries({ queryKey: ['companion-handoff', id] });
    },
  });

  if (detail.isPending) return <Skeleton rows={3} />;
  if (detail.isError)
    return <ErrorState error={detail.error} retry={() => void detail.refetch()} />;

  const task = detail.data;
  const st = STATUS_LABEL[task.status] ?? { label: task.status, cls: 'text-muted' };

  return (
    <div className="card space-y-4 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div>
          <p className="title text-base text-navy">{task.studentName} 的伴学求助</p>
          <p className="mt-0.5 text-xs text-muted">转交原因：{task.reason}</p>
        </div>
        <span className={clsx('text-xs font-semibold', st.cls)}>{st.label}</span>
      </div>

      {task.turns && task.turns.length > 0 && (
        <div className="space-y-2 rounded-[3px] bg-surface/60 p-3 text-xs">
          <p className="font-semibold text-navy">历史对话上下文</p>
          {task.turns.map((turn) => (
            <div key={turn.id} className="space-y-1.5 rounded-[3px] bg-white px-3 py-2">
              <p>
                <span className="font-semibold text-navy">{task.studentName} 问：</span>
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
          <p className="text-xs font-semibold text-lv-deep">老师已回复</p>
          <p className="mt-1 whitespace-pre-line text-ink">{task.reply}</p>
        </div>
      ) : (
        <div className="space-y-2.5">
          <label className="block font-semibold text-navy">
            回复指导意见
            <textarea
              rows={4}
              value={replyText}
              onChange={(e) => setReplyText(e.target.value)}
              maxLength={2000}
              placeholder="针对学员卡点写下清晰的节奏或动作纠偏建议…"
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
      )}
    </div>
  );
}
