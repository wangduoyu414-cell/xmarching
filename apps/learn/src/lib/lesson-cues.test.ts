import { describe, expect, it } from 'vitest';
import { nextQuizCue, parseQuizCues, parseTimelineV1 } from '@xmarching/timeline';
import { ApiError } from '@xmarching/api-types';
import {
  currentLessonSeat,
  lessonCueContext,
  lessonCueSeats,
  lessonCuePage,
  lessonTargetBeat,
  lessonStartBeat,
  playbackDenial,
  assignmentAtBeat,
  reviewedTarget,
  cueClock,
  checkedAnswers,
  answerPosition,
  completionExpected,
  playbackRevision,
  lessonPracticeTarget,
} from './lesson-cues';
import { personalCues } from '../components/studio/drill/personal-cues';

const receipt = {
  id: 'timeline-a',
  lessonId: 'lesson-a',
  status: 'PUBLISHED',
  version: 1,
  checksum: 'v1',
};
const access = {
  lessonId: 'lesson-a',
  actorId: 'learner-a',
  accessAllowed: true,
  playSucceeded: true,
  timelineSucceeded: true,
  receipt,
};
function timeline() {
  return parseTimelineV1({
    bpm: 120,
    field: { unit: 'm' },
    sets: [
      { id: 'A', count: 0 },
      { id: 'B', count: 8 },
    ],
    tracks: { performers: [{ id: 'seat-07', positions: { A: [0, 0], B: [8, 0] } }] },
  });
}

