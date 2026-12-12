import type { Course, Lesson } from '../../generated/prisma/client';

export type CatalogMetadata = {
  courseId: string;
  coverId: string | null;
  timelineCount: number | bigint;
};

type CatalogLesson = Pick<Lesson, 'kind' | 'durationSec' | 'video' | 'tips' | 'mistakes'>;

function decoded(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function hasText(value: unknown) {
  const data = decoded(value);
  if (typeof data === 'string') return !!data.trim();
  return (
    !!data &&
    typeof data === 'object' &&
    Object.values(data).some((entry) => typeof entry === 'string' && !!entry.trim())
  );
}

function hasGuidance(value: unknown) {
  const data = decoded(value);
  return Array.isArray(data) && data.some(hasText);
}

/**
 * The public catalog uses the per-course E4 result. The three-course minimum
 * applies to the release as a whole. Playback has its own access/ready checks.
 * catalog-readiness.spec.ts runs these fixtures through the E4 script as well.
 */
export function courseCatalogReady(
  course: Pick<Course, 'level' | 'summary'>,
  lessons: readonly CatalogLesson[],
  metadata: CatalogMetadata | undefined,
  provider: string,
) {
  if (
    !metadata?.coverId ||
    Number(metadata.timelineCount) < 1 ||
    !hasText(course.level) ||
    !hasText(course.summary)
  )
    return false;
  const videos = new Set<string>();
  for (const lesson of lessons) {
    if (lesson.kind !== 'VIDEO' && lesson.kind !== 'LIVE_REPLAY') continue;
    const video = decoded(lesson.video) as Record<string, unknown> | null;
    const seconds = Number(video?.durationSec);
    // Even a small duration mismatch is an anomaly in the E4 report.
    if (
      video?.status !== 'READY' ||
      video.provider !== provider ||
      typeof video.videoId !== 'string' ||
      !video.videoId.trim() ||
      !Number.isFinite(seconds) ||
      seconds < 30 ||
      Number(lesson.durationSec) !== seconds
    )
      return false;
    if (lesson.kind === 'LIVE_REPLAY') continue;
    if (
      seconds < 60 ||
      seconds > 180 ||
      videos.has(video.videoId) ||
      !hasGuidance(lesson.tips) ||
      !hasGuidance(lesson.mistakes)
    )
      return false;
    videos.add(video.videoId);
  }
  return videos.size >= 5;
}
