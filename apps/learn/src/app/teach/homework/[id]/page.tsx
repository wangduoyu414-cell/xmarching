import type { Metadata } from 'next';
import { HomeworkDetail } from '@/components/teach/HomeworkDetail';

export const metadata: Metadata = { title: '作业' };

export default async function TeachHomeworkPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string }>;
}) {
  const { id } = await params;
  const { done } = await searchParams;
  // done=1：从点评页“保存并回到列表”过来，本作业已没有待点评的
  return <HomeworkDetail id={id} allDone={done === '1'} />;
}
