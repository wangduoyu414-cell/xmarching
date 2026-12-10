import { PageContainer } from '@ant-design/pro-components';
import { Alert, Space } from 'antd';
import { ResourceTable } from '../management/Resources';
import { useI18n } from '../i18n';
const permission = 'ecosystem_operations:write';
export function IndustryReportsPage() {
  const { pick } = useI18n();
  return (
    <PageContainer title={pick(['行业报告', 'Industry reports'])}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Alert
          showIcon
          type="info"
          message={pick([
            '保存时重新汇总平台已登记样本，并退回草稿，须审定后发布。分类默认至少 5 个独立乐团或买方；没有个人明细。历史年度采用当前仍可见的档案，不等同当年完整行业总量。',
            'Saving recalculates registered platform data and returns the report to draft for approval. Categories need at least five distinct teams or buyers. Historical years use records still available today, not a complete industry census.',
          ])}
        />
        <ResourceTable
          resource={{
            list: 'industry-reports',
            detail: 'industry-reports/{id}',
            write: permission,
            idempotent: true,
            columns: ['year', 'title', 'status', 'publicTeams', 'shows', 'generatedAt'],
            filters: ['q', 'status'],
            labels: {
              minGroupSize: ['最小独立主体数', 'Minimum distinct participants'],
              summary: ['运营解读', 'Editorial summary'],
              publicTeams: ['公开乐团数', 'Public teams'],
              shows: ['年度公开节目', 'Public season shows'],
              gear: ['现用装备分类', 'Equipment categories'],
              requests: ['年度需求分类', 'Request categories'],
              methodology: ['统计口径', 'Methodology'],
            },
            actions: [
              {
                title: ['审定发布/撤下', 'Publish or withdraw'],
                route: 'industry-reports/{id}/status',
                method: 'post',
                permission,
                idempotent: true,
                fields: ['status'],
              },
            ],
          }}
        />
      </Space>
    </PageContainer>
  );
}
