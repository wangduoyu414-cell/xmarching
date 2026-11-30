import type { Metadata } from 'next';
import { type OrgTab, OrgCenterView } from '@/components/org/OrgCenterView';

export const metadata: Metadata = { title: '机构中心' };

const TABS: OrgTab[] = [
  'overview',
  'inbox',
  'quotes',
  'deals',
  'products',
  'members',
  'membership',
];

export default async function OrgCenterPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgId: string }>;
  searchParams: Promise<{ tab?: string }>;
}) {
  const [{ orgId }, { tab }] = await Promise.all([params, searchParams]);
  return <OrgCenterView orgId={orgId} tab={TABS.find((t) => t === tab) ?? 'overview'} />;
}
