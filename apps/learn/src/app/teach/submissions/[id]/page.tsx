import type { Metadata } from 'next';
import { ReviewEditor } from '@/components/teach/ReviewEditor';

export const metadata: Metadata = { title: '点评作业' };

export default async function ReviewPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReviewEditor id={id} />;
}
