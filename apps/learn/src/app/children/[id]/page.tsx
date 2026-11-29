import type { Metadata } from 'next';
import { ChildDetail } from '@/components/children/ChildDetail';

export const metadata: Metadata = { title: '孩子' };

export default async function ChildPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ChildDetail id={id} />;
}
