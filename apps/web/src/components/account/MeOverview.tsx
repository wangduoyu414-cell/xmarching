'use client';

import { clsx } from 'clsx';
import { ArrowRight, Clock } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { maskEmail, maskPhone } from '@/lib/account-rules';
import { ME_SECTIONS, MePanel, useCurrentUser } from './MeShell';
import { Avatar } from './UserMenu';

export function VerifiedBadge({ verified }: { verified: boolean }) {
  const t = useTranslations('me');
  return (
    <span
      className={clsx(
        'rounded px-1.5 py-0.5 text-xs font-medium',
        verified ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800',
      )}
    >
      {verified ? t('verified') : t('unverified')}
    </span>
  );
}

const MEMBERSHIP_STATUS = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
  'REVOKED',
  'WITHDRAWN',
] as const;

/** “我的”首页：资料、会员、账号安全、即将开放的记录 */
export function MeOverview() {
  const t = useTranslations('me');
  const format = useFormatter();
  const me = useCurrentUser();
  const membershipStatus = MEMBERSHIP_STATUS.find((status) => status === me.membership?.status);
  const upcoming = ME_SECTIONS.filter(({ key }) =>
    ['registrations', 'orders', 'favorites', 'messages'].includes(key),
  );

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-5 rounded-lg bg-navy p-6 text-white sm:flex-row sm:items-center">
        <Avatar me={me} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-bold">{t('hello', { name: me.nickname })}</h1>
          <p className="mt-1 text-sm text-white/75">
            {me.realName} ·{' '}
            {t('memberSince', {
              date: format.dateTime(new Date(me.createdAt), { dateStyle: 'medium' }),
            })}
          </p>
        </div>
        <Link
          href="/me/profile"
          className="self-start rounded border border-white/40 px-4 py-2 text-sm font-medium hover:bg-white/10 sm:self-center"
        >
          {t('editProfile')}
        </Link>
      </section>

      <div className="grid gap-6 xl:grid-cols-2">
        <MePanel title={t('membership')}>
          {me.membership ? (
            <dl className="grid grid-cols-2 gap-4 text-sm">
              <div>
                <dt className="text-muted">{t('membershipStatusLabel')}</dt>
                <dd className="mt-1 font-semibold text-navy">
                  {membershipStatus
                    ? t(`membershipStatus.${membershipStatus}`)
                    : me.membership.status}
                </dd>
              </div>
              <div>
                <dt className="text-muted">{t('level')}</dt>
                <dd className="mt-1 font-semibold">{me.membership.levelName}</dd>
              </div>
              {me.membership.memberNo && (
                <div>
                  <dt className="text-muted">{t('memberNo')}</dt>
                  <dd className="mt-1 font-mono">{me.membership.memberNo}</dd>
                </div>
              )}
              {me.membership.validTo && (
                <div>
                  <dt className="text-muted">{t('validTo')}</dt>
                  <dd className="mt-1">
                    {format.dateTime(new Date(me.membership.validTo), { dateStyle: 'medium' })}
                  </dd>
                </div>
              )}
            </dl>
          ) : (
            <div className="flex flex-col items-start gap-4">
              <p className="text-sm text-muted">{t('membershipNone')}</p>
              <Link
                href="/about/join"
                className="inline-flex items-center gap-1.5 rounded bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-dark"
              >
                {t('membershipJoin')}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            </div>
          )}
        </MePanel>

        <MePanel
          title={t('security')}
          actions={
            <Link href="/me/security" className="text-sm font-semibold text-navy hover:underline">
              {t('manage')}
            </Link>
          }
        >
          <dl className="space-y-3 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">{t('phone')}</dt>
              <dd className="flex items-center gap-2">
                {me.phone ? (
                  <>
                    {me.phone.countryCode} {maskPhone(me.phone.number)}
                    <VerifiedBadge verified={me.phone.verified} />
                  </>
                ) : (
                  t('notSet')
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">{t('email')}</dt>
              <dd className="flex items-center gap-2">
                {me.email ? (
                  <>
                    {maskEmail(me.email.address)}
                    <VerifiedBadge verified={me.email.verified} />
                  </>
                ) : (
                  t('notSet')
                )}
              </dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-muted">{t('password')}</dt>
              <dd>{me.hasPassword ? t('passwordSet') : t('notSet')}</dd>
            </div>
          </dl>
        </MePanel>
      </div>

      <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {upcoming.map(({ href, key, icon: Icon }) => (
          <li key={key}>
            <Link
              href={href}
              className="flex h-full flex-col gap-3 rounded-lg border border-line bg-white p-5 hover:border-navy"
            >
              <Icon className="size-5 text-navy" aria-hidden="true" />
              <span className="font-semibold">{t(key)}</span>
              <span className="inline-flex items-center gap-1 text-xs text-muted">
                <Clock className="size-3.5" aria-hidden="true" />
                {t('comingSoon')}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
