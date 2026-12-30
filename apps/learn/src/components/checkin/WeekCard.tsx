'use client';

import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Check } from 'lucide-react';
import { useState } from 'react';
import { ErrorState, Section, Skeleton } from '@/components/States';
import { api, call, type Me } from '@/lib/client';
import {
  type CheckIn,
  checkInErrorText,
  daysBetween,
  dayLabel,
  joinedDay,
  type Membership,
  useCheckIn,
  useRecentCheckIns,
  weekdayShort,
  weekOf,
} from '@/lib/checkin';

/** 补卡期限由乐团设置，默认 7 天；超出时以后端的提示为准 */
const MAKEUP_DAYS = 7;

/**
 * 本周出勤（09 §4.2：看出勤率，不看连续天数）。训练日里没打卡的，可以在期限内补卡；
 * 批准的请假不算缺勤。下面是全团本周的出勤率。
 */
export function WeekCard({
  me,
  membership,
  today,
  onCheckedIn,
}: {
  me: Me;
  membership: Membership;
  today: string;
  onCheckedIn: (checkIn: CheckIn) => void;
}) {
  const attendance = useQuery({
    queryKey: ['attendance', membership.teamId, today],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/teams/{id}/attendance', {
          params: { path: { id: membership.teamId }, query: { date: today } },
        }),
      ),
  });
  const recent = useRecentCheckIns(me);
  const leaves = useQuery({
    queryKey: ['leave-requests'],
    queryFn: () =>
      call(() => api.GET('/api/v1/me/leave-requests', { params: { query: { pageSize: 50 } } })),
  });
  const [picked, setPicked] = useState<string | null>(null);
  const checkIn = useCheckIn((done) => {
    setPicked(null);
    onCheckedIn(done);
  });

  const week = weekOf(today);
  const training = new Set(attendance.data?.trainingDates ?? []);
  const checked = new Set(
    (recent.data?.items ?? []).filter((c) => c.teamId === membership.teamId).map((c) => c.date),
  );
  const onLeave = (day: string) =>
    (leaves.data?.items ?? []).some(
      (l) =>
        l.teamId === membership.teamId && l.status === 'APPROVED' && l.from <= day && l.to >= day,
    );
  const joined = joinedDay(membership);
  const state = (day: string) => {
    if (day > today) return 'future';
    if (day < joined) return 'before';
    if (checked.has(day)) return 'done';
    if (!training.has(day)) return 'rest';
    if (onLeave(day)) return 'leave';
    return day === today ? 'today' : 'missed';
  };
  const mine = week.filter((d) => d >= joined && d <= today && training.has(d) && !onLeave(d));
  const attended = mine.filter((d) => checked.has(d)).length;

  return (
    <Section title="本周出勤">
      {attendance.isPending || recent.isPending || leaves.isPending ? (
        <Skeleton rows={1} />
      ) : attendance.isError ? (
        <ErrorState error={attendance.error} retry={() => void attendance.refetch()} />
      ) : recent.isError ? (
        <ErrorState error={recent.error} retry={() => void recent.refetch()} />
      ) : leaves.isError ? (
        <ErrorState error={leaves.error} retry={() => void leaves.refetch()} />
      ) : (
        <div className="card-flat px-3 py-4">
          <ol className="grid grid-cols-7 gap-1 text-center">
            {week.map((day) => {
              const s = state(day);
              const canMakeUp = s === 'missed' && daysBetween(day, today) <= MAKEUP_DAYS;
              return (
                <li key={day} className="flex flex-col items-center gap-1.5">
                  <span className="text-xs text-faint">{weekdayShort(day)}</span>
                  <button
                    type="button"
                    disabled={!canMakeUp}
                    onClick={() => setPicked(day)}
                    aria-label={`${dayLabel(day)}：${STATE_LABEL[s]}${canMakeUp ? '，点一下补卡' : ''}`}
                    className={clsx(
                      'grid aspect-square min-h-10 w-full max-w-11 place-items-center rounded-full font-num text-[0.9375rem] font-semibold',
                      s === 'done' && 'bg-navy text-white',
                      s === 'leave' && 'border-[1.5px] border-dashed border-line-strong text-muted',
                      s === 'today' && 'text-navy shadow-[inset_0_0_0_2px_var(--color-teng)]',
                      s === 'missed' &&
                        'text-navy shadow-[inset_0_0_0_1.5px_var(--color-line-strong)]',
                      (s === 'rest' || s === 'future' || s === 'before') && 'text-faint',
                      picked === day && 'bg-surface',
                    )}
                  >
                    {s === 'done' ? (
                      <Check aria-hidden="true" className="size-5" strokeWidth={2.5} />
                    ) : s === 'leave' ? (
                      '假'
                    ) : (
                      Number(day.slice(8))
                    )}
                  </button>
                </li>
              );
            })}
          </ol>
          {picked ? (
            <div className="mt-4 flex items-center gap-3 rounded-[4px] bg-surface px-3 py-3">
              <p className="flex-1 text-sm">
                补 <b>{dayLabel(picked)}</b> 的卡？老师能看到这是补卡。
              </p>
              <button
                type="button"
                onClick={() => setPicked(null)}
                className="h-11 px-2 text-sm font-semibold text-muted"
              >
                取消
              </button>
              <button
                type="button"
                disabled={checkIn.isPending}
                onClick={() =>
                  checkIn.mutate({
                    date: picked,
                    method: 'MANUAL',
                    completion: 100,
                    teamId: membership.teamId,
                  })
                }
                className="btn btn-ghost btn-sm"
              >
                {checkIn.isPending ? '补卡中…' : '补卡'}
              </button>
            </div>
          ) : (
            <p className="mt-4 text-sm text-muted">
              {mine.length ? (
                <>
                  我本周 <b className="font-num text-navy">{attended}</b>
                  <span className="font-num">/{mine.length}</span> 个训练日已打卡
                </>
              ) : (
                '本周还没到训练日'
              )}
              {attendance.data.required > 0 && (
                <>
                  {' · '}全团出勤率{' '}
                  <b className="font-num text-navy">
                    {Math.round(attendance.data.attendanceRate)}%
                  </b>
                </>
              )}
            </p>
          )}
          {checkIn.isError && (
            <p className="mt-2 text-sm text-zhu">{checkInErrorText(checkIn.error)}</p>
          )}
          {attendance.data.ranking.length > 0 && (
            <details className="mt-3 text-sm">
              <summary className="xm-disclosure cursor-pointer py-2 font-semibold text-navy">
                本周出勤榜
              </summary>
              <ol className="mt-1 space-y-1">
                {attendance.data.ranking.slice(0, 10).map((row) => (
                  <li key={row.rank} className="flex items-center gap-3">
                    <span className="w-5 font-num text-faint">{row.rank}</span>
                    <span className="flex-1 truncate">{row.name}</span>
                    <span className="font-num">{Math.round(row.attendanceRate)}%</span>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </div>
      )}
    </Section>
  );
}

const STATE_LABEL = {
  done: '已打卡',
  leave: '请假',
  today: '今天，还没打卡',
  missed: '没打卡',
  rest: '不是训练日',
  future: '还没到',
  before: '还没入团',
} as const;
