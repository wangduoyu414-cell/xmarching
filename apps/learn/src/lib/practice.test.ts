import { describe, expect, it } from 'vitest';
import { practiceClock, practiceReport, practiceTarget, practiceTempo } from './practice';

describe('跟练镜', () => {
  it('保留练速的小数 BPM，原速下不变', () => {
    expect(practiceTempo(96, 60)).toBe(57.6);
    expect(practiceTempo(96, 80)).toBe(76.8);
    expect(practiceTempo(96, 100)).toBe(96);
  });
  it('按实际示范长度、声明长度、60秒依次取值', () => {
    expect(practiceTarget({ playing: true, durationSec: 12.5 }, 600)).toBe(12.5);
    expect(practiceTarget({ playing: false, durationSec: Infinity }, 32)).toBe(32);
    expect(practiceTarget({ playing: false }, 0)).toBe(60);
  });
  it('暂停、隐藏或摄像头关闭期间暂停计时', () => {
    const tick = practiceClock();
    expect(tick(0, true, false, true)).toBe(0);
    expect(tick(1000, true, true, true)).toBe(0);
    expect(tick(3500, true, true, false)).toBe(2.5);
    expect(tick(5500, false, true, true)).toBe(2.5);
    expect(tick(6500, true, true, true)).toBe(2.5);
    expect(tick(7650, true, false, true)).toBeCloseTo(3.65);
    expect(tick(9000, true, true, true)).toBeCloseTo(3.65);
  });
  it('完成度没有保底，封顶 100，使用 POSE 指标白名单', () => {
    expect(practiceReport(0, 60).completion).toBe(0);
    expect(practiceReport(70, 60).completion).toBe(100);
    expect(practiceReport(5.5, 10, 'approved')).toEqual({
      kind: 'POSE',
      score: 55,
      completion: 55,
      consentId: 'approved',
      metrics: [{ key: 'durationSeconds', value: '5.5' }],
    });
  });
});
