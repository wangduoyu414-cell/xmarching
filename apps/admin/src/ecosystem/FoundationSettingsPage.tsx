import { PlusOutlined } from '@ant-design/icons';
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
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Spin,
  Switch,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import type { components } from '@xmarching/api-types';
import { ecosystemCatalog } from '@xmarching/api-types/ecosystem';
import dayjs, { type Dayjs } from 'dayjs';
import { useRef, useState } from 'react';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { formatDateTime } from '../utils';
import {
  appendProviderOpenNote,
  FEATURE_REASON_MAX_LENGTH,
  missingProvidersText,
  needsProviderConfirm,
  PROVIDER_OPEN_NOTE,
} from './feature-flags';
import { PERSONA_LABELS, useRetryKey } from './shared';

type Schemas = components['schemas'];
type Feature = Schemas['FeatureFlagDto'];
type Region = Schemas['RegionDto'];
type TabConfig = Schemas['TabConfigDto'];
type Phase = Schemas['SeasonPhaseDto'];
const featureKey = ['ecosystem', 'features'];
const tabsKey = ['ecosystem', 'tabs'];
const phaseLabels: Record<string, string> = {
  WINTER: '冬训 · 编创',
  SPRING: '春练 · 备赛',
  SHOW: '演出季',
  REVIEW: '回顾 · 换届',
};

function FeatureEditor({ row, onClose }: { row: Feature; onClose: () => void }) {
  const [form] = Form.useForm<{ reason: string }>();
  const [busy, setBusy] = useState(false);
  const handleError = useApiErrorHandler(),
    retryKey = useRetryKey(),
    cache = useQueryClient();
  const { message } = App.useApp();
  const { pick } = useI18n();
  // 关着且硬依赖没接通时打开：理由自动补注，写进审计记录
  const providerNoteNeeded = needsProviderConfirm(row);
  const save = async () => {
    let input: { reason: string };
    try {
      input = await form.validateFields();
    } catch {
      return;
    }
    const body = {
        enabled: !row.enabled,
        version: row.version,
        reason: appendProviderOpenNote(input.reason, providerNoteNeeded),
      },
      header = { 'Idempotency-Key': retryKey(body) };
    setBusy(true);
    try {
      await call(() =>
        client.PUT('/api/admin/v1/features/{key}', {
          params: { path: { key: row.key }, header },
          body,
        }),
      );
      await cache.invalidateQueries({ queryKey: featureKey });
      message.success(pick(['功能状态已更新', 'Feature updated']));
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
        (row.enabled ? pick(['关闭', 'Disable']) : pick(['开启', 'Enable'])) + ' ' + row.description
      }
      onCancel={onClose}
      onOk={() => void save()}
      confirmLoading={busy}
      okText={pick(['保存', 'Save'])}
      cancelText={pick(['取消', 'Cancel'])}
    >
      {providerNoteNeeded && (
        <Alert
          type="warning"
          showIcon
          style={{ marginBottom: 16 }}
          message={pick([
            '外部服务尚未接通。打开后学员仍看不到入口，直到服务接通；保存时理由会自动补一句“（外部服务未接通时打开）”。',
            'The external service is not connected yet. Learners still will not see the entry until it is connected; saving will automatically add “（外部服务未接通时打开）” to the reason.',
          ])}
        />
      )}
      <Form form={form} layout="vertical">
        <Form.Item
          name="reason"
          label={pick(['变更原因', 'Reason for change'])}
          rules={[{ required: true, whitespace: true }]}
        >
          <Input.TextArea
            maxLength={
              providerNoteNeeded
                ? FEATURE_REASON_MAX_LENGTH - PROVIDER_OPEN_NOTE.length
                : FEATURE_REASON_MAX_LENGTH
            }
            showCount
            rows={3}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
function Features() {
  const { can } = useAuth(),
    { pick, locale } = useI18n();
  const { modal } = App.useApp();
  const [editing, setEditing] = useState<Feature | null>(null);
  // 关着且硬依赖（im 的 IM、companion 的 COMPANION）没接通时，点打开先二次确认；
  // market/commercial 缺 PAYMENT 是软依赖，只在开关旁标注，不弹确认。
  const handleToggle = (row: Feature) => {
    if (!needsProviderConfirm(row)) {
      setEditing(row);
      return;
    }
    const missingText = missingProvidersText(row.missingProviders, locale) ?? '';
    modal.confirm({
      title: pick([
        '外部服务未接通，仍要开启？',
        'External service not connected — enable anyway?',
      ]),
      content: pick([
        `外部服务未接通：${missingText}。打开后学员仍看不到入口，直到服务接通。`,
        `External service not connected: ${missingText}. Learners still will not see the entry until it is connected.`,
      ]),
      okText: pick(['仍要开启', 'Enable anyway']),
      cancelText: pick(['取消', 'Cancel']),
      onOk: () => setEditing(row),
    });
  };
  const query = useQuery({
    queryKey: featureKey,
    queryFn: () => call(() => client.GET('/api/admin/v1/features')),
  });
  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '新功能默认关闭。启用前请完成对应的业务验收，变更会记录操作者和原因。',
          'New features start disabled. Complete acceptance before enabling them; each change is audited.',
        ])}
      />
      {query.isError ? (
        <Alert
          type="error"
          message={pick(['功能配置加载失败', 'Could not load feature settings'])}
          action={<Button onClick={() => void query.refetch()}>{pick(['重试', 'Retry'])}</Button>}
        />
      ) : (
        <Table<Feature>
          rowKey="key"
          loading={query.isLoading}
          dataSource={query.data}
          pagination={false}
          columns={[
            { title: pick(['功能', 'Feature']), dataIndex: 'description' },
            {
              title: pick(['当前状态', 'Status']),
              key: 'state',
              render: (_, row) => {
                const missingText = missingProvidersText(row.missingProviders, locale);
                return (
                  <Space wrap>
                    <Switch
                      checked={row.enabled}
                      disabled={!can('ecosystem_foundation:write')}
                      checkedChildren={pick(['开启', 'On'])}
                      unCheckedChildren={pick(['关闭', 'Off'])}
                      aria-label={row.description}
                      onChange={() => handleToggle(row)}
                    />
                    {missingText && (
                      <Tag color="warning">
                        {pick(['外部服务未接通：', 'External service not connected: '])}
                        {missingText}
                      </Tag>
                    )}
                  </Space>
                );
              },
            },
          ]}
        />
      )}
      {editing && <FeatureEditor row={editing} onClose={() => setEditing(null)} />}
    </Space>
  );
}

