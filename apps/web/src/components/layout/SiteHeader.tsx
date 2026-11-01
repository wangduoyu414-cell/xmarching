import { Search } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import type { SiteView } from '@/lib/types';
import { Logo } from '../ui/Logo';
import { MobileMenu } from './MobileMenu';
import { NavLinks, type NavItem } from './NavLinks';
import { CurrencyMenu, LocaleMenu } from './PreferenceMenus';

/** 顶部：[LOGO] 首页 2026赛季 专家团队 学习交流 周边商品 关于我们 · 搜索 语言 币种 登录（项目规划 §3.1） */
export function SiteHeader({ site }: { site: SiteView }) {
  const t = useTranslations('nav');
  const year = site.currentSeason?.year ?? new Date().getFullYear();
  const items: NavItem[] = [
    { href: '/', label: t('home') },
    { href: '/season', label: t('season', { year }) },
    { href: '/experts', label: t('experts') },
    { href: '/learning', label: t('learning') },
    { href: '/shop', label: t('shop') },
    { href: '/about', label: t('about') },
  ];

  return (
    <header className="sticky top-0 z-30 border-b border-line bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85">
      <div className="container-content flex h-16 items-center justify-between gap-4">
        <Link href="/" aria-label={site.name} className="shrink-0">
          <Logo />
        </Link>
        <div className="flex items-center gap-1 xl:gap-3">
          <NavLinks items={items} label={t('main')} />
          <span className="mx-1 hidden h-5 w-px bg-line lg:block" aria-hidden="true" />
          <Link
            href="/search"
            className="rounded p-2 text-ink hover:text-navy"
            aria-label={t('search')}
          >
            <Search className="size-5" aria-hidden="true" />
          </Link>
          <div className="hidden items-center lg:flex">
            <LocaleMenu locales={site.locales} />
            <CurrencyMenu />
            <Link
              href="/login"
              className="ml-2 whitespace-nowrap rounded border border-navy px-3.5 py-1.5 text-sm font-medium text-navy transition-colors hover:bg-navy hover:text-white"
            >
              {t('login')}
            </Link>
          </div>
          <MobileMenu items={items} locales={site.locales} />
        </div>
      </div>
    </header>
  );
}
