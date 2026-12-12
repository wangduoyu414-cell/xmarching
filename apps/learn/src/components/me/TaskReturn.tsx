'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense } from 'react';
import { siteHref, taskOrigin, useSiteLocale } from '@/lib/session';

function OriginLink() {
  const from = taskOrigin(useSearchParams());
  const locale = useSiteLocale();
  const className = 'inline-flex min-h-11 items-center px-2 text-sm font-semibold text-navy';
  if (from === 'web-me')
    return (
      <a className={className} href={siteHref('/me#tasks', locale)}>
        返回官网个人中心
      </a>
    );
  if (from === 'learn-me')
    return (
      <Link className={className} href="/me#tasks">
        返回我的进度
      </Link>
    );
  return null;
}

/** Never treat a query value as a destination URL. */
export function TaskReturn() {
  return (
    <Suspense fallback={null}>
      <OriginLink />
    </Suspense>
  );
}
