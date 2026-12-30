'use client';

import { Loader2 } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { useSite } from '../providers/AppProviders';
import { Alert } from '../ui/form';
import { SuccessStamp } from '../brand/SuccessStamp';
import { Link } from '@/i18n/navigation';
import { blocksNewRegistration } from '@/lib/membership';
import { useMe } from '@/lib/session';
import { QueryRetry } from '../account/QueryRetry';
import { useMembership } from './hooks';
import { MembershipForm } from './MembershipForm';
import { MembershipStatus } from './MembershipStatus';

export function Loading() {
  return (
    <div className="flex justify-center py-16 text-navy/50">
      <Loader2 className="size-8 animate-spin" aria-hidden="true" />
    </div>
  );
}

/**
 * “加入我们”的登记流程：未登录先登录；已有待审核或有效的登记就显示结果；
 * 未通过、已过期、已撤销、已撤回的可以重新登记（04 文档 §6）。
 */
export function JoinFlow() {
  const t = useTranslations('membership');
  const site = useSite();
  const identity = useMe({ required: true });
  const { me, loading } = identity;
  const membership = useMembership(!!me);
  const searchParams = useSearchParams();
  // 从“我的·会员登记”点“重新登记”过来时（?reapply=1）直接显示登记表
  const [reapplying, setReapplying] = useState(searchParams.get('reapply') === '1');

  const [receipt, setReceipt] = useState<string | null>(null);

  if (identity.error) return <QueryRetry query={identity} />;
  if (loading || (me && membership.isLoading)) return <Loading />;
  if (
    !me &&
    !['MEMBERSHIP_NOTICE', 'ID_INFO_NOTICE'].every((key) =>
      site.membershipConsents.some((page) => page.key === key),
    )
  )
    return <Alert tone="warning">{t('termsUnavailable')}</Alert>;
  if (!me)
    return (
      <div className="rounded-lg border border-line bg-white p-6 text-center sm:p-10">
        <p className="text-muted">{t('loginRequired')}</p>
        <Link
          href={`/login?from=${encodeURIComponent(reapplying ? '/about/join?reapply=1' : '/about/join')}`}
          className="mt-6 inline-flex rounded bg-accent px-6 py-2.5 text-sm font-semibold text-white hover:bg-accent-dark"
        >
          {t('loginNow')}
        </Link>
      </div>
    );

  if (membership.isError) return <QueryRetry query={membership} />;
  const current = membership.data ?? null;
  const showForm = !current || (reapplying && !blocksNewRegistration(current));
  return (
    <div className="rounded-lg border border-line bg-card p-4 [overflow-wrap:anywhere] sm:p-8">
      {receipt && current?.id === receipt && <SuccessStamp stamp={t('submittedStamp')} />}
      {showForm ? (
        <MembershipForm
          key={me.id}
          me={me}
          onSubmitted={(created) => {
            setReapplying(false);
            setReceipt(created.id);
          }}
        />
      ) : (
        <MembershipStatus membership={current} onReapply={() => setReapplying(true)} />
      )}
    </div>
  );
}
