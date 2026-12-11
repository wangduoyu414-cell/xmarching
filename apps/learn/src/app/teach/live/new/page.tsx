import type { Metadata } from 'next';
import { LiveScheduleNew } from '@/components/teach/LiveScheduleForm';

export const metadata: Metadata = { title: '安排直播' };

/** ?team=ID 或 ?camp=ID：默认给哪个乐团或学习营排 */
export default async function LiveNewPage({
  searchParams,
}: {
  searchParams: Promise<{ team?: string; camp?: string }>;
}) {
  const { team, camp } = await searchParams;
  return <LiveScheduleNew teamId={team} campId={camp} />;
}
