import { WebsiteImage } from '@/components/ui/WebsiteImage';
import { useTranslations } from 'next-intl';
/** 只用于 2026 赛季。图注始终与插画一起展示。 */
export function SeasonPoster({ compact = false }: { compact?: boolean }) {
  const t = useTranslations('home');
  return (
    <figure className="relative overflow-hidden rounded-sm bg-paper">
      <WebsiteImage
        slotKey={compact ? 'event.compact' : 'event.wide'}
        mobileKey={compact ? undefined : 'event.tall'}
        mobileSrc={compact ? undefined : '/editions/2a84f70/brand/season-tall.webp'}
        src="/brand/season-wide.webp"
        width={1600}
        height={900}
        alt=""
        loading={compact ? 'lazy' : 'eager'}
        className={
          'block w-full object-cover ' + (compact ? 'aspect-[3/1]' : 'aspect-[4/3] sm:aspect-video')
        }
      />

      <figcaption className="absolute bottom-2 right-2 bg-navy-deep px-2 py-1 text-xs text-white">
        {t('seasonIllustration')}
      </figcaption>
    </figure>
  );
}
