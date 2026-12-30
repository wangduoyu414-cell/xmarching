import { useState } from 'react';
import { Alert, Button, Card, List, Pagination, Popconfirm, Space, Tag } from 'antd';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { Schemas } from '@xmarching/api-types';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { eventTime } from './EventFields';
import { scheduleRecipients } from './scheduleRecipients';

export function ScheduleReceipts({ event }: { event: Schemas['AdminEventDto'] }) {
  const { pick, locale } = useI18n();
  const { can } = useAuth();
  const cache = useQueryClient();
  const [page, setPage] = useState(1);
  const pageSize = 5;
  const key = ['event-program', event.id, 'schedule-changes'];
  const changes = useQuery({
    queryKey: [...key, page, locale],
    queryFn: () =>
      call(() =>
        client.GET('/api/admin/v1/events/{eventId}/schedule-changes', {
          params: { path: { eventId: event.id }, query: { page, pageSize } },
        }),
      ),
  });
  const notify = useMutation({
    mutationFn: (id: string) =>
      call(() =>
        client.POST('/api/admin/v1/events/{eventId}/schedule-changes/{id}/notify', {
          params: { path: { eventId: event.id, id } },
        }),
      ),
    onSuccess: () => cache.invalidateQueries({ queryKey: key }),
  });
  return (
    <Card
      title={pick(['日程变更与确认', 'Schedule acknowledgements'])}
      extra={
        <Button loading={changes.isFetching} onClick={() => void changes.refetch()}>
          {pick(['刷新', 'Refresh'])}
        </Button>
      }
    >
      <p>
        {pick([
          '报名账号逐项确认。站内信已读、审核和缴费单独记录。仅列出当前仍受影响的有效报名。',
          'Acknowledgements are separate from inbox reads, approval and payment. Only active registrations still affected are shown.',
        ])}
      </p>
      {changes.error && <Alert type="error" message={changes.error.message} />}
      {notify.error && <Alert type="error" message={notify.error.message} />}
      {notify.data && (
        <Alert
          type={notify.data.sent ? 'success' : 'warning'}
          message={
            notify.data.sent
              ? pick([
                  `已发送 ${notify.data.sent} 条站内信。`,
                  `Sent ${notify.data.sent} inbox messages.`,
                ])
              : pick([
                  '未发送。请刷新并检查接收账号、站内信渠道和模板。',
                  'Nothing sent. Refresh and check the recipients, inbox channel and template.',
                ])
          }
        />
      )}
      <List
        loading={changes.isLoading}
        dataSource={changes.data?.items}
        renderItem={(change) => {
          const { pending, acknowledged, readOnly, batchSize } = scheduleRecipients(
            change.recipients,
            event.status,
          );
          const format = (value: string) => eventTime(value, change.timezone).replace('T', ' ');
          const slot = (s: Schemas['ScheduleSnapshotDto']) => (
            <span>
              {s.title} · {format(s.startAt)}
              {s.endAt && ` – ${format(s.endAt)}`}
              {s.description && ` · ${s.description}`}
            </span>
          );
          return (
            <List.Item>
              <Space direction="vertical" style={{ width: '100%', overflowWrap: 'anywhere' }}>
                <strong>
                  {format(change.createdAt)} · {change.timezone}
                </strong>
                {change.before && (
                  <div>
                    {pick(['原安排', 'Before'])} · {slot(change.before)}
                  </div>
                )}
                <div>
                  {pick(['新安排', 'After'])} ·{' '}
                  {change.after ? slot(change.after) : pick(['已移除', 'Removed'])}
                </div>
                <Space wrap>
                  {pending.length > 0 && (
                    <Tag color="orange">
                      {pick(['待确认', 'Pending'])} {pending.length} /{' '}
                      {pending.length + acknowledged.length}
                    </Tag>
                  )}
                  {readOnly.length > 0 && (
                    <Tag>
                      {pick(['只读', 'Read only'])} {readOnly.length}
                    </Tag>
                  )}
                  {can('event:publish') && batchSize > 0 && (
                    <Popconfirm
                      title={pick([
                        '向尚未收到通知且未确认的报名账号发送站内信？每次最多 50 条。',
                        'Message pending registrations that have not been notified? Up to 50 per batch.',
                      ])}
                      onConfirm={() => notify.mutate(change.id)}
                    >
                      <Button
                        disabled={notify.isPending || changes.isFetching || changes.isError}
                        loading={notify.isPending && notify.variables === change.id}
                      >
                        {pick(['发送站内信', 'Send inbox message'])} ({batchSize})
                      </Button>
                    </Popconfirm>
                  )}
                </Space>
                {pending.map((r) => (
                  <div key={r.no}>
                    {r.teamName} · {r.no} ·{' '}
                    {r.notifiedAt
                      ? pick(['站内信已发送', 'Inbox message sent'])
                      : pick(['未通知', 'Not notified'])}
                  </div>
                ))}
                {readOnly.length > 0 && (
                  <details>
                    <summary className="xm-disclosure">
                      {pick(['当前无法确认或发送通知', 'Acknowledgements and notices unavailable'])}
                    </summary>
                    {readOnly.map((r) => (
                      <div key={r.no}>
                        {r.teamName} · {r.no}
                      </div>
                    ))}
                  </details>
                )}
                {acknowledged.length > 0 && (
                  <details>
                    <summary className="xm-disclosure">
                      {pick(['已确认', 'Acknowledged'])} ({acknowledged.length})
                    </summary>
                    {acknowledged.map((r) => (
                      <div key={r.no}>
                        {r.teamName} · {r.no} · {format(r.acknowledgedAt!)}
                      </div>
                    ))}
                  </details>
                )}
              </Space>
            </List.Item>
          );
        }}
      />
      <Pagination
        hideOnSinglePage
        current={page}
        pageSize={pageSize}
        total={changes.data?.total}
        showSizeChanger={false}
        onChange={setPage}
      />
    </Card>
  );
}
