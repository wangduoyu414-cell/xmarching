import { afterEach, describe, expect, it, vi } from 'vitest';
import { api } from './client';
import {
  beijingInputAfter,
  beijingInputToIso,
  leaveTeams,
  canAssign,
  workScopes,
  parseTeachTab,
  TEACH_TAB_KEYS,
  teachQuery,
  teachingLiveTarget,
  teachingScope,
  teachingTarget,
  teachingTargetFromQuery,
  requireTeachingAccount,
  TeachingAccountChanged,
} from './teach';

it('直播定位只使用当前地址中唯一且有效的场次，切换标签后清除', () => {
  const live = '0161E0CKC6TNR6SWNTTF5BDDXY';
  const query = new URLSearchParams({ tab: 'live', live });
  expect(teachingLiveTarget(query)).toBe(live);
  query.append('live', live);
  expect(teachingLiveTarget(query)).toBeUndefined();
  query.set('live', 'bad-id');
  expect(teachingLiveTarget(query)).toBeUndefined();
  query.set('live', live);
  query.append('tab', 'daily');
  expect(teachingLiveTarget(query)).toBeUndefined();
  query.set('tab', 'daily');
  expect(teachingLiveTarget(query)).toBeUndefined();
});

it('手选 B 后切号重挂仍核地址栏的 B，不采用首次打开的 A 或新账号的首个团', () => {
  const scopes = workScopes([
    { scopeType: 'TEAM', scopeId: 'A', role: 'TEAM_COACH' },
    { scopeType: 'TEAM', scopeId: 'B', role: 'TEAM_COACH' },
    { scopeType: 'CAMP', scopeId: 'B', role: 'CAMP_HEAD' },
  ] as never);
  const url = new URL('https://example.test/learn/teach?team=A');
  const current = () => teachingTargetFromQuery(url.searchParams);
  expect(current()).toBe('TEAM:A');
  for (const scope of scopes.slice(1)) {
    url.search = teachQuery(scope, 'live');
    expect(teachingScope(scopes, current())).toBe(scope);
    expect(teachingScope(scopes.slice(0, 1), current())).toBeUndefined();
  }
  for (const params of ['team=A&team=A', 'camp=B&camp=B', 'team=A&camp=B', 'camp=']) {
    url.search = params;
    expect(current()).toBe('INVALID');
  }
  url.search = '';
  expect(current()).toBeNull();
});

it('旧窗口提交前重新核对账号，换号立即停止', async () => {
  const get = vi
    .spyOn(api as { GET: (...args: never[]) => Promise<unknown> }, 'GET')
    .mockResolvedValue({
      response: new Response(),
      data: { data: { id: 'teacher' } },
    });
  try {
    await expect(requireTeachingAccount('teacher')).resolves.toBeUndefined();
    await expect(requireTeachingAccount('previous')).rejects.toBeInstanceOf(TeachingAccountChanged);
    expect(get).toHaveBeenCalledTimes(2);
    expect(get).toHaveBeenCalledWith('/api/v1/me', { cache: 'no-store' });
  } finally {
    get.mockRestore();
  }
});

it('工作台、作业和直播的团营链接只匹配同类型、同编号且当前有权的范围', () => {
  const scopes = workScopes([
    { scopeType: 'TEAM', scopeId: 'same', role: 'TEAM_COACH' },
    { scopeType: 'CAMP', scopeId: 'same', role: 'CAMP_HEAD' },
    { scopeType: 'TEAM', scopeId: 'readonly', role: 'SECTION_LEADER' },
  ] as never);
  const usable = scopes.filter(canAssign);
  for (const scope of usable) {
    const query = Object.fromEntries(new URLSearchParams(teachQuery(scope, 'daily')));
    const key = teachingTarget(query)!;
    expect(teachingScope(scopes, key)).toBe(scope);
    expect(teachingScope(usable, key)).toBe(scope);
    expect(
      teachingScope(
        usable.filter((s) => s !== scope),
        key,
      ),
    ).toBeUndefined();
  }
  for (const query of [
    { team: 'readonly' },
    { team: 'same', camp: 'same' },
    { team: ['same', 'same'] },
    { camp: ['same', 'same'] },
    { camp: '' },
  ])
    expect(teachingScope(usable, teachingTarget(query)!)).toBeUndefined();
});

it('空、重复、团营混合深链保留失效状态，只有未传目标才能初选', () => {
  expect(teachingTarget({})).toBeUndefined();
  expect(teachingTarget({ team: '' })).toBe('INVALID');
  expect(teachingTarget({ team: ['one', 'two'] })).toBe('INVALID');
  expect(teachingTarget({ team: 'one', camp: 'two' })).toBe('INVALID');
  expect(teachingTarget({ team: 'one' })).toBe('TEAM:one');
});

