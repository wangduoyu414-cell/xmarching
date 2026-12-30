'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { collectPages } from '@/lib/homework-pages';
import { ScanLine } from 'lucide-react';
import Link from 'next/link';
import { AppBar } from '@/components/AppBar';
import { Empty, ErrorState, LoginCard, Section, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey, type Me } from '@/lib/client';
import { useMe } from '@/lib/session';
import { awaitingMyDecision, isCurrentConsent } from '@/lib/guardians';
import { useFeatureAvailable } from '@/lib/features';

const KIND: Record<string, string> = {
  BIND: '绑定为家长',
  ONBOARDING: '入团或入学',
  PURCHASE: '购买课程',
  CAMERA: '使用摄像头跟练',
  OPPORTUNITY: '投递机会',
  RAW_AUDIO: '保存原始录音',
  HOMEWORK_RECORDING: '作业录制',
};
/** 周报里后端给出可信来源的计数，其余不显示 */
const METRICS: {
  key: 'studyMinutes' | 'checkIns' | 'completedLessons' | 'homeworkSubmitted';
  label: string;
  unit: string;
}[] = [
  { key: 'studyMinutes', label: '学习', unit: '分钟' },
  { key: 'checkIns', label: '打卡', unit: '次' },
  { key: 'completedLessons', label: '学完', unit: '课时' },
  { key: 'homeworkSubmitted', label: '交作业', unit: '次' },
];
/** 周报的起止是北京时间的日历日期（YYYY-MM-DD），原样显示，不按看的人所在时区换算 */
function calendarDay(date: string): string {
  const [, month, day] = date.split('-');
  return `${Number(month)}/${Number(day)}`;
}
const BEIJING_DAY = new Intl.DateTimeFormat('zh-CN', {
  month: 'numeric',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});

/**
 * 家长视图（09 §4.9）：每个孩子本周的练习和出勤；需要家长同意的事一键同意或拒绝；
 * 绑定靠孩子出示的二维码（孩子在“我的”里生成），家长用微信扫一扫打开链接确认。
 */
export function ChildrenView() {
  const { me, loading } = useMe();
  if (loading) return <Skeleton rows={3} />;
  return (
    <main className="academy-columns pb-8 [overflow-wrap:anywhere]">
      <AppBar title="孩子" />
      {me ? (
        <Children me={me} />
      ) : (
        <LoginCard body="家长登录后可以绑定孩子，看孩子本周的练习，处理需要你同意的事。" />
      )}
    </main>
  );
}

