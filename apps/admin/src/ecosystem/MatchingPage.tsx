import { PageContainer } from '@ant-design/pro-components';
import { Alert, App, Button, Card, Space, Tabs } from 'antd';
import { Link } from 'react-router';
import { downloadExport } from '../api';
import { useI18n } from '../i18n';
import { ResourceTable, type Action } from '../management/Resources';
import { request, type Row } from '../management/model';
const permission = 'ecosystem_matching:write';
const version = (r: Row) => ({ version: r.version });
function Files({ row, type }: { row: Row; type: 'requests' | 'quotes' | 'deals' }) {
  const { message } = App.useApp(),
    { pick } = useI18n();
  const answers = Array.isArray(row.fields) ? (row.fields as Row[]) : [];
  const ids = [
    ...new Set(
      [
        ...(Array.isArray(row.attachments) ? row.attachments : []),
        ...(Array.isArray(row.attachmentIds) ? row.attachmentIds : []),
        ...answers.flatMap((a) => (Array.isArray(a.fileIds) ? a.fileIds : [])),
      ].map(String),
    ),
  ];
  return (
    <Space wrap>
      {ids.map((id, i) => (
        <Button
          key={id}
          onClick={async () => {
            try {
              const f = await request<Row>('get', `${type}/{id}/files/{fileId}`, {
                keys: { id: String(row.id), fileId: id },
              });
              window.open(String(f.url), '_blank', 'noopener,noreferrer');
            } catch (e) {
              message.error((e as Error).message);
            }
          }}
        >
          {pick(['私密附件', 'Private attachment'])} {i + 1}
        </Button>
      ))}
    </Space>
  );
}
function Quotes({ requestRow }: { requestRow: Row }) {
  const { pick } = useI18n();
  return (
    <Card title={pick(['报价与沟通', 'Quotes and discussion'])}>
      <ResourceTable
        initialFilters={{ requestId: String(requestRow.id) }}
        resource={{
          list: 'quotes',
          detail: 'quotes/{id}',
          columns: ['providerName', 'amount', 'currency', 'leadTimeDays', 'status'],
          filters: ['status'],
          actions: [
            {
              title: ['列入候选', 'Shortlist'],
              route: 'quotes/{id}/shortlist',
              method: 'post',
              permission,
              idempotent: true,
              keys: (r) => ({ id: String(r.id) }),
              prepare: version,
              allowed: (r) => r.status === 'SUBMITTED',
            },
            {
              title: ['选定成交', 'Award quote'],
              route: 'requests/{id}/award',
              method: 'post',
              permission,
              idempotent: true,
              keys: () => ({ id: String(requestRow.id) }),
              fields: ['mode'],
              prepare: (r) => ({
                quoteId: r.id,
                expectedAmount: r.amount,
                mode: 'MATCH_ONLY',
                version: requestRow.version,
              }),
              allowed: (r) =>
                ['SUBMITTED', 'SHORTLISTED'].includes(String(r.status)) &&
                ['OPEN', 'EVALUATING'].includes(String(requestRow.status)),
            },
          ],
        }}
        rowChildren={(r) => (
          <Space direction="vertical" style={{ width: '100%' }}>
            <Files row={r} type="quotes" />
            <ResourceTable
              resource={{
                list: 'quotes/{id}/comments',
                columns: ['body', 'status', 'createdAt'],
                filters: [],
              }}
              keys={{ id: String(r.id) }}
            />
          </Space>
        )}
      />
    </Card>
  );
}
export function MatchingPage() {
  const { pick } = useI18n(),
    { message } = App.useApp();
  const action = (
    name: string,
    title: [string, string],
    statuses: string[],
    reason = false,
  ): Action => ({
    title,
    route: 'requests/{id}/' + name,
    method: 'post',
    permission,
    idempotent: true,
    prepare: version,
    fields: reason ? ['reason'] : [],
    allowed: (r) => statuses.includes(String(r.status)),
  });
  return (
    <PageContainer title={pick(['需求对接与评价', 'Requests and reviews'])}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '需求发布后冻结模板。线下合作由双方分别确认完成；运营可填写原因取消。价格使用最小货币单位。',
          'Published requests retain their template. Both parties confirm offline fulfillment; operators can cancel with a reason. Prices use minor currency units.',
        ])}
      />
      <Tabs
        items={[
          {
            key: 'requests',
            label: pick(['需求与报价', 'Requests and quotes']),
            children: (
              <ResourceTable
                resource={{
                  list: 'requests',
                  detail: 'requests/{id}',
                  columns: ['displayName', 'categoryCode', 'quantity', 'deliveryDate', 'status'],
                  filters: ['q', 'category', 'status', 'buyerType', 'buyerId'],
                  actions: [
                    action('publish', ['发布需求', 'Publish request'], ['DRAFT']),
                    action('close', ['结束收报价', 'Close for quotes'], ['OPEN'], true),
                    action(
                      'cancel',
                      ['取消需求', 'Cancel request'],
                      ['DRAFT', 'OPEN', 'EVALUATING'],
                      true,
                    ),
                  ],
                }}
                rowChildren={(r) => (
                  <Space direction="vertical" style={{ width: '100%' }}>
                    <Files row={r} type="requests" />
                    <Space>
                      {(['xlsx', 'pdf'] as const).map((format) => (
                        <Button
                          key={format}
                          onClick={async () => {
                            try {
                              await downloadExport(
                                '/api/admin/v1/requests/' + r.id + '/comparison',
                                { format },
                                'comparison.' + format,
                              );
                            } catch (e) {
                              message.error((e as Error).message);
                            }
                          }}
                        >
                          {pick(['导出比价', 'Export comparison'])} {format.toUpperCase()}
                        </Button>
                      ))}
                    </Space>
                    <Quotes requestRow={r} />
                  </Space>
                )}
              />
            ),
          },
          {
            key: 'deals',
            label: pick(['成交与交付', 'Deals and delivery']),
            children: (
              <ResourceTable
                resource={{
                  list: 'deals',
                  detail: 'deals/{id}',
                  columns: ['buyerType', 'buyerId', 'providerId', 'amount', 'currency', 'status'],
                  filters: ['orgId', 'buyerId', 'status'],
                  actions: [
                    {
                      title: ['登记交付', 'Record delivery'],
                      route: 'deals/{id}/deliver',
                      method: 'post',
                      permission,
                      idempotent: true,
                      prepare: version,
                      fields: ['note', 'attachmentIds'],
                      allowed: (r) => r.status === 'AWARDED' && !r.cancelRequestedBy,
                    },
                    {
                      title: ['取消合作', 'Cancel cooperation'],
                      route: 'deals/{id}/cancel',
                      method: 'post',
                      permission,
                      idempotent: true,
                      prepare: version,
                      fields: ['reason'],
                      allowed: (r) => ['AWARDED', 'DELIVERED'].includes(String(r.status)),
                    },
                  ],
                }}
                rowChildren={(r) => <Files row={r} type="deals" />}
              />
            ),
          },
          {
            key: 'reviews',
            label: pick(['成交评价', 'Deal reviews']),
            children: (
              <>
                <p>
                  <Link to="/ecosystem/moderation">
                    {pick(['评价审核、举报与申诉', 'Review moderation, reports and appeals'])}
                  </Link>
                </p>
                <ResourceTable
                  resource={{
                    list: 'reviews',
                    detail: 'reviews/{id}',
                    columns: [
                      'providerId',
                      'quality',
                      'timeliness',
                      'communication',
                      'value',
                      'status',
                    ],
                    filters: ['providerType', 'providerId', 'status'],
                  }}
                />
              </>
            ),
          },
          {
            key: 'templates',
            label: pick(['品类需求模板', 'Request templates']),
            children: (
              <ResourceTable
                resource={{
                  list: 'rfq-templates',
                  detail: 'rfq-templates/{id}',
                  write: permission,
                  idempotent: true,
                  columns: ['categoryCode', 'version', 'enabled'],
                  filters: ['category'],
                  createPreset: () => ({ enabled: false, fields: [], requiredAttachments: [] }),
                  labels: {
                    categoryCode: ['品类代码', 'Category code'],
                    fields: ['问题字段', 'Question fields'],
                    requiredAttachments: ['必传附件字段', 'Required attachment fields'],
                  },
                }}
              />
            ),
          },
        ]}
      />
    </PageContainer>
  );
}
