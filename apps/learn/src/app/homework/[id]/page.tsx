import type { Metadata } from 'next';
import { HomeworkView } from '@/components/homework/HomeworkView';

export const metadata: Metadata = { title: '作业' };

export default async function HomeworkPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <HomeworkView id={id} />;
}
