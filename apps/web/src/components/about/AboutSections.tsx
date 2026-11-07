import { ArrowRight, BookOpenCheck, Globe2, Megaphone, Music } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { AboutView, BaseCard, LeaderItem } from '@/lib/types';
import { Reveal } from '../brand/Reveal';
import { RichContent } from '../RichContent';
import { SectionTitle } from '../ui/SectionTitle';

/**
 * 品牌介绍：杂志式长文——左侧赛场照片，右侧后台“关于我们”单页正文，首段首字下沉，
 * 中间放大一句文案原话（docs/04 §5.8）。
 */
export function AboutIntro({ intro }: { intro: AboutView['intro'] }) {
  const t = useTranslations('about');
  if (!intro) return null;
  return (
    <Reveal as="section" className="container-content py-12 md:py-16">
      <SectionTitle yard={10} title={intro.title} en="Who we are" />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
        <figure className="m-0 lg:sticky lg:top-24 lg:self-start">
          {/* eslint-disable-next-line @next/next/no-img-element -- 静态照片 */}
          <img
            src="/brand/about-hall.jpg"
            alt={t('photoAlt')}
            width={1400}
            height={990}
            loading="lazy"
            className="w-full [clip-path:polygon(0_0,calc(100%-18px)_0,100%_18px,100%_100%,0_100%)]"
          />
          <figcaption className="mt-2 flex items-center gap-2 text-xs text-muted">
            <span aria-hidden="true" className="h-px w-4 bg-brass" />
            {t('photoAlt')}
          </figcaption>
          <blockquote className="mt-8 border-l-4 border-accent pl-5 font-serif text-xl font-bold leading-relaxed text-navy md:text-2xl">
            {t('quote')}
          </blockquote>
        </figure>
        <RichContent
          html={intro.content}
          className="text-[15.5px] [&>p:first-child]:first-letter:float-left [&>p:first-child]:first-letter:mr-2 [&>p:first-child]:first-letter:font-serif [&>p:first-child]:first-letter:text-6xl [&>p:first-child]:first-letter:font-bold [&>p:first-child]:first-letter:leading-none [&>p:first-child]:first-letter:text-navy"
        />
      </div>
    </Reveal>
  );
}

const BUSINESSES = [
  { key: 'performance', icon: Music },
  { key: 'training', icon: BookOpenCheck },
  { key: 'exchange', icon: Globe2 },
  { key: 'platform', icon: Megaphone },
] as const;

/** 四项业务：艺术展演、专业培训、国际交流、平台建设（基础文案），说明取自品牌介绍 */
export function Businesses() {
  const t = useTranslations('about');
  return (
    <section className="bg-surface py-12 md:py-16">
      <Reveal className="container-content">
        <SectionTitle yard={20} title={t('businessTitle')} en="What we do" />
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {BUSINESSES.map(({ key, icon: Icon }, index) => (
            <li key={key} className="relative border border-line bg-card p-6">
              <span
                aria-hidden="true"
                className="absolute right-4 top-3 font-num text-3xl text-brass/40"
              >
                0{index + 1}
              </span>
              <Icon className="size-7 text-accent" aria-hidden="true" />
              <h3 className="mt-4 font-serif text-xl font-bold text-navy">
                {t(`business.${key}.title`)}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">{t(`business.${key}.text`)}</p>
            </li>
          ))}
        </ul>
      </Reveal>
    </section>
  );
}

