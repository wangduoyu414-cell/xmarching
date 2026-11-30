import { PageContainer } from '@ant-design/pro-components';
import { Alert, App, Button, Space, Tabs, Typography } from 'antd';
import { useState } from 'react';
import { Link } from 'react-router';
import { ResourceTable } from '../management/Resources';
import { ReferenceSelect } from '../management/Fields';
import { request, type Row } from '../management/model';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useRetryKey } from './shared';
const permission = 'ecosystem_matching:write';
function DealDetails({ row }: { row: Row }) {
  const { pick } = useI18n(),
    { message } = App.useApp();
  const [dispute, setDispute] = useState<Row>();
  return (
    <Space direction="vertical">
      {!!row.disputeCaseId && (
        <Button
          onClick={async () => {
            try {
              setDispute(
                await request<Row>('get', 'deals/{id}/dispute', { keys: { id: String(row.id) } }),
              );
            } catch (e) {
              message.error((e as Error).message);
            }
          }}
        >
          {pick(['查看争议说明', 'View dispute'])}
        </Button>
      )}
      {dispute && (
        <Typography.Paragraph>
          {String(dispute.reason)}
          {dispute.resolutionReason ? ' / ' + String(dispute.resolutionReason) : ''}
        </Typography.Paragraph>
      )}
      <Button
        onClick={async () => {
          try {
            const payment = await request<Row | null>('get', 'deals/{id}/payment', {
              keys: { id: String(row.id) },
            });
            if (payment?.url) window.open(String(payment.url), '_blank', 'noopener,noreferrer');
            else message.info(pick(['暂无待处理的支付或退款', 'No pending payment or refund']));
          } catch (e) {
            message.error((e as Error).message);
          }
        }}
      >
        {pick(['查看支付 / 退款', 'View payment / refund'])}
      </Button>
    </Space>
  );
}
export function SettlementsPage() {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message } = App.useApp(),
    retry = useRetryKey();
  const [orgId, setOrgId] = useState(''),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  return (
    <PageContainer title={pick(['平台收款与结算', 'Platform payments and settlements'])}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Alert
          showIcon
          type="info"
          message={pick([
            '默认使用模拟收款；真实收款须启用渠道产品并核验卖方进件。实际结算扣除渠道手续费和固定佣金，完成表示卖方余额已释放。',
            'Mock payments are the default. Live collection requires an approved product and verified merchant onboarding. Settlement releases seller funds after actual fees and fixed commission.',
          ])}
        />
        {can('ecosystem_foundation:read') && (
          <Link to="/ecosystem/policies">
            {pick(['成交方式、佣金与确认期限', 'Deal mode, commission and deadlines'])}
          </Link>
        )}
        <Tabs
          items={[
            {
              key: 'native-accounts',
              label: pick(['渠道收款开户', 'Merchant onboarding']),
              children: (
                <ResourceTable
                  resource={{
                    list: 'platform-finance/accounts',
                    write: permission,
                    idempotent: true,
                    columns: [
                      'ownerType',
                      'ownerId',
                      'provider',
                      'applicationNo',
                      'merchantId',
                      'status',
                      'checkedAt',
                    ],
                    labels: {
                      ownerType: ['收款主体类型', 'Owner type'],
                      ownerId: ['机构 / 创作者档案 ID', 'Organization / creator profile ID'],
                      applicationNo: ['渠道进件请求号', 'Onboarding request'],
                      merchantId: ['渠道商户号', 'Merchant ID'],
                      checkedAt: ['最后核验时间', 'Last checked'],
                    },
                    actions: [
                      {
                        title: ['核验 / 暂停', 'Check / suspend'],
                        route: 'platform-finance/accounts/{id}/check',
                        method: 'post',
                        permission,
                        idempotent: true,
                        fields: ['action'],
                        prepare: (r) => ({ ...r, action: 'CHECK' }),
                      },
                    ],
                  }}
                />
              ),
            },
            {
              key: 'native-settlements',
              label: pick(['渠道逐笔结算', 'Native settlements']),
              children: (
                <ResourceTable
                  resource={{
                    list: 'platform-finance/settlements',
                    columns: [
                      'paymentId',
                      'commission',
                      'feeAmount',
                      'netAmount',
                      'status',
                      'reference',
                      'failure',
                    ],
                    labels: {
                      paymentId: ['原支付单', 'Original payment'],
                      commission: ['佣金（分）', 'Commission (minor units)'],
                      feeAmount: ['实扣手续费（分）', 'Actual fee (minor units)'],
                      netAmount: ['卖方实得（分）', 'Seller proceeds (minor units)'],
                      failure: ['待处理原因', 'Pending reason'],
                    },
                  }}
                />
              ),
            },
            {
              key: 'accounts',
              label: pick(['模拟开户', 'Mock accounts']),
              children: (
                <Space direction="vertical" style={{ width: '100%' }}>
                  {can(permission) && can('ecosystem_organizations:read') && (
                    <Space>
                      <ReferenceSelect
                        resource="orgs"
                        value={orgId}
                        labelText={pick(['机构', 'Organization'])}
                        onChange={(v) => setOrgId(String(v ?? ''))}
                      />
                      <Button
                        disabled={!orgId}
                        loading={busy}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await request('post', 'orgs/{id}/payout-account', {
                              keys: { id: orgId },
                              idempotencyKey: retry({ orgId }),
                            });
                            setRevision((v) => v + 1);
                          } catch (e) {
                            message.error((e as Error).message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        {pick(['建立开户记录', 'Create account record'])}
                      </Button>
                    </Space>
                  )}
                  <ResourceTable
                    key={revision}
                    resource={{
                      list: 'payout-accounts',
                      detail: 'payout-accounts/{id}',
                      columns: ['orgName', 'status', 'provider', 'hasAccount'],
                      filters: ['status'],
                      labels: {
                        orgName: ['机构', 'Organization'],
                        hasAccount: ['已开通收款', 'Account provisioned'],
                        provider: ['支付服务', 'Payment provider'],
                        reason: ['操作依据', 'Reason'],
                      },
                      actions: [
                        {
                          title: ['开通 / 暂停', 'Activate / Suspend'],
                          route: 'payout-accounts/{id}/action',
                          method: 'post',
                          permission,
                          idempotent: true,
                          fields: ['action', 'reason'],
                        },
                      ],
                    }}
                  />
                </Space>
              ),
            },
            {
              key: 'settlements',
              label: pick(['分账记录', 'Settlements']),
              children: (
                <ResourceTable
                  resource={{
                    list: 'settlements',
                    detail: 'settlements/{id}',
                    columns: [
                      'dealId',
                      'grossAmount',
                      'commission',
                      'netAmount',
                      'feeAmount',
                      'feePending',
                      'currency',
                      'status',
                      'settledAt',
                    ],
                    filters: ['status'],
                    labels: {
                      grossAmount: ['成交金额（分）', 'Gross (minor units)'],
                      commission: ['佣金（分）', 'Commission (minor units)'],
                      netAmount: ['机构应得（分）', 'Seller proceeds (minor units)'],
                      feePending: ['手续费待对账', 'Fee awaiting reconciliation'],
                      feeAmount: ['渠道手续费（分）', 'Channel fee (minor units)'],
                      splitRequestNo: ['分账申请号', 'Split request'],
                      reference: ['分账流水', 'Provider reference'],
                      failure: ['失败原因', 'Failure'],
                    },
                    actions: [
                      {
                        title: ['重试分账', 'Retry settlement'],
                        route: 'settlements/{id}/retry',
                        method: 'post',
                        permission,
                        idempotent: true,
                        allowed: (r) =>
                          ['PENDING', 'FAILED', 'UNCERTAIN', 'PROCESSING'].includes(
                            String(r.status),
                          ),
                        fields: ['reason'],
                      },
                    ],
                  }}
                />
              ),
            },
            {
              key: 'disputes',
              label: pick(['争议与退款', 'Disputes and refunds']),
              children: (
                <ResourceTable
                  initialFilters={{ status: 'DISPUTED' }}
                  resource={{
                    list: 'deals',
                    detail: 'deals/{id}',
                    columns: ['buyerId', 'providerId', 'amount', 'currency', 'status'],
                    filters: ['status'],
                    actions: [
                      {
                        title: ['裁定争议', 'Resolve dispute'],
                        route: 'deals/{id}/resolve-dispute',
                        method: 'post',
                        permission,
                        idempotent: true,
                        allowed: (r) => r.status === 'DISPUTED',
                        fields: ['decision', 'reason'],
                        prepare: (r) => ({ ...r, decision: 'REFUND', reason: '' }),
                      },
                      {
                        title: ['处理退款', 'Process refund'],
                        route: 'deals/{id}/payments/refund',
                        method: 'post',
                        permission,
                        idempotent: true,
                        allowed: (r) =>
                          r.mode === 'PLATFORM_PAY' &&
                          ['REFUNDING', 'CANCELLED'].includes(String(r.status)),
                        fields: ['paymentId', 'amount', 'remark'],
                        prepare: (r) => ({
                          ...r,
                          paymentId: r.paymentId,
                          amount: r.amount,
                          remark: '',
                        }),
                      },
                    ],
                  }}
                  rowChildren={(row) =>
                    row.mode === 'PLATFORM_PAY' ? <DealDetails row={row} /> : null
                  }
                />
              ),
            },
          ]}
        />
      </Space>
    </PageContainer>
  );
}
