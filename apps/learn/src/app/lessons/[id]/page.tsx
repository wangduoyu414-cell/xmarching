import { LessonView } from '@/components/lesson/LessonView';

export default async function LessonPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ course?: string }>;
}) {
  const [{ id }, { course }] = await Promise.all([params, searchParams]);
  return <LessonView id={id} courseSlug={course} />;
}
