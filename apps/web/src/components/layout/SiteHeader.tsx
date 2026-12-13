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
 * 顶部：字标 · 首页 赛事 学堂 社区 名人堂 文创 关于我们 · 搜索 语言 币种 进入学堂 登录。
 * 手机上右边是“进入学堂”小按钮和菜单。
 * “学堂”到学堂介绍页，“社区”到社区首页（赛季回顾从社区首页进入）；“教育”在页脚。下沿是随滚动前进的码线刻度尺。
 */
export function SiteHeader({ site }: { site: SiteView }) {
  const t = useTranslations('nav');
  const items: NavItem[] = [
    { href: '/', label: t('home') },
    { href: '/season', label: t('events') },
    { href: '/learning', label: t('aboutAcademy') },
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
        <div className="flex h-full items-center gap-1 xl:gap-2">
          <NavLinks items={items} label={t('main')} />
          <span className="header-divider mx-1 h-5 w-px bg-line" aria-hidden="true" />
          <HeaderSocial />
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
            {t('enterAcademy')}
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
