'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { stamp, todayKey } from '@/lib/im';

/**
 * 事项沟通串（09 §4.7）：每份报价下一个，只有买方和报价方看得到，只谈这件事；
 * 不是私聊，机构不能借此主动联系别人。
 */
export function QuoteThread({ quoteId }: { quoteId: string }) {
  const queryClient = useQueryClient();
  const key = useRef(idempotencyKey());
  const [body, setBody] = useState('');
  const list = useQuery({
    queryKey: ['quote-thread', quoteId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/comments', {
          params: { query: { targetType: 'QUOTE', targetId: quoteId, pageSize: 100 } },
        }),
      ),
    refetchInterval: 10_000,
  });
  const send = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/comments', {
          params: { header: { 'Idempotency-Key': key.current } },
          body: {
            targetType: 'QUOTE',
            targetId: quoteId,
            body: body.trim(),
            visibility: 'PARTIES',
          },
        }),
      ),
    onSuccess: () => {
      setBody('');
      key.current = idempotencyKey();
      void queryClient.invalidateQueries({ queryKey: ['quote-thread', quoteId] });
    },
  });
  const today = todayKey();
  const items = [...(list.data?.items ?? [])].sort((a, b) =>
    a.createdAt.localeCompare(b.createdAt),
  );
  return (
    <div className="mt-2 rounded-[3px] bg-surface px-3 py-3">
      <p className="text-xs text-muted">只有你们双方看得到，只谈这份报价。</p>
      {list.isError ? (
        <p className="mt-2 text-sm text-zhu">{errorText(list.error)}</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {items.map((c) => (
            <li key={c.id} className="text-sm">
              <span className="font-semibold">{c.personaSnapshot.displayName}</span>
              <span className="ml-2 text-xs text-faint">{stamp(c.createdAt, today)}</span>
              <p className="whitespace-pre-line leading-relaxed">{c.body}</p>
              {c.status === 'PENDING_REVIEW' && <p className="text-xs text-teng-text">审核中</p>}
            </li>
          ))}
          {!items.length && !list.isPending && <li className="text-sm text-muted">还没有消息。</li>}
        </ul>
      )}
      <div className="mt-2 flex gap-2">
        <input
          value={body}
          onChange={(event) => setBody(event.target.value)}
          maxLength={2000}
          aria-label="写消息"
          placeholder="问细节、约样品、谈交期"
          className="h-10 min-w-0 flex-1 rounded-[3px] bg-card px-3 text-base"
        />
        <button
          type="button"
          disabled={!body.trim() || send.isPending}
          onClick={() => send.mutate()}
          className="btn btn-ghost btn-sm"
        >
          发送
        </button>
      </div>
      {send.isError && <p className="mt-1 text-sm text-zhu">{errorText(send.error)}</p>}
    </div>
  );
}
