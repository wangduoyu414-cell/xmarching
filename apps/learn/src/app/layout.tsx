import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { GlobalHeader } from '@/components/GlobalHeader';
import { Shell } from '@/components/Shell';
import { TabBar } from '@/components/TabBar';
import { Providers } from './providers';
// 字体自托管：题名用思源黑体粗，数字用 Barlow；正文用系统字体。CJK 字体按 unicode-range 分片。
import '@fontsource/noto-sans-sc/700.css';
import '@fontsource/barlow/600.css';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'XMarching 学堂', template: '%s · XMarching 学堂' },
  description: '行进乐团的课程、练习和乐团生活。',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#ffffff',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="min-h-dvh bg-paper font-sans text-ink">
        <Providers>
          <GlobalHeader />
          <Shell>{children}</Shell>
          <TabBar />
        </Providers>
      </body>
    </html>
  );
}
