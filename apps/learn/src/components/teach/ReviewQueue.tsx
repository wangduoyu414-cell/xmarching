'use client';

import { useQuery } from '@tanstack/react-query';
import { Section, Skeleton } from '@/components/States';
import { api, call } from '@/lib/client';
import type { WorkScope } from '@/lib/teach';
import { RowLink } from './TeachHome';

const TIME = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Shanghai',
});

/**
 * 待点评（WP2.11）：本团或本营作业里已交、还没评分的提交，先交的在前。
 * 点进去逐拍点评、评分，必要时退回重交。
 */
export function ReviewQueue({ scope }: { scope: WorkScope }) {
  const homework = useQuery({
    queryKey: ['homework', 'manage', scope.type, scope.id],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/manage/homework', {
          params: {
            query: {
              ...(scope.type === 'TEAM' ? { teamId: scope.id } : { campId: scope.id }),
              pageSize: 50,
            },
          },
        }),
      ),
  });
  const submissions = useQuery({
    queryKey: ['submissions', 'manage', 'SUBMITTED'],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/manage/homework-submissions', {
          params: { query: { status: 'SUBMITTED', pageSize: 100 } },
        }),
      ),
  });
  const ours = new Set((homework.data?.items ?? []).map((h) => h.id));
  const items = (submissions.data?.items ?? [])
    .filter((s) => ours.has(s.homeworkId))
    .sort((a, b) => a.submittedAt.localeCompare(b.submittedAt));

  return (
    <Section
      title="待点评"
      more={
        items.length ? <span className="font-num text-sm text-muted">{items.length}</span> : null
      }
    >
      {submissions.isPending || homework.isPending ? (
        <Skeleton rows={2} />
      ) : items.length ? (
        <ul className="space-y-2">
          {items.map((s) => (
            <li key={s.id}>
              <RowLink
                href={`/teach/submissions/${s.id}`}
                title={`${s.userName ?? '学员'} · ${s.homeworkTitle ?? '作业'}`}
                meta={`${TIME.format(new Date(s.submittedAt))} 交的${s.attempt > 1 ? ' · 重交' : ''}${
                  s.mediaStatus !== 'READY' && s.mediaStatus !== 'NONE' ? ' · 录像处理中' : ''
                }`}
              />
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted">没有等你点评的作业。</p>
      )}
    </Section>
  );
}
