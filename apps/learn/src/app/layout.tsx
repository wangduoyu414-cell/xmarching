import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { GlobalHeader } from '@/components/GlobalHeader';
import { AcademyNavigation, Shell } from '@/components/Shell';
import { TabBar } from '@/components/TabBar';
import { Providers } from './providers';
// 自托管思源黑体正文与题名，按 unicode-range 分片。拍数、时间等读数用 Barlow。
import '@fontsource/noto-sans-sc/400.css';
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
  themeColor: 'white',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="zh-CN">
      <body className="min-h-dvh bg-paper font-sans text-ink">
        <Providers>
          <AcademyNavigation>
            <GlobalHeader />
          </AcademyNavigation>
          <div className="lg:pt-16">
            <AcademyNavigation>
              <TabBar />
            </AcademyNavigation>
            <Shell>{children}</Shell>
          </div>
        </Providers>
      </body>
    </html>
  );
}