it('失效深链、撤权和未选择时不自动切换到另一个教学范围', () => {
  const scopes = workScopes([
    { scopeType: 'TEAM', scopeId: 'one', role: 'TEAM_COACH' },
    { scopeType: 'CAMP', scopeId: 'two', role: 'CAMP_HEAD' },
  ] as never);
  expect(teachingScope(scopes, 'TEAM:missing')).toBeUndefined();
  expect(teachingScope(scopes, null)).toBeUndefined();
  expect(teachingScope(scopes, 'TEAM:one')?.id).toBe('one');
  expect(teachingScope(scopes.slice(1), 'TEAM:one')).toBeUndefined();
  expect(teachingScope(scopes, 'TEAM:two')).toBeUndefined();
});

it('声部长单独不能布置作业，兼任教练时不受接口顺序影响', () => {
  const roles = [
    { scopeType: 'TEAM', scopeId: '1', role: 'SECTION_LEADER' },
    { scopeType: 'TEAM', scopeId: '1', role: 'TEAM_COACH' },
  ];
  expect(canAssign(workScopes([roles[0]] as never)[0]!)).toBe(false);
  expect(canAssign(workScopes(roles as never)[0]!)).toBe(true);
  expect(canAssign(workScopes([...roles].reverse() as never)[0]!)).toBe(true);
  expect(canAssign({ type: 'CAMP', role: 'CAMP_HEAD' })).toBe(true);
});

describe('教师工作台的地址栏状态（B12）', () => {
  it('认得的标签原样返回，认不出来、没传的回到“出勤与作业”', () => {
    for (const k of TEACH_TAB_KEYS) expect(parseTeachTab(k)).toBe(k);
    expect(parseTeachTab('LIVE')).toBe('daily');
    expect(parseTeachTab('settings')).toBe('daily');
    expect(parseTeachTab('')).toBe('daily');
    expect(parseTeachTab(null)).toBe('daily');
    expect(parseTeachTab(undefined)).toBe('daily');
  });

  it('乐团写 team、学习营写 camp；默认标签不写 tab', () => {
    expect(teachQuery({ type: 'TEAM', id: 't1' }, 'daily')).toBe('?team=t1');
    expect(teachQuery({ type: 'TEAM', id: 't1' }, 'live')).toBe('?team=t1&tab=live');
    expect(teachQuery({ type: 'CAMP', id: 'c 1' }, 'live')).toBe('?camp=c+1&tab=live');
  });
});

describe('北京时间输入框换算（C8 补缺：往返已在 live.test.ts 覆盖，这里补直接换算与边界）', () => {
  it('beijingInputToIso 按 +08:00 输出 UTC ISO，跨日（北京零点）回退到前一天 UTC', () => {
    expect(beijingInputToIso('2026-12-01T20:00')).toBe('2026-12-01T12:00:00.000Z');
    expect(beijingInputToIso('2026-01-01T00:00')).toBe('2025-12-31T16:00:00.000Z');
    expect(beijingInputToIso('2026-12-01T08:00')).toBe('2026-12-01T00:00:00.000Z');
  });

  it('带秒的输入按秒照常换算，不再抛 RangeError', () => {
    expect(beijingInputToIso('2026-12-01T20:00:30')).toBe('2026-12-01T12:00:30.000Z');
    expect(beijingInputToIso('2026-01-01T00:00:05')).toBe('2025-12-31T16:00:05.000Z');
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('beijingInputAfter 给“几天后同一刻”的输入框值（默认 20 点），按北京时间日期', () => {
    // 2026-12-01T00:00Z = 北京 12 月 1 日 08:00
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T00:00:00.000Z'));
    expect(beijingInputAfter(0)).toBe('2026-12-01T20:00');
    expect(beijingInputAfter(2)).toBe('2026-12-03T20:00');
    expect(beijingInputAfter(1, 9)).toBe('2026-12-02T09:00');
  });

  it('beijingInputAfter 在北京已跨日时按北京日期加天数', () => {
    // 2026-12-01T16:30Z = 北京 12 月 2 日 00:30
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-01T16:30:00.000Z'));
    expect(beijingInputAfter(1)).toBe('2026-12-03T20:00');
    expect(beijingInputAfter(0, 8)).toBe('2026-12-02T08:00');
  });
});

describe('能批请假的乐团（工作台“待批请假”、首页老师区块）', () => {
  const role = (scopeType: string, scopeId: string, r: string, name = '') => ({
    scopeType,
    scopeId,
    role: r,
    name,
    label: '',
  });

  it('只要乐团管理员和教练；声部长、学习营、学校不算；同一乐团只算一次', () => {
    expect(
      leaveTeams([
        role('TEAM', 't1', 'TEAM_COACH', '晨光鼓号队'),
        role('TEAM', 't1', 'TEAM_ADMIN', '晨光鼓号队'),
        role('TEAM', 't2', 'SECTION_LEADER', '二团'),
        role('CAMP', 'c1', 'CAMP_HEAD', '寒假营'),
        role('SCHOOL', 's1', 'SCHOOL_ADMIN', '一小'),
        role('TEAM', 't3', 'TEAM_ADMIN'),
      ] as never),
    ).toEqual([
      { id: 't1', name: '晨光鼓号队' },
      { id: 't3', name: '未命名' },
    ]);
  });
});
