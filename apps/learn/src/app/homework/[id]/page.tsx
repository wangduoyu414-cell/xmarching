import type { Metadata } from 'next';
import { HomeworkView } from '@/components/homework/HomeworkView';

export const metadata: Metadata = { title: '作业' };

export default async function HomeworkPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ submissionId?: string; commentId?: string }>;
}) {
  const { id } = await params;
  const { submissionId, commentId } = await searchParams;
  return <HomeworkView id={id} notice={{ submissionId, commentId }} />;
}
