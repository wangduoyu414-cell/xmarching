import { inquiryTransition, resultsWindow } from '../src/domain/ecosystem/results-rules';
import { cooldownReview } from '../src/domain/ecosystem/community-rules';
test('cooldown and inquiry deadlines close exactly at their boundary; judge names require review', () => {
  const start = new Date('2026-11-01T00:00:00Z');
  expect(resultsWindow(null, 72, 7, start).submissionOpen).toBe(false);
  expect(resultsWindow(start, 72, 7, new Date(+start - 1)).cooldownActive).toBe(false);
  expect(resultsWindow(start, 72, 7, new Date(+start + 72 * 3600000))).toMatchObject({
    cooldownActive: false,
    submissionOpen: true,
  });
  expect(resultsWindow(start, 72, 7, new Date(+start + 7 * 86400000)).submissionOpen).toBe(false);
  expect(cooldownReview('林老师的意见', start, 72, start, ['林老师'])).toBe(true);
  expect(cooldownReview('合奏练习', start, 72, start, ['林老师'])).toBe(false);
});
test('only pending inquiries can be answered or rejected, and only answered inquiries close', () => {
  expect(inquiryTransition('SUBMITTED', 'ACCEPT')).toBe('ACCEPTED');
  expect(inquiryTransition('ACCEPTED', 'ANSWER')).toBe('ANSWERED');
  expect(inquiryTransition('ANSWERED', 'CLOSE')).toBe('CLOSED');
  for (const s of ['ANSWERED', 'CLOSED', 'REJECTED'])
    expect(() => inquiryTransition(s, 'ANSWER')).toThrow();
  expect(() => inquiryTransition('SUBMITTED', 'CLOSE')).toThrow();
});
