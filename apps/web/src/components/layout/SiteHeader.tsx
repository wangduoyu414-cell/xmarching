import { HeaderSocial } from '../social/SocialHub';
import type { ReactNode } from 'react';
import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { SiteView } from '@/lib/types';
import { UserMenu } from '../account/UserMenu';
import { YardRuler } from '../brand/YardRuler';
import { Logo } from '../ui/Logo';
import { MobileMenu } from './MobileMenu';
import { NavLinks, type NavItem } from './NavLinks';
import { CurrencyMenu, LocaleMenu } from './PreferenceMenus';

/** 官网和学堂共用同一条主导航，窄屏收起导航时保留学堂快捷入口。 */
export function SiteHeader({ site, children }: { site: SiteView; children: ReactNode }) {
  const t = useTranslations('nav');
  const items: NavItem[] = [
    { href: '/', label: t('home') },
    { href: '/season', label: t('events') },
    { href: '/learn', label: t('academy') },
    { href: '/community', label: t('community') },
    { href: '/experts', label: t('experts') },
    { href: '/shop', label: t('shop') },
    { href: '/about', label: t('about') },
  ];

  return (
    <header className="site-header sticky top-0 z-30 bg-paper/95 backdrop-blur supports-[backdrop-filter]:bg-paper/85">
      <div className="site-header-row container-content flex h-16 items-center justify-between gap-4">
        <Link href="/" aria-label={site.name} className="shrink-0">
          <Logo className="h-7 xl:h-8" />
        </Link>
        <div className="header-actions flex h-full min-w-0 items-center gap-1 xl:gap-2">
          <NavLinks items={items} label={t('main')} />
          <span className="header-divider mx-1 h-5 w-px bg-line" aria-hidden="true" />
          <HeaderSocial />
          {children}
          <Link
            href="/search"
            className="grid size-11 shrink-0 place-items-center rounded text-ink hover:text-navy"
            aria-label={t('search')}
          >
            <Search className="size-5" aria-hidden="true" />
          </Link>
          <div className="header-tools items-center">
            <LocaleMenu locales={site.locales} />
            <CurrencyMenu />
          </div>
          {/* 学堂是同一域名下的另一个应用（/learn），不加语言前缀，用普通链接整页进入 */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- 跨应用（多区部署）要整页跳转 */}
          <a
            href="/learn"
            className="header-academy btn btn-navy btn-sm mx-1 shrink-0 whitespace-nowrap"
          >
            {t('academy')}
          </a>
          <div className="header-tools items-center">
            <UserMenu />
          </div>
          <MobileMenu items={items} locales={site.locales} />
        </div>
      </div>
      <YardRuler />
    </header>
  );
}
