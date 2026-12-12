'use client';
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { zonedTime } from '@/lib/format';
import { api, call } from '@/lib/client';
import { isLearnPath, safeRedirect } from '@/lib/account-rules';
import { Link } from '@/i18n/navigation';
import { localPath } from '@/i18n/href';
import { MePanel, useCurrentUser } from './MeShell';
import { useErrorText } from './errors';
import { useSite } from '../providers/AppProviders';
import { Alert, Button } from '../ui/form';
export function Inbox() {
  const t = useTranslations('accountTools'),
    pages = useTranslations('pages'),
    registration = useTranslations('registration'),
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
        api.POST('/api/v1/me/notifications/read', {
          keepalive: true,
          body: id ? { ids: [id] } : { all: true },
        }),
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
              {t('unread')} ({count.data?.count ?? '—'})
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
            <Alert>
              {errorText(list.error ?? read.error ?? count.error)}
              {(list.error || count.error) && (
                <Button
                  variant="outline"
                  loading={list.isFetching || count.isFetching}
                  onClick={() => {
                    void list.refetch();
                    void count.refetch();
                  }}
                >
                  {pages('retry')}
                </Button>
              )}
            </Alert>
          )}
          {list.isPending ? (
            <p>{t('loading')}</p>
          ) : list.isError && !list.data ? null : !list.data?.items.length ? (
            <p>{t('empty')}</p>
          ) : (
            <ul className="divide-y divide-line">
              {list.data.items.map((n) => {
                const original = safeRedirect(n.link, '');
                const path = localPath(original);
                // 保留官网语言，去除历史学堂地址误带的语言前缀。
                const href = isLearnPath(path) ? path : original;
                const Open = isLearnPath(href) || original !== path ? 'a' : Link;
                return (
                  <li className="py-4 [overflow-wrap:anywhere]" key={n.id}>
                    <div className="flex flex-wrap justify-between gap-2">
                      <h3 className="font-semibold text-ink">{n.title}</h3>
                      <time className="text-sm text-muted">{zonedTime(n.createdAt, locale)}</time>
                    </div>
                    <p className="mt-2 whitespace-pre-wrap">{n.body}</p>
                    <div className="mt-2 flex flex-wrap gap-x-4">
                      {href && (
                        <Open
                          className="inline-flex min-h-11 items-center text-navy underline"
                          href={href}
                          onClick={() => {
                            if (!n.readAt) read.mutate(n.id);
                          }}
                        >
                          {n.key === 'EVENT_SCHEDULE_CHANGED'
                            ? registration('scheduleChanges')
                            : t('open')}
                        </Open>
                      )}
                      {!n.readAt && (
                        <button
                          type="button"
                          disabled={read.isPending}
                          className="min-h-11 text-navy underline"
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
