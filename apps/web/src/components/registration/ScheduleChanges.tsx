'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useLocale, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { api, call } from '@/lib/client';
import { ScheduleChangeItem } from './ScheduleChangeItem';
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
        {changes.isSuccess && (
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
                <ScheduleChangeItem
                  key={change.id}
                  change={change}
                  disabled={acknowledge.isPending || changes.isFetching || changes.isError}
                  busy={acknowledge.isPending && acknowledge.variables === change.id}
                  onAcknowledge={acknowledge.mutate}
                />
              ))}
            </ol>
          </>
        )}
      </MePanel>
    </section>
  );
}
