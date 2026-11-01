import { useTranslations } from 'next-intl';
import type { PartnerItem } from '@/lib/types';
import { SectionTitle } from '../ui/SectionTitle';

function PartnerLogo({ partner }: { partner: PartnerItem }) {
  const body = (
    <span className="flex h-16 w-40 items-center justify-center rounded-md border border-line bg-surface px-4">
      {partner.logo ? (
        // eslint-disable-next-line @next/next/no-img-element -- Logo 来自 CDN
        <img
          src={partner.logo.url}
          alt={partner.name}
          className="max-h-10 max-w-full object-contain"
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

/** 合作方 Logo 滚动展示（脑图首页板块） */
export function Partners({ partners }: { partners: PartnerItem[] }) {
  const t = useTranslations('home');
  if (partners.length === 0) return null;
  return (
    <section className="border-t border-line py-16">
      <div className="container-content">
        <SectionTitle title={t('partnersTitle')} en="Partners" align="center" />
      </div>
      <div className="relative overflow-hidden [mask-image:linear-gradient(to_right,transparent,black_8%,black_92%,transparent)]">
        <ul className="flex w-max animate-marquee gap-6 hover:[animation-play-state:paused]">
          {[...partners, ...partners].map((partner, index) => (
            <li key={`${partner.id}-${index}`} aria-hidden={index >= partners.length}>
              <PartnerLogo partner={partner} />
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
