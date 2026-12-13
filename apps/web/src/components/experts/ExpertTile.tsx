import { Link } from '@/i18n/navigation';
import type { ExpertCard } from '@/lib/types';
import { ExpertPortrait } from './ExpertPortrait';

/**
 * 名人卡（日场）：圆形肖像带金线，下面是姓名、地区和头衔。
 * 首页“名人堂一瞥”、名人堂照片墙和关于我们共用。
 */
export function ExpertTile({ expert }: { expert: ExpertCard }) {
  return (
    <Link
      href={`/experts/${expert.id}`}
      className="expert-tile group block text-center [overflow-wrap:anywhere]"
    >
      <ExpertPortrait src={expert.photo.url} alt="" />
      <span className="mt-4 block font-song text-xl font-bold leading-snug tracking-wide text-navy underline-offset-4 group-hover:underline">
        {expert.name}
      </span>
      <span className="mt-1 block text-sm text-muted">
        {expert.country.name}
        {expert.city ? ` · ${expert.city}` : ''}
      </span>
      <span className="mt-1 line-clamp-2 block text-sm text-ink">{expert.title}</span>
    </Link>
  );
}
