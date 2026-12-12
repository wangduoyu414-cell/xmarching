'use client';

import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Lock, Users } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { TaskReturn } from '@/components/me/TaskReturn';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call } from '@/lib/client';
import { useFeatureAvailable } from '@/lib/features';
import {
  previewText,
  stamp,
  todayKey,
  useConversations,
  useImUnread,
  useMyChannels,
} from '@/lib/im';
import { taskOrigin, useMe } from '@/lib/session';
import { ChannelThread, ConversationThread } from './ChatThread';
import { NotificationList, ReadAllButton } from './Notifications';

type Tab = 'chat' | 'notices';

/**
 * 消息（09 §4.7）：“聊天”里是我所在的频道（学校、乐团、声部、学习营）和私聊，
 * “通知”是通知中心。立即通知只有五类，其余进周报。
 */
export function MessagesHome({ tab, chat }: { tab: Tab; chat?: string }) {
  const { me, loading } = useMe();
  const router = useRouter();
  const unread = useQuery({
    queryKey: ['unread', me?.id],
    queryFn: () => call(() => api.GET('/api/v1/me/notifications/unread-count')),
    enabled: Boolean(me),
    staleTime: 60_000,
  });
  const count = unread.data?.count ?? 0;
  // 聊天没接通时不轮询聊天未读；通知未读照常（E2-F）。还没返回先当作可用。
  const imOn = useFeatureAvailable('im');
  const chatCount = useImUnread(imOn ? me : null).data?.total ?? 0;

  return (
    <main className="pb-8">
      <AppBar
        title="消息"
        right={
          <>
            <TaskReturn />
            {(imOn ? tab : 'notices') === 'notices' && count > 0 && <ReadAllButton />}
          </>
        }
      />
      {loading ? (
        <Skeleton />
      ) : !me ? (
        <LoginCard body="登录后能和乐团、老师聊天，收到报名、作业、审核结果等通知。" />
      ) : (
        <>
          {imOn ? (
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
                    onClick={() => {
                      const params = new URLSearchParams();
                      if (key === 'notices') params.set('tab', key);
                      const from = taskOrigin(new URLSearchParams(window.location.search));
                      if (from) params.set('from', from);
                      router.replace('/messages' + (params.size ? '?' + params : ''));
                    }}
                    className={clsx(
                      'inline-flex h-9 items-center gap-1.5 rounded-[3px] px-4 text-sm font-semibold',
                      tab === key
                        ? 'bg-navy text-white'
                        : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
                    )}
                  >
                    {label}
                    {(key === 'notices' ? count : chatCount) > 0 && (
                      <span className="rounded-full bg-zhu px-1.5 font-num text-xs leading-5 text-white">
                        {Math.min(key === 'notices' ? count : chatCount, 99)}
                        {(key === 'notices' ? count : chatCount) > 99 && '+'}
                      </span>
                    )}
                  </button>
                ))}
              </div>
              <div className="mt-3">
                {tab === 'chat' ? <ChatList chat={chat} /> : <NotificationList />}
              </div>
            </>
          ) : (
            <>
              <p className="px-4 pt-3 text-xs text-muted">聊天功能暂未开放，这里先只显示通知。</p>
              <div className="mt-3">
                <NotificationList />
              </div>
            </>
          )}
        </>
      )}
    </main>
  );
}

type Row = {
  key: string;
  kind: 'c' | 'p';
  id: string;
  href: string;
  name: string;
  group: boolean;
  secret: boolean;
  at: string | null;
  preview: string;
  note: string | null;
  unread: number;
  urgent: boolean;
};

/**
 * 聊天列表（成熟聊天应用的做法）：频道和私聊放在一起，按最后一条消息的时间排，
 * 每行带最后一句和未读数；等你决定的私聊请求排在最前面。
 * 手机端点击进独立会话页；电脑端（≥1024px）左侧列表 + 右侧实时会话双栏。
 */
