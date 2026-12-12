import Image from 'next/image';
import { ArrowDown, ArrowRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { DrillX } from '../brand/DrillX';

// 学堂是同一域名下的另一个应用（/learn）：不带语言前缀，整页进入（同全站现有学堂入口写法），不用站内 Link 客户端切换
const LEARN_HOME = '/learn';

/**
 * 学堂展示页首屏（C1）：一句话价值主张 + 主按钮 + 三张体验卡。
 * 三张卡用现成的日场静态素材（public/art 下已有图），不为展示页引入 3D 包或视频。
 * 进入学堂用现有写法：站内普通链接整页跳 /learn（同域名另一个应用，不带语言前缀、不写死域名）。
 */
export function AcademyShowcase({ trialHref }: { trialHref?: string }) {
  const t = useTranslations('learning');
  const tn = useTranslations('nav');
  const showEnglish = useLocale() !== 'en';
  const features = [
    {
      image: '/art/scenes/x-field.webp',
      title: t('featureFormationTitle'),
      text: t('featureFormationText'),
    },
    {
      image: '/art/doors/academy.webp',
      title: t('featureCoachTitle'),
      text: t('featureCoachText'),
    },
    {
      image: '/art/scenes/parade.webp',
      title: t('featureCheckinTitle'),
      text: t('featureCheckinText'),
    },
  ];
  return (
    <section className="relative overflow-hidden bg-card text-navy">
      <DrillX className="pointer-events-none absolute right-[8%] top-5 hidden h-60 text-navy/10 lg:block" />
      <div className="container-content relative py-8 md:py-12">
        <p className="mb-3 flex flex-wrap items-baseline gap-x-3 text-sm font-semibold text-muted">
          <span className="tracking-widest">{tn('academy')}</span>
          {showEnglish && (
            <span lang="en" className="font-num uppercase tracking-[0.16em] text-brass-dark">
              Academy
            </span>
          )}
        </p>
        <h1 className="max-w-3xl whitespace-pre-line text-balance font-serif text-[clamp(1.5rem,7.1vw,1.75rem)] font-bold leading-[1.32] [overflow-wrap:anywhere] md:text-[2.625rem] lg:max-w-[70%]">
          {t('heroTitle')}
        </h1>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed text-muted md:text-base">
          {t('academySub')}
        </p>
        <p className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
          <a href={trialHref ?? LEARN_HOME} className="btn btn-flag">
            {trialHref ? t('heroCta') : tn('enterAcademy')}
            <ArrowRight className="size-4" aria-hidden="true" />
          </a>
          <a
            href="#activities"
            className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-navy underline-offset-4 hover:underline"
          >
            {t('activitiesTitle')}
            <ArrowDown className="size-4" aria-hidden="true" />
          </a>
        </p>
        <ul className="mt-7 grid max-md:divide-y max-md:divide-line max-md:border-y max-md:border-line md:mt-9 md:grid-cols-3 md:gap-5">
          {features.map((feature) => (
            <li
              key={feature.title}
              className="flex min-w-0 items-start gap-4 overflow-hidden max-md:py-4 md:flex-col md:gap-0 md:rounded-card md:border-t-2 md:border-navy md:shadow-card"
            >
              <div className="relative aspect-square w-1/4 max-w-32 shrink-0 overflow-hidden bg-navy/10 max-md:rounded-card md:aspect-[16/9] md:w-full md:max-w-none">
                <Image
                  src={feature.image}
                  alt=""
                  fill
                  sizes="(max-width: 767px) 25vw, (max-width: 1199px) 33vw, 380px"
                  className="object-cover"
                />
              </div>
              <div className="min-w-0 [overflow-wrap:anywhere] md:p-5">
                <h2 className="font-serif text-base font-bold leading-snug md:text-lg">
                  {feature.title}
                </h2>
                <p className="mt-1.5 text-pretty text-sm leading-relaxed text-muted md:text-balance">
                  {feature.text}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div aria-hidden="true" className="yard-ruler h-2.5" />
    </section>
  );
}
