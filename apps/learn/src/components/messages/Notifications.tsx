'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Empty, ErrorState, Skeleton } from '@/components/States';
import { reportActivityEvent } from '@/lib/activity';
import { api, call } from '@/lib/client';
import { useMe } from '@/lib/session';

const TIME = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** 通知中心（09 §4.7）：报名、作业、审核结果等；不着急的每周汇总一次 */
function useNotifications() {
  const { me } = useMe();
  return useQuery({
    queryKey: ['notifications'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/notifications', { params: { query: { pageSize: 50 } } })),
    enabled: Boolean(me),
  });
}

export function ReadAllButton() {
  const queryClient = useQueryClient();
  const readAll = useMutation({
    mutationFn: () => call(() => api.POST('/api/v1/me/notifications/read', { body: {} })),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['unread'] });
    },
  });
  return (
    <button
      type="button"
      onClick={() => readAll.mutate()}
      disabled={readAll.isPending}
      className="h-11 px-3 text-sm font-semibold text-navy"
    >
      全部已读
    </button>
  );
}

export function NotificationList() {
  const list = useNotifications();
  if (list.isPending) return <Skeleton />;
  if (list.isError) return <ErrorState error={list.error} retry={() => void list.refetch()} />;
  if (!list.data.items.length)
    return (
      <Empty
        art="messages"
        title="还没有通知"
        body="报名、审核、老师的点评都会通知你。不着急的消息每周汇总一次。"
      />
    );
  return (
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
                <time className="shrink-0 font-num text-xs text-faint" dateTime={item.createdAt}>
                  {TIME.format(new Date(item.createdAt))}
                </time>
              </span>
              <span className="mt-0.5 line-clamp-2 block text-sm text-muted">{item.body}</span>
            </span>
          </>
        );
        const reportClick = () => {
          const isDigest = item.key.toLowerCase().includes('digest');
          reportActivityEvent({
            type: isDigest ? 'digest_opened' : 'notification_clicked',
            targetType: 'NOTIFICATION',
            targetId: item.id,
            entry: isDigest ? 'DIGEST' : 'NOTICE',
          });
        };
        return (
          <li key={item.id}>
            {item.link ? (
              <a
                href={item.link}
                onClick={reportClick}
                className="flex gap-3 px-4 py-3.5 active:bg-surface"
              >
                {inner}
              </a>
            ) : (
              <button
                type="button"
                onClick={reportClick}
                className="flex w-full gap-3 px-4 py-3.5 text-left active:bg-surface"
              >
                {inner}
              </button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
