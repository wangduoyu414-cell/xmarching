'use client';

import { ApiError } from '@xmarching/api-types';
import { clsx } from 'clsx';
import { Download, X } from 'lucide-react';
import Link from 'next/link';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Empty, ErrorState, LoginCard, Skeleton } from '@/components/States';
import { isAvailable, useFeatures } from '@/lib/features';
import { ME_LINKS, type MeLink } from '@/lib/me-menu';
import { useMe } from '@/lib/session';
import { useAnnualReview } from '@/lib/use-annual-review';

/** 每个数字配一句话（后端只给标签） */
const LINE: Record<string, string> = {
  shows: '有你署名的公开节目',
  events: '署名节目参加的赛事',
  awards: '署名节目的获奖记录',
  credits: '确认过的署名',
  checkin: '每一次打卡，都是一拍',
  lesson_completed: '学完的课时',
  homework_submitted: '交给老师的作业',
  homework_graded: '已点评的作业',
  answer_accepted: '被采纳的回答',
};

const RECORDS: Partial<Record<string, [MeLink, string]>> = {
  shows: [ME_LINKS.participation, 'season'],
  events: [ME_LINKS.participation, 'season'],
  credits: [ME_LINKS.credits, 'graph'],
  checkin: [ME_LINKS.checkin, 'learning'],
};

/**
 * 年度回顾（09 §4.8）：像故事一样一屏一个数字，最后一屏可以分享。
 * 只放有数的指标；分享海报默认不带学校名。点右边下一屏、点左边上一屏，也可以用方向键。
 */
export function AnnualReview({ year }: { year: number }) {
  const { me, loading, error } = useMe();
  const features = useFeatures();
  if (loading || features.isPending) return <Skeleton />;
  if (error) return <ErrorState error={error} />;
  if (!me) return <LoginCard body="登录后看你这一年的年度回顾。" />;
  if (!isAvailable(features.data, 'yearbook')) return <Empty title="年度回顾暂未开放" />;
  return <Story key={me.id + '/' + year} userId={me.id} year={year} />;
}

