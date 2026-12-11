import { describe, expect, it } from 'vitest';
import { allowed, VISIBILITIES, type Visibility } from './records';

describe('allowed（条目的可见性不超过允许的最大值才放行）', () => {
  it('VISIBILITIES 按 PRIVATE < TEAM < PUBLIC 排列', () => {
    expect(VISIBILITIES).toEqual(['PRIVATE', 'TEAM', 'PUBLIC']);
  });

  it('全部 3×3 组合：v 的等级 ≤ max 时允许', () => {
    const expected: Record<Visibility, Record<Visibility, boolean>> = {
      PRIVATE: { PRIVATE: true, TEAM: true, PUBLIC: true },
      TEAM: { PRIVATE: false, TEAM: true, PUBLIC: true },
      PUBLIC: { PRIVATE: false, TEAM: false, PUBLIC: true },
    };
    for (const v of VISIBILITIES) {
      for (const max of VISIBILITIES) {
        expect(allowed(v, max)).toBe(expected[v][max]);
      }
    }
  });
});
