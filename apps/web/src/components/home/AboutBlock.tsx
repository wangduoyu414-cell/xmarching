import { ChevronRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { HomeView } from '@/lib/types';

/** 关于联盟：品牌介绍和数据（设计稿首页、关于我们页） */
export function AboutBlock({ stats }: { stats: HomeView['stats'] }) {
  const t = useTranslations('home');
  return (
    <section className="overflow-hidden py-16 md:py-24">
      <div className="container-content grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
        <div className="relative mx-auto w-full max-w-md lg:max-w-none">
          <span className="absolute -left-3 -top-3 size-24 bg-accent/15" aria-hidden="true" />
          <span
            className="absolute -bottom-3 -right-3 size-32 border-b-4 border-r-4 border-navy"
            aria-hidden="true"
          />
          {/* eslint-disable-next-line @next/next/no-img-element -- 设计稿配图，上线前换成联盟提供的照片 */}
          <img
            src="/images/about-stage.jpg"
            alt=""
            className="relative aspect-square w-full object-cover"
            loading="lazy"
          />
        </div>
        <div>
          <h2 className="text-2xl font-bold text-navy md:text-3xl">{t('aboutTitle')}</h2>
          <p className="mt-6 leading-relaxed text-muted">{t('aboutP1')}</p>
          <p className="mt-4 leading-relaxed text-muted">{t('aboutP2')}</p>
          {stats.length > 0 && (
            <dl className="mt-8 grid grid-cols-3 gap-4 border-y border-line py-6">
              {stats.map((stat) => (
                <div key={stat.label} className="flex flex-col">
                  <dt className="text-xs text-muted">{stat.label}</dt>
                  <dd className="order-first text-3xl font-extrabold text-accent md:text-4xl">
                    {stat.value}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          <Link
            href="/about"
            className="mt-8 inline-flex items-center gap-1 font-semibold text-navy underline-offset-4 hover:underline"
          >
            {t('aboutMore')}
            <ChevronRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </section>
  );
}
