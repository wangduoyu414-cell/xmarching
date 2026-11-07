import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import type { ExpertDetail } from '@/lib/types';
import { Enso } from '../brand/Enso';
import { FlagTag } from '../brand/FlagTag';
import { RichContent } from '../RichContent';

const TONES = ['red', 'blue', 'green', 'yellow'] as const;

/**
 * 名人大版面：大幅肖像在一笔圆里，宋体大字姓名压在黄铜铭牌上，地区、专长、头衔和简介依次排开。
 * 名人堂首席和人物详情页共用（docs/04 §5.5）。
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
    <div className="grid items-center gap-8 md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] md:gap-12">
      <div className="relative mx-auto aspect-square w-full max-w-[22rem]">
        {/* eslint-disable-next-line @next/next/no-img-element -- 肖像来自 CDN */}
        <img
          src={expert.photo.url}
          alt={expert.photo.alt || expert.name}
          className="absolute left-[10%] top-[10%] size-[80%] rounded-full object-cover object-top"
        />
        <Enso className="absolute inset-0 size-full text-accent" />
      </div>
      <div>
        <p className="text-sm tracking-[0.2em] text-brass-dark">
          {expert.country.name}
          {expert.city ? ` · ${expert.city}` : ''}
        </p>
        <Heading className="relative mt-3 inline-block overflow-hidden bg-brass-plate px-5 py-1.5 font-serif text-3xl font-bold tracking-[0.15em] text-navy-deep md:text-4xl">
          {expert.name}
        </Heading>
        <p className="mt-4 font-serif text-lg font-bold text-navy">{expert.title}</p>
        {expert.specialties.length > 0 && (
          <p className="mt-4 flex flex-wrap items-center gap-2">
            <span className="sr-only">{t('specialties')}</span>
            {expert.specialties.map((specialty, index) => (
              <FlagTag key={specialty.code} tone={TONES[index % TONES.length]}>
                {specialty.name}
              </FlagTag>
            ))}
          </p>
        )}
        {expert.bio && <RichContent html={expert.bio} className="mt-5 text-[15px]" />}
        {action && <div className="mt-6">{action}</div>}
      </div>
    </div>
  );
}
