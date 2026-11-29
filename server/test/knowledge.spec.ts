import {
  knowledgeItems,
  knowledgeSlug,
  preseasonPublishAt,
} from '../src/domain/ecosystem/knowledge';
test('knowledge slugs remain safe path segments', () => {
  expect(knowledgeSlug('eight-beat')).toBe('eight-beat');
  for (const value of ['../private', 'a/b', 'a?key=1', 'A B', ''])
    expect(() => knowledgeSlug(value)).toThrow();
});
test('topic items preserve order and reject duplicate targets', () => {
  const card = { targetType: 'CARD' as const, targetId: 'card', sort: 2 },
    course = { targetType: 'COURSE' as const, targetId: 'course', sort: 1 };
  expect(knowledgeItems([card, course])).toEqual([course, card]);
  expect(() => knowledgeItems([card, card])).toThrow();
});
test('preseason availability begins six weeks before the event', () => {
  expect(preseasonPublishAt(new Date('2027-07-01T09:00:00+08:00')).toISOString()).toBe(
    '2027-05-20T01:00:00.000Z',
  );
});
