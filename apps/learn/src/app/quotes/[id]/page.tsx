'use client';

import { useQuery } from '@tanstack/react-query';
import { redirect, useParams } from 'next/navigation';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call } from '@/lib/client';
import { useMe } from '@/lib/session';

/** 老通知只有报价 id，先以本人的权限确定对应的需求。 */
export default function LegacyQuotePage() {
  const { id } = useParams<{ id: string }>();
  const { me, loading, error } = useMe();
  const quote = useQuery({
    queryKey: ['quote', me?.id, id],
    queryFn: () => call(() => api.GET('/api/v1/quotes/{id}', { params: { path: { id } } })),
    enabled: !!me,
  });
  if (loading) return <Skeleton />;
  if (error) return <ErrorState error={error} retry={() => window.location.reload()} />;
  if (!me) return <LoginCard body="登录后查看报价。" />;
  if (quote.isError) return <ErrorState error={quote.error} retry={() => void quote.refetch()} />;
  if (!quote.data) return <Skeleton />;
  redirect('/requests/' + encodeURIComponent(quote.data.requestId));
}