function RegionEditor({
  row,
  onClose,
  onSaved,
}: {
  row: Region | 'new';
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<{
      code: string;
      name: string;
      parentCode?: string;
      enabled: boolean;
    }>(),
    [busy, setBusy] = useState(false);
  const tree = useQuery({
    queryKey: ['ecosystem', 'scope-tree'],
    queryFn: () => call(() => client.GET('/api/admin/v1/scope-tree')),
  });
  const handleError = useApiErrorHandler(),
    retryKey = useRetryKey();
  const { pick } = useI18n();
  const save = async () => {
    let values: { code: string; name: string; parentCode?: string; enabled: boolean };
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    const body = { ...values, parentCode: values.parentCode ?? null },
      header = { 'Idempotency-Key': retryKey(body) };
    setBusy(true);
    try {
      if (row === 'new')
        await call(() => client.POST('/api/admin/v1/regions', { params: { header }, body }));
      else
        await call(() =>
          client.PATCH('/api/admin/v1/regions/{code}', {
            params: { path: { code: row.code }, header },
            body: { ...body, version: row.version },
          }),
        );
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
      title={pick(['编辑地区', 'Edit region'])}
      onCancel={onClose}
      onOk={() => void save()}
      confirmLoading={busy}
      okText={pick(['保存', 'Save'])}
      cancelText={pick(['取消', 'Cancel'])}
    >
      <Form layout="vertical" form={form} initialValues={row === 'new' ? { enabled: true } : row}>
        <Form.Item
          name="code"
          label={pick(['地区代码', 'Region code'])}
          rules={[
            { required: true },
            {
              pattern: /^[A-Z]{2}(?:-[A-Z0-9]{1,12}){0,3}$/,
              message: pick(['例如 CN-BJ、CN-BJ-HD', 'For example CN-BJ or CN-BJ-HD']),
            },
          ]}
        >
          <Input disabled={row !== 'new'} maxLength={32} />
        </Form.Item>
        <Form.Item
          name="name"
          label={pick(['名称', 'Name'])}
          rules={[{ required: true, whitespace: true }]}
        >
          <Input maxLength={100} />
        </Form.Item>
        <Form.Item name="parentCode" label={pick(['上级地区', 'Parent region'])}>
          <Select
            allowClear
            showSearch
            optionFilterProp="label"
            loading={tree.isLoading}
            options={tree.data
              ?.filter((n) => n.scopeType === 'REGION' && (row === 'new' || n.scopeId !== row.code))
              .map((n) => ({ value: n.scopeId, label: n.label + ' · ' + n.scopeId }))}
          />
        </Form.Item>
        <Form.Item name="enabled" label={pick(['启用', 'Enabled'])} valuePropName="checked">
          <Switch />
        </Form.Item>
      </Form>
    </Modal>
  );
}
function Regions() {
  const action = useRef<ActionType>(null),
    [editing, setEditing] = useState<Region | 'new' | null>(null);
  const { can } = useAuth(),
    { pick } = useI18n();
  const cache = useQueryClient(),
    handleError = useApiErrorHandler();
  const columns: ProColumns<Region>[] = [
    { title: pick(['代码', 'Code']), dataIndex: 'code', hideInSearch: true },
    { title: pick(['名称', 'Name']), dataIndex: 'name', hideInSearch: true },
    { title: pick(['搜索地区', 'Search regions']), dataIndex: 'q', hideInTable: true },
    { title: pick(['上级', 'Parent']), dataIndex: 'parentCode', hideInSearch: true },
    {
      title: pick(['启用', 'Enabled']),
      dataIndex: 'enabled',
      hideInSearch: true,
      render: (_, r) => (r.enabled ? pick(['是', 'Yes']) : pick(['否', 'No'])),
    },
    {
      title: pick(['操作', 'Actions']),
      valueType: 'option',
      render: (_, r) =>
        can('ecosystem_foundation:write') ? (
          <Button type="link" onClick={() => setEditing(r)}>
            {pick(['编辑', 'Edit'])}
          </Button>
        ) : null,
    },
  ];
  return (
    <>
      <ProTable<Region>
        rowKey="code"
        actionRef={action}
        columns={columns}
        scroll={{ x: 'max-content' }}
        pagination={{ defaultPageSize: 20 }}
        toolBarRender={() =>
          can('ecosystem_foundation:write')
            ? [
                <Button
                  key="add"
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => setEditing('new')}
                >
                  {pick(['新增地区', 'Add region'])}
                </Button>,
              ]
            : []
        }
        request={async (params) => {
          try {
            const data = await call(() =>
              client.GET('/api/admin/v1/regions', {
                params: { query: { page: params.current, pageSize: params.pageSize, q: params.q } },
              }),
            );
            return { data: data.items, total: data.total, success: true };
          } catch (error) {
            handleError(error);
            return { data: [], total: 0, success: false };
          }
        }}
      />
      {editing && (
        <RegionEditor
          row={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            void action.current?.reload();
            void cache.invalidateQueries({ queryKey: ['ecosystem', 'scope-tree'] });
          }}
        />
      )}
    </>
  );
}

