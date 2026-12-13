import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { ExpertDetail } from '@/lib/types';
import { ExpertPortrait } from './ExpertPortrait';
import { RichContent } from '../RichContent';

/**
 * 名人大版面（日场）：大幅圆形肖像带金线，姓名、地区、头衔、专长和简介依次排开。
 * 名人堂首席和人物详情页共用。
 */
export function ExpertProfile({
  expert,
  headingLevel = 'h2',
  action,
}: {
  expert: ExpertDetail;
  headingLevel?: 'h1' | 'h2';
  action?: ReactNode;
}) {
  const t = useTranslations('experts');
  const Heading = headingLevel;
  return (
    <div className="expert-feature grid items-center gap-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-12">
      <ExpertPortrait src={expert.photo.url} alt={expert.photo.alt || expert.name} featured />
      <div>
        <p className="text-sm tracking-[0.2em] text-faint">
          {expert.country.name}
          {expert.city ? ` · ${expert.city}` : ''}
        </p>
        <Heading className="mt-3 font-song text-3xl font-bold tracking-[0.025em] text-navy md:text-4xl [&:lang(zh)]:tracking-[0.08em]">
          {expert.name}
        </Heading>
        <p className="mt-4 font-serif text-lg font-bold text-navy">{expert.title}</p>
        {expert.specialties.length > 0 && (
          <p className="mt-4 flex flex-wrap items-center gap-2">
            <span className="sr-only">{t('specialties')}</span>
            {expert.specialties.map((specialty) => (
              <span
                key={specialty.code}
                className="rounded-btn px-2 py-0.5 text-xs font-semibold text-navy ring-1 ring-navy/40"
              >
                {specialty.name}
              </span>
            ))}
          </p>
        )}
        {expert.bio && <RichContent html={expert.bio} className="mt-5 text-[15px]" />}
        {action && <div className="mt-6">{action}</div>}
      </div>
    </div>
  );
}
