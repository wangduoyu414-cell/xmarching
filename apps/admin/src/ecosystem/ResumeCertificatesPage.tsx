import { PageContainer } from '@ant-design/pro-components';
import { Alert, App, Button, DatePicker, Form, Input, Select, Space } from 'antd';
import { useState } from 'react';
import { ResourceTable } from '../management/Resources';
import { ReferenceSelect } from '../management/Fields';
import { request } from '../management/model';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useRetryKey } from './shared';
type Source = { key: string; kind: string; title: string; source: { label: string } };
export function ResumeCertificatesPage() {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message } = App.useApp(),
    retry = useRetryKey();
  const [userId, setUserId] = useState(''),
    [sources, setSources] = useState<Source[]>([]),
    [sourceKey, setSourceKey] = useState(''),
    [title, setTitle] = useState(''),
    [reason, setReason] = useState(''),
    [expiresAt, setExpiresAt] = useState<string>(),
    [busy, setBusy] = useState(false),
    [revision, setRevision] = useState(0);
  async function execute(action: () => Promise<void>) {
    setBusy(true);
    try {
      await action();
    } catch (e) {
      message.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const changeUser = (value: string) => {
    setUserId(value);
    setSources([]);
    setSourceKey('');
  };
  return (
    <PageContainer title={pick(['履历与记录证明', 'Resume certificates'])}>
      <Space direction="vertical" style={{ width: '100%' }}>
        <Alert
          showIcon
          type="info"
          message={pick([
            '仅对平台已有的有效记录签发证明；默认仅本人可见。来源变更、撤回或到期后，原证明不再有效。',
            'Certificates require current platform records and start private. Source changes, withdrawal or expiry invalidate them.',
          ])}
        />
        {can('ecosystem_graph:write') && (
          <Form layout="vertical">
            <Form.Item label={pick(['持有人', 'Holder'])}>
              {can('user:read') ? (
                <ReferenceSelect
                  resource="users"
                  value={userId}
                  labelText={pick(['用户', 'User'])}
                  onChange={(v) => changeUser(String(v ?? ''))}
                />
              ) : (
                <Input
                  value={userId}
                  onChange={(e) => changeUser(e.target.value)}
                  placeholder={pick(['持有人用户编号', 'Holder user ID'])}
                />
              )}
            </Form.Item>
            <Button
              disabled={!userId || busy}
              onClick={() =>
                execute(async () => {
                  const result = await request<{ items: Source[] }>('get', 'resumes/{userId}', {
                    keys: { userId },
                  });
                  setSources(result.items.filter((i) => i.kind !== 'CERTIFICATE'));
                  setSourceKey('');
                })
              }
            >
              {pick(['读取可核验记录', 'Load verified records'])}
            </Button>
            <Form.Item label={pick(['来源记录', 'Source record'])} required>
              <Select
                style={{ width: '100%' }}
                value={sourceKey || undefined}
                options={sources.map((s) => ({
                  value: s.key,
                  label: s.title + ' · ' + s.source.label,
                }))}
                onChange={setSourceKey}
              />
            </Form.Item>
            <Form.Item label={pick(['证明名称', 'Certificate title'])} required>
              <Input maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
            </Form.Item>
            <Form.Item label={pick(['签发依据', 'Issuance reason'])} required>
              <Input.TextArea
                rows={2}
                maxLength={500}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </Form.Item>
            <Form.Item label={pick(['有效期（可留空）', 'Expiry (optional)'])}>
              <DatePicker showTime onChange={(v) => setExpiresAt(v?.toISOString())} />
            </Form.Item>
            <Button
              type="primary"
              loading={busy}
              disabled={!sourceKey || !title.trim() || !reason.trim()}
              onClick={() =>
                execute(async () => {
                  const body = {
                    userId,
                    sourceKey,
                    title,
                    reason,
                    ...(expiresAt ? { expiresAt } : {}),
                  };
                  await request('post', 'resume-certificates', {
                    body,
                    idempotencyKey: retry(body),
                  });
                  setRevision((v) => v + 1);
                  message.success(pick(['已签发', 'Issued']));
                })
              }
            >
              {pick(['签发记录证明', 'Issue certificate'])}
            </Button>
          </Form>
        )}
        <ResourceTable
          key={revision}
          resource={{
            list: 'resume-certificates',
            columns: ['title', 'userId', 'status', 'valid', 'issuedAt', 'expiresAt'],
            filters: ['userId', 'status'],
            labels: {
              valid: ['当前可核验', 'Currently verifiable'],
              title: ['证明名称', 'Title'],
              sourceKey: ['来源记录', 'Source record'],
              issuedAt: ['签发时间', 'Issued'],
              expiresAt: ['有效期', 'Expiry'],
              issuedBy: ['签发人员', 'Issuer'],
            },
            actions: [
              {
                title: ['撤销', 'Revoke'],
                route: 'resume-certificates/{id}/revoke',
                method: 'post',
                permission: 'ecosystem_graph:write',
                idempotent: true,
                allowed: (r) => r.status === 'ACTIVE',
                fields: ['reason'],
              },
            ],
          }}
        />
      </Space>
    </PageContainer>
  );
}
