import { ApiError } from '@xmarching/api-types';
import { ecosystemCatalog } from '@xmarching/api-types/ecosystem';
import { describe, expect, it } from 'vitest';
import { errorAction, errorText, POLICY_DENIED_FALLBACK, POLICY_REASON_TEXT } from './client';

const err = (status: number, code: string, details?: unknown, message = '') =>
  new ApiError(status, code as ApiError['code'], message, details);

describe('errorText：原有文案不变', () => {
  it.each([
    [err(0, 'NETWORK_ERROR'), '网络不太好，请稍后再试。'],
    [err(401, 'UNAUTHENTICATED'), '请先登录。'],
    [err(403, 'FORBIDDEN'), '暂时没有权限查看。'],
    [err(404, 'NOT_FOUND'), '没有找到这项内容。'],
    [err(501, 'NOT_IMPLEMENTED'), '这项功能还在开发中。'],
    [err(409, 'CONFLICT', undefined, '已被别人修改'), '已被别人修改'],
    [err(500, 'INTERNAL'), '出了点问题，请稍后再试。'],
    [new Error('boom'), '出了点问题，请稍后再试。'],
  ])('%#', (error, text) => {
    expect(errorText(error)).toBe(text);
  });

  it('平台开关仍说明是哪一项', () => {
    expect(errorText(err(403, 'FEATURE_DISABLED', { feature: 'community' }))).toBe(
      '“社区”还没对你开放（平台开关），开放后会在消息里通知你。',
    );
  });
});

describe('errorText：被规则挡住时说清原因', () => {
  it.each(Object.entries(POLICY_REASON_TEXT))('reason=%s', (reason, text) => {
    expect(errorText(err(403, 'POLICY_DENIED', { reason }))).toBe(text);
  });

  it('休息时段与家长同意用卡片约定的说法', () => {
    expect(errorText(err(403, 'POLICY_DENIED', { reason: 'QUIET_HOURS' }))).toContain('休息时段');
    expect(errorText(err(403, 'POLICY_DENIED', { reason: 'GUARDIAN_CONSENT_REQUIRED' }))).toContain(
      '家长同意',
    );
  });

  it('只有规则键时显示规则中文名和可以设置的层级', () => {
    const policy = ecosystemCatalog.policies.find((p) => p.key === 'chat.media')!;
    const text = errorText(err(403, 'POLICY_DENIED', { key: 'chat.media' }));
    expect(text).toContain(`“${policy.label}”这项设置不允许`);
    expect(text).not.toContain('PLATFORM');
  });

  it.each([undefined, {}, { reason: 'SOMETHING_NEW' }, { key: 'no.such.policy' }, 'oops'])(
    '没有可识别的原因时说是范围设置：%j',
    (details) => {
      expect(errorText(err(403, 'POLICY_DENIED', details))).toBe(POLICY_DENIED_FALLBACK);
    },
  );

  it.each([
    [err(403, 'CONSENT_REQUIRED'), '需要先同意最新版本的用户协议'],
    [err(422, 'MINOR_CONSENT_REQUIRED'), '绑定家长'],
    [err(403, 'GUARDIAN_CONSENT_REQUIRED'), '家长同意'],
    [err(422, 'GUARDIAN_CONSENT_REQUIRED'), '家长同意'],
    [err(503, 'UPSTREAM_UNAVAILABLE', undefined, '第三方服务不可用'), '暂时连不上'],
  ])('其他有原因的错误码不再说“没有权限”：%#', (error, part) => {
    const text = errorText(error);
    expect(text).toContain(part);
    expect(text).not.toBe('暂时没有权限查看。');
  });
});

describe('errorAction', () => {
  it.each([
    err(403, 'POLICY_DENIED', { reason: 'GUARDIAN_CONSENT_REQUIRED' }),
    err(403, 'GUARDIAN_CONSENT_REQUIRED'),
    err(422, 'MINOR_CONSENT_REQUIRED'),
  ])('需要家长同意 → /me 的家长绑定区：%#', (error) => {
    expect(errorAction(error)).toEqual({ href: '/me', label: '去绑定家长' });
  });

  it.each([undefined, { key: 'chat.media' }, { reason: 'SOMETHING_NEW' }])(
    '范围设置 → /me/privacy：%j',
    (details) => {
      expect(errorAction(err(403, 'POLICY_DENIED', details))).toEqual({
        href: '/me/privacy',
        label: '查看范围设置',
      });
    },
  );

  it.each([
    err(403, 'POLICY_DENIED', { reason: 'QUIET_HOURS' }),
    err(403, 'POLICY_DENIED', { reason: 'CREATOR_VERIFICATION_REQUIRED' }),
    err(403, 'FORBIDDEN'),
    err(403, 'FEATURE_DISABLED', { feature: 'live' }),
    err(503, 'UPSTREAM_UNAVAILABLE'),
    new Error('boom'),
  ])('没有合适的下一步时不给链接：%#', (error) => {
    expect(errorAction(error)).toBeNull();
  });
});
