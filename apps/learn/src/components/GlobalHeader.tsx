'use client';

import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import {
  Bell,
  ChevronDown,
  LogOut,
  Search,
  Settings,
  ShieldCheck,
  User,
  UserRound,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { api, call } from '@/lib/client';
import {
  canSeeAdminEntry,
  loginHref,
  siteHref,
  useAdminHref,
  useLogout,
  useMe,
  useSiteLocale,
} from '@/lib/session';

const SITE_NAV = [
  { path: '/', label: '首页', active: false },
  { path: '/season', label: '赛事', active: false },
  { path: '/learn', label: '学堂', active: true },
  { path: '/community', label: '社区', active: false },
  { path: '/experts', label: '名人堂', active: false },
  { path: '/shop', label: '文创', active: false },
  { path: '/about', label: '关于我们', active: false },
] as const;

/**
 * 桌面端全局统一顶栏（≥1024px）：
 * 与官网 SiteHeader 保持 1:1 日场视觉与主导航结构，使“学堂”成为官网自然延伸的工作区，
 * 而不是脱离主站的孤立应用；同时提供统一的登录、个人中心与退出出口。
 */
export function GlobalHeader() {
  const pathname = usePathname();
  const { me } = useMe();
  const logout = useLogout();
  const [menuOpen, setMenuOpen] = useState(false);
  const adminUrl = useAdminHref();
  const siteLocale = useSiteLocale();
  const showAdmin = canSeeAdminEntry(me);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onPointer = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const unread = useQuery({
    queryKey: ['unread'],
    queryFn: () => call(() => api.GET('/api/v1/me/notifications/unread-count')),
    enabled: Boolean(me),
    staleTime: 60_000,
    retry: false,
  });
  const noticeCount = unread.data?.count ?? 0;

  return (
    <header className="hidden lg:fixed lg:inset-x-0 lg:top-0 lg:z-50 lg:block lg:border-b lg:border-line lg:bg-paper/95 lg:backdrop-blur lg:supports-[backdrop-filter]:bg-paper/85">
      <div className="mx-auto flex h-16 max-w-[75rem] items-center justify-between gap-4 px-5 sm:px-6 lg:px-8">
        <a
          href={siteHref('/', siteLocale)}
          aria-label="XMarching 国际行进艺术联盟"
          className="shrink-0"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- 同一域名下共用官网静态字标 */}
          <img
            src="/brand/logo.png"
            alt="XMarching"
            width={720}
            height={247}
            className="block h-7 w-auto xl:h-8"
          />
        </a>

        <div className="flex h-full items-center gap-1 xl:gap-2">
          <nav aria-label="全站主导航" className="h-full">
            <ul className="flex h-full items-center gap-0.5 xl:gap-1.5">
              {SITE_NAV.map((item) => (
                <li key={item.label} className="h-full">
                  {item.active ? (
                    <Link
                      href="/"
                      aria-current="page"
                      className="group relative flex h-full items-center whitespace-nowrap px-2.5 text-[15px] font-semibold text-navy xl:px-3"
                    >
                      {item.label}
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0.5 left-1/2 -ml-[9px] h-[9px] w-[18px] bg-zhu [clip-path:polygon(0_0,100%_50%,0_100%)]"
                      />
                    </Link>
                  ) : (
                    <a
                      href={siteHref(item.path, siteLocale)}
                      className="group relative flex h-full items-center whitespace-nowrap px-2.5 text-[15px] font-medium text-ink transition-colors hover:text-navy xl:px-3"
                    >
                      {item.label}
                      <span
                        aria-hidden="true"
                        className="absolute bottom-0.5 left-1/2 -ml-[9px] h-[9px] w-[18px] bg-zhu opacity-0 transition-opacity [clip-path:polygon(0_0,100%_50%,0_100%)] group-hover:opacity-50"
                      />
                    </a>
                  )}
                </li>
              ))}
            </ul>
          </nav>

          <span className="mx-1 h-5 w-px bg-line" aria-hidden="true" />

          <Link
            href="/search"
            aria-label="搜索课程、问答和乐团"
            className="rounded p-2 text-ink transition-colors hover:bg-surface hover:text-navy"
          >
            <Search aria-hidden="true" className="size-5" />
          </Link>

          {me && (
            <Link
              href="/messages?tab=notices"
              aria-label={noticeCount ? `通知，${noticeCount} 条未读` : '通知'}
              className="relative rounded p-2 text-ink transition-colors hover:bg-surface hover:text-navy"
            >
              <Bell aria-hidden="true" className="size-5" />
              {noticeCount > 0 && (
                <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-zhu px-1 font-num text-[0.625rem] leading-4 text-white">
                  {noticeCount > 99 ? '99+' : noticeCount}
                </span>
              )}
            </Link>
          )}

          {me ? (
            <div ref={menuRef} className="relative ml-1">
              <button
                type="button"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                onClick={() => setMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-[3px] py-1 pl-1 pr-2 text-sm text-ink transition-colors hover:bg-surface"
              >
                <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-navy text-xs font-semibold text-white">
                  {me.avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element -- 头像来自 CDN
                    <img src={me.avatar.url} alt="" className="size-full object-cover" />
                  ) : (
                    ([...me.nickname][0]?.toUpperCase() ?? <UserRound className="size-4" />)
                  )}
                </span>
                <span className="max-w-28 truncate font-medium">{me.nickname}</span>
                <ChevronDown
                  aria-hidden="true"
                  className={clsx(
                    'size-3.5 text-muted transition-transform',
                    menuOpen && 'rotate-180',
                  )}
                />
              </button>

              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-full mt-2 min-w-52 rounded-[4px] border border-line bg-white p-1 shadow-[0_8px_24px_rgb(26_58_92/12%)]"
                >
                  <p className="truncate px-3 py-2 text-xs font-medium text-muted">{me.nickname}</p>
                  <Link
                    role="menuitem"
                    href="/me"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-[3px] px-3 py-2 text-sm text-ink hover:bg-surface"
                  >
                    <User aria-hidden="true" className="size-4 text-muted" />
                    学堂个人中心
                  </Link>
                  <a
                    role="menuitem"
                    href={siteHref('/me', siteLocale)}
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-[3px] px-3 py-2 text-sm text-ink hover:bg-surface"
                  >
                    <UserRound aria-hidden="true" className="size-4 text-muted" />
                    官网我的（订单 · 报名）
                  </a>
                  <a
                    role="menuitem"
                    href={siteHref('/me/security', siteLocale)}
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2.5 rounded-[3px] px-3 py-2 text-sm text-ink hover:bg-surface"
                  >
                    <ShieldCheck aria-hidden="true" className="size-4 text-muted" />
                    账号与安全
                  </a>
                  {showAdmin && (
                    <a
                      role="menuitem"
                      href={adminUrl}
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-[3px] px-3 py-2 text-sm text-ink hover:bg-surface"
                    >
                      <Settings aria-hidden="true" className="size-4 text-muted" />
                      管理后台
                    </a>
                  )}
                  <div className="my-1 h-px bg-line" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      void logout();
                    }}
                    className="flex w-full items-center gap-2.5 rounded-[3px] px-3 py-2 text-left text-sm text-zhu hover:bg-surface"
                  >
                    <LogOut aria-hidden="true" className="size-4" />
                    退出登录
                  </button>
                </div>
              )}
            </div>
          ) : (
            <a
              href={loginHref(pathname, siteLocale)}
              className="ml-2 whitespace-nowrap rounded-[3px] border border-navy px-3.5 py-1.5 text-sm font-medium text-navy transition-colors hover:bg-navy hover:text-white"
            >
              登录
            </a>
          )}
        </div>
      </div>
      {/* 日场码线底沿 */}
      <div
        aria-hidden="true"
        className="h-[2px] w-full bg-[linear-gradient(90deg,var(--color-navy)_0%,var(--color-navy)_28%,var(--color-teng)_28%,var(--color-teng)_34%,transparent_34%)] opacity-80"
      />
    </header>
  );
}
