import { useListReturn, useReturnRow } from '../useListReturn';
import { navigationOwner } from '../navigation-memory';
import { PageContainer } from '@ant-design/pro-components';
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
  Statistic,
  Table,
  Tabs,
  Tag,
  Typography,
  theme as antdTheme,
} from 'antd';
import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { components } from '@xmarching/api-types';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { formatDateTime } from '../utils';
import { useRetryKey } from './shared';
import {
  AutomationSettings,
  DigestSettings,
  ReplyTemplates,
  OPS_NAMES,
  OPS_QUERY,
} from './OperationsSettings';

type Task = components['schemas']['OpsTaskDto'];
type Command = components['schemas']['OpsTaskActionDto'];
const actionNames = { ASSIGN: '转交', DONE: '完成处理', DISMISS: '关闭待办', REOPEN: '重新打开' };
const statusNames = { OPEN: '待处理', DONE: '已完成', DISMISSED: '已关闭' };
function TaskCommand({ tasks, onClose }: { tasks: Task[]; onClose: () => void }) {
  const [form] = Form.useForm<Command>(),
    [busy, setBusy] = useState(false),
    cache = useQueryClient(),
    error = useApiErrorHandler(),
    retry = useRetryKey(),
    { message } = App.useApp();
  const assignees = useQuery({
    queryKey: [...OPS_QUERY, 'assignees'],
    queryFn: () => call(() => client.GET('/api/admin/v1/ops/assignees')),
  });
  const templates = useQuery({
    queryKey: [...OPS_QUERY, 'templates'],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/ops/reply-templates', { params: { query: { pageSize: 100 } } }),
      ),
  });
  const available = Object.keys(actionNames).filter((a) =>
    tasks.every((t) => t.availableActions.includes(a)),
  );
  const action = Form.useWatch('action', form);
  const domain = tasks.some((t) => t.refType !== 'MANUAL' || t.source !== 'SYSTEM');
  const save = async () => {
    let v: Command;
    try {
      v = await form.validateFields();
    } catch {
      return;
    }
    const command: Command = {
      action: v.action,
      version: tasks[0].version,
      reason: v.reason.trim(),
      ...(v.action === 'ASSIGN'
        ? { assigneeAdminId: v.assigneeAdminId ?? null }
        : domain && v.decision
          ? { decision: v.decision }
          : {}),
    };
    const body = { tasks: tasks.map((t) => ({ id: t.id, version: t.version })), command };
    setBusy(true);
    try {
      await call(() =>
        client.POST('/api/admin/v1/ops/tasks/batch', {
          body,
          params: { header: { 'Idempotency-Key': retry(body) } },
        }),
      );
      await cache.invalidateQueries({ queryKey: OPS_QUERY });
      message.success(`已处理 ${tasks.length} 项待办`);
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
      title={`处理 ${tasks.length} 项待办`}
      onCancel={onClose}
      onOk={() => void save()}
      okText="确认处理"
      cancelText="取消"
      confirmLoading={busy}
      okButtonProps={{ disabled: !available.length }}
    >
      <Typography.Paragraph type="secondary">
        任一事项已被其他人修改时，整批都不保存，请刷新后重试。
      </Typography.Paragraph>
      <Form
        form={form}
        layout="vertical"
        initialValues={{ action: available[0], assigneeAdminId: null }}
      >
        <Form.Item label="操作" name="action" rules={[{ required: true }]}>
          <Select
            options={available.map((value) => ({
              value,
              label: actionNames[value as keyof typeof actionNames],
            }))}
          />
        </Form.Item>
        {action === 'ASSIGN' ? (
          <Form.Item name="assigneeAdminId" label="处理人">
            <Select
              allowClear
              placeholder="取消指派"
              options={assignees.data?.map((a) => ({ value: a.id, label: a.displayName }))}
            />
          </Form.Item>
        ) : domain && action === 'DONE' ? (
          <Form.Item name="decision" label="业务处理结果" rules={[{ required: true }]}>
            <Select
              options={[
                { value: 'APPROVE', label: '通过' },
                { value: 'REJECT', label: '驳回' },
                { value: 'HIDE', label: '隐藏' },
              ]}
            />
          </Form.Item>
        ) : null}
        <Form.Item label="常用回复">
          <Select
            allowClear
            placeholder="选择后仍可修改"
            options={templates.data?.items
              .filter(
                (t) =>
                  t.enabled && (t.source === 'ALL' || tasks.every((r) => r.source === t.source)),
              )
              .map((t) => ({ value: t.id, label: t.name }))}
            onChange={(id) => {
              const t = templates.data?.items.find((t) => t.id === id);
              if (t) form.setFieldValue('reason', t.body);
            }}
          />
        </Form.Item>
        <Form.Item name="reason" label="处理说明" rules={[{ required: true, whitespace: true }]}>
          <Input.TextArea rows={4} maxLength={200} showCount />
        </Form.Item>
      </Form>
    </Modal>
  );
}
function ManualTask({ onClose }: { onClose: () => void }) {
  const [form] = Form.useForm(),
    [busy, setBusy] = useState(false),
    cache = useQueryClient(),
    error = useApiErrorHandler(),
    retry = useRetryKey(),
    { message } = App.useApp();
  const [refId] = useState(() => crypto.randomUUID());
  const save = async () => {
    let v;
    try {
      v = await form.validateFields();
    } catch {
      return;
    }
    const body = {
      source: 'SYSTEM' as const,
      refType: 'MANUAL',
      refId,
      title: String(v.title).trim(),
      priority: Number(v.priority),
      slaDueAt: v.due.toISOString(),
    };
    setBusy(true);
    try {
      await call(() =>
        client.POST('/api/admin/v1/ops/tasks', {
          body,
          params: { header: { 'Idempotency-Key': retry(body) } },
        }),
      );
      await cache.invalidateQueries({ queryKey: OPS_QUERY });
      message.success('待办已建立');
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
      title="新增运营待办"
      onCancel={onClose}
      onOk={() => void save()}
      confirmLoading={busy}
      okText="建立待办"
      cancelText="取消"
    >
      <Form form={form} layout="vertical" initialValues={{ priority: 2 }}>
        <Form.Item name="title" label="事项" rules={[{ required: true, whitespace: true }]}>
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item name="priority" label="优先级（5 为最高）" rules={[{ required: true }]}>
          <InputNumber min={0} max={5} />
        </Form.Item>
        <Form.Item name="due" label="处理时限" rules={[{ required: true }]}>
          <DatePicker showTime />
        </Form.Item>
      </Form>
    </Modal>
  );
}
function InboxWorkspace({ eventId }: { eventId?: string } = {}) {
  const { can } = useAuth();
  const scope = 'inbox:' + (eventId ?? 'all');
  const [context, setContext, owner] = useListReturn(scope, {
    page: 1,
    source: undefined as string | undefined,
    status: 'OPEN',
    q: '',
    anchor: undefined as string | undefined,
  });
  const { page, source, status, q } = context;
  const setPage = (page: number) => setContext((state) => ({ ...state, page, anchor: undefined }));
  const setSource = (source: string | undefined) =>
    setContext((state) => ({ ...state, source, anchor: undefined }));
  const setStatus = (status: string) =>
    setContext((state) => ({ ...state, status, anchor: undefined }));
  const setQ = (q: string) => setContext((state) => ({ ...state, q, anchor: undefined }));
  const [selected, setSelected] = useState<Task[]>([]),
    [command, setCommand] = useState<Task[] | null>(null),
    [creating, setCreating] = useState(false);
  const query = useQuery({
    queryKey: [...OPS_QUERY, 'tasks', page, source, status, q, eventId, owner],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/ops/tasks', {
          params: {
            query: {
              page,
              pageSize: 20,
              status,
              q,
              eventId,
              source: source as Task['source'] | undefined,
            },
          },
        }),
      ),
  });
  const returnRef = useReturnRow(owner + scope, context.anchor, !!query.data && !query.isFetching);
  const canWrite = can('ecosystem_operations:write');
  // 换页、改筛选或列表数据更新时清空勾选：渲染期比较前后值（React 推荐写法），不在 effect 里 setState。
  // 数据按引用比较，与原来 effect 依赖 query.data 的触发时机一致（结构共享下内容不变就不清空）。
  const selKey = `${page}|${source ?? ''}|${status}|${q}`;
  const [selSeen, setSelSeen] = useState({ key: selKey, data: query.data });
  if (selSeen.key !== selKey || selSeen.data !== query.data) {
    setSelSeen({ key: selKey, data: query.data });
    setSelected([]);
  }
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (
        (e.target as HTMLElement)?.closest('input,textarea,[contenteditable=true]') ||
        command ||
        creating
      )
        return;
      if (e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelected(query.data?.items ?? []);
      }
      if (e.altKey && e.key === 'Enter' && canWrite && selected.length) {
        e.preventDefault();
        setCommand(selected);
      }
      if (e.key === 'Escape') setSelected([]);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [query.data, selected, canWrite, command, creating]);
  return (
    <div ref={returnRef}>
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Space wrap>
          <Select
            aria-label="按来源筛选"
            allowClear
            placeholder="全部来源"
            style={{ width: 140 }}
            value={source}
            options={Object.entries(OPS_NAMES)
              .filter(([v]) => v !== 'ALL')
              .map(([value, label]) => ({ value, label }))}
            onChange={(v) => {
              setSource(v);
              setPage(1);
            }}
          />
          <Select
            aria-label="按状态筛选"
            style={{ width: 140 }}
            value={status}
            options={Object.entries(statusNames).map(([value, label]) => ({ value, label }))}
            onChange={(v) => {
              setStatus(v);
              setPage(1);
            }}
          />
          <Input.Search
            defaultValue={q}
            aria-label="搜索待办"
            placeholder="事项或引用编号"
            allowClear
            onSearch={(v) => {
              setQ(v);
              setPage(1);
            }}
          />
          <Button onClick={() => void query.refetch()}>刷新</Button>
          {canWrite && (
            <>
              <Button disabled={!selected.length} onClick={() => setCommand(selected)}>
                处理选中项{selected.length ? `（${selected.length}）` : ''}
              </Button>
              <Button type="primary" onClick={() => setCreating(true)}>
                新增待办
              </Button>
            </>
          )}
        </Space>
        <Typography.Text type="secondary">
          按优先级与时限排序。快捷键：Alt+A 选择本页，Alt+Enter 处理选中项，Esc 取消选择。
        </Typography.Text>
        {query.isError ? (
          <Alert
            type="error"
            showIcon
            message="待办读取失败"
            action={<Button onClick={() => void query.refetch()}>重试</Button>}
          />
        ) : (
          <Table<Task>
            rowKey="id"
            onRow={(row) => ({
              onClick: () => setContext((state) => ({ ...state, anchor: row.id })),
            })}
            loading={query.isLoading}
            dataSource={query.data?.items}
            rowSelection={
              canWrite
                ? {
                    selectedRowKeys: selected.map((t) => t.id),
                    onChange: (_keys, rows) => setSelected(rows),
                  }
                : undefined
            }
            scroll={{ x: 980 }}
            pagination={{
              current: page,
              pageSize: 20,
              total: query.data?.total,
              onChange: setPage,
              showSizeChanger: false,
            }}
            columns={[
              {
                title: '事项',
                dataIndex: 'title',
                width: 300,
                render: (_, r) => (
                  <Space direction="vertical" size={0}>
                    <Typography.Text strong>{r.title}</Typography.Text>
                    <Typography.Text type="secondary">
                      {OPS_NAMES[r.source]} · {r.refType}
                    </Typography.Text>
                  </Space>
                ),
              },
              {
                title: '优先级',
                dataIndex: 'priority',
                width: 90,
                render: (v) => <Tag color={v >= 4 ? 'red' : 'default'}>{v}</Tag>,
              },
              {
                title: '时限',
                dataIndex: 'slaDueAt',
                width: 180,
                render: (_, r) => (
                  <Space direction="vertical" size={0}>
                    {formatDateTime(r.slaDueAt)}
                    {r.overdue && <Tag color="red">已超时</Tag>}
                  </Space>
                ),
              },
              {
                title: '处理人',
                dataIndex: 'assigneeName',
                width: 130,
                render: (v) => v ?? '未指派',
              },
              {
                title: '状态',
                dataIndex: 'status',
                width: 100,
                render: (v) => statusNames[v as keyof typeof statusNames],
              },
              {
                title: '操作',
                width: 180,
                render: (_, r) => (
                  <Space direction="vertical" size={0}>
                    {r.source === 'INQUIRY' &&
                      r.refType === 'RESULTS_INQUIRY' &&
                      can('ecosystem_season:read') && (
                        <Link
                          to="/ecosystem/inquiries"
                          state={{ source: 'inbox', owner, recordId: r.refId }}
                        >
                          打开问询
                        </Link>
                      )}
                    {canWrite && (
                      <Button
                        type="link"
                        disabled={!r.availableActions.length}
                        onClick={() => setCommand([r])}
                      >
                        处理
                      </Button>
                    )}
                    {!r.canProcess && (
                      <Typography.Text type="secondary">待原业务模块接入</Typography.Text>
                    )}
                  </Space>
                ),
              },
            ]}
          />
        )}
        {command && <TaskCommand tasks={command} onClose={() => setCommand(null)} />}{' '}
        {creating && <ManualTask onClose={() => setCreating(false)} />}
      </Space>
    </div>
  );
}
export function Inbox({ eventId }: { eventId?: string } = {}) {
  const { me } = useAuth();
  return <InboxWorkspace key={navigationOwner(me) + ':' + (eventId ?? '')} eventId={eventId} />;
}
function LegacyTodos() {
  const { token } = antdTheme.useToken();
  const { can, me } = useAuth();
  const dashboardAccess = can('dashboard:view');
  const stats = useQuery({
    queryKey: ['dashboard'],
    queryFn: () => call(() => client.GET('/api/admin/v1/dashboard')),
    enabled: dashboardAccess,
  });
  const todos = [
    dashboardAccess &&
      can('registration:read') && {
        path: '/events/registrations?status=SUBMITTED',
        title: '待审核报名',
        value: stats.data?.registrations.submitted,
      },
    dashboardAccess &&
      can('registration:read') && {
        path: '/events/registrations?status=AWAITING_PAYMENT',
        title: '待收款报名',
        value: stats.data?.registrations.awaitingPayment,
      },
    dashboardAccess &&
      can('order:read') && {
        path: '/orders?status=PENDING_CONFIRM',
        title: '待确认订单',
        value: stats.data?.orders.pendingConfirm,
      },
    dashboardAccess &&
      can('order:read') && {
        path: '/orders?status=AWAITING_PAYMENT',
        title: '待收款订单',
        value: stats.data?.orders.awaitingPayment,
      },
    dashboardAccess &&
      can('vote:read') && {
        path: '/review/votes?moderation=FLAGGED',
        title: '待复核选票',
        value: stats.data?.votes.flaggedPending,
      },
    dashboardAccess &&
      can('message:read') && {
        path: '/messages?status=PENDING',
        title: '待回复留言',
        value: stats.data?.messages.pending,
      },
    dashboardAccess &&
      can('membership:read') && {
        path: '/members/memberships',
        title: '待审核会员登记',
        value: stats.data?.memberships.pending,
      },
  ].filter(Boolean) as { path: string; title: string; value?: number }[];
  if (!dashboardAccess || !todos.length) return null;
  return (
    <Card title="业务待办" extra={<Link to="/dashboard">查看仪表盘</Link>}>
      {stats.isError && (
        <Alert
          type="error"
          showIcon
          message={stats.error.message}
          action={<Button onClick={() => void stats.refetch()}>重试</Button>}
        />
      )}
      <Row gutter={[16, 16]}>
        {todos.map((todo) => (
          <Col key={todo.path} xs={12} md={6}>
            <Link to={todo.path} state={{ source: 'inbox', owner: navigationOwner(me) }}>
              <Statistic
                title={todo.title}
                value={todo.value ?? '—'}
                loading={stats.isLoading}
                valueStyle={todo.value ? { color: token.colorError } : undefined}
              />
            </Link>
          </Col>
        ))}
      </Row>
    </Card>
  );
}

