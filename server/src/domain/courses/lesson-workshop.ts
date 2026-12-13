import type { Lesson, Prisma } from '../../generated/prisma/client';
import { BizException } from '../../common/errors/biz.exception';
import type { LessonLearningInputDto } from './curriculum.dto';
import { publishedSeconds, videoKind, videoSeconds } from './lesson-interactions';

export type TeachingInput = Omit<LessonLearningInputDto, 'summary' | 'version'>;

// Both editing routes use the same settings and the same locked lesson. The catalogue
// remains responsible for title, translations, cover, optimistic version and audit.
export async function teachingFields(
  tx: Prisma.TransactionClient,
  courseId: string,
  old: Lesson | null,
  input: TeachingInput,
) {
  const course = await tx.course.findFirst({
    where: { id: courseId, deletedAt: null },
    select: { learnAccess: true },
  });
  if (!course?.learnAccess)
    throw new BizException('INVALID_STATE_TRANSITION', 422, { reason: 'CONFIGURE_COURSE_FIRST' });
  if (old?.liveSessionId && input.kind !== old.kind)
    throw new BizException('INVALID_STATE_TRANSITION', 422, { reason: 'LIVE_REPLAY_FIXED' });
  if (input.stageId && !(await tx.courseStage.count({ where: { id: input.stageId, courseId } })))
    throw new BizException('VALIDATION_FAILED', 400, { field: 'stageId' });
  const sameKind = old?.kind === input.kind;
  let durationSec = input.durationSec ?? (sameKind ? old.durationSec : null);
  if (videoKind(input.kind)) durationSec = videoSeconds(old?.video) ?? durationSec;
  if (old?.timelineId && !sameKind && (!videoKind(input.kind) || videoSeconds(old.video))) {
    const timeline = await tx.lessonTimeline.findFirst({
      where: { id: old.timelineId, lessonId: old.id, status: 'PUBLISHED' },
      select: { durationSec: true, data: true, cues: true },
    });
    if (timeline) durationSec = publishedSeconds({ ...old, kind: input.kind }, timeline);
  } else if (old?.timelineId && !videoKind(input.kind)) {
    durationSec = old.durationSec;
  }
  const lines = (values: string[]) => values.map((v) => v.trim()).filter(Boolean);
  return {
    kind: input.kind,
    stageId: input.stageId === undefined ? (old?.stageId ?? null) : input.stageId,
    durationSec,
    ...(input.tips ? { tips: lines(input.tips) } : {}),
    ...(input.mistakes ? { mistakes: lines(input.mistakes) } : {}),
  };
}
