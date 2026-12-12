import type { Metadata } from 'next';
import { MyTeams } from '@/components/teams/MyTeams';

export const metadata: Metadata = { title: '乐团' };

export default async function TeamsPage({
  searchParams,
}: {
  searchParams: Promise<{ teamId?: string; rehearsal?: string }>;
}) {
  const { teamId, rehearsal } = await searchParams;
  return <MyTeams key={teamId} initialTeam={teamId} focus={rehearsal} />;
}
