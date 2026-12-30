'use client';

import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link, useRouter } from '@/i18n/navigation';
import { MePanel, useCurrentUser } from '../account/MeShell';
import { QueryRetry } from '../account/QueryRetry';
import { useMembership } from './hooks';
import { Loading } from './JoinFlow';
import { MembershipStatus } from './MembershipStatus';

/** 我的·会员登记：最近一次登记的结果；没有登记过就引导去“加入我们” */
export function MyMembership() {
  const t = useTranslations('me');
  const router = useRouter();
  useCurrentUser();
  const membership = useMembership(true);
  return (
    <MePanel title={t('membership')}>
      {membership.isLoading ? (
        <Loading />
      ) : membership.isError ? (
        <QueryRetry query={membership} />
      ) : membership.data ? (
        <MembershipStatus
          membership={membership.data}
          onReapply={() => router.push('/about/join?reapply=1')}
        />
      ) : (
        <div className="flex flex-col items-start gap-4">
          <p className="text-sm text-muted">{t('membershipNone')}</p>
          <Link
            href="/about/join"
            className="inline-flex min-h-11 items-center gap-1.5 rounded bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-dark"
          >
            {t('membershipJoin')}
            <ArrowRight className="size-4" aria-hidden="true" />
          </Link>
        </div>
      )}
    </MePanel>
  );
}
