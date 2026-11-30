import { Injectable } from '@nestjs/common';
import { BizException } from '../common/errors/biz.exception';
export interface SettlementProvider {
  readonly name: string;
  open(orgId: string): Promise<{ accountRef: string }>;
  payout(input: {
    requestNo: string;
    accountRef: string;
    amount: number;
    currency: string;
  }): Promise<{ reference: string; amount: number; currency: string }>;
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
/** Simulation only. PlatformFinance settles native original payments; this adapter never sends an aggregate live transfer. */
@Injectable()
export class SettlementProviders {
  readonly adapter: SettlementProvider = {
    name: 'MOCK',
    open: async (orgId) => ({ accountRef: 'mock-org:' + orgId }),
    payout: async (input) => {
      if (
        !input.accountRef.startsWith('mock-org:') ||
        input.currency !== 'CNY' ||
        !Number.isSafeInteger(input.amount) ||
        input.amount < 0
      )
        throw new BizException('VALIDATION_FAILED');
      return {
        reference: 'mock-payout:' + input.requestNo,
        amount: input.amount,
        currency: input.currency,
      };
    },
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
