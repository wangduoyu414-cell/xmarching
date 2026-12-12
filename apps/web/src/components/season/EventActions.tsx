'use client';

import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { Bell, BellRing, CalendarPlus } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { googleCalendarUrl, icsFile, type CalendarEntry } from '@/lib/calendar';
import { api, call } from '@/lib/client';
import { useMe } from '@/lib/session';
import { useErrorText } from '../account/errors';

export const followKey = (eventId: string, userId: string | null) =>
  ['event-follow', eventId, userId] as const;

/** Keep the registration number out of the shareable event URL. */
export function RegistrationReturn({ eventId }: { eventId: string }) {
  const t = useTranslations('registration');
  const { me } = useMe();
  const { data: no } = useQuery<string>({
    queryKey: ['event-registration-return', me?.id, eventId],
    queryFn: skipToken,
  });
  return me && no ? (
    <Link
      className="inline-flex min-h-11 items-center text-sm font-semibold text-navy underline"
      href={`/me/registrations/${no}#schedule-changes`}
    >
      {t('scheduleBack')}
    </Link>
  ) : null;
}

/**
 * 关注赛事（11 月调整）：关注后开报、截止前按通知设置提醒。没登录的先去登录，登录后回到原页面。
 * 关注人数对所有人可见。
 */
export function FollowEventButton({ eventId }: { eventId: string }) {
  const t = useTranslations('event');
  const errorText = useErrorText();
  const { me } = useMe();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const key = followKey(eventId, me?.id ?? null);
  const state = useQuery({
    queryKey: key,
    queryFn: () =>
      call(() => api.GET('/api/v1/events/{id}/follow', { params: { path: { id: eventId } } })),
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const following = state.data?.following ?? false;

  const toggle = async () => {
    if (!me) return router.push(`/login?from=${encodeURIComponent(pathname)}`);
    setBusy(true);
    setError(null);
    try {
      const params = { params: { path: { id: eventId } } };
      const result = await call(() =>
        following
          ? api.DELETE('/api/v1/events/{id}/follow', params)
          : api.PUT('/api/v1/events/{id}/follow', params),
      );
      queryClient.setQueryData(key, result);
      await queryClient.invalidateQueries({ queryKey: ['my-followed-events'] });
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  const Icon = following ? BellRing : Bell;
  return (
    <div className="flex flex-col items-start gap-1">
      <button
        type="button"
        aria-pressed={following}
        disabled={busy}
        onClick={toggle}
        title={t('followHint')}
        className={clsx('btn btn-sm', following ? 'btn-navy' : 'btn-ghost')}
      >
        <Icon className="size-4" aria-hidden="true" />
        {following ? t('following') : t('follow')}
        {state.data && <span className="font-num opacity-70">{state.data.followers}</span>}
      </button>
      {error && (
        <p role="alert" className="text-xs text-accent">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * 加入日历：下载 .ics（手机和电脑自带的日历都能打开），或在 Google 日历里新建。
 * 只给定到日的赛事显示。
 */
export function AddToCalendar({ entry, fileName }: { entry: CalendarEntry; fileName: string }) {
  const t = useTranslations('event');
  const download = () => {
    const url = URL.createObjectURL(
      new Blob([icsFile({ ...entry, url: window.location.href.split('#')[0] })], {
        type: 'text/calendar;charset=utf-8',
      }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = fileName + '.ics';
    link.click();
    URL.revokeObjectURL(url);
  };
  return (
    <details className="relative">
      <summary className="btn btn-sm btn-ghost cursor-pointer list-none [&::-webkit-details-marker]:hidden">
        <CalendarPlus className="size-4" aria-hidden="true" />
        {t('addToCalendar')}
      </summary>
      <div className="card absolute left-0 z-20 mt-1 w-56 p-1.5 shadow-lift">
        <button
          type="button"
          onClick={download}
          className="block w-full rounded-btn px-3 py-2 text-left text-sm text-navy hover:bg-surface"
        >
          {t('calendarIcs')}
        </button>
        <a
          href={googleCalendarUrl(entry)}
          target="_blank"
          rel="noreferrer"
          className="block rounded-btn px-3 py-2 text-sm text-navy hover:bg-surface"
        >
          {t('calendarGoogle')}
        </a>
      </div>
    </details>
  );
}
