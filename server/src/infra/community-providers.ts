import { Injectable } from '@nestjs/common';

export interface ContentSafetyProvider {
  inspect(input: { requestId: string; text: string; imageIds: string[] }): Promise<{
    provider: string;
    verdict: 'PASS' | 'REVIEW' | 'BLOCK';
    reason: string;
  }>;
}
export interface DigestDeliveryProvider {
  deliver(input: { requestId: string; userId: string; notificationId: string }): Promise<{
    provider: string;
    delivered: boolean;
  }>;
}
@Injectable()
export class CommunityProviders {
  // These mocks exercise the workflow only; neither safety approval nor WeChat delivery is real.
  readonly safety: ContentSafetyProvider = {
    inspect: async ({ text }) => ({
      provider: 'MOCK',
      verdict: text.includes('[mock:block]')
        ? 'BLOCK'
        : text.includes('[mock:review]')
          ? 'REVIEW'
          : 'PASS',
      reason: 'Local simulated content safety',
    }),
  };
  readonly digest: DigestDeliveryProvider = {
    deliver: async () => ({ provider: 'MOCK', delivered: false }),
  };
}
