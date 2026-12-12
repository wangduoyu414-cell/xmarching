import type { components } from '@xmarching/api-types';

type Binding = Pick<
  components['schemas']['GuardianBindingDto'],
  'childUserId' | 'guardianUserId' | 'status'
>;
type Decision = Pick<components['schemas']['GuardianRequestDto'], 'responderUserId' | 'status'>;

/** 绑定是分页响应。只有本人的有效监护关系可以发起新的授权请求。 */
export function approvedGuardian<T extends Binding>(
  page: { items: readonly T[] } | undefined,
  childId?: string,
): T | undefined {
  return childId
    ? page?.items.find((b) => b.childUserId === childId && b.status === 'APPROVED')
    : undefined;
}

/** 请求列表包含双方的记录。绑定确认由出示二维码的人完成。 */
export function awaitingMyDecision<T extends Decision>(
  requests: readonly T[] | undefined,
  userId?: string,
): T[] {
  return userId
    ? (requests ?? []).filter((r) => r.status === 'PENDING' && r.responderUserId === userId)
    : [];
}

export function isCurrentConsent(request: { status: string; expiresAt: string }, now = Date.now()) {
  return (
    (request.status === 'PENDING' || request.status === 'APPROVED') &&
    Date.parse(request.expiresAt) > now
  );
}

type PurchaseQuote = Omit<components['schemas']['LearningPurchaseQuoteDto'], 'packageName'>;
type MarketQuote = Pick<
  components['schemas']['MarketConsentDto'],
  'itemId' | 'itemVersion' | 'teamId' | 'seasonId' | 'amount' | 'currency'
>;

/** 购买授权只适用于当次报价，套餐或作品改版、换团、换赛季都需重新申请。 */
export function matchesPurchase(actual: PurchaseQuote | undefined, quote: PurchaseQuote) {
  return (
    actual?.packageId === quote.packageId &&
    actual.packageVersion === quote.packageVersion &&
    actual.months === quote.months &&
    actual.amount === quote.amount &&
    actual.currency === quote.currency
  );
}

export function matchesMarketConsent(actual: MarketQuote, quote: MarketQuote) {
  return (
    actual.itemId === quote.itemId &&
    actual.itemVersion === quote.itemVersion &&
    actual.teamId === quote.teamId &&
    actual.seasonId === quote.seasonId &&
    actual.amount === quote.amount &&
    actual.currency === quote.currency
  );
}
