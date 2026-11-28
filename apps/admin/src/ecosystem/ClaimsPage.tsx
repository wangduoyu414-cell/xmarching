import { PageContainer } from '@ant-design/pro-components';
import { Alert, Button, Space, Tabs } from 'antd';
import { useState } from 'react';
import { call, client } from '../api';
import { useApiErrorHandler } from '../errors';
import { useI18n } from '../i18n';
import { ResourceTable, type Action, type Resource } from '../management/Resources';
import type { Row } from '../management/model';

const permission = 'ecosystem_claims:write';
function resource(kind: 'claims' | 'verifications'): Resource {
  const actions: Action[] = (['APPROVE', 'REJECT'] as const).map((decision) => ({
    title: decision === 'APPROVE' ? ['通过', 'Approve'] : ['拒绝', 'Reject'],
    route: kind + '/{id}/review',
    method: 'post',
    permission,
    idempotent: true,
    fields: decision === 'APPROVE' && kind === 'verifications' ? ['reason', 'validTo'] : ['reason'],
    prepare: (row) => ({ version: row.version, decision }),
    allowed: (row) =>
      ['PENDING', ...(kind === 'claims' ? ['DISPUTED'] : [])].includes(String(row.status)),
  }));
  actions.push({
    title: ['撤销', 'Revoke'],
    route: kind + '/{id}/revoke',
    method: 'post',
    permission,
    idempotent: true,
    fields: ['reason'],
    prepare: (row) => ({ version: row.version }),
    allowed: (row) => ['APPROVED', 'EXPIRED'].includes(String(row.status)),
  });
  return {
    list: kind,
    detail: kind + '/{id}',
    columns:
      kind === 'claims'
        ? ['subjectType', 'subjectLabel', 'applicantName', 'status', 'createdAt']
        : ['type', 'subjectLabel', 'applicantName', 'status', 'validTo', 'createdAt'],
    filters: ['status'],
    actions,
  };
}
function Evidence({ row }: { row: Row }) {
  const [links, setLinks] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState<string>();
  const error = useApiErrorHandler(),
    { pick } = useI18n();
  const ids = Array.isArray(row.evidenceFileIds)
    ? row.evidenceFileIds.filter((id): id is string => typeof id === 'string')
    : [];
  const open = async (id: string) => {
    setBusy(id);
    try {
      const file = await call(() =>
        client.GET('/api/admin/v1/files/{id}/url', { params: { path: { id } } }),
      );
      setLinks((old) => ({ ...old, [id]: file.url }));
    } catch (e) {
      error(e);
    } finally {
      setBusy(undefined);
    }
  };
  return (
    <Space wrap>
      {ids.map((id, i) =>
        links[id] ? (
          <a key={id} href={links[id]} target="_blank" rel="noreferrer">
            {pick(['打开材料', 'Open evidence'])} {i + 1}
          </a>
        ) : (
          <Button key={id} loading={busy === id} onClick={() => open(id)}>
            {pick(['查看材料', 'View evidence'])} {i + 1}
          </Button>
        ),
      )}
    </Space>
  );
}
export function ClaimsPage() {
  const { pick } = useI18n();
  return (
    <PageContainer title={pick(['认证与认领', 'Verification and claims'])}>
      <Alert
        type="info"
        showIcon
        message={pick([
          '认领通过会授予档案管理权限；撤销只回收该次认领新增的权限。认领登记只记录意向。',
          'Approved claims grant archive management. Revocation removes only authority granted by that claim. Intent registrations grant no authority.',
        ])}
      />
      <Tabs
        destroyOnHidden
        items={[
          {
            key: 'claims',
            label: pick(['档案认领', 'Claims']),
            children: (
              <ResourceTable
                resource={resource('claims')}
                rowChildren={(row) => <Evidence row={row} />}
              />
            ),
          },
          {
            key: 'verifications',
            label: pick(['认证审核', 'Verifications']),
            children: (
              <ResourceTable
                resource={resource('verifications')}
                rowChildren={(row) => <Evidence row={row} />}
              />
            ),
          },
          {
            key: 'intents',
            label: pick(['认领登记', 'Claim intents']),
            children: (
              <ResourceTable
                resource={{
                  list: 'claim-intents',
                  detail: 'claim-intents/{id}',
                  columns: [
                    'teamName',
                    'contactName',
                    'contactPhone',
                    'persona',
                    'handled',
                    'createdAt',
                  ],
                  filters: ['q', 'status'],
                  exports: 'ecosystem_claims:read',
                  actions: [
                    {
                      title: ['标记已处理', 'Mark handled'],
                      route: 'claim-intents/{id}/handle',
                      method: 'post',
                      permission,
                      fields: ['reason'],
                      idempotent: true,
                      allowed: (row) => !row.handled,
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
