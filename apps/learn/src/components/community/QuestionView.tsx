'use client';

import { useCommunityWrites } from '@/lib/features';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  BookOpen,
  CheckCircle2,
  Flag,
  MessageCircle,
  ShieldCheck,
  ThumbsUp,
  Trash2,
  UsersRound,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { ErrorNote } from '@/components/ErrorNote';
import {
  CIRCLE_KIND,
  isSquare,
  type Post,
  REPORT_REASONS,
  STATUS_TEXT,
  useSpaces,
  when,
} from '@/lib/community';
import { imErrorText } from '@/lib/im';
import { PERSONA_LABEL, sectionLabel } from '@/lib/learn';
import { siteHref, useMe } from '@/lib/session';
import { useConfirm } from '@xmarching/community-ui';

/**
 * 问题（参与视图，09 §2.2 `/learn/community/q/[id]`）：结构化背景、回答按“采纳在前、有用数在后”，
 * 每个回答带身份条。可以写回答、点“有用”；提问人可以采纳；看到不合适的内容可以举报。
 */
export function QuestionView({ id }: { id: string }) {
  const { me, loading } = useMe();
  const router = useRouter();
  const queryClient = useQueryClient();
  const question = useQuery({
    queryKey: ['post', id],
    queryFn: () => call(() => api.GET('/api/v1/posts/{id}', { params: { path: { id } } })),
    enabled: Boolean(me),
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['post', id] });
  const accept = useMutation({
    mutationFn: (answerId: string) =>
      call(() =>
        api.POST('/api/v1/posts/{id}/accept/{answerId}', {
          params: { path: { id, answerId }, header: { 'Idempotency-Key': idempotencyKey() } },
        }),
      ),
    onSuccess: refresh,
  });

  const spaces = useSpaces(me);
  const queryTitle = (question.data?.title ?? '').trim();
  const similar = useQuery({
    queryKey: ['similar', id, queryTitle],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/questions/similar', {
          params: { query: { q: queryTitle.slice(0, 60), pageSize: 6 } },
        }),
      ),
    enabled: Boolean(me) && queryTitle.length >= 2,
    staleTime: 60_000,
  });
  const relatedCards = useQuery({
    queryKey: ['post-cards', id],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/posts/{id}/cards', {
          params: { path: { id }, query: { lang: 'zh-CN' } },
        }),
      ),
    enabled: Boolean(me),
    staleTime: 60_000,
  });

  if (loading) return <Skeleton rows={4} />;
  if (!me) return <LoginCard body="登录后回答问题、点“有用”。" />;
  if (question.isError)
    return (
      <main>
        <AppBar title="问题" back="/community" />
        <ErrorState error={question.error} retry={() => void question.refetch()} />
      </main>
    );
  if (!question.data) return <Skeleton rows={4} />;
  const q = question.data;
  const isQuestion = q.type === 'QUESTION';
  const title = isQuestion ? '问题' : '帖子';
  const answers = [...q.answers].sort(
    (a, b) =>
      Number(b.id === q.acceptedAnswerId) - Number(a.id === q.acceptedAnswerId) ||
      b.usefulCount - a.usefulCount,
  );
  const background = [
    q.structured?.sectionCode && sectionLabel(q.structured.sectionCode),
    q.structured?.level,
    q.structured?.scene,
  ].filter(Boolean);
  const similarItems = (similar.data?.items ?? [])
    .filter((item) => item.id !== q.id && item.type === 'QUESTION')
    .slice(0, 5);
  const circles = (spaces.data ?? []).filter((s) => !isSquare(s));

  return (
    <main className="pb-10">
      <AppBar title={title} back="/community" />
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_19rem] lg:items-start lg:gap-6">
        <div className="min-w-0">
          <article className="px-4 pt-4">
            {q.title && <h1 className="title text-[1.375rem] leading-snug">{q.title}</h1>}
            <Author post={q} canMessage={!me.isMinor && q.authorUserId !== me.id} />
            {background.length > 0 && (
              <p className="mt-2 flex flex-wrap gap-1.5">
                {background.map((v) => (
                  <span key={String(v)} className="tag">
                    {v}
                  </span>
                ))}
              </p>
            )}
            <p className="mt-3 whitespace-pre-line leading-relaxed">{q.body}</p>
            <StatusLine post={q} own={q.authorUserId === me.id} className="mt-2 text-sm" />
            {q.expertCheckedAt && (
              <p className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-navy">
                <ShieldCheck aria-hidden="true" className="size-4" />
                专家已核对
              </p>
            )}
            <Actions
              post={q}
              own={q.authorUserId === me.id}
              onRemoved={() => router.replace('/community')}
              className="mt-3"
            />
          </article>

          {isQuestion && (
            <section className="mt-6 px-4">
              <h2 className="title text-[1.0625rem]">
                回答{' '}
                <span className="font-num text-sm font-normal text-muted">{q.answerCount}</span>
              </h2>
              {answers.length ? (
                <ul className="mt-2 space-y-2">
                  {answers.map((a) => (
                    <li key={a.id} className="card-flat px-4 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <Author post={a} canMessage={!me.isMinor && a.authorUserId !== me.id} />
                        {a.id === q.acceptedAnswerId ? (
                          <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-lv-deep">
                            <CheckCircle2 aria-hidden="true" className="size-4" />
                            已采纳
                          </span>
                        ) : (
                          q.canAccept &&
                          a.status === 'PUBLISHED' && (
                            <button
                              type="button"
                              disabled={accept.isPending}
                              onClick={() => accept.mutate(a.id)}
                              className="h-8 shrink-0 text-sm font-semibold text-navy"
                            >
                              采纳
                            </button>
                          )
                        )}
                      </div>
                      <p className="mt-2 whitespace-pre-line leading-relaxed">{a.body}</p>
                      <StatusLine
                        post={a}
                        own={a.authorUserId === me.id}
                        className="mt-1 text-xs"
                      />
                      <Actions
                        post={a}
                        own={a.authorUserId === me.id}
                        onRemoved={refresh}
                        className="mt-2"
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-2 text-sm text-muted">还没有回答。</p>
              )}
              {accept.isError && <p className="mt-2 text-sm text-zhu">{errorText(accept.error)}</p>}
            </section>
          )}

          {q.canReply ? (
            <Answer questionId={q.id} onDone={refresh} />
          ) : (
            isQuestion &&
            q.status === 'PUBLISHED' && (
              <p className="mx-4 mt-6 rounded-[4px] bg-surface px-4 py-3 text-sm text-muted">
                {me.isMinor
                  ? '未成年账号现在不能回答，可以点“有用”。有问题可以先问带队老师。'
                  : '你现在不能在这个分区回答。'}
              </p>
            )
          )}
        </div>

        <aside
          aria-label="相关知识卡与问题"
          className="mt-6 space-y-4 px-4 lg:sticky lg:top-16 lg:mt-0 lg:px-0 lg:pr-4 lg:pt-4"
        >
          {(relatedCards.data?.length ?? 0) > 0 && (
            <section className="card-flat px-4 py-3.5">
              <h2 className="title flex items-center gap-1.5 text-sm text-navy">
                <BookOpen aria-hidden="true" className="size-4" />
                相关知识卡
              </h2>
              <ul className="mt-2.5 divide-y divide-line">
                {relatedCards.data!.map((card) => (
                  <li key={card.id} className="py-2 first:pt-0 last:pb-0">
                    <a
                      href={siteHref(`/community/cards/${card.slug}`)}
                      className="block text-sm font-medium leading-snug text-ink hover:text-navy"
                    >
                      {card.title}
                    </a>
                    {card.summary && (
                      <p className="mt-0.5 line-clamp-2 text-xs text-muted">{card.summary}</p>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}
          {similarItems.length > 0 && (
            <section className="card-flat px-4 py-3.5">
              <h2 className="title text-sm text-navy">相似问题</h2>
              <ul className="mt-2.5 divide-y divide-line">
                {similarItems.map((item) => (
                  <li key={item.id} className="py-2 first:pt-0 last:pb-0">
                    <Link
                      href={`/community/q/${item.id}`}
                      className="block text-sm font-medium leading-snug text-ink hover:text-navy"
                    >
                      {item.title}
                    </Link>
                    <p className="mt-0.5 text-xs text-faint">
                      {item.answerCount} 个回答
                      {item.acceptedAnswerId ? ' · 已有采纳' : ''}
                    </p>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {circles.length > 0 && (
            <section className="card-flat hidden px-4 py-3.5 lg:block">
              <h2 className="title text-sm text-navy">我的圈子</h2>
              <ul className="mt-2 divide-y divide-line">
                {circles.slice(0, 6).map((c) => (
                  <li key={c.id}>
                    <Link
                      href={`/community/s/${c.code}`}
                      className="flex items-center justify-between gap-2 py-2 text-sm hover:text-navy"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <UsersRound aria-hidden="true" className="size-4 shrink-0 text-navy" />
                        <span className="truncate">{c.name}</span>
                      </span>
                      {CIRCLE_KIND[c.kind] && (
                        <span className="shrink-0 text-xs text-faint">{CIRCLE_KIND[c.kind]}</span>
                      )}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </aside>
      </div>
    </main>
  );
}

function Author({ post, canMessage }: { post: Post; canMessage: boolean }) {
  const s = post.personaSnapshot;
  return (
    <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm">
      <span className="font-semibold">{s.displayName}</span>
      <span className="tag">
        {PERSONA_LABEL[s.persona as keyof typeof PERSONA_LABEL] ?? s.persona}
      </span>
      {s.verificationStatus === 'VERIFIED' && (
        <span className="text-xs font-semibold text-lv-deep">已认证</span>
      )}
      <span className="text-xs text-faint">{when(post.createdAt)}</span>
      {canMessage && <MessageButton userId={post.authorUserId} />}
    </p>
  );
}

/** 私信：先开会话（不同校、不同团时可能要对方同意），能不能聊由后端按开关判断 */
function MessageButton({ userId }: { userId: string }) {
  const router = useRouter();
  const open = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/im/conversations', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { userId },
        }),
      ),
    onSuccess: (c) => router.push(`/messages/p/${c.id}`),
  });
  return (
    <>
      <button
        type="button"
        disabled={open.isPending}
        onClick={() => open.mutate()}
        className="inline-flex h-7 items-center gap-1 text-xs font-semibold text-navy"
      >
        <MessageCircle aria-hidden="true" className="size-3.5" />
        私信
      </button>
      {open.isError && (
        <span className="basis-full text-xs text-zhu">{imErrorText(open.error)}</span>
      )}
    </>
  );
}

/** 审核中、被隐藏的说明；自己的帖子链到审核记录，可以申诉 */
function StatusLine({ post, own, className }: { post: Post; own: boolean; className: string }) {
  if (!STATUS_TEXT[post.status]) return null;
  return (
    <p className={`${className} text-teng-text`}>
      {STATUS_TEXT[post.status]}
      {own && post.moderationCaseId && (
        <Link
          href={`/me/moderation#${post.moderationCaseId}`}
          className="ml-2 text-navy underline underline-offset-2"
        >
          审核详情
        </Link>
      )}
    </p>
  );
}

/** 帖子下的操作：别人的帖子点“有用”、举报；自己的帖子只看有用数，可以删除 */
function Actions({
  post,
  own,
  onRemoved,
  className,
}: {
  post: Post;
  own: boolean;
  onRemoved: () => void;
  className: string;
}) {
  const canWrite = useCommunityWrites();
  return (
    <div className={`flex flex-wrap items-center gap-x-4 ${className}`}>
      {own ? (
        post.usefulCount > 0 && (
          <span className="inline-flex h-8 items-center gap-1 text-sm text-muted">
            <ThumbsUp aria-hidden="true" className="size-4" />
            有用 <span className="font-num">{post.usefulCount}</span>
          </span>
        )
      ) : (
        <>
          {canWrite && <Useful post={post} />}
          <Report targetId={post.id} />
        </>
      )}
      {post.canEdit && <Remove post={post} onRemoved={onRemoved} />}
    </div>
  );
}

function Remove({ post, onRemoved }: { post: Post; onRemoved: () => void }) {
  const confirm = useConfirm();
  const remove = useMutation({
    mutationFn: () =>
      call(() =>
        api.DELETE('/api/v1/posts/{id}', {
          params: { path: { id: post.id }, header: { 'Idempotency-Key': idempotencyKey() } },
        }),
      ),
    onSuccess: onRemoved,
  });
  return (
    <>
      <button
        type="button"
        disabled={remove.isPending}
        onClick={async () => {
          if (
            await confirm({
              title: post.type === 'QUESTION' ? '删除这个问题？' : '删除这条回答？',
              body: post.type === 'QUESTION' ? '回答也会一起看不到。' : undefined,
              confirmText: '删除',
              tone: 'danger',
            })
          )
            remove.mutate();
        }}
        className="inline-flex h-8 items-center gap-1 text-sm text-muted"
      >
        <Trash2 aria-hidden="true" className="size-4" />
        删除
      </button>
      {remove.isError && <span className="text-xs text-zhu">{errorText(remove.error)}</span>}
    </>
  );
}

/** “有用”：点一下加一，再点取消；进来时按 viewerReactions 显示自己点过没有，计数用后端返回的数 */
function Useful({ post }: { post: Post }) {
  const [state, setState] = useState<{ active: boolean; count: number } | null>(null);
  const active = state?.active ?? post.viewerReactions.includes('USEFUL');
  const count = state?.count ?? post.usefulCount;
  const toggle = useMutation({
    mutationFn: (on: boolean) =>
      call(() =>
        (on ? api.POST : api.DELETE)('/api/v1/reactions', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { targetType: 'POST', targetId: post.id, kind: 'USEFUL' },
        }),
      ),
    onSuccess: (r) => setState({ active: r.active, count: r.count }),
  });
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={toggle.isPending}
      onClick={() => toggle.mutate(!active)}
      className={
        active
          ? 'inline-flex h-8 items-center gap-1 text-sm font-semibold text-navy'
          : 'inline-flex h-8 items-center gap-1 text-sm text-muted'
      }
    >
      <ThumbsUp aria-hidden="true" className="size-4" />
      有用 {count > 0 && <span className="font-num">{count}</span>}
      {toggle.isError && (
        <span className="ml-1 text-xs font-normal text-zhu">{errorText(toggle.error)}</span>
      )}
    </button>
  );
}

function Report({ targetId }: { targetId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<string>(REPORT_REASONS[0]);
  const [detail, setDetail] = useState('');
  const report = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/reports', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: {
            targetType: 'POST',
            targetId,
            reason,
            ...(detail.trim() ? { detail: detail.trim() } : {}),
          },
        }),
      ),
    onSuccess: () => setOpen(false),
  });
  if (report.isSuccess)
    return (
      <span className="inline-flex h-8 items-center text-xs text-muted">已举报，运营会处理</span>
    );
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-8 items-center gap-1 text-sm text-muted"
      >
        <Flag aria-hidden="true" className="size-4" />
        举报
      </button>
      {open && (
        <div className="basis-full rounded-[4px] bg-surface px-3 py-3">
          <select
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            aria-label="举报原因"
            className="h-10 w-full rounded-[3px] bg-card px-2 text-base"
          >
            {REPORT_REASONS.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
          <input
            value={detail}
            onChange={(event) => setDetail(event.target.value)}
            placeholder="补充说明（可不填）"
            maxLength={200}
            className="mt-2 h-10 w-full rounded-[3px] bg-card px-3 text-base"
          />
          {report.isError && <p className="mt-2 text-sm text-zhu">{errorText(report.error)}</p>}
          <button
            type="button"
            disabled={report.isPending}
            onClick={() => report.mutate()}
            className="btn btn-ghost btn-sm mt-2"
          >
            提交举报
          </button>
        </div>
      )}
    </>
  );
}

function Answer({ questionId, onDone }: { questionId: string; onDone: () => void }) {
  const key = useRef(idempotencyKey());
  const [body, setBody] = useState('');
  const send = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/posts/{id}/answers', {
          params: { path: { id: questionId }, header: { 'Idempotency-Key': key.current } },
          body: { body: body.trim() },
        }),
      ),
    onSuccess: () => {
      setBody('');
      key.current = idempotencyKey();
      onDone();
    },
  });
  return (
    <section className="mt-6 px-4">
      <form
        className="card px-4 py-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (body.trim()) send.mutate();
        }}
      >
        <label htmlFor="answer" className="title text-base">
          写回答
        </label>
        <textarea
          id="answer"
          value={body}
          onChange={(event) => setBody(event.target.value)}
          rows={4}
          maxLength={5000}
          placeholder="说说你的做法和理由；涉及示范的，可以写清第几拍。"
          className="mt-2 block w-full resize-y rounded-[3px] bg-surface px-3 py-2 text-base"
        />
        {send.isError && <ErrorNote error={send.error} className="mt-2 text-sm text-zhu" />}
        <button
          type="submit"
          disabled={!body.trim() || send.isPending}
          className="btn btn-flag mt-3 disabled:opacity-50"
        >
          {send.isPending ? '发布中…' : '发布回答'}
        </button>
        <p className="mt-2 text-xs text-muted">回答可能先审核，通过后公开。</p>
      </form>
    </section>
  );
}
