'use client';

import { useQuery } from '@tanstack/react-query';
import { ChevronRight, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { ScopeWall } from '@/components/checkin/ScopeWall';
import { Section } from '@/components/States';
import { beijingToday, type Membership } from '@/lib/checkin';
import { api, call, disabledFeature } from '@/lib/client';
import { dueText, HOMEWORK_KIND } from '@/lib/homework';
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
 * 乐团主页（成员视角，09 §4.3）：本周任务、打卡墙、队形名册、日程。
 * 名册按开关显示昵称，未成年人只显示为点；频道、装备墙、节目与署名随消息和社区模块接入。
 */
export function TeamHome({ membership }: { membership: Membership }) {
  const team = membership.team!;
  return (
    <>
      <section className="px-4 pt-4">
        <div className="card px-5 py-4">
          <p className="title text-[1.25rem] leading-snug">{team.name}</p>
          <p className="mt-1 text-sm text-muted">
            {ROLE[membership.role] ?? membership.role}
            {membership.sectionCode ? ` · ${sectionLabel(membership.sectionCode)}` : ''}
          </p>
          <a
            href={siteHref(`/zh-cn/teams/${team.slug}`)}
            className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-navy"
          >
            本团公开主页
            <ExternalLink aria-hidden="true" className="size-3.5" />
          </a>
        </div>
      </section>
      <Tasks teamId={team.id} />
      <ScopeWall
        scope={{ type: 'TEAM', id: team.id, name: team.name, membership }}
        today={beijingToday()}
      />
      <Roster teamId={team.id} />
      <Schedule teamId={team.id} />
    </>
  );
}

/** 本周任务：老师布置给本团、还没截止的作业 */
function Tasks({ teamId }: { teamId: string }) {
  const homework = useQuery({
    queryKey: ['my-homework', 'team', teamId],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/me/homework', {
          params: { query: { teamId, status: 'OPEN', pageSize: 20 } },
        }),
      ),
  });
  const items = homework.data?.items ?? [];
  return (
    <Section title="本周任务">
      {homework.isPending ? (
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
                  <span className="block truncate font-semibold">{h.title}</span>
                  <span className="block text-sm text-muted">
                    {HOMEWORK_KIND[h.kind]} · {dueText(h.dueAt)}
                  </span>
                </span>
                <span className="tag shrink-0">
                  {h.submissionStatus === 'RETURNED'
                    ? '要重交'
                    : h.submissionStatus
                      ? '已交'
                      : '待交'}
                </span>
                <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-faint" />
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">这周没有布置作业。</p>
      )}
    </Section>
  );
}

/** 队形名册：按声部排成队形点，开关允许时点下写昵称，未成年人只是一个点 */
function Roster({ teamId }: { teamId: string }) {
  const roster = useQuery({
    queryKey: ['team-roster', teamId],
    queryFn: () =>
      call(() => api.GET('/api/v1/teams/{id}/roster', { params: { path: { id: teamId } } })),
    retry: false,
  });
  if (roster.isError) return null;
  const members = roster.data ?? [];
  const groups = new Map<string, typeof members>();
  for (const m of members) {
    const key = m.sectionCode ?? '';
    groups.set(key, [...(groups.get(key) ?? []), m]);
  }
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
              <ul className="mt-2 grid grid-cols-6 gap-x-2 gap-y-3 sm:grid-cols-8">
                {people.map((m) => (
                  <li key={m.id} className="flex flex-col items-center gap-1">
                    <span
                      aria-hidden="true"
                      className="grid size-9 place-items-center rounded-full bg-navy text-xs font-semibold text-white"
                    >
                      {m.displayMode === 'NICKNAME' && m.nickname ? [...m.nickname][0] : ''}
                    </span>
                    <span className="w-full truncate text-center text-[0.6875rem] text-muted">
                      {m.displayMode === 'NICKNAME' ? m.nickname : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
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
