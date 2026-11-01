import { Mail, MapPin, Phone, QrCode } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { SiteView } from '@/lib/types';
import { Logo } from '../ui/Logo';

const SOCIAL_LABELS: Record<string, string> = {
  wechat: '微信',
  weibo: '微博',
  xiaohongshu: '小红书',
  douyin: '抖音',
  youtube: 'YouTube',
  facebook: 'Facebook',
  instagram: 'Instagram',
  x: 'X',
};

/** 页脚：联系我们、微信客服、快捷链接、协议链接、备案号（项目规划 §3.3 第 9 项） */
export function SiteFooter({ site }: { site: SiteView }) {
  const t = useTranslations('footer');
  const year = site.currentSeason?.year ?? 2026;
  const wechatQr = site.social.find((item) => item.platform === 'wechat')?.qr ?? null;
  const links = [
    { href: '/season', label: t('seasonRegistration', { year }) },
    { href: '/experts', label: t('experts') },
    { href: '/shop', label: t('shop') },
    { href: '/about/join', label: t('join') },
  ];

  return (
    <footer className="bg-footer text-white/70">
      <div className="container-content grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <Logo tone="light" />
          <p className="mt-4 text-sm leading-relaxed">{t('intro')}</p>
          {site.social.length > 0 && (
            <ul className="mt-5 flex flex-wrap gap-2" aria-label={t('social')}>
              {site.social.map((item) => {
                const label = SOCIAL_LABELS[item.platform] ?? item.platform;
                const className =
                  'block rounded bg-white/10 px-2.5 py-1 text-xs text-white/80 hover:bg-white/20';
                return (
                  <li key={item.platform}>
                    {item.url ? (
                      <a href={item.url} target="_blank" rel="noreferrer" className={className}>
                        {label}
                      </a>
                    ) : (
                      <span className={className}>{label}</span>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        <nav aria-label={t('quickLinks')}>
          <h2 className="mb-4 font-semibold text-white">{t('quickLinks')}</h2>
          <ul className="space-y-3 text-sm">
            {links.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="hover:text-white">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div>
          <h2 className="mb-4 font-semibold text-white">{t('contact')}</h2>
          <ul className="space-y-3 text-sm">
            {site.contact.email && (
              <li className="flex gap-3">
                <Mail className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <a href={`mailto:${site.contact.email}`} className="break-all hover:text-white">
                  {site.contact.email}
                </a>
              </li>
            )}
            {site.contact.phone && (
              <li className="flex gap-3">
                <Phone className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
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
                <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{site.contact.address}</span>
              </li>
            )}
          </ul>
        </div>
        <div>
          <h2 className="mb-4 font-semibold text-white">{t('wechat')}</h2>
          <div className="grid size-28 place-items-center overflow-hidden rounded bg-white">
            {wechatQr ? (
              // eslint-disable-next-line @next/next/no-img-element -- 二维码来自 CDN，原样显示
              <img
                src={wechatQr.url}
                alt={wechatQr.alt || t('wechat')}
                className="size-full object-contain"
              />
            ) : (
              <QrCode className="size-14 text-navy/40" aria-hidden="true" />
            )}
          </div>
          <p className="mt-3 text-xs">{t('wechatHint')}</p>
        </div>
      </div>
      <div className="border-t border-white/10">
        <div className="container-content flex flex-col gap-3 py-5 text-xs md:flex-row md:items-center md:justify-between">
          <p>{t('rights', { year: new Date().getFullYear() })}</p>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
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
            <Link href="/legal/privacy-policy" className="hover:text-white">
              {t('privacy')}
            </Link>
            <Link href="/legal/user-agreement" className="hover:text-white">
              {t('terms')}
            </Link>
            <Link href="/legal/legal-notice" className="hover:text-white">
              {t('legal')}
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
}
