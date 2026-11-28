import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Form,
  Input,
  InputNumber,
  Modal,
  Radio,
  Select,
  Space,
  Switch,
  Table,
  Tag,
  Typography,
} from 'antd';
import { useState } from 'react';
import { Link } from 'react-router';
import type { components } from '@xmarching/api-types';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { formatDateTime } from '../utils';
import { useRetryKey } from './shared';

export const OPS_NAMES: Record<string, string> = {
  VERIFICATION: '认证',
  CLAIM: '认领',
  SCHOOL: '学校',
  MODERATION: '内容审核',
  ORG: '机构',
  DEAL: '对接',
  INQUIRY: '成绩问询',
  CONTENT: '内容',
  SYSTEM: '系统',
  ALL: '全部来源',
};
export const OPS_QUERY = ['ecosystem', 'operations'];
type Rule = components['schemas']['AutomationRuleDto'];
type Definition = components['schemas']['OpsRuleDefinitionDto'];
type Reply = components['schemas']['OpsReplyTemplateDto'];
type Digest = components['schemas']['OpsDigestSettingDto'];
type Pref = components['schemas']['OpsDigestPreferenceDto'];
function RuleEditor({
  definition,
  rule,
  onClose,
}: {
  definition: Definition;
  rule?: Rule;
  onClose: () => void;
}) {
  const [form] = Form.useForm(),
    [busy, setBusy] = useState(false),
    error = useApiErrorHandler(),
    retry = useRetryKey(),
    cache = useQueryClient(),
    { message } = App.useApp();
  const save = async () => {
    let values;
    try {
      values = await form.validateFields();
    } catch {
      return;
    }
    const body = {
      key: definition.key,
      enabled: values.enabled,
      params:
        definition.key === 'ops.sla'
          ? definition.params.map((p) => ({ key: p.key, value: String(values.hours[p.key]) }))
          : definition.params,
    };
    setBusy(true);
    try {
      if (rule)
        await call(() =>
          client.PATCH('/api/admin/v1/automation-rules/{id}', {
            body: { ...body, version: rule.version },
            params: {
              path: { id: rule.id },
              header: { 'Idempotency-Key': retry({ ...body, version: rule.version }) },
            },
          }),
        );
      else
        await call(() =>
          client.POST('/api/admin/v1/automation-rules', {
            body,
            params: { header: { 'Idempotency-Key': retry(body) } },
          }),
        );
      await cache.invalidateQueries({ queryKey: OPS_QUERY });
      message.success('自动化规则已保存');
      onClose();
    } catch (e) {
      error(e, form);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title={definition.label}
      onCancel={onClose}
      onOk={() => void save()}
      confirmLoading={busy}
      okText="保存"
      cancelText="取消"
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={{
          enabled: rule?.enabled ?? false,
          hours: Object.fromEntries(
            (rule?.params ?? definition.params).map((p) => [p.key, Number(p.value)]),
          ),
        }}
      >
        <Form.Item label="启用规则" name="enabled" valuePropName="checked">
          <Switch />
        </Form.Item>
        {definition.key === 'ops.sla' ? (
          definition.params.map((p) => (
            <Form.Item
              key={p.key}
              label={`${OPS_NAMES[p.key]} · 小时`}
              name={['hours', p.key]}
              rules={[{ required: true }]}
            >
              <InputNumber min={1} max={8760} precision={0} />
            </Form.Item>
          ))
        ) : (
          <Alert
            type="info"
            showIcon
            message="业务条件由开关中心统一管理"
            description={
              <Space direction="vertical">
                <Typography.Text>{definition.policyKey}</Typography.Text>
                <Link to="/ecosystem/policies">前往开关中心</Link>
              </Space>
            }
          />
        )}
      </Form>
    </Modal>
  );
}
export function AutomationSettings() {
  const { can } = useAuth(),
    [edit, setEdit] = useState<Definition | null>(null);
  const catalog = useQuery({
    queryKey: [...OPS_QUERY, 'rules', 'catalog'],
    queryFn: () => call(() => client.GET('/api/admin/v1/automation-rules/catalog')),
  });
  const rules = useQuery({
    queryKey: [...OPS_QUERY, 'rules'],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/automation-rules', { params: { query: { pageSize: 100 } } }),
      ),
  });
  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Alert
        showIcon
        type="info"
        message="自动化需同时开启运营台和对应业务模块"
        description="认领、入团、内容审核规则执行前仍检查策略与权限。各业务流程随对应模块接入。"
      />
      {catalog.isError || rules.isError ? (
        <Alert
          type="error"
          message="规则读取失败"
          action={
            <Button
              onClick={() => {
                void catalog.refetch();
                void rules.refetch();
              }}
            >
              重试
            </Button>
          }
        />
      ) : (
        <Table<Definition>
          rowKey="key"
          dataSource={catalog.data}
          loading={catalog.isLoading || rules.isLoading}
          pagination={false}
          scroll={{ x: 650 }}
          columns={[
            { title: '规则', dataIndex: 'label' },
            {
              title: '状态',
              render: (_, d) =>
                rules.data?.items.find((r) => r.key === d.key)?.enabled ? (
                  <Tag color="green">已启用</Tag>
                ) : (
                  <Tag>关闭</Tag>
                ),
            },
            { title: '参数来源', render: (_, d) => (d.policyKey ? '开关中心' : '按来源配置时限') },
            {
              title: '操作',
              render: (_, d) => (
                <Button
                  type="link"
                  disabled={!can('ecosystem_operations:write')}
                  onClick={() => setEdit(d)}
                >
                  配置
                </Button>
              ),
            },
          ]}
        />
      )}{' '}
      {edit && (
        <RuleEditor
          definition={edit}
          rule={rules.data?.items.find((r) => r.key === edit.key)}
          onClose={() => setEdit(null)}
        />
      )}
    </Space>
  );
}
function ReplyEditor({ value, onClose }: { value: Reply | null; onClose: () => void }) {
  const [form] = Form.useForm<components['schemas']['OpsReplyTemplateInputDto']>(),
    [busy, setBusy] = useState(false),
    error = useApiErrorHandler(),
    retry = useRetryKey(),
    cache = useQueryClient(),
    { message } = App.useApp();
  const save = async () => {
    let body;
    try {
      body = await form.validateFields();
    } catch {
      return;
    }
    setBusy(true);
    try {
      if (value)
        await call(() =>
          client.PATCH('/api/admin/v1/ops/reply-templates/{id}', {
            body: { ...body, version: value.version },
            params: {
              path: { id: value.id },
              header: { 'Idempotency-Key': retry({ ...body, version: value.version }) },
            },
          }),
        );
      else
        await call(() =>
          client.POST('/api/admin/v1/ops/reply-templates', {
            body,
            params: { header: { 'Idempotency-Key': retry(body) } },
          }),
        );
      await cache.invalidateQueries({ queryKey: OPS_QUERY });
      message.success('回复模板已保存');
      onClose();
    } catch (e) {
      error(e, form);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      open
      title={value ? '编辑回复模板' : '新增回复模板'}
      onCancel={onClose}
      onOk={() => void save()}
      confirmLoading={busy}
      okText="保存"
      cancelText="取消"
    >
      <Form form={form} layout="vertical" initialValues={value ?? { source: 'ALL', enabled: true }}>
        <Form.Item name="name" label="模板名称" rules={[{ required: true, whitespace: true }]}>
          <Input maxLength={80} />
        </Form.Item>
        <Form.Item name="source" label="适用来源" rules={[{ required: true }]}>
          <Select options={Object.entries(OPS_NAMES).map(([value, label]) => ({ value, label }))} />
        </Form.Item>
        <Form.Item name="body" label="回复内容" rules={[{ required: true, whitespace: true }]}>
          <Input.TextArea rows={4} showCount maxLength={200} />
        </Form.Item>
        <Form.Item name="enabled" label="启用" valuePropName="checked">
          <Switch />
        </Form.Item>
      </Form>
    </Modal>
  );
}
export function ReplyTemplates() {
  const { can } = useAuth(),
    [page, setPage] = useState(1),
    [edit, setEdit] = useState<Reply | null | undefined>();
  const query = useQuery({
    queryKey: [...OPS_QUERY, 'templates', page],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/ops/reply-templates', {
          params: { query: { page, pageSize: 20 } },
        }),
      ),
  });
  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      {can('ecosystem_operations:write') && (
        <Button type="primary" onClick={() => setEdit(null)}>
          新增回复模板
        </Button>
      )}
      {query.isError ? (
        <Alert
          type="error"
          message="模板读取失败"
          action={<Button onClick={() => void query.refetch()}>重试</Button>}
        />
      ) : (
        <Table<Reply>
          rowKey="id"
          dataSource={query.data?.items}
          loading={query.isLoading}
          scroll={{ x: 700 }}
          pagination={{
            current: page,
            total: query.data?.total,
            pageSize: 20,
            onChange: setPage,
            showSizeChanger: false,
          }}
          columns={[
            { title: '名称', dataIndex: 'name' },
            { title: '来源', dataIndex: 'source', render: (v) => OPS_NAMES[v] },
            { title: '回复', dataIndex: 'body', ellipsis: true },
            {
              title: '状态',
              dataIndex: 'enabled',
              render: (v) => <Tag>{v ? '启用' : '停用'}</Tag>,
            },
            {
              title: '操作',
              render: (_, r) => (
                <Button
                  type="link"
                  disabled={!can('ecosystem_operations:write')}
                  onClick={() => setEdit(r)}
                >
                  编辑
                </Button>
              ),
            },
          ]}
        />
      )}{' '}
      {edit !== undefined && <ReplyEditor value={edit} onClose={() => setEdit(undefined)} />}
    </Space>
  );
}
function DigestForm({ value }: { value: Digest }) {
  const [form] = Form.useForm<Digest>(),
    [busy, setBusy] = useState(false),
    { can } = useAuth(),
    error = useApiErrorHandler(),
    retry = useRetryKey(),
    cache = useQueryClient(),
    { message } = App.useApp();
  const assignees = useQuery({
    queryKey: [...OPS_QUERY, 'assignees'],
    queryFn: () => call(() => client.GET('/api/admin/v1/ops/assignees')),
  });
  const save = async () => {
    let v;
    try {
      v = await form.validateFields();
    } catch {
      return;
    }
    const body = { ...value, ...v, timezone: 'Asia/Shanghai', version: value.version };
    setBusy(true);
    try {
      await call(() =>
        client.PUT('/api/admin/v1/ops/digest-settings', {
          body,
          params: { header: { 'Idempotency-Key': retry(body) } },
        }),
      );
      await cache.invalidateQueries({ queryKey: OPS_QUERY });
      message.success('摘要设置已保存');
    } catch (e) {
      error(e, form);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Form
      name="ops_digest_settings"
      form={form}
      layout="vertical"
      initialValues={value}
      disabled={!can('ecosystem_operations:write')}
      onFinish={() => void save()}
      style={{ maxWidth: 640 }}
    >
      <Form.Item name="enabled" label="每日摘要" valuePropName="checked">
        <Switch />
      </Form.Item>
      <Form.Item name="time" label="每天发送时间（北京时间）" rules={[{ required: true }]}>
        <Input type="time" />
      </Form.Item>
      <Form.Item label="渠道">
        <Form.Item
          name="channels"
          noStyle
          getValueProps={(channels) => ({ value: channels?.[0] })}
          getValueFromEvent={(e) => [e.target.value]}
        >
          <Radio.Group
            options={[
              { label: '邮件', value: 'EMAIL' },
              { label: '企业微信', value: 'WECOM' },
            ]}
          />
        </Form.Item>
      </Form.Item>
      <Form.Item
        name="recipientAdminIds"
        label="运营收件人"
        rules={[
          {
            validator: async (_, ids) => {
              if (form.getFieldValue('enabled') && !ids?.length)
                throw new Error('开启摘要时请选择运营收件人');
            },
          },
        ]}
      >
        <Select
          mode="multiple"
          options={assignees.data?.map((a) => ({ value: a.id, label: a.displayName }))}
        />
      </Form.Item>
      <Space wrap align="start">
        <Form.Item name="quietStart" label="免打扰开始" rules={[{ required: true }]}>
          <Input type="time" />
        </Form.Item>
        <Form.Item name="quietEnd" label="免打扰结束" rules={[{ required: true }]}>
          <Input type="time" />
        </Form.Item>
      </Space>
      <Typography.Paragraph type="secondary">
        开始和结束相同表示关闭免打扰。收件人已退订、权限撤销或停用时不发送；每人每天最多一份摘要。
      </Typography.Paragraph>
      <Button htmlType="submit" type="primary" loading={busy}>
        保存摘要设置
      </Button>
    </Form>
  );
}
function PreferenceForm({ value }: { value: Pref }) {
  const [form] = Form.useForm<Pref>(),
    [busy, setBusy] = useState(false),
    error = useApiErrorHandler(),
    retry = useRetryKey(),
    cache = useQueryClient(),
    { message } = App.useApp();
  const save = async () => {
    let v;
    try {
      v = await form.validateFields();
    } catch {
      return;
    }
    const body = { ...v, version: value.version };
    setBusy(true);
    try {
      await call(() =>
        client.PUT('/api/admin/v1/ops/digest-preference', {
          body,
          params: { header: { 'Idempotency-Key': retry(body) } },
        }),
      );
      await cache.invalidateQueries({ queryKey: OPS_QUERY });
      message.success('个人订阅设置已保存');
    } catch (e) {
      error(e, form);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Form
      name="ops_digest_preference"
      form={form}
      layout="vertical"
      initialValues={value}
      onFinish={() => void save()}
      style={{ maxWidth: 640 }}
    >
      <Form.Item name="subscribed" label="接收运营每日摘要" valuePropName="checked">
        <Switch />
      </Form.Item>
      <Space wrap align="start">
        <Form.Item name="quietStart" label="我的免打扰开始" rules={[{ required: true }]}>
          <Input type="time" />
        </Form.Item>
        <Form.Item name="quietEnd" label="我的免打扰结束" rules={[{ required: true }]}>
          <Input type="time" />
        </Form.Item>
      </Space>
      <Form.Item>
        <Button htmlType="submit" loading={busy}>
          保存个人设置
        </Button>
      </Form.Item>
    </Form>
  );
}
export function DigestSettings() {
  const [page, setPage] = useState(1);
  const settings = useQuery({
    queryKey: [...OPS_QUERY, 'digestSettings'],
    queryFn: () => call(() => client.GET('/api/admin/v1/ops/digest-settings')),
  });
  const preference = useQuery({
    queryKey: [...OPS_QUERY, 'digestPreference'],
    queryFn: () => call(() => client.GET('/api/admin/v1/ops/digest-preference')),
  });
  const deliveries = useQuery({
    queryKey: [...OPS_QUERY, 'deliveries', page],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/ops/digests', { params: { query: { page, pageSize: 20 } } }),
      ),
  });
  const labels: Record<string, string> = {
    MOCK_ACCEPTED: '模拟投递已记录',
    PENDING: '待发送',
    SENDING: '发送中',
    SENT: '已发送',
    UNCERTAIN: '结果待核对',
    CANCELLED: '已取消',
  };
  return (
    <Space direction="vertical" size="large" style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message="当前为模拟投递"
        description="设置和回执可用于验收，不会发送真实邮件或企业微信。真实渠道需账号到位后完成验收。"
      />
      <Card title="每日摘要设置" loading={settings.isLoading}>
        {settings.data ? (
          <DigestForm key={settings.data.version} value={settings.data} />
        ) : (
          <Alert
            type="error"
            message="设置读取失败"
            action={<Button onClick={() => void settings.refetch()}>重试</Button>}
          />
        )}
      </Card>
      <Card title="我的订阅与免打扰" loading={preference.isLoading}>
        {preference.data ? (
          <PreferenceForm key={preference.data.version} value={preference.data} />
        ) : (
          <Alert
            type="error"
            message="个人设置读取失败"
            action={<Button onClick={() => void preference.refetch()}>重试</Button>}
          />
        )}
      </Card>
      <Card title="投递记录">
        {deliveries.isError ? (
          <Alert
            type="error"
            message="投递记录读取失败"
            action={<Button onClick={() => void deliveries.refetch()}>重试</Button>}
          />
        ) : (
          <Table
            rowKey="id"
            loading={deliveries.isLoading}
            dataSource={deliveries.data?.items}
            scroll={{ x: 800 }}
            pagination={{
              current: page,
              total: deliveries.data?.total,
              pageSize: 20,
              onChange: setPage,
              showSizeChanger: false,
            }}
            columns={[
              { title: '日期', dataIndex: 'day' },
              {
                title: '渠道',
                dataIndex: 'channel',
                render: (v) => (v === 'EMAIL' ? '邮件' : '企业微信'),
              },
              { title: '状态', dataIndex: 'status', render: (v) => <Tag>{labels[v] ?? v}</Tag> },
              {
                title: '待办 / 超时',
                render: (_, r) => `${r.summary.open} / ${r.summary.overdue}`,
              },
              { title: '记录时间', dataIndex: 'createdAt', render: formatDateTime },
            ]}
          />
        )}
      </Card>
    </Space>
  );
}
