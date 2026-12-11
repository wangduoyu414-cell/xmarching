'use client';

import { useQuery } from '@tanstack/react-query';
import { CheckCircle2, MessageSquare, PenLine, ShieldCheck } from 'lucide-react';
import Link from 'next/link';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call } from '@/lib/client';
import { CIRCLE_KIND, isSquare, type Post, STATUS_TEXT, useSpaces, when } from '@/lib/community';
import { PERSONA_LABEL } from '@/lib/learn';
import { useMe } from '@/lib/session';
import { SpaceReviewEntry } from './ModerationEntry';

/**
 * 一个讨论区（我的圈子）：乐团、学校、声部、学习营的通知和讨论，只有成员看得到；
 * 广场分区只列问答。
 */
export function SpacePosts({ code }: { code: string }) {
  const { me, loading } = useMe();
  const spaces = useSpaces(me);
  const space = spaces.data?.find((s) => s.code === code);
  const square = Boolean(space && isSquare(space));
  const posts = useQuery({
    queryKey: ['space-posts', code, square],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/spaces/{code}/posts', {
          params: {
            path: { code },
            query: { ...(square ? { type: 'QUESTION' as const } : {}), pageSize: 30 },
          },
        }),
      ),
    enabled: Boolean(me) && Boolean(space),
  });
  const items = (posts.data?.items ?? []) as Post[];

  if (loading || (me && spaces.isPending)) return <Skeleton rows={4} />;
  if (!me) return <LoginCard body="登录后看乐团、学校里的讨论。" />;
  return (
    <main className="pb-8">
      <AppBar
        title={space?.name ?? '讨论区'}
        back="/community"
        right={
          space?.canWrite ? (
            <Link href={`/community/ask?space=${code}`} className="btn btn-flag btn-sm mr-2">
              <PenLine aria-hidden="true" className="size-4" />
              提问
            </Link>
          ) : null
        }
      />
      {spaces.isError ? (
        <ErrorState error={spaces.error} retry={() => void spaces.refetch()} />
      ) : !space ? (
        <Empty title="进不了这个讨论区" body="可能已经归档，或者你不在这个乐团、学校里了。" />
      ) : (
        <>
          <p className="px-4 pt-3 text-xs text-muted">
            {CIRCLE_KIND[space.kind] ? `${CIRCLE_KIND[space.kind]} · ` : ''}
            {space.tier === 'PUBLIC' ? '公开' : '只有成员看得到'}
          </p>
          {space.canModerate && <SpaceReviewEntry space={space} />}
          {posts.isPending ? (
            <Skeleton rows={3} />
          ) : posts.isError ? (
            <ErrorState error={posts.error} retry={() => void posts.refetch()} />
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
              title="这里还没有帖子"
              body={
                square
                  ? '有问题就来问吧，写清声部、水平和场景，老师更好回答。'
                  : '乐团里的通知和讨论会出现在这里，只有成员看得到。'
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
      {post.topAnswer && (
        <span className="mt-1.5 block border-l-2 border-teng pl-2.5 text-sm text-muted">
          <span className="line-clamp-2">
            <b className="font-semibold text-ink">{post.topAnswer.displayName}：</b>
            {post.topAnswer.excerpt}
          </span>
        </span>
      )}
      <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted">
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
          <span className="text-teng-text">{STATUS_TEXT[post.status]}</span>
        )}
      </span>
    </Link>
  );
}
