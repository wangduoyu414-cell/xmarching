import type { Metadata } from 'next';
import { OrgHome } from '@/components/org/OrgHome';

export const metadata: Metadata = { title: '我的机构' };

export default async function OrgPage({
  searchParams,
}: {
  searchParams: Promise<{ list?: string }>;
}) {
  const { list } = await searchParams;
  return <OrgHome forceList={list === '1'} />;
}
