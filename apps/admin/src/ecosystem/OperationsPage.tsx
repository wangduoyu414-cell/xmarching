import { useListReturn, useReturnRow } from '../useListReturn';
import { navigationOwner } from '../navigation-memory';
import { PageContainer } from '@ant-design/pro-components';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Checkbox,
  Empty,
  DatePicker,
  Form,
  Input,
  InputNumber,
  Modal,
  Pagination,
  Select,
  Space,
  Statistic,
  Tabs,
  Tag,
  Typography,
  theme as antdTheme,
} from 'antd';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Link } from 'react-router';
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

import { TaskSuggestions } from './TaskSuggestions';
import { TaskCommand } from './operations/TaskCommand';
import { TaskRows } from './operations/TaskRows';
import {
  currentSelection,
  sameTaskKind,
  statusNames,
  taskActions,
  type Task,
} from './operations/tasks';
import './operations/inbox.css';

function useOperationsFlag() {
  return useQuery({
    queryKey: [...OPS_QUERY, 'feature'],
    queryFn: async () => {
      const flags = await call(() => client.GET('/api/v1/features', { cache: 'no-store' }));
      const flag = flags.find((row) => row.key === 'operations');
      if (!flag) throw new Error('未读取到运营台开关');
      return flag.enabled;
    },
    refetchOnWindowFocus: 'always',
    refetchOnMount: 'always',
  });
}

function OperationsStatus() {
  const { can } = useAuth();
  const feature = useOperationsFlag();
  if (feature.isPending)
    return <Typography.Text type="secondary">正在读取运营台状态…</Typography.Text>;
  if (feature.isError)
    return (
      <Alert
        type="error"
        showIcon
        message="运营台状态读取失败，已暂停处理"
        action={<Button onClick={() => void feature.refetch()}>重试</Button>}
      />
    );
  return feature.data ? (
    <Space wrap>
      <Tag color="green">运营台已开启</Tag>
      <Typography.Text type="secondary">
        {can('ecosystem_operations:write') ? '业务处理沿用各模块权限' : '当前账号可查看待办'}
      </Typography.Text>
    </Space>
  ) : (
    <Alert
      showIcon
      type="warning"
      message="运营台未开启，分派、处理和自动化执行已暂停。"
      action={
        can('ecosystem_foundation:read') ? (
          <Link to="/ecosystem/settings">查看功能开关</Link>
        ) : undefined
      }
    />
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
      const task = await call(() =>
        client.POST('/api/admin/v1/ops/tasks', {
          body,
          params: { header: { 'Idempotency-Key': retry(body) } },
        }),
      );
      await cache.invalidateQueries({ queryKey: OPS_QUERY });
      if (
        task.refId !== refId ||
        task.source !== 'SYSTEM' ||
        task.refType !== 'MANUAL' ||
        task.status !== 'OPEN'
      )
        message.warning('回执与新建待办不一致，请刷新核对。');
      else message.success('已建立手工待办，来源为系统。');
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
      style={{ top: 16, paddingBottom: 16 }}
      styles={{ body: { maxHeight: 'calc(100dvh - 166px)', overflowY: 'auto' } }}
      maskClosable={false}
      closable={!busy}
      keyboard={!busy}
      cancelButtonProps={{ disabled: busy }}
      onCancel={onClose}
      onOk={() => void save()}
      confirmLoading={busy}
      okText="建立待办"
      cancelText="取消"
    >
      <Form form={form} layout="vertical" disabled={busy} initialValues={{ priority: 2 }}>
        <Form.Item name="title" label="事项" rules={[{ required: true, whitespace: true }]}>
          <Input maxLength={200} />
        </Form.Item>
        <Form.Item name="priority" label="优先级（5 为最高）" rules={[{ required: true }]}>
          <InputNumber min={0} max={5} precision={0} />
        </Form.Item>
        <Form.Item name="due" label="处理时限" rules={[{ required: true }]}>
          <DatePicker style={{ width: '100%' }} showTime />
        </Form.Item>
      </Form>
    </Modal>
  );
}
const PAGE_SIZE = 20;
const NO_TASKS: Task[] = [];
type Filters = {
  page: number;
  source?: Task['source'];
  status: Task['status'];
  assigneeAdminId?: string;
  q: string;
  anchor?: string;
};
export function Inbox({ eventId }: { eventId?: string } = {}) {
  const scope = 'inbox:' + (eventId ?? 'all');
  const [context, setContext, owner] = useListReturn<Filters>(scope, {
    page: 1,
    status: 'OPEN',
    q: '',
  });
  const { page, source, status, q, assigneeAdminId } = context;
  return (
    <InboxWorkspace
      key={JSON.stringify([owner, scope, page, source, status, q, assigneeAdminId])}
      eventId={eventId}
      owner={owner}
      scope={scope}
      context={context}
      update={(patch) =>
        setContext((state) => ({ ...state, page: 1, anchor: undefined, ...patch }))
      }
      remember={(anchor) => setContext((state) => ({ ...state, anchor }))}
    />
  );
}

