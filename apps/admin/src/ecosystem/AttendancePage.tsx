import { PageContainer } from '@ant-design/pro-components';
import { Alert, Card, DatePicker, Descriptions, Space, Table, Tabs } from 'antd';
import { useState } from 'react';
import dayjs from 'dayjs';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../i18n';
import { useAuth } from '../auth';
import { ReferenceSelect } from '../management/Fields';
import { ResourceTable } from '../management/Resources';
import { label, request, rowsOf, type Row } from '../management/model';
const permission = 'ecosystem_learning:write';
function AttendanceSummary() {
  const { pick, locale } = useI18n(),
    { can } = useAuth();
  const [teamId, setTeamId] = useState(''),
    [date, setDate] = useState(dayjs().format('YYYY-MM-DD'));
  const summary = useQuery({
    queryKey: ['desk', 'attendance', teamId, date],
    enabled: !!teamId,
    queryFn: () =>
      request<Row>('get', 'teams/{id}/attendance', { keys: { id: teamId }, query: { date } }),
  });
  return (
    <Space direction="vertical" size="middle" style={{ width: '100%' }}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '按北京时间统计本周已到的训练日。已批准请假从应出勤中扣除；请假日已打卡的，仍计为出勤。',
          'Attendance covers elapsed training days in Beijing time. Approved leave is excluded unless the learner checked in.',
        ])}
      />
      <Space wrap>
        {can('team:read') && (
          <div style={{ width: 280, maxWidth: '100%' }}>
            <ReferenceSelect
              resource="teams"
              labelText={pick(['选择乐团', 'Choose a team'])}
              value={teamId || undefined}
              onChange={(v) => setTeamId(String(v ?? ''))}
            />
          </div>
        )}
        <DatePicker
          aria-label={pick(['选择统计周', 'Choose a week'])}
          allowClear={false}
          value={dayjs(date)}
          onChange={(d) => {
            if (d) setDate(d.format('YYYY-MM-DD'));
          }}
        />
      </Space>
      {!can('team:read') && (
        <Alert
          type="warning"
          message={pick([
            '查看乐团选择器需要乐团读取权限。',
            'Team read permission is required to choose a team.',
          ])}
        />
      )}
      {summary.isError && <Alert type="error" message={summary.error.message} />}
      {summary.data && (
        <Card loading={summary.isLoading}>
          <Descriptions
            items={[
              'weekStart',
              'weekEnd',
              'expected',
              'leaveCount',
              'required',
              'checkedIn',
              'attendanceRate',
            ].map((key) => ({
              key,
              label: label(key, locale),
              children: String(summary.data?.[key] ?? '—') + (key === 'attendanceRate' ? '%' : ''),
            }))}
          />
          <Table<Row>
            rowKey="userId"
            pagination={{ pageSize: 20 }}
            dataSource={rowsOf(summary.data.members)}
            columns={[
              'nickname',
              'sectionCode',
              'expected',
              'leaveCount',
              'required',
              'checkedIn',
              'attendanceRate',
            ].map((key) => ({
              key,
              dataIndex: key,
              title: label(key, locale),
              render: (v: unknown) =>
                v == null ? '—' : String(v) + (key === 'attendanceRate' ? '%' : ''),
            }))}
          />
        </Card>
      )}
    </Space>
  );
}
export function AttendancePage() {
  const { pick } = useI18n();
  return (
    <PageContainer title={pick(['打卡与出勤', 'Check-ins and attendance'])}>
      <Tabs
        items={[
          {
            key: 'attendance',
            label: pick(['周出勤', 'Weekly attendance']),
            children: <AttendanceSummary />,
          },
          {
            key: 'leave',
            label: pick(['请假审核', 'Leave requests']),
            children: (
              <ResourceTable
                resource={{
                  list: 'leave-requests',
                  detail: 'leave-requests/{id}',
                  columns: ['teamName', 'userName', 'from', 'to', 'status'],
                  labels: { userName: ['申请人', 'Applicant'], to: ['结束日期', 'End date'] },
                  filters: ['status'],
                  actions: (['APPROVE', 'REJECT'] as const).map((decision) => ({
                    title: decision === 'APPROVE' ? ['批准', 'Approve'] : ['拒绝', 'Reject'],
                    route: 'leave-requests/{id}/review',
                    method: 'post',
                    permission,
                    idempotent: true,
                    fields: ['reason'],
                    prepare: (row) => ({ version: row.version, decision }),
                    allowed: (row) => row.status === 'PENDING',
                  })),
                }}
              />
            ),
          },
          {
            key: 'stamps',
            label: pick(['印章规则', 'Stamp rules']),
            children: (
              <ResourceTable
                resource={{
                  list: 'stamp-definitions',
                  detail: 'stamp-definitions/{id}',
                  columns: ['code', 'name', 'checkInDays', 'enabled'],
                  write: permission,
                  idempotent: true,
                  filters: [],
                  createPreset: () => ({ checkInDays: 1, enabled: true }),
                }}
              />
            ),
          },
        ]}
      />
    </PageContainer>
  );
}
