'use client';

import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState, type CSSProperties } from 'react';
import { ErrorState, Section, Skeleton } from '@/components/States';
import { sectionLabel } from '@/lib/learn';
import { managedTasks } from '@/lib/homework-pages';
import { dueText, HOMEWORK_KIND, isPastDue } from '@/lib/homework';
import type { WorkScope } from '@/lib/teach';
import { RowLink } from './TeachHome';
import { useMe } from '@/lib/session';

export function NewHomeworkLink({
  scope,
  desktop = false,
}: {
  scope: WorkScope;
  desktop?: boolean;
}) {
  return (
    <Link
      href={`/teach/homework/new?${scope.type === 'TEAM' ? 'team' : 'camp'}=${scope.id}`}
      className={
        desktop
          ? 'btn btn-flag btn-flag-light hidden lg:inline-flex'
          : 'inline-flex h-11 items-center gap-1 text-sm font-semibold text-navy lg:hidden'
      }
    >
      <Plus aria-hidden="true" className="size-4" />
      布置作业
    </Link>
  );
}

/** 本团（或本营）的作业：进行中的在前；布置新作业 */
export function HomeworkPanel({ scope }: { scope: WorkScope }) {
  const { me } = useMe();
  const homework = useQuery({
    queryKey: ['homework', 'manage', scope.type, scope.id, me?.id],
    queryFn: ({ signal }) => managedTasks(scope, signal),
    enabled: Boolean(me),
  });
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const next = homework.data?.items.reduce((earliest, item) => {
      const due = Date.parse(item.dueAt);
      return item.status === 'OPEN' && due > now ? Math.min(earliest, due) : earliest;
    }, Infinity);
    if (!next || !Number.isFinite(next)) return;
    const timer = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(2_147_483_647, Math.max(0, next - Date.now())),
    );
    return () => window.clearTimeout(timer);
  }, [homework.data, now]);
  const active = (item: { status: string; dueAt: string }) =>
    item.status === 'OPEN' && !isPastDue(item.dueAt, now);
  const items = [...(homework.data?.items ?? [])].sort(
    (a, b) =>
      Number(active(b)) - Number(active(a)) ||
      (active(a) ? a.dueAt.localeCompare(b.dueAt) : b.dueAt.localeCompare(a.dueAt)),
  );
  return (
    <Section
      title="作业"
      more={homework.isSuccess && <span className="text-sm text-muted">{items.length} 份</span>}
    >
      {homework.isError ? (
        <ErrorState error={homework.error} retry={() => void homework.refetch()} />
      ) : homework.isPending ? (
        <Skeleton rows={2} />
      ) : items.length ? (
        <ul className="space-y-2">
          {items.map((h) => (
            <li key={h.id}>
              <RowLink
                href={`/teach/homework/${h.id}`}
                title={h.title}
                meta={`${HOMEWORK_KIND[h.kind]}${h.sectionCode ? ` · ${sectionLabel(h.sectionCode)}声部` : ''} · ${dueText(h.dueAt)}`}
                tag={
                  <span
                    className="tag shrink-0"
                    style={
                      {
                        '--tag': active(h) ? 'var(--color-navy)' : 'var(--color-faint)',
                      } as CSSProperties
                    }
                  >
                    {active(h) ? '进行中' : h.status === 'OPEN' ? '已截止' : '已关闭'}
                  </span>
                }
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">还没有布置作业。可以布置录像、录音或打卡作业。</p>
      )}
    </Section>
  );
}
