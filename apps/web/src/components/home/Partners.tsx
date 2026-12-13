import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { PartnerItem, EventCard } from '@/lib/types';
import { SectionTitle } from '../ui/SectionTitle';
import { JINBAO_2026_ID } from '@/lib/jinbao';

function PartnerLogo({ partner }: { partner: PartnerItem }) {
  const body = (
    <span className="flex h-16 w-40 items-center justify-center card px-4">
      {partner.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- Logo 来自 CDN
        <img
          src={partner.logo.url}
          alt={partner.name}
          className="max-h-10 max-w-full object-contain opacity-70 grayscale transition duration-300 hover:opacity-100 hover:grayscale-0"
          loading="lazy"
        />
      ) : (
        <span className="text-sm font-semibold text-muted">{partner.name}</span>
      )}
    </span>
  );
  return partner.url ? (
    <a href={partner.url} target="_blank" rel="noreferrer" title={partner.name}>
      {body}
    </a>
  ) : (
    body
  );
}

/** 合作与交流：标志单色滚动，移入显示原色。合作关系以后台维护的为准 */
export function Partners({
  partners,
  event,
}: {
  partners: PartnerItem[];
  event?: Pick<EventCard, 'id' | 'slug' | 'name' | 'summary'>;
}) {
  const t = useTranslations('home');
  if (!partners.length && !event) return null;
  const description = event?.id === JINBAO_2026_ID ? t('jinbaoRole') : event?.summary;
  return (
    <section className="py-14">
      <div className="container-content">
        <SectionTitle
          title={t('partnersTitle')}
          captionSlot="home.collaborations"
          en="Collaborations"
        />
        {event && (
          <article className="mb-5 max-w-3xl border-l-4 border-brass bg-card px-5 py-4">
            <h3 className="font-serif text-lg font-bold text-navy">
              <Link href={`/events/${event.slug}`} className="hover:underline">
                {event.name}
              </Link>
            </h3>
            {description && <p className="mt-2 leading-relaxed text-muted">{description}</p>}
          </article>
        )}
      </div>
      {partners.length > 0 && (
        <div className="relative overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
          <ul className="flex w-max animate-marquee gap-6 hover:[animation-play-state:paused] focus-within:[animation-play-state:paused] motion-reduce:w-auto motion-reduce:flex-wrap motion-reduce:justify-center">
            {[...partners, ...partners].map((partner, index) => (
              <li
                key={`${partner.id}-${index}`}
                aria-hidden={index >= partners.length}
                inert={index >= partners.length}
                className={index >= partners.length ? 'motion-reduce:hidden' : undefined}
              >
                <PartnerLogo partner={partner} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
