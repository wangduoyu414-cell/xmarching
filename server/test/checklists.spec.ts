import { checklistDate, checklistDependencies } from '../src/domain/ecosystem/checklists';
test('lead dates use the event date in Beijing across month and leap-day boundaries', () => {
  expect(checklistDate(new Date('2028-02-29T18:00:00Z'), 1).toISOString()).toBe(
    '2028-02-29T00:00:00.000Z',
  );
  expect(checklistDate(new Date('2027-01-01T02:00:00Z'), 30).toISOString()).toBe(
    '2026-12-02T00:00:00.000Z',
  );
  expect(() => checklistDate(new Date(), -1)).toThrow();
});
test('template dependencies reject missing, disabled and cyclic prerequisites', () => {
  const a = { itemKey: 'a', dependsOn: [], enabled: true },
    b = { itemKey: 'b', dependsOn: ['a'], enabled: true };
  expect(() => checklistDependencies([a, b])).not.toThrow();
  expect(() => checklistDependencies([b])).toThrow();
  expect(() => checklistDependencies([{ ...a, enabled: false }, b])).toThrow();
  expect(() => checklistDependencies([{ ...a, dependsOn: ['b'] }, b])).toThrow();
});
