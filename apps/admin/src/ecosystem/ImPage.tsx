import { PageContainer } from '@ant-design/pro-components';
import { Alert, Tabs } from 'antd';
import { Link } from 'react-router';
import { ResourceTable, type Action } from '../management/Resources';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
const permission = 'ecosystem_im:write';
export function ImPage() {
  const { pick } = useI18n(),
    { can } = useAuth();
  const state = (status: string, title: [string, string], from: string[]): Action => ({
    title,
    route: 'im-channels/{id}',
    method: 'patch',
    permission,
    idempotent: true,
    fields: [],
    prepare: (row) => ({ version: row.version, status }),
    allowed: (row) => from.includes(String(row.status)),
  });
  return (
    <PageContainer title={pick(['频道与聊天', 'Channels and chat'])}>
      <Alert
        showIcon
        type="info"
        message={pick([
          '频道沿用当前成员关系。保密频道到期关闭；普通私聊内容不向后台展示。',
          'Channels follow current membership and confidential access expires. Ordinary private conversations are not shown here.',
        ])}
      />
      {can('ecosystem_community:read') && (
        <p>
          <Link to="/ecosystem/community">
            {pick(['管理分区及成员', 'Manage spaces and members'])}
          </Link>
        </p>
      )}
      <Tabs
        items={[
          {
            key: 'channels',
            label: pick(['频道映射与申请', 'Channels and requests']),
            children: (
              <ResourceTable
                resource={{
                  list: 'im-channels',
                  detail: 'im-channels/{id}',
                  write: permission,
                  idempotent: true,
                  columns: ['name', 'kind', 'tier', 'status', 'expiresAt'],
                  filters: ['q', 'status'],
                  actions: [
                    state('ACTIVE', ['批准建群', 'Approve group'], ['PENDING']),
                    state('REJECTED', ['拒绝申请', 'Reject request'], ['PENDING']),
                    state('ARCHIVED', ['关闭频道', 'Archive channel'], ['ACTIVE']),
                  ],
                }}
              />
            ),
          },
          ...(can('ecosystem_moderation:read')
            ? [
                {
                  key: 'moderation',
                  label: pick(['待审、拦截与投递待核对', 'Flagged and uncertain messages']),
                  children: (
                    <ResourceTable
                      resource={{
                        list: 'im-moderation',
                        columns: ['displayName', 'kind', 'text', 'status', 'reason', 'createdAt'],
                        filters: ['status'],
                        actions: ['APPROVE', 'REJECT'].map((decision) => ({
                          title: decision === 'APPROVE' ? ['通过', 'Approve'] : ['拒绝', 'Reject'],
                          route: 'im-moderation/{id}',
                          method: 'patch',
                          permission: 'ecosystem_moderation:write',
                          idempotent: true,
                          fields: [],
                          prepare: (r) => ({ version: r.version, decision }),
                          allowed: (r) => r.status === 'PENDING_REVIEW',
                        })),
                      }}
                    />
                  ),
                },
              ]
            : []),
          {
            key: 'access',
            label: pick(['保密访问记录', 'Confidential access log']),
            children: (
              <ResourceTable
                resource={{
                  list: 'im-access-logs',
                  columns: ['userId', 'channelId', 'messageId', 'action', 'createdAt'],
                  filters: ['channelId'],
                }}
              />
            ),
          },
        ]}
      />
    </PageContainer>
  );
}
