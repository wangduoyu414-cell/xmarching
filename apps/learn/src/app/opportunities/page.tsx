import type { Metadata } from 'next';
import { OpportunitiesView, type Tab } from '@/components/opportunities/OpportunitiesView';

export const metadata: Metadata = { title: '机会' };

/**
 * 官网机会详情的“投递”链到这里：/learn/opportunities?apply=机会 id；
 * 社区内容流给的学堂链接是 ?opportunityId=，同样打开投递面板。
 */
export default async function OpportunitiesPage({
  searchParams,
}: {
  searchParams: Promise<{ apply?: string; opportunityId?: string; tab?: string }>;
}) {
  const sp = await searchParams;
  const applyId = sp.apply || sp.opportunityId || undefined;
  const tab: Tab =
    sp.tab === 'posted' || sp.tab === 'applied' || sp.tab === 'browse'
      ? sp.tab
      : applyId
        ? 'applied'
        : 'browse';
  return <OpportunitiesView applyId={applyId} tab={tab} />;
}
