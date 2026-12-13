import { expect, it } from 'vitest';
import { consentReadiness } from './consentReadiness';

it('按流程独立检查当前发布快照，草稿、缺页和过期版本都不能标成可用', () => {
  const live = { currentVersion: 2, publishedAt: '2026-12-13', hasPublishedSnapshot: true };
  const rows = consentReadiness([]).flatMap((group) =>
    group.items.map(({ key }) => ({ key, ...live })),
  );
  expect(consentReadiness(rows).every((group) => !group.blocked)).toBe(true);
  const [registration, membership, guardian] = consentReadiness([
    rows[0]!,
    { ...rows[1]!, publishedAt: null },
    { ...rows[2]!, hasPublishedSnapshot: false },
    rows[4]!,
  ]);
  expect(registration?.items[1]?.problem?.[0]).toBe('未发布');
  expect(membership?.items.map((item) => item.problem?.[0])).toEqual([
    '缺少当前发布快照',
    '缺少页面',
  ]);
  expect(guardian?.blocked).toBe(false);
  expect(consentReadiness(rows.slice(0, 4)).map((g) => g.blocked)).toEqual([false, false, true]);
});
