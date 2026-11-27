'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { zonedTime } from '@/lib/format';
import { api, call } from '@/lib/client';
import { safeRedirect } from '@/lib/account-rules';
import { Link } from '@/i18n/navigation';
import { MePanel, useCurrentUser } from './MeShell';
import { useErrorText } from './errors';
import { useSite } from '../providers/AppProviders';
import { Alert, Button } from '../ui/form';
export function Inbox() {
  const t = useTranslations('accountTools'),
    locale = useLocale(),
    errorText = useErrorText(),
    me = useCurrentUser(),
    qc = useQueryClient(),
    site = useSite();
  const [only, setOnly] = useState(false),
    [page, setPage] = useState(1);
  const list = useQuery({
    queryKey: ['inbox', me.id, locale, only, page],
    enabled: site.features.notificationsInbox,
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/me/notifications', {
          params: { query: { unreadOnly: only, page, pageSize: 15, lang: locale } },
        }),
      ),
  });
  const count = useQuery({
    queryKey: ['inbox-count', me.id],
    enabled: site.features.notificationsInbox,
    queryFn: () => call(() => api.GET('/api/v1/me/notifications/unread-count')),
  });
  const read = useMutation({
    mutationFn: (id?: string) =>
      call(() =>
        api.POST('/api/v1/me/notifications/read', { body: id ? { ids: [id] } : { all: true } }),
      ),
    onSuccess: async () => {
      await Promise.all([
        qc.invalidateQueries({ queryKey: ['inbox', me.id] }),
        qc.invalidateQueries({ queryKey: ['inbox-count', me.id] }),
      ]);
    },
  });
  return (
    <MePanel title={t('notifications')}>
      {!site.features.notificationsInbox ? (
        <p>{t('disabled')}</p>
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-center gap-4">
            <label>
              <input
                type="checkbox"
                checked={only}
                onChange={(e) => {
                  setOnly(e.target.checked);
                  setPage(1);
                }}
              />{' '}
              {t('unread')} ({count.data?.count ?? 0})
            </label>
            <Button
              variant="outline"
              disabled={!count.data?.count || read.isPending}
              onClick={() => read.mutate(undefined)}
            >
              {t('readAll')}
            </Button>
          </div>
          {(list.error || read.error || count.error) && (
            <Alert>{errorText(list.error ?? read.error ?? count.error)}</Alert>
          )}
          {list.isPending ? (
            <p>{t('loading')}</p>
          ) : !list.data?.items.length ? (
            <p>{t('empty')}</p>
          ) : (
            <ul className="divide-y divide-line">
              {list.data.items.map((n) => {
                const href = safeRedirect(n.link, '');
                return (
                  <li className="py-4" key={n.id}>
                    <div className="flex flex-wrap justify-between gap-2">
                      <h3 className="font-semibold text-ink">{n.title}</h3>
                      <time className="text-sm text-muted">{zonedTime(n.createdAt, locale)}</time>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap">{n.body}</p>
                    <div className="mt-2 flex gap-4">
                      {href && (
                        <Link
                          className="text-navy underline"
                          href={href}
                          onClick={() => {
                            if (!n.readAt) read.mutate(n.id);
                          }}
                        >
                          {t('open')}
                        </Link>
                      )}
                      {!n.readAt && (
                        <button
                          type="button"
                          disabled={read.isPending}
                          className="text-navy underline"
                          onClick={() => read.mutate(n.id)}
                        >
                          {t('markRead')}
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {(page > 1 || page * 15 < (list.data?.total ?? 0)) && (
            <div className="mt-4 flex gap-4">
              <Button variant="outline" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                {t('previous')}
              </Button>
              <Button
                variant="outline"
                disabled={page * 15 >= (list.data?.total ?? 0)}
                onClick={() => setPage((p) => p + 1)}
              >
                {t('next')}
              </Button>
            </div>
          )}
        </>
      )}
    </MePanel>
  );
}
