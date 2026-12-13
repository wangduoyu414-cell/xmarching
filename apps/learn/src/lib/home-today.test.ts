import { describe, expect, it } from 'vitest';
import { awaitingMyReply, type HandoffTask } from './handoffs';
import {
  closingSoon,
  latestCard,
  orgTarget,
  PERFORMER_TYPES,
  performerPicks,
  readyCoursesFirst,
} from './home-today';

it('先从推荐范围内挑已有课时的课程，再补准备中的课程，不影响原目录', () => {
  const catalog = [1, 0, 0, 0, 3, 5].map((lessonCount, id) => ({ lessonCount, id }));
  const picks = readyCoursesFirst(catalog.filter((row) => row.id !== 5)).slice(0, 4);
  expect(picks.map((row) => row.id)).toEqual([0, 4, 1, 2]);
  expect(catalog.map((row) => row.id)).toEqual([0, 1, 2, 3, 4, 5]);
});

const NOW = Date.parse('2026-12-11T04:00:00Z');
const at = (days: number) => new Date(NOW + days * 86_400_000).toISOString();

describe('首页老师区块：等我回复的学员提问', () => {
  it('只算指派给我、状态是待回复、还没回复的', () => {
    const items: {
      id: string;
      teacherUserId?: string;
      status: HandoffTask['status'];
      reply?: string;
    }[] = [
      { id: 'a', teacherUserId: 'me', status: 'ASSIGNED' },
      { id: 'b', teacherUserId: 'me', status: 'RESOLVED', reply: '好' },
      { id: 'c', teacherUserId: 'other', status: 'ASSIGNED' },
      { id: 'd', status: 'PENDING' },
      { id: 'e', teacherUserId: 'me', status: 'ASSIGNED', reply: '已经回过' },
    ];
    expect(awaitingMyReply(items, 'me').map((t) => t.id)).toEqual(['a']);
  });
});

describe('首页演员区块：招募机会', () => {
  const opp = (id: string, type: string, deadlineDays: number, extra = {}) => ({
    id,
    type,
    status: 'OPEN',
    deadline: at(deadlineDays),
    acceptsMinors: true,
    ...extra,
  });

  it('只要演出和乐团类，教练岗位、编导、装备不算', () => {
    expect(PERFORMER_TYPES.has('BAND_RECRUIT')).toBe(true);
    expect(PERFORMER_TYPES.has('COACH_JOB')).toBe(false);
    expect(PERFORMER_TYPES.has('CHOREO_PROJECT')).toBe(false);
    expect(PERFORMER_TYPES.has('USED_EQUIPMENT')).toBe(false);
    expect(PERFORMER_TYPES.has('RENTAL_EQUIPMENT')).toBe(false);
  });

  it('截止早的在前，过了截止或不在招募的不要，最多 3 条', () => {
    const items = [
      opp('late', 'PARADE', 20),
      opp('soon', 'BAND_RECRUIT', 1),
      opp('gone', 'COMMERCIAL_GIG', -1),
      opp('closed', 'RESIDENCY', 3, { status: 'CLOSED' }),
      opp('coach', 'COACH_JOB', 2),
      opp('mid', 'PRO_MUSICIAN', 5),
      opp('mid2', 'AUDITION_CAMP', 8),
    ];
    expect(
      performerPicks(items as never, { isMinor: false, now: NOW }).map((o: { id: string }) => o.id),
    ).toEqual(['soon', 'mid', 'mid2']);
  });

  it('未成年人只看招未成年人的', () => {
    const items = [opp('adults', 'PARADE', 2, { acceptsMinors: false }), opp('all', 'PARADE', 4)];
    const ids = (isMinor: boolean) =>
      performerPicks(items as never, { isMinor, now: NOW }).map((o: { id: string }) => o.id);
    expect(ids(true)).toEqual(['all']);
    expect(ids(false)).toEqual(['adults', 'all']);
  });
});

describe('首页机构区块：先看哪个机构', () => {
  const org = (orgId: string, role: string, membershipStatus: string) => ({
    orgId,
    name: orgId,
    role,
    status: 'ACTIVE',
    membershipStatus,
  });

  it('管理员且会员有效（含宽限期）的看收件箱，优先于排在前面的普通成员身份', () => {
    expect(
      orgTarget([org('o1', 'STAFF', 'ACTIVE'), org('o2', 'ADMIN', 'GRACE')] as never),
    ).toMatchObject({ kind: 'inbox', org: { orgId: 'o2' } });
  });

  it('管理员但会员没开通或到期：提示开通', () => {
    expect(orgTarget([org('o1', 'OWNER', 'NONE')] as never)).toMatchObject({
      kind: 'membership',
    });
    expect(orgTarget([org('o1', 'OWNER', 'EXPIRED')] as never)).toMatchObject({
      kind: 'membership',
    });
  });

  it('只是普通成员：给机构中心入口；没有机构：null', () => {
    expect(orgTarget([org('o1', 'STAFF', 'ACTIVE')] as never)).toMatchObject({ kind: 'center' });
    expect(orgTarget([])).toBeNull();
  });
});

describe('首页机构区块：最快截止的需求', () => {
  it('已截止的不要，按截止时间排，默认 2 条', () => {
    const items = [
      { id: 'b', expiresAt: at(3) },
      { id: 'gone', expiresAt: at(-1) },
      { id: 'a', expiresAt: at(1) },
      { id: 'c', expiresAt: at(5) },
    ];
    expect(closingSoon(items, NOW).map((r) => r.id)).toEqual(['a', 'b']);
    expect(closingSoon(items, NOW, 5).map((r) => r.id)).toEqual(['a', 'b', 'c']);
  });
});

describe('首页演员区块：最近一张参演卡', () => {
  it('年份新的在前；同一年按赛事名，结果稳定；没有卡是 undefined', () => {
    const cards = [
      { year: 2025, eventName: '秋季展演' },
      { year: 2026, eventName: '春季展演' },
      { year: 2026, eventName: '城市公开赛' },
    ];
    expect(latestCard(cards)).toEqual({ year: 2026, eventName: '城市公开赛' });
    expect(latestCard([])).toBeUndefined();
  });
});
