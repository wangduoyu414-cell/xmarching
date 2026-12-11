import { describe, expect, it } from 'vitest';
import { eventsLeaderView, isTeaching, leadsTeam, TEACHING_PERSONAS } from './persona-groups';

describe('教学组身份', () => {
  it('以首页原来的 6 种为准', () => {
    expect([...TEACHING_PERSONAS]).toEqual([
      'TEACHER',
      'COACH',
      'CHOREOGRAPHER',
      'ARRANGER',
      'EXPERT',
      'JUDGE',
    ]);
  });

  it('学员、家长、表演者、机构成员、爱好者不算；没有身份也不算', () => {
    for (const p of ['TEACHER', 'COACH', 'CHOREOGRAPHER', 'ARRANGER', 'EXPERT', 'JUDGE'] as const)
      expect(isTeaching(p)).toBe(true);
    for (const p of ['STUDENT', 'PARENT', 'PERFORMER', 'ORG_MEMBER', 'ENTHUSIAST'] as const)
      expect(isTeaching(p)).toBe(false);
    expect(isTeaching(null)).toBe(false);
    expect(isTeaching(undefined)).toBe(false);
  });
});

describe('赛事页的领队视图', () => {
  const admin = [{ scopeType: 'TEAM', role: 'TEAM_ADMIN' }];

  it('只认乐团管理员，教练、声部长、学校管理员都不算', () => {
    expect(leadsTeam(admin)).toBe(true);
    expect(leadsTeam([{ scopeType: 'TEAM', role: 'TEAM_COACH' }])).toBe(false);
    expect(leadsTeam([{ scopeType: 'TEAM', role: 'SECTION_LEADER' }])).toBe(false);
    expect(leadsTeam([{ scopeType: 'SCHOOL', role: 'SCHOOL_ADMIN' }])).toBe(false);
    expect(leadsTeam(undefined)).toBe(false);
  });

  it('教学组或乐团管理员给；学员、家长不给', () => {
    expect(eventsLeaderView({ isMinor: false, persona: 'COACH', roles: [] })).toBe(true);
    expect(eventsLeaderView({ isMinor: false, persona: 'PARENT', roles: admin })).toBe(true);
    expect(eventsLeaderView({ isMinor: false, persona: 'STUDENT', roles: [] })).toBe(false);
    expect(eventsLeaderView({ isMinor: false, persona: 'PARENT', roles: undefined })).toBe(false);
  });

  it('未成年人一律不给，哪怕是乐团管理员', () => {
    expect(eventsLeaderView({ isMinor: true, persona: 'STUDENT', roles: admin })).toBe(false);
    expect(eventsLeaderView({ isMinor: true, persona: 'TEACHER', roles: [] })).toBe(false);
  });
});