function ChatList({ chat }: { chat?: string }) {
  const { me } = useMe();
  const router = useRouter();
  const [desktop, setDesktop] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 1024px)');
    const sync = () => setDesktop(mq.matches);
    sync();
    mq.addEventListener('change', sync);
    return () => mq.removeEventListener('change', sync);
  }, []);
  const channels = useMyChannels(me);
  const conversations = useConversations(me);
  if (channels.isPending || conversations.isPending) return <Skeleton />;
  if (channels.isError)
    return <ErrorState error={channels.error} retry={() => void channels.refetch()} />;
  if (conversations.isError)
    return <ErrorState error={conversations.error} retry={() => void conversations.refetch()} />;
  const today = todayKey();
  const rows: Row[] = [
    ...channels.data.map((c) => ({
      key: `c:${c.id}`,
      kind: 'c' as const,
      id: c.id,
      href: `/messages/c/${c.id}`,
      name: c.name,
      group: true,
      secret: c.tier === 'CONFIDENTIAL',
      at: c.lastMessage?.createdAt ?? null,
      preview: previewText(c.lastMessage, true),
      note: c.lastMessage ? (c.canPost ? null : '只能看') : c.canPost ? '群聊' : '群聊 · 只能看',
      unread: c.unreadCount,
      urgent: false,
    })),
    ...conversations.data.items
      .filter((c) => c.status !== 'BLOCKED')
      .map((c) => {
        const asked = c.status === 'PENDING' && c.requestedBy !== me?.id;
        const waiting = c.status === 'PENDING' && c.requestedBy === me?.id;
        return {
          key: `p:${c.id}`,
          kind: 'p' as const,
          id: c.id,
          href: `/messages/p/${c.id}`,
          name: c.displayName,
          group: false,
          secret: false,
          at: c.lastMessage?.createdAt ?? c.lastMessageAt ?? null,
          preview: previewText(c.lastMessage, false),
          note: asked ? '想和你私聊，点开决定' : waiting ? '等对方同意' : null,
          unread: c.unreadCount,
          urgent: asked,
        };
      }),
  ].sort(
    (a, b) =>
      Number(b.urgent) - Number(a.urgent) ||
      (b.at ?? '').localeCompare(a.at ?? '') ||
      a.name.localeCompare(b.name, 'zh-CN'),
  );
  if (!rows.length)
    return (
      <Empty
        art="messages"
        title="还没有聊天"
        body="加入乐团、学习营后，频道会出现在这里。能和谁私聊，按学校、乐团和家长的设置来。"
      />
    );
  const selected = rows.find((r) => r.key === chat) ?? rows[0];
  const renderRowBody = (r: Row) => (
    <>
      <span
        className={clsx(
          'grid size-11 shrink-0 place-items-center bg-surface text-navy',
          r.group ? 'rounded-[4px]' : 'rounded-full font-semibold',
        )}
      >
        {r.secret ? (
          <Lock aria-hidden="true" className="size-5" />
        ) : r.group ? (
          <Users aria-hidden="true" className="size-5" />
        ) : (
          r.name.slice(0, 1)
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline justify-between gap-3">
          <span className="truncate font-semibold">{r.name}</span>
          {r.at && (
            <time className="shrink-0 font-num text-xs text-faint" dateTime={r.at}>
              {stamp(r.at, today)}
            </time>
          )}
        </span>
        <span className="mt-0.5 flex items-center justify-between gap-3">
          <span
            className={clsx(
              'truncate text-sm',
              r.urgent ? 'font-semibold text-teng-deep' : 'text-muted',
            )}
          >
            {r.note && r.urgent ? r.note : r.preview || r.note}
            {r.note && !r.urgent && r.preview && (
              <span className="ml-1.5 text-xs text-faint">· {r.note}</span>
            )}
          </span>
          {r.unread > 0 && (
            <span className="min-w-5 shrink-0 rounded-full bg-zhu px-1.5 text-center font-num text-xs leading-5 text-white">
              {r.unread > 99 ? '99+' : r.unread}
              <span className="sr-only"> 条未读</span>
            </span>
          )}
        </span>
      </span>
    </>
  );

  return (
    <>
      <ul className="divide-y divide-line bg-white lg:hidden">
        {rows.map((r) => (
          <li key={r.key}>
            <Link href={r.href} className="flex items-center gap-3 px-4 py-3.5 active:bg-surface">
              {renderRowBody(r)}
            </Link>
          </li>
        ))}
      </ul>

      <div className="hidden lg:grid lg:grid-cols-[20rem_minmax(0,1fr)] lg:gap-4 lg:px-4">
        <ul className="card-flat max-h-[calc(100dvh-10rem)] divide-y divide-line overflow-y-auto bg-white">
          {rows.map((r) => {
            const active = selected.key === r.key;
            return (
              <li key={r.key}>
                <button
                  type="button"
                  onClick={() =>
                    router.replace(`/messages?chat=${encodeURIComponent(r.key)}`, { scroll: false })
                  }
                  className={clsx(
                    'flex w-full items-center gap-3 border-l-2 px-3.5 py-3 text-left transition-colors',
                    active
                      ? 'border-l-navy bg-surface/75'
                      : 'border-l-transparent hover:bg-surface/40',
                  )}
                >
                  {renderRowBody(r)}
                </button>
              </li>
            );
          })}
        </ul>
        <div className="min-w-0">
          {desktop ? (
            selected.kind === 'c' ? (
              <ChannelThread key={selected.key} id={selected.id} embedded />
            ) : (
              <ConversationThread key={selected.key} id={selected.id} embedded />
            )
          ) : null}
        </div>
      </div>
    </>
  );
}
