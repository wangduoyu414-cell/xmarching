import { PageContainer } from '@ant-design/pro-components';
import { Alert, App, Button, DatePicker, Space, Tabs } from 'antd';
import { useState } from 'react';
import { ResourceTable } from '../management/Resources';
import { request, type Row } from '../management/model';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useRetryKey } from './shared';

const permission = 'ecosystem_market:write';
function Assets({ row }: { row: Row }) {
  const { pick } = useI18n(),
    { message } = App.useApp();
  return (
    <Space wrap>
      {((row.fileIds as string[]) ?? []).map((fileId, i) => (
        <Button
          key={fileId}
          onClick={async () => {
            try {
              const file = await request<{ url: string }>(
                'get',
                'market/items/{id}/files/{fileId}',
                { keys: { id: String(row.id), fileId } },
              );
              window.open(file.url, '_blank', 'noopener,noreferrer');
            } catch (e) {
              message.error((e as Error).message);
            }
          }}
        >
          {pick(['查看文件', 'Review asset'])} {i + 1}
        </Button>
      ))}
    </Space>
  );
}
export function MarketPage() {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message } = App.useApp(),
    retry = useRetryKey();
  const [period, setPeriod] = useState(''),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  return (
    <PageContainer title={pick(['创作者市场', 'Creator market'])}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Alert
          type="info"
          showIcon
          message={pick([
            '作品和创作者须通过审核。默认模拟收款；真实月结按原交易分佣并释放卖方余额，净额扣除渠道实际手续费，分成比例在购买时固定。',
            'Verify works and creators. Mock is the default. Live monthly statements settle original payments and release seller balances after actual channel fees; shares are fixed at purchase.',
          ])}
        />
        <Tabs
          items={[
            {
              key: 'items',
              label: pick(['作品审核', 'Works']),
              children: (
                <ResourceTable
                  resource={{
                    list: 'market/items',
                    detail: 'market/items/{id}',
                    columns: ['title', 'creatorName', 'kind', 'price', 'currency', 'status'],
                    filters: ['status', 'q'],
                    actions: [
                      {
                        title: ['审核 / 下架', 'Review / Unpublish'],
                        route: 'market/items/{id}/review',
                        method: 'post',
                        permission,
                        idempotent: true,
                        fields: ['decision', 'reason'],
                        prepare: (r) => ({
                          ...r,
                          decision: r.status === 'PENDING_REVIEW' ? 'APPROVE' : 'REJECT',
                          reason: '',
                        }),
                      },
                    ],
                  }}
                  rowChildren={(row) => <Assets row={row} />}
                />
              ),
            },
            {
              key: 'creators',
              label: pick(['创作者', 'Creators']),
              children: (
                <ResourceTable
                  resource={{
                    list: 'creator-profiles',
                    columns: ['displayName', 'ownerType', 'verified', 'payoutReady', 'status'],
                    filters: ['status', 'q'],
                    labels: {
                      payoutReady: [
                        '收款已开通（真实账户到平台结算页核验）',
                        'Payout ready (verify live accounts in settlements)',
                      ],
                      hasTaxInfo: ['已登记税务信息', 'Tax information recorded'],
                      taxInfo: ['税务备注（加密保存）', 'Tax reference (encrypted)'],
                      contractRef: ['分成合同编号', 'Revenue contract'],
                      reason: ['操作依据', 'Reason'],
                    },
                    actions: [
                      {
                        title: ['认证与收款设置', 'Creator settings'],
                        route: 'creator-profiles/{id}',
                        method: 'patch',
                        permission,
                        idempotent: true,
                        fields: ['status', 'payoutReady', 'contractRef', 'taxInfo', 'reason'],
                        prepare: (r) => ({ ...r, taxInfo: undefined, reason: '' }),
                      },
                    ],
                  }}
                />
              ),
            },
            {
              key: 'rules',
              label: pick(['分成规则', 'Revenue shares']),
              children: (
                <ResourceTable
                  resource={{
                    list: 'revenue-share-rules',
                    detail: 'revenue-share-rules/{id}',
                    write: permission,
                    idempotent: true,
                    columns: ['level', 'refId', 'creatorRate'],
                    labels: {
                      creatorRate: ['创作者比例（0—1）', 'Creator share (0–1)'],
                      refId: ['对应编号（平台填写 PLATFORM）', 'Reference (PLATFORM for platform)'],
                    },
                  }}
                />
              ),
            },
            {
              key: 'settlements',
              label: pick(['月结与税务', 'Monthly settlements']),
              children: (
                <Space direction="vertical" style={{ width: '100%' }}>
                  {can(permission) && (
                    <Space>
                      <DatePicker
                        picker="month"
                        onChange={(value) => setPeriod(value?.format('YYYY-MM') ?? '')}
                      />
                      <Button
                        loading={busy}
                        disabled={!period}
                        onClick={async () => {
                          setBusy(true);
                          try {
                            await request('post', 'creator-settlements/build', {
                              body: { period },
                              idempotencyKey: retry({ period }),
                            });
                            setRevision((v) => v + 1);
                            message.success(pick(['结算单已生成', 'Settlements generated']));
                          } catch (e) {
                            message.error((e as Error).message);
                          } finally {
                            setBusy(false);
                          }
                        }}
                      >
                        {pick(['生成已结束月份的结算单', 'Build closed month'])}
                      </Button>
                    </Space>
                  )}
                  <ResourceTable
                    key={revision}
                    resource={{
                      list: 'creator-settlements',
                      detail: 'creator-settlements/{id}',
                      columns: [
                        'creatorId',
                        'period',
                        'gross',
                        'fees',
                        'refunds',
                        'creatorAmount',
                        'taxWithheld',
                        'currency',
                        'status',
                      ],
                      filters: ['status'],
                      actions: [
                        {
                          title: ['税务与发票', 'Tax and invoice'],
                          route: 'creator-settlements/{id}',
                          method: 'patch',
                          permission,
                          idempotent: true,
                          allowed: (r) => r.status === 'DRAFT',
                          fields: ['taxWithheld', 'invoiceStatus', 'invoiceRef'],
                        },
                        {
                          title: ['审批结算', 'Approve settlement'],
                          route: 'creator-settlements/{id}/approve',
                          method: 'post',
                          permission,
                          idempotent: true,
                          allowed: (r) => r.status === 'DRAFT',
                          fields: ['decision', 'reason'],
                          prepare: (r) => ({ ...r, decision: 'APPROVE', reason: '' }),
                        },
                        {
                          title: ['执行 / 查询结算', 'Settle / reconcile'],
                          route: 'creator-settlements/{id}/pay',
                          method: 'post',
                          permission,
                          idempotent: true,
                          allowed: (r) =>
                            ['APPROVED', 'PROCESSING', 'UNCERTAIN'].includes(String(r.status)),
                          fields: [],
                        },
                      ],
                    }}
                  />
                </Space>
              ),
            },
            {
              key: 'licenses',
              label: pick(['购买与授权', 'Purchases and licenses']),
              children: (
                <ResourceTable
                  resource={{
                    list: 'market/licenses',
                    detail: 'market/licenses/{id}',
                    columns: [
                      'title',
                      'buyerUserId',
                      'teamId',
                      'seasonId',
                      'amount',
                      'currency',
                      'status',
                    ],
                    actions: [
                      {
                        title: ['全额退款', 'Full refund'],
                        route: 'market/licenses/{id}/refund',
                        method: 'post',
                        permission,
                        idempotent: true,
                        allowed: (r) => r.status === 'ACTIVE' && Number(r.amount) > 0,
                        fields: ['paymentId', 'amount', 'remark'],
                        prepare: (r) => ({ ...r, paymentId: undefined, remark: '' }),
                      },
                    ],
                  }}
                />
              ),
            },
          ]}
        />
      </Space>
    </PageContainer>
  );
}
