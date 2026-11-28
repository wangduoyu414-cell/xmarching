import { PageContainer } from '@ant-design/pro-components';
import { Alert, Card, Tabs } from 'antd';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { ResourceTable } from '../management/Resources';
const permission = 'ecosystem_learning:write';
export function LearningCommercePage() {
  const { pick } = useI18n(),
    { can } = useAuth();
  return (
    <PageContainer title={pick(['学习开通与订单', 'Learning access and orders'])}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '后台团体开通属于人工授权，请填写依据。兑换码导出含有效凭证，仅发给指定领取人。订单只支持全额退款，退款后撤回对应权益。',
          'Manual group grants require a reason. Code exports contain redeemable credentials; share them only with intended recipients. Full refunds revoke the corresponding access.',
        ])}
      />
      <Tabs
        items={[
          {
            key: 'packages',
            label: pick(['课程套餐', 'Packages']),
            children: (
              <ResourceTable
                resource={{
                  list: 'learn-packages',
                  detail: 'learn-packages/{id}',
                  write: permission,
                  idempotent: true,
                  columns: ['name', 'code', 'resourceType', 'monthlyPrice', 'currency', 'enabled'],
                  filters: ['q', 'enabled'],
                  createPreset: () => ({ enabled: false, resourceType: 'COURSE', currency: 'CNY' }),
                }}
              />
            ),
          },
          {
            key: 'groups',
            label: pick(['团体开通', 'Group access']),
            children: (
              <ResourceTable
                resource={{
                  list: 'group-activations',
                  detail: 'group-activations/{id}',
                  write: permission,
                  idempotent: true,
                  columns: [
                    'buyerName',
                    'packageName',
                    'seats',
                    'usedSeats',
                    'validFrom',
                    'validTo',
                    'status',
                  ],
                  filters: ['packageId', 'status'],
                  createPreset: () => ({ buyerType: 'SCHOOL', seats: 60 }),
                }}
              />
            ),
          },
          {
            key: 'codes',
            label: pick(['兑换码批次', 'Redemption batches']),
            children: (
              <ResourceTable
                resource={{
                  list: 'redeem-code-batches',
                  detail: 'redeem-code-batches/{id}',
                  write: permission,
                  idempotent: true,
                  columns: [
                    'packageName',
                    'channel',
                    'count',
                    'usedCount',
                    'months',
                    'validTo',
                    'status',
                  ],
                  filters: ['packageId', 'status'],
                  createPreset: () => ({ count: 10 }),
                }}
                rowChildren={(row) =>
                  can(permission) ? (
                    <Card title={pick(['本批次兑换码', 'Batch codes'])}>
                      <ResourceTable
                        keys={{ id: String(row.id) }}
                        resource={{
                          list: 'redeem-code-batches/{id}/codes',
                          columns: ['code', 'status', 'usedBy', 'usedAt'],
                          labels: { code: ['兑换码', 'Redemption code'] },
                          exports: permission,
                        }}
                      />
                    </Card>
                  ) : null
                }
              />
            ),
          },
          {
            key: 'orders',
            label: pick(['学习订单', 'Learning orders']),
            children: (
              <ResourceTable
                resource={{
                  list: 'learn-orders',
                  detail: 'learn-orders/{id}',
                  columns: [
                    'packageName',
                    'userId',
                    'months',
                    'amount',
                    'currency',
                    'status',
                    'paymentDeadlineAt',
                  ],
                  actions: [
                    {
                      title: ['登记线下到账', 'Record offline payment'],
                      route: 'learn-orders/{id}/confirm-offline',
                      method: 'post',
                      permission,
                      idempotent: true,
                      allowed: (r) => r.status === 'PENDING_PAYMENT',
                      prepare: (r) => ({
                        version: r.version,
                        amount: r.amount,
                        currency: r.currency,
                        paidAt: new Date().toISOString(),
                      }),
                    },
                    {
                      title: ['登记线下退款', 'Record offline refund'],
                      route: 'learn-orders/{id}/refund-offline',
                      method: 'post',
                      permission,
                      idempotent: true,
                      allowed: (r) => r.status === 'PAID' && !r.paymentId,
                      prepare: (r) => ({
                        version: r.version,
                        amount: r.amount,
                        currency: r.currency,
                        refundedAt: new Date().toISOString(),
                      }),
                    },
                    {
                      title: ['取消待付订单', 'Cancel unpaid order'],
                      route: 'learn-orders/{id}/cancel',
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
                        list: 'learn-orders/{id}/payments',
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
                            title: ['在线全额退款', 'Request full online refund'],
                            route: 'learn-orders/{id}/payment/refund',
                            method: 'post',
                            permission,
                            idempotent: true,
                            result: true,
                            fields: ['remark'],
                            allowed: (payment) => payment.status === 'PAID',
                            keys: () => ({ id: String(row.id) }),
                            prepare: (payment) => ({
                              amount: payment.amount,
                              paymentId: payment.id,
                              restock: false,
                            }),
                          },
                          {
                            title: ['核对支付状态', 'Refresh payment status'],
                            route: 'learn-orders/{id}/payments/{paymentId}/refresh',
                            method: 'post',
                            permission,
                            idempotent: true,
                            result: true,
                            keys: (payment) => ({
                              id: String(row.id),
                              paymentId: String(payment.id),
                            }),
                          },
                        ],
                      }}
                    />
                  </Card>
                )}
              />
            ),
          },
        ]}
      />
    </PageContainer>
  );
}
