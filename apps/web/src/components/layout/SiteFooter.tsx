import { websiteReader } from '@/i18n/website-reader';
import { Mail, MapPin, Phone } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { CSItem, SiteView } from '@/lib/types';
import { Logo } from '../ui/Logo';

import { SharePage } from './SharePage';
import { SocialAccounts } from '../about/SocialAccounts';

const PARADE_COLORS = [
  'var(--color-brass)',
  'var(--color-flag-red)',
  'var(--color-brass)',
  'var(--color-flag-yellow)',
  'var(--color-brass)',
  'var(--color-flag-blue)',
  'var(--color-brass)',
  'var(--color-flag-green)',
];

/** 页脚上沿的“巡游”：一列小点按 120 拍/分踏步，缓慢走过 */
function Parade() {
  return (
    <div aria-hidden="true" className="relative h-4 overflow-hidden motion-reduce:hidden">
      {Array.from({ length: 14 }, (_, index) => (
        <span
          key={index}
          className="absolute left-0 top-1 h-2.5 w-full animate-[parade-march_30s_linear_infinite]"
          style={{ animationDelay: `${index * -2.1}s` }}
        >
          <span
            className="block size-2 animate-[parade-step_0.5s_ease-in-out_infinite_alternate] rounded-full"
            style={{ background: PARADE_COLORS[index % PARADE_COLORS.length] }}
          />
        </span>
      ))}
    </div>
  );
}

/**
 * 页脚：夜场蓝底 + 码线 + 巡游小点。联系信息、企业微信客服二维码、官方平台按基础文案，
 * 内容都取自后台设置（站点联系方式、社交平台、通用客服）。
 */
