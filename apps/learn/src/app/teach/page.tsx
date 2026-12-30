import type { Metadata } from 'next';
import { TeachHome } from '@/components/teach/TeachHome';
import { teachingTarget, type TeachingParams } from '@/lib/teach';

export const metadata: Metadata = { title: '工作台' };

/**
 * ?team=ID 或 ?camp=ID：直接选中对应的乐团或学习营；
 * ?tab=live：打开“直播”标签，&live=ID 标出指定场次。
 */
export default async function TeachPage({
  searchParams,
}: {
  searchParams: Promise<TeachingParams & { tab?: string; live?: string }>;
}) {
  const { team, camp, tab } = await searchParams;
  return <TeachHome initial={teachingTarget({ team, camp })} initialTab={tab} />;
}
