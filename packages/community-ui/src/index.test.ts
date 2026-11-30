import { ApiError } from '@xmarching/api-types';
import { describe, expect, it } from 'vitest';
import { communityErrorText, isPersonaKey, PERSONA_KEYS, resolveSponsorHref } from './index';

describe('@xmarching/community-ui', () => {
  it('未成年人或无 slug 的赞助只展示署名，不生成链接', () => {
    const adultSponsor = {
      orgId: 'org-1',
      orgName: '示范乐器厂',
      orgSlug: 'demo-brand',
      label: '赞助',
    };
    expect(resolveSponsorHref(adultSponsor)).toBe('/zh-cn/orgs/demo-brand');
    expect(resolveSponsorHref(adultSponsor, { orgBaseHref: '/en/orgs' })).toBe(
      '/en/orgs/demo-brand',
    );
    expect(resolveSponsorHref(adultSponsor, { isMinor: true })).toBeNull();
    expect(
      resolveSponsorHref({ orgId: null, orgName: '示范乐器厂', orgSlug: null, label: '赞助' }),
    ).toBeNull();
    expect(resolveSponsorHref(null)).toBeNull();
  });

  it('身份枚举包含 11 种标准身份', () => {
    expect(PERSONA_KEYS).toHaveLength(11);
    expect(isPersonaKey('TEACHER')).toBe(true);
    expect(isPersonaKey('UNKNOWN')).toBe(false);
  });

  it('错误文案区分海报排队、策略拦截与家长同意', () => {
    const busy = new ApiError(
      503,
      'INTERNAL_ERROR',
      'busy',
      { reason: 'POSTER_BUSY' },
      undefined,
      5,
    );
    expect(communityErrorText(busy)).toContain('5 秒');

    const denied = new ApiError(403, 'POLICY_DENIED', 'denied', {
      scopeType: 'SCHOOL',
      key: 'share',
    });
    expect(communityErrorText(denied)).toContain('学校');

    const guardian = new ApiError(403, 'GUARDIAN_CONSENT_REQUIRED', 'consent');
    expect(communityErrorText(guardian)).toContain('家长同意');
  });
});
