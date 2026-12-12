import { useQuery } from '@tanstack/react-query';
import { Alert, Button, Space, Table } from 'antd';
import { useI18n } from '../i18n';
import { request } from '../management/model';

type Impact = {
  eventVersion: number;
  timezone: string;
  duties: {
    duty: string;
    title: string;
    taskId: string | null;
    status: string;
    assigneeName: string | null;
    assigneeActive: boolean;
    currentDueAt: string | null;
    expectedDueAt: string;
    deadlineChanged: boolean;
  }[];
};

export function EventDutyImpact({ id, revision }: { id: string; revision: number }) {
  const { pick, locale } = useI18n();
  const query = useQuery({
    queryKey: ['event-duty-impact', id, revision],
    queryFn: () => request<Impact>('get', 'events/{id}/operations/impact', { keys: { id } }),
  });
  const when = (value: string | null) =>
    value
      ? new Intl.DateTimeFormat(locale, {
          dateStyle: 'short',
          timeStyle: 'short',
          timeZone: query.data?.timezone ?? 'Asia/Shanghai',
        }).format(new Date(value))
      : '—';
  return (
    <Space direction="vertical" style={{ width: '100%' }}>
      <Space wrap>
        <strong>{pick(['值守清单影响预览', 'Duty impact preview'])}</strong>
        {query.data && (
          <span>
            {pick(['赛事版本', 'Event version'])} {query.data.eventVersion} · {query.data.timezone}
          </span>
        )}
        <Button onClick={() => void query.refetch()} loading={query.isFetching}>
          {pick(['刷新预览', 'Refresh preview'])}
        </Button>
      </Space>
      <p>
        {pick([
          '对照当前赛期核对负责人和截止时间。生成清单只补缺项，不改写已有截止、分派或完成状态；队伍确认仍按原赛程回执处理。',
          'Compare owners and deadlines with the current event dates. Preparation adds missing tasks and preserves existing deadlines, assignments and completion. Team acknowledgements remain separate.',
        ])}
      </p>
      {query.isError && <Alert type="error" message={query.error.message} />}
      <Table
        size="small"
        rowKey="duty"
        pagination={false}
        scroll={{ x: 650 }}
        loading={query.isFetching}
        dataSource={query.data?.duties}
        columns={[
          {
            title: pick(['岗位', 'Duty']),
            render: (_, row) =>
              pick([
                row.title,
                (
                  {
                    broadcast: 'Broadcast',
                    registration: 'Registration and on-site support',
                    moderation: 'Moderation',
                    results: 'Results and inquiries',
                    content: 'Content package',
                  } as Record<string, string>
                )[row.duty] ?? row.duty,
              ]),
          },
          {
            title: pick(['负责人', 'Owner']),
            render: (_, row) =>
              !row.assigneeName
                ? pick(['未分派', 'Unassigned'])
                : row.assigneeName +
                  (row.assigneeActive ? '' : pick(['（不可用）', ' (unavailable)'])),
          },
          {
            title: pick(['状态', 'Status']),
            render: (_, row) => (row.taskId ? row.status : pick(['尚未生成', 'Not created'])),
          },
          {
            title: pick(['现有截止', 'Current deadline']),
            render: (_, row) => when(row.currentDueAt),
          },
          {
            title: pick(['按当前赛期应为', 'Based on current dates']),
            render: (_, row) => (
              <span style={row.deadlineChanged ? { color: '#b45309' } : undefined}>
                {when(row.expectedDueAt)}
                {row.deadlineChanged ? pick([' · 需核对', ' · Check required']) : ''}
              </span>
            ),
          },
        ]}
      />
    </Space>
  );
}
