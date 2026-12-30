import { expect, it } from 'vitest';
import {
  assignmentAudience,
  audienceReady,
  sameAudience,
  teachingSections,
} from './homework-audience';

it('声部按当前乐团的在团学员列出，包含队长和声部长，过滤教师、毕业和未绑定账号的档案', () => {
  const at = Date.parse('2026-12-31T16:00:00Z');
  const row = {
    teamId: 'A',
    userId: 'a',
    role: 'MEMBER',
    status: 'CONFIRMED',
    sectionCode: 'BRASS',
    createdAt: '2026-12-20T00:00:00Z',
  } as const;
  const choices = teachingSections(
    [
      row,
      { ...row, userId: 'b', role: 'LEADER', sectionCode: 'GUARD' },
      { ...row, userId: 'c', role: 'SECTION_LEADER', sectionCode: 'DRUM', sectionName: '行进小鼓' },
      { ...row, role: 'TEACHER', sectionCode: 'TEACH' },
      { ...row, role: 'COACH', sectionCode: 'COACH' },
      { ...row, status: 'LEFT', sectionCode: 'LEFT' },
      { ...row, status: 'INVITED', sectionCode: 'INVITED' },
      { ...row, graduatedAt: row.createdAt, sectionCode: 'GRAD' },
      { ...row, toYear: 2026, sectionCode: 'PAST' },
      { ...row, fromYear: 2028, sectionCode: 'FUTURE' },
      { ...row, teamId: 'B', sectionCode: 'OTHER' },
      { ...row, userId: undefined, sectionCode: 'UNLINKED' },
      { ...row, createdAt: '2027-12-31T16:00:00Z', sectionCode: 'TOMORROW' },
    ],
    'A',
    at,
  );
  expect([...choices]).toEqual([
    ['BRASS', 'BRASS'],
    ['GUARD', 'GUARD'],
    ['DRUM', '行进小鼓'],
  ]);
});

it('所选声部即使不在新名单里也不能变为全团，学习营单独处理', () => {
  const team = { id: 'id', type: 'TEAM' } as const;
  expect(assignmentAudience(team, 'BRASS')).toEqual({
    scopeId: 'id',
    scopeType: 'SECTION',
    sectionCode: 'BRASS',
  });
  expect(assignmentAudience(team, '')).toEqual({ scopeId: 'id', scopeType: 'TEAM' });
  expect(assignmentAudience({ type: 'CAMP', id: 'camp' }, '')).toEqual({
    scopeId: 'camp',
    scopeType: 'CAMP',
  });
});

it('未读到、空范围、同人数换人、人数变化都不能使用旧确认发送', () => {
  const before = { count: 3, revision: 'members-a' };
  expect(sameAudience(before, { ...before })).toBe(true);
  expect(sameAudience(before, undefined)).toBe(false);
  expect(sameAudience(before, { ...before, revision: 'members-b' })).toBe(false);
  expect(sameAudience(before, { ...before, count: 2 })).toBe(false);
  for (const count of [0, -1, 1.5, NaN])
    expect(audienceReady({ count, revision: 'r' })).toBe(false);
  expect(audienceReady({ ...before, revision: ' ' })).toBe(false);
});
