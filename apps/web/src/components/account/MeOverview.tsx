'use client';

import { clsx } from 'clsx';
import { memberDisplayName } from '@xmarching/api-types';
import { ArrowRight } from 'lucide-react';
import { useFormatter, useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { effectiveMembershipStatus } from '@/lib/membership';
import { MembershipPass } from '../membership/MembershipPass';
import { maskEmail, maskPhone } from '@/lib/account-rules';
import { useMeSections, MePanel, useCurrentUser } from './MeShell';
import { Avatar } from './UserMenu';
import { AccountLink } from './AccountLink';
import { MemberTasks } from './MemberTasks';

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

/** “我的”首页：资料、会员、账号安全、个人记录入口 */
export function MeOverview() {
  const t = useTranslations('me');
  const format = useFormatter();
  const me = useCurrentUser();
  const displayName = memberDisplayName(me);
  const currentStatus = me.membership && effectiveMembershipStatus(me.membership);
  const membershipStatus = MEMBERSHIP_STATUS.find((status) => status === currentStatus);
  const active = me.membership && membershipStatus === 'APPROVED' && me.membership.memberNo;
  const sections = useMeSections().filter(({ key }) =>
    [
      'registrations',
      'orders',
      'drive',
      'notifications',
      'addresses',
      'favorites',
      'messages',
    ].includes(key),
  );

  return (
    <div className="space-y-6">
      <section
        className={clsx(
          'flex flex-col gap-5 sm:flex-row sm:items-center',
          active ? 'text-navy' : 'rounded-lg bg-navy p-6 text-white',
        )}
      >
        <Avatar me={{ avatar: me.avatar, nickname: displayName ?? '' }} size="lg" />
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-2xl font-bold">
            {displayName ? t('hello', { name: displayName }) : t('title')}
          </h1>
          <p className={clsx('mt-1 text-sm', active ? 'text-muted' : 'text-white/75')}>
            {t('memberSince', {
              date: format.dateTime(new Date(me.createdAt), { dateStyle: 'medium' }),
            })}
          </p>
        </div>
        <Link
          href="/me/profile"
          className={clsx(
            'self-start rounded border px-4 py-2 text-sm font-medium sm:self-center',
            active ? 'border-line hover:bg-surface' : 'border-white/40 hover:bg-white/10',
          )}
        >
          {t('editProfile')}
        </Link>
      </section>

      {me.status === 'ACTIVE' && !me.pendingConsents.length && <MemberTasks userId={me.id} />}

      <div className="grid gap-6 xl:grid-cols-2">
        {active && me.membership ? (
          <MembershipPass
            name={displayName ?? ''}
            number={active}
            level={me.membership.levelName}
            validTo={me.membership.validTo}
          />
        ) : (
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
        )}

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
        {sections.map(({ href, key, icon: Icon }) => (
          <li key={key}>
            <AccountLink
              href={href}
              className="flex h-full flex-col gap-3 rounded-lg border border-line bg-white p-5 hover:border-navy"
            >
              <Icon className="size-5 text-navy" aria-hidden="true" />
              <span className="font-semibold">{t(key)}</span>
              <ArrowRight className="size-4 text-brass-dark" aria-hidden="true" />
            </AccountLink>
          </li>
        ))}
      </ul>
    </div>
  );
}
