import { ArrowRight, Award, CalendarDays, GraduationCap, ShoppingBag } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';

/** 快捷入口：2026赛季、专家团队、学习交流、周边商品（合并设计稿中重复的“教育”，项目规划 §3.3 第 3 项） */
export function QuickLinks({ year }: { year: number }) {
  const t = useTranslations();
  const showEnglish = useLocale() !== 'en';
  const cards = [
    {
      href: '/season',
      icon: CalendarDays,
      title: t('nav.season', { year }),
      en: `${year} Season`,
      desc: t('home.quickSeasonDesc'),
    },
    {
      href: '/experts',
      icon: Award,
      title: t('nav.experts'),
      en: 'Experts',
      desc: t('home.quickExpertsDesc'),
    },
    {
      href: '/learning',
      icon: GraduationCap,
      title: t('nav.learning'),
      en: 'Learning',
      desc: t('home.quickLearningDesc'),
    },
    {
      href: '/shop',
      icon: ShoppingBag,
      title: t('nav.shop'),
      en: 'Shop',
      desc: t('home.quickShopDesc'),
    },
  ];
  return (
    <section className="bg-surface py-12 md:py-16">
      <ul className="container-content grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4 lg:gap-6">
        {cards.map(({ href, icon: Icon, title, en, desc }) => (
          <li key={href}>
            <Link
              href={href}
              className="group flex h-full flex-col rounded-md bg-white p-4 shadow-card transition-transform hover:-translate-y-0.5 sm:p-6"
            >
              <span className="grid size-11 place-items-center rounded bg-navy/8 text-navy">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <h3 className="mt-4 text-base font-bold text-navy sm:mt-5 sm:text-lg">{title}</h3>
              {showEnglish && (
                <p lang="en" className="text-sm font-medium text-navy/60">
                  {en}
                </p>
              )}
              <p className="mt-3 hidden flex-1 text-sm leading-relaxed text-muted sm:block">
                {desc}
              </p>
              <span className="mt-auto inline-flex items-center gap-1.5 pt-4 text-sm font-semibold text-accent sm:pt-5">
                {t('home.learnMore')}
                <ArrowRight
                  className="size-4 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
