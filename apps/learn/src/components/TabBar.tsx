'use client';

import { useQuery } from '@tanstack/react-query';
import { clsx } from 'clsx';
import {
  BookOpen,
  Compass,
  FileText,
  Flag,
  Heart,
  LayoutDashboard,
  MessageCircle,
  UserRound,
  UsersRound,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { hidesTabBar } from '@/components/Shell';
import { api, call } from '@/lib/client';
import { useImUnread } from '@/lib/im';
import { appPath, DEFAULT_TABS, primaryPersona, usePersonas, useTabs } from '@/lib/learn';
import { useMe } from '@/lib/session';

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

/**
 * 底栏五格（09 §2.3）：前两格按主身份由后台配置，后三格固定为赛事 · 消息 · 我的。
 * 当前格上方一道藤黄细线（制服滚边），其余格是灰蓝。
 */
export function TabBar() {
  const pathname = usePathname();
  const { me } = useMe();
  const personas = usePersonas(me);
  const tabs = useTabs(me, primaryPersona(personas.data)?.persona).data ?? DEFAULT_TABS;
  // 全屏页（会话、课时、开始页）不显示底栏，也不轮询未读
  const hidden = hidesTabBar(pathname);
  const chat = useImUnread(hidden ? null : me);
  const notices = useQuery({
    queryKey: ['unread'],
    queryFn: () => call(() => api.GET('/api/v1/me/notifications/unread-count')),
    enabled: Boolean(me) && !hidden,
    refetchInterval: 60_000,
    retry: false,
  });
  const unread = (chat.data?.total ?? 0) + (notices.data?.count ?? 0);
  if (hidden) return null;

  const paths = tabs.map((tab) => appPath(tab.path));
  let active = paths.findIndex((path) =>
    path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(path + '/'),
  );
  if (active < 0 && STUDY_PATHS.some((p) => pathname.startsWith(p))) active = paths.indexOf('/');

  return (
    <nav
      aria-label="学堂导航"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur"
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
  );
}
