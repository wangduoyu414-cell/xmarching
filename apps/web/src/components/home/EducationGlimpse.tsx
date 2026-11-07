import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Reveal } from '../brand/Reveal';
import { SectionTitle } from '../ui/SectionTitle';

/** 基地照片取自素材库“关于我们/行进艺术基地”（授课照片裁掉了角上的 HDR 字样） */
const PHOTOS = [
  { src: '/brand/base-hall.jpg', key: 'baseHall', width: 1200, height: 900 },
  { src: '/brand/base-lecture.jpg', key: 'baseLecture', width: 1200, height: 619 },
  { src: '/brand/base-classroom.jpg', key: 'baseClassroom', width: 1200, height: 675 },
] as const;

/**
 * 教育一瞥：基地黄铜铭牌 + 操练室、授课、多媒体教室三联画，移入一幅时其余变淡（docs/04 §5.1 ⑦）。
 * 文字按基础文案：国内首个行进艺术实训基地、为专业艺术高校组织师资培训。
 */
export function EducationGlimpse() {
  const t = useTranslations('home');
  return (
    <section className="bg-surface py-14 md:py-20">
      <Reveal className="container-content">
        <SectionTitle
          yard={40}
          title={t('baseTitle')}
          en="Training Base"
          action={
            <Link
              href="/education"
              className="inline-flex items-center gap-1 text-sm font-semibold text-navy hover:text-accent"
            >
              {t('baseMore')}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          }
        />
        <div className="grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:items-center lg:gap-12">
          <div>
            {/* eslint-disable-next-line @next/next/no-img-element -- 静态照片 */}
            <img
              src="/brand/base-plaque.jpg"
              alt={t('basePlaqueAlt')}
              width={900}
              height={693}
              loading="lazy"
              className="w-full shadow-card ring-1 ring-brass/40"
            />
            <p className="mt-6 font-serif text-xl font-bold text-navy">{t('baseLead')}</p>
            <p className="mt-2 text-sm leading-relaxed text-muted">{t('baseText')}</p>
          </div>
          <ul className="group/photos grid grid-cols-3 gap-2 sm:gap-3">
            {PHOTOS.map((photo) => (
              <li
                key={photo.key}
                className="transition-opacity duration-300 group-hover/photos:opacity-45 hover:!opacity-100"
              >
                <figure className="m-0">
                  <div className="aspect-[3/4] overflow-hidden bg-navy/10">
                    {/* eslint-disable-next-line @next/next/no-img-element -- 静态照片 */}
                    <img
                      src={photo.src}
                      alt={t(photo.key)}
                      width={photo.width}
                      height={photo.height}
                      loading="lazy"
                      className="size-full object-cover"
                    />
                  </div>
                  <figcaption className="mt-2 flex items-center gap-2 text-xs text-muted sm:text-sm">
                    <span aria-hidden="true" className="h-px w-4 bg-brass" />
                    {t(photo.key)}
                  </figcaption>
                </figure>
              </li>
            ))}
          </ul>
        </div>
      </Reveal>
    </section>
  );
}
