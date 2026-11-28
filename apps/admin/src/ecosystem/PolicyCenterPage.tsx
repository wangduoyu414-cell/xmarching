import { PageContainer, ProTable, type ProColumns } from '@ant-design/pro-components';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Descriptions,
  Empty,
  Form,
  Input,
  Modal,
  Row,
  Select,
  Space,
  Spin,
  Switch,
  Table,
  Tabs,
  Tag,
  TreeSelect,
  Typography,
} from 'antd';
import { useState } from 'react';
import type { components } from '@xmarching/api-types';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { formatDateTime } from '../utils';
import { scopeTree, useRetryKey } from './shared';
import {
  describePolicy,
  PolicyValueControl,
  type PolicyKey,
  type PolicyValue,
} from './PolicyValueControl';

type Setting = components['schemas']['PolicySettingDto'];
type Audit = components['schemas']['PolicyAuditDto'];
type Scope = { scopeType: string; scopeId: string };
const scopeNames: Record<string, string> = {
  PLATFORM: '平台',
  REGION: '区域',
  SCHOOL: '学校',
  TEAM: '乐团',
  SECTION: '声部',
  CHANNEL: '频道',
  PARENT: '家长',
  USER: '个人',
  EVENT: '赛事',
  LIVE: '直播',
  CATEGORY: '品类',
  ORG: '机构',
  SPACE: '分区',
};
const groupNames: Record<string, string> = {
  identity: '身份与通知',
  im: '聊天',
  graph: '档案',
  learning: '学堂',
  community: '社区',
  organizations: '机构',
  matching: '对接与机会',
  companion: 'AI 伴学',
  live: '直播',
  season: '赛事',
  market: '创作者市场',
  schools: '学校',
  claims: '认领',
};
const queryKey = ['ecosystem', 'policies'];
function PolicyEditor({
  definition,
  scope,
  scopeLabels,
  onClose,
}: {
  definition: PolicyKey;
  scope: Scope;
  scopeLabels: Record<string, string>;
  onClose: () => void;
}) {
  const { can } = useAuth(),
    { message } = App.useApp();
  const errors = useApiErrorHandler(),
    retryKey = useRetryKey(),
    cache = useQueryClient();
  const [form] = Form.useForm<{ value: PolicyValue; locked: boolean; reason: string }>();
  const [busy, setBusy] = useState(false);
  const detail = useQuery({
    queryKey: [...queryKey, 'detail', scope, definition.key],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/policy-settings/{scopeType}/{scopeId}/{key}', {
          params: { path: { ...scope, key: definition.key } },
        }),
      ),
  });
  const inheritedLock = detail.data?.effective?.sources.some(
    (s) =>
      s.locked && !s.default && (s.scopeType !== scope.scopeType || s.scopeId !== scope.scopeId),
  );
  const save = async () => {
    let values: { value: PolicyValue; locked: boolean; reason: string };
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    const body = {
      ...scope,
      key: definition.key,
      ...values,
      version: detail.data!.version,
      reason: values.reason.trim(),
    };
    setBusy(true);
    try {
      await call(() =>
        client.PUT('/api/admin/v1/policy-settings', {
          body,
          params: { header: { 'Idempotency-Key': retryKey(body) } },
        }),
      );
      await cache.invalidateQueries({ queryKey });
      message.success('策略设置已保存');
      onClose();
    } catch (error) {
      errors(error, form);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title={definition.label}
      width={760}
      onCancel={onClose}
      onOk={() => void save()}
      okText="保存本层设置"
      cancelText="关闭"
      confirmLoading={busy}
      okButtonProps={{
        disabled: !detail.data || !can('ecosystem_foundation:write') || inheritedLock,
      }}
    >
      {detail.isLoading ? (
        <Spin />
      ) : detail.isError ? (
        <Alert
          type="error"
          showIcon
          message="无法读取此范围的策略"
          description="请确认所选对象仍可用，且监护关系或范围权限有效。"
          action={<Button onClick={() => void detail.refetch()}>重试</Button>}
        />
      ) : (
        detail.data && (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Descriptions
              size="small"
              column={1}
              items={[
                { key: 'description', label: '用途', children: definition.description },
                {
                  key: 'current',
                  label: '当前生效值',
                  children: describePolicy(detail.data.effective!.value),
                },
                {
                  key: 'state',
                  label: '本层状态',
                  children: detail.data.configured
                    ? `已配置 · 版本 ${detail.data.version}`
                    : '继承上层与默认值',
                },
              ]}
            />
            {!detail.data.effective?.featureEnabled && (
              <Alert type="info" showIcon message="相关功能目前关闭，保存设置不会开启功能。" />
            )}
            {inheritedLock && (
              <Alert type="warning" showIcon message="上层已锁定，请先在对应上层调整。" />
            )}
            {definition.platformLocked && (
              <Alert
                type="info"
                showIcon
                message="平台锁定的未成年人限制始终生效；本层配置只影响允许配置的人群。"
              />
            )}
            <Form
              form={form}
              layout="vertical"
              key={`${definition.key}:${detail.data.version}`}
              initialValues={{
                value: detail.data.configured
                  ? detail.data.value
                  : detail.data.effective?.isMinor
                    ? definition.minorDefault
                    : definition.adultDefault,
                locked: detail.data.locked,
                reason: '',
              }}
              disabled={!can('ecosystem_foundation:write') || inheritedLock}
            >
              <Form.Item label="本层设置" name="value" rules={[{ required: true }]}>
                <PolicyValueControl definition={definition} />
              </Form.Item>
              <Form.Item label="锁定下层修改" name="locked" valuePropName="checked">
                <Switch />
              </Form.Item>
              <Form.Item
                label="修改原因"
                name="reason"
                rules={[{ required: true, whitespace: true }]}
              >
                <Input.TextArea rows={2} maxLength={200} showCount />
              </Form.Item>
            </Form>
            <Typography.Text type="secondary">
              安全项取各层最严格的值；锁定会阻止下层新修改，已有更严格设置继续生效。
            </Typography.Text>
            <Table
              rowKey={(s) => `${s.scopeType}:${s.scopeId}:${s.default}`}
              size="small"
              pagination={false}
              scroll={{ x: 520 }}
              dataSource={detail.data.effective?.sources}
              columns={[
                {
                  title: '来源',
                  key: 'scope',
                  render: (_, s) => (
                    <Space>
                      {scopeLabels[`${s.scopeType}:${s.scopeId}`] ??
                        scopeNames[s.scopeType] ??
                        s.scopeType}
                      {s.default && <Tag>默认</Tag>}
                      {s.locked && <Tag color="gold">锁定</Tag>}
                    </Space>
                  ),
                },
                { title: '值', key: 'value', render: (_, s) => describePolicy(s.value) },
                {
                  title: '应用',
                  key: 'applied',
                  render: (_, s) => (s.applied === false ? '受上层锁定限制' : '参与计算'),
                },
              ]}
            />
          </Space>
        )
      )}
    </Modal>
  );
}

