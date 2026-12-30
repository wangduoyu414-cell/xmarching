'use client';

import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { ErrorState, Section, Skeleton } from '@/components/States';
import { beijingToday, dayLabel } from '@/lib/checkin';
import { api, call } from '@/lib/client';
import { sectionLabel } from '@/lib/learn';

/**
 * 本周出勤（WP1.10 验收“老师看到本团本周的出勤率”）：全团出勤率，下面逐人列出。
 * 出勤率低的排在前面，方便老师先联系；批准的请假不算缺勤。
 */
export function AttendancePanel({ teamId }: { teamId: string }) {
  const today = beijingToday();
  const attendance = useQuery({
    queryKey: ['attendance', teamId, today, 'teacher'],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/teams/{id}/attendance', {
          params: { path: { id: teamId }, query: { date: today } },
        }),
      ),
  });

  return (
    <Section title="本周出勤">
      {attendance.isPending ? (
        <Skeleton rows={2} />
      ) : attendance.isError ? (
        <ErrorState error={attendance.error} retry={() => void attendance.refetch()} />
      ) : (
        <div className="border-y border-line bg-white px-4 py-4">
          <div className="flex items-end justify-between gap-3">
            <p>
              <span className="font-num text-[2rem] font-semibold leading-none text-navy">
                {attendance.data.required ? Math.round(attendance.data.attendanceRate) : '—'}
              </span>
              {attendance.data.required > 0 && <span className="ml-0.5 text-sm text-muted">%</span>}
            </p>
            <p className="text-right text-sm text-muted">
              {dayLabel(attendance.data.weekStart).split(' ')[0]}–
              {dayLabel(attendance.data.weekEnd).split(' ')[0]}
              <br />
              <span className="font-num">{attendance.data.checkedIn}</span> /{' '}
              <span className="font-num">{attendance.data.required}</span> 人次 · 请假{' '}
              <span className="font-num">{attendance.data.leaveCount}</span>
            </p>
          </div>
          {attendance.data.required > 0 && (
            <div aria-hidden="true" className="mt-4 h-1.5 overflow-hidden bg-surface">
              <div
                className="h-full bg-lv-deep motion-safe:transition-[width] motion-safe:duration-500"
                style={{ width: Math.min(100, attendance.data.attendanceRate) + '%' }}
              />
            </div>
          )}
          {attendance.data.trainingDates.length === 0 && (
            <p className="mt-2 text-sm text-muted">本周还没到训练日。</p>
          )}
          {attendance.data.members.length > 0 && (
            <details
              className="mt-3 border-t border-line"
              open={attendance.data.members.length <= 8}
            >
              <summary className="xm-disclosure cursor-pointer pt-3 text-sm font-semibold text-navy">
                出勤明细 · {attendance.data.members.length} 人
              </summary>
              <div className="max-h-96 overflow-auto">
                <table className="mt-3 w-full text-sm">
                  <thead>
                    <tr className="text-left text-xs text-faint">
                      <th className="pb-2 font-semibold">队员</th>
                      <th className="pb-2 font-semibold">声部</th>
                      <th className="pb-2 text-right font-semibold">打卡</th>
                      <th className="pb-2 text-right font-semibold">请假</th>
                      <th className="pb-2 text-right font-semibold">出勤率</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {[...attendance.data.members]
                      .sort((a, b) => a.attendanceRate - b.attendanceRate)
                      .map((m) => (
                        <tr key={m.userId}>
                          <td className="max-w-32 py-2 pr-1 font-semibold [overflow-wrap:anywhere]">
                            {m.nickname}
                          </td>
                          <td className="py-2 text-muted">
                            {m.sectionCode ? sectionLabel(m.sectionCode) : '—'}
                          </td>
                          <td className="whitespace-nowrap py-2 text-right font-num">
                            {m.checkedIn}/{m.expected}
                          </td>
                          <td className="py-2 text-right font-num">{m.leaveCount || '—'}</td>
                          <td
                            className={clsx(
                              'py-2 text-right font-num font-semibold',
                              m.required > 0 && m.attendanceRate < 60 ? 'text-zhu' : 'text-navy',
                            )}
                          >
                            {m.required ? `${Math.round(m.attendanceRate)}%` : '—'}
                          </td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </details>
          )}
        </div>
      )}
    </Section>
  );
}
