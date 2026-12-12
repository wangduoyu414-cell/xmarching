import { ArrowRight } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { localPath } from '@/i18n/href';
import { Link } from '@/i18n/navigation';
import type { ExpertCard, HomeView } from '@/lib/types';
import { Reveal } from '../brand/Reveal';

type Doors = HomeView['contentDoors'];

/** 离开始还有几天（按自然日，向上取整；已开始算 0） */
function daysUntil(iso: string): number {
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 86_400_000));
}

/**
 * 首页五扇内容门：统一采用 16:10 日场纪实摄影画幅 + 顶部 2px 群青线 + 01–05 码线编号，
 * 每格承载一条真实动态内容（点标题进板块、点条目直达详情），无数据时优雅退回栏目导语。
 */
export function ContentDoors({
  year,
  doors,
  expert,
}: {
  year: number;
  doors: Doors | undefined;
  expert: ExpertCard | undefined;
}) {
  const t = useTranslations();
  const format = useFormatter();
  const showEnglish = useLocale() !== 'en';
  const event = doors?.nextEvent ?? null;
  const lesson = doors?.recommendedLesson ?? null;
  const question = doors?.hotQuestions?.[0] ?? null;

  const items: {
    key: string;
    index: string;
    title: string;
    en: string;
    photo: string;
    kicker?: string;
    main: { text: string; href: string; external?: boolean } | null;
    meta?: string;
    fallback: string;
    more: string;
  }[] = [
    {
      key: 'events',
      index: '01',
      title: t('nav.events'),
      en: `Season ${year}`,
      photo: '/editions/2a84f70/art/doors/events.webp',
      kicker: event ? t('home.door.nextEvent') : undefined,
      main: event ? { text: event.name, href: localPath(event.href) } : null,
      meta: event
        ? [
            t('home.door.daysLeft', { days: daysUntil(event.startAt) }),
            event.registrationClosesAt &&
              t('home.door.registrationCloses', {
                date: format.dateTime(new Date(event.registrationClosesAt), {
                  month: 'short',
                  day: 'numeric',
                }),
              }),
          ]
            .filter(Boolean)
            .join(' · ')
        : undefined,
      fallback: t('home.door.fallbackEvent'),
      more: '/season',
    },
    {
      key: 'academy',
      index: '02',
      title: t('nav.academy'),
      en: 'Academy',
      photo: '/art/doors/academy.webp',
      kicker: lesson ? t('home.door.todayLesson') : undefined,
      main: lesson ? { text: lesson.title, href: lesson.learnHref, external: true } : null,
      meta: lesson
        ? [
            lesson.durationSec
              ? t('home.door.minutes', {
                  minutes: Math.max(1, Math.round(lesson.durationSec / 60)),
                })
              : null,
            lesson.courseTitle,
          ]
            .filter(Boolean)
            .join(' · ')
        : undefined,
      fallback: t('home.door.fallbackLesson'),
      more: '/learning',
    },
    {
      key: 'community',
      index: '03',
      title: t('nav.community'),
      en: 'Community',
      photo: '/art/doors/community.webp',
      kicker: question ? t('home.door.hotQuestion') : undefined,
      main: question ? { text: question.title, href: localPath(question.webHref) } : null,
      meta: question ? t('qa.answers', { count: question.answerCount }) : undefined,
      fallback: t('home.door.fallbackQuestion'),
      more: '/community',
    },
    {
      key: 'experts',
      index: '04',
      title: t('nav.experts'),
      en: 'Hall of Fame',
      photo: '/editions/2a84f70/art/doors/experts.webp',
      kicker: expert ? t('home.door.featuredExpert') : undefined,
      main: expert ? { text: expert.name, href: `/experts/${expert.id}` } : null,
      meta: expert?.title || undefined,
      fallback: t('home.door.fallbackExpert'),
      more: '/experts',
    },
    {
      key: 'about',
      index: '05',
      title: t('nav.about'),
      en: 'About Us',
      photo: '/editions/2a84f70/art/doors/about.webp',
      main: null,
      fallback: t('home.entryAbout'),
      more: '/about',
    },
  ];

  return (
    <section className="container-content py-10 md:py-14">
      <Reveal
        as="ol"
        className="grid gap-y-6 sm:grid-cols-2 sm:gap-x-6 lg:grid-cols-5 lg:gap-x-5 lg:gap-y-0"
      >
        {items.map((d) => (
          <li key={d.key} className="group/door flex items-start gap-4 sm:flex-col sm:gap-0">
            <Link
              href={d.more}
              tabIndex={-1}
              aria-hidden="true"
              className="relative aspect-[16/10] w-28 shrink-0 overflow-hidden rounded-card border-t-2 border-navy bg-navy/5 shadow-card ring-1 ring-line sm:w-full"
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- 静态纪实摄影门头图，本地预压 WebP */}
              <img
                src={d.photo}
                alt=""
                width={640}
                height={400}
                loading="lazy"
                decoding="async"
                className="size-full object-cover transition-transform duration-500 ease-march group-hover/door:scale-[1.04]"
              />
              <span className="pointer-events-none absolute inset-x-0 bottom-0 h-8 bg-gradient-to-t from-navy/25 to-transparent" />
              <span className="pointer-events-none absolute left-2 top-2 rounded-[2px] bg-navy/85 px-1.5 py-0.5 font-num text-[10px] font-semibold tracking-[0.14em] text-white backdrop-blur-[2px]">
                {d.index}
              </span>
            </Link>

            <div className="min-w-0 flex-1 sm:mt-3.5 sm:w-full">
              <Link
                href={d.more}
                className="group inline-flex items-baseline gap-2 text-navy transition-transform duration-200 ease-march hover:translate-x-1"
              >
                <span className="font-serif text-lg font-bold">{d.title}</span>
                {showEnglish && (
                  <span lang="en" className="text-xs text-faint">
                    {d.en}
                  </span>
                )}
                <ArrowRight
                  className="size-3.5 self-center opacity-60 transition-transform group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </Link>
              {d.main ? (
                <>
                  {d.kicker && (
                    <span className="mt-2 block text-xs font-semibold text-zhu">{d.kicker}</span>
                  )}
                  {d.main.external ? (
                    // 学堂是同域的另一个应用，整页跳转
                    <a
                      href={d.main.href}
                      className="mt-0.5 block text-sm font-semibold leading-snug text-ink hover:text-navy hover:underline"
                    >
                      <span className="line-clamp-2">{d.main.text}</span>
                    </a>
                  ) : (
                    <Link
                      href={d.main.href}
                      className="mt-0.5 block text-sm font-semibold leading-snug text-ink hover:text-navy hover:underline"
                    >
                      <span className="line-clamp-2">{d.main.text}</span>
                    </Link>
                  )}
                  {d.meta && <span className="mt-1 block text-xs text-muted">{d.meta}</span>}
                </>
              ) : (
                <span className="mt-2 block text-sm leading-relaxed text-muted">{d.fallback}</span>
              )}
            </div>
          </li>
        ))}
      </Reveal>
    </section>
  );
}
