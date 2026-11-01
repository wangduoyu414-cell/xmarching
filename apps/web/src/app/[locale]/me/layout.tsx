import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { MeShell } from '@/components/account/MeShell';

// 个人页面不让搜索引擎收录
export const metadata: Metadata = { robots: { index: false, follow: false } };

export default function MeLayout({ children }: { children: ReactNode }) {
  return <MeShell>{children}</MeShell>;
}
