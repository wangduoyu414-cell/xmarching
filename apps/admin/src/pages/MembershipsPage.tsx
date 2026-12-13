import { DownloadOutlined, EyeOutlined } from '@ant-design/icons';
import {
  ModalForm,
  PageContainer,
  ProFormSelect,
  ProFormTextArea,
  ProTable,
  type ActionType,
  type ProColumns,
  type ProFormInstance,
} from '@ant-design/pro-components';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  App,
  Alert,
  Button,
  Descriptions,
  Drawer,
  Empty,
  Space,
  Spin,
  Tag,
  Timeline,
  Typography,
} from 'antd';
import dayjs from 'dayjs';
import { useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  call,
  client,
  downloadExport,
  MAX_PAGE_SIZE,
  type MembershipItem,
  type MembershipStatus,
} from '../api';
import { useAuth } from '../auth';
import { pickText, useContentLocales, type LText } from '../content/content';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { useReturnRow, useTableReturn } from '../useListReturn';
import { formatDateTime } from '../utils';

const STATUSES: MembershipStatus[] = [
  'PENDING',
  'APPROVED',
  'REJECTED',
  'EXPIRED',
  'REVOKED',
  'WITHDRAWN',
];
const STATUS_COLOR: Record<MembershipStatus, string> = {
  PENDING: 'gold',
  APPROVED: 'success',
  REJECTED: 'error',
  EXPIRED: 'default',
  REVOKED: 'error',
  WITHDRAWN: 'default',
};
const TYPES = ['INDIVIDUAL', 'ORGANIZATION'] as const;
const ROLES = ['ENTHUSIAST', 'COACH_JUDGE', 'TEAM_LEADER', 'OTHER'] as const;

interface Filters {
  q?: string;
  status?: MembershipStatus;
  levelCode?: string;
  type?: (typeof TYPES)[number];
  role?: (typeof ROLES)[number];
  submitted?: [string, string];
  tab: 'pending' | 'all';
}

const clearFilters: Omit<Filters, 'tab'> = {
  q: undefined,
  status: undefined,
  levelCode: undefined,
  type: undefined,
  role: undefined,
  submitted: undefined,
};

/** 会员等级下拉（审核时可以改等级） */
export function useMembershipLevels() {
  return useQuery({
    queryKey: ['membership-levels', 'all'],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/membership-levels', {
          params: { query: { page: 1, pageSize: MAX_PAGE_SIZE } },
        }),
      ),
    select: (data) => data.items,
  });
}

type Action = 'approve' | 'reject' | 'revoke' | 'reveal';

