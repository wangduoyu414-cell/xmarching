'use client';

import { RehearsalPanel } from './RehearsalPanel';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { ChevronRight, ExternalLink, MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ScopeWall } from '@/components/checkin/ScopeWall';
import { actionableTasks, myTasks, taskLabel } from '@/lib/homework-pages';
import { ErrorState, Section } from '@/components/States';
import { beijingToday, type Membership } from '@/lib/checkin';
import { api, call, disabledFeature, idempotencyKey } from '@/lib/client';
import { useFeatureAvailable } from '@/lib/features';
import { dueText, HOMEWORK_KIND } from '@/lib/homework';
import { imErrorText } from '@/lib/im';
import { sectionLabel } from '@/lib/learn';
import { siteHref } from '@/lib/session';

const ROLE: Record<string, string> = {
  LEADER: '团长',
  TEACHER: '老师',
  COACH: '教练',
  SECTION_LEADER: '声部长',
  MEMBER: '队员',
  ALUMNI: '校友',
  STAFF: '工作人员',
};

const TIME = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Shanghai',
});

/**
 * 乐团主页（成员视角，09 §4.3）：进行中的任务、打卡墙、队形名册、日程。
 * 名册按开关显示昵称，未成年人只显示为点；频道、装备墙、节目与署名随消息和社区模块接入。
 */
export function TeamHome({ membership, focus }: { membership: Membership; focus?: string }) {
  const team = membership.team!;
  return (
    <>
      <section className="px-4 pt-4">
        <div className="card border-l-4 border-l-teng px-5 py-4 lg:grid lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center lg:gap-x-3">
          <p className="title text-[1.25rem] leading-snug">{team.name}</p>
          <p className="mt-1 text-sm text-muted lg:row-start-2">
            {ROLE[membership.role] ?? membership.role}
            {membership.sectionCode ? ` · ${sectionLabel(membership.sectionCode)}` : ''}
          </p>
          <a
            href={siteHref(`/teams/${team.slug}`)}
            className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-navy lg:row-span-2 lg:row-start-1 lg:col-start-2"
          >
            本团公开主页
            <ExternalLink aria-hidden="true" className="size-3.5" />
          </a>
        </div>
      </section>
      <nav className="academy-index" aria-label="团内事务">
        <a href="#team-tasks">任务</a>
        <a href="#team-rehearsals">排练</a>
        <a href="#team-wall">打卡墙</a>
        <a href="#team-roster">名册</a>
        <a href="#join-team">加入其他乐团</a>
      </nav>
      <div className="grid min-w-0 lg:grid-cols-2">
        <div className="min-w-0">
          <div id="team-tasks" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
            <Tasks teamId={team.id} />
          </div>
          <div id="team-rehearsals" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
            <RehearsalPanel teamId={team.id} focus={focus} />
          </div>
          <Schedule teamId={team.id} />
        </div>
        <div className="min-w-0">
          <div id="team-wall" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
            <ScopeWall
              scope={{ type: 'TEAM', id: team.id, name: team.name, membership }}
              today={beijingToday()}
            />
          </div>
          <div id="team-roster" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
            <Roster teamId={team.id} />
          </div>
        </div>
      </div>
    </>
  );
}

