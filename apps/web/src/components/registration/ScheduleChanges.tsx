'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import type { Schemas } from '@xmarching/api-types';
import { Link } from '@/i18n/navigation';
import { api, call } from '@/lib/client';
import { zonedTime } from '@/lib/format';
import { useCurrentUser, MePanel } from '../account/MeShell';
import { useErrorText } from '../account/errors';
import { Alert, Button } from '../ui/form';

export function ScheduleChanges({
  no,
  event,
}: {
  no: string;
  event: { id: string; slug: string };
}) {
  const t = useTranslations('registration');
  const pages = useTranslations('pages');
  const locale = useLocale();
  const me = useCurrentUser();
  const errorText = useErrorText();
  const cache = useQueryClient();
  const queryKey = ['schedule-changes', me.id, no, locale];
  const changes = useQuery({
    queryKey,
    queryFn: () =>
      call(() =>
        api.GET('/api/v1/registrations/{no}/schedule-changes', { params: { path: { no } } }),
      ),
  });
  const acknowledge = useMutation({
    mutationFn: (id: string) =>
      call(() =>
        api.POST('/api/v1/registrations/{no}/schedule-changes/{id}/acknowledge', {
          params: { path: { no, id } },
        }),
      ),
    onSettled: () => cache.invalidateQueries({ queryKey: ['schedule-changes', me.id, no] }),
  });

  if (!changes.error && changes.data?.length === 0) return null;
  const slot = (snapshot: Schemas['ScheduleSnapshotDto'], timezone: string) => (
    <dd className="mb-2">
      <strong>{snapshot.title}</strong>
      <div>
        <time dateTime={snapshot.startAt}>{zonedTime(snapshot.startAt, locale, timezone)}</time>
        {snapshot.endAt && (
          <>
            {' '}
            – <time dateTime={snapshot.endAt}>{zonedTime(snapshot.endAt, locale, timezone)}</time>
          </>
        )}
      </div>
      {snapshot.description && <p className="whitespace-pre-wrap">{snapshot.description}</p>}
    </dd>
  );
  return (
    <section id="schedule-changes" className="scroll-mt-24 [overflow-wrap:anywhere]">
      <MePanel title={t('scheduleChanges')}>
        {changes.isPending && <p role="status">{pages('loading')}</p>}
        {changes.error && (
          <Alert>
            {errorText(changes.error)}{' '}
            <Button
              variant="outline"
              loading={changes.isFetching}
              onClick={() => void changes.refetch()}
            >
              {pages('retry')}
            </Button>
          </Alert>
        )}
        {changes.data && (
          <>
            <p className="text-sm text-muted">{t('scheduleScope')}</p>
            <Link
              className="inline-flex min-h-11 items-center text-sm font-semibold text-navy underline"
              href={`/events/${event.slug}#event-schedule`}
              onClick={() => cache.setQueryData(['event-registration-return', me.id, event.id], no)}
            >
              {t('scheduleJump')}
            </Link>
            {acknowledge.error && <Alert>{errorText(acknowledge.error)}</Alert>}
            <ol className="divide-y divide-line text-sm">
              {changes.data.map((change) => (
                <li key={change.id} className="py-4">
                  <time className="text-muted" dateTime={change.createdAt}>
                    {t('scheduleChangedAt', {
                      time: zonedTime(change.createdAt, locale, change.timezone),
                    })}
                  </time>
                  <dl className="my-2">
                    {change.before && (
                      <>
                        <dt className="text-muted">{t('scheduleBefore')}</dt>
                        {slot(change.before, change.timezone)}
                      </>
                    )}
                    <dt className="font-semibold text-navy">{t('scheduleAfter')}</dt>
                    {change.after ? (
                      slot(change.after, change.timezone)
                    ) : (
                      <dd>{t('scheduleRemoved')}</dd>
                    )}
                  </dl>
                  <div role="status" className="space-y-1 font-medium text-navy">
                    {change.acknowledgedAt && (
                      <p>
                        {t('scheduleSeen', {
                          time: zonedTime(change.acknowledgedAt, locale, change.timezone),
                        })}
                      </p>
                    )}
                    {change.supersededAt && <p>{t('scheduleOld')}</p>}
                  </div>
                  {!change.acknowledgedAt && !change.supersededAt && (
                    <Button
                      disabled={acknowledge.isPending || changes.isFetching || changes.isError}
                      loading={acknowledge.isPending && acknowledge.variables === change.id}
                      onClick={() => acknowledge.mutate(change.id)}
                    >
                      {t('scheduleAck')}
                    </Button>
                  )}
                </li>
              ))}
            </ol>
          </>
        )}
      </MePanel>
    </section>
  );
}
