import type { Homework, Review, Submission } from '../../lib/homework';
import { notificationMatches } from '../../lib/review-timing';

export function canReviewSubmission(
  latest: Pick<Submission, 'id' | 'homeworkId' | 'userId' | 'canReview'> | undefined,
  teacherId: string,
  homeworkId: string | undefined,
  submissionId: string,
) {
  return (
    latest?.canReview === true &&
    latest.id === submissionId &&
    Boolean(homeworkId) &&
    latest.homeworkId === homeworkId &&
    latest.userId !== teacherId
  );
}

export function reviewDestination(
  submission: Pick<Submission, 'id' | 'primaryCommentId' | 'mediaStatus'> | undefined,
  notice: { submissionId?: string; commentId?: string } | undefined,
  reviews: readonly Pick<Review, 'id' | 'anchor'>[],
  kind: Homework['kind'],
  opened: boolean,
) {
  const matched = Boolean(submission && notificationMatches(submission, notice));
  const target = matched
    ? reviews.find((review) => review.id === submission?.primaryCommentId)
    : undefined;
  const ms = target?.anchor?.startMs;
  const anchored = ms != null && Number.isSafeInteger(ms) && ms >= 0;
  return {
    matched,
    focusId: target?.id,
    loadMedia: kind !== 'CHECKIN' && submission?.mediaStatus === 'READY' && (opened || anchored),
  };
}

export function audioLifetime(expiresAt: string | undefined, now: number) {
  if (expiresAt == null) return null;
  const remaining = Date.parse(expiresAt) - now;
  return Number.isFinite(remaining) ? Math.max(0, remaining) : 0;
}

type Voice = Pick<Review, 'id' | 'audioFileId' | 'audioUrl' | 'expiresAt'>;

export function refreshedVoice(visible: readonly Voice[], original: Voice, now: number) {
  const row = visible.find(
    (entry) => entry.id === original.id && entry.audioFileId === original.audioFileId,
  );
  if (!row?.audioUrl || audioLifetime(row.expiresAt, now) === 0) return null;
  return { audioUrl: row.audioUrl, expiresAt: row.expiresAt };
}
