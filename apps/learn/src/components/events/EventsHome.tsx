'use client';

import { AlarmClock, CalendarDays, ChevronRight, ClipboardList, Star } from 'lucide-react';
import Link from 'next/link';
import { type CSSProperties, useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import {
  calendarLabel,
  daysFrom,
  deadlineText,
  eventDates,
  type MyEvent,
  REG_STATUS,
  useMyEvents,
} from '@/lib/events';
import { primaryPersona, usePersonas } from '@/lib/learn';
import { eventsLeaderView } from '@/lib/persona-groups';
import { siteHref, useMe } from '@/lib/session';
import { useScopes } from '@/lib/teach';
import { InquiriesPanel } from './InquiriesPanel';

const LINKS = [
  { href: siteHref('/season'), icon: CalendarDays, title: '本季赛事' },
  { href: siteHref('/me/registrations'), icon: ClipboardList, title: '我的报名' },
  { href: siteHref('/me/following'), icon: Star, title: '关注的赛事' },
];

/**
 * 学堂的“赛事”格（09 §4.6，FR-52）：我所在或管理的乐团报名了哪些赛事、下一个截止时间、
 * 赛季清单做到哪一步。点开看清单；赛事介绍、报名在官网。
 * 截止提醒标红、清单“下一项”和成绩问询是领队要办的事，只给教学组和乐团管理员（B3）；
 * 其他人只看日程和进度，截止时间写成普通灰字。
 */
export function EventsHome() {
  const { me, loading } = useMe();
  const events = useMyEvents(me);
  const personas = usePersonas(me);
  const scopes = useScopes(me);
  const lead = eventsLeaderView({
    isMinor: me?.isMinor ?? true,
    persona: primaryPersona(personas.data)?.persona,
    roles: scopes.data,
  });
  // 打开页面时的时间，用来分“进行中 / 已结束”和算剩余天数
  const [now] = useState(() => Date.now());
  const rows = events.data?.items ?? [];
  const upcoming = rows
    .filter((e) => +new Date(e.endAt) >= now)
    .sort((a, b) => a.startAt.localeCompare(b.startAt));
  const past = rows
    .filter((e) => +new Date(e.endAt) < now)
    .sort((a, b) => b.startAt.localeCompare(a.startAt));

  return (
    <main className="pb-8">
      <AppBar title="赛事" />
      {loading ? (
        <Skeleton />
      ) : !me ? (
        <LoginCard body="登录后能看到你所在乐团报名的赛事、截止时间和赛季清单。" />
      ) : events.isPending || personas.isPending || scopes.isPending ? (
        <Skeleton />
      ) : events.isError ? (
        <ErrorState error={events.error} retry={() => void events.refetch()} />
      ) : !rows.length ? (
        <Empty
          art="registrations"
          title="你的乐团还没有报名赛事"
          body="领队在官网赛事页报名后，日程、截止时间和要准备的事会出现在这里。"
          action={
            <a href={siteHref('/season')} className="btn btn-navy btn-sm">
              看本季赛事
            </a>
          }
        />
      ) : (
        <>
          {upcoming.length > 0 && (
            <ul className="space-y-3 px-4 pt-4">
              {upcoming.map((e) => (
                <li key={`${e.id}-${e.team.id}`}>
                  <EventCard e={e} now={now} lead={lead} />
                </li>
              ))}
            </ul>
          )}
          {past.length > 0 && (
            <section className="pt-6">
              <h2 className="px-4 text-xs font-semibold text-muted">已结束</h2>
              <ul className="mt-2 space-y-2 px-4">
                {past.map((e) => (
                  <li key={`${e.id}-${e.team.id}`}>
                    <EventCard e={e} now={now} lead={lead} past />
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      {me && lead && <InquiriesPanel events={rows} />}
      <ul className="mx-4 mt-6 divide-y divide-line rounded-[4px] bg-white">
        {LINKS.map((link) => (
          <li key={link.href}>
            {/* 赛事页在官网（同域另一个应用），整页跳转 */}
            <a href={link.href} className="flex items-center gap-3 px-4 py-3.5 text-sm">
              <link.icon aria-hidden="true" className="size-5 shrink-0 text-navy" />
              <span className="flex-1 font-semibold">{link.title}</span>
              <ChevronRight aria-hidden="true" className="size-4 text-faint" />
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}

function EventCard({
  e,
  now,
  lead,
  past = false,
}: {
  e: MyEvent;
  now: number;
  /** 领队视图：截止提醒标红带闹钟、显示清单“下一项” */
  lead: boolean;
  past?: boolean;
}) {
  const status = REG_STATUS[e.registration.status] ?? { label: '', tone: 'var(--color-faint)' };
  const days = daysFrom(e.startAt, now);
  const deadline = e.nextDeadline;
  const urgent = lead && deadline ? daysFrom(deadline.at, now) <= 3 : false;
  const list = e.checklist;
  const done = list ? list.completed + list.skipped : 0;
  return (
    <Link
      href={`/events?eventId=${e.id}&teamId=${e.team.id}`}
      className={`card-flat block px-4 py-3.5 ${past ? 'opacity-70' : ''}`}
    >
      <span className="flex items-center justify-between gap-3 text-xs text-muted">
        <span className="truncate">{e.team.name}</span>
        {status.label && (
          <span className="tag shrink-0" style={{ '--tag': status.tone } as CSSProperties}>
            {status.label}
          </span>
        )}
      </span>
      <span className="mt-1 block font-semibold leading-snug">{e.name}</span>
      <span className="mt-0.5 block text-sm text-muted">
        {eventDates(e)}
        {!past && (days > 0 ? ` · 还有 ${days} 天` : ' · 进行中')}
      </span>
      {!past && deadline && (
        <span
          className={`mt-2 flex items-center gap-1.5 text-sm ${urgent ? 'font-semibold text-zhu' : lead ? 'text-ink' : 'text-muted'}`}
        >
          {lead && <AlarmClock aria-hidden="true" className="size-4 shrink-0" />}
          <span className="truncate">
            {deadline.label} · {deadlineText(deadline.at)}
          </span>
        </span>
      )}
      {!past && list && list.total > 0 && (
        <span className="mt-2.5 block">
          <span className="flex items-center gap-2">
            <span
              className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface"
              role="progressbar"
              aria-label="赛季清单"
              aria-valuemin={0}
              aria-valuemax={list.total}
              aria-valuenow={done}
            >
              <span
                className="block h-full rounded-full bg-lv"
                style={{ width: `${Math.round((done / list.total) * 100)}%` }}
              />
            </span>
            <span className="shrink-0 font-num text-xs text-muted">
              {done}/{list.total}
            </span>
          </span>
          {lead && list.nextItem && (
            <span className="mt-1 block truncate text-xs text-muted">
              下一项：{list.nextItem.title}（{calendarLabel(list.nextItem.dueDate)}前）
            </span>
          )}
        </span>
      )}
    </Link>
  );
}
