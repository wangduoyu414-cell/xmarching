import { ArrowRight, Award, BookOpen, CalendarDays, Flag, GraduationCap } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Reveal } from '../brand/Reveal';

/**
 * 五项服务入口（基础文案“五大服务入口卡片”）：沿一条球场边线排开，码数 10–50。
 * 移入时整项向前一步，码数变红（docs/04 §5.1 ③）。
 */
export function FiveEntries({ year }: { year: number }) {
  const t = useTranslations();
  const showEnglish = useLocale() !== 'en';
  const entries = [
    {
      href: '/season',
      icon: CalendarDays,
      title: t('nav.season', { year }),
      en: `Season ${year}`,
      desc: t('home.entrySeason'),
    },
    {
      href: '/experts',
      icon: Award,
      title: t('nav.experts'),
      en: 'Hall of Fame',
      desc: t('home.entryExperts'),
    },
    {
      href: '/learning',
      icon: BookOpen,
      title: t('nav.learning'),
      en: 'Learning and Communication',
      desc: t('home.entryLearning'),
    },
    {
      href: '/education',
      icon: GraduationCap,
      title: t('nav.education'),
      en: 'Education',
      desc: t('home.entryEducation'),
    },
    {
      href: '/about',
      icon: Flag,
      title: t('nav.about'),
      en: 'About Us',
      desc: t('home.entryAbout'),
    },
  ];

  return (
    <section className="container-content py-10 md:py-14">
      <Reveal
        as="ol"
        className="grid grid-cols-2 gap-x-5 gap-y-9 sm:grid-cols-3 lg:grid-cols-5 lg:gap-0"
      >
        {entries.map(({ href, icon: Icon, title, en, desc }, index) => (
          <li
            key={href}
            className="lg:border-l lg:border-navy/20 lg:px-5 lg:first:border-l-0 lg:first:pl-0"
          >
            <Link
              href={href}
              className="group block transition-transform duration-200 ease-march hover:-translate-y-1"
            >
              <span
                aria-hidden="true"
                className="font-num text-4xl leading-none text-brass transition-colors group-hover:text-accent"
              >
                {(index + 1) * 10}
              </span>
              <span className="mt-4 flex items-center gap-2 text-navy">
                <Icon className="size-5 shrink-0" aria-hidden="true" />
                <span className="font-serif text-lg font-bold">{title}</span>
              </span>
              {showEnglish && (
                <span lang="en" className="mt-0.5 block font-display text-sm italic text-muted">
                  {en}
                </span>
              )}
              <span className="mt-2 block text-sm leading-relaxed text-muted">{desc}</span>
              <span className="mt-3 inline-flex items-center gap-1 text-sm font-semibold text-accent">
                {t('home.learnMore')}
                <ArrowRight
                  className="size-4 transition-transform group-hover:translate-x-1"
                  aria-hidden="true"
                />
              </span>
            </Link>
          </li>
        ))}
      </Reveal>
      <div aria-hidden="true" className="yard-ruler mt-10 h-2.5 border-b border-navy/30" />
    </section>
  );
}
