import { PageContainer } from '@ant-design/pro-components';
import { Alert, Card, Tabs } from 'antd';
import { useI18n } from '../i18n';
import { CloudBandPanel } from './CloudBandPanel';
import { ResourceTable } from '../management/Resources';
const permission = 'ecosystem_learning:write';
export function CampsPage() {
  const { pick } = useI18n();
  return (
    <PageContainer title={pick(['学习营与挑战', 'Camps and challenges'])}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '新建内容为草稿，编辑为开放后才可报名或打卡。满员自动停止报名；结营后可将学员标记为已完成。',
          'New entries start as drafts. Open them to allow enrollment or check-ins. Enrollment stops at capacity; mark learners complete after the term ends.',
        ])}
      />
      <Tabs
        items={[
          {
            key: 'camps',
            label: pick(['学习营', 'Camps']),
            children: (
              <ResourceTable
                resource={{
                  list: 'camps',
                  detail: 'camps/{id}',
                  write: permission,
                  idempotent: true,
                  columns: [
                    'title',
                    'sectionCode',
                    'level',
                    'term',
                    'headTeacherName',
                    'enrolledCount',
                    'capacity',
                    'status',
                  ],
                  filters: ['sectionCode', 'level', 'status'],
                  labels: { term: ['期次', 'Term'] },
                }}
                rowChildren={(c) => (
                  <Card title={pick(['营内名单', 'Camp roster'])}>
                    <ResourceTable
                      keys={{ id: String(c.id) }}
                      resource={{
                        list: 'camps/{id}/enrollments',
                        columns: ['userName', 'status', 'joinedAt'],
                        actions: [
                          {
                            title: ['调整报名状态', 'Update enrollment'],
                            route: 'camp-enrollments/{id}',
                            method: 'patch',
                            permission,
                            idempotent: true,
                            keys: (r) => ({ id: String(r.id) }),
                            allowed: (r) => r.status === 'ENROLLED',
                            prepare: (r) => ({ version: r.version }),
                            fields: ['status'],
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
            key: 'challenges',
            label: pick(['挑战', 'Challenges']),
            children: (
              <ResourceTable
                resource={{
                  list: 'challenges',
                  detail: 'challenges/{id}',
                  write: permission,
                  idempotent: true,
                  columns: ['title', 'kind', 'bpm', 'scopeType', 'startAt', 'endAt', 'status'],
                  filters: ['kind', 'status'],
                  createPreset: () => ({
                    scopeType: 'PLATFORM',
                    scopeId: 'PLATFORM',
                    kind: 'FESTIVAL',
                  }),
                  labels: {
                    kind: ['挑战类型', 'Challenge type'],
                    scopeId: ['范围编号（平台填 PLATFORM）', 'Scope ID (PLATFORM for platform)'],
                    rules: ['挑战规则', 'Challenge rules'],
                    bpm: [
                      '合奏速度（每分钟 40–240 拍，默认 80）',
                      'Tempo (40–240 BPM, default 80)',
                    ],
                  },
                }}
                rowChildren={(c) =>
                  c.kind === 'CLOUD_BAND' && <CloudBandPanel challengeId={String(c.id)} />
                }
              />
            ),
          },
        ]}
      />
    </PageContainer>
  );
}
