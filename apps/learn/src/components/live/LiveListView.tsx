'use client';

import { clsx } from 'clsx';
import { CalendarClock, ChevronRight, PlayCircle, Radio, UserRound } from 'lucide-react';
import Link from 'next/link';
import { type CSSProperties, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { ClassNoticeButton } from '@/components/teach/ClassNoticeSheet';
import type { Me } from '@/lib/client';
import {
  isLiveStaff,
  LIVE_STATUS,
  type LiveSession,
  liveHostName,
  liveWindow,
  SCOPE_LABEL,
  useLiveList,
} from '@/lib/live';
import { useMe } from '@/lib/session';

type Filter = 'ALL' | 'LIVE' | 'SCHEDULED' | 'REPLAY_READY' | 'MISSED';

const FILTERS: { key: Filter; label: string }[] = [
  { key: 'ALL', label: '全部' },
  { key: 'LIVE', label: '正在直播' },
  { key: 'SCHEDULED', label: '即将开始' },
  { key: 'REPLAY_READY', label: '可看回放' },
  { key: 'MISSED', label: '过期未开播' },
];

const STATUS_ORDER: Record<LiveSession['status'], number> = {
  LIVE: 0,
  SCHEDULED: 1,
  REPLAY_READY: 2,
  ENDED: 3,
  MISSED: 4,
  CANCELLED: 5,
};

/** 直播课表（`/learn/live`）：正在直播置顶，其次待开始与可回放场次 */
export function LiveListView() {
  const { me, loading } = useMe();
  const [filter, setFilter] = useState<Filter>('ALL');
  const list = useLiveList(me);

  const items = [...(list.data?.items ?? [])]
    .filter((s) => filter === 'ALL' || s.status === filter)
    .sort(
      (a, b) =>
        STATUS_ORDER[a.status] - STATUS_ORDER[b.status] || a.startAt.localeCompare(b.startAt),
    );

  return (
    <main className="pb-10">
      <AppBar title="直播课表" back="/" />
      {loading ? (
        <Skeleton rows={3} />
      ) : !me ? (
        <LoginCard body="登录后查看所在乐团、学习营和全站的直播排期，进入直播间或看回放。" />
      ) : list.isPending ? (
        <Skeleton rows={3} />
      ) : list.isError ? (
        <ErrorState error={list.error} retry={() => void list.refetch()} />
      ) : (
        <>
          <div className="flex flex-wrap gap-2 px-4 pt-3">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                type="button"
                aria-pressed={filter === f.key}
                onClick={() => setFilter(f.key)}
                className={clsx(
                  'min-h-11 shrink-0 rounded-[3px] px-3 text-sm font-semibold',
                  filter === f.key
                    ? 'bg-navy text-white'
                    : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
                )}
              >
                {f.label}
              </button>
            ))}
          </div>

          {items.length ? (
            <ul className="mt-3 space-y-3 px-4">
              {items.map((session) => (
                <li key={session.id}>
                  <LiveCard session={session} me={me} />
                </li>
              ))}
            </ul>
          ) : (
            <Empty
              title={filter === 'ALL' ? '最近还没有直播排期' : '这一类暂时没有直播'}
              body={
                filter === 'MISSED'
                  ? '到结束时间仍未开播的排期会列在这里。'
                  : '开播前请查看排期，已生成的回放可以在这里补课。'
              }
              action={
                filter !== 'ALL' ? (
                  <button
                    type="button"
                    onClick={() => setFilter('ALL')}
                    className="btn btn-ghost btn-sm"
                  >
                    看全部排期
                  </button>
                ) : (
                  <Link href="/courses" className="btn btn-ghost btn-sm">
                    去看看课程
                  </Link>
                )
              }
            />
          )}
        </>
      )}
    </main>
  );
}

function LiveCard({ session, me }: { session: LiveSession; me: Me | null | undefined }) {
  const st = LIVE_STATUS[session.status];
  const scope = SCOPE_LABEL[session.audienceScope.scopeType] ?? session.audienceScope.scopeType;
  const isLive = session.status === 'LIVE';
  const hasReplay = session.status === 'REPLAY_READY' && Boolean(session.replayLessonId);
  const host = liveHostName(session);

  return (
    <article className="card-flat overflow-hidden px-4 py-4">
      <div className="flex items-center justify-between gap-2">
        <span className="flex flex-wrap items-center gap-1.5">
          <span className="tag" style={{ '--tag': st.tone } as CSSProperties}>
            {isLive && <Radio aria-hidden="true" className="size-3" />}
            {st.label}
          </span>
          <span className="tag">{scope}</span>
        </span>
        <span className="font-num text-xs text-faint">
          {session.quizzes.length > 0 ? `含 ${session.quizzes.length} 道随堂测` : ''}
        </span>
      </div>
      <h2 className="title mt-2 text-base leading-snug text-ink">
        <Link href={`/live/${session.id}`} className="hover:text-navy">
          {session.title}
        </Link>
      </h2>
      <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
        <CalendarClock aria-hidden="true" className="size-4 shrink-0 text-faint" />
        <span>{liveWindow(session.startAt, session.endAt)}（北京时间）</span>
      </p>
      {host && (
        <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted">
          <UserRound aria-hidden="true" className="size-4 shrink-0 text-faint" />
          <span className="min-w-0 truncate">主讲 {host}</span>
        </p>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Link
          href={`/live/${session.id}`}
          className={clsx('btn btn-sm', isLive ? 'btn-flag' : 'btn-ghost')}
        >
          {isLive ? '进入直播间' : session.status === 'SCHEDULED' ? '查看排期' : '查看场次'}
          <ChevronRight aria-hidden="true" className="size-4" />
        </Link>
        {/* 主讲、助教可以把开课时间发到班级群（B15） */}
        {(isLive || session.status === 'SCHEDULED') && isLiveStaff(session, me) && (
          <ClassNoticeButton
            kind="LIVE"
            path={`/live/${session.id}`}
            data={{ title: session.title, startAt: session.startAt, endAt: session.endAt }}
          />
        )}
        {hasReplay && (
          <Link href={`/lessons/${session.replayLessonId}`} className="btn btn-ghost btn-sm">
            <PlayCircle aria-hidden="true" className="size-4" />
            看回放课时
          </Link>
        )}
      </div>
    </article>
  );
}