export function OperationsPage() {
  const summary = useQuery({
    queryKey: [...OPS_QUERY, 'summary'],
    queryFn: () => call(() => client.GET('/api/admin/v1/ops/summary')),
  });
  return (
    <PageContainer title="运营台" subTitle="待办、规则与每日摘要">
      <Space direction="vertical" size="large" style={{ width: '100%' }}>
        <Row gutter={[16, 16]}>
          <Col xs={12} md={6}>
            <Card>
              <Statistic title="待处理" value={summary.data?.open ?? 0} />
            </Card>
          </Col>
          <Col xs={12} md={6}>
            <Card>
              <Statistic title="已超时" value={summary.data?.overdue ?? 0} />
            </Card>
          </Col>
          <Col xs={24} md={12}>
            <Card>
              <Typography.Text>
                处理待办与自动化执行需先在功能入口中开启运营台。配置保存不会自动开启功能。
              </Typography.Text>
            </Card>
          </Col>
        </Row>
        <LegacyTodos />
        <Tabs
          items={[
            { key: 'inbox', label: '待办箱', children: <Inbox /> },
            { key: 'rules', label: '自动化规则', children: <AutomationSettings /> },
            { key: 'replies', label: '回复模板', children: <ReplyTemplates /> },
            { key: 'digest', label: '每日摘要', children: <DigestSettings /> },
          ]}
        />
      </Space>
    </PageContainer>
  );
}
