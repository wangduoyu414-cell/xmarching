'use client';

import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { CheckCircle2, MessageSquare, PenLine, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call } from '@/lib/client';
import { isSquare, type Post, STATUS_TEXT, useSpaces, when } from '@/lib/community';
import { PERSONA_LABEL } from '@/lib/learn';
import { useMe } from '@/lib/session';

/**
 * 广场（09 §2.2 `/learn/community`）：“关注”看我关注的乐团、分区和问题的新内容，其余按分区看问答。
 * 提问要填结构化背景（声部、水平、场景），老师才好回答。
 */
export function CommunityHome() {
  const { me, loading } = useMe();
  const spaces = useSpaces(me);
  const [tab, setTab] = useState<string>('feed');
  const feed = useQuery({
    queryKey: ['feed'],
    queryFn: () => call(() => api.GET('/api/v1/feed', { params: { query: { pageSize: 30 } } })),
    enabled: Boolean(me) && tab === 'feed',
  });
  const space = spaces.data?.find((s) => s.code === tab);
  const posts = useQuery({
    queryKey: ['space-posts', tab, Boolean(space && isSquare(space))],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/spaces/{code}/posts', {
          params: {
            path: { code: tab },
            // 广场分区只看问答；乐团等内部讨论区的通知、动态也要看到
            query: {
              ...(space && isSquare(space) ? { type: 'QUESTION' as const } : {}),
              pageSize: 30,
            },
          },
        }),
      ),
    enabled: Boolean(me) && Boolean(space),
  });
  const current = tab === 'feed' ? feed : posts;
  const writable = spaces.data?.some((s) => s.canWrite);
  const items = (current.data?.items ?? []) as Post[];

  return (
    <main className="pb-8">
      <AppBar title="社区" />
      {loading ? (
        <Skeleton rows={4} />
      ) : !me ? (
        <LoginCard body="登录后提问、回答，看你关注的乐团和声部有什么新内容。" />
      ) : (
        <>
          <div className="flex items-center gap-2 overflow-x-auto px-4 pt-3">
            {[{ code: 'feed', name: '关注' }, ...(spaces.data ?? [])].map((s) => (
              <button
                key={s.code}
                type="button"
                aria-pressed={tab === s.code}
                onClick={() => setTab(s.code)}
                className={clsx(
                  'h-9 shrink-0 rounded-[3px] px-3 text-sm font-semibold',
                  tab === s.code
                    ? 'bg-navy text-white'
                    : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
                )}
              >
                {s.name}
              </button>
            ))}
          </div>
          {writable && (
            <div className="flex justify-end px-4 pt-3">
              <Link
                href={`/community/ask${space?.canWrite ? `?space=${space.code}` : ''}`}
                className="btn btn-flag btn-sm"
              >
                <PenLine aria-hidden="true" className="size-4" />
                提问
              </Link>
            </div>
          )}
          {spaces.data && !writable && (
            <p className="mx-4 mt-3 rounded-[4px] bg-surface px-4 py-3 text-sm text-muted">
              {me.isMinor
                ? '未成年账号现在只能看和点“有用”，不能在这里发帖或回答。有问题可以先问带队老师。'
                : '你的账号现在不能在社区发帖，可以看和点“有用”。'}
            </p>
          )}
          {current.isPending ? (
            <Skeleton rows={3} />
          ) : current.isError ? (
            <ErrorState error={current.error} retry={() => void current.refetch()} />
          ) : items.length ? (
            <ul className="mt-2 space-y-2 px-4">
              {items.map((post) => (
                <li key={post.id}>
                  <PostRow post={post} />
                </li>
              ))}
            </ul>
          ) : (
            <Empty
              title={
                tab === 'feed'
                  ? '关注流还是空的'
                  : space && !isSquare(space)
                    ? '这里还没有帖子'
                    : '这个分区还没有问题'
              }
              body={
                tab === 'feed'
                  ? '关注乐团、分区或问题后，新内容会出现在这里。先去分区里看看。'
                  : space && !isSquare(space)
                    ? '乐团里的通知和讨论会出现在这里，只有成员看得到。'
                    : '有问题就来问吧，写清声部、水平和场景，老师更好回答。'
              }
            />
          )}
        </>
      )}
    </main>
  );
}

function PostRow({ post }: { post: Post }) {
  const target = post.type === 'ANSWER' && post.parentId ? post.parentId : post.id;
  return (
    <Link href={`/community/q/${target}`} className="card-flat block px-4 py-3">
      <span className="block font-semibold leading-snug">
        {post.title ?? post.body.slice(0, 60)}
      </span>
      <span className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
        <span className="font-semibold text-ink">{post.personaSnapshot.displayName}</span>
        <span>
          {PERSONA_LABEL[post.personaSnapshot.persona as keyof typeof PERSONA_LABEL] ?? ''}
        </span>
        <span>{when(post.createdAt)}</span>
        {post.type === 'QUESTION' && (
          <span className="inline-flex items-center gap-0.5">
            <MessageSquare aria-hidden="true" className="size-3.5" />
            {post.answerCount}
          </span>
        )}
        {post.acceptedAnswerId && (
          <span className="inline-flex items-center gap-0.5 font-semibold text-lv-deep">
            <CheckCircle2 aria-hidden="true" className="size-3.5" />
            已采纳
          </span>
        )}
        {post.expertCheckedAt && (
          <span className="inline-flex items-center gap-0.5 font-semibold text-navy">
            <ShieldCheck aria-hidden="true" className="size-3.5" />
            专家已核对
          </span>
        )}
        {STATUS_TEXT[post.status] && (
          <span className="text-teng-deep">{STATUS_TEXT[post.status]}</span>
        )}
      </span>
    </Link>
  );
}
