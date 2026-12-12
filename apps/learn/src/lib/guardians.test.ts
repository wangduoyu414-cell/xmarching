import { describe, expect, it } from 'vitest';
import {
  approvedGuardian,
  awaitingMyDecision,
  isCurrentConsent,
  matchesPurchase,
  matchesMarketConsent,
} from './guardians';

describe('监护关系与同意请求', () => {
  it('换季、换团、改价和作品改版均需重新同意', () => {
    const quote = {
      itemId: 'item',
      itemVersion: 1,
      teamId: 'team',
      seasonId: 's1',
      amount: 20,
      currency: 'CNY',
    };
    expect(matchesMarketConsent({ ...quote }, quote)).toBe(true);
    for (const diff of [
      { itemId: 'other' },
      { itemVersion: 2 },
      { teamId: 'other' },
      { seasonId: 's2' },
      { amount: 30 },
      { currency: 'USD' },
    ]) {
      expect(matchesMarketConsent({ ...quote, ...diff }, quote)).toBe(false);
    }
  });
  it('购课校验套餐版本、月数、金额与币种', () => {
    const quote = { packageId: 'p1', packageVersion: 1, months: 1, amount: 100, currency: 'CNY' };
    expect(matchesPurchase({ ...quote }, quote)).toBe(true);
    expect(matchesPurchase(undefined, quote)).toBe(false);
    for (const diff of [
      { packageId: 'p2' },
      { packageVersion: 2 },
      { months: 2 },
      { amount: 200 },
      { currency: 'USD' },
    ]) {
      expect(matchesPurchase({ ...quote, ...diff }, quote)).toBe(false);
    }
  });
  it('从分页结果取当前孩子的有效绑定，跳过他人和已撤回的记录', () => {
    const active = {
      childUserId: 'student',
      guardianUserId: 'parent',
      status: 'APPROVED',
    } as const;
    const items = [
      { ...active, childUserId: 'other' },
      { ...active, status: 'REVOKED' as const },
      active,
    ];
    expect(approvedGuardian({ items }, 'student')).toBe(active);
    expect(approvedGuardian({ items })).toBeUndefined();
    expect(approvedGuardian(undefined, 'student')).toBeUndefined();
    expect(approvedGuardian({ items: items.slice(0, 2) }, 'student')).toBeUndefined();
  });
  it('孩子确认绑定，家长确认后续授权，不能替对方操作', () => {
    const bind = { responderUserId: 'student', status: 'PENDING' } as const;
    const camera = { responderUserId: 'parent', status: 'PENDING' } as const;
    const requests = [bind, camera, { ...bind, status: 'APPROVED' as const }];
    expect(awaitingMyDecision(requests, 'student')).toEqual([bind]);
    expect(awaitingMyDecision(requests, 'parent')).toEqual([camera]);
    expect(awaitingMyDecision(requests)).toEqual([]);
  });
  it('即便页面保持打开，也不显示已过期或撤销的授权', () => {
    const expiresAt = '2026-12-01T00:00:00Z';
    const expiry = Date.parse(expiresAt);
    expect(isCurrentConsent({ status: 'APPROVED', expiresAt }, expiry - 1)).toBe(true);
    expect(isCurrentConsent({ status: 'APPROVED', expiresAt }, expiry)).toBe(false);
    expect(isCurrentConsent({ status: 'REVOKED', expiresAt }, expiry - 1)).toBe(false);
  });
});
