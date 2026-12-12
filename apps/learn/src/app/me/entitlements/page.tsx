import type { Metadata } from 'next';
import { EntitlementsView } from '@/components/me/EntitlementsView';

export const metadata: Metadata = { title: '开通与兑换码' };

export default async function EntitlementsPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string | string[] }>;
}) {
  const { order } = await searchParams;
  return <EntitlementsView orderId={typeof order === 'string' ? order : undefined} />;
}
