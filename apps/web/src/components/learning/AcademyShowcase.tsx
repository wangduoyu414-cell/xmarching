import Image from 'next/image';
import { ArrowRight } from 'lucide-react';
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
      <DrillX className="pointer-events-none absolute -right-6 top-6 hidden h-64 text-navy/10 md:block" />
      <div className="container-content relative py-12 md:py-16">
        <p className="mb-3 font-num text-sm font-semibold tracking-[0.3em] text-faint">
          {tn('academy')}
        </p>
        <h1 className="max-w-3xl font-serif text-3xl font-bold leading-tight md:text-[2.75rem]">
          {t('heroTitle')}
        </h1>
        {showEnglish && (
          <p lang="en" className="mt-2 text-base text-faint">
            Academy
          </p>
        )}
        <p className="mt-5 max-w-2xl text-sm leading-relaxed text-muted md:text-base">
          {t('academySub')}
        </p>
        <p className="mt-6">
          <a href={trialHref ?? LEARN_HOME} className="btn btn-flag">
            {trialHref ? t('heroCta') : tn('enterAcademy')}
            <ArrowRight className="size-4" aria-hidden="true" />
          </a>
        </p>
        <ul className="mt-10 grid gap-6 md:grid-cols-3">
          {features.map((feature) => (
            <li key={feature.title} className="card flex flex-col overflow-hidden">
              <div className="relative aspect-[16/10] overflow-hidden bg-navy/10">
                <Image
                  src={feature.image}
                  alt={feature.title}
                  fill
                  sizes="(max-width: 767px) 100vw, (max-width: 1023px) 50vw, 380px"
                  className="object-cover"
                />
              </div>
              <div className="p-6">
                <h2 className="font-serif text-lg font-bold leading-snug">{feature.title}</h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">{feature.text}</p>
              </div>
            </li>
          ))}
        </ul>
      </div>
      <div aria-hidden="true" className="yard-ruler h-2.5" />
    </section>
  );
}
