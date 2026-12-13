import type { Metadata } from 'next';
import { HomeworkNew } from '@/components/teach/HomeworkNew';
import { teachingTarget, type TeachingParams } from '@/lib/teach';
import { lessonPreset, type LessonPreset } from '@/lib/homework-lesson';

export const metadata: Metadata = { title: '布置作业' };

export default async function HomeworkNewPage({
  searchParams,
}: {
  searchParams: Promise<TeachingParams & Partial<Record<keyof LessonPreset, string | string[]>>>;
}) {
  const params = await searchParams;
  return <HomeworkNew initial={teachingTarget(params)} preset={lessonPreset(params)} />;
}
