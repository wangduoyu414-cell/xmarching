import type { Metadata } from 'next';
import { ChallengeView } from '@/components/camps/ChallengeView';

export const metadata: Metadata = { title: '挑战' };

export default async function ChallengePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ChallengeView id={id} />;
}
