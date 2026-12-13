import { BizException } from '../../common/errors/biz.exception';
import type { Lesson, LessonTimeline } from '../../generated/prisma/client';
import type { StoredVideo } from '../review/review.dto';
import type { TimelineCueDto } from '../ecosystem/learning.dto';
import type { TimelineData } from './timeline';

type Media = Pick<Lesson, 'kind' | 'durationSec' | 'video'>;
type Published = Pick<LessonTimeline, 'cues' | 'version'>;
export const videoKind = (kind: string) => kind === 'VIDEO' || kind === 'LIVE_REPLAY';
function sourceSeconds(video: unknown) {
  const value = (video as StoredVideo | null)?.durationSec;
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null;
}
export function videoSeconds(video: unknown) {
  const value = sourceSeconds(video);
  return value ? Math.ceil(value) : null;
}
export function lessonSeconds(lesson: Media) {
  return (videoKind(lesson.kind) ? videoSeconds(lesson.video) : null) ?? lesson.durationSec;
}

// Stored V1 quizzes are public self-checks. Read legacy delimited options as well as JSON.
function answerOf(cue: TimelineCueDto) {
  const values = new Map(cue.payload?.map(({ key, value }) => [key, value]));
  if (!values.get('question')?.trim()) return null;
  const raw = values.get('options') ?? '';
  let options: unknown;
  try {
    options = JSON.parse(raw);
  } catch {
    options = raw.split(/[|,]/);
  }
  if (!Array.isArray(options) || options.length < 2 || options.length > 200) return null;
  const labels = options.map((v) => (typeof v === 'string' ? v.trim() : ''));
  const index = (values.get('correctIndex') ?? '0').trim();
  if (
    labels.includes('') ||
    new Set(labels).size !== labels.length ||
    !/^\d+$/.test(index) ||
    Number(index) >= labels.length
  )
    return null;
  return Number(index);
}
function quizKeys(cues: Published['cues']) {
  return (Array.isArray(cues) ? (cues as unknown as TimelineCueDto[]) : [])
    .filter((cue) => cue?.kind === 'QUIZ')
    .map(answerOf);
}
export function hasQuestions(timeline: Pick<Published, 'cues'>) {
  return quizKeys(timeline.cues).some((k) => k !== null);
}
export function visibleCues(cues: Published['cues']) {
  return (
    hasQuestions({ cues }) ||
    (Array.isArray(cues) &&
      (cues as unknown as TimelineCueDto[]).some(
        (cue) =>
          cue.kind === 'TEXT' &&
          !!(cue.label?.trim() || cue.payload?.some((p) => p.key === 'text' && p.value.trim())),
      ))
  );
}
export function answeredPublishedQuestions(
  timeline: Published,
  input: { timelineVersion?: number; quizAnswers?: number[] },
) {
  const keys = quizKeys(timeline.cues).filter((k) => k !== null);
  if (!keys.length)
    return input.timelineVersion == null || timeline.version === input.timelineVersion;
  return (
    input.timelineVersion === timeline.version &&
    input.quizAnswers?.length === keys.length &&
    keys.every((k, i) => input.quizAnswers?.[i] === k)
  );
}
function invalid(reason: string): never {
  throw new BizException('VALIDATION_FAILED', 400, { field: 'timeline', reason });
}
export function publishedSeconds(
  lesson: Media,
  timeline: Pick<LessonTimeline, 'cues' | 'data' | 'durationSec'>,
) {
  const cues = timeline.cues as unknown as TimelineCueDto[];
  const keys = quizKeys(timeline.cues);
  if (keys.includes(null) || (lesson.kind === 'QUIZ' && !keys.length)) invalid('INVALID_QUIZ');
  if (!timeline.data && !visibleCues(timeline.cues)) invalid('EMPTY_TIMELINE');
  const video = videoKind(lesson.kind);
  const source = timeline.data as unknown as TimelineData | null;
  const lastBeat = source
    ? Math.max(
        0,
        ...(source.segments ?? []).map((s) => s.to),
        ...(source.sets ?? []).map((s) => s.count),
      )
    : 0;
  const seconds = video
    ? sourceSeconds(lesson.video)
    : lastBeat && source
      ? (lastBeat * 60) / source.bpm
      : timeline.durationSec || (keys.length ? 1 : 0);
  if (!seconds) invalid(video ? 'VIDEO_DURATION_REQUIRED' : 'EMPTY_TIMELINE');
  if ((video || lastBeat) && cues.some((cue) => cue.atMs >= seconds * 1000))
    invalid('CUE_OUT_OF_RANGE');
  return Math.ceil(seconds);
}
