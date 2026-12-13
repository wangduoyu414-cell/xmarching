import { describe, expect, it } from 'vitest';
import { critiqueNeighbors, critiqueTimeline, currentCritique } from './CritiquePlayer';
import { clinicSkillLabel } from './clinic-skills';
import { followQueryKey, formatAnchorMs, isPersonaKey, resolveSponsorHref } from './index';

describe('@xmarching/community-ui helpers', () => {
  it('技能标签优先用词库，未知编号不显示给读者', () => {
    expect(clinicSkillLabel('DRILL_ALIGNMENT')).toBe('队形对齐');
    expect(clinicSkillLabel('CRAB_STEP')).toBe('蟹行步');
    expect(clinicSkillLabel('dynamic', { dynamic: '步态' })).toBe('步态');
    expect(clinicSkillLabel('UNKNOWN_CODE', { OTHER: 'Other' })).toBe('Other');
    expect(clinicSkillLabel('__proto__')).toBe('其他技能');
  });
  it('时间点按毫秒合并和排序，进度前后跳转和区间结束时更新高亮', () => {
    const timeline = critiqueTimeline(
      [
        { startMs: 5000, endMs: 7000 },
        { startMs: 2400, set: 'A' },
      ],
      [2400, 3800].map((startMs) => ({
        id: String(startMs),
        anchor: { startMs },
        body: '',
        personaSnapshot: { displayName: '', persona: 'TEACHER' },
      })),
    );
    expect(timeline.map(([ms]) => ms)).toEqual([2400, 3800, 5000]);
    expect(timeline[0]?.[1].set).toBe('A');
    expect(currentCritique(timeline, 2000)).toBeNull();
    expect(currentCritique(timeline, 3800)).toBe(3800);
    expect(currentCritique(timeline, 5100)).toBe(5000);
    expect(currentCritique(timeline, 7200)).toBeNull();
    expect(currentCritique(timeline, 2450)).toBe(2400);
    const points = timeline.map(([ms]) => ms);
    expect(critiqueNeighbors(points, 3800)).toEqual({ previous: 2400, next: 5000 });
    expect(critiqueNeighbors(points, 4000)).toEqual({ previous: 3800, next: 5000 });
    expect(critiqueNeighbors(points, 7200)).toEqual({ previous: 5000, next: undefined });
  });
  it('formatAnchorMs 把毫秒格式化为 mm:ss 并兜底负值', () => {
    expect(formatAnchorMs(0)).toBe('00:00');
    expect(formatAnchorMs(12_500)).toBe('00:12');
    expect(formatAnchorMs(125_999)).toBe('02:05');
    expect(formatAnchorMs(-500)).toBe('00:00');
  });

  it('isPersonaKey 识别标准社区身份枚举', () => {
    expect(isPersonaKey('TEACHER')).toBe(true);
    expect(isPersonaKey('STUDENT')).toBe(true);
    expect(isPersonaKey('UNKNOWN_ROLE')).toBe(false);
  });

  it('resolveSponsorHref 仅在允许外链且未对未成年人拦截时输出机构链接', () => {
    const sponsor = {
      orgId: 'org-1',
      orgName: '测试乐器',
      orgSlug: 'test-music',
      label: '赞助',
    };
    expect(resolveSponsorHref(sponsor, { isMinor: false, orgBaseHref: '/zh-cn/orgs' })).toBe(
      '/zh-cn/orgs/test-music',
    );
    expect(resolveSponsorHref(sponsor, { isMinor: true, orgBaseHref: '/zh-cn/orgs' })).toBeNull();
    expect(
      resolveSponsorHref({ ...sponsor, orgSlug: null }, { isMinor: false, orgBaseHref: '/orgs' }),
    ).toBeNull();
  });

  it('followQueryKey 生成稳定的目标维度查询键', () => {
    expect(followQueryKey('TEAM', 't-1')).toEqual(['community-follow', 'TEAM', 't-1']);
  });
});