describe('authorized lesson cue sheet', () => {
  it('reports the new cue-only duration and revision together even while the lesson cache still has 4 seconds', () => {
    const fresh = playbackRevision(true, 4, { durationSec: 30, version: 7 });
    expect(fresh).toEqual({ durationSec: 30, timelineVersion: 7 });
    const request = {
      ...fresh,
      positionSec: answerPosition(0, fresh.durationSec * 1000, true, true),
      quizAnswers: [1],
    };
    expect(request.positionSec).toBe(30);
    const quizzes = parseQuizCues([
      {
        kind: 'QUIZ',
        atMs: 0,
        payload: [
          { key: 'question', value: '强拍？' },
          { key: 'options', value: '2|1' },
          { key: 'correctIndex', value: '1' },
        ],
      },
    ]);
    expect(completionExpected(request, quizzes)).toBe(true);
    expect(completionExpected({ ...request, positionSec: 4 }, quizzes)).toBe(false);
    for (const choice of [-1, 0])
      expect(completionExpected({ ...request, quizAnswers: [choice] }, quizzes)).toBe(false);
    expect(playbackRevision(false, 5, { durationSec: 2, version: 8 })).toEqual({
      durationSec: 5,
      timelineVersion: 8,
    });
    expect(completionExpected({ durationSec: 5, positionSec: 5 }, [])).toBe(true);
  });
  it('rejects both assignment and comment seeks after target withdrawal even if the same beat still exists', () => {
    const practiceTarget = { set: 'A', fromCount: 1, toCount: 8, targetCount: 4 };
    const point = { set: 'A', count: 6 };
    const withdrawn = { lesson: { targetAvailable: false }, practiceTarget };
    expect(lessonPracticeTarget(withdrawn)).toEqual({
      unavailable: true,
      target: undefined,
      reviewTarget: null,
    });
    expect(lessonPracticeTarget(withdrawn, point)).toEqual({
      unavailable: true,
      target: undefined,
      reviewTarget: null,
    });
    const allowed = { lesson: { targetAvailable: true }, practiceTarget };
    expect(lessonPracticeTarget(allowed, point).target?.targetCount).toBe(6);
    expect(lessonPracticeTarget(allowed).target?.targetCount).toBe(4);
    expect(
      lessonPracticeTarget({ lesson: { accessAllowed: false }, practiceTarget }, point).target,
    ).toBeUndefined();
  });
  it('only advances a standalone quiz on its last correct answer and retains the media clock otherwise', () => {
    expect(answerPosition(0, 16500, true, false)).toBe(0);
    expect(answerPosition(0, 16500, true, true)).toBe(17);
    expect(answerPosition(2200, 16500, false, false)).toBe(2.2);
    expect(answerPosition(2200, 16500, false, true)).toBe(2.2);
    expect(answerPosition(200, 200, false, true)).toBe(1);
  });
  it('keeps pending answer slots and does not pass a wrong answer or a seek to the last frame', () => {
    const cues = parseQuizCues(
      [0, 3100].map((atMs) => ({
        kind: 'QUIZ',
        atMs,
        payload: [
          { key: 'question', value: '拍号？' },
          { key: 'options', value: '4/4|3/4' },
        ],
      })),
    );
    const wrong = checkedAnswers(cues, { 'quiz-0': 1 });
    expect(wrong.answers).toEqual([1, -1]);
    expect(nextQuizCue(cues, cueClock(3090, 3090), wrong.solved)).toBe(cues[0]);
    const one = checkedAnswers(cues, { 'quiz-0': 0 });
    expect(nextQuizCue(cues, cueClock(3000, 3090), one.solved)).toBeUndefined();
    expect(nextQuizCue(cues, cueClock(3090, 3090), one.solved)).toBe(cues[1]);
    const all = checkedAnswers(cues, { 'quiz-1': 0, 'quiz-0': 0 });
    expect(nextQuizCue(cues, Infinity, all.solved)).toBeUndefined();
    expect(all.answers).toEqual([0, 0]);
  });
  it('returns from a reviewed assignment by its unique segment and relative beat only', () => {
    const data = { bpm: 120, segments: [{ id: 'A', from: 8, to: 16, type: 'exercise' }] };
    const target = { set: 'A', fromCount: 2, toCount: 6, targetCount: 2 };
    const point = { set: 'A', count: 4, startMs: 99999 };
    expect(reviewedTarget(point)).toBeNull();
    expect(lessonTargetBeat(data, reviewedTarget(point, target)!)).toBe(11);
    expect(assignmentAtBeat(data, 11)).toEqual({ set: 'A', count: 4 });
    expect(assignmentAtBeat(data, 7)).toBeNull();
    expect(assignmentAtBeat(data, 16)).toBeNull();
    expect(
      assignmentAtBeat(
        { ...data, segments: [...data.segments, { id: 'A', from: 16, to: 24, type: 'exercise' }] },
        11,
      ),
    ).toBeNull();
    for (const other of [
      { set: 'B' },
      { count: 7 },
      { count: 1 },
      { count: 3.5 },
      { count: undefined },
    ]) {
      expect(reviewedTarget({ ...point, ...other }, target)).toBeNull();
    }
  });
  it('starts on a verified target before resuming at original tempo and replays completed material', () => {
    const scene = { bpm: 96, totalBeats: 32 };
    expect(lessonStartBeat(scene, 10)).toBe(16);
    expect(lessonStartBeat(scene, 10, 0)).toBe(0);
    expect(lessonStartBeat(scene, 10, 31)).toBe(31);
    expect(lessonStartBeat(scene, 10, null)).toBe(16);
    expect(lessonStartBeat(scene, 10, 32)).toBe(16);
    for (const time of [0, -3, 20, 21, Infinity, NaN]) expect(lessonStartBeat(scene, time)).toBe(0);
  });
  it('distinguishes loss of playback access from transient reporting failures', () => {
    expect(playbackDenial(new ApiError(409, 'PLAYBACK_TAKEN_OVER', ''))).toContain('其他窗口');
    expect(playbackDenial(new ApiError(403, 'FORBIDDEN', ''))).toBeTruthy();
    expect(playbackDenial(new ApiError(401, 'UNAUTHENTICATED', ''))).toBeTruthy();
    expect(playbackDenial(new ApiError(404, 'NOT_FOUND', ''))).toBeTruthy();
    expect(playbackDenial(new ApiError(0, 'NETWORK_ERROR', ''))).toBeNull();
    expect(playbackDenial(new Error('network'))).toBeNull();
  });

  it('requires both current playback permission and an authorized published timeline for this lesson', () => {
    expect(lessonCueContext(access)).not.toBeNull();
    for (const denied of [
      { accessAllowed: false },
      { playSucceeded: false },
      { timelineSucceeded: false },
    ])
      expect(lessonCueContext({ ...access, ...denied })).toBeNull();
    expect(lessonCueContext({ ...access, receipt: { ...receipt, status: 'DRAFT' } })).toBeNull();
    expect(lessonCueContext({ ...access, lessonId: 'different-lesson' })).toBeNull();
    expect(lessonCueContext({ ...access, timelineId: 'old-version' })).toBeNull();
  });
  it('withdrawal/read failure never reuses a retained timeline cache', () => {
    const cached = { ...access, receipt };
    expect(lessonCueContext({ ...cached, timelineSucceeded: false })).toBeNull();
    expect(lessonCueContext({ ...cached, accessAllowed: false })).toBeNull();
  });
  it('does not invent or match missing, blank, duplicate or similar seat identities', () => {
    const scene = timeline();
    expect(lessonCueSeats(scene)).toEqual(['seat-07']);
    expect(currentLessonSeat(null, 'a', lessonCueSeats(scene))).toBeNull();
    expect(
      currentLessonSeat({ context: 'a', id: 'seat-7', from: 0 }, 'a', lessonCueSeats(scene)),
    ).toBeNull();
    scene.performers[0]!.id = '';
    expect(lessonCueSeats(scene)).toEqual([]);
    scene.performers[0]!.id = 'seat-07';
    scene.performers.push(scene.performers[0]!);
    expect(lessonCueSeats(scene)).toEqual([]);
    scene.performers = [];
    expect(lessonCueSeats(scene)).toEqual([]);
  });
  it('keeps the final beat on its page and locates only a unique verified segment', () => {
    expect(lessonCuePage(16, 32)).toEqual({ count: 17, from: 0 });
    expect(lessonCuePage(32, 32)).toEqual({ count: 32, from: 0 });
    expect(lessonCuePage(32, 64)).toEqual({ count: 33, from: 32 });
    const target = { set: 'A', fromCount: 3, targetCount: 5, toCount: 8, bpm: 80 };
    const segment = { id: 'A', from: 8, to: 16, type: 'exercise' };
    const data = { bpm: 120, segments: [segment] };
    expect(lessonTargetBeat(data, target)).toEqual(12);
    expect(lessonTargetBeat(data, { ...target, set: 'a' })).toBeNull();
    expect(lessonTargetBeat(data, { ...target, toCount: 9 })).toBeNull();
    expect(lessonTargetBeat({ bpm: 120, sets: timeline().sets }, target)).toBeNull();
    expect(
      lessonTargetBeat({ ...data, segments: [segment, { ...segment, from: 16, to: 24 }] }, target),
    ).toBeNull();
  });
  it('resets selected seats and page offsets across lessons, accounts or timeline revisions', () => {
    const context = lessonCueContext(access)!;
    const selected = { context, id: 'seat-07', from: 32 };
    expect(currentLessonSeat(selected, context, ['seat-07'])).toEqual(selected);
    for (const changed of [
      { ...access, actorId: 'learner-b' },
      { ...access, lessonId: 'lesson-b', receipt: { ...receipt, lessonId: 'lesson-b' } },
      { ...access, receipt: { ...receipt, version: 2, checksum: 'v2' } },
    ])
      expect(currentLessonSeat(selected, lessonCueContext(changed)!, ['seat-07'])).toBeNull();
  });
  it('uses the existing sampler, and leaves no-position or partial-position material as a fallback', () => {
    const scene = timeline();
    expect(personalCues(scene, 'seat-07').rows[4]).toMatchObject({
      x: 4,
      z: 0,
      direction: 'X 增大',
    });
    delete scene.performers[0]!.positions.B;
    expect(personalCues(scene, 'seat-07').incomplete).toBe(true);
    scene.sets = [];
    expect(lessonCueSeats(scene)).toEqual([]);
    expect(
      lessonCueSeats(
        parseTimelineV1({ bpm: 120, segments: [{ from: 0, to: 8, type: 'MARK_TIME' }] }),
      ),
    ).toEqual([]);
  });
});