function Story({ year, userId }: { year: number; userId: string }) {
  const review = useAnnualReview(userId, year);
  const features = useFeatures();
  const [slide, setIndex] = useState(0);

  const metrics = (review.data?.metrics ?? []).filter((m) => m.value > 0);
  const total = 1 + Math.max(metrics.length, 1) + (review.data?.highlights.length ? 1 : 0) + 1;
  const index = Math.min(slide, total - 1);
  const go = useCallback(
    (step: number) => setIndex((i) => Math.min(Math.max(i + step, 0), total - 1)),
    [total],
  );
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'ArrowRight') go(1);
      if (event.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [go]);

  if (review.isPending) return <Skeleton rows={3} />;
  if (review.isError)
    return review.error instanceof ApiError && review.error.status === 404 ? (
      <Waiting year={year} />
    ) : (
      <ErrorState error={review.error} retry={() => void review.refetch()} />
    );

  const r = review.data;
  const slides: { key: string; node: ReactNode }[] = [
    {
      key: 'cover',
      node: (
        <>
          <p className="font-num text-6xl font-bold text-teng">{r.year}</p>
          <p className="mt-4 text-2xl font-bold leading-snug">{r.title}</p>
          {r.caption && <p className="mt-3 text-white/80">{r.caption}</p>}
          <p className="mt-10 text-sm text-white/60">点右边继续</p>
        </>
      ),
    },
    ...(metrics.length
      ? metrics.map((m) => {
          const link = RECORDS[m.key];
          const record = link && isAvailable(features.data, link[1]) ? link[0] : undefined;
          return {
            key: m.key,
            node: (
              <>
                <p className="text-sm tracking-widest text-white/70">{m.label}</p>
                <p className="mt-3 font-num text-8xl font-bold text-teng">{m.value}</p>
                <p className="mt-4 text-lg">{LINE[m.key] ?? m.label}</p>
                {record && (
                  <Link
                    href={record.href}
                    className="pointer-events-auto mt-5 inline-flex min-h-11 items-center text-sm font-semibold text-teng underline underline-offset-4"
                  >
                    查看{record.label}
                  </Link>
                )}
              </>
            ),
          };
        })
      : [
          {
            key: 'empty',
            node: (
              <>
                <p className="text-2xl font-bold">这一年才刚起拍</p>
                <p className="mt-3 text-white/80">
                  打卡、上课、交作业、登台，明年的回顾会写满这些数字。
                </p>
              </>
            ),
          },
        ]),
    ...(r.highlights.length
      ? [
          {
            key: 'highlights',
            node: (
              <>
                <p className="text-sm tracking-widest text-white/70">这一年的高光</p>
                <ul className="mt-5 space-y-3 text-left">
                  {r.highlights.slice(0, 5).map((h) => (
                    <li key={h.id} className="border-l-2 border-teng pl-3">
                      <span className="block font-semibold">{h.title}</span>
                      <span className="font-num text-xs text-white/60">{h.year}</span>
                    </li>
                  ))}
                </ul>
              </>
            ),
          },
        ]
      : []),
    {
      key: 'share',
      node: (
        <>
          <p className="text-2xl font-bold">分享这一年</p>
          <p className="mt-2 text-sm text-white/70">海报默认不带学校名。</p>
          {/* 海报由后端按当前数据生成，私有地址只给本人 */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`/api/v1/me/annual-reviews/${r.year}/poster`}
            alt={`${r.year} 年度回顾海报`}
            className="mx-auto mt-5 max-h-[45dvh] rounded-[4px] shadow-lift"
          />
          <div className="mt-5 flex justify-center gap-3">
            <a
              href={`/api/v1/me/annual-reviews/${r.year}/poster`}
              download={`年度回顾-${r.year}.png`}
              onClick={(event) => event.stopPropagation()}
              className="btn btn-sm bg-teng text-navy"
            >
              <Download aria-hidden="true" className="size-4" />
              海报
            </a>
            <a
              href={`/api/v1/me/annual-reviews/${r.year}/pdf`}
              download={`年度回顾-${r.year}.pdf`}
              onClick={(event) => event.stopPropagation()}
              className="btn btn-sm bg-white text-navy"
            >
              <Download aria-hidden="true" className="size-4" />
              PDF
            </a>
          </div>
        </>
      ),
    },
  ];

  return (
    <main className="fixed inset-0 z-50 flex flex-col bg-navy text-white">
      <div className="flex gap-1 px-3 pt-[calc(0.75rem+env(safe-area-inset-top))]">
        {slides.map((s, i) => (
          <span
            key={s.key}
            className={clsx('h-1 flex-1 rounded-full', i <= index ? 'bg-teng' : 'bg-white/25')}
          />
        ))}
      </div>
      <div className="flex items-center justify-between px-2">
        <p className="px-2 text-xs text-white/60">
          {index + 1} / {slides.length}
        </p>
        {isAvailable(features.data, 'graph') && (
          <Link
            href={ME_LINKS.resume.href + '?year=' + year}
            className="ml-auto inline-flex min-h-11 items-center px-3 text-sm font-semibold text-teng underline underline-offset-4"
          >
            {year} 年成长时间线
          </Link>
        )}
        <Link
          href="/me"
          aria-label="关闭"
          className="grid size-11 place-items-center text-white/80"
        >
          <X aria-hidden="true" className="size-6" />
        </Link>
      </div>
      <div className="relative flex-1">
        {/* 左右两半各是一个翻页区；最后一屏的按钮自己处理点击 */}
        <button
          type="button"
          aria-label="上一屏"
          onClick={() => go(-1)}
          className="absolute inset-y-0 left-0 w-1/3"
        />
        <button
          type="button"
          aria-label="下一屏"
          onClick={() => go(1)}
          className="absolute inset-y-0 right-0 w-2/3"
        />
        <section
          key={slides[index].key}
          aria-live="polite"
          className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-8 text-center story-in"
        >
          <div className={clsx(slides[index].key === 'share' && 'pointer-events-auto')}>
            {slides[index].node}
          </div>
        </section>
      </div>
    </main>
  );
}

function Waiting({ year }: { year: number }) {
  return (
    <main className="px-4 py-16 text-center">
      <p className="font-num text-5xl font-bold text-navy">{year}</p>
      <p className="mt-4 font-semibold">年度回顾还没生成</p>
      <p className="mt-2 text-sm text-muted">
        每年 12 月 1 日起生成当年的回顾：练习、上课、登台、署名，一屏一个数字。
      </p>
      <Link href="/me" className="btn btn-ghost btn-sm mt-6">
        回到“我的”
      </Link>
    </main>
  );
}
