import { Injectable } from '@nestjs/common';
import { BizException } from '../common/errors/biz.exception';
export interface SettlementProvider {
  readonly name: string;
  open(orgId: string): Promise<{ accountRef: string }>;
  split(input: {
    requestNo: string;
    paymentId: string;
    accountRef: string;
    grossAmount: number;
    commission: number;
    netAmount: number;
    currency: string;
  }): Promise<{ requestNo: string; reference: string; netAmount: number; currency: string }>;
}
/** Simulates provider-held funds and idempotent splits; it never moves money. */
@Injectable()
export class SettlementProviders {
  readonly adapter: SettlementProvider = {
    name: 'MOCK',
    open: async (orgId) => ({ accountRef: 'mock-org:' + orgId }),
    split: async (input) => {
      if (
        !input.accountRef.startsWith('mock-org:') ||
        input.currency !== 'CNY' ||
        input.grossAmount !== input.commission + input.netAmount
      )
        throw new BizException('VALIDATION_FAILED');
      return {
        requestNo: input.requestNo,
        reference: 'mock-split:' + input.requestNo,
        netAmount: input.netAmount,
        currency: input.currency,
      };
    },
  };
}
