'use client';

import { ArrowUpRight, ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ReactNode } from 'react';
import { siteHref } from '@/lib/session';

/** 页顶栏：返回、标题、右侧操作。返回优先回上一页，直接打开时回到 fallback。 */
export function AppBar({
  title,
  back,
  right,
}: {
  title?: ReactNode;
  back?: string;
  right?: ReactNode;
}) {
  const router = useRouter();
  return (
    <header className="sticky top-0 z-30 flex h-12 items-center gap-1 border-b border-line bg-white/95 px-2 backdrop-blur lg:top-16 lg:bg-paper/95">
      {back ? (
        <button
          type="button"
          aria-label="返回"
          onClick={() => (window.history.length > 1 ? router.back() : router.push(back))}
          className="grid size-11 place-items-center text-navy"
        >
          <ChevronLeft aria-hidden="true" className="size-6" />
        </button>
      ) : (
        <span className="w-2" />
      )}
      <h1 className="title min-w-0 flex-1 truncate text-[1.0625rem]">{title}</h1>
      {right}
      {!back && (
        <a
          href={siteHref('/')}
          className="ml-1 inline-flex items-center gap-0.5 rounded-[3px] border border-line bg-surface/70 px-2 py-1 text-xs font-medium text-navy lg:hidden"
        >
          官网
          <ArrowUpRight aria-hidden="true" className="size-3" />
        </a>
      )}
    </header>
  );
}

/** 学堂字标：XMarching + 学堂，左边一面小队旗 */
export function Wordmark() {
  return (
    <Link href="/" className="flex items-center gap-2" aria-label="XMarching 学堂首页">
      <svg aria-hidden="true" viewBox="0 0 22 16" className="h-4 w-[1.375rem]">
        <path d="M1 1h20l-5 7 5 7H1z" fill="var(--color-navy)" />
        <path d="M3 13.5h12.5" stroke="var(--color-teng)" strokeWidth="1.5" />
      </svg>
      <span className="font-num text-[1.0625rem] font-semibold tracking-wide text-navy">
        XMarching
      </span>
      <span className="title text-[1.0625rem] text-navy">学堂</span>
    </Link>
  );
}
