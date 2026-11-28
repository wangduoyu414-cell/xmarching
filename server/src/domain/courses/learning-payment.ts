import { BizException } from '../../common/errors/biz.exception';
import { Env } from '../../config/env';
import { PlanPayInputDto } from '../ecosystem/shared.dto';
import { Payments } from '../payments/payments';
import { PayDto } from '../payments/payment.dto';
export function learningPayInput(input: PlanPayInputDto, env: Env): PayDto {
  if (input.method === 'MOCK' && env.get('PAYMENT_MODE') !== 'MOCK')
    throw new BizException('FEATURE_DISABLED');
  const methods = {
    WECHAT_JSAPI: 'JSAPI',
    WECHAT_NATIVE: 'NATIVE',
    ALIPAY_PAGE: 'PC',
    MOCK: 'NATIVE',
  } as const;
  return {
    method: methods[input.method],
    returnUrl: input.returnUrl ?? new URL('/learn/me/entitlements', env.get('WEB_ORIGIN')).href,
    expectedAmountBase: input.expectedAmountBase,
  };
}
export function learningPaymentView(p: ReturnType<Payments['view']> | null) {
  if (!p) return null;
  return {
    id: p.id,
    status: p.status === 'CREATED' ? 'PENDING' : p.status,
    amount: p.amount,
    currency: p.currency,
    provider: p.channelMode === 'MOCK' ? 'MOCK' : p.provider === 'WECHAT_PAY' ? 'WECHAT' : 'ALIPAY',
    action: p.mockUrl ? 'REDIRECT' : (p.checkout?.kind.toUpperCase() ?? 'NONE'),
    ...(p.mockUrl || p.checkout?.url ? { url: p.mockUrl ?? p.checkout?.url } : {}),
    ...(p.checkout?.parameters ? { parameters: p.checkout.parameters } : {}),
    expiresAt: p.expiresAt.toISOString(),
  };
}
