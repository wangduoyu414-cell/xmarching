import { WebsiteImage } from '@/components/ui/WebsiteImage';
import { ArrowDown, ArrowRight, Play } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { DrillX } from '../brand/DrillX';

// 学堂是同一域名下的另一个应用（/learn）：不带语言前缀，整页进入（同全站现有学堂入口写法），不用站内 Link 客户端切换
const LEARN_HOME = '/learn';

/**
 * 学堂展示页首屏（C1）：一句话价值主张 + 主按钮 + 三张体验卡。
 * 三张卡用现成的日场静态素材（public/art 下已有图），不为展示页引入 3D 包或视频。
 * 进入学堂用现有写法：站内普通链接整页跳 /learn（同域名另一个应用，不带语言前缀、不写死域名）。
 */
export function AcademyShowcase({
  trialHref,
  preview,
}: {
  trialHref?: string;
  preview?: { href: string; seconds: number };
}) {
  const t = useTranslations('learning');
  const tn = useTranslations('nav');
  const showEnglish = useLocale() !== 'en';
  const features = [
    {
      slot: 'formation',
      image: '/art/scenes/x-field.webp',
      title: t('featureFormationTitle'),
      text: t('featureFormationText'),
      preview,
    },
    {
      slot: 'coach',
      image: '/art/doors/academy.webp',
      title: t('featureCoachTitle'),
      text: t('featureCoachText'),
    },
    {
      slot: 'checkin',
      image: '/art/scenes/parade.webp',
      title: t('featureCheckinTitle'),
      text: t('featureCheckinText'),
    },
  ];
  return (
    <section className="academy-showcase relative overflow-hidden text-navy">
      <div className="academy-intro">
        <div className="container-content relative py-8 md:py-12">
          <DrillX className="edition-formation" />
          <p className="edition-kicker mb-3 flex flex-wrap items-baseline gap-x-3 text-sm font-semibold">
            <span aria-hidden="true" className="march-flags" />
            <span className="tracking-widest">{tn('academy')}</span>
            {showEnglish && (
              <span lang="en" className="font-num uppercase tracking-[0.16em]">
                Academy
              </span>
            )}
          </p>
          <h1 className="max-w-3xl whitespace-pre-line text-balance font-serif text-[clamp(1.5rem,7.1vw,1.75rem)] font-bold leading-[1.32] [overflow-wrap:anywhere] md:text-[2.625rem] lg:max-w-[70%]">
            {t('heroTitle')}
          </h1>
          <p className="edition-deck mt-3 max-w-2xl text-sm leading-relaxed [overflow-wrap:anywhere] md:text-base">
            {t('academySub')}
          </p>
          <p className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2">
            <a href={trialHref ?? LEARN_HOME} className="btn btn-flag">
              {trialHref ? t('heroCta') : tn('enterAcademy')}
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
            <a
              href="#activities"
              className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold underline-offset-4 hover:underline"
            >
              {t('activitiesTitle')}
              <ArrowDown className="size-4" aria-hidden="true" />
            </a>
          </p>
        </div>
      </div>
      <div className="container-content relative">
        <ul className="academy-plates grid max-md:divide-y max-md:divide-line md:grid-cols-3 md:gap-5">
          {features.map((feature) => (
            <li
              key={feature.slot}
              className="flex min-w-0 items-start gap-4 max-md:py-4 md:flex-col md:gap-0"
            >
              <div className="academy-photo relative aspect-video shrink-0 overflow-hidden bg-navy-deep">
                <WebsiteImage
                  slotKey={'learning.' + feature.slot}
                  optimized
                  src={feature.image}
                  alt=""
                  fill
                  sizes="(max-width: 767px) 36vw, (max-width: 1199px) 33vw, 380px"
                  className="object-contain"
                />
              </div>
              <div className="min-w-0 [overflow-wrap:anywhere] md:pt-5">
                <h2 className="font-serif text-base font-bold leading-snug md:text-xl">
                  {feature.title}
                </h2>
                <p className="mt-1.5 text-pretty text-sm leading-relaxed text-muted md:text-balance">
                  {feature.text}
                </p>
                {feature.preview && (
                  <a
                    href={feature.preview.href}
                    className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold tabular-nums text-navy underline-offset-4 hover:underline"
                  >
                    <Play className="size-4 shrink-0 text-accent" aria-hidden="true" />
                    {t('formationTrial', { seconds: feature.preview.seconds })}
                  </a>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div aria-hidden="true" className="yard-ruler h-2.5" />
    </section>
  );
}
