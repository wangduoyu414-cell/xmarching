import { describe, expect, it } from 'vitest';
import { parseTeachTab, TEACH_TAB_KEYS, teachQuery } from './teach';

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
