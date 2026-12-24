'use client';

import clsx from 'clsx';
import { ChevronRight, KeyRound } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import type { Me } from '@/lib/client';
import {
  beijingToday,
  type CheckIn,
  checkInErrorText,
  dayLabel,
  inScope,
  METHOD_LABEL,
  type Scope,
  useCheckIn,
  useDayCheckIns,
  useMemberships,
  useMyCamps,
} from '@/lib/checkin';
import { useMe } from '@/lib/session';
import { LeaveSection } from './LeaveSection';
import { PracticeVideo } from './PracticeVideo';
import { Seal } from './Seal';
import { StampBook } from './StampBook';
import { StampDrop } from './StampDrop';
import { ScopeWall } from './ScopeWall';
import { WeekCard } from './WeekCard';

/**
 * 打卡与印章册（09 §4.2、`/learn/checkin`）。
 * 学完课时、跟练、直播签到都会自动打卡；没用学堂练的，也可以自己打卡（老师能看到是自己打的）。
 * 按乐团、按学习营分开打卡：乐团看本周出勤、补卡、打卡墙、请假；学习营看营里的打卡墙。
 * 都没有时按自学打卡，并提示入团。
 */
export function CheckInView({ initial }: { initial?: string }) {
  const { me, loading } = useMe();
  const today = beijingToday();
  const memberships = useMemberships(me);
  const camps = useMyCamps(me);
  const [picked, setPicked] = useState<string | null>(initial ?? null);
  const [dropped, setDropped] = useState<CheckIn | null>(null);
  const [uploading, setUploading] = useState(false);
  const scopes: Scope[] = [
    ...(memberships.data ?? []).map((m): Scope => ({
      type: 'TEAM',
      id: m.teamId,
      name: m.team?.name ?? '乐团',
      membership: m,
    })),
    ...(camps.data ?? []).map((c): Scope => ({ type: 'CAMP', id: c.campId, name: c.campTitle })),
  ];
  const scope = scopes.find((s) => `${s.type}:${s.id}` === picked) ?? scopes[0];

  return (
    <main className="pb-8">
      <AppBar title="打卡" back="/" />
      {loading ? (
        <Skeleton rows={3} />
      ) : !me ? (
        <LoginCard body="登录后每天练完打卡、收集印章；在乐团里还能看到本团的打卡墙。" />
      ) : memberships.isPending || camps.isPending ? (
        <Skeleton rows={3} />
      ) : memberships.isError ? (
        <ErrorState error={memberships.error} retry={() => void memberships.refetch()} />
      ) : (
        <>
          {scopes.length > 1 && (
            <div
              role="group"
              aria-label="打卡范围"
              className="flex gap-2 overflow-x-auto px-4 pt-3"
            >
              {scopes.map((s) => {
                const key = `${s.type}:${s.id}`;
                const active = s === scope;
                return (
                  <button
                    key={key}
                    type="button"
                    aria-pressed={active}
                    disabled={uploading}
                    onClick={() => setPicked(key)}
                    className={clsx(
                      'h-9 shrink-0 rounded-[3px] px-3 text-sm font-semibold',
                      active
                        ? 'bg-navy text-white'
                        : 'bg-card text-muted shadow-[0_0_0_1px_var(--color-line)]',
                    )}
                  >
                    {s.type === 'CAMP' ? `学习营 · ${s.name}` : s.name}
                  </button>
                );
              })}
            </div>
          )}
          <TodayCard me={me} today={today} scope={scope} onCheckedIn={setDropped} />
          <PracticeVideo
            key={me.id + ':' + scope?.type + ':' + scope?.id}
            userId={me.id}
            scope={scope}
            scopes={scopes}
            onUploading={setUploading}
            today={today}
            onCheckedIn={setDropped}
          />
          {scope?.type === 'TEAM' && (
            <WeekCard
              me={me}
              membership={scope.membership}
              today={today}
              onCheckedIn={setDropped}
            />
          )}
          {scope ? <ScopeWall scope={scope} today={today} /> : <NoTeam />}
          <StampBook me={me} />
          {scope?.type === 'TEAM' && <LeaveSection membership={scope.membership} today={today} />}
        </>
      )}
      {dropped && <StampDrop checkIn={dropped} onClose={() => setDropped(null)} />}
    </main>
  );
}

/** 今天：打过卡就盖上章；没打就去跟练，或者自己打卡 */
function TodayCard({
  me,
  today,
  scope,
  onCheckedIn,
}: {
  me: Me;
  today: string;
  scope?: Scope;
  onCheckedIn: (checkIn: CheckIn) => void;
}) {
  const day = useDayCheckIns(me, today);
  const checkIn = useCheckIn(onCheckedIn);
  const done = (day.data?.items ?? []).filter((c) => inScope(c, scope));
  const methods = [
    ...new Set(
      done.flatMap((c) => {
        const label = METHOD_LABEL[c.method] ?? '练习';
        if (!c.practiceVideoIds?.length) return [label];
        return c.method === 'MANUAL' ? ['自我提升训练'] : [label, '自我提升训练'];
      }),
    ),
  ];

  return (
    <section className="px-4 pt-4">
      <div className="card px-5 py-5">
        <p className="text-sm font-semibold text-faint">今天 · {dayLabel(today)}</p>
        {day.isPending ? (
          <div className="mt-3 h-16 animate-pulse rounded-[4px] bg-surface" />
        ) : done.length ? (
          <div className="mt-3 flex items-center gap-4">
            <Seal text="今日打卡" size={64} />
            <div>
              <p className="title text-lg">今天练过了</p>
              <p className="mt-0.5 text-sm text-muted">{methods.join('、')}</p>
            </div>
          </div>
        ) : (
          <>
            <p className="title mt-2 text-lg">今天还没打卡</p>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              学完一节课、跟练完都会自动打卡。没用学堂练的，也可以自己打卡，老师能看到是自己打的。
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <Link href="/courses" className="btn btn-flag">
                去跟练
              </Link>
              <button
                type="button"
                disabled={checkIn.isPending}
                onClick={() =>
                  checkIn.mutate({
                    method: 'MANUAL',
                    completion: 100,
                    ...(scope?.type === 'TEAM' ? { teamId: scope.id } : {}),
                    ...(scope?.type === 'CAMP' ? { campId: scope.id } : {}),
                  })
                }
                className="btn btn-ghost"
              >
                {checkIn.isPending ? '打卡中…' : '我练过了，打卡'}
              </button>
            </div>
            {checkIn.isError && (
              <p className="mt-3 text-sm text-zhu">{checkInErrorText(checkIn.error)}</p>
            )}
          </>
        )}
      </div>
    </section>
  );
}

function NoTeam() {
  return (
    <section className="mt-7 px-4">
      <Link href="/teams" className="card-flat flex items-center gap-3 px-4 py-4">
        <KeyRound aria-hidden="true" className="size-5 shrink-0 text-navy" />
        <span className="min-w-0 flex-1">
          <span className="block text-[0.9375rem] font-semibold">加入乐团，和队友一起打卡</span>
          <span className="block text-sm text-muted">
            入团后能看到本周出勤和本团的打卡墙，也能请假、补卡
          </span>
        </span>
        <ChevronRight aria-hidden="true" className="size-5 text-faint" />
      </Link>
    </section>
  );
}