/** 一条登记的详情：资料、证件（脱敏，可按权限查看完整号码）、处理记录和审核操作 */
function MembershipDrawer({
  id,
  onClose,
  onChanged,
}: {
  id: string | null;
  onClose: () => void;
  onChanged: () => void;
}) {
  const { t } = useI18n();
  const { can } = useAuth();
  const { message } = App.useApp();
  const handleError = useApiErrorHandler();
  const { defaultLocale } = useContentLocales();
  const levels = useMembershipLevels();
  const queryClient = useQueryClient();
  const [action, setAction] = useState<Action | null>(null);
  const [revealed, setRevealed] = useState<string | null>(null);
  const detail = useQuery({
    queryKey: ['membership', id],
    queryFn: () =>
      call(() => client.GET('/api/admin/v1/memberships/{id}', { params: { path: { id: id! } } })),
    enabled: !!id,
  });
  const record = detail.data;

  const done = async (text: string) => {
    message.success(text);
    setAction(null);
    await queryClient.invalidateQueries({ queryKey: ['membership', id] });
    await queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    onChanged();
  };

  const submit = async (values: { levelCode?: string; reason?: string }) => {
    if (!record) return false;
    const path = { params: { path: { id: record.id } } };
    try {
      if (action === 'approve') {
        await call(() =>
          client.POST('/api/admin/v1/memberships/{id}/review', {
            ...path,
            body: { action: 'APPROVE', levelCode: values.levelCode },
          }),
        );
        await done(t('memberships.approved'));
      } else if (action === 'reject') {
        await call(() =>
          client.POST('/api/admin/v1/memberships/{id}/review', {
            ...path,
            body: { action: 'REJECT', reason: values.reason?.trim() },
          }),
        );
        await done(t('memberships.rejected'));
      } else if (action === 'revoke') {
        await call(() =>
          client.POST('/api/admin/v1/memberships/{id}/revoke', {
            ...path,
            body: { reason: values.reason?.trim() ?? '' },
          }),
        );
        await done(t('memberships.revoked'));
      } else if (action === 'reveal') {
        const { idNumber } = await call(() =>
          client.POST('/api/admin/v1/memberships/{id}/reveal-id-number', {
            ...path,
            body: { reason: values.reason?.trim() ?? '' },
          }),
        );
        setRevealed(idNumber);
        setAction(null);
      }
      return true;
    } catch (error) {
      handleError(error);
      return false;
    }
  };

  const reasonRules = (min: number) => [
    { required: true, whitespace: true, message: t('common.required') },
    { min, max: 200, message: t('memberships.reasonLength', { min }) },
  ];
  const canReview = can('membership:review');

  return (
    <Drawer
      title={
        record
          ? `${record.realName} · ${t(`memberships.status.${record.status}`)}`
          : t('memberships.detail')
      }
      open={!!id}
      onClose={() => {
        setRevealed(null);
        onClose();
      }}
      width={640}
      destroyOnHidden
      extra={
        record && canReview ? (
          <Space>
            {record.status === 'PENDING' && (
              <>
                <Button danger onClick={() => setAction('reject')}>
                  {t('memberships.reject')}
                </Button>
                <Button type="primary" onClick={() => setAction('approve')}>
                  {t('memberships.approve')}
                </Button>
              </>
            )}
            {record.status === 'APPROVED' && (
              <Button danger onClick={() => setAction('revoke')}>
                {t('memberships.revoke')}
              </Button>
            )}
          </Space>
        ) : null
      }
    >
      {!record ? (
        <Spin style={{ display: 'block', marginTop: 48 }} />
      ) : (
        <Space direction="vertical" size={20} style={{ width: '100%' }}>
          {record.status === 'REJECTED' && record.rejectReason && (
            <Alert
              type="error"
              showIcon
              message={t('memberships.rejectReasonShown', { reason: record.rejectReason })}
            />
          )}
          {record.status === 'REVOKED' && record.revokeReason && (
            <Alert
              type="warning"
              showIcon
              message={t('memberships.revokeReasonShown', { reason: record.revokeReason })}
            />
          )}
          <Descriptions column={1} size="small" bordered styles={{ label: { width: 140 } }}>
            <Descriptions.Item label={t('memberships.statusLabel')}>
              <Tag color={STATUS_COLOR[record.status]}>
                {t(`memberships.status.${record.status}`)}
              </Tag>
            </Descriptions.Item>
            <Descriptions.Item label={t('memberships.level')}>
              {record.level.name}
            </Descriptions.Item>
            {record.memberNo && (
              <Descriptions.Item label={t('memberships.memberNo')}>
                <Typography.Text code copyable>
                  {record.memberNo}
                </Typography.Text>
              </Descriptions.Item>
            )}
            {record.validFrom && (
              <Descriptions.Item label={t('memberships.validity')}>
                {formatDateTime(record.validFrom)} –{' '}
                {record.validTo ? formatDateTime(record.validTo) : t('memberships.noExpiry')}
              </Descriptions.Item>
            )}
            <Descriptions.Item label={t('memberships.typeRole')}>
              {t(`memberships.type.${record.type}`)} · {t(`memberships.role.${record.role}`)}
            </Descriptions.Item>
            {record.organizationName && (
              <Descriptions.Item label={t('memberships.organization')}>
                {record.organizationName}
              </Descriptions.Item>
            )}
            <Descriptions.Item label={t('memberships.realName')}>
              {record.realName}
            </Descriptions.Item>
            <Descriptions.Item label={t('memberships.idNumber')}>
              <Space wrap>
                {t(`memberships.idType.${record.idType}`)}
                <Typography.Text code copyable={!!revealed}>
                  {revealed ?? record.idNumberMasked}
                </Typography.Text>
                {!revealed && can('membership:reveal_id') && (
                  <Button size="small" icon={<EyeOutlined />} onClick={() => setAction('reveal')}>
                    {t('memberships.reveal')}
                  </Button>
                )}
              </Space>
            </Descriptions.Item>
            <Descriptions.Item label={t('memberships.phone')}>
              {record.phone ? `${record.phone.countryCode} ${record.phone.number}` : '—'}
            </Descriptions.Item>
            <Descriptions.Item label={t('memberships.email')}>
              {record.email ?? '—'}
            </Descriptions.Item>
            <Descriptions.Item label={t('memberships.region')}>
              {record.country.name} · {record.region}
            </Descriptions.Item>
            <Descriptions.Item label={t('memberships.occupation')}>
              {record.occupation}
            </Descriptions.Item>
            {record.remark && (
              <Descriptions.Item label={t('memberships.remark')}>
                <Typography.Paragraph style={{ margin: 0, whiteSpace: 'pre-wrap' }}>
                  {record.remark}
                </Typography.Paragraph>
              </Descriptions.Item>
            )}
            <Descriptions.Item label={t('memberships.account')}>
              {record.user.nickname}
            </Descriptions.Item>
            <Descriptions.Item label={t('memberships.submittedAt')}>
              {formatDateTime(record.submittedAt)}
            </Descriptions.Item>
            {record.reviewedAt && (
              <Descriptions.Item label={t('memberships.reviewedAt')}>
                {formatDateTime(record.reviewedAt)}
                {record.reviewedByName ? ` · ${record.reviewedByName}` : ''}
              </Descriptions.Item>
            )}
          </Descriptions>
          <div>
            <Typography.Title level={5}>{t('memberships.history')}</Typography.Title>
            {record.statusLogs.length ? (
              <Timeline
                items={record.statusLogs.map((log) => ({
                  children: (
                    <>
                      <div>
                        {STATUSES.includes(log.status as MembershipStatus)
                          ? t(`memberships.status.${log.status as MembershipStatus}`)
                          : log.status}
                        <Typography.Text type="secondary" style={{ marginLeft: 8, fontSize: 12 }}>
                          {formatDateTime(log.at)}
                        </Typography.Text>
                      </div>
                      {log.remark && (
                        <Typography.Text type="secondary">{log.remark}</Typography.Text>
                      )}
                    </>
                  ),
                }))}
              />
            ) : (
              <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} />
            )}
          </div>
        </Space>
      )}
      <ModalForm<{ levelCode?: string; reason?: string }>
        open={!!action}
        title={action ? t(`memberships.action.${action}`) : ''}
        width={480}
        modalProps={{ destroyOnHidden: true, onCancel: () => setAction(null) }}
        initialValues={{ levelCode: record?.level.code }}
        onFinish={submit}
      >
        {action === 'approve' && (
          <>
            <Typography.Paragraph type="secondary">
              {t('memberships.approveHint')}
            </Typography.Paragraph>
            <ProFormSelect
              name="levelCode"
              label={t('memberships.level')}
              options={levels.data?.map((level) => ({
                value: level.code,
                label: pickText(level.name as LText, defaultLocale),
              }))}
            />
          </>
        )}
        {action === 'reject' && (
          <ProFormTextArea
            name="reason"
            label={t('memberships.rejectReason')}
            extra={t('memberships.rejectHint')}
            rules={reasonRules(2)}
            fieldProps={{ maxLength: 200, showCount: true }}
          />
        )}
        {action === 'revoke' && (
          <ProFormTextArea
            name="reason"
            label={t('memberships.revokeReason')}
            extra={t('memberships.revokeHint')}
            rules={reasonRules(2)}
            fieldProps={{ maxLength: 200, showCount: true }}
          />
        )}
        {action === 'reveal' && (
          <>
            <Alert
              type="warning"
              showIcon
              message={t('memberships.revealHint')}
              style={{ marginBottom: 16 }}
            />
            <ProFormTextArea
              name="reason"
              label={t('memberships.revealReason')}
              rules={reasonRules(5)}
              fieldProps={{ maxLength: 200, showCount: true }}
            />
          </>
        )}
      </ModalForm>
    </Drawer>
  );
}

