import { useTranslations } from 'next-intl';
import { Metronome } from './Metronome';

/** Only render inside a known page or while a personal collection is loading. */
export function PageSkeleton() {
  const t = useTranslations('pages');
  return (
    <div role="status" className="mx-auto w-full max-w-5xl px-5 py-12">
      <span className="sr-only">{t('loading')}</span>
      <div aria-hidden="true" className="space-y-4 motion-safe:animate-pulse">
        <Metronome className="mb-5 h-10 w-9 text-navy" />
        <div className="h-6 w-2/5 bg-navy/15" />
        <div className="h-3 w-3/5 bg-navy/10" />
        <div className="grid gap-4 pt-4 sm:grid-cols-2">
          <div className="h-24 border border-line bg-surface" />
          <div className="h-24 border border-line bg-surface" />
        </div>
      </div>
    </div>
  );
}
