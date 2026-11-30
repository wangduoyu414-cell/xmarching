import type { Metadata } from 'next';
import { SpacePosts } from '@/components/community/SpacePosts';

export const metadata: Metadata = { title: '讨论区' };

export default async function SpacePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <SpacePosts code={decodeURIComponent(code)} />;
}