function Children({ me }: { me: Me }) {
  const queryClient = useQueryClient();
  const marketEnabled = useFeatureAvailable('market');
  const children = useQuery({
    queryKey: ['children', me.id],
    queryFn: () => call(() => api.GET('/api/v1/me/children')),
    refetchOnWindowFocus: 'always',
    refetchInterval: (q) => (q.state.data?.some((c) => c.status === 'PENDING') ? 5000 : false),
  });
  const requests = useQuery({
    queryKey: ['guardian-requests', me.id],
    queryFn: () => call(() => api.GET('/api/v1/me/guardian-requests')),
    refetchOnWindowFocus: 'always',
    refetchInterval: 30_000,
  });
  const decide = useMutation({
    mutationFn: ({ id, approve }: { id: string; approve: boolean }) =>
      call(() =>
        api.POST(
          approve
            ? '/api/v1/guardian-requests/{id}/approve'
            : '/api/v1/guardian-requests/{id}/reject',
          {
            params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
            body: { reason: approve ? '家长在学堂同意' : '家长在学堂拒绝' },
          },
        ),
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['guardian-requests'] });
      void queryClient.invalidateQueries({ queryKey: ['children'] });
      void queryClient.invalidateQueries({ queryKey: ['homework'] });
      void queryClient.invalidateQueries({ queryKey: ['my-homework'] });
    },
  });

  if (children.isError)
    return <ErrorState error={children.error} retry={() => void children.refetch()} />;
  const names = new Map(children.data?.map((child) => [child.id, child.nickname]));
  const pending = awaitingMyDecision(requests.isSuccess ? requests.data : undefined, me.id).filter(
    (r) => isCurrentConsent(r),
  );

  return (
    <>
      {requests.isError && (
        <ErrorState error={requests.error} retry={() => void requests.refetch()} />
      )}
      {pending.length > 0 && (
        <Section
          title="等你同意"
          more={<span className="text-sm font-semibold text-zhu-text">{pending.length} 件</span>}
        >
          <ul className="space-y-2">
            {pending.map((request) => (
              <li key={request.id} className="card-flat border-l-4 border-l-teng px-4 py-4">
                <p className="flex items-center gap-2 text-[0.9375rem] font-semibold">
                  <span aria-hidden="true" className="size-2 rounded-full bg-zhu" />
                  {names.get(request.childUserId) ?? '孩子'} · {KIND[request.kind] ?? request.kind}
                </p>
                <p className="mt-1 whitespace-pre-line break-words text-sm text-muted">
                  {request.summary}
                </p>
                <p className="mt-1 text-xs text-faint">
                  {BEIJING_DAY.format(new Date(request.expiresAt))} 前处理
                </p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={decide.isPending}
                    onClick={() => decide.mutate({ id: request.id, approve: true })}
                    className="btn btn-flag btn-sm"
                  >
                    {request.kind === 'HOMEWORK_RECORDING' ? '同意本次录制' : '同意'}
                  </button>
                  <button
                    type="button"
                    disabled={decide.isPending}
                    onClick={() => decide.mutate({ id: request.id, approve: false })}
                    className="btn btn-ghost btn-sm"
                  >
                    {request.kind === 'HOMEWORK_RECORDING' ? '不同意，改线下示范' : '拒绝'}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {decide.isError && <p className="mt-2 text-sm text-zhu">{errorText(decide.error)}</p>}
        </Section>
      )}

      {marketEnabled && <MarketConsents names={names} userId={me.id} />}

      <Section title="我的孩子">
        {children.isPending ? (
          <Skeleton rows={2} />
        ) : children.data.length ? (
          <ul className="space-y-3">
            {children.data.map((child) => (
              <li key={child.id} id={child.id} className="scroll-mt-16 lg:scroll-mt-32">
                <ChildCard id={child.id} nickname={child.nickname} status={child.status} />
              </li>
            ))}
          </ul>
        ) : (
          <Empty
            title="还没有绑定孩子"
            body="让孩子在自己的学堂“我的 → 让家长绑定我”里出示二维码，用微信扫一扫打开，确认就能绑定。"
            action={<ScanLine aria-hidden="true" className="size-8 text-navy" />}
          />
        )}
      </Section>
    </>
  );
}

function ChildCard({ id, nickname, status }: { id: string; nickname: string; status: string }) {
  return (
    <div className="card px-4 py-4">
      <div className="flex items-center gap-3">
        <span className="grid size-11 place-items-center rounded-full bg-surface text-lg font-semibold text-navy ring-2 ring-navy ring-offset-2 ring-offset-white">
          {[...nickname][0]}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold">{nickname}</span>
          <span className="block text-xs text-faint">
            {status === 'APPROVED' ? '已绑定' : status === 'PENDING' ? '等孩子确认' : '已解除'}
          </span>
        </span>
        {status === 'APPROVED' && (
          <Link
            href={`/children/${id}`}
            className="inline-flex min-h-11 shrink-0 items-center text-sm font-semibold text-navy"
          >
            设置与名单
          </Link>
        )}
      </div>
      {status === 'APPROVED' && <ChildWeekly id={id} />}
    </div>
  );
}

/**
 * 周报：北京时间上一个完整周（周一到周日）。只显示后端有可信来源的计数（学习时长没有可靠来源，不显示），
 * 加上老师点评的摘要（只有文字，没有录音和画面标注）。
 */
export function ChildWeekly({ id }: { id: string }) {
  const { me } = useMe();
  const weekly = useQuery({
    queryKey: ['child-weekly', id, me?.id],
    enabled: Boolean(me),
    queryFn: () =>
      call(() => api.GET('/api/v1/me/children/{id}/weekly', { params: { path: { id } } })),
  });
  if (weekly.isError)
    return (
      <button
        type="button"
        className="mt-2 min-h-11 text-sm font-semibold text-navy underline"
        onClick={() => void weekly.refetch()}
      >
        周报读取失败，重试
      </button>
    );
  if (weekly.isPending) return <Skeleton rows={1} />;
  const w = weekly.data;
  const shown = METRICS.filter((m) => w.availableMetrics.includes(m.key));
  const review = w.teacherReviewSummary;
  return (
    <>
      <p className="mt-4 text-xs font-semibold text-faint">
        上周 {calendarDay(w.weekFrom)}–{calendarDay(w.weekTo)}
      </p>
      {shown.length > 0 && (
        <dl className="mt-2 grid grid-cols-[repeat(auto-fit,minmax(3.75rem,1fr))] gap-2 text-center">
          {shown.map((m) => (
            <div key={m.key} className="rounded-[3px] bg-surface px-1 py-2">
              <dt className="text-xs text-muted">{m.label}</dt>
              <dd className="mt-0.5 font-num text-lg font-semibold text-navy">
                {w[m.key]}
                <span className="ml-0.5 text-xs font-normal text-faint">{m.unit}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
      {review && review.reviewedHomework > 0 && (
        <div className="mt-3 rounded-[3px] bg-surface px-3 py-2.5 text-sm">
          <p className="font-semibold">
            老师点评了 <span className="font-num">{review.reviewedHomework}</span> 份作业
            {review.latestReviewedAt && (
              <span className="ml-1.5 text-xs font-normal text-faint">
                最近一次 {BEIJING_DAY.format(new Date(review.latestReviewedAt))}
              </span>
            )}
          </p>
          {review.latestFeedback && (
            <p className="mt-1 whitespace-pre-line leading-relaxed text-muted [overflow-wrap:anywhere]">
              “{review.latestFeedback}”
            </p>
          )}
        </div>
      )}
      {/* 摘要是给通知等纯文字场景用的，和上面的数字、点评重复；什么都没有时才显示 */}
      {w.summary && !shown.length && !review?.reviewedHomework && (
        <p className="mt-3 text-sm leading-relaxed text-muted">{w.summary}</p>
      )}
    </>
  );
}

/** 孩子想买作品授权时，家长在这里同意或拒绝（金额、乐团和赛季都写在请求里） */
function MarketConsents({ names, userId }: { names: Map<string, string>; userId: string }) {
  const queryClient = useQueryClient();
  const list = useQuery({
    queryKey: ['market-consents', userId],
    queryFn: ({ signal }) =>
      collectPages(
        (page) =>
          call(() =>
            api.GET('/api/v1/me/market-consents', {
              params: { query: { page, pageSize: 100 } },
              signal,
            }),
          ),
        signal,
      ),
    refetchOnWindowFocus: 'always',
    refetchInterval: 30_000,
    retry: false,
  });
  const decide = useMutation({
    mutationFn: ({ id, version, approve }: { id: string; version: number; approve: boolean }) =>
      call(() =>
        api.POST('/api/v1/market-consents/{id}/decide', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { decision: approve ? 'APPROVE' : 'REJECT', version },
        }),
      ),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['market-consents'] }),
  });
  const pending = (list.data?.items ?? []).filter(
    (c) => c.guardianUserId === userId && c.status === 'PENDING' && isCurrentConsent(c),
  );
  if (list.isError) return <ErrorState error={list.error} retry={() => void list.refetch()} />;
  if (!pending.length) return null;
  return (
    <Section title="作品购买待同意">
      <ul className="space-y-2">
        {pending.map((c) => (
          <li key={c.id} className="card-flat border-l-4 border-l-teng px-4 py-4">
            <p className="text-[0.9375rem] font-semibold">
              {names.get(c.childUserId) ?? '孩子'} 想买《{c.title}》
            </p>
            <p className="mt-1 text-sm text-muted">
              {new Intl.NumberFormat('zh-CN', { style: 'currency', currency: c.currency }).format(
                c.amount / 100,
              )}
              ，供本团本赛季使用
            </p>
            <p className="mt-1 text-xs text-faint">
              {BEIJING_DAY.format(new Date(c.expiresAt))} 前处理
            </p>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={decide.isPending}
                onClick={() => decide.mutate({ id: c.id, version: c.version, approve: true })}
                className="btn btn-flag btn-sm"
              >
                同意
              </button>
              <button
                type="button"
                disabled={decide.isPending}
                onClick={() => decide.mutate({ id: c.id, version: c.version, approve: false })}
                className="btn btn-ghost btn-sm"
              >
                拒绝
              </button>
            </div>
          </li>
        ))}
      </ul>
      {decide.isError && <p className="mt-2 text-sm text-zhu">{errorText(decide.error)}</p>}
    </Section>
  );
}
