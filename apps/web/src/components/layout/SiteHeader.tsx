import { HeaderSocial } from '../social/SocialHub';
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

/**
 * 顶部：字标 · 首页 赛季 名人堂 学习交流 教育 周边商品 关于我们 · 搜索 语言 币种 登录。
 * 五个服务入口按基础文案（“专家团队”改为“名人堂”，新增“教育”）；下沿是随滚动前进的码线刻度尺。
 */
export function SiteHeader({ site }: { site: SiteView }) {
  const t = useTranslations('nav');
  const home = useTranslations('home');
  const year = site.currentSeason?.year ?? new Date().getFullYear();
  const items: NavItem[] = [
    { href: '/', label: t('home') },
    { href: '/season', label: t('season', { year }) },
    { href: '/review', label: home('reviewTitle') },
    { href: '/experts', label: t('experts') },
    { href: '/learning', label: t('learning') },
    { href: '/education', label: t('education') },
    { href: '/shop', label: t('shop') },
    { href: '/about', label: t('about') },
  ];

  return (
    <header className="site-header sticky top-0 z-30 bg-paper/95 backdrop-blur supports-[backdrop-filter]:bg-paper/85">
      <div className="site-header-row container-content flex h-16 items-center justify-between gap-4">
        <Link href="/" aria-label={site.name} className="shrink-0">
          <Logo className="h-7 xl:h-8" />
        </Link>
        <div className="flex h-full items-center gap-1 xl:gap-2">
          <NavLinks items={items} label={t('main')} />
          <span className="header-divider mx-1 h-5 w-px bg-line" aria-hidden="true" />
          <HeaderSocial />
          <Link
            href="/search"
            className="rounded p-2 text-ink hover:text-navy"
            aria-label={t('search')}
          >
            <Search className="size-5" aria-hidden="true" />
          </Link>
          <div className="header-tools items-center">
            <LocaleMenu locales={site.locales} />
            <CurrencyMenu />
            <UserMenu />
          </div>
          <MobileMenu items={items} locales={site.locales} />
        </div>
      </div>
      <YardRuler />
    </header>
  );
}
