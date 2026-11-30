'use client';

import { useTranslations } from 'next-intl';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from '@/i18n/navigation';
import { api } from '@/lib/client';
import { useMe } from '@/lib/session';

/**
 * 商业卡（FR-54，09 §9.4“收效率和背书的钱，不收插队的钱”）：一律标注“品牌内容”或“赞助”和机构名，
 * 登录用户可以点“不感兴趣”，隐藏后少给这类内容。卡片露出一半以上满 1 秒，记一次展示，用来做留存对比。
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
  const t = useTranslations('community');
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
        if (entry.isIntersecting && !sent) {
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
      <p className="rounded-[4px] bg-surface px-5 py-3 text-sm text-muted">{t('hiddenNote')}</p>
    );
  return (
    <div ref={box}>
      <p className="mb-1 flex items-center justify-between gap-3 px-1 text-xs text-faint">
        <span>
          <span className="font-semibold text-muted">
            {kind === 'BRAND' ? t('brandContent') : t('sponsored')}
          </span>
          {' · '}
          <Link href={`/orgs/${orgSlug}`} className="hover:underline">
            {orgName}
          </Link>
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
            className="h-7 px-1 text-faint underline-offset-2 hover:text-ink hover:underline"
          >
            {t('notInterested')}
          </button>
        )}
      </p>
      {children}
    </div>
  );
}
