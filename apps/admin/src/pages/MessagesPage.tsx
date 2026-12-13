import { useLocation, useSearchParams, useNavigate, useParams } from 'react-router';
import { useState } from 'react';
import { PageContainer } from '@ant-design/pro-components';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  Button,
  Descriptions,
  Drawer,
  Input,
  Popconfirm,
  Select,
  Space,
  Table,
  Tag,
} from 'antd';
import type { Schemas } from '@xmarching/api-types';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { useReturnTable, useTableReturn } from '../useListReturn';
import { formatDateTime } from '../utils';
type Message = Schemas['AdminMessageDto'];
export function MessagesPage() {
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    err = useApiErrorHandler(),
    cache = useQueryClient();
  const { id: routeId } = useParams(),
    navigate = useNavigate();
  const [params] = useSearchParams();
  const location = useLocation();
  const preset = params.get('status') === 'PENDING' ? 'PENDING' : undefined;
  const suffix = preset ? '?status=PENDING' : '';
  const scope = 'messages:list' + suffix;
  const { page, filters, anchor, owner, setPage, setFilters, rememberRow } = useTableReturn<{
    status?: Message['status'];
  }>(scope, { status: preset });
  const { status } = filters;
  const id = routeId ?? null;
  const [reply, setReply] = useState('');
  const list = useQuery({
    queryKey: ['messages', status, page, locale, owner],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/messages', { params: { query: { page, pageSize: 20, status } } }),
      ),
  });
  const returnRef = useReturnTable(
    owner + scope + location.key,
    anchor,
    !!list.data && !list.isFetching && !id,
  );
  const detail = useQuery({
    queryKey: ['message', id, owner],
    queryFn: () =>
      call(() => client.GET('/api/admin/v1/messages/{id}', { params: { path: { id: id! } } })),
    enabled: !!id,
  });
  const save = useMutation({
    mutationFn: async (action: 'reply' | 'close') => {
      const params = { path: { id: id! } };
      return action === 'reply'
        ? call(() =>
            client.POST('/api/admin/v1/messages/{id}/reply', {
              params,
              body: { reply: reply.trim() },
            }),
          )
        : call(() => client.POST('/api/admin/v1/messages/{id}/close', { params }));
    },
    onSuccess: async (row) => {
      cache.setQueryData(['message', row.id, owner], row);
      setReply('');
      await cache.invalidateQueries({ queryKey: ['messages'] });
      await cache.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: async (e) => {
      err(e);
      await detail.refetch();
    },
  });
  const names = {
    PENDING: pick(['待回复', 'Pending']),
    REPLIED: pick(['已回复', 'Replied']),
    CLOSED: pick(['已关闭', 'Closed']),
  };
  const d = detail.data;
  return (
    <PageContainer className="event-desk" title={pick(['留言', 'Messages'])}>
      <Select
        allowClear
        placeholder={pick(['全部状态', 'All statuses'])}
        value={status}
        onChange={(status) => setFilters({ status })}
        options={Object.entries(names).map(([value, label]) => ({ value, label }))}
      />
      {list.isError && <Alert type="error" message={list.error.message} />}
      <Table<Message>
        ref={returnRef}
        rowKey="id"
        loading={list.isLoading}
        scroll={{ x: 570 }}
        dataSource={list.data?.items}
        pagination={{
          current: page,
          total: list.data?.total,
          pageSize: 20,
          showSizeChanger: false,
          onChange: setPage,
        }}
        columns={[
          {
            title: pick(['主题', 'Subject']),
            render: (_, m) => (
              <Button
                type="link"
                onClick={() => {
                  rememberRow(m.id);
                  navigate('/messages/' + encodeURIComponent(m.id) + suffix, {
                    state: { source: 'messages', owner },
                  });
                  setReply('');
                }}
              >
                {m.subject}
              </Button>
            ),
          },
          { title: pick(['状态', 'Status']), render: (_, m) => <Tag>{names[m.status]}</Tag> },
          {
            title: pick(['提交时间', 'Submitted at']),
            render: (_, m) => formatDateTime(m.createdAt),
          },
        ]}
      />
      <Drawer
        rootClassName="event-sheet"
        open={!!id}
        width="min(580px, 100vw)"
        title={d?.subject}
        onClose={() => {
          setReply('');
          const origin = location.state as { source?: string; owner?: string } | null;
          if (origin?.source === 'messages' && origin.owner === owner) navigate(-1);
          else navigate('/messages' + suffix, { replace: true });
        }}
      >
        {detail.isError && <Alert type="error" message={detail.error.message} />}
        {d && (
          <Space direction="vertical" size="middle" style={{ width: '100%' }}>
            <Descriptions
              column={1}
              items={[
                { label: pick(['状态', 'Status']), children: names[d.status] },
                {
                  label: pick(['联系人', 'Contact']),
                  children:
                    [d.contactName, d.contactPhone, d.contactEmail].filter(Boolean).join(' · ') ||
                    '—',
                },
                {
                  label: pick(['留言内容', 'Message']),
                  children: (
                    <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{d.content}</p>
                  ),
                },
                ...(d.reply ? [{ label: pick(['已有回复', 'Reply']), children: d.reply }] : []),
              ]}
            />
            {d.status !== 'CLOSED' && can('message:reply') && (
              <>
                <Input.TextArea
                  rows={5}
                  maxLength={2000}
                  aria-label={pick(['回复内容', 'Reply text'])}
                  value={reply}
                  onChange={(e) => setReply(e.target.value)}
                />
                <Space>
                  <Button
                    type="primary"
                    disabled={reply.trim().length < 2}
                    loading={save.isPending}
                    onClick={() => save.mutate('reply')}
                  >
                    {pick(['发送回复', 'Send reply'])}
                  </Button>
                  <Popconfirm
                    title={pick(['关闭这条留言？', 'Close this message?'])}
                    onConfirm={() => save.mutate('close')}
                  >
                    <Button disabled={save.isPending}>{pick(['关闭留言', 'Close message'])}</Button>
                  </Popconfirm>
                </Space>
              </>
            )}
          </Space>
        )}
      </Drawer>
    </PageContainer>
  );
}
