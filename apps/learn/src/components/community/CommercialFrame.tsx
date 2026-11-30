'use client';

import { type ReactNode, useEffect, useRef, useState } from 'react';
import { api } from '@/lib/client';
import { useMe } from '@/lib/session';

/**
 * 商业卡（FR-54，09 §9.4“收效率和背书的钱，不收插队的钱”）：一律标“品牌内容”或“赞助”和机构名，
 * 登录后可以点“不感兴趣”，之后少给这类内容。卡片露出一半以上满 1 秒记一次展示，用来做留存对比。
 * 未成年人不会收到商业卡（后端过滤）。
 */
export function CommercialFrame({
  deliveryId,
  kind,
  orgName,
  orgSlug,
  children,
}: {
  deliveryId: string;
  kind: 'BRAND' | 'SPONSORED';
  orgName: string;
  orgSlug: string;
  children: ReactNode;
}) {
  const { me } = useMe();
  const box = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const el = box.current;
    if (!el || !me) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let sent = false;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && !sent) {
          timer = setTimeout(() => {
            sent = true;
            io.disconnect();
            void api.POST('/api/v1/community/commercial/{id}/feedback', {
              params: { path: { id: deliveryId } },
              body: { action: 'IMPRESSION' },
            });
          }, 1000);
        } else if (timer) clearTimeout(timer);
      },
      { threshold: 0.5 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      if (timer) clearTimeout(timer);
    };
  }, [deliveryId, me]);

  if (hidden)
    return (
      <p className="rounded-[4px] bg-surface px-4 py-3 text-sm text-muted">
        已隐藏，之后会少给你看这类内容。
      </p>
    );
  return (
    <div ref={box}>
      <p className="mb-1 flex items-center justify-between gap-3 px-1 text-xs text-faint">
        <span className="min-w-0 truncate">
          <span className="font-semibold text-muted">{kind === 'BRAND' ? '品牌内容' : '赞助'}</span>
          {' · '}
          {/* 机构主页在官网（同域另一个应用），整页跳转 */}
          <a href={`/orgs/${orgSlug}`} className="underline-offset-2 active:underline">
            {orgName}
          </a>
        </span>
        {me && (
          <button
            type="button"
            onClick={() => {
              setHidden(true);
              void api.POST('/api/v1/community/commercial/{id}/feedback', {
                params: { path: { id: deliveryId } },
                body: { action: 'HIDE' },
              });
            }}
            className="h-8 shrink-0 px-1 text-faint underline-offset-2 active:underline"
          >
            不感兴趣
          </button>
        )}
      </p>
      {children}
    </div>
  );
}
