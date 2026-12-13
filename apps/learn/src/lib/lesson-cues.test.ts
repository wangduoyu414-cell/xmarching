import { describe, expect, it } from 'vitest';
import { parseTimelineV1 } from '@xmarching/timeline';
import { ApiError } from '@xmarching/api-types';
import {
  currentLessonSeat,
  lessonCueContext,
  lessonCueSeats,
  lessonCuePage,
  lessonTargetBeat,
  lessonStartBeat,
  playbackDenial,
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
