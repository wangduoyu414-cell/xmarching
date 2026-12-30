import { describe, expect, it } from 'vitest';
import type { Submission } from './homework';
import {
  positionDecision,
  recheckFields,
  reconcileRecheck,
  reviewMedia,
  type PositionDraft,
} from './review-recheck';
import { comparisonPoints, emptyTiming } from './review-timing';

const original = {
  id: 'retry',
  version: 2,
  status: 'GRADED',
  grade: 68,
  feedback: '注意第一拍',
} as Submission;
const draft = { ...recheckFields(original), feedback: '进步明显', outcome: 'IMPROVED' as const };
const positions: PositionDraft = {
  previousId: 'first',
  timing: emptyTiming,
  sameSection: false,
  mode: 'MANUAL',
  originalSeconds: '1.25',
  currentSeconds: '2.5',
  skip: false,
};

describe('重交复核的版本与定位', () => {
  it('本人修改的复核结论和反馈保留，未改的分数取最新版本', () => {
    const current = { ...original, version: 3, grade: 89 };
    const kept = reconcileRecheck(current, draft);
    expect(kept).toMatchObject({
      outcome: 'IMPROVED',
      score: '89',
      feedback: '进步明显',
      base: { version: 3 },
    });
    expect(draft.base.version).toBe(2);
  });
  it('已由其他老师完成复核或退回，不恢复为可提交状态', () => {
    expect(
      reconcileRecheck({ ...original, version: 3, outcome: 'UNDETERMINED' }, draft),
    ).toBeUndefined();
    expect(
      reconcileRecheck({ ...original, version: 3, status: 'RETURNED' }, draft),
    ).toBeUndefined();
  });
  it('恢复对照资料后保留输入，重读两段时长后仍需重新确认', () => {
    expect(positionDecision('first', undefined, false, false)).toBe('confirm');
    expect(positionDecision('first', undefined, true, false)).toBe('confirm');
    expect(positionDecision('different', positions, true, true)).toBe('confirm');
    expect(positionDecision('first', positions, false, false)).toBe('confirm');
    expect(positionDecision('first', positions, true, false)).toBe('confirm');
    expect(comparisonPoints({ ...positions, oldDuration: 5000, newDuration: 4000 })).toMatchObject({
      originalMs: 1250,
      currentMs: 2500,
    });
    expect(comparisonPoints({ ...positions, oldDuration: 5000, newDuration: 2000 })).toBeNull();
    expect(positionDecision('first', positions, true, true)).toBe('confirmed');
    expect(positionDecision(undefined, positions, false, true)).toBe('unavailable');
  });
  it('显式不记录位置只对同一份首交生效，无原片时保留仅复核的路径', () => {
    const skipped = { ...positions, skip: true };
    expect(positionDecision('first', skipped, false, false)).toBe('skip');
    expect(positionDecision('first', skipped, true, false)).toBe('skip');
    expect(positionDecision('different', skipped, true, false)).toBe('confirm');
    expect(positionDecision(undefined, skipped, false, false)).toBe('unavailable');
  });
  it('任一版播放失败、卸载或换源后，恢复相同时长也无法沿用旧确认', () => {
    const loaded = { loaded: true, duration: 5000 };
    const initial = reviewMedia({ revision: 0, playerKey: 0, failed: false }, loaded);
    for (const event of ['failed', 'reset'] as const) {
      const interrupted = reviewMedia(initial, event);
      expect(interrupted.duration).toBeUndefined();
      expect(reviewMedia(interrupted, { ...loaded, loaded: false }).duration).toBeUndefined();
      const fresh = reviewMedia(reviewMedia(interrupted, 'retry'), loaded);
      expect(fresh.duration).toBe(initial.duration);
      expect(fresh.playerKey).not.toBe(initial.playerKey);
      expect(fresh.revision).not.toBe(initial.revision);
      expect(positionDecision('first', positions, true, fresh.revision === initial.revision)).toBe(
        'confirm',
      );
    }
    expect(reviewMedia(initial, { ...loaded, loaded: false }).revision).toBe(initial.revision);
  });
});