export function SiteFooter({
  site,
  services,
  hasLegalNotice,
}: {
  site: SiteView;
  services: CSItem[];
  hasLegalNotice: boolean;
}) {
  const t = useTranslations('footer');
  const nav = useTranslations('nav');
  const local = websiteReader(t);
  const tools = useTranslations('accountTools');
  const year = site.currentSeason?.year ?? 2026;
  const qr = services.find((item) => item.wechatQr)?.wechatQr ?? null;
  const links = [
    { href: '/season', label: t('seasonRegistration', { year }) },
    { href: '/learn', label: local.text('quick.academy', nav('academy')) },
    { href: '/community', label: local.text('quick.community', nav('community')) },
    { href: '/experts', label: local.text('quick.experts', nav('experts')) },
    { href: '/education', label: local.text('quick.education', nav('education')) },
    { href: '/shop', label: t('shop') },
    { href: '/about/join', label: t('join') },
    ...(site.features.newsletter ? [{ href: '/newsletter', label: tools('newsletter') }] : []),
  ];

  return (
    <footer className="bg-footer bg-yard text-white/80">
      <Parade />
      <div className="container-content grid grid-cols-1 gap-7 py-9 [overflow-wrap:anywhere] sm:grid-cols-2 lg:gap-10 lg:py-14 lg:grid-cols-[1.4fr_1fr_1fr_auto]">
        <div>
          <Logo position="footer" tone="light" className="h-9" />
          <p
            lang="en"
            className="mt-3 font-num text-xs font-semibold uppercase tracking-[0.18em] text-teng"
          >
            {local.text('brandLine', 'XMarching Arts International')}
          </p>
          <p className="mt-4 max-w-sm text-sm leading-relaxed">{t('intro')}</p>
          <SocialAccounts accounts={site.social} dark />
        </div>
        <nav aria-label={t('quickLinks')}>
          <h2 className="mb-4 font-serif font-bold tracking-wider text-white">{t('quickLinks')}</h2>
          <ul className="grid grid-cols-2 gap-x-4 text-sm sm:grid-cols-1">
            {links.map((link) => {
              const Open = link.href === '/learn' ? 'a' : Link;
              return (
                <li key={link.href} className="flex items-center gap-2">
                  <span
                    aria-hidden="true"
                    className="h-1.5 w-2.5 shrink-0 bg-teng [clip-path:polygon(0_0,100%_50%,0_100%)]"
                  />
                  <Open
                    href={link.href}
                    className="inline-flex min-h-11 items-center hover:text-white"
                  >
                    {link.label}
                  </Open>
                </li>
              );
            })}
          </ul>
        </nav>
        <div id="site-contact" className="scroll-mt-24 [overflow-wrap:anywhere]">
          <h2 className="mb-4 font-serif font-bold tracking-wider text-white">{t('contact')}</h2>
          <ul className="space-y-3 text-sm">
            {site.contact.email && (
              <li className="flex gap-3">
                <Mail className="mt-0.5 size-4 shrink-0 text-brass-light" aria-hidden="true" />
                <a href={`mailto:${site.contact.email}`} className="break-all hover:text-white">
                  {site.contact.email}
                </a>
              </li>
            )}
            {site.contact.phone && (
              <li className="flex gap-3">
                <Phone className="mt-0.5 size-4 shrink-0 text-brass-light" aria-hidden="true" />
                <a
                  href={`tel:${site.contact.phone.replace(/[^\d+]/g, '')}`}
                  className="hover:text-white"
                >
                  {site.contact.phone}
                </a>
              </li>
            )}
            {site.contact.address && (
              <li className="flex gap-3">
                <MapPin className="mt-0.5 size-4 shrink-0 text-brass-light" aria-hidden="true" />
                <span>{site.contact.address}</span>
              </li>
            )}
          </ul>
        </div>
        {qr && (
          <div>
            <h2 className="mb-4 font-serif font-bold tracking-wider text-white">{t('wechat')}</h2>
            <div className="grid size-40 place-items-center bg-white p-1.5 ring-1 ring-brass/60 ring-offset-4 ring-offset-footer">
              <a href={qr.url} target="_blank" rel="noreferrer" className="block size-full">
                {/* eslint-disable-next-line @next/next/no-img-element -- Use the supplied QR at its original proportions. */}
                <img
                  src={qr.url}
                  loading="lazy"
                  decoding="async"
                  alt={qr.alt || t('wechat')}
                  className="size-full object-contain"
                />
              </a>
            </div>
            <p className="mt-4 text-xs">{t('wechatHint')}</p>
          </div>
        )}
      </div>
      <div className="border-t border-white/10">
        <div className="container-content flex flex-col gap-3 py-5 text-xs md:flex-row md:items-center md:justify-between">
          <div>
            <p>{t('rights', { year: new Date().getFullYear() })}</p>
            <p>{t('timeZoneNote')}</p>
          </div>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <SharePage />
            {site.icp.icpNumber && (
              <a
                href={site.icp.icpUrl}
                target="_blank"
                rel="noreferrer"
                className="hover:text-white"
              >
                {site.icp.icpNumber}
              </a>
            )}
            {site.icp.policeNumber && (
              <a
                href={site.icp.policeUrl}
                target="_blank"
                rel="noreferrer"
                className="hover:text-white"
              >
                {site.icp.policeNumber}
              </a>
            )}
            {site.registrationConsents.some((page) => page.key === 'PRIVACY_POLICY') && (
              <Link href="/legal/privacy-policy" className="hover:text-white">
                {t('privacy')}
              </Link>
            )}
            {site.registrationConsents.some((page) => page.key === 'USER_AGREEMENT') && (
              <Link href="/legal/user-agreement" className="hover:text-white">
                {t('terms')}
              </Link>
            )}
            <Link href="/community/rules" className="hover:text-white">
              {t('rules')}
            </Link>
            <Link href="/about/disclosure" className="hover:text-white">
              {t('disclosure')}
            </Link>
            {hasLegalNotice && (
              <Link href="/legal/legal-notice" className="hover:text-white">
                {t('legal')}
              </Link>
            )}
          </div>
        </div>
      </div>
    </footer>
  );
}
