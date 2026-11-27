'use client';

import { useQueryClient } from '@tanstack/react-query';
import { clsx } from 'clsx';
import { useFormatter, useLocale, useTranslations } from 'next-intl';
import { useState, type ReactNode } from 'react';
import { api, call } from '@/lib/client';
import { blocksNewRegistration, isActiveMembership, type Membership } from '@/lib/membership';
import { zonedTime } from '@/lib/format';
import { ME_KEY } from '@/lib/session';
import { useErrorText } from '../account/errors';
import { Alert, Button } from '../ui/form';
import { Modal } from '../ui/Modal';
import { MembershipPass } from './MembershipPass';
import { MEMBERSHIP_KEY } from './hooks';

const BADGE: Record<Membership['status'], string> = {
  PENDING: 'bg-amber-100 text-amber-900',
  APPROVED: 'bg-emerald-100 text-emerald-800',
  REJECTED: 'bg-red-100 text-red-800',
  EXPIRED: 'bg-surface text-muted',
  REVOKED: 'bg-red-100 text-red-800',
  WITHDRAWN: 'bg-surface text-muted',
};

function Item({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="mt-1 text-sm text-ink">{children}</dd>
    </div>
  );
}

/** 会员登记的结果：状态、编号、有效期、驳回原因；待审核时可以撤回，没有生效的可以重新登记 */
export function MembershipStatus({
  membership,
  onReapply,
}: {
  membership: Membership;
  /** 重新登记（未通过、已过期、已撤销、已撤回时显示） */
  onReapply?: () => void;
}) {
  const t = useTranslations('membership');
  const tm = useTranslations('me');
  const locale = useLocale();
  const format = useFormatter();
  const queryClient = useQueryClient();
  const errorText = useErrorText();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const date = (value: string | null) =>
    value ? format.dateTime(new Date(value), { dateStyle: 'medium' }) : '—';

  const withdraw = async () => {
    setBusy(true);
    setError(null);
    try {
      const updated = await call(() =>
        api.POST('/api/v1/memberships/{id}/withdraw', { params: { path: { id: membership.id } } }),
      );
      queryClient.setQueryData(MEMBERSHIP_KEY, updated);
      await queryClient.invalidateQueries({ queryKey: ME_KEY });
      setConfirming(false);
    } catch (cause) {
      setError(errorText(cause));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-5">
      {isActiveMembership(membership) && membership.memberNo && (
        <MembershipPass
          name={membership.organizationName || membership.realName}
          number={membership.memberNo}
          level={membership.level.name}
          validTo={membership.validTo}
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={clsx('rounded px-2.5 py-1 text-sm font-semibold', BADGE[membership.status])}
        >
          {tm(`membershipStatus.${membership.status}`)}
        </span>
        <span className="font-semibold text-navy">{membership.level.name}</span>
      </div>
      <p className="text-sm leading-relaxed text-muted">{t(`statusHint.${membership.status}`)}</p>
      {membership.status === 'REJECTED' && membership.rejectReason && (
        <Alert tone="error">{t('rejectReason', { reason: membership.rejectReason })}</Alert>
      )}
      {membership.status === 'REVOKED' && membership.revokeReason && (
        <Alert tone="warning">{t('revokeReason', { reason: membership.revokeReason })}</Alert>
      )}
      <dl className="grid gap-4 sm:grid-cols-2">
        {membership.memberNo && (
          <Item label={tm('memberNo')}>
            <span className="font-mono">{membership.memberNo}</span>
          </Item>
        )}
        {membership.validFrom && (
          <Item label={t('validity')}>
            {date(membership.validFrom)} –{' '}
            {membership.validTo ? date(membership.validTo) : t('noExpiry')}
          </Item>
        )}
        <Item label={t('type')}>
          {t(`types.${membership.type}`)} · {t(`roles.${membership.role}`)}
        </Item>
        {membership.organizationName && (
          <Item label={t('organizationName')}>{membership.organizationName}</Item>
        )}
        <Item label={t('realName')}>{membership.realName}</Item>
        <Item label={t('idNumber')}>
          {t(`idTypes.${membership.idType}`)}{' '}
          <span className="font-mono">{membership.idNumberMasked}</span>
        </Item>
        <Item label={t('country')}>
          {membership.country.name} · {membership.region}
        </Item>
        <Item label={t('submittedAt')}>{zonedTime(membership.submittedAt, locale)}</Item>
        {membership.reviewedAt && (
          <Item label={t('reviewedAt')}>{zonedTime(membership.reviewedAt, locale)}</Item>
        )}
      </dl>
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex flex-wrap gap-3">
        {membership.status === 'PENDING' && (
          <Button variant="outline" onClick={() => setConfirming(true)}>
            {t('withdraw')}
          </Button>
        )}
        {onReapply && !blocksNewRegistration(membership) && (
          <Button variant="accent" onClick={onReapply}>
            {t('reapply')}
          </Button>
        )}
      </div>
      <Modal
        open={confirming}
        onOpenChange={setConfirming}
        title={t('withdraw')}
        description={t('withdrawConfirm')}
      >
        <div className="flex justify-end gap-3">
          <Button variant="ghost" onClick={() => setConfirming(false)}>
            {t('cancel')}
          </Button>
          <Button variant="danger" loading={busy} onClick={() => void withdraw()}>
            {t('withdraw')}
          </Button>
        </div>
      </Modal>
    </div>
  );
}
