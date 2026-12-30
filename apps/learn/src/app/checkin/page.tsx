import { teachingTarget, type TeachingParams } from '@/lib/teach';
import type { Metadata } from 'next';
import { CheckInView } from '@/components/checkin/CheckInView';

export const metadata: Metadata = { title: '打卡与印章册' };

/** ?team=ID 或 ?camp=ID：从作业页过来时，直接选中对应的乐团或学习营 */
export default async function CheckInPage({
  searchParams,
}: {
  searchParams: Promise<TeachingParams & { homework?: string | string[] }>;
}) {
  const params = await searchParams;
  const initial = teachingTarget(params);
  const homework = typeof params.homework === 'string' ? params.homework : undefined;
  return (
    <CheckInView
      key={JSON.stringify([initial, homework])}
      initial={initial}
      homeworkId={homework}
    />
  );
}
