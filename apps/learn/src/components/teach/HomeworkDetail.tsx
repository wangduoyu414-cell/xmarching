'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2 } from 'lucide-react';
import { type CSSProperties } from 'react';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Section, Skeleton } from '@/components/States';
import { sectionLabel } from '@/lib/learn';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { dueText, HOMEWORK_KIND, localText } from '@/lib/homework';
import { useMe } from '@/lib/session';
import { RowLink } from './TeachHome';

const STATUS = {
  SUBMITTED: { label: '待点评', tone: 'var(--color-teng-deep)' },
  GRADED: { label: '已点评', tone: 'var(--color-lv-deep)' },
  RETURNED: { label: '已退回', tone: 'var(--color-zhu)' },
} as const;

const TIME = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Asia/Shanghai',
});

/**
 * 一份作业：要求、截止、谁交了；点进去逐拍点评。到期前可以提前关闭。
 * allDone：从点评页“保存并回到列表”过来，顶部提示本作业已全部批完。
 */
export function HomeworkDetail({ id, allDone = false }: { id: string; allDone?: boolean }) {
  const { me, loading } = useMe();
  const queryClient = useQueryClient();
  const homework = useQuery({
    queryKey: ['homework', id],
    queryFn: () => call(() => api.GET('/api/v1/homework/{id}', { params: { path: { id } } })),
    enabled: Boolean(me),
  });
  const submissions = useQuery({
    queryKey: ['submissions', 'manage', 'homework', id],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/manage/homework-submissions', {
          params: { query: { homeworkId: id, pageSize: 100 } },
        }),
      ),
    enabled: Boolean(me),
  });
  const close = useMutation({
    mutationFn: () =>
      call(() =>
        api.PATCH('/api/v1/homework/{id}', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { status: 'CLOSED', version: homework.data!.version },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['homework'] }),
  });

  const h = homework.data;
  const items = [...(submissions.data?.items ?? [])].sort((a, b) =>
    a.submittedAt.localeCompare(b.submittedAt),
  );
  const pendingCount = items.filter((s) => s.status === 'SUBMITTED').length;
  // 刚评完回来时缓存里那份可能还是“待点评”，列表重新取回之前先照点评页的判断显示；
  // 取回之后以列表为准（期间又有人交了就不再说“全部批完”）
  const showAllDone =
    allDone && (pendingCount === 0 || (submissions.isFetching && !submissions.isFetchedAfterMount));
  const back = h
    ? `/teach?${h.scopeType === 'CAMP' ? `camp=${h.scopeId}` : `team=${h.teamId ?? h.scopeId}`}`
    : '/teach';

  return (
    <main className="pb-10">
      <AppBar title="作业" back={back} />
      {me && showAllDone && (
        <p
          role="status"
          className="mx-4 mt-4 flex items-center gap-2 rounded-[4px] bg-lv-soft px-3 py-2.5 text-sm font-semibold text-lv-deep"
        >
          <CheckCircle2 aria-hidden="true" className="size-5 shrink-0" />
          本作业已全部批完
        </p>
      )}
      {loading || homework.isPending ? (
        <Skeleton rows={3} />
      ) : !me ? (
        <LoginCard />
      ) : homework.isError ? (
        <ErrorState error={homework.error} retry={() => void homework.refetch()} />
      ) : (
        h && (
          <>
            <section className="px-4 pt-4">
              <p className="text-xs font-semibold text-faint">
                {HOMEWORK_KIND[h.kind]}作业 · {h.campTitle ?? localText(h.teamName) ?? ''}
                {h.sectionCode ? ` · ${sectionLabel(h.sectionCode)}声部` : ''}
              </p>
              <h1 className="title mt-1 text-[1.375rem] leading-snug">{h.title}</h1>
              <p className="mt-1 text-sm text-muted">
                {h.status === 'OPEN' ? dueText(h.dueAt) : '已关闭'}
                {h.lesson ? ` · 对应课时：${h.lesson.title}` : ''}
              </p>
              {h.instructions && (
                <p className="mt-3 max-w-2xl whitespace-pre-line leading-relaxed">
                  {h.instructions}
                </p>
              )}
              {h.status === 'OPEN' && (
                <button
                  type="button"
                  disabled={close.isPending}
                  onClick={() => close.mutate()}
                  className="mt-3 h-9 text-sm font-semibold text-muted underline underline-offset-4"
                >
                  {close.isPending ? '关闭中…' : '提前关闭作业'}
                </button>
              )}
              {close.isError && <p className="mt-2 text-sm text-zhu">{errorText(close.error)}</p>}
            </section>
            <Section
              title={`已交 ${items.length} 份`}
              more={<span className="text-sm text-muted">待点评 {pendingCount}</span>}
            >
              {submissions.isPending ? (
                <Skeleton rows={2} />
              ) : submissions.isError ? (
                <ErrorState error={submissions.error} retry={() => void submissions.refetch()} />
              ) : items.length ? (
                <ul className="grid gap-2 lg:grid-cols-2">
                  {items.map((s) => (
                    <li key={s.id}>
                      <RowLink
                        href={`/teach/submissions/${s.id}`}
                        title={s.userName ?? '学员'}
                        meta={`${TIME.format(new Date(s.submittedAt))} 交的${s.attempt > 1 ? ' · 重交' : ''}${
                          s.grade != null ? ` · ${s.grade} 分` : ''
                        }`}
                        tag={
                          <span
                            className="tag shrink-0"
                            style={{ '--tag': STATUS[s.status].tone } as CSSProperties}
                          >
                            {STATUS[s.status].label}
                          </span>
                        }
                      />
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted">还没有人交。</p>
              )}
            </Section>
          </>
        )
      )}
    </main>
  );
}
