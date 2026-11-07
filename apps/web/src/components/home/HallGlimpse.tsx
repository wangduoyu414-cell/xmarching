import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { ExpertCard } from '@/lib/types';
import { Reveal } from '../brand/Reveal';
import { ExpertTile } from '../experts/ExpertTile';
import { SectionTitle } from '../ui/SectionTitle';

/** 名人堂一瞥：取后台“推荐”的名人，按名人堂顺序取前四位（docs/04 §5.1 ⑨） */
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
              <ExpertTile expert={expert} />
            </li>
          ))}
        </ul>
      </Reveal>
    </section>
  );
}
