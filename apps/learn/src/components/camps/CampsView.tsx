'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { SponsorBadge } from '@xmarching/community-ui';
import { ChevronRight } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { campPages } from '@/lib/checkin';
import { collectPages } from '@/lib/homework-pages';
import { AppBar } from '@/components/AppBar';
import { ErrorState, Section, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey, type Me } from '@/lib/client';
import { sectionLabel } from '@/lib/learn';
import { IntakeNotice, useIntake } from '@/components/IntakeNotice';
import { loginHref, siteHref, useMe } from '@/lib/session';

const DATE = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});
const KIND: Record<string, string> = {
  SECTION: '声部挑战',
  FESTIVAL: '节令挑战',
  CLOUD_BAND: '云乐团',
};

/**
 * 学习营与挑战（09 §4.2）：学习营给没有乐团的个人，由平台按声部和水平开班；营里一起打卡、交作业。
 * 挑战：声部挑战、节令挑战、云乐团。
 */
export function CampsView() {
  const { me, loading } = useMe();
  const intake = useIntake({ kind: 'write' });
  const queryClient = useQueryClient();
  const open = useQuery({
    queryKey: ['camps', 'OPEN'],
    queryFn: ({ signal }) =>
      collectPages(
        (page) =>
          call(() =>
            api.GET('/api/v1/camps', {
              params: { query: { status: 'OPEN', page, pageSize: 100 } },
              signal,
            }),
          ),
        signal,
      ),
  });
  const mine = useQuery({
    queryKey: ['my-camps', me?.id],
    queryFn: ({ signal }) => campPages(signal),
    enabled: Boolean(me),
  });
  const enrolled = new Set(
    (mine.data?.items ?? []).filter((e) => e.status === 'ENROLLED').map((e) => e.campId),
  );
  const enroll = useMutation({
    mutationFn: (id: string) =>
      call(() =>
        api.POST('/api/v1/camps/{id}/enroll', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
        }),
      ),
    onSuccess: () => {
      for (const key of ['my-camps', 'camps', 'my-homework'])
        void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
  const leave = useMutation({
    mutationFn: ({ id, version }: { id: string; version: number }) =>
      call(() =>
        api.PATCH('/api/v1/camp-enrollments/{id}', {
          params: { path: { id }, header: { 'Idempotency-Key': idempotencyKey() } },
          body: { status: 'CANCELLED', version },
        }),
      ),
    onSuccess: () => {
      for (const key of ['my-camps', 'camps'])
        void queryClient.invalidateQueries({ queryKey: [key] });
    },
  });
  const myCamps = (mine.data?.items ?? []).filter((e) => e.status === 'ENROLLED');

  return (
    <main className="academy-columns pb-8 [overflow-wrap:anywhere]">
      <AppBar title="学习营" back="/" />
      {me && mine.isError && <ErrorState error={mine.error} retry={() => void mine.refetch()} />}
      {me && mine.isSuccess && myCamps.length > 0 && (
        <Section title="我的学习营">
          <ul className="space-y-2">
            {myCamps.map((e) => (
              <li key={e.id} className="card-flat flex flex-wrap items-center gap-3 px-4 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{e.campTitle}</span>
                  <span className="text-sm text-muted">
                    {DATE.format(new Date(e.joinedAt))} 加入
                  </span>
                </span>
                <Link href={`/checkin?camp=${e.campId}`} className="btn btn-ghost btn-sm">
                  营里打卡
                </Link>
                <button
                  type="button"
                  disabled={leave.isPending || !!intake.block}
                  onClick={() => leave.mutate({ id: e.id, version: e.version })}
                  className="min-h-11 px-2 text-sm font-semibold text-muted"
                >
                  退营
                </button>
              </li>
            ))}
          </ul>
          {leave.isError && <p className="mt-2 text-sm text-zhu">{errorText(leave.error)}</p>}
        </Section>
      )}

      <Section title={intake.block ? '学习营安排' : '开放报名'}>
        {((open.data?.items.length ?? 0) > 0 || myCamps.length > 0) && (
          <IntakeNotice state={intake} />
        )}
        {open.isPending ? (
          <Skeleton rows={2} />
        ) : open.isError ? (
          <ErrorState error={open.error} retry={() => void open.refetch()} />
        ) : open.data.items.length ? (
          <ul className="grid gap-3 lg:grid-cols-2">
            {open.data.items.map((camp) => (
              <li key={camp.id} className="card px-4 py-4">
                <p className="title text-[1.125rem] leading-snug">{camp.title}</p>
                <p className="mt-1 text-sm text-muted">
                  {sectionLabel(camp.sectionCode)} · 水平 {camp.level} · {camp.term}
                </p>
                <p className="mt-1 text-sm text-muted">
                  {DATE.format(new Date(camp.startAt))} 至 {DATE.format(new Date(camp.endAt))} ·
                  营负责人 {camp.headTeacherName}
                </p>
                <div className="mt-3 flex items-center justify-between gap-3">
                  <span className="text-sm">
                    剩 <b className="font-num text-navy">{camp.remaining}</b> 个名额
                  </span>
                  {loading ? null : enrolled.has(camp.id) ? (
                    <span className="tag">已报名</span>
                  ) : intake.block ? null : !me ? (
                    <a className="btn btn-ghost btn-sm" href={loginHref('/camps')}>
                      登录后报名
                    </a>
                  ) : !mine.isSuccess ? (
                    <span className="text-sm text-muted">
                      {mine.isError ? '请先重试报名记录' : '核对报名记录中…'}
                    </span>
                  ) : (
                    <button
                      type="button"
                      disabled={enroll.isPending || camp.remaining <= 0}
                      onClick={() => enroll.mutate(camp.id)}
                      className="btn btn-flag btn-sm disabled:opacity-50"
                    >
                      {camp.remaining <= 0 ? '已满' : '报名'}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-muted">目前没有开放报名的学习营，你可以先选一节课练习。</p>
            <Link href="/courses" className="btn btn-ghost btn-sm">
              去选课
            </Link>
          </div>
        )}
        {enroll.isError && <p className="mt-2 text-sm text-zhu">{errorText(enroll.error)}</p>}
      </Section>

      <CampExamples />
      {!loading && <Challenges me={me} />}
    </main>
  );
}

function CampExamples() {
  const examples = useQuery({
    queryKey: ['camp-examples'],
    queryFn: ({ signal }) =>
      call(() =>
        api
          .GET('/api/v1/articles', {
            params: { query: { placement: 'learn.camps.examples', pageSize: 3 } },
            signal,
          })
          .then((reply) =>
            reply.response.status === 400
              ? api.GET('/api/v1/articles', {
                  params: { query: { tag: '学习营示例', channel: 'NEWS', pageSize: 3 } },
                  signal,
                })
              : reply,
          ),
      ),
    staleTime: 60000,
    retry: false,
  });
  const items = examples.data?.items.filter((item) => !item.activity);
  if (!items?.length) return null;
  return (
    <Section title="学习营示例">
      <ul className="grid gap-3 lg:grid-cols-2">
        {items.map((item, index) => (
          <li key={item.id} className="card overflow-hidden only:col-span-full">
            <a
              className="group flex h-full flex-col sm:flex-row"
              href={siteHref('/learning/' + encodeURIComponent(item.slug))}
            >
              {item.cover && (
                <div className="relative min-h-32 bg-surface sm:w-[36%] sm:max-w-sm sm:shrink-0">
                  <Image
                    src={item.cover.url}
                    alt=""
                    fill
                    unoptimized
                    loading={index === 0 ? 'eager' : 'lazy'}
                    className="object-cover"
                  />
                </div>
              )}
              <div className="min-w-0 p-4 sm:flex-1 sm:self-center sm:p-5">
                <span className="tag">仅供演示 · 不开放报名</span>
                <h3 className="title mt-2 text-lg leading-snug">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-muted">{item.summary}</p>
                <span className="mt-4 inline-flex items-center gap-1 font-semibold text-navy group-hover:underline">
                  查看训练安排
                  <ChevronRight className="size-4" aria-hidden="true" />
                </span>
              </div>
            </a>
          </li>
        ))}
      </ul>
    </Section>
  );
}

function Challenges({ me }: { me: Me | null | undefined }) {
  const challenges = useQuery({
    queryKey: ['challenges', 'OPEN', me?.id],
    queryFn: ({ signal }) =>
      collectPages(
        (page) =>
          call(() =>
            api.GET('/api/v1/challenges', {
              params: { query: { status: 'OPEN', pageSize: 100, page } },
              signal,
            }),
          ),
        signal,
      ),
    enabled: Boolean(me),
    retry: false,
  });
  const items = challenges.data?.items ?? [];
  if (me && challenges.isError)
    return (
      <Section title="挑战">
        <ErrorState error={challenges.error} retry={() => void challenges.refetch()} />
      </Section>
    );
  if (!me || !items.length) return null;
  return (
    <Section title="挑战">
      <ul className="space-y-2">
        {items.map((c) => (
          <li key={c.id}>
            <Link
              href={`/challenges/${c.id}`}
              className="card-flat flex items-center gap-3 px-4 py-3"
            >
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{c.title}</span>
                <span className="text-sm text-muted">
                  {KIND[c.kind] ?? c.kind} · {DATE.format(new Date(c.endAt))} 结束
                </span>
                {c.sponsor && (
                  <SponsorBadge sponsor={c.sponsor} interactive={false} className="mt-1" />
                )}
              </span>
              <ChevronRight aria-hidden="true" className="size-5 text-faint" />
            </Link>
          </li>
        ))}
      </ul>
    </Section>
  );
}
