import { PageContainer } from '@ant-design/pro-components';
import { Alert, Space, Tabs } from 'antd';
import { ResourceTable } from '../management/Resources';
import { useI18n } from '../i18n';
const write = 'ecosystem_knowledge:write';
export function ElectionsPage() {
  const { pick } = useI18n();
  return (
    <PageContainer title={pick(['年度评选', 'Annual elections'])}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Alert
          type="info"
          showIcon
          message={pick([
            '提名与评议均免费。先配置奖项、截止时间与有效专家委员会；启动后规则固定。获奖须同时具备委员会与同行评议，运营确认利益关系与公开评语后发布。',
            'Participation is free. Set categories, deadlines and a certified committee before opening. Winners require committee and peer reviews, followed by editorial approval.',
          ])}
        />
        <Tabs
          items={[
            {
              key: 'elections',
              label: pick(['评选安排', 'Elections']),
              children: (
                <ResourceTable
                  resource={{
                    list: 'elections',
                    detail: 'elections/{id}',
                    write,
                    idempotent: true,
                    columns: ['title', 'year', 'status', 'nominationClosesAt', 'reviewClosesAt'],
                    filters: ['q', 'status'],
                    labels: {
                      committeePersonIds: ['委员会专家档案', 'Committee experts'],
                      categories: ['奖项', 'Categories'],
                      minCommittee: ['最少委员会评议数', 'Minimum committee reviews'],
                      minPeers: ['最少同行评议数', 'Minimum peer reviews'],
                      rules: ['公开规则', 'Public rules'],
                      nominationClosesAt: ['提名截止', 'Nomination deadline'],
                      reviewClosesAt: ['评议截止', 'Review deadline'],
                    },
                    actions: [
                      {
                        title: ['推进阶段/撤下', 'Advance or withdraw'],
                        route: 'elections/{id}/status',
                        method: 'post',
                        permission: write,
                        idempotent: true,
                        fields: ['status'],
                        allowed: (r) => r.status !== 'OFFLINE',
                      },
                    ],
                  }}
                />
              ),
            },
            {
              key: 'nominations',
              label: pick(['提名与评议', 'Nominations and reviews']),
              children: (
                <ResourceTable
                  resource={{
                    list: 'election-nominations',
                    columns: [
                      'category',
                      'targetName',
                      'status',
                      'reason',
                      'citation',
                      'electionId',
                    ],
                    filters: ['targetId', 'status'],
                    labels: {
                      targetId: ['评选编号筛选', 'Filter by election ID'],
                      citation: ['公开评语/审核意见', 'Public citation / editorial decision'],
                    },
                    actions: [
                      {
                        title: ['审定提名/获奖', 'Decide nomination / award'],
                        route: 'election-nominations/{id}/decide',
                        method: 'post',
                        permission: write,
                        idempotent: true,
                        fields: ['status', 'citation'],
                      },
                      {
                        title: ['查看评议', 'Read reviews'],
                        route: 'election-nominations/{id}/reviews',
                        method: 'get',
                        permission: 'ecosystem_knowledge:read',
                        result: true,
                      },
                    ],
                  }}
                />
              ),
            },
          ]}
        />
      </Space>
    </PageContainer>
  );
}
