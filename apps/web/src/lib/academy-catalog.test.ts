import { describe, expect, it } from 'vitest';
import {
  academyTrialHref,
  formationCandidateSlugs,
  formationTrial,
  isCatalogReady,
} from './academy-catalog';

describe('官网招生页', () => {
  const course = { slug: 'brass', lessonCount: 4, catalogReady: true };
  const trial = { id: 'l1', courseSlug: 'brass', learnHref: '/learn/lessons/l1' };
  it('首页和学堂按推荐、免费角色课、队形课顺序选取，跳过重复和无效路径', () => {
    const drill = { ...course, track: { code: 'DRILL_DESIGN' } };
    const avatar = { ...drill, slug: 'avatar', learning: { avatarId: 'a', access: 'FREE' } };
    const candidates = [
      { ...drill, slug: 'empty', lessonCount: 0 },
      drill,
      { ...avatar, slug: 'paid', learning: { avatarId: 'b', access: 'PAID' } },
      avatar,
    ];
    expect(formationCandidateSlugs(candidates, 'today')).toEqual(['today', 'avatar', 'brass']);
    expect(formationCandidateSlugs(candidates, 'brass')).toEqual(['brass', 'avatar']);
    expect(formationCandidateSlugs(candidates, '../me')).toEqual(['avatar', 'brass']);
    expect(formationCandidateSlugs(undefined, 'today')).toEqual(['today']);
    expect(formationCandidateSlugs([])).toEqual([]);
  });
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
  it('单节队形试练独立验证课件、公开权限和时长，不改变整课招生条件', () => {
    const lesson = {
      id: 'drill_1',
      timelineId: 'score',
      kind: 'DRILL_3D' as const,
      title: 'Formation',
      summary: '',
      freePreview: true,
      ready: true,
      accessAllowed: true,
      durationSec: 37,
      completed: false,
      positionSec: null,
    };
    const detail = { accessState: 'LOGIN_REQUIRED' as const, lessons: [lesson] };
    expect(formationTrial(detail)).toEqual({ href: '/learn/lessons/drill_1', seconds: 37 });
    expect(formationTrial(null)).toBeUndefined();
    expect(formationTrial({ ...detail, accessState: 'FEATURE_DISABLED' })).toBeUndefined();
    for (const override of [
      { kind: 'VIDEO' as const },
      { timelineId: null },
      { id: '../me' },
      { freePreview: false },
      { ready: false },
      { accessAllowed: false },
      { accessAllowed: undefined },
      { durationSec: 0 },
      { durationSec: null },
      { durationSec: NaN },
    ]) {
      expect(formationTrial({ ...detail, lessons: [{ ...lesson, ...override }] })).toBeUndefined();
    }
  });
});
