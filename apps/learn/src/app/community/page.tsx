import type { Metadata } from 'next';
import { CommunityHome } from '@/components/community/CommunityHome';
import { FEED_TYPES, type FeedTab } from '@/lib/community';

export const metadata: Metadata = { title: '社区' };

export default async function CommunityPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; type?: string; section?: string }>;
}) {
  const sp = await searchParams;
  const tab: FeedTab = sp.tab === 'following' || sp.tab === 'latest' ? sp.tab : 'recommended';
  const type = FEED_TYPES.find((t) => t.type === sp.type)?.type;
  return <CommunityHome tab={tab} type={type} section={sp.section || undefined} />;
}
