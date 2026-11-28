import type { Metadata } from 'next';
import { CheckInView } from '@/components/checkin/CheckInView';

export const metadata: Metadata = { title: '打卡与印章册' };

/** ?team=ID 或 ?camp=ID：从作业页过来时，直接选中对应的乐团或学习营 */
export default async function CheckInPage({
  searchParams,
}: {
  searchParams: Promise<{ team?: string; camp?: string }>;
}) {
  const { team, camp } = await searchParams;
  return <CheckInView initial={team ? `TEAM:${team}` : camp ? `CAMP:${camp}` : undefined} />;
}
