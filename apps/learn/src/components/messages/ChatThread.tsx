'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Lock, SendHorizontal } from 'lucide-react';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, idempotencyKey } from '@/lib/client';
import {
  imErrorText,
  type Message,
  messageNote,
  stamp,
  type Target,
  todayKey,
  useConversations,
  useMessages,
} from '@/lib/im';
import { useMe } from '@/lib/session';

const DATE = new Intl.DateTimeFormat('zh-CN', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});

/** 频道群聊：成员能看；能不能发由频道设置和禁言决定。保密频道加水印、不能下载转发、到期收回。 */
export function ChannelThread({ id, embedded = false }: { id: string; embedded?: boolean }) {
  const { me, loading } = useMe();
  const channel = useQuery({
    queryKey: ['im', 'channel', id],
    queryFn: () => call(() => api.GET('/api/v1/im/channels/{id}', { params: { path: { id } } })),
    enabled: Boolean(me),
  });
  if (loading) return <Skeleton />;
  if (!me) return <LoginCard body="登录后查看频道消息。" />;
  if (channel.isError)
    return embedded ? (
      <div className="p-4">
        <ErrorState error={channel.error} retry={() => void channel.refetch()} />
      </div>
    ) : (
      <main>
        <AppBar title="频道" back="/messages" />
        <ErrorState error={channel.error} retry={() => void channel.refetch()} />
      </main>
    );
  if (!channel.data) return <Skeleton />;
  const c = channel.data;
  const secret = c.tier === 'CONFIDENTIAL';
  return (
    <Thread
      embedded={embedded}
      title={c.name}
      target={{ channelId: id }}
      canSend={c.canPost && c.status === 'ACTIVE'}
      closedText={c.status === 'ACTIVE' ? '这个频道你只能看，不能发言。' : '这个频道已经归档。'}
      watermark={secret ? c.watermark : undefined}
      banner={
        secret ? (
          <p className="flex gap-2 bg-navy px-4 py-2.5 text-xs leading-relaxed text-white">
            <Lock aria-hidden="true" className="mt-0.5 size-3.5 shrink-0" />
            <span>
              保密频道：消息带水印，不能下载、转发
              {c.expiresAt ? `，${DATE.format(new Date(c.expiresAt))}到期收回` : ''}
              ；查看会留下记录。
            </span>
          </p>
        ) : null
      }
    />
  );
}

/** 私聊：对方同意后才能聊（不同校、不同团时按“加好友”设置）；收到请求的一方可以同意或屏蔽 */
export function ConversationThread({ id, embedded = false }: { id: string; embedded?: boolean }) {
  const { me, loading } = useMe();
  const queryClient = useQueryClient();
  const conversations = useConversations(me);
  const decide = useMutation({
    mutationFn: ({ action, version }: { action: 'ACCEPT' | 'BLOCK'; version: number }) =>
      call(() =>
        api.PATCH('/api/v1/im/conversations/{id}', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { action, version },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['im', 'conversations'] }),
  });
  if (loading) return <Skeleton />;
  if (!me) return <LoginCard body="登录后查看私聊。" />;
  if (conversations.isError)
    return embedded ? (
      <div className="p-4">
        <ErrorState error={conversations.error} retry={() => void conversations.refetch()} />
      </div>
    ) : (
      <main>
        <AppBar title="私聊" back="/messages" />
        <ErrorState error={conversations.error} retry={() => void conversations.refetch()} />
      </main>
    );
  if (!conversations.data) return <Skeleton />;
  const c = conversations.data.items.find((x) => x.id === id);
  if (!c)
    return embedded ? (
      <p className="px-4 py-10 text-center text-sm text-muted">没有找到这段私聊。</p>
    ) : (
      <main>
        <AppBar title="私聊" back="/messages" />
        <p className="px-4 py-10 text-center text-sm text-muted">没有找到这段私聊。</p>
      </main>
    );
  const asked = c.status === 'PENDING' && c.requestedBy !== me.id;
  const waiting = c.status === 'PENDING' && c.requestedBy === me.id;
  return (
    <Thread
      embedded={embedded}
      title={c.displayName}
      target={{ conversationId: id }}
      canSend={c.status === 'ACTIVE'}
      emptyText={waiting ? '已发出私聊请求，对方同意后就能聊。' : undefined}
      closedText={
        c.status === 'BLOCKED'
          ? '这段私聊已屏蔽，双方都不能再发消息。'
          : asked
            ? ''
            : '对方同意后才能发消息。'
      }
      banner={
        asked ? (
          <div className="border-b border-line bg-white px-4 py-3">
            <p className="text-sm">
              <b>{c.displayName}</b> 想和你私聊。同意后你们可以互发消息；屏蔽后对方不能再找你。
            </p>
            <div className="mt-2 flex gap-2">
              <button
                type="button"
                disabled={decide.isPending}
                onClick={() => decide.mutate({ action: 'ACCEPT', version: c.version })}
                className="btn btn-flag btn-sm"
              >
                同意
              </button>
              <button
                type="button"
                disabled={decide.isPending}
                onClick={() => decide.mutate({ action: 'BLOCK', version: c.version })}
                className="btn btn-ghost btn-sm"
              >
                屏蔽
              </button>
            </div>
            {decide.isError && <p className="mt-2 text-sm text-zhu">{imErrorText(decide.error)}</p>}
          </div>
        ) : null
      }
    />
  );
}

