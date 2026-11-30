import type { Metadata } from 'next';
import { RequestDetail } from '@/components/matching/RequestDetail';

export const metadata: Metadata = { title: '需求单' };

export default async function RequestPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <RequestDetail id={id} />;
}
