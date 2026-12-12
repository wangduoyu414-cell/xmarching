'use client';

import { redirect } from 'next/navigation';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { useMe } from '@/lib/session';

/** 旧绑定通知没有区分收件人角色。 */
export default function LegacyGuardianPage() {
  const { me, loading, error } = useMe();
  if (loading) return <Skeleton />;
  if (error) return <ErrorState error={error} retry={() => window.location.reload()} />;
  if (!me) return <LoginCard returnPath="/kids" body="登录后查看监护绑定和授权请求。" />;
  redirect(me.isMinor ? '/me#guardian' : '/children');
}
