'use client';

import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Bell, ChevronDown, LogOut, Search, ShieldCheck, User, UserRound } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { api, call } from '@/lib/client';
import {
  loginHref,
  loginReturnPath,
  siteHref,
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
 * 保留官网的字标、主导航与登录出口，左侧与学堂固定导航对齐。
 * 字标这一格和左侧栏同宽、同样左边距，竖着对齐；页头连底沿正好 4rem，和侧栏、正文的预留一致（B12）。
 */
export function GlobalHeader() {
  const { me } = useMe();
  const logout = useLogout();
  const [menuOpen, setMenuOpen] = useState(false);
  const siteLocale = useSiteLocale();
  const menuRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const openAt = useRef<'first' | 'last'>('first');
  const menuItems = () =>
    Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [],
    );

  useEffect(() => {
    if (!menuOpen) return;
    menuItems()
      .at(openAt.current === 'first' ? 0 : -1)
      ?.focus({ preventScroll: true });
    const closeOutside = (event: PointerEvent | FocusEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setMenuOpen(false);
      triggerRef.current?.focus({ preventScroll: true });
    };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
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
    <header className="hidden lg:fixed lg:inset-x-0 lg:top-0 lg:z-50 lg:block lg:h-16 lg:border-b lg:border-line lg:bg-white/95 lg:backdrop-blur">
      <div className="flex h-full items-center justify-between gap-4 pr-4 xl:pr-6">
        <a
          href={siteHref('/', siteLocale)}
          aria-label="XMarching 国际行进艺术联盟"
          className="flex h-full w-56 shrink-0 items-center px-6 xl:w-60"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- 同一域名下共用官网静态字标 */}
          <img
            src="/brand/logo.png"
            alt="XMarching"
            width={720}
            height={247}
            className="block h-8 w-auto xl:h-9"
          />
        </a>

        <div className="flex h-full min-w-0 flex-1 items-center justify-end gap-1 xl:gap-2">
          <nav aria-label="全站主导航" className="mr-auto h-full xl:ml-6">
            <ul className="flex h-full items-center gap-0.5 xl:gap-3">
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
                        className="absolute inset-x-2 bottom-0 h-[3px] bg-zhu"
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
                        className="absolute inset-x-2 bottom-0 h-[3px] origin-left scale-x-0 bg-teng transition-transform duration-200 ease-march group-hover:scale-x-100 group-focus-visible:scale-x-100"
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
                <span className="absolute right-1 top-1 grid min-w-4 place-items-center rounded-full bg-zhu-text px-1 font-num text-[0.6875rem] leading-4 text-white">
                  {noticeCount > 99 ? '99+' : noticeCount}
                </span>
              )}
            </Link>
          )}

          {me ? (
            <div ref={menuRef} className="relative ml-1">
              <button
                ref={triggerRef}
                type="button"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                aria-controls={menuOpen ? 'learn-user-menu' : undefined}
                aria-label={`账号菜单 · ${me.nickname}`}
                onClick={() => {
                  openAt.current = 'first';
                  setMenuOpen((v) => !v);
                }}
                onKeyDown={(event) => {
                  if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
                  event.preventDefault();
                  openAt.current = event.key === 'ArrowUp' ? 'last' : 'first';
                  setMenuOpen(true);
                }}
                className="flex min-h-11 items-center gap-2 rounded-[3px] py-1 pl-1 pr-2 text-sm text-ink transition-colors hover:bg-surface"
              >
                <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-navy text-xs font-semibold text-white">
                  {me.avatar ? (
                    // eslint-disable-next-line @next/next/no-img-element -- 头像来自 CDN
                    <img src={me.avatar.url} alt="" className="size-full object-cover" />
                  ) : (
                    ([...me.nickname][0]?.toUpperCase() ?? <UserRound className="size-4" />)
                  )}
                </span>
                <span className="max-w-16 truncate font-medium xl:max-w-28">{me.nickname}</span>
                <ChevronDown
                  aria-hidden="true"
                  className={clsx(
                    'size-3.5 text-muted motion-safe:transition-transform motion-safe:duration-150',
                    menuOpen && 'rotate-180',
                  )}
                />
              </button>

              {menuOpen && (
                <div
                  id="learn-user-menu"
                  role="menu"
                  aria-label="账号菜单"
                  onKeyDown={(event) => {
                    const items = menuItems();
                    const index = items.indexOf(document.activeElement as HTMLElement);
                    const last = items.length - 1;
                    if (index < 0) return;
                    const target = {
                      ArrowDown: index === last ? 0 : index + 1,
                      ArrowUp: index === 0 ? last : index - 1,
                      Home: 0,
                      End: last,
                    };
                    if (!Object.hasOwn(target, event.key)) return;
                    event.preventDefault();
                    items[target[event.key as keyof typeof target]]?.focus();
                  }}
                  className="academy-reveal absolute right-0 top-full mt-2 max-h-[calc(100dvh-5rem)] w-60 overflow-y-auto overscroll-contain rounded-card border border-line border-t-2 border-t-teng bg-white p-1 shadow-lift"
                >
                  <p className="truncate px-3 py-2 text-xs font-medium text-muted">{me.nickname}</p>
                  <Link
                    role="menuitem"
                    href="/me"
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-11 items-center gap-2.5 rounded-[3px] px-3 py-2 text-sm text-ink hover:bg-surface"
                  >
                    <User aria-hidden="true" className="size-4 text-muted" />
                    学堂个人中心
                  </Link>
                  <a
                    role="menuitem"
                    href={siteHref('/me', siteLocale)}
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-11 items-center gap-2.5 rounded-[3px] px-3 py-2 text-sm text-ink hover:bg-surface"
                  >
                    <UserRound aria-hidden="true" className="size-4 text-muted" />
                    官网订单与报名
                  </a>
                  <a
                    role="menuitem"
                    href={siteHref('/me/security', siteLocale)}
                    onClick={() => setMenuOpen(false)}
                    className="flex min-h-11 items-center gap-2.5 rounded-[3px] px-3 py-2 text-sm text-ink hover:bg-surface"
                  >
                    <ShieldCheck aria-hidden="true" className="size-4 text-muted" />
                    账号与安全
                  </a>
                  <div className="my-1 h-px bg-line" />
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setMenuOpen(false);
                      void logout();
                    }}
                    className="flex min-h-11 w-full items-center gap-2.5 rounded-[3px] px-3 py-2 text-left text-sm text-zhu-text hover:bg-surface"
                  >
                    <LogOut aria-hidden="true" className="size-4" />
                    退出登录
                  </button>
                </div>
              )}
            </div>
          ) : (
            <Suspense fallback={<span className="ml-2 text-sm text-muted">登录</span>}>
              <HeaderLogin locale={siteLocale} />
            </Suspense>
          )}
        </div>
      </div>
      {/* 日场码线底沿：藏青段和左侧栏同宽，藤黄段接在后面；压在底边框上，不占高度 */}
      <div
        aria-hidden="true"
        className="absolute -bottom-px left-0 h-[3px] w-[17rem] bg-[linear-gradient(90deg,var(--color-navy)_calc(100%_-_3rem),var(--color-teng)_calc(100%_-_3rem))] xl:w-[18rem]"
      />
    </header>
  );
}

function HeaderLogin({ locale }: { locale: string }) {
  const path = loginReturnPath(usePathname(), useSearchParams());
  return (
    <a href={loginHref(path, locale)} className="btn btn-navy btn-sm ml-2 whitespace-nowrap">
      登录
    </a>
  );
}
