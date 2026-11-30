import { ArrowRight } from 'lucide-react';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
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
 * 内容门（替代原来的“五个入口”）：每格一张自家插画 + 一条真实内容，点内容直达，
 * 下面一行再进栏目。没有数据时退回到栏目说明，不显示空数字（09 §8.5）。
 * 插画来自日场素材包（乐器、人物半身像），和整站画风一致；移入时整项向前一步（齐步走）。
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
    title: string;
    en: string;
    art: ReactNode;
    kicker?: string;
    main: { text: string; href: string; external?: boolean } | null;
    meta?: string;
    fallback: string;
    more: string;
  }[] = [
    {
      key: 'events',
      title: t('nav.events'),
      en: `Season ${year}`,
      art: <Art src="/art/instruments/flag.webp" />,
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
      title: t('nav.academy'),
      en: 'Academy',
      art: <Art src="/art/instruments/snare.webp" />,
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
      title: t('nav.community'),
      en: 'Community',
      art: (
        // 手机上插画栏只有 64px 宽，三个头像缩小、叠得更紧
        <span aria-hidden="true" className="flex h-16 items-center sm:items-end">
          {['students/01', 'teachers/02', 'students/04'].map((p, i) => (
            // eslint-disable-next-line @next/next/no-img-element -- 静态插画头像
            <img
              key={p}
              src={`/art/avatars/${p}.webp`}
              alt=""
              width={44}
              height={44}
              loading="lazy"
              decoding="async"
              className={`size-8 rounded-full bg-paper object-cover ring-2 ring-paper sm:size-11 ${i ? '-ml-4 sm:-ml-3' : ''}`}
            />
          ))}
        </span>
      ),
      kicker: question ? t('home.door.hotQuestion') : undefined,
      main: question ? { text: question.title, href: localPath(question.webHref) } : null,
      meta: question ? t('qa.answers', { count: question.answerCount }) : undefined,
      fallback: t('home.door.fallbackQuestion'),
      more: '/community',
    },
    {
      key: 'experts',
      title: t('nav.experts'),
      en: 'Hall of Fame',
      art: <Art src="/art/instruments/mace.webp" />,
      kicker: expert ? t('home.door.featuredExpert') : undefined,
      main: expert ? { text: expert.name, href: `/experts/${expert.id}` } : null,
      meta: expert?.title || undefined,
      fallback: t('home.door.fallbackExpert'),
      more: '/experts',
    },
    {
      key: 'about',
      title: t('nav.about'),
      en: 'About Us',
      art: <Art src="/art/scenes/parade.webp" round />,
      main: null,
      fallback: t('home.entryAbout'),
      more: '/about',
    },
  ];

  return (
    <section className="container-content py-10 md:py-14">
      <Reveal as="ol" className="grid gap-y-6 sm:grid-cols-2 sm:gap-x-6 lg:grid-cols-5 lg:gap-0">
        {items.map((d) => (
          <li
            key={d.key}
            className="flex gap-4 sm:block lg:border-l lg:border-navy/15 lg:px-5 lg:first:border-l-0 lg:first:pl-0"
          >
            <div className="w-16 shrink-0 sm:w-auto">{d.art}</div>
            <div className="min-w-0 flex-1 sm:mt-4">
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
                      className="mt-0.5 block font-semibold leading-snug text-ink hover:text-navy hover:underline"
                    >
                      <span className="line-clamp-2">{d.main.text}</span>
                    </a>
                  ) : (
                    <Link
                      href={d.main.href}
                      className="mt-0.5 block font-semibold leading-snug text-ink hover:text-navy hover:underline"
                    >
                      <span className="line-clamp-2">{d.main.text}</span>
                    </Link>
                  )}
                  {d.meta && <span className="mt-1 block text-sm text-muted">{d.meta}</span>}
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

function Art({ src, round = false }: { src: string; round?: boolean }) {
  return (
    // eslint-disable-next-line @next/next/no-img-element -- 静态插画，来自日场素材包
    <img
      src={src}
      alt=""
      aria-hidden="true"
      width={64}
      height={64}
      loading="lazy"
      decoding="async"
      className={round ? 'size-16 rounded-full object-cover' : 'h-16 w-auto object-contain'}
    />
  );
}
