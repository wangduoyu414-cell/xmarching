import { summarizeLive } from '../src/domain/ecosystem/live-summary';
test('live summary separates attendance, self-reported completion and answered weak skills', () => {
  const r = summarizeLive(
    'room',
    [
      { checkedIn: true, followAlongCompletion: 80, quizResults: [{ id: 'beat', correct: false }] },
      { checkedIn: false, followAlongCompletion: 100, quizResults: [] },
    ],
    [{ id: 'beat', question: 'Beat', options: ['3', '4'], correctIndex: 1, skillCode: 'beat' }],
  );
  expect(r).toMatchObject({
    participants: 2,
    attendanceRate: 50,
    completionRate: 50,
    weakSkills: [{ skillCode: 'beat', answered: 1, incorrect: 1, incorrectRate: 100 }],
  });
  expect(summarizeLive('empty', [], [])).toMatchObject({
    attendanceRate: 0,
    completionRate: 0,
    weakSkills: [],
  });
});
