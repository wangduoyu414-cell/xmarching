import { PageContainer, ProTable, type ProColumns } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { Col, Row, Tag, Typography } from 'antd';
import dayjs from 'dayjs';
import { call, client, MAX_PAGE_SIZE, type AuditLog } from '../api';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { formatDateTime } from '../utils';

interface AuditQuery {
  adminId?: string;
  action?: string;
  resourceType?: string;
  resourceId?: string;
  range?: [string, string];
}

function JsonBlock({ title, value }: { title: string; value: unknown }) {
  return (
    <div>
      <Typography.Text type="secondary">{title}</Typography.Text>
      <pre
        style={{
          margin: '4px 0 0',
          padding: 12,
          background: '#f6f8fa',
          borderRadius: 6,
          fontSize: 12,
          whiteSpace: 'pre-wrap',
          wordBreak: 'break-all',
        }}
      >
        {value === null || value === undefined ? '—' : JSON.stringify(value, null, 2)}
      </pre>
    </div>
  );
}

/** 操作日志：只读（03 文档 §3.4 审计日志） */
export function AuditLogsPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const handleError = useApiErrorHandler();
  // 管理员名单用于把 adminId 显示成名字；没有管理员管理权限时只显示 ID
  const admins = useQuery({
    queryKey: ['admins', 'all'],
    enabled: can('admin:manage'),
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/admins', {
          params: { query: { page: 1, pageSize: MAX_PAGE_SIZE } },
        }),
      ),
    select: (data) => data.items,
  });
  const adminName = (id: string | null) =>
    id ? (admins.data?.find((admin) => admin.id === id)?.displayName ?? id) : t('audit.system');

  const columns: ProColumns<AuditLog>[] = [
    {
      title: t('audit.time'),
      dataIndex: 'createdAt',
      search: false,
      width: 160,
      render: (_, row) => formatDateTime(row.createdAt),
    },
    {
      title: t('audit.timeRange'),
      dataIndex: 'range',
      valueType: 'dateTimeRange',
      hideInTable: true,
    },
    {
      title: t('audit.admin'),
      dataIndex: 'adminId',
      valueType: 'select',
      fieldProps: {
        showSearch: true,
        options: admins.data?.map((admin) => ({ label: admin.displayName, value: admin.id })),
      },
      render: (_, row) => adminName(row.adminId),
    },
    { title: t('audit.action'), dataIndex: 'action', render: (_, row) => <Tag>{row.action}</Tag> },
    { title: t('audit.resourceType'), dataIndex: 'resourceType' },
    { title: t('audit.resourceId'), dataIndex: 'resourceId', copyable: true },
    { title: t('audit.ip'), dataIndex: 'ip', search: false },
    { title: t('audit.reason'), dataIndex: 'reason', search: false, ellipsis: true },
  ];

  return (
    <PageContainer title={t('audit.title')}>
      <ProTable<AuditLog, AuditQuery>
        rowKey="id"
        columns={columns}
        search={{ labelWidth: 'auto' }}
        pagination={{ defaultPageSize: 20, showSizeChanger: true }}
        scroll={{ x: 'max-content' }}
        expandable={{
          expandedRowRender: (row) => (
            <Row gutter={16}>
              <Col xs={24} md={12}>
                <JsonBlock title={t('audit.before')} value={row.before} />
              </Col>
              <Col xs={24} md={12}>
                <JsonBlock title={t('audit.after')} value={row.after} />
              </Col>
            </Row>
          ),
        }}
        request={async (params) => {
          try {
            const [from, to] = params.range ?? [];
            const result = await call(() =>
              client.GET('/api/admin/v1/audit-logs', {
                params: {
                  query: {
                    page: params.current,
                    pageSize: params.pageSize,
                    adminId: params.adminId,
                    action: params.action?.trim() || undefined,
                    resourceType: params.resourceType?.trim() || undefined,
                    resourceId: params.resourceId?.trim() || undefined,
                    from: from ? dayjs(from).toISOString() : undefined,
                    to: to ? dayjs(to).toISOString() : undefined,
                  },
                },
              }),
            );
            return { data: result.items, total: result.total, success: true };
          } catch (error) {
            handleError(error);
            return { data: [], total: 0, success: false };
          }
        }}
      />
    </PageContainer>
  );
}
