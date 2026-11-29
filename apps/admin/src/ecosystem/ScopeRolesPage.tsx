import { PlusOutlined, ReloadOutlined } from '@ant-design/icons';
import {
  PageContainer,
  ProTable,
  type ActionType,
  type ProColumns,
} from '@ant-design/pro-components';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  DatePicker,
  Empty,
  Form,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Spin,
  Tag,
  Tree,
  TreeSelect,
  Typography,
} from 'antd';
import dayjs, { type Dayjs } from 'dayjs';
import { useRef, useState } from 'react';
import type { components } from '@xmarching/api-types';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { formatDateTime } from '../utils';
import { ROLE_LABELS, SCOPE_ROLES, scopeTree, useRetryKey, type ScopeNode } from './shared';

type Role = components['schemas']['ScopeRoleDto'];
type RoleInput = components['schemas']['ScopeRoleInputDto'];
interface Values {
  scope: string;
  role: RoleInput['role'];
  userId?: string;
  label?: string;
  startsAt?: Dayjs;
  endsAt?: Dayjs;
}
const TREE_KEY = ['ecosystem', 'scope-tree'];

function RoleEditor({
  record,
  nodes,
  initialScope,
  onClose,
  onSaved,
}: {
  record: Role | 'new';
  nodes: ScopeNode[];
  initialScope?: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<Values>();
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const { message } = App.useApp();
  const handleError = useApiErrorHandler();
  const retryKey = useRetryKey();
  const { pick } = useI18n();
  const selected = Form.useWatch('scope', form) ?? initialScope;
  const scope = nodes.find((node) => node.id === selected);
  const candidates = useQuery({
    queryKey: ['ecosystem', 'assignees', search],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/scope-assignees', {
          params: { query: { q: search || undefined, pageSize: 30 } },
        }),
      ),
  });
  const options = (candidates.data?.items ?? []).map((u) => ({
    value: u.id,
    label: u.displayName + ' · ' + u.id.slice(-8),
  }));
  if (record !== 'new' && record.userId && !options.some((o) => o.value === record.userId))
    options.unshift({ value: record.userId, label: record.userId });
  const save = async () => {
    let values: Values;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    const node = nodes.find((n) => n.id === values.scope);
    if (!node || node.scopeType === 'LIVE') return;
    const body: RoleInput = {
      role: values.role,
      scopeType: node.scopeType,
      scopeId: node.scopeId,
      userId: values.userId ?? null,
      label: values.label ?? '',
      startsAt: values.startsAt?.toISOString() ?? null,
      endsAt: values.endsAt?.toISOString() ?? null,
    };
    const header = { 'Idempotency-Key': retryKey(body) };
    setBusy(true);
    try {
      if (record === 'new')
        await call(() => client.POST('/api/admin/v1/scope-roles', { body, params: { header } }));
      else
        await call(() =>
          client.PATCH('/api/admin/v1/scope-roles/{id}', {
            body: { ...body, version: record.version },
            params: { path: { id: record.id }, header },
          }),
        );
      message.success(pick(['范围角色已保存', 'Scope role saved']));
      onSaved();
      onClose();
    } catch (error) {
      handleError(error, form);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title={
        record === 'new'
          ? pick(['新增职责或空位', 'Add role or vacancy'])
          : pick(['编辑范围角色', 'Edit scope role'])
      }
      onCancel={onClose}
      onOk={() => void save()}
      confirmLoading={busy}
      okText={pick(['保存', 'Save'])}
      cancelText={pick(['取消', 'Cancel'])}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={
          record === 'new'
            ? { scope: initialScope }
            : {
                scope: record.scopeType + ':' + record.scopeId,
                role: record.role,
                userId: record.userId,
                label: record.label,
                startsAt: record.startsAt ? dayjs(record.startsAt) : undefined,
                endsAt: record.endsAt ? dayjs(record.endsAt) : undefined,
              }
        }
      >
        <Form.Item name="scope" label={pick(['管理范围', 'Scope'])} rules={[{ required: true }]}>
          <TreeSelect
            treeData={scopeTree(nodes.filter((n) => n.scopeType !== 'LIVE'))}
            showSearch
            treeNodeFilterProp="title"
            treeDefaultExpandedKeys={['PLATFORM:PLATFORM', 'REGION:CN']}
            onChange={() => form.setFieldValue('role', undefined)}
          />
        </Form.Item>
        <Form.Item name="role" label={pick(['职责', 'Role'])} rules={[{ required: true }]}>
          <Select
            options={(SCOPE_ROLES[scope?.scopeType ?? ''] ?? []).map((role) => ({
              value: role,
              label: pick([ROLE_LABELS[role], role.replaceAll('_', ' ')]),
            }))}
          />
        </Form.Item>
        <Form.Item
          name="userId"
          label={pick(['负责人', 'Assignee'])}
          extra={pick([
            '留空即为“待指派”；撤下现任负责人后，审核会按范围自动上移。',
            'Leave empty for a vacancy. Review ownership falls back to the next staffed scope.',
          ])}
        >
          <Select
            showSearch
            allowClear
            filterOption={false}
            onSearch={setSearch}
            options={options}
            loading={candidates.isFetching}
            placeholder={pick(['按昵称或账号 ID 搜索', 'Search nickname or account ID'])}
            notFoundContent={
              candidates.isError ? pick(['加载失败，请重试', 'Loading failed; retry']) : undefined
            }
          />
        </Form.Item>
        <Form.Item name="label" label={pick(['岗位说明', 'Position label'])}>
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item
          name="startsAt"
          label={pick(['生效时间（留空立即生效）', 'Starts at (empty = immediately)'])}
        >
          <DatePicker showTime format="YYYY-MM-DD HH:mm" />
        </Form.Item>
        <Form.Item
          name="endsAt"
          label={pick(['到期时间（留空长期有效）', 'Expires at (empty = no expiry)'])}
        >
          <DatePicker showTime format="YYYY-MM-DD HH:mm" />
        </Form.Item>
      </Form>
    </Modal>
  );
}

