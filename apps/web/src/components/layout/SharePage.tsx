'use client';

import { WechatSharing } from './WechatSharing';
import { Share2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState, useSyncExternalStore } from 'react';
import { usePathname } from '@/i18n/navigation';

const subscribe = () => () => {};

/** Share the public page and its published metadata. Personal and token-bearing URLs are excluded. */
export function SharePage() {
  const path = usePathname();
  const t = useTranslations('footer');
  const [feedback, setFeedback] = useState<{ path: string; url?: string }>();
  const mounted = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );
  if (!mounted) return null;
  const publicPage =
    path === '/' ||
    /^\/(season|experts|learning|education|about|review|works|teams|shop|events|legal)(\/|$)/.test(
      path,
    );
  const enabled = publicPage && !path.endsWith('/register') && path !== '/shop/checkout';
  if (!enabled) return <WechatSharing path={path} publicPage={false} />;

  const share = async () => {
    const url = new URL(window.location.pathname, window.location.origin);
    const query = new URLSearchParams(window.location.search);
    if (path === '/review' && /^\d{4}$/.test(query.get('year') ?? ''))
      url.searchParams.set('year', query.get('year')!);
    if (
      path === '/review/rankings' &&
      ['POPULAR', 'LIKES', 'OFFICIAL'].includes(query.get('type') ?? '')
    )
      url.searchParams.set('type', query.get('type')!);
    try {
      if (navigator.share) {
        await navigator.share({ title: document.title, url: url.href });
        return;
      }
      await navigator.clipboard.writeText(url.href);
      setFeedback({ path });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setFeedback({ path, url: url.href });
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <WechatSharing path={path} publicPage={enabled} />
      <button
        type="button"
        onClick={share}
        className="inline-flex items-center gap-1.5 py-1 text-white hover:text-brass-light"
      >
        <Share2 className="size-4" aria-hidden="true" />
        {t('share')}
      </button>
      {feedback?.path === path &&
        (feedback.url ? (
          <input
            aria-label={t('share')}
            readOnly
            value={feedback.url}
            onFocus={(e) => e.target.select()}
            className="max-w-full rounded border border-line bg-paper px-2 text-ink"
          />
        ) : (
          <span role="status">{t('copied')}</span>
        ))}
    </div>
  );
}
