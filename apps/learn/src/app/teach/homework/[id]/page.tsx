import type { Metadata } from 'next';
import { HomeworkDetail } from '@/components/teach/HomeworkDetail';

export const metadata: Metadata = { title: '作业' };

export default async function TeachHomeworkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <HomeworkDetail id={id} />;
}
