import { describe, expect, it } from 'vitest';
import { dueText, isPastDue, recordingAllowed, recordingScope } from './homework';

it('要求授权的作业只有本次通过并且用途明确时允许录制，不用家长绑定或其他授权替代', () => {
  const rules = {
    mediaEnabled: true,
    viewers: 'TEAM_TEACHERS',
    retentionDays: 30,
    recordingConsent: 'APPROVED',
  };
  expect(recordingAllowed(rules)).toBe(true);
  expect(recordingScope(rules)).toContain('保存 30 天');
  for (const recordingConsent of ['REQUIRED', 'PENDING', 'OFFLINE', 'OFFLINE_DONE', 'UNKNOWN'])
    expect(recordingAllowed({ ...rules, recordingConsent })).toBe(false);
  for (const invalid of [
    { viewers: 'PRIVATE' },
    { viewers: undefined },
    { retentionDays: 0 },
    { mediaEnabled: false },
  ])
    expect(recordingAllowed({ ...rules, ...invalid })).toBe(false);
  expect(recordingAllowed({})).toBe(true);
  expect(recordingAllowed({ mediaEnabled: false })).toBe(false);
});

// 截止时间统一取 2026-12-01 20:00（北京时间）= 2026-12-01T12:00:00.000Z，now 一律显式传入，不依赖本机时区与真实时间
const DUE = '2026-12-01T12:00:00.000Z';
const DUE_MS = Date.parse(DUE);
const HOUR = 3_600_000;

describe('isPastDue', () => {
  it('截止前（含差 1ms）还没过期，恰到截止时刻算过期，之后也算过期', () => {
    expect(isPastDue(DUE, DUE_MS - 1)).toBe(false);
    expect(isPastDue(DUE, DUE_MS)).toBe(true);
    expect(isPastDue(DUE, DUE_MS + 1)).toBe(true);
  });

  it('认不出的日期字符串当作“没过期”（有意为之：坏数据不当成过期、更安全；NaN 比较为 false）', () => {
    expect(isPastDue('不是时间', DUE_MS)).toBe(false);
  });
});

describe('dueText', () => {
  it('已过截止（恰到时刻也算）写“已截止（…）”，时刻按北京时间', () => {
    expect(dueText('2026-11-30T12:00:00.000Z', Date.parse('2026-11-30T12:00:00.000Z'))).toBe(
      '已截止（11月30日周一 20:00）',
    );
    expect(dueText(DUE, DUE_MS + HOUR)).toBe('已截止（12月1日周二 20:00）');
  });

  it('不足 24 小时写“还剩 X 小时”，不足 1 小时按 1 小时，四舍五入', () => {
    expect(dueText(DUE, DUE_MS - 12 * HOUR)).toBe('还剩 12 小时 · 12月1日周二 20:00 截止');
    expect(dueText(DUE, DUE_MS - 90 * 60_000)).toBe('还剩 2 小时 · 12月1日周二 20:00 截止');
    expect(dueText(DUE, DUE_MS - 20 * 60_000)).toBe('还剩 1 小时 · 12月1日周二 20:00 截止');
    // 23.6 小时四舍五入会成 24，但封顶 23，文案与不足 24 小时分支一致，不说“还剩 24 小时”
    expect(dueText(DUE, DUE_MS - (23 * HOUR + 36 * 60_000))).toBe(
      '还剩 23 小时 · 12月1日周二 20:00 截止',
    );
  });

  it('恰好 24 小时及以上只写截止时刻', () => {
    expect(dueText(DUE, DUE_MS - 24 * HOUR)).toBe('12月1日周二 20:00 截止');
    expect(dueText(DUE, DUE_MS - 30 * 24 * HOUR)).toBe('12月1日周二 20:00 截止');
  });
});
