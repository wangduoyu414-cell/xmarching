import type { Metadata } from 'next';
import { ReviewEditor } from '@/components/teach/ReviewEditor';

export const metadata: Metadata = { title: '点评作业' };

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  // 按提交换 key：“保存并批下一份”跳到同一路由时整页重置，上一份的分数、总评、草稿不会带过去
  return <ReviewEditor key={id} id={id} />;
}
