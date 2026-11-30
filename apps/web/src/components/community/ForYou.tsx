'use client';

import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { call, api } from '@/lib/client';
import { useMe } from '@/lib/session';

/**
 * 与你有关（09 §3.5“登录以后”）：你关注的乐团、声部、人和问题的新内容，只取前 5 条；
 * 没登录或没有新内容时不显示。完整的关注流在学堂。
 */
export function ForYou() {
  const t = useTranslations('community');
  const { me } = useMe();
  const feed = useQuery({
    queryKey: ['feed-following'],
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/community/feed', { params: { query: { tab: 'following', pageSize: 5 } } }),
      ),
    enabled: Boolean(me),
    retry: false,
    staleTime: 60_000,
  });
  const items = feed.data?.items ?? [];
  if (!me || !items.length) return null;
  return (
    <section className="rounded-[4px] border border-brass/40 bg-cream px-5 py-4">
      <p className="flex items-center justify-between gap-3">
        <span className="font-serif font-bold text-navy">{t('forYou')}</span>
        {/* 关注流在学堂（同域另一个应用），整页跳转 */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- 跨应用跳转 */}
        <a
          href="/learn/community?tab=following"
          className="text-sm text-navy underline underline-offset-4"
        >
          {t('forYouMore')}
        </a>
      </p>
      <ul className="mt-2 space-y-1.5">
        {items.map((item) => (
          <li key={`${item.type}-${item.id}`} className="text-sm">
            <a href={item.learnHref} className="text-ink hover:text-navy hover:underline">
              <span className="mr-2 text-xs text-muted">
                {t(`type.${item.type === 'COMMERCIAL' ? 'CARD' : item.type}`)}
              </span>
              {item.title}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
