import { Link } from '@/i18n/navigation';
import type { ExpertCard } from '@/lib/types';
import { Enso } from '../brand/Enso';

/**
 * 名人卡：肖像在一笔圆里，名字压在黄铜铭牌上，移入时照片转为原色、铭牌掠过一道光（docs/04 §5.5）。
 * 放在 Reveal 里时一笔圆进入视口才描出。首页“名人堂一瞥”和名人堂照片墙共用。
 */
export function ExpertTile({ expert }: { expert: ExpertCard }) {
  return (
    <Link href={`/experts/${expert.id}`} className="group block text-center">
      <span className="relative mx-auto block aspect-square w-full max-w-[13rem]">
        {/* eslint-disable-next-line @next/next/no-img-element -- 肖像来自 CDN */}
        <img
          src={expert.photo.url}
          alt=""
          loading="lazy"
          className="absolute left-[11%] top-[11%] size-[78%] rounded-full object-cover object-top grayscale-[30%] transition duration-500 group-hover:grayscale-0"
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
  );
}
