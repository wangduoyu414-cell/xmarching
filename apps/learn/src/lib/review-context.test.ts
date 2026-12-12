import { describe, expect, it } from 'vitest';
import {
  parseReviewContext,
  readReviewFilter,
  reviewHref,
  reviewListHref,
  saveReviewFilter,
} from './review-context';

const team = '01ARZ3NDEKTSV4RRFFQ69G5FAV';
const camp = '01ARZ3NDEKTSV4RRFFQ69G5FAW';

describe('连续批改来源与筛选', () => {
  it('只携带合法范围与重交筛选，忽略正文等无关参数', () => {
    expect(parseReviewContext({ team, retry: '1' })).toEqual({
      type: 'TEAM',
      id: team,
      retry: true,
    });
    expect(parseReviewContext({ team, camp })).toBeNull();
    expect(parseReviewContext({ team: '../private' })).toBeNull();
    const context = { type: 'CAMP' as const, id: camp, retry: true };
    expect(reviewHref('submission', context)).toBe(
      `/teach/submissions/submission?camp=${camp}&retry=1`,
    );
    expect(reviewListHref(context)).toBe(`/teach?camp=${camp}#review-queue`);
  });

  it('同账号同团恢复，换账号、换团和同编号不同范围不串用', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        values.set(key, value);
      },
    };
    const scope = { type: 'TEAM' as const, id: team };
    saveReviewFilter(storage, 'teacher-one', scope, true);
    expect(readReviewFilter(storage, 'teacher-one', scope)).toBe(true);
    expect(readReviewFilter(storage, 'teacher-two', scope)).toBe(false);
    expect(readReviewFilter(storage, 'teacher-one', { ...scope, id: camp })).toBe(false);
    expect(readReviewFilter(storage, 'teacher-one', { ...scope, type: 'CAMP' })).toBe(false);
    expect(readReviewFilter(undefined, 'teacher-one', scope)).toBe(false);
  });
});