export function PolicyCenterPage() {
  const [scopeType, setScopeType] = useState('PLATFORM'),
    [scopeId, setScopeId] = useState('PLATFORM');
  const [search, setSearch] = useState(''),
    [group, setGroup] = useState<string>(),
    [onlyApplicable, setOnlyApplicable] = useState(true),
    [editing, setEditing] = useState<PolicyKey | null>(null);
  const scope = { scopeType, scopeId };
  const keys = useQuery({
    queryKey: [...queryKey, 'keys'],
    queryFn: () => call(() => client.GET('/api/admin/v1/policy-keys')),
  });
  const tree = useQuery({
    queryKey: ['ecosystem', 'scope-tree'],
    queryFn: () => call(() => client.GET('/api/admin/v1/scope-tree')),
  });
  const settings = useQuery({
    queryKey: [...queryKey, 'settings', scope],
    enabled: !!scopeId,
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/policy-settings', {
          params: { query: { ...scope, pageSize: 100 } },
        }),
      ),
  });
  const groups = [...new Set(keys.data?.map((k) => k.group) ?? [])];
  const visibleKeys = keys.data?.filter(
    (key) =>
      (!group || key.group === group) &&
      (!onlyApplicable || key.allowedScopes.includes(scopeType)) &&
      `${key.label} ${key.key}`.toLocaleLowerCase().includes(search.toLocaleLowerCase()),
  );
  const findSetting = (key: string): Setting | undefined =>
    settings.data?.items.find((s) => s.key === key);
  const columns: ProColumns<Audit>[] = [
    { title: '时间', dataIndex: 'at', render: (_, r) => formatDateTime(r.at) },
    { title: '策略', dataIndex: 'key' },
    {
      title: '修改前',
      key: 'before',
      render: (_, r) => (r.before ? describePolicy(r.before) : '未设置'),
    },
    {
      title: '修改后',
      key: 'after',
      render: (_, r) => (
        <Space direction="vertical">
          {describePolicy(r.after)}
          {r.afterLocked && <Tag color="gold">锁定下层</Tag>}
        </Space>
      ),
    },
    { title: '下层修改', key: 'lock', render: (_, r) => (r.afterLocked ? '禁止修改' : '允许修改') },
    { title: '原因', dataIndex: 'reason' },
    { title: '操作者', dataIndex: 'actorId' },
  ];
  return (
    <PageContainer title="策略中心" subTitle="查看来源，按范围配置并保留每次修改记录">
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Card>
          <Row gutter={[16, 16]}>
            <Col xs={24} md={12}>
              <Typography.Paragraph>平台、区域、学校与乐团</Typography.Paragraph>
              <TreeSelect
                aria-label="选择策略范围"
                style={{ width: '100%' }}
                loading={tree.isLoading}
                treeData={scopeTree(tree.data ?? [])}
                value={
                  ['PLATFORM', 'REGION', 'SCHOOL', 'TEAM'].includes(scopeType)
                    ? `${scopeType}:${scopeId}`
                    : undefined
                }
                onChange={(value: string) => {
                  const split = value.indexOf(':');
                  setScopeType(value.slice(0, split));
                  setScopeId(value.slice(split + 1));
                }}
                treeDefaultExpandAll
              />
            </Col>
            <Col xs={24} md={12}>
              <Typography.Paragraph>其他对象</Typography.Paragraph>
              <Space.Compact style={{ width: '100%' }}>
                <Select
                  aria-label="其他对象类型"
                  style={{ width: 120 }}
                  placeholder="选择类型"
                  value={['USER', 'PARENT', 'EVENT'].includes(scopeType) ? scopeType : undefined}
                  options={['USER', 'PARENT', 'EVENT'].map((v) => ({
                    value: v,
                    label: scopeNames[v],
                  }))}
                  onChange={(v) => {
                    setScopeType(v);
                    setScopeId('');
                  }}
                />
                <Input
                  aria-label="对象编号"
                  placeholder={scopeType === 'PARENT' ? '孩子账号 ID' : '对象 ID'}
                  disabled={!['USER', 'PARENT', 'EVENT'].includes(scopeType)}
                  value={['USER', 'PARENT', 'EVENT'].includes(scopeType) ? scopeId : ''}
                  maxLength={64}
                  onChange={(e) => setScopeId(e.target.value.trim())}
                />
              </Space.Compact>
            </Col>
          </Row>
          {tree.isError && (
            <Alert
              type="error"
              message="范围列表加载失败"
              action={<Button onClick={() => void tree.refetch()}>重试</Button>}
            />
          )}
        </Card>
        <Tabs
          items={[
            {
              key: 'settings',
              label: `策略设置（共 ${keys.data?.length ?? 0} 项）`,
              children: (
                <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                  <Space wrap>
                    <Input.Search
                      aria-label="搜索策略"
                      placeholder="搜索名称或键"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      allowClear
                    />
                    <Select
                      aria-label="功能分组"
                      placeholder="全部功能"
                      allowClear
                      style={{ width: 160 }}
                      value={group}
                      options={groups.map((g) => ({ value: g, label: groupNames[g] ?? g }))}
                      onChange={setGroup}
                    />
                    <Switch
                      checked={onlyApplicable}
                      onChange={setOnlyApplicable}
                      checkedChildren="仅本层"
                      unCheckedChildren="全部策略"
                      aria-label="仅显示本层可设置"
                    />
                  </Space>
                  {keys.isError || settings.isError ? (
                    <Alert
                      type="error"
                      message="策略加载失败"
                      action={
                        <Button
                          onClick={() => {
                            void keys.refetch();
                            void settings.refetch();
                          }}
                        >
                          重试
                        </Button>
                      }
                    />
                  ) : (
                    <Table<PolicyKey>
                      rowKey="key"
                      loading={keys.isLoading || settings.isLoading}
                      dataSource={visibleKeys}
                      pagination={{ pageSize: 15, showSizeChanger: true }}
                      scroll={{ x: 900 }}
                      locale={{ emptyText: <Empty description="没有符合条件的策略" /> }}
                      columns={[
                        {
                          title: '策略',
                          key: 'label',
                          width: 200,
                          render: (_, k) => (
                            <Space direction="vertical" size={0}>
                              <Typography.Text>{k.label}</Typography.Text>
                              <Typography.Text type="secondary">{k.key}</Typography.Text>
                            </Space>
                          ),
                        },
                        {
                          title: '本层设置',
                          key: 'value',
                          render: (_, k) => {
                            const row = findSetting(k.key);
                            return row ? (
                              <Space direction="vertical">
                                {describePolicy(row.value)}
                                {row.locked && <Tag color="gold">锁定下层</Tag>}
                              </Space>
                            ) : (
                              '继承上层与默认值'
                            );
                          },
                        },
                        {
                          title: '未成年人默认',
                          key: 'minor',
                          render: (_, k) => describePolicy(k.minorDefault),
                        },
                        {
                          title: '成年人默认',
                          key: 'adult',
                          render: (_, k) => describePolicy(k.adultDefault),
                        },
                        {
                          title: '操作',
                          key: 'action',
                          fixed: 'right',
                          width: 110,
                          render: (_, k) => (
                            <Button
                              type="link"
                              disabled={!scopeId || !k.allowedScopes.includes(scopeType)}
                              onClick={() => setEditing(k)}
                            >
                              查看与配置
                            </Button>
                          ),
                        },
                      ]}
                    />
                  )}
                </Space>
              ),
            },
            {
              key: 'audit',
              label: '修改记录',
              children: (
                <ProTable<Audit>
                  key={`${scopeType}:${scopeId}`}
                  rowKey="id"
                  search={false}
                  options={false}
                  columns={columns}
                  scroll={{ x: 1000 }}
                  request={async (params) => {
                    if (!scopeId) return { data: [], total: 0, success: true };
                    const result = await call(() =>
                      client.GET('/api/admin/v1/policy-audits', {
                        params: {
                          query: { ...scope, page: params.current, pageSize: params.pageSize },
                        },
                      }),
                    );
                    return { data: result.items, total: result.total, success: true };
                  }}
                />
              ),
            },
          ]}
        />
      </Space>
      {editing && (
        <PolicyEditor
          definition={editing}
          scope={scope}
          scopeLabels={Object.fromEntries((tree.data ?? []).map((s) => [s.id, s.label]))}
          onClose={() => setEditing(null)}
        />
      )}
    </PageContainer>
  );
}
