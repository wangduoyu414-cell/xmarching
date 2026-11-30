import { describe, expect, it } from 'vitest';
import { followQueryKey, formatAnchorMs, isPersonaKey, resolveSponsorHref } from './index';

describe('@xmarching/community-ui helpers', () => {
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
