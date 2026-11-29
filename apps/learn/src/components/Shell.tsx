'use client';

import { clsx } from 'clsx';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

/** 工作台（09 §2.1：电脑优先，手机也能处理） */
export const WORKBENCH = ['/teach', '/manage', '/org', '/studio'];

export function isWorkbench(pathname: string): boolean {
  return WORKBENCH.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** 页面容器：工作台在大屏上放宽，其余页面按手机宽度居中；底部给底栏留位置 */
export function Shell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  return (
    <div
      className={clsx(
        'mx-auto min-h-dvh pb-[calc(4.5rem+env(safe-area-inset-bottom))]',
        isWorkbench(pathname) ? 'max-w-6xl' : 'max-w-[36rem]',
      )}
    >
      {children}
    </div>
  );
}
