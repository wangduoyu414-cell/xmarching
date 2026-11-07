import { Mail, MapPin, Phone, QrCode } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { CSItem, SiteView } from '@/lib/types';
import { Logo } from '../ui/Logo';

/** 后台“社交平台”设置的平台代码（SocialSettingItemDto.platform）：国内平台按语言翻译，国际平台用品牌名 */
const LOCAL_PLATFORMS = {
  WECHAT_OFFICIAL: 'platformWechatOfficial',
  WECHAT_CHANNELS: 'platformWechatChannels',
  WEIBO: 'platformWeibo',
  DOUYIN: 'platformDouyin',
  XIAOHONGSHU: 'platformXiaohongshu',
} as const;
const BRAND_PLATFORMS: Record<string, string> = {
  BILIBILI: 'bilibili',
  FACEBOOK: 'Facebook',
  INSTAGRAM: 'Instagram',
  X: 'X',
  YOUTUBE: 'YouTube',
  LINE: 'LINE',
  TIKTOK: 'TikTok',
};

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
export function SiteFooter({ site, services }: { site: SiteView; services: CSItem[] }) {
  const t = useTranslations('footer');
  const nav = useTranslations('nav');
  const year = site.currentSeason?.year ?? 2026;
  const qr = services.find((item) => item.wechatQr)?.wechatQr ?? null;
  const links = [
    { href: '/season', label: t('seasonRegistration', { year }) },
    { href: '/experts', label: nav('experts') },
    { href: '/learning', label: nav('learning') },
    { href: '/education', label: nav('education') },
    { href: '/shop', label: t('shop') },
    { href: '/about/join', label: t('join') },
  ];

  return (
    <footer className="bg-footer bg-yard text-white/70">
      <Parade />
      <div className="container-content grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1fr_auto]">
        <div>
          <Logo tone="light" className="h-9" />
          <p lang="en" className="mt-3 font-display italic text-brass-light">
            Xmarching Arts International
          </p>
          <p className="mt-4 max-w-sm text-sm leading-relaxed">{t('intro')}</p>
          {site.social.length > 0 && (
            <ul className="mt-5 flex flex-wrap gap-2" aria-label={t('social')}>
              {site.social.map((item) => {
                const local = LOCAL_PLATFORMS[item.platform as keyof typeof LOCAL_PLATFORMS];
                const label = local ? t(local) : (BRAND_PLATFORMS[item.platform] ?? item.platform);
                const className =
                  'block border border-white/20 px-2.5 py-1 text-xs text-white/80 hover:border-brass-light hover:text-white';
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
          <h2 className="mb-4 font-serif font-bold tracking-wider text-white">{t('quickLinks')}</h2>
          <ul className="space-y-2.5 text-sm">
            {links.map((link) => (
              <li key={link.href} className="flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className="h-1.5 w-2.5 bg-brass [clip-path:polygon(0_0,100%_50%,0_100%)]"
                />
                <Link href={link.href} className="hover:text-white">
                  {link.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div>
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
        <div>
          <h2 className="mb-4 font-serif font-bold tracking-wider text-white">{t('wechat')}</h2>
          <div className="grid size-28 place-items-center bg-white p-1.5 ring-1 ring-brass/60 ring-offset-4 ring-offset-footer">
            {qr ? (
              // eslint-disable-next-line @next/next/no-img-element -- 二维码来自 CDN，原样显示以保证能扫
              <img src={qr.url} alt={qr.alt || t('wechat')} className="size-full object-contain" />
            ) : (
              <QrCode className="size-14 text-navy/40" aria-hidden="true" />
            )}
          </div>
          <p className="mt-4 text-xs">{t('wechatHint')}</p>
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