/** 会员登记审核（04 文档 §6）：待审核优先，可筛选、查看详情、通过/驳回/撤销、导出 */
export function MembershipsPage() {
  const { t } = useI18n();
  const { can } = useAuth();
  const handleError = useApiErrorHandler();
  const { defaultLocale } = useContentLocales();
  const levels = useMembershipLevels();
  const actionRef = useRef<ActionType>(null);
  const formRef = useRef<ProFormInstance | undefined>(undefined);
  const lastQuery = useRef<Record<string, unknown>>({});
  const scope = 'memberships:list';
  const { filters, page, pageSize, anchor, owner, setPage, setFilters, rememberRow } =
    useTableReturn<Filters & { order?: 'ascend' | 'descend' }>(scope, {
      ...clearFilters,
      tab: 'pending',
    });
  const { tab, order, ...search } = filters;
  const [initialValues] = useState(() => ({
    ...search,
    submitted: search.submitted?.map((date) => dayjs(date)),
  }));
  const [ready, setReady] = useState(false);
  const returnRef = useReturnRow(owner + scope, anchor, ready);
  const [params, setParams] = useSearchParams();
  const openId = params.get('id');
  const setOpenId = (id: string | null) => {
    if (id) rememberRow(id);
    setParams((prev) => {
      const next = new URLSearchParams(prev);
      if (id) next.set('id', id);
      else next.delete('id');
      return next;
    });
  };
  const [exporting, setExporting] = useState(false);

  const columns: ProColumns<MembershipItem>[] = [
    {
      title: t('memberships.keyword'),
      dataIndex: 'q',
      hideInTable: true,
      fieldProps: { placeholder: t('memberships.keywordPlaceholder') },
    },
    {
      title: t('memberships.submittedAt'),
      dataIndex: 'submittedAt',
      search: false,
      sorter: true,
      defaultSortOrder: order,
      render: (_, row) => formatDateTime(row.submittedAt),
    },
    {
      title: t('memberships.applicant'),
      dataIndex: 'realName',
      search: false,
      render: (_, row) => (
        <Space direction="vertical" size={0}>
          <a onClick={() => setOpenId(row.id)}>{row.realName}</a>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            {row.user.nickname}
          </Typography.Text>
        </Space>
      ),
    },
    {
      title: t('memberships.typeLabel'),
      dataIndex: 'type',
      valueType: 'select',
      valueEnum: Object.fromEntries(
        TYPES.map((value) => [value, { text: t(`memberships.type.${value}`) }]),
      ),
      render: (_, row) => t(`memberships.type.${row.type}`),
    },
    {
      title: t('memberships.roleLabel'),
      dataIndex: 'role',
      valueType: 'select',
      valueEnum: Object.fromEntries(
        ROLES.map((value) => [value, { text: t(`memberships.role.${value}`) }]),
      ),
      render: (_, row) => t(`memberships.role.${row.role}`),
    },
    {
      title: t('memberships.organization'),
      dataIndex: 'organizationName',
      search: false,
      ellipsis: true,
      render: (_, row) => row.organizationName ?? '—',
    },
    {
      title: t('memberships.level'),
      dataIndex: 'levelCode',
      valueType: 'select',
      fieldProps: {
        options: levels.data?.map((level) => ({
          value: level.code,
          label: pickText(level.name as LText, defaultLocale),
        })),
      },
      render: (_, row) => row.level.name,
    },
    {
      title: t('memberships.region'),
      dataIndex: 'country',
      search: false,
      render: (_, row) => `${row.country.name} · ${row.region}`,
    },
    {
      title: t('memberships.statusLabel'),
      dataIndex: 'status',
      valueType: 'select',
      hideInSearch: tab === 'pending',
      valueEnum: Object.fromEntries(
        STATUSES.map((value) => [value, { text: t(`memberships.status.${value}`) }]),
      ),
      render: (_, row) => (
        <Tag color={STATUS_COLOR[row.status]}>{t(`memberships.status.${row.status}`)}</Tag>
      ),
    },
    {
      title: t('memberships.memberNo'),
      dataIndex: 'memberNo',
      search: false,
      render: (_, row) => row.memberNo ?? '—',
    },
    {
      title: t('memberships.validTo'),
      dataIndex: 'validTo',
      search: false,
      render: (_, row) => (row.validTo ? dayjs(row.validTo).format('YYYY-MM-DD') : '—'),
    },
    {
      title: t('memberships.submittedRange'),
      dataIndex: 'submitted',
      valueType: 'dateRange',
      hideInTable: true,
    },
    {
      title: t('common.actions'),
      valueType: 'option',
      render: (_, row) => [
        <a key="view" onClick={() => setOpenId(row.id)}>
          {row.status === 'PENDING' && can('membership:review')
            ? t('memberships.review')
            : t('common.view')}
        </a>,
      ],
    },
  ];

  const exportAll = async () => {
    setExporting(true);
    try {
      await downloadExport(
        '/api/admin/v1/memberships/export',
        lastQuery.current,
        `memberships-${dayjs().format('YYYYMMDD-HHmm')}.xlsx`,
      );
    } catch (error) {
      handleError(error);
    } finally {
      setExporting(false);
    }
  };

  return (
    <PageContainer
      title={t('memberships.title')}
      tabList={[
        { key: 'pending', tab: t('memberships.tabPending') },
        { key: 'all', tab: t('memberships.tabAll') },
      ]}
      tabActiveKey={tab}
      onTabChange={(key) => setFilters({ tab: key as Filters['tab'] })}
    >
      <div ref={returnRef}>
        <ProTable<MembershipItem, Filters>
          rowKey="id"
          actionRef={actionRef}
          columns={columns}
          params={{ ...search, tab }}
          formRef={formRef}
          form={{ initialValues }}
          search={{ labelWidth: 'auto' }}
          onSubmit={(values) =>
            setFilters({
              q: values.q,
              status: values.status,
              levelCode: values.levelCode,
              type: values.type,
              role: values.role,
              submitted: values.submitted
                ? [
                    dayjs(values.submitted[0]).format('YYYY-MM-DD'),
                    dayjs(values.submitted[1]).format('YYYY-MM-DD'),
                  ]
                : undefined,
            })
          }
          onReset={() => {
            formRef.current?.setFieldsValue(clearFilters);
            setFilters(clearFilters);
          }}
          onLoad={() => setReady(true)}
          onChange={(_page, _filters, sorter, extra) => {
            if (extra.action === 'sort') {
              const active = Array.isArray(sorter) ? sorter[0] : sorter;
              setFilters({ order: active?.order ?? undefined });
            }
          }}
          pagination={{ current: page, pageSize, showSizeChanger: true, onChange: setPage }}
          scroll={{ x: 'max-content' }}
          request={async (params, sort) => {
            const order = sort.submittedAt;
            const query = {
              q: params.q?.trim() || undefined,
              status: params.tab === 'pending' ? ('PENDING' as const) : params.status,
              levelCode: params.levelCode,
              type: params.type,
              role: params.role,
              from: params.submitted?.[0],
              to: params.submitted?.[1],
              sort: order ? `${order === 'descend' ? '-' : ''}submittedAt` : undefined,
            };
            lastQuery.current = query;
            try {
              const result = await call(() =>
                client.GET('/api/admin/v1/memberships', {
                  params: { query: { ...query, page: params.current, pageSize: params.pageSize } },
                }),
              );
              return { data: result.items, total: result.total, success: true };
            } catch (error) {
              handleError(error);
              return { data: [], total: 0, success: false };
            }
          }}
          toolBarRender={() =>
            can('membership:export')
              ? [
                  <Button
                    key="export"
                    icon={<DownloadOutlined />}
                    loading={exporting}
                    onClick={() => void exportAll()}
                  >
                    {t('memberships.export')}
                  </Button>,
                ]
              : []
          }
        />
      </div>
      <MembershipDrawer
        id={openId}
        onClose={() => setOpenId(null)}
        onChanged={() => actionRef.current?.reload()}
      />
    </PageContainer>
  );
}
