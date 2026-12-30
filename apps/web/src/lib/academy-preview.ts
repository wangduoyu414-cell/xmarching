import { formationCandidateSlugs, formationTrial } from './academy-catalog';
import { getCourse } from './api';
import type { CourseCatalog, HomeView } from './types';

export async function findFormationPreview(
  locale: string,
  catalog: CourseCatalog | null,
  lesson: NonNullable<HomeView['contentDoors']>['recommendedLesson'] | undefined,
) {
  const candidates = formationCandidateSlugs(catalog?.courses, lesson?.courseSlug);
  for (const slug of candidates) {
    const course = await getCourse(locale, slug).catch(() => null);
    if (course?.slug !== slug) continue;
    const preview = formationTrial(course, lesson?.id);
    if (preview) return preview;
  }
}
