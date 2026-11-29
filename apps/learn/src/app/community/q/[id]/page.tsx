import type { Metadata } from 'next';
import { QuestionView } from '@/components/community/QuestionView';

export const metadata: Metadata = { title: '问题' };

export default async function QuestionPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <QuestionView id={id} />;
}
