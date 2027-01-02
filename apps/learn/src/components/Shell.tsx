'use client';

import { clsx } from 'clsx';
import { usePathname } from 'next/navigation';
import { type ReactNode, useSyncExternalStore } from 'react';
import { useMe } from '@/lib/session';

const desktop = '(min-width: 64rem)';
function subscribeDesktop(change: () => void) {
  const media = window.matchMedia(desktop);
  media.addEventListener('change', change);
  return () => media.removeEventListener('change', change);
}

function ClassroomDesktop({ children }: { children: ReactNode }) {
  const wide = useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(desktop).matches,
    () => false,
  );
  const { loading } = useMe();
  return wide && !loading ? children : null;
}

export function AcademyNavigation({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return pathname.startsWith('/live/') ? <ClassroomDesktop>{children}</ClassroomDesktop> : children;
}

/** 工作台（09 §2.1：电脑优先，手机也能处理） */
export const WORKBENCH = ['/teach', '/manage', '/org', '/studio'];

export function isWorkbench(pathname: string): boolean {
  return WORKBENCH.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** 电脑端需要宽版（双栏 / 表格 / 分栏）的页面 */
const WIDE_DESKTOP = [
  '/me/drive',
  '/teach',
  '/manage',
  '/org',
  '/studio',
  '/messages',
  '/community',
  '/lessons/',
  '/courses',
  '/live',
  '/companion',
  '/clinics/',
  '/requests',
  '/deals/',
  '/events',
  '/market',
  '/opportunities',
  '/camps',
  '/teams',
];

function isWideDesktop(pathname: string): boolean {
  return (
    pathname === '/' ||
    WIDE_DESKTOP.some((p) =>
      p.endsWith('/') ? pathname.startsWith(p) : pathname === p || pathname.startsWith(`${p}/`),
    )
  );
}

/** 手机端全屏页（播放器、直播间、首次进入流程、聊天详情、搜索）隐藏底部 TabBar */
const FULL_SCREEN = ['/lessons/', '/live/', '/start', '/messages/c/', '/messages/p/', '/search'];

export function hidesTabBar(pathname: string): boolean {
  return FULL_SCREEN.some((prefix) => pathname.startsWith(prefix));
}

/** 桌面端隐藏左侧固定栏的页面（仅首次进入引导） */
export function hidesSidebar(pathname: string): boolean {
  return pathname.startsWith('/start');
}

/**
 * 响应式页面容器：
 * - <1024px：保持手机优先单列（工作台放宽），底部给 TabBar 留出安全区；
 * - ≥1024px：左侧给固定导航栏留出空间（w-56 / xl:w-60），释放桌面宽度支持双栏与表格。
 */
export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { me } = useMe();
  const noSidebar = !me || hidesSidebar(pathname);
  const wide = isWideDesktop(pathname);

  return (
    <div
      className={clsx(
        'min-h-dvh w-full',
        !hidesTabBar(pathname) && 'pb-[calc(4.5rem+env(safe-area-inset-bottom))] lg:pb-0',
        !noSidebar && 'lg:pl-56 xl:pl-60',
      )}
    >
      <div
        className={clsx(
          'mx-auto min-h-dvh w-full min-w-0 lg:min-h-[calc(100dvh-4rem)]',
          pathname.startsWith('/lessons/') && 'lesson-frame',
          isWorkbench(pathname) || pathname === '/me/drive' ? 'max-w-6xl' : 'max-w-[36rem]',
          wide ? 'lg:max-w-6xl' : 'lg:max-w-3xl',
          !hidesSidebar(pathname) && 'lg:px-4 xl:px-6',
        )}
      >
        {children}
      </div>
    </div>
  );
}
