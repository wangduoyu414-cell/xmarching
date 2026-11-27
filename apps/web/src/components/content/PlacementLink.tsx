'use client';
import { useCallback, useEffect, useRef } from 'react';
import type { ReactNode } from 'react';

export function PlacementLink({
  code,
  locale,
  children,
}: {
  code: string;
  locale: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLAnchorElement>(null),
    instance = useRef('');
  const signal = useCallback(
    (kind: 'CLICK' | 'IMPRESSION') => {
      instance.current ||= crypto.randomUUID();
      void fetch('/api/v1/marketing-sources/' + encodeURIComponent(code) + '/signals', {
        method: 'POST',
        credentials: 'same-origin',
        keepalive: true,
        headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'xmarching-web' },
        body: JSON.stringify({ instanceId: instance.current, kind }),
      }).catch(() => undefined);
    },
    [code],
  );
  useEffect(() => {
    const el = ref.current;
    if (!el || !('IntersectionObserver' in window)) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          signal('IMPRESSION');
          observer.disconnect();
        }
      },
      { threshold: 0.5 },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [signal]);
  return (
    <a
      ref={ref}
      className="text-navy underline decoration-brass underline-offset-4"
      href={'/api/v1/go/' + encodeURIComponent(code) + '?lang=' + encodeURIComponent(locale)}
      onClick={() => signal('CLICK')}
      onAuxClick={(e) => {
        if (e.button === 1) signal('CLICK');
      }}
    >
      {children}
    </a>
  );
}
