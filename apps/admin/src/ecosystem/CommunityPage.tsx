import { PageContainer } from '@ant-design/pro-components';
import { Alert, Card, Tabs, Typography } from 'antd';
import { Link } from 'react-router';
import { useI18n } from '../i18n';
import { ResourceTable } from '../management/Resources';
const permission = 'ecosystem_community:write';
export function CommunityPage() {
  const { pick } = useI18n();
  return (
    <PageContainer title={pick(['社区与问答', 'Community and questions'])}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '公开分区由策略中心控制。范围变更需新建分区；私密分区按当前成员关系授权。',
          'Public sections follow policy settings. Create a new space to change its audience; private access follows current membership.',
        ])}
      />
      <Typography.Paragraph>
        <Link to="/ecosystem/identity">
          {pick(['分配版主（默认空缺）', 'Assign moderators (vacant by default)'])}
        </Link>{' '}
        ·{' '}
        <Link to="/ecosystem/policies">
          {pick(['策略与贡献分值', 'Policies and contribution points'])}
        </Link>
      </Typography.Paragraph>
      <Tabs
        defaultActiveKey="spaces"
        items={[
          {
            key: 'sponsors',
            label: pick(['赞助署名', 'Sponsorship credits']),
            children: (
              <>
                <Alert
                  type="info"
                  showIcon
                  message={pick([
                    '仅配置署名，不授予赞助方内容或评选权限。年鉴对象填年份，其他对象填内容 ID；清空机构即可撤下。未成年人和匿名访客只显示名称。',
                    'Credits only, without editorial or judging rights. Use the year for yearbooks and content IDs otherwise. Clear the organization to withdraw. Minors and guests see the name only.',
                  ])}
                />
                <ResourceTable
                  resource={{
                    list: 'sponsorships',
                    detail: 'sponsorships/{id}',
                    write: 'ecosystem_operations:write',
                    idempotent: true,
                    columns: ['targetType', 'targetId', 'orgId', 'version'],
                    filters: [],
                    labels: {
                      targetType: ['内容类型', 'Content type'],
                      targetId: ['内容 ID / 年份', 'Content ID / year'],
                      orgId: ['赞助机构（可清空）', 'Sponsor organization (clear to remove)'],
                    },
                  }}
                />
              </>
            ),
          },
          {
            key: 'clinics',
            label: pick(['看片会', 'Video clinics']),
            children: (
              <ResourceTable
                resource={{
                  list: 'clinic-sessions',
                  detail: 'clinic-sessions/{id}',
                  write: permission,
                  idempotent: true,
                  columns: ['title', 'date', 'mode', 'liveSessionId', 'audience', 'status'],
                  filters: ['q', 'status'],
                  createPreset: () => ({
                    mode: 'ASYNC',
                    audience: 'EXPERTS_TEACHERS',
                    expertPersonIds: [],
                  }),
                  labels: {
                    date: ['点评日期', 'Review date'],
                    liveSessionId: ['关联直播（先在直播页排期）', 'Scheduled live room'],
                    mode: ['点评形式', 'Review mode'],
                    expertPersonIds: ['受邀专家档案 ID', 'Invited expert profile IDs'],
                    audience: ['活动可见范围', 'Session audience'],
                  },
                }}
              />
            ),
          },
          {
            key: 'clinic-submissions',
            label: pick(['看片会投稿', 'Clinic submissions']),
            children: (
              <ResourceTable
                resource={{
                  list: 'clinic-submissions',
                  detail: 'clinic-submissions/{id}',
                  columns: [
                    'sessionId',
                    'workId',
                    'questions',
                    'status',
                    'visibility',
                    'reviewCount',
                  ],
                  filters: ['sessionId', 'showId', 'status'],
                  labels: {
                    sessionId: ['看片会 ID', 'Clinic session ID'],
                    reviewCount: ['已通过的专家点评', 'Approved expert reviews'],
                    skillSummary: ['技能点评汇总', 'Reviews by skill'],
                    anchors: ['投稿时间点', 'Submitted time points'],
                    questions: ['投稿问题', 'Questions'],
                  },
                  actions: [
                    {
                      title: ['接收或拒绝投稿', 'Accept or decline'],
                      route: 'clinic-submissions/{id}/review',
                      method: 'post',
                      permission,
                      idempotent: true,
                      allowed: (r) => r.status === 'SUBMITTED',
                      prepare: (r) => ({ version: r.version }),
                      fields: ['status'],
                    },
                  ],
                }}
              />
            ),
          },
          {
            key: 'spaces',
            label: pick(['分区与成员', 'Spaces and members']),
            children: (
              <ResourceTable
                resource={{
                  list: 'spaces',
                  detail: 'spaces/{id}',
                  write: permission,
                  idempotent: true,
                  columns: ['name', 'kind', 'tier', 'status', 'moderatorCount'],
                  filters: ['q', 'status'],
                  labels: {
                    moderatorCount: ['已任命版主', 'Assigned moderators'],
                    sectionCode: ['声部代码', 'Section code'],
                  },
                  createPreset: () => ({
                    kind: 'PROJECT',
                    scopeType: 'PLATFORM',
                    scopeId: 'PLATFORM',
                    tier: 'INTERNAL',
                    sort: 0,
                  }),
                }}
                rowChildren={(s) => (
                  <Card title={pick(['成员设置', 'Member settings'])}>
                    <ResourceTable
                      keys={{ id: String(s.id) }}
                      resource={{
                        list: 'spaces/{id}/members',
                        columns: ['displayName', 'userId', 'role', 'status', 'mutedUntil'],
                        write: permission,
                        idempotent: true,
                        createPreset: () => ({ role: 'MEMBER' }),
                        filters: [],
                        actions: [
                          {
                            title: ['调整成员', 'Update member'],
                            route: 'spaces/{id}/members/{memberId}',
                            method: 'patch',
                            permission,
                            keys: (r) => ({ memberId: String(r.id) }),
                            prepare: (r) => ({ version: r.version }),
                            fields: ['role', 'status', 'mutedUntil'],
                          },
                        ],
                      }}
                    />
                  </Card>
                )}
              />
            ),
          },
          {
            key: 'posts',
            label: pick(['内容', 'Posts']),
            children: (
              <ResourceTable
                resource={{
                  list: 'community-posts',
                  detail: 'community-posts/{id}',
                  columns: ['title', 'type', 'status', 'usefulCount', 'answerCount'],
                  filters: ['q', 'spaceId', 'type', 'status'],
                }}
              />
            ),
          },
          {
            key: 'trust',
            label: pick(['信任等级', 'Trust levels']),
            children: (
              <ResourceTable
                resource={{
                  list: 'trust-levels',
                  detail: 'trust-levels/{id}',
                  columns: ['userId', 'level', 'points', 'overrideLevel', 'computedAt'],
                  filters: ['q'],
                  actions: [
                    {
                      title: ['指定或恢复自动等级', 'Override or restore automatic level'],
                      route: 'trust-levels/{id}',
                      method: 'patch',
                      permission,
                      idempotent: true,
                      prepare: (r) => ({ version: r.version }),
                      fields: ['overrideLevel', 'reason'],
                    },
                  ],
                }}
              />
            ),
          },
          {
            key: 'digests',
            label: pick(['每周摘要', 'Weekly digests']),
            children: (
              <ResourceTable
                resource={{
                  list: 'community-digests',
                  detail: 'community-digests/{id}',
                  columns: ['userId', 'week', 'status', 'sentAt', 'provider'],
                  filters: ['status'],
                  actions: [
                    {
                      title: ['审核摘要', 'Review digest'],
                      route: 'community-digests/{id}/review',
                      method: 'post',
                      permission,
                      idempotent: true,
                      allowed: (r) => r.status === 'DRAFT',
                      prepare: (r) => ({ version: r.version }),
                      fields: ['decision', 'reason'],
                    },
                  ],
                }}
              />
            ),
          },
        ]}
      />
    </PageContainer>
  );
}
