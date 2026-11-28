import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from 'antd';
import { useState } from 'react';
import type { components } from '@xmarching/api-types';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { formatDateTime } from '../utils';
import { useRetryKey } from './shared';

type Header = { 'Idempotency-Key': string };
export const SCHOOL_QUERY = ['ecosystem', 'schools'];
export const SCHOOL_STATUS: Record<string, string> = {
  ACTIVE: '启用',
  DISABLED: '停用',
  PENDING: '待审核',
  APPROVED: '已通过',
  REJECTED: '未通过',
  MERGED: '已合并',
  REVOKED: '已撤销',
  EXPIRED: '已过期',
  CONFIRMED: '已入团',
  LEFT: '已离开',
  GRADUATED: '已毕业',
};
export function SchoolAction({
  label,
  title = label,
  action,
  danger = false,
}: {
  label: string;
  title?: string;
  danger?: boolean;
  action: (reason: string, header: Header) => Promise<unknown>;
}) {
  const [open, setOpen] = useState(false),
    [busy, setBusy] = useState(false);
  const [form] = Form.useForm<{ reason: string }>();
  const error = useApiErrorHandler(),
    retry = useRetryKey(),
    cache = useQueryClient();
  const { message } = App.useApp();
  const submit = async () => {
    const v = await form.validateFields().catch(() => null);
    if (!v) return;
    setBusy(true);
    try {
      await action(v.reason.trim(), { 'Idempotency-Key': retry({ title, reason: v.reason }) });
      await cache.invalidateQueries({ queryKey: SCHOOL_QUERY });
      await cache.invalidateQueries({ queryKey: ['ecosystem', 'ops'] });
      message.success('已处理');
      setOpen(false);
    } catch (e) {
      error(e, form);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button
        type="link"
        danger={danger}
        onClick={() => {
          form.resetFields();
          setOpen(true);
        }}
      >
        {label}
      </Button>
      <Modal
        open={open}
        title={title}
        onCancel={() => setOpen(false)}
        onOk={() => void submit()}
        confirmLoading={busy}
      >
        <Form form={form} layout="vertical">
          <Form.Item name="reason" label="处理说明" rules={[{ required: true, whitespace: true }]}>
            <Input.TextArea maxLength={200} showCount rows={3} />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
export function SchoolAffiliations({ id }: { id: string }) {
  const [page, setPage] = useState(1),
    canWrite = useAuth().can('ecosystem_schools:write');
  const rows = useQuery({
    queryKey: [...SCHOOL_QUERY, id, 'affiliations', page],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/schools/{id}/affiliations', {
          params: { path: { id }, query: { page } },
        }),
      ),
  });
  return (
    <>
      {rows.error && (
        <Alert
          type="error"
          message="归属记录加载失败"
          action={<Button onClick={() => void rows.refetch()}>重试</Button>}
        />
      )}
      <Table
        rowKey="id"
        loading={rows.isLoading}
        dataSource={rows.data?.items}
        scroll={{ x: 650 }}
        pagination={{
          current: page,
          pageSize: 20,
          total: rows.data?.total,
          onChange: setPage,
          showSizeChanger: false,
        }}
        columns={[
          { title: '学员编号', dataIndex: 'userId', ellipsis: true },
          { title: '入学年', dataIndex: 'enrollYear', width: 90 },
          {
            title: '状态',
            dataIndex: 'status',
            width: 100,
            render: (s: string) => SCHOOL_STATUS[s] ?? s,
          },
          {
            title: '来源',
            dataIndex: 'via',
            width: 100,
            render: (s: string) => ({ SELECT: '自行选择', INVITE: '邀请码', ADMIN: '后台' })[s],
          },
          {
            title: '操作',
            width: 180,
            render: (_, r) =>
              canWrite &&
              r.status === 'PENDING' && (
                <Space size={0}>
                  {(['APPROVE', 'REJECT'] as const).map((decision) => (
                    <SchoolAction
                      key={decision}
                      label={decision === 'APPROVE' ? '通过' : '驳回'}
                      danger={decision === 'REJECT'}
                      action={(reason, header) =>
                        call(() =>
                          client.POST('/api/admin/v1/school-affiliations/{id}/review', {
                            params: { path: { id: r.id }, header },
                            body: { version: r.version, decision, reason },
                          }),
                        )
                      }
                    />
                  ))}
                </Space>
              ),
          },
        ]}
      />
    </>
  );
}
function TeamAccess({ id }: { id: string }) {
  const [page, setPage] = useState(1),
    [invitePage, setInvitePage] = useState(1);
  const canWrite = useAuth().can('ecosystem_schools:write');
  const invites = useQuery({
    queryKey: [...SCHOOL_QUERY, id, 'invites', invitePage],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/schools/teams/{id}/invites', {
          params: { path: { id }, query: { page: invitePage } },
        }),
      ),
  });
  const members = useQuery({
    queryKey: [...SCHOOL_QUERY, id, 'members', page],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/schools/teams/{id}/members', {
          params: { path: { id }, query: { page } },
        }),
      ),
  });
  const create = useApiErrorHandler(),
    cache = useQueryClient(),
    { message } = App.useApp();
  const retry = useRetryKey();
  const [busy, setBusy] = useState(false);
  const createInvite = async () => {
    setBusy(true);
    try {
      await call(() =>
        client.POST('/api/admin/v1/schools/teams/{id}/invites', {
          params: {
            path: { id },
            header: { 'Idempotency-Key': retry({ id, generation: invites.data?.total ?? 0 }) },
          },
          body: {},
        }),
      );
      await cache.invalidateQueries({ queryKey: [...SCHOOL_QUERY, id, 'invites'] });
      message.success('邀请码已生成');
    } catch (e) {
      create(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Tabs
      items={[
        {
          key: 'invites',
          label: '邀请码',
          children: (
            <Space direction="vertical" style={{ width: '100%' }}>
              <Typography.Paragraph type="secondary">
                按开关中心的有效期和人数上限生成；自动确认入团还需开启对应自动化规则。
              </Typography.Paragraph>
              {canWrite && (
                <Button onClick={() => void createInvite()} loading={busy}>
                  生成邀请码
                </Button>
              )}
              {invites.error && (
                <Alert
                  type="error"
                  message="邀请码加载失败"
                  action={<Button onClick={() => void invites.refetch()}>重试</Button>}
                />
              )}
              <Table
                rowKey="id"
                loading={invites.isLoading}
                dataSource={invites.data?.items}
                scroll={{ x: 650 }}
                pagination={{
                  current: invitePage,
                  total: invites.data?.total,
                  pageSize: 20,
                  onChange: setInvitePage,
                  showSizeChanger: false,
                }}
                columns={[
                  {
                    title: '邀请码',
                    dataIndex: 'code',
                    render: (code: string) => <Typography.Text copyable>{code}</Typography.Text>,
                  },
                  { title: '已用 / 上限', render: (_, r) => r.usedCount + ' / ' + r.maxUses },
                  { title: '有效期', dataIndex: 'expiresAt', render: formatDateTime },
                  { title: '状态', dataIndex: 'status', render: (s: string) => SCHOOL_STATUS[s] },
                  {
                    title: '操作',
                    render: (_, r) =>
                      canWrite &&
                      r.status === 'ACTIVE' && (
                        <SchoolAction
                          label="撤销"
                          danger
                          action={(_reason, header) =>
                            call(() =>
                              client.DELETE('/api/admin/v1/schools/invites/{id}', {
                                params: { path: { id: r.id }, header },
                              }),
                            )
                          }
                        />
                      ),
                  },
                ]}
              />
            </Space>
          ),
        },
        {
          key: 'members',
          label: '成员',
          children: (
            <>
              {members.error && (
                <Alert
                  type="error"
                  message="成员加载失败"
                  action={<Button onClick={() => void members.refetch()}>重试</Button>}
                />
              )}
              <Table
                rowKey="id"
                loading={members.isLoading}
                dataSource={members.data?.items}
                pagination={{
                  current: page,
                  total: members.data?.total,
                  pageSize: 20,
                  onChange: setPage,
                  showSizeChanger: false,
                }}
                columns={[
                  { title: '用户编号', dataIndex: 'userId', ellipsis: true },
                  { title: '入团年', dataIndex: 'fromYear' },
                  {
                    title: '状态',
                    dataIndex: 'status',
                    render: (s: string) => <Tag>{SCHOOL_STATUS[s] ?? s}</Tag>,
                  },
                  {
                    title: '操作',
                    width: 180,
                    render: (_, r) =>
                      canWrite && (
                        <Space size={0}>
                          {r.status === 'PENDING' && (
                            <>
                              <SchoolAction
                                label="确认入团"
                                action={(reason, header) =>
                                  call(() =>
                                    client.POST('/api/admin/v1/schools/members/{id}/confirm', {
                                      params: { path: { id: r.id }, header },
                                      body: { reason },
                                    }),
                                  )
                                }
                              />
                              <SchoolAction
                                label="拒绝"
                                danger
                                action={(reason, header) =>
                                  call(() =>
                                    client.POST('/api/admin/v1/schools/members/{id}/reject', {
                                      params: { path: { id: r.id }, header },
                                      body: { reason },
                                    }),
                                  )
                                }
                              />
                            </>
                          )}
                          {r.status === 'CONFIRMED' && (
                            <SchoolAction
                              label="移出"
                              danger
                              action={(reason, header) =>
                                call(() =>
                                  client.POST('/api/admin/v1/schools/members/{id}/remove', {
                                    params: { path: { id: r.id }, header },
                                    body: { reason },
                                  }),
                                )
                              }
                            />
                          )}
                        </Space>
                      ),
                  },
                ]}
              />
            </>
          ),
        },
      ]}
    />
  );
}
export function SchoolTeams({ id }: { id: string }) {
  const teams = useQuery({
    queryKey: [...SCHOOL_QUERY, id, 'teams'],
    queryFn: () =>
      call(() => client.GET('/api/admin/v1/schools/{id}/teams', { params: { path: { id } } })),
  });
  const [selected, setSelected] = useState<string>();
  const teamId = selected ?? teams.data?.[0]?.id;
  return (
    <>
      {teams.error && (
        <Alert
          type="error"
          message="乐团加载失败"
          action={<Button onClick={() => void teams.refetch()}>重试</Button>}
        />
      )}
      <Select
        aria-label="选择乐团"
        placeholder="该校暂无关联乐团"
        style={{ width: '100%' }}
        loading={teams.isLoading}
        value={teamId}
        onChange={setSelected}
        options={teams.data?.map((t) => ({ value: t.id, label: t.name }))}
      />
      {teamId && <TeamAccess key={teamId} id={teamId} />}
    </>
  );
}
export function GuardianBindings() {
  const [page, setPage] = useState(1),
    [status, setStatus] = useState<string>();
  const canWrite = useAuth().can('ecosystem_schools:write');
  const rows = useQuery({
    queryKey: [...SCHOOL_QUERY, 'guardians', status, page],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/guardian-bindings', { params: { query: { status, page } } }),
      ),
  });
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <Typography.Paragraph type="secondary">
        监护关系由家长与孩子双方确认。解除绑定会立即撤销该关系下的同意和周报访问。
      </Typography.Paragraph>
      <Select
        aria-label="监护绑定状态"
        placeholder="全部状态"
        allowClear
        style={{ width: 180 }}
        value={status}
        onChange={(v) => {
          setStatus(v);
          setPage(1);
        }}
        options={['PENDING', 'APPROVED', 'REVOKED'].map((value) => ({
          value,
          label: SCHOOL_STATUS[value],
        }))}
      />
      {rows.error && (
        <Alert
          type="error"
          message="监护绑定加载失败"
          action={<Button onClick={() => void rows.refetch()}>重试</Button>}
        />
      )}
      <Table<components['schemas']['GuardianBindingDto']>
        rowKey="id"
        loading={rows.isLoading}
        dataSource={rows.data?.items}
        scroll={{ x: 760 }}
        pagination={{
          current: page,
          total: rows.data?.total,
          pageSize: 20,
          onChange: setPage,
          showSizeChanger: false,
        }}
        columns={[
          { title: '孩子编号', dataIndex: 'childUserId', ellipsis: true },
          { title: '家长编号', dataIndex: 'guardianUserId', ellipsis: true },
          { title: '关系', dataIndex: 'relationship', width: 90 },
          {
            title: '状态',
            dataIndex: 'status',
            width: 90,
            render: (s: string) => SCHOOL_STATUS[s],
          },
          { title: '确认时间', dataIndex: 'boundAt', render: formatDateTime },
          {
            title: '操作',
            width: 100,
            render: (_, r) =>
              canWrite &&
              r.status !== 'REVOKED' && (
                <SchoolAction
                  label="解除绑定"
                  danger
                  action={(reason, header) =>
                    call(() =>
                      client.POST('/api/admin/v1/guardian-bindings/{id}/revoke', {
                        params: { path: { id: r.id }, header },
                        body: { reason },
                      }),
                    )
                  }
                />
              ),
          },
        ]}
      />
    </Space>
  );
}
