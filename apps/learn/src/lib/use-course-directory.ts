import { useQuery } from '@tanstack/react-query';
import { api, call } from './client';
import { courseLessons } from './course-access';

/** 课程页和课时侧栏共用同一份目录和授权结果，避免换账号或跨页时入口不一致。 */
export function useCourseDirectory(slug: string | undefined, userId?: string) {
  const course = useQuery({
    queryKey: ['course', slug, userId],
    queryFn: ({ signal }) =>
      call(() => api.GET('/api/v1/courses/{slug}', { params: { path: { slug: slug! } }, signal })),
    enabled: Boolean(slug),
  });
  const id = course.data?.id;
  const stages = useQuery({
    queryKey: ['course-stages', id, userId],
    queryFn: ({ signal }) =>
      call(() => api.GET('/api/v1/courses/{id}/stages', { params: { path: { id: id! } }, signal })),
    enabled: Boolean(id && course.data?.learning?.stageIds.length),
  });
  const lessons = course.data ? courseLessons(course.data, stages.data) : [];
  return { course, stages, lessons };
}
