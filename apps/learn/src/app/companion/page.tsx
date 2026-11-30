import type { Metadata } from 'next';
import { CompanionView } from '@/components/companion/CompanionView';

export const metadata: Metadata = { title: 'AI 伴学' };

export default async function CompanionPage({
  searchParams,
}: {
  searchParams: Promise<{ lessonId?: string }>;
}) {
  const { lessonId } = await searchParams;
  return <CompanionView initialLessonId={lessonId} />;
}
