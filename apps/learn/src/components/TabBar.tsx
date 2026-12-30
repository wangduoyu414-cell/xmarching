'use client';

import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import {
  BookOpen,
  ChevronRight,
  LibraryBig,
  Building2,
  Compass,
  FileText,
  Flag,
  GraduationCap,
  Heart,
  LayoutDashboard,
  MessageCircle,
  MessageSquare,
  Palette,
  Radio,
  Search,
  Settings2,
  Tent,
  UserRound,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { FieldDiagram } from '@/components/FieldDiagram';
import { hidesSidebar, hidesTabBar } from '@/components/Shell';
import { api, call } from '@/lib/client';
import { isAvailable, useFeatures } from '@/lib/features';
import { useImUnread } from '@/lib/im';
import { appPath, PERSONA_LABEL, primaryPersona, usePersonas, useTabs } from '@/lib/learn';
import { useMe } from '@/lib/session';
import { academyTabs, useProfessionalAccess } from '@/lib/academy-navigation';

const ICONS: Record<string, LucideIcon> = {
  book: BookOpen,
  tent: Tent,
  search: Search,
  team: UsersRound,
  flag: Flag,
  message: MessageCircle,
  user: UserRound,
  heart: Heart,
  file: FileText,
  dashboard: LayoutDashboard,
  compass: Compass,
};

/** 手机端课程、课时归在首页那一格（学员的“学习”） */
const STUDY_PATHS = ['/courses', '/lessons'];

function isNavActive(pathname: string, path: string): boolean {
  if (path === '/') return pathname === '/';
  return pathname === path || pathname.startsWith(`${path}/`);
}

/**
 * 响应式导航（09 §2.3）：
 * - <1024px：游客底栏提供浏览入口，会员按后台配置显示栏目；
 * - ≥1024px：游客使用横向导航，会员左侧显示学习和已获授权的专业入口。
 */
export function TabBar() {
  const pathname = usePathname();
  const { me } = useMe();
  const personas = usePersonas(me);
  const primary = primaryPersona(personas.data)?.persona;
  const access = useProfessionalAccess(me);
  const configured = useTabs(me, primary);
  const tabs = academyTabs(!!me, primary ? configured.data : undefined, access);
  // 功能没开放或外部服务没接通时隐藏对应入口（E2-F）；没返回先当作可用，服务端仍会拦
  const features = useFeatures();
  const featureOn = (key: string) => isAvailable(features.data, key);
  const hideMobile = hidesTabBar(pathname);
  const hideDesktop = hidesSidebar(pathname);
  const pollUnread = Boolean(me) && (!hideMobile || !hideDesktop);

  const chat = useImUnread(pollUnread ? me : null);
  const notices = useQuery({
    queryKey: ['unread'],
    queryFn: () => call(() => api.GET('/api/v1/me/notifications/unread-count')),
    enabled: pollUnread,
    refetchInterval: 60_000,
    retry: false,
  });
  const unread = (chat.data?.total ?? 0) + (notices.data?.count ?? 0);

  const paths = tabs.map((tab) => appPath(tab.path));
  let active = paths.findIndex((path) => isNavActive(pathname, path));
  if (pathname.startsWith('/lessons/') && paths.includes('/courses'))
    active = paths.indexOf('/courses');
  if (active < 0 && STUDY_PATHS.some((p) => pathname.startsWith(p))) active = paths.indexOf('/');

  const workbenches = [
    access.teach && { href: '/teach', label: '教师工作台', icon: GraduationCap },
    access.manage && { href: '/manage', label: '学校与乐团管理', icon: Settings2 },
    access.org && { href: '/org', label: '机构中心', icon: Building2 },
    access.studio && { href: '/studio', label: '创作中心', icon: Palette },
  ].filter(Boolean) as { href: string; label: string; icon: LucideIcon }[];

  const quickLinks = !me
    ? []
    : [
        { href: '/courses', label: '课程目录', icon: LibraryBig, feature: 'learning' },
        { href: '/live', label: '直播课表', icon: Radio, feature: 'live' },
        { href: '/companion', label: 'AI 伴学', icon: MessageSquare, feature: 'companion' },
        { href: '/camps', label: '学习营与挑战', icon: Tent, feature: null },
        { href: '/search', label: '全站搜索', icon: Search, feature: null },
      ]
        .filter((q) => !paths.includes(q.href))
        .filter((q) => !q.feature || featureOn(q.feature));

  // 桌面侧栏三个分组共用一个选中项。已配置为主栏目的工作台不再重复列出。
  const desktopWorkbenches = workbenches.filter((item) => !paths.includes(item.href));
  const desktopRoute = isNavActive(pathname, '/lessons') ? '/courses' : pathname;
  const desktopPath =
    [
      ...paths,
      ...quickLinks.map((item) => item.href),
      ...desktopWorkbenches.map((item) => item.href),
    ]
      .filter((path) => isNavActive(desktopRoute, path))
      .sort((a, b) => b.length - a.length)[0] ?? paths[active];
  const desktopTab = paths.indexOf(desktopPath);

  return (
    <>
      {!hideMobile && (
        <nav
          aria-label="学堂导航"
          className="academy-bottom fixed inset-x-0 bottom-0 z-40 bg-night pb-[env(safe-area-inset-bottom)] shadow-[0_-3px_15px_rgb(12_36_61/10%)] lg:hidden"
        >
          <ul className="mx-auto grid max-w-[36rem] grid-flow-col auto-cols-fr">
            {tabs.map((tab, i) => {
              const Icon = ICONS[tab.icon] ?? BookOpen;
              const current = i === active;
              return (
                <li key={tab.key}>
                  <Link
                    href={paths[i]!}
                    aria-current={current ? 'page' : undefined}
                    className={clsx(
                      'group relative flex h-[3.75rem] flex-col items-center justify-center gap-0.5 text-xs font-semibold transition-colors focus-visible:outline-teng focus-visible:-outline-offset-4',
                      current ? 'text-teng' : 'text-white/80 active:bg-white/10',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={clsx(
                        'absolute inset-x-[24%] top-0 h-[3px] bg-teng transition-transform duration-150 ease-out',
                        current ? 'scale-x-100' : 'scale-x-0',
                      )}
                    />
                    <span className="relative motion-safe:transition-transform motion-safe:group-active:scale-95">
                      <Icon
                        aria-hidden="true"
                        className="size-[1.375rem]"
                        strokeWidth={current ? 2.2 : 1.8}
                      />
                      {tab.key === 'messages' && unread > 0 && (
                        <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-zhu-text px-1 text-center font-num text-[0.6875rem] leading-4 text-white">
                          {unread > 99 ? '99+' : unread}
                        </span>
                      )}
                    </span>
                    <span className="max-w-full px-0.5 text-center leading-tight [overflow-wrap:anywhere]">
                      {tab.label}
                    </span>
                    {tab.key === 'messages' && unread > 0 && (
                      <span className="sr-only">，{unread} 条未读</span>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
        </nav>
      )}

      {!me && !hideDesktop && (
        <nav aria-label="学堂栏目" className="hidden border-b border-line bg-white lg:block">
          <ul className="mx-auto flex max-w-6xl items-center gap-8 px-8 xl:px-10">
            {tabs.map((tab, i) => (
              <li key={tab.key}>
                <Link
                  href={paths[i]!}
                  aria-current={i === active ? 'page' : undefined}
                  className="inline-flex min-h-12 items-center border-b-2 border-transparent text-sm font-medium text-muted hover:text-navy aria-[current=page]:border-teng-deep aria-[current=page]:font-semibold aria-[current=page]:text-navy"
                >
                  {tab.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
      {me && !hideDesktop && (
        <aside
          aria-label="学堂侧栏导航"
          className="academy-sidebar hidden bg-night text-white lg:fixed lg:inset-y-0 lg:left-0 lg:top-16 lg:z-40 lg:flex lg:w-56 lg:flex-col xl:w-60"
        >
          <div className="flex h-16 shrink-0 items-center justify-between gap-2 border-b border-white/15 px-5">
            <Link
              href="/"
              className="section-flag title h-11 text-[1.0625rem] tracking-wide focus-visible:outline-teng"
            >
              我的学堂
            </Link>
            {primary && (
              <Link
                href="/me"
                className="inline-flex h-11 min-w-0 items-center gap-1 text-xs font-medium text-teng hover:underline focus-visible:outline-teng"
              >
                <span className="truncate">{PERSONA_LABEL[primary]}</span>
                <ChevronRight aria-hidden="true" className="size-3" />
              </Link>
            )}
          </div>

          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto [scrollbar-color:rgb(255_255_255/25%)_transparent] [scrollbar-width:thin]">
            <nav className="px-3 py-5" aria-label="学堂栏目">
              {tabs.length > 0 && (
                <ul className="space-y-1">
                  {tabs.map((tab, i) => {
                    const Icon = ICONS[tab.icon] ?? BookOpen;
                    return (
                      <li key={tab.key}>
                        <Link
                          href={paths[i]!}
                          aria-current={i === desktopTab ? 'page' : undefined}
                          className="academy-side-link min-h-11 text-[0.9375rem] font-semibold"
                        >
                          <Icon aria-hidden="true" className="size-[1.125rem] shrink-0" />
                          <span className="min-w-0 flex-1 truncate">{tab.label}</span>
                          {tab.key === 'messages' && unread > 0 && (
                            <span className="min-w-5 rounded-full bg-zhu-text px-1.5 text-center font-num text-xs leading-5 text-white">
                              {unread > 99 ? '99+' : unread}
                            </span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
              {[
                { label: '学习与探索', links: quickLinks },
                { label: '专业工具', links: desktopWorkbenches },
              ].map(
                ({ label, links }) =>
                  links.length > 0 && (
                    <div key={label} className="mt-5 first:mt-0">
                      <p className="flex items-center gap-3 px-3 text-caption font-semibold tracking-[0.08em] text-white/80">
                        {label}
                        <span aria-hidden="true" className="h-px flex-1 bg-white/20" />
                      </p>
                      <ul className="mt-2 space-y-0.5">
                        {links.map(({ href, label, icon: Icon }) => (
                          <li key={href}>
                            <Link
                              href={href}
                              aria-current={desktopPath === href ? 'page' : undefined}
                              className="academy-side-link min-h-10 text-sm"
                            >
                              <Icon aria-hidden="true" className="size-[1.125rem] shrink-0" />
                              <span className="truncate">{label}</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ),
              )}
            </nav>
            <FieldDiagram className="pointer-events-none mt-auto w-full shrink-0 opacity-75" />
          </div>
        </aside>
      )}
    </>
  );
}
