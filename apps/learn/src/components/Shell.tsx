'use client';

import { clsx } from 'clsx';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

/** 工作台（09 §2.1：电脑优先，手机也能处理） */
export const WORKBENCH = ['/teach', '/manage', '/org', '/studio'];

export function isWorkbench(pathname: string): boolean {
  return WORKBENCH.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** 播放器、直播间、首次进入流程和聊天会话要整屏，不显示底栏 */
const FULL_SCREEN = ['/lessons/', '/live/', '/start', '/messages/c/', '/messages/p/', '/search'];

export function hidesTabBar(pathname: string): boolean {
  return FULL_SCREEN.some((prefix) => pathname.startsWith(prefix));
}

/** 页面容器：工作台在大屏上放宽，其余页面按手机宽度居中；底部给底栏留位置 */
export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div
      className={clsx(
        'mx-auto min-h-dvh',
        !hidesTabBar(pathname) && 'pb-[calc(4.5rem+env(safe-area-inset-bottom))]',
        isWorkbench(pathname) ? 'max-w-6xl' : 'max-w-[36rem]',
      )}
    >
      {children}
    </div>
  );
}
