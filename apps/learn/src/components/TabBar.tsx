'use client';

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
/** 播放器和首次进入流程要整屏，不显示底栏 */
const HIDDEN = ['/lessons/', '/start'];

/**
 * 底栏五格（09 §2.3）：前两格按主身份由后台配置，后三格固定为赛事 · 消息 · 我的。
 * 当前格上方一道藤黄细线（制服滚边），其余格是灰蓝。
 */
export function TabBar() {
  const pathname = usePathname();
  const { me } = useMe();
  const personas = usePersonas(me);
  const tabs = useTabs(me, primaryPersona(personas.data)?.persona).data ?? DEFAULT_TABS;
  if (HIDDEN.some((prefix) => pathname.startsWith(prefix))) return null;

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
                <Icon
                  aria-hidden="true"
                  className="size-[1.375rem]"
                  strokeWidth={current ? 2.2 : 1.8}
                />
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
