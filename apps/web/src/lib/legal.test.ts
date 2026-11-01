import { describe, expect, it } from 'vitest';
import { legalHref, pagePath } from './legal';

describe('单页地址', () => {
  it('协议类单页在 /legal 下，联盟介绍是关于我们页', () => {
    expect(pagePath('PRIVACY_POLICY')).toBe('/legal/privacy-policy');
    expect(pagePath('COOKIE_POLICY')).toBe('/legal/cookie-policy');
    expect(pagePath('ABOUT_INTRO')).toBe('/about');
    expect(pagePath('UNKNOWN')).toBeNull();
  });

  it('协议链接找不到对应页面时退回用户协议', () => {
    expect(legalHref('GUARDIAN_NOTICE')).toBe('/legal/guardian-notice');
    expect(legalHref('UNKNOWN')).toBe('/legal/user-agreement');
  });
});
