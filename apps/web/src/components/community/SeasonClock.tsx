import { getFormatter, getTranslations } from 'next-intl/server';
import { ArrowUpRight } from 'lucide-react';
import { Link } from '@/i18n/navigation';
import type { CommunityOverview } from '@/lib/types';

const DAY = 86_400_000;

/**
 * 赛季时钟（09 §3.5 第 1 条）：一条横向的场地条，码线是月份，今天的位置用藤黄高亮，
 * 小旗标出关键日期（报名截止、开赛），旁边一行字说现在是什么阶段、离下一个关键日期还有几天。
 */
export async function SeasonClock({
  overview,
  today,
  variant = 'full',
}: {
  overview: CommunityOverview;
  today: string;
  /** line：手机上只要一行（阶段和下一个关键日期），点进赛季页看完整时钟 */
  variant?: 'full' | 'line';
}) {
  const [t, format] = await Promise.all([getTranslations('community'), getFormatter()]);
  const year = overview.year;
  const start = Date.UTC(year, 0, 1);
  const end = Date.UTC(year + 1, 0, 1);
  const at = (day: string) =>
    Math.min(1, Math.max(0, (Date.parse(`${day}T00:00:00Z`) - start) / (end - start)));
  const inYear = overview.keyDates.filter(
    (d) => d.date >= `${year}-01-01` && d.date < `${year + 1}-01-01`,
  );
  const next = overview.keyDates.find((d) => d.date >= today);
  const days = next
    ? Math.round((Date.parse(`${next.date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY)
    : null;
  const todayX = at(today);
  const status = (
    <>
      {overview.phase ? t('phaseNow', { phase: overview.phase.name }) : null}
      {overview.phase && next && days !== null ? ' · ' : null}
      {next && days !== null ? t('daysTo', { label: next.label, days }) : null}
    </>
  );

  if (variant === 'line')
    return (
      <Link href="/season" className="forum-clock block px-4 py-4 text-sm [overflow-wrap:anywhere]">
        <span className="clock-title flex items-center gap-2 font-serif text-base font-bold">
          {t('clock')} · <span className="font-num">{year}</span>
          <ArrowUpRight className="ml-auto size-5 shrink-0" aria-hidden="true" />
        </span>
        <span className="mt-1 block leading-relaxed">{status}</span>
        <span aria-hidden="true" className="clock-scale relative mt-3 block h-2">
          {today.startsWith(String(year)) && (
            <span
              className="absolute -top-0.5 h-3 w-[3px] -translate-x-1/2 bg-teng"
              style={{ left: `${todayX * 100}%` }}
            />
          )}
        </span>
      </Link>
    );

  return (
    <section aria-labelledby="season-clock" className="forum-clock px-5 py-5 md:px-7">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <h2 id="season-clock" className="clock-title font-serif text-xl font-bold">
          {t('clock')} · <span className="font-num">{year}</span>
        </h2>
        <p className="text-sm [overflow-wrap:anywhere]">{status}</p>
      </div>
      <div className="relative mt-6 h-14">
        {/* 场地条：12 段码线，每段一个月 */}
        <div aria-hidden="true" className="absolute inset-x-0 top-5 h-4 bg-white/15">
          {Array.from({ length: 13 }, (_, i) => (
            <span
              key={i}
              className="absolute top-0 h-4 w-px bg-white/45"
              style={{ left: `${(i / 12) * 100}%` }}
            />
          ))}
        </div>
        {inYear.map((d) => {
          const position = { left: `${at(d.date) * 100}%` };
          const key = `${d.date}-${d.label}-${d.eventSlug ?? ''}`;
          const flag = (
            <>
              <span aria-hidden="true" className="absolute left-1/2 top-0 h-9 w-px bg-white" />
              <span
                aria-hidden="true"
                className="absolute left-1/2 top-0 h-2.5 w-3.5 bg-zhu [clip-path:polygon(0_0,100%_50%,0_100%)]"
              />
              <span className="sr-only">
                {format.dateTime(new Date(`${d.date}T00:00:00Z`), { dateStyle: 'medium' })}{' '}
                {d.label}
              </span>
            </>
          );
          return d.eventSlug ? (
            <Link
              key={key}
              href={`/events/${d.eventSlug}`}
              title={d.label}
              style={position}
              className="absolute top-0 size-11 -translate-x-1/2 rounded-btn hover:bg-white/15 focus-visible:z-10"
            >
              {flag}
            </Link>
          ) : (
            <span key={key} title={d.label} style={position} className="absolute top-0">
              {flag}
            </span>
          );
        })}
        {today.startsWith(String(year)) && (
          <span
            className="pointer-events-none absolute top-3 -translate-x-1/2"
            style={{ left: `${todayX * 100}%` }}
          >
            <span aria-hidden="true" className="mx-auto block h-8 w-1 rounded-full bg-teng" />
            <span className="mt-1 block whitespace-nowrap text-center text-xs font-semibold text-teng">
              {t('today')}
            </span>
          </span>
        )}
      </div>
      <ol
        aria-hidden="true"
        className="mt-1 grid grid-cols-12 text-center font-num text-xs text-white/80"
      >
        {Array.from({ length: 12 }, (_, i) => (
          <li key={i}>{i + 1}</li>
        ))}
      </ol>
    </section>
  );
}
