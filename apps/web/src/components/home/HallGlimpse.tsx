import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { ExpertCard } from '@/lib/types';
import { Reveal } from '../brand/Reveal';
import { ExpertTile } from '../experts/ExpertTile';
import { SectionTitle } from '../ui/SectionTitle';

/** 名人堂一瞥：取后台“推荐”的名人，按名人堂顺序取前四位 */
export function HallGlimpse({ experts }: { experts: ExpertCard[] }) {
  const t = useTranslations('home');
  if (experts.length === 0) return null;
  return (
    <section className="edition-hall py-14 md:py-20">
      <Reveal className="container-content">
        <SectionTitle
          title={t('hallTitle')}
          captionSlot="home.hall_of_fame"
          en="Hall of Fame"
          tone="light"
          action={
            <Link href="/experts" className="link-yard">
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
