import type { Metadata } from 'next';
import { ReviewEditor } from '@/components/teach/ReviewEditor';
import { parseReviewContext } from '@/lib/review-context';

export const metadata: Metadata = { title: '点评作业' };

export default async function ReviewPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ team?: string; camp?: string; retry?: string }>;
}) {
  const { id } = await params;
  // 按提交换 key：“保存并批下一份”跳到同一路由时整页重置，上一份的分数、总评、草稿不会带过去
  return <ReviewEditor key={id} id={id} context={parseReviewContext(await searchParams)} />;
}
