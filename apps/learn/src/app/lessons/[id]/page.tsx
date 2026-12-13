import type { Metadata } from 'next';
import { LessonView } from '@/components/lesson/LessonView';
import { lessonMetadata } from '@/lib/page-meta';

/** 标签页和分享卡片显示“课时名 · 课程名”（B4）；取不到时用默认标题 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ id: string }>;
}): Promise<Metadata> {
  const { id } = await params;
  return lessonMetadata(id);
}

export default async function LessonPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ course?: string; homework?: string; comment?: string }>;
}) {
  const [{ id }, { course, homework, comment }] = await Promise.all([params, searchParams]);
  return (
    <LessonView
      id={id}
      courseSlug={course}
      commentId={typeof comment === 'string' ? comment : undefined}
      homeworkId={typeof homework === 'string' ? homework : undefined}
    />
  );
}
