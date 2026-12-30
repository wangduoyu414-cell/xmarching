'use client';
import { submissionsFor } from '@/lib/homework-pages';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useConfirm } from '@xmarching/community-ui';
import { CheckCircle2 } from 'lucide-react';
import { type CSSProperties, useState } from 'react';
import clsx from 'clsx';
import { HomeworkImages } from '@/components/homework/HomeworkImages';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Section, Skeleton } from '@/components/States';
import { sectionLabel } from '@/lib/learn';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { dueText, HOMEWORK_KIND, isPastDue, localText } from '@/lib/homework';
import { latestAttempts } from '@/lib/review-flow';
import { followUpLabels, outcomeLabels, targetText } from '@/lib/review-timing';
import { useMe } from '@/lib/session';
import { ClassNoticeButton } from './ClassNoticeSheet';
import { RowLink } from './TeachHome';

const STATUS = {
  SUBMITTED: { label: '待点评', tone: 'var(--color-teng-text)' },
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
 * created：刚布置完，顶部提示并给“发到班级群”（B15）。
 */
export function HomeworkDetail({
  id,
  allDone = false,
  created = false,
}: {
  id: string;
  allDone?: boolean;
  created?: boolean;
}) {
  const { me, loading } = useMe();
  const [bucket, setBucket] = useState('全部');
  const confirm = useConfirm();
  const queryClient = useQueryClient();
  const homework = useQuery({
    queryKey: ['homework', id, me?.id],
    queryFn: ({ signal }) =>
      call(() => api.GET('/api/v1/homework/{id}', { params: { path: { id } }, signal })),
    enabled: Boolean(me),
  });
  const submissions = useQuery({
    queryKey: ['submissions', 'manage', 'homework', id, me?.id],
    queryFn: ({ signal }) => submissionsFor(id, false, signal),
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
  const offline = useMutation({
    mutationFn: (userId: string) =>
      call(() =>
        api.POST('/api/v1/manage/homework/{id}/confirm-offline', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { userId, version: h!.version },
        }),
      ),
    onSuccess: async () => {
      await Promise.all(
        ['homework', 'my-homework'].map((key) =>
          queryClient.invalidateQueries({ queryKey: [key] }),
        ),
      );
    },
  });
  const offsite = h?.offlineStudents ?? [];
  const waiting = offsite.filter((s) => !s.confirmedAt);
  const offlineIds = new Set(offsite.map((s) => s.userId));
  const items = latestAttempts(submissions.data?.items ?? []).filter(
    (s) => s.status !== 'RETURNED' || !offlineIds.has(s.userId),
  );
  const retryOpen = h?.status === 'OPEN' && !isPastDue(h.dueAt);
  const groups = [
    { label: '全部', rows: items },
    { label: '重交待看', rows: items.filter((s) => s.status === 'SUBMITTED' && s.attempt === 2) },
    { label: '首交待评', rows: items.filter((s) => s.status === 'SUBMITTED' && s.attempt === 1) },
    { label: retryOpen ? '待重交' : '未重交', rows: items.filter((s) => s.status === 'RETURNED') },
    { label: '已点评', rows: items.filter((s) => s.status === 'GRADED') },
  ].filter((g) => g.rows.length);
  const selected = groups.find((g) => g.label === bucket) ?? groups[0];
  const pendingCount = items.filter((s) => s.status === 'SUBMITTED').length;
  const showAllDone =
    allDone && submissions.isSuccess && !submissions.isFetching && pendingCount === 0;
  const group = h
    ? [
        h.campTitle ?? localText(h.teamName),
        h.sectionCode ? `${sectionLabel(h.sectionCode)}声部` : null,
      ]
        .filter(Boolean)
        .join(' · ')
    : '';
  const notice = h && h.status === 'OPEN' && (
    <ClassNoticeButton
      kind="HOMEWORK"
      path={`/homework/${h.id}`}
      data={{ title: h.title, group, dueAt: h.dueAt }}
      tone={created ? 'navy' : 'ghost'}
    />
  );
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
          当前可见的提交已全部批完
        </p>
      )}
      {loading || (me && homework.isPending) ? (
        <Skeleton rows={3} />
      ) : !me ? (
        <LoginCard />
      ) : homework.isError ? (
        <ErrorState error={homework.error} retry={() => void homework.refetch()} />
      ) : (
        h && (
          <>
            {created && h.status === 'OPEN' && (
              <div
                role="status"
                className="mx-4 mt-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-[4px] bg-lv-soft px-3 py-2.5"
              >
                <p className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold text-lv-deep">
                  <CheckCircle2 aria-hidden="true" className="size-5 shrink-0" />
                  作业已布置，学员在学堂里能看到。发到班级群提醒一下？
                </p>
                {notice}
              </div>
            )}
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
              {h.kind !== 'CHECKIN' && h.mediaEnabled === false && (
                <p className="mt-2 text-sm text-zhu" role="status">
                  当前已停用录音和录像提交。
                  {h.requiresRecordingConsent
                    ? '可为符合条件的未成年学员确认线下示范。'
                    : '请调整作业要求，或联系管理员核对录制设置。'}
                </p>
              )}
              {h.lessonId &&
                (!h.lesson ||
                  h.lesson.targetAvailable === false ||
                  h.lesson.accessAllowed === false) && (
                  <p className="mt-2 text-sm text-zhu">
                    {!h.lesson
                      ? '课时已下线或尚未就绪。'
                      : h.lesson.accessAllowed === false
                        ? '当前账号无法访问课时。'
                        : '原练习段落已变更，无法准确定位。'}
                    请核对课程和作业要求，及时通知学员。
                  </p>
                )}
              {h.instructions && (
                <p className="mt-3 max-w-2xl whitespace-pre-line leading-relaxed">
                  {h.instructions}
                </p>
              )}
              <HomeworkImages urls={h.imageUrls} />
              {h.practiceTarget && (
                <p className="mt-2 break-words text-sm font-semibold text-navy">
                  {targetText(h.practiceTarget)}
                </p>
              )}
              {h.requiresRecordingConsent && (
                <p className="mt-2 text-sm text-muted">
                  未成年学员需家长同意后录制，也可线下示范。
                </p>
              )}
              {h.status === 'OPEN' && (
                <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
                  {!created && notice}
                  <button
                    type="button"
                    disabled={close.isPending}
                    onClick={() => close.mutate()}
                    className="h-9 text-sm font-semibold text-muted underline underline-offset-4"
                  >
                    {close.isPending ? '关闭中…' : '提前关闭作业'}
                  </button>
                </div>
              )}
              {close.isError && <p className="mt-2 text-sm text-zhu">{errorText(close.error)}</p>}
            </section>
            {offsite.length > 0 && (
              <Section
                title={'线下示范 · ' + offsite.length}
                more={<span className="text-sm text-muted">待确认 {waiting.length}</span>}
              >
                <ul className="grid gap-2 lg:grid-cols-2">
                  {[...waiting, ...offsite.filter((s) => s.confirmedAt)].map((s) => (
                    <li
                      key={s.userId}
                      className="card-flat flex flex-wrap items-center justify-between gap-2 px-4 py-3"
                    >
                      <span className="break-words font-semibold">{s.userName}</span>
                      {s.confirmedAt ? (
                        <span className="text-sm text-lv-deep">
                          已确认 · {TIME.format(new Date(s.confirmedAt))}
                        </span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-ghost btn-sm disabled:opacity-50"
                          disabled={offline.isPending}
                          onClick={async () => {
                            if (
                              await confirm({
                                title: '确认已看过这次示范？',
                                body:
                                  s.userName +
                                  ' · ' +
                                  h.title +
                                  '。仅记录当面完成，不生成录音、录像或线上提交。',
                                confirmText: '确认已示范',
                              })
                            )
                              offline.mutate(s.userId);
                          }}
                        >
                          确认已示范
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                {offline.isError && (
                  <p role="alert" className="mt-2 text-sm text-zhu">
                    {errorText(offline.error)}
                  </p>
                )}
              </Section>
            )}
            {h.missingStudents && h.missingStudents.length > 0 && (
              <Section title={'未交 · ' + h.missingStudents.length}>
                <details className="card-flat px-4 py-3 text-sm">
                  <summary className="xm-disclosure cursor-pointer font-semibold text-navy">
                    查看未交学员名单
                  </summary>
                  <ul className="mt-3 flex flex-wrap gap-2">
                    {h.missingStudents.map((s) => (
                      <li key={s.userId} className="tag">
                        {s.userName}
                      </li>
                    ))}
                  </ul>
                </details>
              </Section>
            )}
            <Section
              title={submissions.isSuccess ? `可见提交 · ${items.length} 人` : '可见提交'}
              more={
                submissions.isSuccess && (
                  <span className="text-sm text-muted">待点评 {pendingCount}</span>
                )
              }
            >
              {submissions.isPending ? (
                <Skeleton rows={2} />
              ) : submissions.isError ? (
                <ErrorState error={submissions.error} retry={() => void submissions.refetch()} />
              ) : selected ? (
                <>
                  <div
                    className="mb-3 flex flex-wrap gap-2"
                    role="group"
                    aria-label="按提交状态查看学员"
                  >
                    {groups.map((g) => (
                      <button
                        type="button"
                        key={g.label}
                        onClick={() => setBucket(g.label)}
                        aria-pressed={g.label === selected.label}
                        className={clsx(
                          'min-h-10 rounded-[3px] px-3 text-sm font-semibold',
                          g.label === selected.label
                            ? 'bg-navy text-white'
                            : 'bg-surface text-navy',
                        )}
                      >
                        {g.label} {g.rows.length}
                      </button>
                    ))}
                  </div>
                  <ul className="grid gap-2 lg:grid-cols-2">
                    {selected.rows.map((s) => (
                      <li key={s.id}>
                        <RowLink
                          href={`/teach/submissions/${s.id}`}
                          title={
                            (s.userName ?? '学员') +
                            (s.outcome ? ' · ' + outcomeLabels[s.outcome] : '')
                          }
                          meta={`${TIME.format(new Date(s.submittedAt))} 交的${s.attempt > 1 ? ' · 重交' : ''}${
                            s.grade != null ? ` · ${s.grade} 分` : ''
                          }`}
                          tag={
                            <span
                              className="tag shrink-0"
                              style={{ '--tag': STATUS[s.status].tone } as CSSProperties}
                            >
                              {s.followUp
                                ? followUpLabels[s.followUp]
                                : s.attempt === 2 && s.status === 'SUBMITTED'
                                  ? '重交待看'
                                  : s.status === 'RETURNED' && retryOpen
                                    ? '待重交'
                                    : STATUS[s.status].label}
                            </span>
                          }
                        />
                      </li>
                    ))}
                  </ul>
                </>
              ) : (
                <p className="text-sm text-muted">
                  目前没有可查看的提交。到期或受权限限制的素材不会列出。
                </p>
              )}
            </Section>
          </>
        )
      )}
    </main>
  );
}
