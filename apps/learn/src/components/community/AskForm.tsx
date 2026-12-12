'use client';

import { useMutation, useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useDeferredValue, useRef, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { LoginCard, Skeleton } from '@/components/States';
import { api, call, idempotencyKey } from '@/lib/client';
import { ErrorNote } from '@/components/ErrorNote';
import { isSquare, LEVELS, useSpaces } from '@/lib/community';
import { useMe } from '@/lib/session';

/**
 * 提问（09 §3.11：提问要在学堂完成，因为要填结构化背景）：分区就是声部，再选水平、写场景。
 * 打标题时列出相似的问题，先看看有没有人问过。发出去可能要先审核，审核通过才公开。
 */
export function AskForm({ initialSpace }: { initialSpace?: string }) {
  const { me, loading } = useMe();
  const router = useRouter();
  const spaces = useSpaces(me);
  const key = useRef(idempotencyKey());
  const [space, setSpace] = useState(initialSpace ?? '');
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [level, setLevel] = useState<string>('');
  const [scene, setScene] = useState('');
  const typed = useDeferredValue(title.trim());
  const similar = useQuery({
    queryKey: ['similar', typed],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/questions/similar', { params: { query: { q: typed, pageSize: 5 } } }),
      ),
    enabled: Boolean(me) && typed.length >= 4,
    staleTime: 60_000,
  });
  const writable = (spaces.data ?? []).filter((s) => s.canWrite);
  const chosen = writable.find((s) => s.code === space) ?? writable[0];
  const ask = useMutation({
    mutationFn: () =>
      call(() =>
        api.POST('/api/v1/posts', {
          params: { header: { 'Idempotency-Key': key.current } },
          body: {
            spaceId: chosen!.id,
            type: 'QUESTION',
            title: title.trim(),
            body: body.trim(),
            // 广场公开；乐团等内部讨论区只给成员看
            visibility: chosen!.tier === 'PUBLIC' ? 'PUBLIC' : 'TEAM',
            structured: {
              ...(sectionOf(chosen!) ? { sectionCode: sectionOf(chosen!) } : {}),
              ...(level ? { level } : {}),
              ...(scene.trim() ? { scene: scene.trim() } : {}),
            },
          },
        }),
      ),
    onSuccess: (post) => router.replace(`/community/q/${post.id}`),
  });
  const valid = Boolean(chosen && title.trim().length >= 4 && body.trim());

  if (loading || !me || spaces.isPending)
    return (
      <main>
        <AppBar title="提问" back="/community" />
        {loading || me ? (
          <Skeleton rows={4} />
        ) : (
          <LoginCard body="登录后提问。学堂和官网用同一个账号。" />
        )}
      </main>
    );
  if (!chosen)
    return (
      <main>
        <AppBar title="提问" back="/community" />
        <p className="mx-4 mt-4 rounded-[4px] bg-surface px-4 py-4 text-sm leading-relaxed text-muted">
          {me.isMinor
            ? '未成年账号现在不能在社区提问。可以先看看分区里已有的回答，或者问带队老师。'
            : '你的账号现在不能在社区发帖。'}
        </p>
      </main>
    );
  const matches = (similar.data?.items ?? []).filter((q) => q.type === 'QUESTION');

  return (
    <main className="pb-10">
      <AppBar title="提问" back="/community" />
      <form
        className="space-y-5 px-4 pt-4"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) ask.mutate();
        }}
      >
        <fieldset>
          <legend className="text-sm font-semibold">发到哪里</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {writable.map((s) => (
              <button
                key={s.code}
                type="button"
                aria-pressed={chosen?.code === s.code}
                onClick={() => setSpace(s.code)}
                className={clsx(
                  'h-9 rounded-[3px] px-3 text-sm font-semibold',
                  chosen?.code === s.code
                    ? 'bg-navy text-white'
                    : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
                )}
              >
                {s.name}
              </button>
            ))}
          </div>
        </fieldset>
        <label className="block text-sm font-semibold">
          问题
          <input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={120}
            placeholder="一句话说清楚，例如：行进时预备拍总是抢，怎么练？"
            className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 text-base font-normal"
          />
        </label>
        {matches.length > 0 && (
          <div className="rounded-[4px] bg-surface px-4 py-3">
            <p className="text-sm font-semibold">相似的问题，先看看</p>
            <ul className="mt-2 space-y-1.5">
              {matches.map((q) => (
                <li key={q.id}>
                  <Link
                    href={`/community/q/${q.id}`}
                    className="text-sm text-navy underline underline-offset-4"
                  >
                    {q.title}
                  </Link>
                  <span className="ml-1 text-xs text-muted">{q.answerCount} 个回答</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <label className="block text-sm font-semibold">
          详细说说
          <textarea
            value={body}
            onChange={(event) => setBody(event.target.value)}
            rows={5}
            maxLength={5000}
            placeholder="练了多久、在什么情况下出问题、试过什么办法。"
            className="mt-1 block w-full resize-y rounded-[3px] bg-surface px-3 py-2 text-base font-normal"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="text-sm font-semibold">
            水平
            <select
              value={level}
              onChange={(event) => setLevel(event.target.value)}
              className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-2 text-base font-normal"
            >
              <option value="">不填</option>
              {LEVELS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </label>
          <label className="text-sm font-semibold">
            场景
            <input
              value={scene}
              onChange={(event) => setScene(event.target.value)}
              maxLength={40}
              placeholder="例如：室外合奏"
              className="mt-1 block h-11 w-full rounded-[3px] bg-surface px-3 text-base font-normal"
            />
          </label>
        </div>
        {ask.isError && <ErrorNote error={ask.error} className="text-sm text-zhu" />}
        <button
          type="submit"
          disabled={!valid || ask.isPending}
          className="btn btn-flag disabled:opacity-50"
        >
          {ask.isPending ? '发布中…' : '发布问题'}
        </button>
        <p className="text-xs text-muted">
          {isSquare(chosen) ? '发出的问题可能先审核，通过后公开。' : '这个讨论区只有成员看得到。'}
        </p>
      </form>
    </main>
  );
}

/** 广场分区按声部分；结构化背景里记声部代码，乐团讨论区不记 */
function sectionOf(s: { code: string; kind: string; sectionCode?: string }) {
  return (
    s.sectionCode ?? (s.kind === 'SQUARE_SECTION' && s.code !== 'general' ? s.code : undefined)
  );
}
