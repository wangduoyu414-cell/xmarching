import type { Metadata } from 'next';
import { OpportunitiesView } from '@/components/opportunities/OpportunitiesView';

export const metadata: Metadata = { title: '机会' };

/** 官网机会详情的“投递”链到这里：/learn/opportunities?apply=机会 id */
export default async function OpportunitiesPage({
  searchParams,
}: {
  searchParams: Promise<{ apply?: string; tab?: string }>;
}) {
  const { apply, tab } = await searchParams;
  return <OpportunitiesView applyId={apply} tab={tab === 'posted' ? 'posted' : 'applied'} />;
}
