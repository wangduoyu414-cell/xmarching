import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { ExpertCard } from '@/lib/types';
import { Enso } from '../brand/Enso';
import { Reveal } from '../brand/Reveal';
import { SectionTitle } from '../ui/SectionTitle';

/** 名人堂一瞥：肖像在一笔圆里，名字压在黄铜铭牌上（docs/04 §5.1 ⑨），人物取后台“推荐”的名人 */
export function HallGlimpse({ experts }: { experts: ExpertCard[] }) {
  const t = useTranslations('home');
  if (experts.length === 0) return null;
  return (
    <section className="bg-surface py-14 md:py-20">
      <Reveal className="container-content">
        <SectionTitle
          yard={40}
          title={t('hallTitle')}
          en="Hall of Fame"
          action={
            <Link
              href="/experts"
              className="inline-flex items-center gap-1 text-sm font-semibold text-navy hover:text-accent"
            >
              {t('hallMore')}
              <ArrowRight className="size-4" aria-hidden="true" />
            </Link>
          }
        />
        <ul className="grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-4">
          {experts.slice(0, 4).map((expert) => (
            <li key={expert.id}>
              <Link href={`/experts/${expert.id}`} className="group block text-center">
                <span className="relative mx-auto block aspect-square w-full max-w-[13rem]">
                  {/* eslint-disable-next-line @next/next/no-img-element -- 肖像来自 CDN */}
                  <img
                    src={expert.photo.url}
                    alt=""
                    loading="lazy"
                    className="absolute left-[11%] top-[11%] size-[78%] rounded-full object-cover grayscale-[30%] transition duration-500 group-hover:grayscale-0"
                  />
                  <Enso className="absolute inset-0 size-full text-accent" />
                </span>
                <span className="relative mt-4 inline-block overflow-hidden bg-brass-plate px-4 py-1 font-serif text-lg font-bold tracking-wider text-navy-deep">
                  {expert.name}
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 -left-full w-1/2 skew-x-[-18deg] bg-gradient-to-r from-transparent via-white/60 to-transparent transition-[left] duration-700 ease-march group-hover:left-[150%]"
                  />
                </span>
                <span className="mt-2 block text-sm text-muted">
                  {expert.country.name}
                  {expert.city ? ` · ${expert.city}` : ''}
                </span>
                <span className="mt-1 line-clamp-2 block text-sm text-ink">{expert.title}</span>
              </Link>
            </li>
          ))}
        </ul>
      </Reveal>
    </section>
  );
}
