import { describe, expect, it } from 'vitest';
import {
  DECISIONS,
  dueInfo,
  escalatedText,
  excerpt,
  isEscalated,
  machineText,
  moderationCount,
  reasonOk,
  sanctionSummary,
  sortCases,
  waitedText,
} from './moderation-review';

const NOW = Date.parse('2026-12-10T08:00:00Z');
const at = (minutes: number) => new Date(NOW + minutes * 60_000).toISOString();

describe('版主能做的处理', () => {
  it('只有服务端放行的通过、隐藏、上报平台三种', () => {
    expect(DECISIONS.map((d) => d.key)).toEqual(['APPROVE', 'HIDE', 'ESCALATE']);
    for (const d of DECISIONS) expect(d.reasons.every(reasonOk)).toBe(true);
  });
});

describe('dueInfo', () => {
  it('没到时限写还剩多久，不足一小时按分钟', () => {
    expect(dueInfo(at(5 * 60 + 20), NOW)).toEqual({ overdue: false, text: '还剩 5 小时' });
    expect(dueInfo(at(30), NOW)).toEqual({ overdue: false, text: '还剩 30 分钟' });
    expect(dueInfo(at(0.5), NOW)).toEqual({ overdue: false, text: '还剩 1 分钟' });
  });

  it('到点就算超时，两天以上按天', () => {
    expect(dueInfo(at(0), NOW)).toEqual({ overdue: true, text: '已超时 1 分钟' });
    expect(dueInfo(at(-90), NOW)).toEqual({ overdue: true, text: '已超时 1 小时' });
    expect(dueInfo(at(-47 * 60), NOW)).toEqual({ overdue: true, text: '已超时 47 小时' });
    expect(dueInfo(at(-3 * 24 * 60 - 5), NOW)).toEqual({ overdue: true, text: '已超时 3 天' });
  });

  it('时间读不出来时不标红', () => {
    expect(dueInfo('不是时间', NOW)).toEqual({ overdue: false, text: '' });
  });
});

describe('isEscalated', () => {
  it('待审里记了上报时间的就是上报过的；只写了理由不算', () => {
    expect(isEscalated({ status: 'OPEN', escalatedAt: at(-30) })).toBe(true);
    expect(isEscalated({ status: 'OPEN' })).toBe(false);
    expect(isEscalated({ status: 'OPEN', escalatedAt: null })).toBe(false);
    expect(isEscalated({ status: 'DECIDED', escalatedAt: at(-30) })).toBe(false);
  });
});

describe('等了多久、多久前上报', () => {
  it('按分钟、小时、天说', () => {
    expect(waitedText(at(-1), NOW)).toBe('已等 1 分钟');
    expect(waitedText(at(-5 * 60), NOW)).toBe('已等 5 小时');
    expect(waitedText(at(-3 * 24 * 60), NOW)).toBe('已等 3 天');
    expect(escalatedText(at(-120), NOW)).toBe('2 小时前上报');
    expect(escalatedText(new Date(NOW - 20_000).toISOString(), NOW)).toBe('刚上报');
  });

  it('时间读不出来、没有上报时间时不说；时钟略快也不出现负数', () => {
    expect(waitedText('不是时间', NOW)).toBe('');
    expect(escalatedText(undefined, NOW)).toBe('');
    expect(escalatedText(null, NOW)).toBe('');
    expect(waitedText(at(2), NOW)).toBe('已等 1 分钟');
  });
});

describe('sortCases', () => {
  it('超时的在最前，已上报的放最后，不改原数组', () => {
    const items = [
      { id: 'b', status: 'OPEN' as const, slaDueAt: at(120) },
      { id: 'e', status: 'OPEN' as const, slaDueAt: at(-600), escalatedAt: at(-60) },
      { id: 'c', status: 'OPEN' as const, slaDueAt: at(-30) },
      { id: 'a', status: 'OPEN' as const, slaDueAt: at(120) },
    ];
    expect(sortCases(items).map((c) => c.id)).toEqual(['c', 'a', 'b', 'e']);
    expect(items.map((c) => c.id)).toEqual(['b', 'e', 'c', 'a']);
  });
});

describe('sanctionSummary', () => {
  it('没有记录时不显示', () => {
    expect(sanctionSummary([])).toBeNull();
  });

  it('按轻重列出次数，并说明是否还在生效', () => {
    expect(
      sanctionSummary([
        { level: 'WARN', active: false },
        { level: 'MUTE', active: true },
        { level: 'WARN', active: false },
      ]),
    ).toBe('发布人在本分区被禁言 1 次、警告 2 次（仍有处罚在生效）');
    expect(sanctionSummary([{ level: 'WARN', active: false }])).toBe('发布人在本分区被警告 1 次');
  });

  it('满 10 条时说明只看了最近的', () => {
    const ten = Array.from({ length: 10 }, () => ({ level: 'WARN' as const, active: false }));
    expect(sanctionSummary(ten)).toBe('发布人近 10 条记录里在本分区被警告 10 次');
  });
});

describe('reasonOk 与 excerpt', () => {
  it('理由去掉空白后不能为空，也不能超过 500 字', () => {
    expect(reasonOk('   ')).toBe(false);
    expect(reasonOk(' 广告 ')).toBe(true);
    expect(reasonOk('字'.repeat(500))).toBe(true);
    expect(reasonOk('字'.repeat(501))).toBe(false);
  });

  it('回执只取开头一小段，换行压成空格', () => {
    expect(excerpt('第一行\n\n第二行')).toBe('第一行 第二行');
    expect(excerpt('一二三四五六七八九十', 4)).toBe('一二三四…');
  });
});

describe('machineText', () => {
  it('把“服务商:结论”翻成一句话，认不出的不显示', () => {
    expect(machineText('ALIYUN:BLOCK')).toBe('机器检测判为疑似违规，内容已先隐藏');
    expect(machineText('MOCK:REVIEW')).toBe('机器检测拿不准，需要人来看');
    expect(machineText('OFF:REVIEW')).toBe('机器检测没开，需要人来看');
    expect(machineText('PASS')).toBe('机器检测没发现问题');
    expect(machineText('ALIYUN:WHATEVER')).toBeNull();
    expect(machineText(undefined)).toBeNull();
  });
});

describe('moderationCount', () => {
  it('总数来自服务端，取到的几条里有超时就提示', () => {
    expect(moderationCount(undefined, NOW)).toBeNull();
    expect(moderationCount({ total: 0, items: [] }, NOW)).toEqual({ total: 0, overdue: false });
    expect(
      moderationCount({ total: 3, items: [{ status: 'OPEN', slaDueAt: at(-5) }] }, NOW),
    ).toEqual({ total: 3, overdue: true });
    expect(
      moderationCount({ total: 3, items: [{ status: 'OPEN', slaDueAt: at(60) }] }, NOW),
    ).toEqual({ total: 3, overdue: false });
  });

  it('已上报平台的超时不算版主超时，但不挡住后面没上报的', () => {
    const escalated = { status: 'OPEN' as const, escalatedAt: at(-20), slaDueAt: at(-50) };
    expect(moderationCount({ total: 1, items: [escalated] }, NOW)).toEqual({
      total: 1,
      overdue: false,
    });
    expect(
      moderationCount(
        { total: 2, items: [escalated, { status: 'OPEN' as const, slaDueAt: at(-5) }] },
        NOW,
      ),
    ).toEqual({ total: 2, overdue: true });
  });
});
