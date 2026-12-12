'use client';

import { useSearchParams } from 'next/navigation';
import { Suspense, useSyncExternalStore, type ReactNode } from 'react';
import { Link, usePathname } from '@/i18n/navigation';
import { publicLoginHref } from '@/lib/public-return';

type Props = { className: string; children: ReactNode; onClick?: () => void };

function watchAnchor(notify: () => void) {
  window.addEventListener('hashchange', notify);
  window.addEventListener('popstate', notify);
  return () => {
    window.removeEventListener('hashchange', notify);
    window.removeEventListener('popstate', notify);
  };
}

function ReturnLink(props: Props) {
  const path = usePathname();
  const params = useSearchParams();
  const hash = useSyncExternalStore(
    watchAnchor,
    () => window.location.hash,
    () => '',
  );
  return <Link href={publicLoginHref(path, params, hash)} {...props} />;
}

/** 只让登录链接等待查询参数，避免慢网提前点击后丢失回跳条件。 */
export function SiteLoginLink(props: Props) {
  return (
    <Suspense
      fallback={
        <span className={props.className} aria-busy="true">
          {props.children}
        </span>
      }
    >
      <ReturnLink {...props} />
    </Suspense>
  );
}