function Thread({
  title,
  target,
  canSend,
  closedText,
  banner,
  watermark,
  emptyText = '还没有消息。',
  embedded = false,
}: {
  title: string;
  target: Target;
  canSend: boolean;
  closedText: string;
  banner: ReactNode;
  watermark?: string;
  emptyText?: string;
  embedded?: boolean;
}) {
  const { me } = useMe();
  const queryClient = useQueryClient();
  const messages = useMessages(target, Boolean(me));
  const end = useRef<HTMLDivElement>(null);
  const last = messages.data?.items.at(-1)?.id;
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [last]);

  // 看到哪条就标到哪条（FR-50）：只标已经显示出来的最后一条，之后到的消息仍算未读
  const channelId = 'channelId' in target ? target.channelId : undefined;
  const conversationId = 'conversationId' in target ? target.conversationId : undefined;
  const marked = useRef<string | null>(null);
  // 页面在后台时不标；切回来再标
  const [visible, setVisible] = useState(
    () => typeof document === 'undefined' || document.visibilityState === 'visible',
  );
  useEffect(() => {
    const onChange = () => setVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, []);
  useEffect(() => {
    if (!me || !last || !visible || marked.current === last) return;
    marked.current = last;
    call(() =>
      api.POST('/api/v1/im/read', {
        params: { header: { 'Idempotency-Key': idempotencyKey() } },
        body: { channelId, conversationId, lastMessageId: last },
      }),
    ).then(
      () => {
        void queryClient.invalidateQueries({ queryKey: ['im', 'unread'] });
        void queryClient.invalidateQueries({ queryKey: ['im', 'channels'] });
        void queryClient.invalidateQueries({ queryKey: ['im', 'conversations'] });
      },
      () => {
        marked.current = null;
      },
    );
  }, [me, last, visible, channelId, conversationId, queryClient]);
  const today = todayKey();

  const content = (
    <>
      {embedded ? (
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-line bg-white px-4">
          <h2 className="title truncate text-base">{title}</h2>
        </header>
      ) : (
        <AppBar title={title} back="/messages" />
      )}
      {banner}
      <div className={clsx('relative flex-1 px-4 py-3', embedded && 'overflow-y-auto')}>
        {watermark && <Watermark text={watermark} />}
        {messages.isPending ? (
          <Skeleton />
        ) : messages.isError ? (
          <ErrorState error={messages.error} retry={() => void messages.refetch()} />
        ) : messages.data.items.length ? (
          <ul className="relative space-y-3">
            {messages.data.total > messages.data.items.length && (
              <li className="text-center text-xs text-faint">只显示最近 50 条</li>
            )}
            {messages.data.items.map((m) => (
              <Bubble key={m.id} m={m} mine={m.senderId === me?.id} today={today} />
            ))}
          </ul>
        ) : (
          <p className="relative py-10 text-center text-sm text-muted">{emptyText}</p>
        )}
        <div ref={end} />
      </div>
      {canSend ? (
        <Composer target={target} embedded={embedded} />
      ) : (
        closedText && (
          <p
            className={clsx(
              'border-t border-line bg-white px-4 py-3 text-center text-sm text-muted',
              !embedded && 'sticky bottom-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))]',
            )}
          >
            {closedText}
          </p>
        )
      )}
    </>
  );

  if (embedded) {
    return (
      <section
        aria-label={title}
        className="card-flat flex h-[calc(100dvh-10rem)] min-h-[28rem] flex-col overflow-hidden bg-paper"
      >
        {content}
      </section>
    );
  }

  return <main className="flex min-h-dvh flex-col">{content}</main>;
}