export function ScopeRolesPage() {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { modal, message } = App.useApp();
  const handleError = useApiErrorHandler(),
    cache = useQueryClient();
  const action = useRef<ActionType>(null);
  const [selected, setSelected] = useState<string>();
  const [editing, setEditing] = useState<Role | 'new' | null>(null);
  const tree = useQuery({
    queryKey: TREE_KEY,
    queryFn: () => call(() => client.GET('/api/admin/v1/scope-tree')),
  });
  const node = tree.data?.find((n) => n.id === selected);
  const writable = can('ecosystem_foundation:write');
  const reload = () => {
    void cache.invalidateQueries({ queryKey: TREE_KEY });
    void action.current?.reload();
  };
  const revoke = (row: Role) => {
    const key = crypto.randomUUID();
    modal.confirm({
      title: pick(['撤销这项职责？', 'Revoke this role?']),
      content: pick([
        '撤销后立即失去此范围的权限，并通知原负责人。',
        'Access is removed immediately and the assignee is notified.',
      ]),
      okText: pick(['撤销职责', 'Revoke role']),
      okButtonProps: { danger: true },
      onOk: async () => {
        try {
          await call(() =>
            client.DELETE('/api/admin/v1/scope-roles/{id}', {
              params: { path: { id: row.id }, header: { 'Idempotency-Key': key } },
            }),
          );
          message.success(pick(['职责已撤销', 'Role revoked']));
          reload();
        } catch (error) {
          handleError(error);
          throw error;
        }
      },
    });
  };
  const columns: ProColumns<Role>[] = [
    {
      title: pick(['职责', 'Role']),
      dataIndex: 'role',
      hideInSearch: true,
      render: (_, r) => (
        <Space direction="vertical" size={0}>
          <Typography.Text strong>
            {pick([ROLE_LABELS[r.role], r.role.replaceAll('_', ' ')])}
          </Typography.Text>
          <Typography.Text type="secondary">{r.label}</Typography.Text>
        </Space>
      ),
    },
    {
      title: pick(['范围', 'Scope']),
      hideInSearch: true,
      render: (_, r) =>
        tree.data?.find((n) => n.scopeType === r.scopeType && n.scopeId === r.scopeId)?.label ??
        r.scopeId,
    },
    {
      title: pick(['负责人 ID', 'Assignee ID']),
      dataIndex: 'userId',
      hideInSearch: true,
      render: (_, r) =>
        r.userId ? (
          <Typography.Text copyable>{r.userId}</Typography.Text>
        ) : (
          <Tag color="gold">{pick(['待指派', 'Vacant'])}</Tag>
        ),
    },
    {
      title: pick(['状态', 'Status']),
      dataIndex: 'status',
      valueEnum: {
        ACTIVE: pick(['有效', 'Active']),
        PLACEHOLDER: pick(['待指派', 'Vacant']),
        EXPIRED: pick(['已到期', 'Expired']),
        REVOKED: pick(['已撤销', 'Revoked']),
      },
    },
    { title: pick(['岗位或用户 ID', 'Label or user ID']), dataIndex: 'q', hideInTable: true },
    {
      title: pick(['生效 / 到期', 'Starts / expires']),
      hideInSearch: true,
      render: (_, r) => (
        <Space direction="vertical" size={0}>
          <span>{r.startsAt ? formatDateTime(r.startsAt) : pick(['立即', 'Immediate'])}</span>
          <span>{r.endsAt ? formatDateTime(r.endsAt) : pick(['长期有效', 'No expiry'])}</span>
        </Space>
      ),
    },
    {
      title: pick(['操作', 'Actions']),
      valueType: 'option',
      render: (_, r) =>
        writable && r.status !== 'REVOKED'
          ? [
              <Button key="edit" type="link" size="small" onClick={() => setEditing(r)}>
                {pick(['编辑', 'Edit'])}
              </Button>,
              <Button key="revoke" type="link" danger size="small" onClick={() => revoke(r)}>
                {pick(['撤销', 'Revoke'])}
              </Button>,
            ]
          : [],
    },
  ];
  return (
    <PageContainer
      title={pick(['身份与范围角色', 'Identity and scope roles'])}
      content={pick([
        '学校没有负责人时，审核自动转交区域；区域也没有负责人时转交平台。',
        'Reviews fall back from school to region and then platform when an assignee is missing.',
      ])}
    >
      <Row gutter={[16, 16]}>
        <Col xs={24} lg={8}>
          <Card
            title={pick(['管理范围', 'Scope hierarchy'])}
            extra={
              <Button
                aria-label={pick(['刷新范围', 'Refresh scopes'])}
                icon={<ReloadOutlined />}
                onClick={() => void tree.refetch()}
              />
            }
          >
            <Button type="link" onClick={() => setSelected(undefined)}>
              {pick(['全部范围', 'All scopes'])}
            </Button>
            {tree.isLoading ? (
              <Spin />
            ) : tree.isError ? (
              <Alert
                type="error"
                showIcon
                message={pick(['范围加载失败', 'Could not load scopes'])}
                action={
                  <Button onClick={() => void tree.refetch()}>{pick(['重试', 'Retry'])}</Button>
                }
              />
            ) : tree.data?.length ? (
              <Tree
                treeData={scopeTree(tree.data)}
                selectedKeys={selected ? [selected] : []}
                defaultExpandedKeys={['PLATFORM:PLATFORM', 'REGION:CN', 'REGION:CN-BJ']}
                onSelect={(keys) => setSelected(keys[0]?.toString())}
              />
            ) : (
              <Empty />
            )}
          </Card>
        </Col>
        <Col xs={24} lg={16}>
          <ProTable<Role>
            rowKey="id"
            columns={columns}
            actionRef={action}
            params={{ scopeType: node?.scopeType, scopeId: node?.scopeId }}
            headerTitle={node?.label ?? pick(['全部职责', 'All roles'])}
            pagination={{ defaultPageSize: 20 }}
            scroll={{ x: 'max-content' }}
            search={{ labelWidth: 'auto' }}
            toolBarRender={() =>
              writable
                ? [
                    <Button
                      key="add"
                      type="primary"
                      icon={<PlusOutlined />}
                      disabled={!tree.data}
                      onClick={() => setEditing('new')}
                    >
                      {pick(['新增职责或空位', 'Add role or vacancy'])}
                    </Button>,
                  ]
                : []
            }
            request={async (params) => {
              try {
                const page = await call(() =>
                  client.GET('/api/admin/v1/scope-roles', {
                    params: {
                      query: {
                        page: params.current,
                        pageSize: params.pageSize,
                        q: params.q,
                        status: params.status,
                        scopeType: params.scopeType,
                        scopeId: params.scopeId,
                      },
                    },
                  }),
                );
                return { data: page.items, total: page.total, success: true };
              } catch (error) {
                handleError(error);
                return { data: [], total: 0, success: false };
              }
            }}
          />
        </Col>
      </Row>
      {editing && tree.data && (
        <RoleEditor
          record={editing}
          nodes={tree.data}
          initialScope={selected}
          onClose={() => setEditing(null)}
          onSaved={reload}
        />
      )}
    </PageContainer>
  );
}
