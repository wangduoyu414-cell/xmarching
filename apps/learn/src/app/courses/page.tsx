import type { Metadata } from 'next';
import { CourseList } from '@/components/courses/CourseList';

export const metadata: Metadata = { title: '课程' };

export default function CoursesPage() {
  return <CourseList />;
}