function Bubble({ m, mine, today }: { m: Message; mine: boolean; today: string }) {
  const queryClient = useQueryClient();
  const recall = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/im/messages/{id}/recall', {
          params: { path: { id: m.id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { version: m.version },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['im', 'messages'] }),
  });
  const note = mine ? messageNote(m) : null;
  return (
    <li className={clsx('flex flex-col', mine ? 'items-end' : 'items-start')}>
      <span className="text-xs text-faint">
        {!mine && <span className="mr-1.5 font-semibold text-muted">{m.displayName}</span>}
        <time dateTime={m.createdAt}>{stamp(m.createdAt, today)}</time>
      </span>
      <p
        className={clsx(
          'mt-1 max-w-[80%] whitespace-pre-wrap break-words rounded-[4px] px-3 py-2 leading-relaxed',
          mine ? 'bg-navy text-white' : 'bg-white shadow-[0_0_0_1px_var(--color-line)]',
          m.status === 'BLOCKED' && 'opacity-60',
        )}
      >
        {m.text}
      </p>
      {(note || (mine && m.status !== 'BLOCKED')) && (
        <span className="mt-0.5 flex items-center gap-2 text-xs">
          {note && (
            <span className={m.status === 'BLOCKED' ? 'text-zhu' : 'text-teng-deep'}>{note}</span>
          )}
          {mine && m.status !== 'BLOCKED' && (
            <button
              type="button"
              disabled={recall.isPending}
              onClick={() => recall.mutate()}
              className="h-6 text-muted underline underline-offset-2"
            >
              撤回
            </button>
          )}
          {recall.isError && <span className="text-zhu">{imErrorText(recall.error)}</span>}
        </span>
      )}
    </li>
  );
}

function Composer({ target, embedded = false }: { target: Target; embedded?: boolean }) {
  const queryClient = useQueryClient();
  const [text, setText] = useState('');
  const key = useRef(idempotencyKey());
  const send = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/im/messages', {
          params: { header: { 'Idempotency-Key': key.current } },
          body: { ...target, kind: 'TEXT', text: text.trim() },
        }),
      ),
    onSuccess: () => {
      setText('');
      key.current = idempotencyKey();
      void queryClient.invalidateQueries({ queryKey: ['im', 'messages'] });
      void queryClient.invalidateQueries({ queryKey: ['im', 'conversations'] });
    },
  });
  return (
    <form
      className={clsx(
        'border-t border-line bg-white px-3 pt-2',
        embedded ? 'pb-2' : 'sticky bottom-0 pb-[calc(0.5rem+env(safe-area-inset-bottom))]',
      )}
      onSubmit={(event) => {
        event.preventDefault();
        if (text.trim()) send.mutate();
      }}
    >
      {send.isError && <p className="px-1 pb-1.5 text-sm text-zhu">{imErrorText(send.error)}</p>}
      <div className="flex items-end gap-2">
        <textarea
          value={text}
          onChange={(event) => setText(event.target.value)}
          rows={1}
          maxLength={2000}
          aria-label="消息"
          placeholder="说点什么"
          className="max-h-32 min-h-11 flex-1 resize-none rounded-[3px] bg-surface px-3 py-2.5 text-base"
        />
        <button
          type="submit"
          aria-label="发送"
          disabled={!text.trim() || send.isPending}
          className="grid size-11 shrink-0 place-items-center rounded-[3px] bg-navy text-white disabled:opacity-40"
        >
          <SendHorizontal aria-hidden="true" className="size-5" />
        </button>
      </div>
    </form>
  );
}

/** 保密频道的水印：铺满消息区，斜排、很淡，不挡点击 */
function Watermark({ text }: { text: string }) {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 select-none overflow-hidden"
    >
      <div className="absolute -inset-1/2 flex -rotate-[24deg] flex-wrap content-start gap-x-16 gap-y-14 text-sm text-navy/[0.07]">
        {Array.from({ length: 80 }, (_, i) => (
          <span key={i} className="whitespace-nowrap">
            {text}
          </span>
        ))}
      </div>
    </div>
  );
}
