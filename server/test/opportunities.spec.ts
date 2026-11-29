import {
  applicationTransition,
  educationalOpportunity,
  equipmentOpportunity,
  opportunityDates,
} from '../src/domain/ecosystem/opportunity-rules';
test('commercial classification and recruitment date boundaries', () => {
  for (const type of ['USED_EQUIPMENT', 'RENTAL_EQUIPMENT']) {
    expect(equipmentOpportunity(type)).toBe(true);
    expect(educationalOpportunity(type)).toBe(false);
  }
  expect(equipmentOpportunity('COMMERCIAL_GIG')).toBe(false);
  expect(educationalOpportunity('COMMERCIAL_GIG')).toBe(false);
  expect(educationalOpportunity('PARADE')).toBe(false);
  expect(educationalOpportunity('BAND_RECRUIT')).toBe(true);
  const now = new Date('2026-11-28T00:00:00Z');
  expect(() =>
    opportunityDates(new Date(+now + 2000), new Date(+now + 3000), new Date(+now + 1000), now),
  ).not.toThrow();
  expect(() =>
    opportunityDates(new Date(+now + 2000), new Date(+now + 3000), new Date(+now + 2500), now),
  ).toThrow();
  expect(() => opportunityDates(new Date(+now + 2000), new Date(+now + 3000), now, now)).toThrow();
});
test('accepted applicant can withdraw, organizer cannot silently reverse acceptance', () => {
  expect(applicationTransition('SUBMITTED', 'ACCEPT')).toBe('ACCEPTED');
  expect(applicationTransition('ACCEPTED', 'WITHDRAW')).toBe('WITHDRAWN');
  expect(() => applicationTransition('ACCEPTED', 'DECLINE')).toThrow();
  expect(() => applicationTransition('WITHDRAWN', 'ACCEPT')).toThrow();
});
