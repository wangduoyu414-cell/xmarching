import type { Metadata } from 'next';
import { HomeworkDetail } from '@/components/teach/HomeworkDetail';

export const metadata: Metadata = { title: '作业' };

export default async function TeachHomeworkPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ done?: string; created?: string }>;
}) {
  const { id } = await params;
  const { done, created } = await searchParams;
  // done=1：从点评页“保存并回到列表”过来，本作业已没有待点评的；created=1：刚布置完
  return <HomeworkDetail id={id} allDone={done === '1'} created={created === '1'} />;
}
