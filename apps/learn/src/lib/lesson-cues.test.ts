import { describe, expect, it } from 'vitest';
import { parseTimelineV1 } from '@xmarching/timeline';
import { currentLessonSeat, lessonCueContext, lessonCueSeats } from './lesson-cues';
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
