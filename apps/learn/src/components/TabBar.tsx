'use client';

import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import {
  ArrowUpRight,
  BookOpen,
  Briefcase,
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
import { hidesSidebar, hidesTabBar } from '@/components/Shell';
import { api, call } from '@/lib/client';
import { useImUnread } from '@/lib/im';
import {
  appPath,
  DEFAULT_TABS,
  PERSONA_LABEL,
  primaryPersona,
  usePersonas,
  useTabs,
} from '@/lib/learn';
import { loginHref, useAdminHref, useLogout, useMe } from '@/lib/session';
import { canManage, useScopes, workScopes } from '@/lib/teach';

const ICONS: Record<string, LucideIcon> = {
  book: BookOpen,
  team: UsersRound,
  flag: Flag,
  message: MessageCircle,
  user: UserRound,
  heart: Heart,
  file: FileText,
  dashboard: LayoutDashboard,
  compass: Compass,
};

/** 课程、课时归在首页那一格（学员的“学习”） */
const STUDY_PATHS = ['/courses', '/lessons'];

function isNavActive(pathname: string, path: string): boolean {
  if (path === '/') return pathname === '/';
  return pathname === path || pathname.startsWith(`${path}/`);
}

/**
 * 响应式导航（09 §2.3）：
 * - <1024px：手机底部五格 TabBar（前两格按主身份后台配置，后三格固定赛事·消息·我的）；
 * - ≥1024px：左侧固定导航栏（主栏目 + 常用学习入口 + 工作台直达 + 消息总未读数）。
 */
export function TabBar() {
  const pathname = usePathname();
  const { me } = useMe();
  const logout = useLogout();
  const adminUrl = useAdminHref();
  const personas = usePersonas(me);
  const primary = primaryPersona(personas.data)?.persona;
  const tabs = useTabs(me, primary).data ?? DEFAULT_TABS;
  const scopes = useScopes(me);
  const myOrgs = useQuery({
    queryKey: ['my-orgs'],
    queryFn: () => call(() => api.GET('/api/v1/me/org-memberships')),
    enabled: Boolean(me),
    staleTime: 5 * 60_000,
    retry: false,
  });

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
  if (active < 0 && STUDY_PATHS.some((p) => pathname.startsWith(p))) active = paths.indexOf('/');

  const hasTeach =
    workScopes(scopes.data ?? []).length > 0 ||
    (primary && ['TEACHER', 'COACH', 'EXPERT', 'JUDGE'].includes(primary));
  const hasManage = canManage(scopes.data ?? []);
  const hasOrg = (myOrgs.data?.length ?? 0) > 0 || primary === 'ORG_MEMBER';
  const hasStudio = Boolean(me && !me.isMinor);

  const workbenches = [
    hasTeach && { href: '/teach', label: '教师工作台', icon: GraduationCap },
    hasManage && { href: '/manage', label: '学校与乐团管理', icon: Settings2 },
    hasOrg && { href: '/org', label: '机构中心', icon: Building2 },
    hasStudio && { href: '/studio', label: '创作中心', icon: Palette },
  ].filter(Boolean) as { href: string; label: string; icon: LucideIcon }[];

  const quickLinks = [
    { href: '/courses', label: '课程目录', icon: BookOpen },
    { href: '/live', label: '直播课表', icon: Radio },
    { href: '/companion', label: 'AI 伴学', icon: MessageSquare },
    { href: '/camps', label: '学习营与挑战', icon: Tent },
    { href: '/requests', label: '需求与对接', icon: Briefcase },
    { href: '/search', label: '全站搜索', icon: Search },
  ].filter((q) => !paths.includes(q.href));

  return (
    <>
      {!hideMobile && (
        <nav
          aria-label="学堂导航"
          className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
        >
          <ul className="mx-auto grid max-w-[36rem] grid-cols-5">
            {tabs.map((tab, i) => {
              const Icon = ICONS[tab.icon] ?? BookOpen;
              const current = i === active;
              return (
                <li key={tab.key}>
                  <Link
                    href={paths[i]!}
                    aria-current={current ? 'page' : undefined}
                    className={clsx(
                      'relative flex h-14 flex-col items-center justify-center gap-0.5 text-[0.6875rem] font-semibold transition-colors',
                      current ? 'text-navy' : 'text-faint',
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className={clsx(
                        'absolute inset-x-5 top-0 h-[2px] transition-transform duration-300',
                        current ? 'scale-x-100 bg-teng' : 'scale-x-0',
                      )}
                    />
                    <span className="relative">
                      <Icon
                        aria-hidden="true"
                        className="size-[1.375rem]"
                        strokeWidth={current ? 2.2 : 1.8}
                      />
                      {tab.key === 'messages' && unread > 0 && (
                        <span className="absolute -right-2.5 -top-1.5 min-w-4 rounded-full bg-zhu px-1 text-center font-num text-[0.625rem] leading-4 text-white">
                          {unread > 99 ? '99+' : unread}
                        </span>
                      )}
                    </span>
                    {tab.label}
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

      {!hideDesktop && (
        <aside
          aria-label="学堂侧栏导航"
          className="hidden lg:fixed lg:bottom-0 lg:left-0 lg:top-16 lg:z-40 lg:flex lg:w-56 lg:flex-col lg:border-r lg:border-line lg:bg-white xl:w-60"
        >
          <div className="flex h-12 items-center justify-between border-b border-line bg-surface/40 px-4">
            <span className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className="h-3 w-3.5 bg-navy [clip-path:polygon(0_0,100%_0,75%_50%,100%_100%,0_100%)]"
              />
              <span className="title text-sm text-navy">学堂工作区</span>
            </span>
            {primary && (
              <Link
                href="/me"
                className="rounded-[2px] border border-line bg-white px-1.5 py-0.5 text-[11px] font-medium text-muted hover:border-navy hover:text-navy"
              >
                {PERSONA_LABEL[primary]}
              </Link>
            )}
          </div>

          <div className="flex-1 overflow-y-auto px-3 py-4">
            <ul className="space-y-1">
              {tabs.map((tab, i) => {
                const Icon = ICONS[tab.icon] ?? BookOpen;
                const href = paths[i]!;
                const current = i === active;
                return (
                  <li key={tab.key}>
                    <Link
                      href={href}
                      aria-current={current ? 'page' : undefined}
                      className={clsx(
                        'relative flex h-10 items-center gap-3 rounded-[3px] px-3 text-sm font-semibold transition-colors',
                        current
                          ? 'bg-surface text-navy'
                          : 'text-muted hover:bg-surface/70 hover:text-navy',
                      )}
                    >
                      {current && (
                        <span
                          aria-hidden="true"
                          className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-teng"
                        />
                      )}
                      <Icon
                        aria-hidden="true"
                        className="size-[1.125rem] shrink-0"
                        strokeWidth={current ? 2.2 : 1.8}
                      />
                      <span className="min-w-0 flex-1 truncate">{tab.label}</span>
                      {tab.key === 'messages' && unread > 0 && (
                        <span className="min-w-5 rounded-full bg-zhu px-1.5 text-center font-num text-xs leading-5 text-white">
                          {unread > 99 ? '99+' : unread}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>

            <div className="mt-5 border-t border-line pt-4">
              <p className="px-3 text-xs font-semibold text-faint">学习与探索</p>
              <ul className="mt-1.5 space-y-0.5">
                {quickLinks.map((item) => {
                  const current = isNavActive(pathname, item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={current ? 'page' : undefined}
                        className={clsx(
                          'flex h-9 items-center gap-2.5 rounded-[3px] px-3 text-sm transition-colors',
                          current
                            ? 'bg-surface font-semibold text-navy'
                            : 'text-muted hover:bg-surface/70 hover:text-navy',
                        )}
                      >
                        <item.icon aria-hidden="true" className="size-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>

            {workbenches.length > 0 && (
              <div className="mt-5 border-t border-line pt-4">
                <p className="px-3 text-xs font-semibold text-faint">工作台直达</p>
                <ul className="mt-1.5 space-y-0.5">
                  {workbenches.map((wb) => {
                    const current = isNavActive(pathname, wb.href);
                    return (
                      <li key={wb.href}>
                        <Link
                          href={wb.href}
                          aria-current={current ? 'page' : undefined}
                          className={clsx(
                            'relative flex h-9 items-center gap-2.5 rounded-[3px] px-3 text-sm transition-colors',
                            current
                              ? 'bg-surface font-semibold text-navy'
                              : 'text-muted hover:bg-surface/70 hover:text-navy',
                          )}
                        >
                          {current && (
                            <span
                              aria-hidden="true"
                              className="absolute inset-y-1.5 left-0 w-[3px] rounded-r bg-teng"
                            />
                          )}
                          <wb.icon aria-hidden="true" className="size-4 shrink-0" />
                          <span className="truncate">{wb.label}</span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </div>
            )}
          </div>

          <div className="border-t border-line p-3">
            {me ? (
              <div className="space-y-1.5">
                <Link
                  href="/me"
                  className="flex items-center gap-2.5 rounded-[3px] px-2 py-1.5 transition-colors hover:bg-surface"
                >
                  <span className="grid size-8 shrink-0 place-items-center overflow-hidden rounded-full bg-surface text-xs font-bold text-navy ring-1 ring-navy/30">
                    {me.avatar ? (
                      // eslint-disable-next-line @next/next/no-img-element -- 头像来自 CDN
                      <img src={me.avatar.url} alt="" className="size-full object-cover" />
                    ) : (
                      [...me.nickname][0]
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-semibold text-ink">
                      {me.nickname}
                    </span>
                    {primary && (
                      <span className="block truncate text-xs text-muted">
                        {PERSONA_LABEL[primary]}
                      </span>
                    )}
                  </span>
                </Link>
                <div className="grid grid-cols-2 gap-1.5">
                  <a
                    href={adminUrl}
                    className="flex items-center justify-center gap-1 rounded-[3px] border border-line px-2 py-1.5 text-xs font-medium text-muted transition-colors hover:border-navy hover:text-navy"
                  >
                    <span>管理后台</span>
                    <ArrowUpRight aria-hidden="true" className="size-3" />
                  </a>
                  <button
                    type="button"
                    onClick={() => void logout()}
                    className="rounded-[3px] border border-line px-2 py-1.5 text-xs font-medium text-zhu transition-colors hover:border-zhu/40 hover:bg-zhu-soft/40"
                  >
                    退出登录
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <a href={loginHref(pathname)} className="btn btn-flag btn-sm w-full">
                  登录学堂
                </a>
                <a
                  href={adminUrl}
                  className="flex items-center justify-between rounded-[3px] px-2 py-1.5 text-xs font-medium text-muted transition-colors hover:bg-surface hover:text-navy"
                >
                  <span>进入管理后台</span>
                  <ArrowUpRight aria-hidden="true" className="size-3.5" />
                </a>
              </div>
            )}
          </div>
        </aside>
      )}
    </>
  );
}
