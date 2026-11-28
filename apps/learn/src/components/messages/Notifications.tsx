'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call } from '@/lib/client';
import { useMe } from '@/lib/session';

const TIME = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/**
 * 消息（09 §4.7）：先接通知中心；私聊、群聊和事项沟通串随频道与聊天模块（WP2.13）接入。
 */
export function Notifications() {
  const { me, loading } = useMe();
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/notifications', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
  });
  const readAll = useMutation({
    mutationFn: () => call(() => api.POST('/api/v1/me/notifications/read', { body: {} })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['unread'] });
    },
  });
  const unread = list.data?.items.some((item) => !item.readAt);

  return (
    <main>
      <AppBar
        title="消息"
        right={
          unread ? (
            <button
              type="button"
              onClick={() => readAll.mutate()}
              disabled={readAll.isPending}
              className="h-11 px-3 text-sm font-semibold text-navy"
            >
              全部已读
            </button>
          ) : null
        }
      />
      {loading ? (
        <Skeleton />
      ) : !me ? (
        <LoginCard body="登录后能收到报名、作业、审核结果等通知。" />
      ) : list.isPending ? (
        <Skeleton />
      ) : list.isError ? (
        <ErrorState error={list.error} retry={() => void list.refetch()} />
      ) : !list.data.items.length ? (
        <Empty
          art="messages"
          title="还没有消息"
          body="报名、审核、老师的点评都会通知你。不着急的消息每周汇总一次。"
        />
      ) : (
        <ul className="divide-y divide-line bg-white">
          {list.data.items.map((item) => {
            const inner = (
              <>
                <span
                  aria-hidden="true"
                  className={clsx(
                    'mt-2 size-2 shrink-0 rounded-full',
                    item.readAt ? 'bg-transparent' : 'bg-zhu',
                  )}
                />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-3">
                    <span className="truncate font-semibold">{item.title}</span>
                    <time
                      className="shrink-0 font-num text-xs text-faint"
                      dateTime={item.createdAt}
                    >
                      {TIME.format(new Date(item.createdAt))}
                    </time>
                  </span>
                  <span className="mt-0.5 line-clamp-2 block text-sm text-muted">{item.body}</span>
                </span>
              </>
            );
            return (
              <li key={item.id}>
                {item.link ? (
                  <a href={item.link} className="flex gap-3 px-4 py-3.5 active:bg-surface">
                    {inner}
                  </a>
                ) : (
                  <div className="flex gap-3 px-4 py-3.5">{inner}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}