function TabEditor({ row, onClose }: { row: TabConfig; onClose: () => void }) {
  const [form] = Form.useForm<{ tabs: TabConfig['tabs'] }>(),
    [busy, setBusy] = useState(false);
  const { pick } = useI18n();
  const cache = useQueryClient(),
    retryKey = useRetryKey(),
    handleError = useApiErrorHandler();
  const save = async () => {
    let values: { tabs: TabConfig['tabs'] };
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    const body = { tabs: values.tabs, version: row.version },
      header = { 'Idempotency-Key': retryKey(body) };
    setBusy(true);
    try {
      await call(() =>
        client.PATCH('/api/admin/v1/tab-configs/{id}', {
          params: { path: { id: row.id }, header },
          body,
        }),
      );
      await cache.invalidateQueries({ queryKey: tabsKey });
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
      width={760}
      title={
        pick([PERSONA_LABELS[row.persona] ?? row.persona, row.persona]) +
        ' · ' +
        pick(['底栏配置', 'Navigation'])
      }
      onCancel={onClose}
      onOk={() => void save()}
      confirmLoading={busy}
      okText={pick(['保存', 'Save'])}
      cancelText={pick(['取消', 'Cancel'])}
    >
      <Alert
        type="info"
        message={pick([
          '前两格可配置；后三格固定为赛事、消息、我的。路径限定在学堂内。',
          'The first two tabs are configurable; Events, Messages and Me stay last. Links must remain within Learn.',
        ])}
      />
      <Form form={form} layout="vertical" initialValues={{ tabs: row.tabs }}>
        <Form.List name="tabs">
          {(fields) =>
            fields.map((field, index) => (
              <Card
                size="small"
                key={field.key}
                title={pick(['第 ' + (index + 1) + ' 格', 'Tab ' + (index + 1)])}
              >
                <Row gutter={12}>
                  <Col xs={12} md={6}>
                    <Form.Item
                      name={[field.name, 'key']}
                      label={pick(['标识', 'Key'])}
                      rules={[{ required: true, whitespace: true }]}
                    >
                      <Input disabled={index > 1} maxLength={40} />
                    </Form.Item>
                  </Col>
                  <Col xs={12} md={6}>
                    <Form.Item
                      name={[field.name, 'label']}
                      label={pick(['名称', 'Label'])}
                      rules={[{ required: true, whitespace: true }]}
                    >
                      <Input maxLength={20} />
                    </Form.Item>
                  </Col>
                  <Col xs={12} md={6}>
                    <Form.Item
                      name={[field.name, 'icon']}
                      label={pick(['图标名称', 'Icon name'])}
                      rules={[{ required: true }]}
                    >
                      <Input maxLength={40} />
                    </Form.Item>
                  </Col>
                  <Col xs={12} md={6}>
                    <Form.Item
                      name={[field.name, 'path']}
                      label={pick(['路径', 'Path'])}
                      rules={[{ required: true }, { pattern: /^\/learn(?:\/[-a-zA-Z0-9_/]*)?$/ }]}
                    >
                      <Input disabled={index > 1} maxLength={200} />
                    </Form.Item>
                  </Col>
                </Row>
              </Card>
            ))
          }
        </Form.List>
      </Form>
    </Modal>
  );
}
function Navigation() {
  const { can } = useAuth(),
    { pick } = useI18n(),
    [editing, setEditing] = useState<TabConfig | null>(null);
  const query = useQuery({
    queryKey: tabsKey,
    queryFn: () =>
      call(() => client.GET('/api/admin/v1/tab-configs', { params: { query: { pageSize: 100 } } })),
  });
  if (query.isLoading) return <Spin />;
  if (query.isError)
    return (
      <Alert
        type="error"
        message={pick(['底栏配置加载失败', 'Could not load navigation'])}
        action={<Button onClick={() => void query.refetch()}>{pick(['重试', 'Retry'])}</Button>}
      />
    );
  return (
    <>
      <Table<TabConfig>
        rowKey="id"
        dataSource={query.data?.items}
        pagination={false}
        scroll={{ x: 'max-content' }}
        columns={[
          {
            title: pick(['主身份', 'Primary persona']),
            dataIndex: 'persona',
            render: (p: string) => pick([PERSONA_LABELS[p] ?? p, p]),
          },
          {
            title: pick(['底栏顺序', 'Tab order']),
            key: 'tabs',
            render: (_, row) => row.tabs.map((tab) => tab.label).join(' · '),
          },
          {
            title: pick(['操作', 'Actions']),
            key: 'actions',
            render: (_, row) =>
              can('ecosystem_foundation:write') ? (
                <Button type="link" onClick={() => setEditing(row)}>
                  {pick(['编辑', 'Edit'])}
                </Button>
              ) : null,
          },
        ]}
      />
      {editing && <TabEditor row={editing} onClose={() => setEditing(null)} />}
    </>
  );
}

interface PhaseValues {
  year: number;
  phase: Phase['phase'];
  startsAt: Dayjs;
  endsAt: Dayjs;
  modules: string[];
}
function PhaseEditor({
  row,
  onClose,
  onSaved,
}: {
  row: Phase | 'new';
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form] = Form.useForm<PhaseValues>(),
    [busy, setBusy] = useState(false);
  const retryKey = useRetryKey(),
    handleError = useApiErrorHandler();
  const { pick } = useI18n();
  const save = async () => {
    let values: PhaseValues;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    const body = {
        ...values,
        startsAt: values.startsAt.toISOString(),
        endsAt: values.endsAt.toISOString(),
        modules: values.modules ?? [],
      },
      header = { 'Idempotency-Key': retryKey(body) };
    setBusy(true);
    try {
      if (row === 'new')
        await call(() => client.POST('/api/admin/v1/season-phases', { params: { header }, body }));
      else
        await call(() =>
          client.PATCH('/api/admin/v1/season-phases/{id}', {
            params: { path: { id: row.id }, header },
            body: { ...body, version: row.version },
          }),
        );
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
      title={pick(['赛季阶段', 'Season phase'])}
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
          row === 'new'
            ? { year: new Date().getFullYear(), modules: [] }
            : { ...row, startsAt: dayjs(row.startsAt), endsAt: dayjs(row.endsAt) }
        }
      >
        <Form.Item
          name="year"
          label={pick(['赛季年度', 'Season year'])}
          rules={[{ required: true }]}
          extra={pick([
            '冬训归属随后春练的年度，例如 2027 冬训从 2026 年 12 月开始。',
            'Winter belongs to the following spring year: winter 2027 starts in December 2026.',
          ])}
        >
          <InputNumber min={2000} max={2200} />
        </Form.Item>
        <Form.Item name="phase" label={pick(['阶段', 'Phase'])} rules={[{ required: true }]}>
          <Select
            options={Object.entries(phaseLabels).map(([value, label]) => ({
              value,
              label: pick([label, value]),
            }))}
          />
        </Form.Item>
        <Form.Item
          name="startsAt"
          label={pick(['开始时间', 'Starts at'])}
          rules={[{ required: true }]}
        >
          <DatePicker showTime format="YYYY-MM-DD HH:mm" />
        </Form.Item>
        <Form.Item
          name="endsAt"
          label={pick(['结束时间（不包含此刻）', 'Ends at (exclusive)'])}
          rules={[{ required: true }]}
        >
          <DatePicker showTime format="YYYY-MM-DD HH:mm" />
        </Form.Item>
        <Form.Item name="modules" label={pick(['展示模块', 'Visible modules'])}>
          <Select
            mode="multiple"
            options={Object.keys(ecosystemCatalog.featureDefaults).map((value) => ({
              value,
              label: value,
            }))}
          />
        </Form.Item>
      </Form>
    </Modal>
  );
}
function Phases() {
  const action = useRef<ActionType>(null),
    [editing, setEditing] = useState<Phase | 'new' | null>(null);
  const { can } = useAuth(),
    { pick } = useI18n();
  const handleError = useApiErrorHandler();
  return (
    <>
      <Typography.Paragraph type="secondary">
        {pick([
          '同一年度同一阶段只能存在一条配置，任何阶段的时间段都不能重叠。',
          'Each phase is unique within its season year; phase windows cannot overlap.',
        ])}
      </Typography.Paragraph>
      <ProTable<Phase>
        rowKey="id"
        actionRef={action}
        pagination={{ defaultPageSize: 20 }}
        scroll={{ x: 'max-content' }}
        columns={[
          { title: pick(['年度', 'Year']), dataIndex: 'year', valueType: 'digit' },
          {
            title: pick(['阶段', 'Phase']),
            dataIndex: 'phase',
            hideInSearch: true,
            render: (_, r) => pick([phaseLabels[r.phase], r.phase]),
          },
          {
            title: pick(['开始', 'Starts']),
            hideInSearch: true,
            render: (_, r) => formatDateTime(r.startsAt),
          },
          {
            title: pick(['结束', 'Ends']),
            hideInSearch: true,
            render: (_, r) => formatDateTime(r.endsAt),
          },
          {
            title: pick(['模块', 'Modules']),
            hideInSearch: true,
            render: (_, r) => r.modules.join(' · '),
          },
          {
            title: pick(['操作', 'Actions']),
            valueType: 'option',
            render: (_, r) =>
              can('ecosystem_foundation:write') ? (
                <Button type="link" onClick={() => setEditing(r)}>
                  {pick(['编辑', 'Edit'])}
                </Button>
              ) : null,
          },
        ]}
        toolBarRender={() =>
          can('ecosystem_foundation:write')
            ? [
                <Button
                  key="add"
                  type="primary"
                  icon={<PlusOutlined />}
                  onClick={() => setEditing('new')}
                >
                  {pick(['新增阶段', 'Add phase'])}
                </Button>,
              ]
            : []
        }
        request={async (params) => {
          try {
            const data = await call(() =>
              client.GET('/api/admin/v1/season-phases', {
                params: {
                  query: { page: params.current, pageSize: params.pageSize, year: params.year },
                },
              }),
            );
            return { data: data.items, total: data.total, success: true };
          } catch (error) {
            handleError(error);
            return { data: [], total: 0, success: false };
          }
        }}
      />
      {editing && (
        <PhaseEditor
          row={editing}
          onClose={() => setEditing(null)}
          onSaved={() => void action.current?.reload()}
        />
      )}
    </>
  );
}
export function FoundationSettingsPage() {
  const { pick } = useI18n();
  return (
    <PageContainer title={pick(['功能与界面配置', 'Features and navigation'])}>
      <Tabs
        items={[
          { key: 'features', label: pick(['功能开关', 'Features']), children: <Features /> },
          {
            key: 'navigation',
            label: pick(['身份底栏', 'Persona navigation']),
            children: <Navigation />,
          },
          { key: 'regions', label: pick(['地区层级', 'Regions']), children: <Regions /> },
          { key: 'phases', label: pick(['赛季阶段', 'Season phases']), children: <Phases /> },
        ]}
      />
    </PageContainer>
  );
}
