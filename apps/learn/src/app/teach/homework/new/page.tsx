import type { Metadata } from 'next';
import { HomeworkNew } from '@/components/teach/HomeworkNew';
import { teachingTarget, type TeachingParams } from '@/lib/teach';

export const metadata: Metadata = { title: '布置作业' };

export default async function HomeworkNewPage({
  searchParams,
}: {
  searchParams: Promise<TeachingParams>;
}) {
  return <HomeworkNew initial={teachingTarget(await searchParams)} />;
}
