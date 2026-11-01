'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

/** 距开赛倒计时，每分钟刷新；服务端不渲染数字，避免与浏览器时间不一致 */
export function Countdown({ target }: { target: string }) {
  const t = useTranslations('home');
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, []);

  if (now === null) return <span className="inline-block h-5" aria-hidden="true" />;
  const minutesLeft = Math.max(0, Math.floor((Date.parse(target) - now) / 60_000));
  if (minutesLeft === 0)
    return <span className="font-semibold text-accent">{t('inProgress')}</span>;
  return (
    <span>
      <span className="text-muted">{t('startsIn')} </span>
      <span className="font-semibold tabular-nums text-navy">
        {t('countdown', {
          days: Math.floor(minutesLeft / 1440),
          hours: Math.floor((minutesLeft % 1440) / 60),
          minutes: minutesLeft % 60,
        })}
      </span>
    </span>
  );
}