type InboxProps = {
  eventId?: string;
  owner: string;
  scope: string;
  context: Filters;
  update: (patch: Partial<Filters>) => void;
  remember: (id: string) => void;
};

function InboxWorkspace({ eventId, owner, scope, context, update, remember }: InboxProps) {
  const { can, me } = useAuth();
  const { token } = antdTheme.useToken();
  const feature = useOperationsFlag();
  const cache = useQueryClient();
  const { page, source, status, q, assigneeAdminId } = context;
  const [picked, setSelected] = useState<Task[]>([]);
  const [command, setCommand] = useState<Task[] | null>(null);
  const [creating, setCreating] = useState(false);
  const query = useQuery({
    queryKey: [...OPS_QUERY, 'tasks', page, source, status, q, eventId, owner, assigneeAdminId],
    queryFn: ({ signal }) =>
      call(() =>
        client.GET('/api/admin/v1/ops/tasks', {
          signal,
          cache: 'no-store',
          params: {
            query: { page, pageSize: PAGE_SIZE, status, q, eventId, source, assigneeAdminId },
          },
        }),
      ),
    refetchOnWindowFocus: 'always',
  });
  const returnRef = useReturnRow(owner + scope, context.anchor, !!query.data && !query.isFetching);
  const canWrite = can('ecosystem_operations:write');
  const editable = canWrite && feature.isSuccess && feature.data && query.isSuccess;
  const rows = query.data?.items ?? NO_TASKS;
  const selected = useMemo(
    () => (editable ? currentSelection(rows, picked) : NO_TASKS),
    [editable, rows, picked],
  );
  const eligible = useMemo(
    () => (editable ? rows.filter((r) => taskActions([r]).length > 0) : NO_TASKS),
    [editable, rows],
  );
  const available = taskActions(selected);
  const retry = () => void cache.invalidateQueries({ queryKey: OPS_QUERY });
  const clear = () => {
    setCommand(null);
    setSelected([]);
  };
  const total = query.data?.total ?? 0;
  const lastPage = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const activeFilters = !!source || status !== 'OPEN' || !!assigneeAdminId || !!q;
  useEffect(() => {
    const listener = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.isComposing ||
        e.keyCode === 229 ||
        e.repeat ||
        !returnRef.current?.getClientRects().length ||
        (e.target as HTMLElement)?.closest(
          'input,textarea,select,[contenteditable=true],[role=dialog]',
        ) ||
        command ||
        creating ||
        !editable ||
        query.isFetching
      )
        return;
      if (e.altKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setSelected(eligible);
      }
      if (e.altKey && e.key === 'Enter' && available.length) {
        e.preventDefault();
        setCommand(selected);
      }
      if (e.key === 'Escape') setSelected([]);
    };
    window.addEventListener('keydown', listener);
    return () => window.removeEventListener('keydown', listener);
  }, [
    returnRef,
    selected,
    eligible,
    available.length,
    query.isFetching,
    command,
    creating,
    editable,
  ]);
  return (
    <div
      ref={returnRef}
      className="ops-workspace"
      style={
        {
          '--ops-header': token.colorFillQuaternary,
          '--ops-border': token.colorBorderSecondary,
          '--ops-muted': token.colorTextSecondary,
          '--ops-hover': token.colorFillTertiary,
          '--ops-selected': token.colorPrimaryBg,
        } as CSSProperties
      }
    >
      {eventId && <OperationsStatus />}
      <div className="ops-tools">
        {!eventId && (
          <Select
            aria-label="按来源筛选"
            allowClear
            placeholder="全部来源"
            value={source}
            options={Object.entries(OPS_NAMES)
              .filter(([v]) => v !== 'ALL')
              .map(([value, label]) => ({ value, label }))}
            onChange={(value) => update({ source: value })}
          />
        )}
        <Select
          aria-label="按状态筛选"
          value={status}
          options={Object.entries(statusNames).map(([value, label]) => ({ value, label }))}
          onChange={(value) => update({ status: value })}
        />
        <Input.Search
          defaultValue={q}
          aria-label="搜索待办"
          placeholder="事项或引用编号"
          allowClear
          onSearch={(value) => update({ q: value.trim() })}
        />
        {me && (
          <Button
            aria-pressed={!!assigneeAdminId}
            type={assigneeAdminId ? 'primary' : 'default'}
            onClick={() => update({ assigneeAdminId: assigneeAdminId ? undefined : me.id })}
          >
            只看我的
          </Button>
        )}
        <Button loading={query.isFetching} onClick={retry}>
          刷新
        </Button>
        {canWrite && !eventId && (
          <Button type="primary" onClick={() => setCreating(true)}>
            新增待办
          </Button>
        )}
      </div>
      {query.isError && (
        <Alert
          type="error"
          showIcon
          message="待办读取失败"
          description={
            query.dataUpdatedAt
              ? '下方为上次读取的结果，更新时间 ' +
                formatDateTime(new Date(query.dataUpdatedAt).toISOString()) +
                '。'
              : query.error.message
          }
          action={<Button onClick={retry}>重试</Button>}
        />
      )}
      {editable && !!eligible.length && (
        <div className="ops-batch">
          <Checkbox
            checked={selected.length === eligible.length}
            indeterminate={selected.length > 0 && selected.length < eligible.length}
            disabled={query.isFetching}
            onChange={(e) => setSelected(e.target.checked ? eligible : [])}
          >
            全选本页可处理项
          </Checkbox>
          <Button
            disabled={!available.length || query.isFetching}
            onClick={() => setCommand(selected)}
          >
            处理选中项{selected.length ? '（' + selected.length + '）' : ''}
          </Button>
          {!!selected.length && (
            <Button type="text" onClick={() => setSelected([])}>
              清空选择
            </Button>
          )}
          {canWrite && selected.length > 0 && (
            <TaskSuggestions
              tasks={selected}
              onSelect={setSelected}
              refresh={async () => (await query.refetch({ throwOnError: true })).data?.items ?? []}
            />
          )}
          {!sameTaskKind(selected) ? (
            <Typography.Text type="secondary">混合业务仅可调整指派</Typography.Text>
          ) : (
            <Typography.Text type="secondary" className="ops-keyboard">
              Alt+A 全选本页 · Alt+Enter 处理 · Esc 清空
            </Typography.Text>
          )}
        </div>
      )}
      {picked.length > 0 && !selected.length && !command && (
        <Alert
          showIcon
          type="warning"
          message="当前列表或权限已更新，请重新选择待办。"
          action={<Button onClick={() => setSelected([])}>清除旧选择</Button>}
        />
      )}
      {query.isPending ? (
        <Typography.Text role="status">正在读取待办…</Typography.Text>
      ) : rows.length ? (
        <TaskRows
          rows={rows}
          selected={selected}
          editable={editable}
          refreshing={query.isFetching}
          owner={owner}
          eventId={eventId}
          onSelect={setSelected}
          onRemember={remember}
          onCommand={setCommand}
        />
      ) : (
        query.isSuccess && (
          <Empty
            description={
              page > lastPage
                ? '本页已处理完毕'
                : activeFilters
                  ? '没有符合筛选条件的事项'
                  : '当前无待办'
            }
          >
            {page > lastPage ? (
              <Button onClick={() => update({ page: lastPage })}>返回第 {lastPage} 页</Button>
            ) : (
              activeFilters && (
                <Button
                  onClick={() =>
                    update({ source: undefined, status: 'OPEN', q: '', assigneeAdminId: undefined })
                  }
                >
                  重置筛选
                </Button>
              )
            )}
          </Empty>
        )
      )}
      {total > 0 && page <= lastPage && (
        <Pagination
          current={page}
          pageSize={PAGE_SIZE}
          total={total}
          onChange={(next) => update({ page: next })}
          showTotal={(count) => '共 ' + count + ' 项'}
          showSizeChanger={false}
          responsive
          size="small"
          style={{ justifyContent: 'flex-end', flexWrap: 'wrap' }}
        />
      )}
      {command && (
        <TaskCommand
          tasks={command}
          refreshing={query.isFetching}
          stale={!editable || !currentSelection(rows, command).length}
          onClose={() => setCommand(null)}
          onSaved={clear}
        />
      )}
      {creating && <ManualTask onClose={() => setCreating(false)} />}
    </div>
  );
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
    <Card size="small" title="业务待办" extra={<Link to="/dashboard">查看仪表盘</Link>}>
      {stats.isError && (
        <Alert
          type="error"
          showIcon
          message={stats.error.message}
          action={<Button onClick={() => void stats.refetch()}>重试</Button>}
        />
      )}
      <div className="ops-legacy">
        {todos.map((todo) => (
          <Link
            key={todo.path}
            to={todo.path}
            state={{ source: 'inbox', owner: navigationOwner(me) }}
          >
            <Statistic
              title={todo.title}
              value={stats.isError ? '—' : (todo.value ?? '—')}
              loading={stats.isLoading}
              valueStyle={{
                fontSize: 19,
                color: !stats.isError && todo.value ? token.colorError : token.colorText,
              }}
            />
          </Link>
        ))}
      </div>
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
        <Card size="small">
          <div className="ops-widgets">
            <Statistic
              title="待处理"
              loading={summary.isPending}
              value={summary.isError ? '—' : (summary.data?.open ?? '—')}
            />
            <Statistic
              title="已超时"
              loading={summary.isPending}
              value={summary.isError ? '—' : (summary.data?.overdue ?? '—')}
            />
            <div>
              <OperationsStatus />
            </div>
          </div>
          {summary.isError && (
            <Alert
              type="error"
              showIcon
              message="待办统计读取失败"
              action={<Button onClick={() => void summary.refetch()}>重试</Button>}
            />
          )}
        </Card>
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
