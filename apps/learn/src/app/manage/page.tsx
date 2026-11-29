import type { Metadata } from 'next';
import { ManageHome } from '@/components/manage/ManageHome';

export const metadata: Metadata = { title: '学校与乐团管理' };

/** ?team=ID、?school=ID：直接选中对应的乐团或学校 */
export default async function ManagePage({
  searchParams,
}: {
  searchParams: Promise<{ team?: string; school?: string }>;
}) {
  const { team, school } = await searchParams;
  return <ManageHome initial={team ? `TEAM:${team}` : school ? `SCHOOL:${school}` : undefined} />;
}
