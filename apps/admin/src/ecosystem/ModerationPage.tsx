import { PageContainer } from '@ant-design/pro-components';
import { useQuery } from '@tanstack/react-query';
import { Alert, Card, Descriptions, Tabs } from 'antd';
import { useI18n } from '../i18n';
import { ResourceTable, describe } from '../management/Resources';
import { request, type Row } from '../management/model';
const permission = 'ecosystem_moderation:write';
export function ModerationPage() {
  const { pick, locale } = useI18n();
  const stats = useQuery({
    queryKey: ['desk', 'governance-stats'],
    queryFn: () => request<Row>('get', 'governance-stats'),
  });
  return (
    <PageContainer title={pick(['审核与治理', 'Moderation and governance'])}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '先核对原文、机器意见和历史处罚，再作决定；申诉通过会恢复内容并撤销关联处罚。',
          'Review the original, machine verdict and sanction history before deciding. Successful appeals restore content and revoke related sanctions.',
        ])}
      />
      <Tabs
        items={[
          {
            key: 'cases',
            label: pick(['审核队列', 'Review queue']),
            children: (
              <ResourceTable
                resource={{
                  list: 'moderation/cases',
                  labels: { images: ['内容图片', 'Content images'] },
                  detail: 'moderation/cases/{id}',
                  columns: ['targetType', 'trigger', 'status', 'machineVerdict', 'slaDueAt'],
                  filters: ['status', 'targetType'],
                  actions: [
                    {
                      title: ['审核决定', 'Decide'],
                      route: 'moderation/cases/{id}/decide',
                      method: 'post',
                      permission,
                      idempotent: true,
                      allowed: (r) => r.status === 'OPEN',
                      prepare: (r) => ({ version: r.version }),
                      fields: ['decision', 'reason', 'until'],
                    },
                  ],
                }}
              />
            ),
          },
          {
            key: 'reports',
            label: pick(['举报', 'Reports']),
            children: (
              <ResourceTable
                resource={{
                  list: 'reports',
                  detail: 'reports/{id}',
                  columns: ['targetType', 'reason', 'valid', 'caseId'],
                  filters: ['targetType', 'targetId'],
                }}
              />
            ),
          },
          {
            key: 'appeals',
            label: pick(['申诉', 'Appeals']),
            children: (
              <ResourceTable
                resource={{
                  list: 'appeals',
                  detail: 'appeals/{id}',
                  columns: ['userId', 'caseId', 'status', 'createdAt'],
                  filters: ['status'],
                  actions: [
                    {
                      title: ['复核申诉', 'Review appeal'],
                      route: 'appeals/{id}/review',
                      method: 'post',
                      permission,
                      idempotent: true,
                      allowed: (r) => r.status === 'PENDING',
                      prepare: (r) => ({ version: r.version }),
                      fields: ['decision', 'reason'],
                    },
                  ],
                }}
              />
            ),
          },
          {
            key: 'sanctions',
            label: pick(['处罚', 'Sanctions']),
            children: (
              <ResourceTable
                resource={{
                  list: 'sanctions',
                  detail: 'sanctions/{id}',
                  columns: ['userId', 'level', 'scopeType', 'until', 'active'],
                  filters: ['status'],
                  actions: [
                    {
                      title: ['撤销处罚', 'Revoke sanction'],
                      route: 'sanctions/{id}/revoke',
                      method: 'post',
                      permission,
                      idempotent: true,
                      allowed: (r) => r.active === true,
                      fields: ['reason'],
                    },
                  ],
                }}
              />
            ),
          },
          {
            key: 'keywords',
            label: pick(['关键词', 'Keywords']),
            children: (
              <ResourceTable
                resource={{
                  list: 'moderation/keywords',
                  detail: 'moderation/keywords/{id}',
                  columns: ['term', 'action', 'enabled'],
                  filters: ['q'],
                  write: permission,
                  idempotent: true,
                  createPreset: () => ({ enabled: true, action: 'REVIEW' }),
                }}
              />
            ),
          },
          {
            key: 'stats',
            label: pick(['本季度治理', 'This quarter']),
            children: (
              <Card loading={stats.isPending}>
                {stats.isError ? (
                  <Alert type="error" message={stats.error.message} />
                ) : (
                  stats.data && <Descriptions column={1} items={describe(stats.data, locale)} />
                )}
              </Card>
            ),
          },
        ]}
      />
    </PageContainer>
  );
}
