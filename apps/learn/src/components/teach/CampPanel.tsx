'use client';

import { useQuery } from '@tanstack/react-query';
import { ErrorState, Section, Skeleton } from '@/components/States';
import { api, call } from '@/lib/client';
import { collectPages } from '@/lib/homework-pages';
import { sectionLabel } from '@/lib/learn';

const DATE = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});

const STATUS: Record<string, string> = {
  ENROLLED: '在营',
  COMPLETED: '已结营',
  CANCELLED: '已退出',
};

/** 学习营（09 §4.2：给没有乐团的个人，按声部和水平开班）：营期、名额和营员名单 */
export function CampPanel({ campId }: { campId: string }) {
  const camp = useQuery({
    queryKey: ['camp', campId],
    queryFn: () => call(() => api.GET('/api/v1/camps/{id}', { params: { path: { id: campId } } })),
  });
  const roster = useQuery({
    queryKey: ['camp-roster', campId],
    queryFn: ({ signal }) =>
      collectPages(
        (page) =>
          call(() =>
            api.GET('/api/v1/camps/{id}/enrollments', {
              params: { path: { id: campId }, query: { page, pageSize: 100 } },
              signal,
            }),
          ),
        signal,
      ),
  });
  const people = roster.data?.items ?? [];
  return (
    <Section title="营员">
      {camp.isPending ? (
        <Skeleton rows={2} />
      ) : camp.isError ? (
        <ErrorState error={camp.error} retry={() => void camp.refetch()} />
      ) : (
        <div className="card px-4 py-4">
          <p className="text-sm text-muted">
            {camp.data.term} · 水平 {camp.data.level} · {sectionLabel(camp.data.sectionCode)}
          </p>
          <p className="mt-1 text-sm text-muted">
            {DATE.format(new Date(camp.data.startAt))} 至 {DATE.format(new Date(camp.data.endAt))}
            {' · '}
            <span className="font-num">{camp.data.enrolledCount}</span>/
            <span className="font-num">{camp.data.capacity}</span> 人
          </p>
          {roster.isPending ? (
            <div className="mt-3 h-10 animate-pulse rounded-[4px] bg-surface" />
          ) : roster.isError ? (
            <ErrorState error={roster.error} retry={() => void roster.refetch()} />
          ) : people.length ? (
            <details className="mt-3 border-t border-line" open={people.length <= 8}>
              <summary className="xm-disclosure cursor-pointer pt-3 text-sm font-semibold text-navy">
                营员名单 · {people.length} 人
              </summary>
              <ul className="mt-3 max-h-96 divide-y divide-line overflow-auto">
                {people.map((p) => (
                  <li
                    key={p.id}
                    className="flex flex-wrap items-center justify-between gap-1 py-2 text-sm"
                  >
                    <span className="font-semibold [overflow-wrap:anywhere]">{p.userName}</span>
                    <span className="text-muted">
                      {STATUS[p.status] ?? p.status} · {DATE.format(new Date(p.joinedAt))} 加入
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : (
            <p className="mt-3 text-sm text-muted">还没有人报名。</p>
          )}
        </div>
      )}
    </Section>
  );
}