/** 本周任务：老师布置给本团、还没截止的作业 */
function Tasks({ teamId }: { teamId: string }) {
  const homework = useQuery({
    queryKey: ['my-homework', 'team', teamId],
    queryFn: ({ signal }) => myTasks(teamId, signal),
  });
  const items = actionableTasks(homework.data?.items ?? []);
  return (
    <Section title="本周任务">
      {homework.isError ? (
        <ErrorState error={homework.error} retry={() => void homework.refetch()} />
      ) : homework.isPending ? (
        <div className="h-16 animate-pulse rounded-[4px] bg-surface" />
      ) : items.length ? (
        <ul className="space-y-2">
          {items.map((h) => (
            <li key={h.id}>
              <Link
                href={`/homework/${h.id}`}
                className="card-flat flex items-center gap-3 px-4 py-3"
              >
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 font-semibold [overflow-wrap:anywhere]">
                    {h.title}
                  </span>
                  <span className="block text-sm text-muted">
                    {HOMEWORK_KIND[h.kind]} · {dueText(h.dueAt)}
                  </span>
                </span>
                <span className="tag shrink-0">
                  {taskLabel(h.submissionStatus, h.recordingConsent)}
                </span>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">暂无进行中的作业。</p>
      )}
    </Section>
  );
}

/**
 * 队形名册：按声部排成队形点，开关允许时点下写昵称，未成年人只是一个点。
 * 点一个写着昵称的成员可以私信（用名单条目发起，不暴露对方账号；能不能聊仍按私聊开关判断）。
 */
function Roster({ teamId }: { teamId: string }) {
  const imOn = useFeatureAvailable('im');
  const router = useRouter();
  const [picked, setPicked] = useState<string | null>(null);
  const roster = useQuery({
    queryKey: ['team-roster', teamId],
    queryFn: () =>
      call(() => api.GET('/api/v1/teams/{id}/roster', { params: { path: { id: teamId } } })),
    retry: false,
  });
  const open = useMutation({
    mutationFn: (teamMemberId: string) =>
      call(() =>
        api.POST('/api/v1/im/conversations', {
          params: { header: { 'Idempotency-Key': idempotencyKey() } },
          body: { teamMemberId },
        }),
      ),
    onSuccess: (c) => router.push(`/messages/p/${c.id}`),
  });
  if (roster.isError)
    return (
      <Section title="队形名册">
        <ErrorState error={roster.error} retry={() => void roster.refetch()} />
      </Section>
    );
  const members = roster.data ?? [];
  const groups = new Map<string, typeof members>();
  for (const m of members) {
    const key = m.sectionCode ?? '';
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
  const chosen = members.find((m) => m.id === picked);
  return (
    <Section
      title="队形名册"
      more={<span className="font-num text-sm text-muted">{members.length || ''}</span>}
    >
      {roster.isPending ? (
        <div className="h-24 animate-pulse rounded-[4px] bg-surface" />
      ) : members.length ? (
        <div className="card-flat space-y-4 px-4 py-4">
          {[...groups.entries()].map(([section, people]) => (
            <div key={section || 'none'}>
              <p className="text-xs font-semibold text-faint">
                {section ? sectionLabel(section) : '未分声部'} · {people.length}
              </p>
              <ul className="mt-2 grid grid-cols-[repeat(auto-fill,minmax(2.75rem,1fr))] gap-x-2 gap-y-3">
                {people.map((m) => {
                  const named = m.displayMode === 'NICKNAME' && Boolean(m.nickname);
                  const dot = (
                    <>
                      <span
                        aria-hidden="true"
                        className={clsx(
                          'grid size-9 place-items-center rounded-full bg-navy text-xs font-semibold text-white',
                          picked === m.id && 'ring-2 ring-teng ring-offset-2',
                        )}
                      >
                        {named ? [...m.nickname!][0] : ''}
                      </span>
                      <span className="w-full truncate text-center text-[0.6875rem] text-muted">
                        {named ? m.nickname : ''}
                      </span>
                    </>
                  );
                  return (
                    <li key={m.id}>
                      {named ? (
                        <button
                          type="button"
                          aria-pressed={picked === m.id}
                          onClick={() => {
                            open.reset();
                            setPicked(picked === m.id ? null : m.id);
                          }}
                          className="flex w-full flex-col items-center gap-1"
                        >
                          {dot}
                        </button>
                      ) : (
                        <span className="flex flex-col items-center gap-1">{dot}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {chosen && (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
              <span className="text-sm">
                <b>{chosen.nickname}</b>
                {chosen.sectionCode && (
                  <span className="ml-1.5 text-muted">{sectionLabel(chosen.sectionCode)}</span>
                )}
              </span>
              {imOn && (
                <button
                  type="button"
                  disabled={open.isPending}
                  onClick={() => open.mutate(chosen.id)}
                  className="btn btn-ghost btn-sm"
                >
                  <MessageCircle aria-hidden="true" className="size-4" />
                  私信
                </button>
              )}
              {open.isError && (
                <p className="basis-full text-sm text-zhu">
                  {open.error instanceof ApiError && open.error.code === 'VALIDATION_FAILED'
                    ? '不能和自己私聊。'
                    : imErrorText(open.error)}
                </p>
              )}
            </div>
          )}
        </div>
      ) : (
        <p className="text-sm text-muted">名册还是空的。</p>
      )}
    </Section>
  );
}

/** 日程：本团的直播课（直播开关关着时不显示） */
function Schedule({ teamId }: { teamId: string }) {
  const live = useQuery({
    queryKey: ['live', 'team', teamId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/live', {
          params: { query: { scopeType: 'TEAM', scopeId: teamId, pageSize: 10 } },
        }),
      ),
    retry: false,
  });
  if (live.isError && disabledFeature(live.error)) return null;
  if (live.isError)
    return (
      <Section title="日程">
        <ErrorState error={live.error} retry={() => void live.refetch()} />
      </Section>
    );
  const items = (live.data?.items ?? []).filter(
    (s) => s.status === 'SCHEDULED' || s.status === 'LIVE',
  );
  if (!live.isSuccess || !items.length) return null;
  return (
    <Section title="日程">
      <ul className="space-y-2">
        {items.map((s) => (
          <li key={s.id} className="card-flat px-4 py-3">
            <p className="font-semibold">{s.title}</p>
            <p className="text-sm text-muted">
              {s.status === 'LIVE' ? '正在直播' : TIME.format(new Date(s.startAt))}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
