'use client';

import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Lock, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call } from '@/lib/client';
import { stamp, todayKey, useConversations, useMyChannels } from '@/lib/im';
import { useMe } from '@/lib/session';
import { NotificationList, ReadAllButton } from './Notifications';

type Tab = 'chat' | 'notices';

/**
 * 消息（09 §4.7）：“聊天”里是我所在的频道（学校、乐团、声部、学习营）和私聊，
 * “通知”是通知中心。立即通知只有五类，其余进周报。
 */
export function MessagesHome({ tab }: { tab: Tab }) {
  const { me, loading } = useMe();
  const router = useRouter();
  const unread = useQuery({
    queryKey: ['unread'],
    queryFn: () => call(() => api.GET('/api/v1/me/notifications/unread-count')),
    enabled: Boolean(me),
    staleTime: 60_000,
  });
  const count = unread.data?.count ?? 0;

  return (
    <main className="pb-8">
      <AppBar title="消息" right={tab === 'notices' && count > 0 ? <ReadAllButton /> : null} />
      {loading ? (
        <Skeleton />
      ) : !me ? (
        <LoginCard body="登录后能和乐团、老师聊天，收到报名、作业、审核结果等通知。" />
      ) : (
        <>
          <div role="tablist" className="flex gap-2 px-4 pt-3">
            {(
              [
                ['chat', '聊天'],
                ['notices', '通知'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={tab === key}
                onClick={() =>
                  router.replace(key === 'chat' ? '/messages' : '/messages?tab=notices')
                }
                className={clsx(
                  'inline-flex h-9 items-center gap-1.5 rounded-[3px] px-4 text-sm font-semibold',
                  tab === key
                    ? 'bg-navy text-white'
                    : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
                )}
              >
                {label}
                {key === 'notices' && count > 0 && (
                  <span className="rounded-full bg-zhu px-1.5 font-num text-xs leading-5 text-white">
                    {count > 99 ? '99+' : count}
                  </span>
                )}
              </button>
            ))}
          </div>
          <div className="mt-3">{tab === 'chat' ? <ChatList /> : <NotificationList />}</div>
        </>
      )}
    </main>
  );
}

function ChatList() {
  const { me } = useMe();
  const channels = useMyChannels(me);
  const conversations = useConversations(me);
  if (channels.isPending || conversations.isPending) return <Skeleton />;
  if (channels.isError)
    return <ErrorState error={channels.error} retry={() => void channels.refetch()} />;
  if (conversations.isError)
    return <ErrorState error={conversations.error} retry={() => void conversations.refetch()} />;
  const today = todayKey();
  const chats = conversations.data.items.filter((c) => c.status !== 'BLOCKED');
  if (!channels.data.length && !chats.length)
    return (
      <Empty
        art="messages"
        title="还没有聊天"
        body="加入乐团、学习营后，频道会出现在这里。能和谁私聊，按学校、乐团和家长的设置来。"
      />
    );
  return (
    <>
      {channels.data.length > 0 && (
        <section>
          <h2 className="px-4 text-xs font-semibold text-muted">频道</h2>
          <ul className="mt-1 divide-y divide-line bg-white">
            {channels.data.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/messages/c/${c.id}`}
                  className="flex items-center gap-3 px-4 py-3.5 active:bg-surface"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-[4px] bg-surface text-navy">
                    {c.tier === 'CONFIDENTIAL' ? (
                      <Lock aria-hidden="true" className="size-5" />
                    ) : (
                      <Users aria-hidden="true" className="size-5" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{c.name}</span>
                    <span className="block text-xs text-muted">
                      {c.tier === 'CONFIDENTIAL' ? '保密频道' : '群聊'}
                      {!c.canPost && ' · 只能看'}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {chats.length > 0 && (
        <section className="mt-4">
          <h2 className="px-4 text-xs font-semibold text-muted">私聊</h2>
          <ul className="mt-1 divide-y divide-line bg-white">
            {chats.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/messages/p/${c.id}`}
                  className="flex items-center gap-3 px-4 py-3.5 active:bg-surface"
                >
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface font-semibold text-navy">
                    {c.displayName.slice(0, 1)}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-3">
                      <span className="truncate font-semibold">{c.displayName}</span>
                      {c.lastMessageAt && (
                        <time
                          className="shrink-0 font-num text-xs text-faint"
                          dateTime={c.lastMessageAt}
                        >
                          {stamp(c.lastMessageAt, today)}
                        </time>
                      )}
                    </span>
                    {c.status === 'PENDING' && (
                      <span className="block text-xs font-semibold text-teng-deep">
                        {c.requestedBy === me?.id ? '等对方同意' : '想和你私聊，点开决定'}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
