import { WebsiteImage } from '@/components/ui/WebsiteImage';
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
 * 教育一瞥：基地黄铜铭牌 + 操练室、授课、多媒体教室三联画，保留各幅的真实宽高。
 * 文字按基础文案：国内首个行进艺术实训基地、为专业艺术高校组织师资培训。
 */
export function EducationGlimpse() {
  const t = useTranslations('home');
  return (
    <section className="edition-base py-14 md:py-20">
      <Reveal className="container-content">
        <SectionTitle
          title={t('baseTitle')}
          captionSlot="home.training_base"
          en="Training Base"
          action={
            <Link href="/education" className="link-yard">
              {t('baseMore')}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          }
        />
        <div className="grid gap-8 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:items-center lg:gap-12">
          <div>
            <WebsiteImage
              slotKey="home.basePlaque"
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
          <ul className="base-photos grid grid-cols-2 gap-4 sm:gap-5">
            {PHOTOS.map((photo) => (
              <li
                key={photo.key}
                className="first:col-span-2 sm:first:col-span-1 sm:first:row-span-2 sm:first:self-center"
              >
                <figure className="m-0">
                  <div className="overflow-hidden bg-navy/10">
                    <WebsiteImage
                      slotKey={'home.' + photo.key}
                      src={photo.src}
                      alt={t(photo.key)}
                      width={photo.width}
                      height={photo.height}
                      loading="lazy"
                      className="h-auto w-full"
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
