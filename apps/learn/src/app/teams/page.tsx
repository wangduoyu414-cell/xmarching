import type { Metadata } from 'next';
import { MyTeams } from '@/components/teams/MyTeams';

export const metadata: Metadata = { title: '乐团' };

export default function TeamsPage() {
  return <MyTeams />;
}
