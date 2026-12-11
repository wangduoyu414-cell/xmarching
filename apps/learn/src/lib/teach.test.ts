import { describe, expect, it } from 'vitest';
import { leaveTeams, parseTeachTab, TEACH_TAB_KEYS, teachQuery } from './teach';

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