/** 统计数字：后台维护，像计分牌一样用黄铜大字；没有就不显示 */
export function AboutStats({ stats }: { stats: AboutView['stats'] }) {
  if (stats.length === 0) return null;
  return (
    <section className="bg-navy-deep bg-yard py-12 text-white">
      <dl className="container-content grid grid-cols-2 gap-6 md:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="flex flex-col border-l-2 border-brass pl-4">
            <dt className="text-sm text-white/70">{stat.label}</dt>
            <dd className="order-first font-num text-4xl text-brass-light md:text-5xl">
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** 领导层：头像（没有时用姓名首字）、职务、国家；按后台排序 */
export function Leaders({ leaders }: { leaders: LeaderItem[] }) {
  const t = useTranslations('about');
  if (leaders.length === 0) return null;
  return (
    <section className="container-content py-12 md:py-16">
      <SectionTitle yard={40} title={t('leadersTitle')} en="Leadership" />
      <Reveal as="ul" className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3 lg:grid-cols-4">
        {leaders.map((leader) => (
          <li key={leader.id} className="text-center">
            <span className="mx-auto grid size-28 place-items-center overflow-hidden rounded-full bg-navy text-3xl font-bold text-white ring-4 ring-brass/40 ring-offset-4 ring-offset-paper">
              {leader.avatar ? (
                // eslint-disable-next-line @next/next/no-img-element -- 头像来自 CDN
                <img
                  src={leader.avatar.url}
                  alt=""
                  loading="lazy"
                  className="size-full object-cover"
                />
              ) : (
                <span aria-hidden="true" className="font-serif">
                  {[...leader.name][0]}
                </span>
              )}
            </span>
            <p className="mt-4 font-serif text-lg font-bold text-navy">{leader.name}</p>
            <p className="mt-1 text-sm text-accent">{leader.positionLabel}</p>
            <p className="mt-0.5 text-sm text-muted">{leader.country.name}</p>
          </li>
        ))}
      </Reveal>
    </section>
  );
}

/** 基地卡片：封面、地区、名称、简介 → 基地详情 */
export function BaseCards({ bases, yard = 50 }: { bases: BaseCard[]; yard?: number }) {
  const t = useTranslations('about');
  if (bases.length === 0) return null;
  return (
    <section className="bg-surface py-12 md:py-16">
      <div className="container-content">
        <SectionTitle yard={yard} title={t('basesTitle')} en="Training bases" />
        <Reveal as="ul" className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {bases.map((base) => (
            <li key={base.id}>
              <Link
                href={`/about/bases/${base.slug}`}
                className="group flex h-full flex-col border border-line bg-card transition-shadow hover:shadow-card"
              >
                <span className="relative block aspect-[16/10] overflow-hidden bg-navy/10">
                  {/* eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN */}
                  <img
                    src={base.cover.url}
                    alt={base.cover.alt}
                    loading="lazy"
                    className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-march group-hover:scale-105"
                  />
                  <span className="absolute left-3 top-3 bg-navy-deep/80 px-2 py-0.5 text-xs tracking-wider text-white">
                    {base.region}
                  </span>
                </span>
                <span className="flex flex-1 flex-col p-5">
                  <span className="font-serif text-lg font-bold text-navy">{base.name}</span>
                  <span className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">
                    {base.summary}
                  </span>
                  <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-semibold text-accent">
                    {t('viewBase')}
                    <ArrowRight
                      className="size-4 transition-transform group-hover:translate-x-1"
                      aria-hidden="true"
                    />
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </Reveal>
      </div>
    </section>
  );
}

/** 加入我们：身份选项按基础文案，进入会员登记 */
export function JoinCallout() {
  const t = useTranslations('about');
  const showEnglish = useLocale() !== 'en';
  return (
    <section className="container-content py-12 md:py-16">
      <div className="relative overflow-hidden bg-navy-deep bg-yard px-6 py-10 text-white md:px-12">
        <span
          aria-hidden="true"
          className="absolute -right-6 -top-6 size-40 rounded-full border-[10px] border-accent/60 [clip-path:polygon(0_0,100%_0,100%_70%,40%_100%,0_100%)]"
        />
        <h2 className="font-serif text-2xl font-bold md:text-3xl">
          {t('joinTitle')}
          {showEnglish && (
            <span
              lang="en"
              className="ml-3 font-display text-lg font-medium italic text-brass-light"
            >
              Join us
            </span>
          )}
        </h2>
        <p className="mt-3 max-w-2xl text-white/80">{t('joinText')}</p>
        <Link href="/about/join" className="btn btn-red mt-6">
          {t('joinCta')}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
