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
  checkInScope,
  dayLabel,
  inScope,
  METHOD_LABEL,
  type Scope,
  useCheckIn,
  useDayCheckIns,
  useMemberships,
  useMyCamps,
} from '@/lib/checkin';
import { returnToHomework } from '@/lib/homework-lesson';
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
export function CheckInView({ initial, homeworkId }: { initial?: string; homeworkId?: string }) {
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
  const scope = checkInScope(scopes, picked);
  const outdated = picked !== null && !scope;
  if (picked === null && scope && memberships.isSuccess && camps.isSuccess)
    setPicked(scope.type + ':' + scope.id);

  return (
    <main className="academy-columns pb-8 [overflow-wrap:anywhere]">
      <AppBar title="打卡" back="/" />
      {loading ? (
        <Skeleton rows={3} />
      ) : !me ? (
        <LoginCard body="登录后每天练完打卡、收集印章；在乐团里还能看到本团的打卡墙。" />
      ) : memberships.isPending || camps.isPending ? (
        <Skeleton rows={3} />
      ) : memberships.isError ? (
        <ErrorState error={memberships.error} retry={() => void memberships.refetch()} />
      ) : camps.isError ? (
        <ErrorState error={camps.error} retry={() => void camps.refetch()} />
      ) : (
        <>
          {outdated && (
            <div role="alert" className="mx-4 mt-4 border-l-4 border-teng bg-teng-soft p-3 text-sm">
              当前打卡范围已不可用。
              {scopes.length ? '请重新选择乐团或学习营。' : '请核对入团或报名状态。'}
              {!scopes.length && (
                <button
                  type="button"
                  className="btn btn-ghost ml-2"
                  onClick={() => setPicked(null)}
                >
                  改为自学
                </button>
              )}
            </div>
          )}
          {scopes.length > 2 ? (
            <label className="mx-4 mt-3 flex items-center gap-3 text-sm font-semibold">
              打卡范围
              <select
                className="h-11 min-w-0 flex-1 rounded-btn border border-line bg-white px-2 text-base"
                disabled={uploading}
                value={scope ? scope.type + ':' + scope.id : ''}
                onChange={(e) => setPicked(e.currentTarget.value)}
              >
                {outdated && (
                  <option disabled value="">
                    请选择
                  </option>
                )}
                {scopes.map((s) => (
                  <option key={s.type + ':' + s.id} value={s.type + ':' + s.id}>
                    {s.type === 'CAMP' ? '学习营' : '乐团'} · {s.name}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            (scopes.length > 1 || outdated) && (
              <div role="group" aria-label="打卡范围" className="flex flex-wrap gap-2 px-4 pt-3">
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
                        'min-h-11 max-w-full rounded-btn px-3 text-sm font-semibold',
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
            )
          )}
          {!outdated && (
            <>
              <TodayCard
                taskHref={returnToHomework(homeworkId, initial, picked)}
                key={picked}
                me={me}
                today={today}
                scope={scope}
                onCheckedIn={setDropped}
              />
              <nav aria-label="练习记录与出勤" className="academy-index">
                <a href="#practice-video">练习视频</a>
                {scope?.type === 'TEAM' && <a href="#practice-week">本周出勤</a>}
                {scope && <a href="#practice-wall">打卡墙</a>}
                <a href="#practice-stamps">印章册</a>
                {scope?.type === 'TEAM' && <a href="#practice-leave">请假</a>}
              </nav>
              <div id="practice-video" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
                <PracticeVideo
                  key={me.id + ':' + scope?.type + ':' + scope?.id}
                  userId={me.id}
                  scope={scope}
                  scopes={scopes}
                  onUploading={setUploading}
                  today={today}
                  onCheckedIn={setDropped}
                />
              </div>
              {scope?.type === 'TEAM' && (
                <div id="practice-week" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
                  <WeekCard
                    key={picked}
                    me={me}
                    membership={scope.membership}
                    today={today}
                    onCheckedIn={setDropped}
                  />
                </div>
              )}
              {scope ? (
                <div id="practice-wall" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
                  <ScopeWall key={picked} scope={scope} today={today} />
                </div>
              ) : (
                <NoTeam />
              )}
              <div id="practice-stamps" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
                <StampBook me={me} />
              </div>
              {scope?.type === 'TEAM' && (
                <div id="practice-leave" tabIndex={-1} className="scroll-mt-16 lg:scroll-mt-32">
                  <LeaveSection key={picked} membership={scope.membership} today={today} />
                </div>
              )}
            </>
          )}
        </>
      )}
      {dropped && <StampDrop checkIn={dropped} onClose={() => setDropped(null)} />}
    </main>
  );
}

/** 今天：打过卡就盖上章；没打就去跟练，或者自己打卡 */
function TodayCard({
  taskHref,
  me,
  today,
  scope,
  onCheckedIn,
}: {
  taskHref?: string;
  me: Me;
  today: string;
  scope?: Scope;
  onCheckedIn: (checkIn: CheckIn) => void;
}) {
  const day = useDayCheckIns(me, today);
  const done = (day.data?.items ?? []).filter((c) => inScope(c, scope));
  const checkIn = useCheckIn((row) => {
    if (!done.length) onCheckedIn(row);
  });
  const record = () =>
    checkIn.mutate({
      method: 'MANUAL',
      completion: 100,
      ...(scope?.type === 'TEAM' ? { teamId: scope.id } : {}),
      ...(scope?.type === 'CAMP' ? { campId: scope.id } : {}),
    });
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
        <p className="text-sm font-semibold text-faint">
          今天 · {dayLabel(today)} · {scope?.name ?? '自学'}
        </p>
        {day.isPending ? (
          <div className="mt-3 h-16 animate-pulse rounded-[4px] bg-surface" />
        ) : day.isError ? (
          <ErrorState error={day.error} retry={() => void day.refetch()} />
        ) : done.length ? (
          <>
            <div className="mt-3 flex items-center gap-4">
              <Seal text="今日打卡" size={64} />
              <div>
                <p className="title text-lg">今天练过了</p>
                <p className="mt-0.5 text-sm text-muted">{methods.join('、')}</p>
              </div>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted">
              新作业或重交前可以再次练习打卡。今天的出勤和印章只计一次。
            </p>
            <button
              type="button"
              className="btn btn-ghost mt-3"
              disabled={checkIn.isPending}
              onClick={record}
            >
              {checkIn.isPending ? '打卡中…' : '我又练习了，再次打卡'}
            </button>
            {checkIn.isError && (
              <p role="alert" className="mt-2 text-sm text-zhu-text">
                {checkInErrorText(checkIn.error)}
              </p>
            )}
            {checkIn.isSuccess && (
              <p role="status" className="mt-2 text-sm text-field">
                本次练习已记录。{taskHref && '请回到作业确认提交。'}
              </p>
            )}
          </>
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
                onClick={record}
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
        {taskHref && !checkIn.isPending && (
          <div className="mt-3 border-t border-line pt-3">
            <Link
              href={taskHref}
              className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-navy"
            >
              回到作业确认提交 <ChevronRight className="size-4" aria-hidden="true" />
            </Link>
          </div>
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
