import type { Metadata } from 'next';
import { ModerationQueue } from '@/components/community/ModerationQueue';

export const metadata: Metadata = { title: '版主审核' };

export default async function SpaceReviewPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <ModerationQueue code={decodeURIComponent(code)} />;
}
