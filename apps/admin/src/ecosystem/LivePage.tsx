import { PageContainer } from '@ant-design/pro-components';
import { Alert, Tabs } from 'antd';
import { ResourceTable, type Action } from '../management/Resources';
import { useI18n } from '../i18n';
const permission = 'ecosystem_live:write';
export function LivePage() {
  const { pick } = useI18n();
  const transition = (action: string, title: [string, string], status: string): Action => ({
    title,
    route: `live-sessions/{id}/${action}`,
    method: 'post',
    permission,
    idempotent: true,
    fields: [],
    prepare: (row) => ({ version: row.version }),
    allowed: (row) => {
      if (action === 'cancel' && row.status === 'MISSED') return true;
      if (row.status !== status) return false;
      if (action !== 'start') return true;
      const now = Date.now();
      return Date.parse(String(row.startAt)) <= now && now < Date.parse(String(row.endAt));
    },
  });
  return (
    <PageContainer title={pick(['直播排期与出勤', 'Live sessions and attendance'])}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '排期按观看范围开放；出勤签到与弹幕审核在此管理。',
          'Schedule by audience; manage attendance and comment moderation here.',
        ])}
      />
      <ResourceTable
        resource={{
          list: 'live-sessions',
          detail: 'live-sessions/{id}',
          write: permission,
          idempotent: true,
          columns: [
            'title',
            'startAt',
            'endAt',
            'status',
            'hostUserId',
            'recording',
            'replayLessonId',
          ],
          labels: { recording: ['录制与转存', 'Recording and transfer'] },
          filters: ['q', 'status'],
          createPreset: () => ({
            audienceScope: { scopeType: 'PLATFORM', scopeId: 'PLATFORM' },
            assistantIds: [],
            quizzes: [],
            allowBulletComments: true,
            inviteOnlyMic: true,
            replayDownload: false,
          }),
          actions: [
            transition('start', ['开播', 'Start'], 'SCHEDULED'),
            transition('end', ['结束直播', 'End'], 'LIVE'),
            transition('cancel', ['取消排期', 'Cancel'], 'SCHEDULED'),
          ],
        }}
        rowChildren={(row) => (
          <Tabs
            items={[
              {
                key: 'attendance',
                label: pick(['出勤与测验', 'Attendance and quizzes']),
                children: (
                  <ResourceTable
                    keys={{ id: String(row.id) }}
                    resource={{
                      list: 'live-sessions/{id}/attendance',
                      labels: {
                        checkedIn: ['已签到', 'Checked in'],
                        joinedAt: ['入场时间', 'Joined at'],
                      },
                      columns: [
                        'userId',
                        'joinedAt',
                        'presentSeconds',
                        'checkedIn',
                        'followAlongCompletion',
                        'quizResults',
                        'micStatus',
                      ],
                      actions: ['INVITE', 'STOP', 'REMOVE', 'RESTORE'].map((action) => ({
                        title: {
                          INVITE: ['邀请上麦', 'Invite to speak'],
                          STOP: ['关闭麦克风', 'Stop microphone'],
                          REMOVE: ['移出直播', 'Remove from session'],
                          RESTORE: ['允许重进', 'Allow re-entry'],
                        }[action] as [string, string],
                        route: 'live-sessions/{id}/mic',
                        method: 'post',
                        permission,
                        idempotent: true,
                        fields: [],
                        prepare: (a) => ({ action, userId: a.userId }),
                        allowed: (a) =>
                          row.status === 'LIVE' &&
                          (action === 'RESTORE'
                            ? a.micStatus === 'REMOVED'
                            : a.micStatus !== 'REMOVED') &&
                          (action !== 'REMOVE' ||
                            ![
                              row.hostUserId,
                              ...(Array.isArray(row.assistantIds) ? row.assistantIds : []),
                            ].includes(a.userId)),
                      })),
                    }}
                  />
                ),
              },
              {
                key: 'messages',
                label: pick(['弹幕审核', 'Comment moderation']),
                children: (
                  <ResourceTable
                    keys={{ id: String(row.id) }}
                    resource={{
                      list: 'live-sessions/{id}/messages',
                      columns: ['userId', 'text', 'status', 'createdAt'],
                      filters: ['status'],
                      actions: ['APPROVED', 'REJECTED'].map((status) => ({
                        title: status === 'APPROVED' ? ['通过', 'Approve'] : ['隐藏', 'Hide'],
                        route: 'live-sessions/{id}/messages/{messageId}',
                        method: 'patch',
                        permission,
                        idempotent: true,
                        fields: [],
                        keys: (m) => ({ messageId: String(m.id) }),
                        prepare: (m) => ({ version: m.version, status }),
                        allowed: (m) =>
                          m.status !== status && !(status === 'APPROVED' && m.status === 'BLOCKED'),
                      })),
                    }}
                  />
                ),
              },
            ]}
          />
        )}
      />
    </PageContainer>
  );
}
