import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Card, Input, Space, Table, Typography } from 'antd';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { FormSheet } from './Resources';
import { payload } from './Fields';
import { fieldsFor, request, money, type Row } from './model';

export function PaymentRecords({
  id,
  type,
  status,
}: {
  id: string;
  type: 'orders' | 'registrations';
  status: string;
}) {
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    cache = useQueryClient();
  const [refreshError, setRefreshError] = useState('');
  const [active, choose] = useState<Row | null>(null),
    [manual, setManual] = useState<'MARK_PAID' | 'REFUND' | null>(null);
  const history = useQuery({
    queryKey: ['desk', 'payment-history', type, id],
    queryFn: () => request<Row[]>('get', type + '/{id}/payments', { keys: { id } }),
  });
  const process = can(type === 'orders' ? 'order:process' : 'registration:process');
  const route = type + '/{id}/payment/refund',
    shape = fieldsFor(route, 'post');
  const manualRoute = type + '/{id}/transition',
    manualField = manual === 'MARK_PAID' ? 'payment' : 'refund';
  const manualShape = {
    properties: { [manualField]: fieldsFor(manualRoute, 'post').properties?.[manualField] ?? {} },
    required: [manualField],
  };
  async function refresh() {
    await Promise.all(
      [
        'desk',
        'registration',
        'registrations',
        'registration-payment',
        'registration-stats',
        'dashboard',
      ].map((k) => cache.invalidateQueries({ queryKey: [k] })),
    );
  }
  const holds = history.data?.some((r) => r.blocksOffline);
  return (
    <section className="event-desk">
      <h3>{pick(['支付流水', 'Payment transactions'])}</h3>
      {refreshError && <Alert message={refreshError} type="error" />}
      {history.isError && <Alert type="error" message={history.error.message} />}
      <Table
        size="small"
        scroll={{ x: true }}
        pagination={false}
        loading={history.isFetching}
        rowKey="id"
        dataSource={history.data ?? []}
        columns={[
          {
            title: pick(['渠道 / 流水号', 'Channel / payment ID']),
            render: (_, r: Row) => (
              <>
                {String(r.provider)} · {String(r.channelMode)}
                <br />
                {String(r.id)}
                <br />
                {String(r.transactionId || '')}
              </>
            ),
          },
          {
            title: pick(['金额', 'Amount']),
            render: (_, r: Row) =>
              money(
                Number(r.amount),
                String(r.currency),
                locale,
                r.currency === 'CNY' ? 2 : undefined,
              ),
          },
          {
            title: pick(['状态 / 差异', 'Status / exception']),
            render: (_, r: Row) => (
              <>
                {String(r.status)}
                <br />
                {r.exception ? String(r.exception) : ''}
              </>
            ),
          },
          {
            title: pick(['操作', 'Actions']),
            render: (_, r: Row) =>
              process ? (
                <Space wrap>
                  {r.channelMode !== 'MOCK' &&
                    ['CREATED', 'REFUNDING', 'CLOSED'].includes(String(r.status)) && (
                      <Button
                        size="small"
                        onClick={async () => {
                          try {
                            await request('post', type + '/{id}/payments/{paymentId}/refresh', {
                              keys: { id, paymentId: String(r.id) },
                            });
                            await refresh();
                          } catch (e) {
                            setRefreshError((e as Error).message);
                          }
                        }}
                      >
                        {pick(['向渠道查单', 'Query provider'])}
                      </Button>
                    )}
                  {((r.status === 'PAID' && (!r.exception || r.exception === 'LATE_RECEIPT')) ||
                    ['REFUND_CLOSED', 'REFUND_LATE_CLOSED'].includes(String(r.exception))) && (
                    <Button size="small" onClick={() => choose(r)}>
                      {r.status === 'PAID'
                        ? pick(['原路退款', 'Refund original payment'])
                        : pick(['重试已关闭退款', 'Retry closed refund'])}
                    </Button>
                  )}
                </Space>
              ) : null,
          },
        ]}
      />
      {type === 'orders' && process && history.isSuccess && !holds && (
        <Space>
          {status === 'AWAITING_PAYMENT' && (
            <Button onClick={() => setManual('MARK_PAID')}>
              {pick(['确认线下收款', 'Record offline payment'])}
            </Button>
          )}
          {['PAID', 'SHIPPED', 'COMPLETED'].includes(status) && (
            <Button onClick={() => setManual('REFUND')}>
              {pick(['登记线下退款', 'Record offline refund'])}
            </Button>
          )}
        </Space>
      )}
      {active && (
        <FormSheet
          title={pick(['原路退款', 'Refund original payment'])}
          schema={shape}
          omit={
            type === 'registrations' || active.exception
              ? ['paymentId', 'retryClosed', 'expectedRefundRequestNo', 'restock']
              : ['paymentId', 'retryClosed', 'expectedRefundRequestNo']
          }
          initial={{
            amount: active.refundAmount ?? active.amount,
            remark: active.refundRemark ?? '',
            restock: active.restock,
          }}
          close={() => choose(null)}
          submit={async (draft) => {
            await request('post', route, {
              keys: { id },
              body: {
                ...payload(shape, draft),
                paymentId: active.id,
                ...(active.status === 'REFUNDING'
                  ? { retryClosed: true, expectedRefundRequestNo: active.refundRequestNo }
                  : {}),
              },
            });
            await refresh();
          }}
        >
          <p>
            {String(active.provider)} · {String(active.transactionId ?? active.id)} ·{' '}
            {String(active.currency)}
          </p>
        </FormSheet>
      )}
      {manual && (
        <FormSheet
          title={pick(
            manual === 'MARK_PAID'
              ? ['确认线下收款', 'Record offline payment']
              : ['登记线下退款', 'Record offline refund'],
          )}
          schema={manualShape}
          initial={{}}
          close={() => setManual(null)}
          submit={async (draft) => {
            await request('post', manualRoute, {
              keys: { id },
              body: { action: manual, ...payload(manualShape, draft) },
              idempotencyKey: crypto.randomUUID(),
            });
            await refresh();
          }}
        />
      )}
    </section>
  );
}
export function ChannelStatus() {
  const { pick } = useI18n();
  const q = useQuery({
    queryKey: ['desk', 'payments/channels'],
    queryFn: () => request<Row[]>('get', 'payments/channels'),
  });
  return (
    <Card title={pick(['收款渠道', 'Payment channels'])}>
      {q.isError && <Alert message={q.error.message} type="error" />}
      {q.data?.map((g) => (
        <p key={String(g.provider)}>
          <b>
            {g.provider === 'ALIPAY'
              ? pick(['支付宝', 'Alipay'])
              : pick(['微信支付', 'WeChat Pay'])}
          </b>{' '}
          ·{' '}
          {g.configured
            ? String(g.environment)
            : pick(['待配置商户', 'Merchant configuration pending'])}{' '}
          ·{' '}
          {Array.isArray(g.businesses) && g.businesses.length
            ? g.businesses.join(', ')
            : pick(['尚未启用业务', 'No business enabled'])}
          <br />
          {pick(['收款主体', 'Payee'])} {String(g.payee || pick(['待确认', 'Pending']))} ·{' '}
          {pick(['结算币种', 'Settlement currency'])}{' '}
          {String(g.settlementCurrency || pick(['待确认', 'Pending']))}
        </p>
      ))}
    </Card>
  );
}
export function Reconciliation() {
  const { pick } = useI18n(),
    [date, select] = useState(''),
    [selected, setSelected] = useState<string | null>(null);
  const q = useQuery({
    queryKey: ['desk', 'payments/reconciliation', selected],
    enabled: selected !== null,
    queryFn: () =>
      request<Row>('get', 'payments/reconciliation', { query: { date: selected || undefined } }),
    retry: false,
  });
  return (
    <Space direction="vertical">
      <Space>
        <Input
          type="date"
          value={date}
          aria-label={pick(['账单日期', 'Statement date'])}
          onChange={(e) => select(e.target.value)}
        />
        <Button
          loading={q.isFetching}
          onClick={() => (selected === date ? void q.refetch() : setSelected(date))}
        >
          {pick(['核对渠道账单', 'Reconcile statements'])}
        </Button>
      </Space>
      {q.isError && <Alert type="error" message={q.error.message} />}
      {q.data && (
        <>
          <Typography.Text>
            {String(q.data.date)} · {pick(['已核对', 'Checked'])} {String(q.data.checked)}
          </Typography.Text>
          <Table
            dataSource={((q.data.differences as Row[]) || []).map((r, i) => ({ ...r, key: i }))}
            rowKey="key"
            pagination={false}
            columns={[
              { title: pick(['支付单号或渠道', 'Payment ID or channel']), dataIndex: 'paymentId' },
              { title: pick(['差异原因', 'Difference']), dataIndex: 'reason' },
            ]}
          />
        </>
      )}
    </Space>
  );
}
