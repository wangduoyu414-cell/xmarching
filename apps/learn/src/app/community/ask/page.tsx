import type { Metadata } from 'next';
import { AskForm } from '@/components/community/AskForm';

export const metadata: Metadata = { title: '提问' };

export default async function AskPage({
  searchParams,
}: {
  searchParams: Promise<{ space?: string }>;
}) {
  const { space } = await searchParams;
  return <AskForm initialSpace={space} />;
}
