import { PageContainer } from '@ant-design/pro-components';
import { Alert, Card, Tabs } from 'antd';
import { useI18n } from '../i18n';
import { ResourceTable } from '../management/Resources';
const permission = 'ecosystem_organizations:write';
export function OrgBillingPage() {
  const { pick } = useI18n();
  return (
    <PageContainer title={pick(['机构会员与产品', 'Organization membership and products'])}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '套餐与优惠默认停用。年费使用最小货币单位，折扣系数 0.8 表示实付八折。退款撤回对应权益，已开发票由运营继续处理。',
          'Plans and promotions start disabled. Prices use minor currency units; a rate of 0.8 charges 80%. Refunds revoke access and issued invoices require follow-up.',
        ])}
      />
      <Tabs
        items={[
          {
            key: 'subscriptions',
            label: pick(['订阅与付款', 'Subscriptions']),
            children: (
              <ResourceTable
                resource={{
                  list: 'org-subscriptions',
                  detail: 'org-subscriptions/{id}',
                  columns: ['orgId', 'status', 'payAmount', 'currency', 'endAt', 'paidOffline'],
                  filters: ['orgId', 'status'],
                  actions: [
                    {
                      title: ['登记线下到账', 'Record offline payment'],
                      route: 'org-subscriptions/{id}/confirm-offline',
                      method: 'post',
                      permission,
                      idempotent: true,
                      allowed: (r) => r.status === 'PENDING_PAYMENT',
                      fields: ['paidAt', 'reference', 'reason'],
                      prepare: (r) => ({
                        version: r.version,
                        amount: r.payAmount,
                        currency: r.currency,
                      }),
                    },
                    {
                      title: ['登记线下全额退款', 'Record full offline refund'],
                      route: 'org-subscriptions/{id}/refund-offline',
                      method: 'post',
                      permission,
                      idempotent: true,
                      allowed: (r) =>
                        r.paidOffline === true &&
                        ['ACTIVE', 'GRACE', 'EXPIRED'].includes(String(r.status)),
                      fields: ['refundedAt', 'reference', 'reason'],
                      prepare: (r) => ({
                        version: r.version,
                        amount: r.payAmount,
                        currency: r.currency,
                      }),
                    },
                    {
                      title: ['取消待付订阅', 'Cancel pending subscription'],
                      route: 'org-subscriptions/{id}/cancel',
                      method: 'post',
                      permission,
                      idempotent: true,
                      allowed: (r) => r.status === 'PENDING_PAYMENT',
                      fields: [],
                      prepare: (r) => ({ version: r.version }),
                    },
                  ],
                }}
                rowChildren={(row) => (
                  <Card title={pick(['支付记录', 'Payment records'])}>
                    <ResourceTable
                      keys={{ id: String(row.id) }}
                      resource={{
                        list: 'org-subscriptions/{id}/payments',
                        columns: [
                          'provider',
                          'channelMode',
                          'status',
                          'amount',
                          'blocksOffline',
                          'exception',
                        ],
                        actions: [
                          {
                            title: ['在线全额退款', 'Full online refund'],
                            route: 'org-subscriptions/{id}/payment/refund',
                            method: 'post',
                            permission,
                            idempotent: true,
                            result: true,
                            allowed: (p) => p.status === 'PAID',
                            fields: ['remark'],
                            keys: () => ({ id: String(row.id) }),
                            prepare: (p) => ({ paymentId: p.id, amount: p.amount, restock: false }),
                          },
                          {
                            title: ['核对支付状态', 'Refresh payment'],
                            route: 'org-subscriptions/{id}/payments/{paymentId}/refresh',
                            method: 'post',
                            permission,
                            idempotent: true,
                            result: true,
                            keys: (p) => ({ id: String(row.id), paymentId: String(p.id) }),
                          },
                        ],
                      }}
                    />
                  </Card>
                )}
              />
            ),
          },
          {
            key: 'plans',
            label: pick(['套餐', 'Plans']),
            children: (
              <ResourceTable
                resource={{
                  list: 'org-plans',
                  detail: 'org-plans/{id}',
                  write: permission,
                  idempotent: true,
                  columns: ['name', 'code', 'annualPrice', 'currency', 'enabled'],
                  filters: ['q'],
                  createPreset: () => ({
                    enabled: false,
                    annualPrice: 0,
                    currency: 'CNY',
                    sort: 0,
                    benefits: {
                      monthlyQuotes: 10,
                      products: 20,
                      weeklyBrandPosts: 1,
                      memberSeats: 5,
                      analyticsTier: 'BASIC',
                      publishOpportunities: true,
                    },
                  }),
                }}
              />
            ),
          },
          {
            key: 'promotions',
            label: pick(['入驻优惠', 'Promotions']),
            children: (
              <ResourceTable
                resource={{
                  list: 'org-promotions',
                  detail: 'org-promotions/{id}',
                  write: permission,
                  idempotent: true,
                  columns: ['name', 'kind', 'value', 'durationMonths', 'joinTo', 'enabled'],
                  filters: ['q'],
                  labels: {
                    value: ['折扣系数或优惠价（最小单位）', 'Rate or fixed price (minor units)'],
                    joinTo: ['入驻截止时间（不含）', 'Join before (exclusive)'],
                  },
                  createPreset: () => ({
                    enabled: false,
                    kind: 'FREE',
                    value: 0,
                    durationMonths: 12,
                    orgTypes: [],
                    regionCodes: [],
                    foundingPartnerOnly: false,
                    autoApply: true,
                    priority: 0,
                  }),
                }}
              />
            ),
          },
          {
            key: 'invoices',
            label: pick(['发票', 'Invoices']),
            children: (
              <ResourceTable
                resource={{
                  list: 'org-invoice-requests',
                  detail: 'org-invoice-requests/{id}',
                  columns: ['title', 'subscriptionId', 'type', 'status'],
                  filters: ['orgId', 'status'],
                  actions: [
                    {
                      title: ['交付发票', 'Issue invoice'],
                      route: 'org-invoice-requests/{id}/issue',
                      method: 'post',
                      permission,
                      idempotent: true,
                      allowed: (r) => r.status === 'PENDING',
                      fields: ['fileId', 'reason'],
                      prepare: (r) => ({ version: r.version }),
                    },
                    {
                      title: ['退回申请', 'Reject request'],
                      route: 'org-invoice-requests/{id}/reject',
                      method: 'post',
                      permission,
                      idempotent: true,
                      allowed: (r) => r.status === 'PENDING',
                      fields: ['reason'],
                      prepare: (r) => ({ version: r.version }),
                    },
                  ],
                }}
              />
            ),
          },
          {
            key: 'products',
            label: pick(['机构产品', 'Products']),
            children: (
              <ResourceTable
                resource={{
                  list: 'org-products',
                  detail: 'org-products/{id}',
                  write: permission,
                  idempotent: true,
                  columns: ['name', 'orgId', 'gearModelId', 'teamCount', 'enabled'],
                  filters: ['orgId', 'q'],
                  createPreset: () => ({ enabled: false, imageFileIds: [] }),
                }}
              />
            ),
          },
        ]}
      />
    </PageContainer>
  );
}
