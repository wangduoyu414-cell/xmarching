import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Card, Input, Pagination, Space, Tag, Typography } from 'antd';
import { useState } from 'react';
import { call, client } from '../api';
import { useI18n } from '../i18n';
import { PaymentRecords } from './PaymentRecords';

export function DriveOrders() {
  const { pick, locale } = useI18n();
  const [page, setPage] = useState(1);
  const [q, search] = useState('');
  const [open, show] = useState('');
  const query = useQuery({
    queryKey: ['desk', 'drive-orders', q, page],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/drive/orders', { params: { query: { page, pageSize: 10, q } } }),
      ),
  });
  const labels = {
    PAID: pick(['使用中', 'Active']),
    AWAITING_PAYMENT: pick(['待付款', 'Awaiting payment']),
    CANCELLED: pick(['已取消', 'Cancelled']),
    REFUNDED: pick(['已退款', 'Refunded']),
    EXPIRED: pick(['已到期', 'Expired']),
  };
  return (
    <div>
      <Space wrap style={{ marginBottom: 16 }}>
        <Input.Search
          allowClear
          style={{ width: 'min(360px,70vw)' }}
          placeholder={pick(['输入完整扩容订单号', 'Exact storage order ID'])}
          onSearch={(v) => {
            search(v.trim());
            setPage(1);
          }}
        />
        <Button onClick={() => void query.refetch()} loading={query.isFetching}>
          {pick(['刷新', 'Refresh'])}
        </Button>
      </Space>
      {query.isError && <Alert type="error" message={query.error.message} />}
      {query.isPending && <Card loading />}
      {query.data && !query.data.total && (
        <Card>{pick(['没有符合条件的扩容订单', 'No matching drive orders'])}</Card>
      )}
      {query.data?.items.map((order) => (
        <Card key={order.id} size="small" style={{ marginBottom: 12 }}>
          <Space wrap>
            <Tag color={order.status === 'PAID' ? 'green' : 'default'}>{labels[order.status]}</Tag>
            <strong style={{ overflowWrap: 'anywhere' }}>{order.packName}</strong>
            <span>
              {order.sizeMiB} MiB · {order.days} {pick(['天', 'days'])}
            </span>
            {order.amount !== null && (
              <strong>
                {new Intl.NumberFormat(locale, { style: 'currency', currency: 'CNY' }).format(
                  order.amount / 100,
                )}
              </strong>
            )}
          </Space>
          <div
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: 12,
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: 8,
            }}
          >
            <Typography.Text style={{ overflowWrap: 'anywhere' }} copyable>
              {order.id}
            </Typography.Text>
            <Typography.Text type="secondary">
              {pick(['下单', 'Ordered'])} {new Date(order.createdAt).toLocaleString(locale)}
              {order.expiresAt && !order.refundedAt
                ? ' · ' +
                  pick(['到期', 'Expires']) +
                  ' ' +
                  new Date(order.expiresAt).toLocaleString(locale)
                : ''}
            </Typography.Text>
            <Button
              onClick={() => show(open === order.id ? '' : order.id)}
              aria-expanded={open === order.id}
            >
              {open === order.id
                ? pick(['收起流水', 'Hide payments'])
                : pick(['查看流水', 'View payments'])}
            </Button>
          </div>
          {open === order.id && (
            <PaymentRecords id={order.id} type="drive/orders" status={order.status} />
          )}
        </Card>
      ))}
      <Pagination
        current={page}
        pageSize={10}
        total={query.data?.total ?? 0}
        hideOnSinglePage
        showSizeChanger={false}
        onChange={setPage}
      />
    </div>
  );
}
