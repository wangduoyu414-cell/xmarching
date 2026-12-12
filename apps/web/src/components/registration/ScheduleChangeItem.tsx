import { useLocale, useTranslations } from 'next-intl';
import type { Schemas } from '@xmarching/api-types';
import { zonedTime } from '@/lib/format';
import { Button } from '../ui/form';

type Props = {
  change: Schemas['RegistrationScheduleChangeDto'];
  busy: boolean;
  disabled: boolean;
  onAcknowledge: (id: string) => void;
};

export function ScheduleChangeItem({ change, busy, disabled, onAcknowledge }: Props) {
  const t = useTranslations('registration');
  const locale = useLocale();
  // An old API may omit permission. Keep the history available without guessing eligibility.
  const pending = !change.acknowledgedAt && !change.supersededAt;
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
    <li className="py-4">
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
        {change.after ? slot(change.after, change.timezone) : <dd>{t('scheduleRemoved')}</dd>}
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
        {pending && !change.canAcknowledge && <p>{t('scheduleReadOnly')}</p>}
      </div>
      {pending && change.canAcknowledge === true && (
        <Button disabled={disabled} loading={busy} onClick={() => onAcknowledge(change.id)}>
          {t('scheduleAck')}
        </Button>
      )}
    </li>
  );
}
