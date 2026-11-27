import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Alert, Input, Space, Table, Tabs } from 'antd';
import { PageContainer } from '@ant-design/pro-components';
import { useI18n } from '../i18n';
import { useAuth } from '../auth';
import { ResourceTable, type Resource } from './Resources';
import { WEB_ORIGIN } from '../config';
import { display, label, request, type Row } from './model';
const relations: Resource = {
  list: 'editorial-relations',
  detail: 'editorial-relations/{id}',
  write: 'article:write',
  columns: ['ownerName', 'targetName', 'evidence', 'enabled', 'sort', 'startAt', 'endAt'],
  filters: ['ownerType'],
};
const sources: Resource = {
  list: 'marketing-sources',
  detail: 'marketing-sources/{code}',
  write: 'article:write',
  columns: ['code', 'name', 'channel', 'targetName', 'enabled'],
};
export function SourcesReport() {
  const { pick, locale } = useI18n(),
    [from, setFrom] = useState(''),
    [to, setTo] = useState('');
  const q = useQuery({
    queryKey: ['desk', 'stats/sources', from, to],
    queryFn: () => request<Row[]>('get', 'stats/sources', { query: { from, to } }),
  });
  return (
    <>
      <Space wrap>
        <label>
          {pick(['开始日期', 'Start date'])}
          <Input type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label>
          {pick(['结束日期', 'End date'])}
          <Input type="date" value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
      </Space>
      <p>
        {pick([
          '按上海业务日汇总。收款和退款归入各自发生日，金额按人民币元展示。',
          'Shanghai business dates. Receipts and refunds use their own transaction date. Base amounts are shown in CNY.',
        ])}
      </p>
      {q.isError && <Alert type="error" message={q.error.message} />}
      <Table
        loading={q.isFetching}
        dataSource={q.data ?? []}
        scroll={{ x: 'max-content' }}
        pagination={false}
        rowKey={(r) => String(r.code ?? '')}
        columns={[
          'code',
          'channel',
          'impressions',
          'clicks',
          'visits',
          'messages',
          'registrations',
          'accepted',
          'cancelledRegistrations',
          'orders',
          'cancelledOrders',
          'payments',
          'paidBase',
          'refunds',
          'refundBase',
          'netBase',
          'byCurrency',
        ].map((k) => ({
          key: k,
          title: label(k, locale),
          render: (_: unknown, r: Row) =>
            k === 'code' && r.code == null
              ? pick(['未知来源', 'Unknown source'])
              : k.endsWith('Base')
                ? new Intl.NumberFormat(locale, { style: 'currency', currency: 'CNY' }).format(
                    Number(r[k]) / 100,
                  )
                : display(r[k], locale),
        }))}
      />
    </>
  );
}
export function MarketingDesk() {
  const { pick, locale } = useI18n(),
    { can } = useAuth();
  return (
    <PageContainer
      className="event-desk"
      title={pick(['内容关联与推广', 'Content links and sources'])}
    >
      <Tabs
        items={[
          {
            key: 'links',
            label: pick(['内容关联', 'Editorial links']),
            children: <ResourceTable resource={relations} />,
          },
          {
            key: 'sources',
            label: pick(['推广入口', 'Campaign links']),
            children: (
              <ResourceTable
                resource={sources}
                rowChildren={(r) => (
                  <p>
                    <a
                      target="_blank"
                      rel="noreferrer"
                      href={
                        WEB_ORIGIN +
                        '/api/v1/go/' +
                        encodeURIComponent(String(r.code)) +
                        '?lang=' +
                        locale
                      }
                    >
                      {pick(['推广链接', 'Campaign link'])} · {String(r.code)}
                    </a>
                  </p>
                )}
              />
            ),
          },
          ...(can('revenue:read')
            ? [
                {
                  key: 'report',
                  label: pick(['来源与转化', 'Sources and conversions']),
                  children: <SourcesReport />,
                },
              ]
            : []),
        ]}
      />
    </PageContainer>
  );
}
