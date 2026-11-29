import type { Metadata } from 'next';
import { TeachHome } from '@/components/teach/TeachHome';

export const metadata: Metadata = { title: '工作台' };

/** ?team=ID 或 ?camp=ID：直接选中对应的乐团或学习营 */
export default async function TeachPage({
  searchParams,
}: {
  searchParams: Promise<{ team?: string; camp?: string }>;
}) {
  const { team, camp } = await searchParams;
  return <TeachHome initial={team ? `TEAM:${team}` : camp ? `CAMP:${camp}` : undefined} />;
}
