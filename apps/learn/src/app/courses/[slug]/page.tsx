import type { Metadata } from 'next';
import { CourseDetailView } from '@/components/courses/CourseDetailView';
import { courseMetadata } from '@/lib/page-meta';

/** 标签页和分享卡片显示课程名（B4）；取不到时用默认标题 */
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  return courseMetadata(slug);
}

export default async function CourseDetailPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <CourseDetailView slug={slug} />;
}
