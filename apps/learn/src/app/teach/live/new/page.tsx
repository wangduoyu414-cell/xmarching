import type { Metadata } from 'next';
import { LiveScheduleNew } from '@/components/teach/LiveScheduleForm';
import { teachingTarget, type TeachingParams } from '@/lib/teach';

export const metadata: Metadata = { title: '安排直播' };

/** ?team=ID 或 ?camp=ID：默认给哪个乐团或学习营排 */
export default async function LiveNewPage({
  searchParams,
}: {
  searchParams: Promise<TeachingParams>;
}) {
  return <LiveScheduleNew initial={teachingTarget(await searchParams)} />;
}
