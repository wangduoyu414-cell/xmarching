import {
  answeredPublishedQuestions,
  lessonSeconds,
  publishedSeconds,
  visibleCues,
} from '../src/domain/courses/lesson-interactions';

const video = { kind: 'VIDEO', durationSec: 4, video: { durationSec: 95.25 } } as const;
const quiz = { kind: 'QUIZ', durationSec: null, video: null } as const;
const tip = { kind: 'TEXT', label: '先看指挥', atMs: 2000 };
const question = (options = '["一","二"]', correctIndex = '1', title = '从第几拍开始？') => ({
  kind: 'QUIZ',
  atMs: 0,
  payload: [
    { key: 'question', value: title },
    { key: 'options', value: options },
    { key: 'correctIndex', value: correctIndex },
  ],
});
const draft = { durationSec: 4, data: null, cues: [tip] };

test('a video keeps its own duration and cues must start strictly before the source ends', () => {
  expect(lessonSeconds(video)).toBe(96);
  expect(publishedSeconds(video, draft)).toBe(96);
  expect(publishedSeconds(video, { ...draft, cues: [{ ...tip, atMs: 95249 }] })).toBe(96);
  expect(() => publishedSeconds(video, { ...draft, cues: [{ ...tip, atMs: 95250 }] })).toThrow();
  expect(() => publishedSeconds({ ...video, video: null }, draft)).toThrow();
});

test('unrenderable cues and incomplete quizzes cannot be published', () => {
  expect(visibleCues([{ kind: 'POSE', atMs: 0 }])).toBe(false);
  expect(() => publishedSeconds(video, { ...draft, cues: [{ kind: 'POSE', atMs: 0 }] })).toThrow();
  expect(() => publishedSeconds(quiz, draft)).toThrow();
  for (const invalid of [
    question('a|a'),
    question('a| '),
    question('a|b', '2'),
    question('a|b', '0', ' '),
  ]) {
    expect(() => publishedSeconds(quiz, { ...draft, cues: [invalid] })).toThrow();
  }
  expect(publishedSeconds(quiz, { ...draft, cues: [question()], durationSec: 0 })).toBe(1);
});

test('self checks require all ordered answers to the currently published revision', () => {
  const published = { version: 7, cues: [question(), tip, question('a|b', '0')] };
  const answer = { timelineVersion: 7, quizAnswers: [1, 0] };
  expect(answeredPublishedQuestions(published, answer)).toBe(true);
  expect(answeredPublishedQuestions(published, { ...answer, timelineVersion: 6 })).toBe(false);
  for (const quizAnswers of [[1], [0, 1], [1, -1], [1, 0, 0]]) {
    expect(answeredPublishedQuestions(published, { ...answer, quizAnswers })).toBe(false);
  }
  expect(answeredPublishedQuestions({ version: 7, cues: [tip] }, {})).toBe(true);
  expect(answeredPublishedQuestions({ version: 7, cues: [tip] }, { timelineVersion: 6 })).toBe(
    false,
  );
});

test('beat sheet duration comes from the final beat, not the end of an overlay', () => {
  const drill = { ...quiz, kind: 'DRILL_3D' } as const;
  const timeline = {
    ...draft,
    durationSec: 12,
    data: { bpm: 120, segments: [{ id: 'A', from: 0, to: 8 }] },
  };
  expect(publishedSeconds(drill, timeline)).toBe(4);
  expect(() => publishedSeconds(drill, { ...timeline, cues: [{ ...tip, atMs: 4000 }] })).toThrow();
});
