import { assessmentMetrics } from '../src/domain/courses/assessments';
import { cameraGuardianRequired } from '../src/domain/courses/assessment-access';
test('assessment metrics accept bounded numbers and reject frames, duplicates and invalid values', () => {
  expect(assessmentMetrics('RHYTHM', [{ key: 'meanOffsetMs', value: '-25.5' }])).toEqual([
    { key: 'meanOffsetMs', value: '-25.5' },
  ]);
  for (const fields of [
    [{ key: 'frames', value: '[]' }],
    [{ key: 'sampleCount', value: 'NaN' }],
    [{ key: 'sampleCount', value: '1.5' }],
    [
      { key: 'durationSeconds', value: '1' },
      { key: 'durationSeconds', value: '2' },
    ],
  ])
    expect(() => assessmentMetrics('POSE', fields)).toThrow();
});
test('camera consent uses the fourteenth birthday and treats unknown minors conservatively', () => {
  const date = new Date('2026-11-29T00:00:00Z');
  expect(cameraGuardianRequired({ birthDate: new Date('2012-11-29'), isMinor: true }, date)).toBe(
    false,
  );
  expect(cameraGuardianRequired({ birthDate: new Date('2012-11-30'), isMinor: true }, date)).toBe(
    true,
  );
  expect(cameraGuardianRequired({ birthDate: null, isMinor: true }, date)).toBe(true);
});
