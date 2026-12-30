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
  beforeBack,
  right,
}: {
  title?: ReactNode;
  back?: string;
  beforeBack?: () => Promise<boolean>;
  right?: ReactNode;
}) {
  const router = useRouter();
  return (
    <header className="sticky top-0 z-30 flex h-12 items-center gap-1 border-b border-line bg-white/95 px-2 backdrop-blur before:absolute before:-bottom-px before:left-0 before:h-[2px] before:w-12 before:bg-teng lg:top-16 lg:bg-paper/95">
      {back ? (
        <button
          type="button"
          aria-label="返回"
          onClick={async () => {
            if (beforeBack && !(await beforeBack())) return;
            if (window.history.length > 1) router.back();
            else router.push(back);
          }}
          className="group grid size-11 shrink-0 place-items-center rounded-btn text-navy transition-colors hover:bg-navy/5 active:bg-navy/10"
        >
          <ChevronLeft
            aria-hidden="true"
            className="size-6 motion-safe:transition-transform motion-safe:group-hover:-translate-x-0.5"
          />
        </button>
      ) : (
        <span
          aria-hidden="true"
          className="ml-2 mr-1.5 h-3 w-4 shrink-0 bg-zhu [clip-path:polygon(0_0,100%_0,75%_50%,100%_100%,0_100%)]"
        />
      )}
      <h1
        title={typeof title === 'string' ? title : undefined}
        className="title line-clamp-2 min-w-0 flex-1 text-base leading-tight text-navy-deep [overflow-wrap:anywhere] lg:truncate lg:text-lg"
      >
        {title}
      </h1>
      {right}
      {!back && (
        <a
          href={siteHref('/')}
          className="ml-1 inline-flex h-11 shrink-0 items-center gap-0.5 px-2 text-xs font-semibold text-navy lg:hidden"
        >
          官网
          <ArrowUpRight aria-hidden="true" className="size-3" />
        </a>
      )}
    </header>
  );
}

/** 学堂字标与官网共用 */
export function Wordmark() {
  return (
    <Link
      href="/"
      className="flex min-h-11 items-center gap-2 whitespace-nowrap"
      aria-label="XMarching 学堂首页"
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- 官网静态字标 */}
      <img src="/brand/logo.png" alt="" width={720} height={247} className="h-7 w-auto" />
      <span className="title border-l border-teng-deep/60 pl-2 text-base leading-5 tracking-widest text-navy">
        学堂
      </span>
    </Link>
  );
}
