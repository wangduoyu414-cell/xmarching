import type { Metadata } from 'next';
import { JoinTeam } from '@/components/teams/JoinTeam';

export const metadata: Metadata = { title: '入团' };

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <JoinTeam code={decodeURIComponent(code)} />;
}
