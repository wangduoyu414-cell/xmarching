import { describe, expect, it } from 'vitest';
import { academyTrialHref, isCatalogReady } from './academy-catalog';

describe('官网招生页', () => {
  const course = { slug: 'brass', lessonCount: 4, catalogReady: true };
  const trial = { id: 'l1', courseSlug: 'brass', learnHref: '/learn/lessons/l1' };
  it('只有明确达标且有课时的课程可以展示或试练', () => {
    expect(isCatalogReady(course)).toBe(true);
    expect(academyTrialHref([course], trial)).toBe(trial.learnHref);
    for (const item of [
      { ...course, lessonCount: 0 },
      { ...course, catalogReady: false },
      { slug: 'brass', lessonCount: 4 },
    ]) {
      expect(isCatalogReady(item)).toBe(false);
      expect(academyTrialHref([item], trial)).toBeUndefined();
    }
  });
  it('无目录、无推荐、推荐未达标、外链或课时不一致时只提供学堂入口', () => {
    expect(academyTrialHref(undefined, trial)).toBeUndefined();
    expect(academyTrialHref([], trial)).toBeUndefined();
    expect(academyTrialHref([course], null)).toBeUndefined();
    expect(academyTrialHref([course], { ...trial, courseSlug: 'test' })).toBeUndefined();
    expect(academyTrialHref([course], { ...trial, learnHref: '//example.org' })).toBeUndefined();
    expect(academyTrialHref([course], { ...trial, id: 'l2' })).toBeUndefined();
  });
});
