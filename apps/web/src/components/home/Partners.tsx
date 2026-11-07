import { useTranslations } from 'next-intl';
import type { PartnerItem } from '@/lib/types';
import { SectionTitle } from '../ui/SectionTitle';

function PartnerLogo({ partner }: { partner: PartnerItem }) {
  const body = (
    <span className="flex h-16 w-40 items-center justify-center border border-line bg-card px-4">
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

/** 合作与交流：标志单色滚动，移入显示原色（docs/04 §5.1 ⑩）。合作关系以后台维护的为准 */
export function Partners({ partners }: { partners: PartnerItem[] }) {
  const t = useTranslations('home');
  if (partners.length === 0) return null;
  return (
    <section className="py-14">
      <div className="container-content">
        <SectionTitle yard={30} title={t('partnersTitle')} en="Partners" />
      </div>
      <div className="relative overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
        <ul className="flex w-max animate-marquee gap-6 hover:[animation-play-state:paused] motion-reduce:w-auto motion-reduce:flex-wrap motion-reduce:justify-center">
          {[...partners, ...partners].map((partner, index) => (
            <li
              key={`${partner.id}-${index}`}
              aria-hidden={index >= partners.length}
              className={index >= partners.length ? 'motion-reduce:hidden' : undefined}
            >
              <PartnerLogo partner={partner} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
