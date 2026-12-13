import { WebsiteImage } from '@/components/ui/WebsiteImage';
import { ArrowRight, BookOpenCheck, Globe2, Megaphone, Music } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { AboutView, BaseCard, ExpertCard, LeaderItem } from '@/lib/types';
import { Reveal } from '../brand/Reveal';
import { RichContent } from '../RichContent';
import { ExpertTile } from '../experts/ExpertTile';
import { SectionTitle } from '../ui/SectionTitle';
import { RegionalMembers } from './RegionalMembers';

/**
 * 品牌介绍：杂志式长文——左侧赛场照片，右侧后台“关于我们”单页正文，首段首字下沉，
 * 中间放大一句文案原话。
 */
export function AboutIntro({ intro }: { intro: AboutView['intro'] }) {
  const t = useTranslations('about');
  if (!intro) return null;
  return (
    <Reveal as="section" className="container-content py-12 md:py-16">
      <SectionTitle title={intro.title} captionSlot="about.who_we_are" en="Who we are" />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-14">
        <figure className="m-0 lg:sticky lg:top-24 lg:self-start">
          <WebsiteImage
            slotKey="about.hall"
            src="/brand/about-hall.jpg"
            alt={t('photoAlt')}
            width={1400}
            height={990}
            loading="lazy"
            className="w-full [clip-path:polygon(0_0,calc(100%-18px)_0,100%_18px,100%_100%,0_100%)]"
          />
          <figcaption className="mt-2 flex items-center gap-2 text-xs text-muted">
            <span aria-hidden="true" className="h-px w-4 bg-navy/40" />
            {t('photoAlt')}
          </figcaption>
          <blockquote className="mt-8 border-l-4 border-navy pl-5 font-serif text-xl font-bold leading-relaxed text-navy md:text-2xl">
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
        <SectionTitle title={t('businessTitle')} captionSlot="about.what_we_do" en="What we do" />
        <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {BUSINESSES.map(({ key, icon: Icon }, index) => (
            <li key={key} className="relative card p-6">
              <span
                aria-hidden="true"
                className="absolute right-4 top-3 font-num text-3xl text-navy/15"
              >
                0{index + 1}
              </span>
              <Icon className="size-7 text-navy" aria-hidden="true" />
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

/** 统计数字：后台维护，像计分牌一样用 Barlow 大字；没有就不显示 */
export function AboutStats({ stats }: { stats: AboutView['stats'] }) {
  if (stats.length === 0) return null;
  return (
    <section className="border-y border-line bg-card py-12">
      <dl className="container-content grid grid-cols-2 gap-6 md:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="flex flex-col border-l-2 border-navy pl-4">
            <dt className="text-sm text-muted">{stat.label}</dt>
            <dd className="order-first font-num text-4xl text-navy md:text-5xl">{stat.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

/** 名人堂（11 月调整：关于我们里的“联盟领导”改为名人堂）：前四位名人，链接到名人堂 */
export function HallOfFame({ experts }: { experts: ExpertCard[] }) {
  const t = useTranslations('about');
  if (experts.length === 0) return null;
  return (
    <section className="container-content py-12 md:py-16">
      <SectionTitle
        title={t('hallTitle')}
        captionSlot="about.hall_of_fame"
        en="Hall of Fame"
        action={
          <Link href="/experts" className="link-yard">
            {t('hallMore')}
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        }
      />
      <Reveal as="ul" className="grid grid-cols-2 gap-x-6 gap-y-12 md:grid-cols-4">
        {experts.slice(0, 4).map((expert) => (
          <li key={expert.id}>
            <ExpertTile expert={expert} />
          </li>
        ))}
      </Reveal>
    </section>
  );
}

/** 两边均须同名且唯一。头衔、拼音和部分姓名都不能作为匹配依据。 */
function uniqueNames<T extends { name: string }>(items: T[]) {
  const index = new Map<string, T | null>();
  for (const item of items) {
    const name = item.name.normalize().trim();
    if (name) index.set(name, index.has(name) ? null : item);
  }
  return index;
}

/** 简介只采用本人条目。富文本在服务端清洗，客户端只负责省份筛选。 */
export function Leaders({
  leaders,
  experts = [],
}: {
  leaders: LeaderItem[];
  experts?: Pick<ExpertCard, 'id' | 'name' | 'country'>[];
}) {
  const t = useTranslations('about');
  if (leaders.length === 0) return null;
  const membersByName = uniqueNames(leaders);
  const expertsByName = uniqueNames(experts);
  const members = leaders.map(({ bio, ...member }) => {
    const name = member.name.normalize().trim();
    const expert = membersByName.get(name) && expertsByName.get(name);
    return {
      ...member,
      expertId: expert && expert.country.code === member.country.code ? expert.id : undefined,
      bio: bio?.trim() ? (
        <RichContent html={bio} className="max-w-prose whitespace-pre-line text-sm" />
      ) : null,
    };
  });
  return (
    <section id="regional-members" className="scroll-mt-20 bg-surface py-12 md:py-16">
      <div className="container-content">
        <SectionTitle
          title={t('regionalTitle')}
          captionSlot="about.outstanding_marchers_in_china"
          en="Outstanding marchers in China"
        />
        <RegionalMembers members={members} />
      </div>
    </section>
  );
}

/** 基地卡片：封面、地区、名称、简介 → 基地详情 */
export function BaseCards({ bases }: { bases: BaseCard[] }) {
  const t = useTranslations('about');
  if (bases.length === 0) return null;
  return (
    <section className="bg-surface py-12 md:py-16">
      <div className="container-content">
        <SectionTitle
          title={t('basesTitle')}
          captionSlot="about.training_bases"
          en="Training bases"
        />
        <Reveal as="ul" className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
          {bases.map((base) => (
            <li key={base.id}>
              <Link
                href={`/about/bases/${base.slug}`}
                className="group flex h-full flex-col card transition-shadow hover:shadow-lift"
              >
                <span className="relative block aspect-[16/10] overflow-hidden bg-navy/10">
                  {base.cover && (
                    <>
                      {/* eslint-disable-next-line @next/next/no-img-element -- 封面来自 CDN */}
                      <img
                        src={base.cover.url}
                        alt={base.cover.alt}
                        loading="lazy"
                        className="absolute inset-0 size-full object-cover transition-transform duration-700 ease-march group-hover:scale-105"
                      />
                    </>
                  )}
                  <span className="absolute left-3 top-3 bg-navy-deep/80 px-2 py-0.5 text-xs tracking-wider text-white">
                    {base.region}
                  </span>
                </span>
                <span className="flex flex-1 flex-col p-5">
                  <span className="font-serif text-lg font-bold text-navy">{base.name}</span>
                  <span className="mt-2 line-clamp-2 text-sm leading-relaxed text-muted">
                    {base.summary}
                  </span>
                  <span className="mt-auto inline-flex items-center gap-1 pt-4 text-sm font-semibold text-navy">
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
      <div className="card relative overflow-hidden px-6 py-10 md:px-12">
        <h2 className="font-serif text-2xl font-bold text-navy md:text-3xl">
          {t('joinTitle')}
          {showEnglish && (
            <span lang="en" className="ml-3 text-sm font-medium text-faint">
              Join us
            </span>
          )}
        </h2>
        <p className="mt-3 max-w-2xl text-muted">{t('joinText')}</p>
        <Link href="/about/join" className="btn btn-flag mt-6">
          {t('joinCta')}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
