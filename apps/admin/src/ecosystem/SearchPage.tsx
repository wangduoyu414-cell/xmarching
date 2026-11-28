import { PageContainer } from '@ant-design/pro-components';
import { Alert, App, Button, Space } from 'antd';
import { useState } from 'react';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { ResourceTable } from '../management/Resources';

export function SearchPage() {
  const { can } = useAuth(),
    { pick } = useI18n(),
    { message } = App.useApp();
  const error = useApiErrorHandler(),
    [busy, setBusy] = useState(false);
  const rebuild = async () => {
    setBusy(true);
    try {
      await call(() => client.POST('/api/admin/v1/search/rebuild'));
      message.success(
        pick([
          '已安排刷新，完成后搜索结果会自动更新',
          'Refresh queued; search results will update when complete',
        ]),
      );
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };
  return (
    <PageContainer
      title={pick(['术语与搜索', 'Terms and search'])}
      extra={
        can('search:manage') ? (
          <Button loading={busy} onClick={rebuild}>
            {pick(['刷新搜索', 'Refresh search'])}
          </Button>
        ) : undefined
      }
    >
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Alert
          type="info"
          showIcon
          message={pick([
            '同义词与关联词条的启用译文用于搜索；上位词和下位词仅作分类。保存后自动刷新。',
            'Synonyms and enabled linked translations expand search. Broader and narrower terms describe classification. Saving queues a refresh.',
          ])}
        />
        <ResourceTable
          resource={{
            list: 'community-terms',
            detail: 'community-terms/{id}',
            columns: ['term', 'synonyms', 'domain', 'updatedAt'],
            write: 'ecosystem_community:write',
            filters: ['q', 'category'],
            idempotent: true,
            createPreset: () => ({ domain: 'OTHER', synonyms: [], broader: [], narrower: [] }),
          }}
        />
      </Space>
    </PageContainer>
  );
}
