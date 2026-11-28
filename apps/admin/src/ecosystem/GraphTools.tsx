import { useState } from 'react';
import { Alert, App, Button, Select, Space, Tabs, Upload } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { downloadExport } from '../api';
import { uploadFile } from '../content/content';
import { FormSheet, ResourceTable } from '../management/Resources';
import { fieldsFor, label, request, type Row } from '../management/model';

const types = ['TEAMS', 'EVENTS', 'SHOWS', 'RESULTS', 'CREDITS'];
export function GraphTools() {
  const { pick, locale } = useI18n(),
    { can } = useAuth(),
    { message } = App.useApp();
  const [kind, setKind] = useState('TEAMS'),
    [busy, setBusy] = useState(false),
    [revision, refresh] = useState(0);
  const [entityType, setEntityType] = useState('TEAM');
  const [form, setForm] = useState<'settings' | 'merge' | null>(null);
  const settings = useQuery({
    queryKey: ['backfill-settings'],
    queryFn: () => request<Row>('get', 'backfill-settings'),
  });
  const writable = can('ecosystem_graph:write');
  async function upload(file: File) {
    setBusy(true);
    try {
      const uploaded = await uploadFile(file, 'RESULT_IMPORT');
      const batch = await request<Row>('post', 'backfill-batches', {
        body: { kind, fileId: uploaded.id },
        idempotencyKey: crypto.randomUUID(),
      });
      await request('post', 'backfill-batches/{id}/preview', {
        keys: { id: String(batch.id) },
        body: {},
        idempotencyKey: crypto.randomUUID(),
      });
      refresh((n) => n + 1);
      message.success(
        pick([
          '预览已生成，请检查每行后再提交',
          'Preview ready. Review the rows before committing.',
        ]),
      );
    } catch (error) {
      message.error((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <Alert
        type="info"
        showIcon
        message={pick([
          '补录只新建草稿；已有记录和文件内重复行会跳过。先检查预览，错误行需修正后重新上传。',
          'Imports create drafts only. Existing and duplicate rows are skipped. Correct error rows before uploading again.',
        ])}
      />
      <Tabs
        items={[
          {
            key: 'batches',
            label: pick(['文件补录', 'Imports']),
            children: (
              <>
                <Space wrap>
                  <Select
                    aria-label={pick(['补录类型', 'Import type'])}
                    value={kind}
                    onChange={setKind}
                    disabled={busy}
                    options={types.map((value) => ({ value, label: label(value, locale) }))}
                  />
                  <Button
                    onClick={() =>
                      void downloadExport(
                        '/api/admin/v1/backfill-templates/' + kind,
                        {},
                        'backfill-' + kind.toLowerCase() + '.xlsx',
                      ).catch((e) => message.error(e.message))
                    }
                  >
                    {pick(['下载模板', 'Download template'])}
                  </Button>
                  {writable && (
                    <Upload
                      accept=".xlsx"
                      showUploadList={false}
                      disabled={busy}
                      beforeUpload={(file) => {
                        void upload(file);
                        return false;
                      }}
                    >
                      <Button loading={busy}>{pick(['上传并预览', 'Upload and preview'])}</Button>
                    </Upload>
                  )}
                  {writable && (
                    <Button disabled={!settings.data} onClick={() => setForm('settings')}>
                      {pick(['补录范围与提示', 'Backfill settings'])}
                    </Button>
                  )}
                </Space>
                {settings.isError && <Alert type="error" message={settings.error.message} />}
                <ResourceTable
                  key={revision}
                  resource={{
                    list: 'backfill-batches',
                    detail: 'backfill-batches/{id}',
                    columns: ['kind', 'status', 'createdAt'],
                    filters: ['status'],
                    actions: ['preview', 'commit'].map((action) => ({
                      title:
                        action === 'preview'
                          ? ['检查预览', 'Preview']
                          : ['提交补录', 'Commit import'],
                      route: 'backfill-batches/{id}/' + action,
                      method: 'post',
                      permission: 'ecosystem_graph:write',
                      fields: [],
                      idempotent: true,
                      result: true,
                      allowed: (r) =>
                        action === 'preview'
                          ? r.status !== 'COMMITTED'
                          : r.status === 'PREVIEWED' &&
                            Array.isArray(r.rows) &&
                            !r.rows.some((row: Row) => row.action === 'ERROR'),
                    })),
                  }}
                />
              </>
            ),
          },
          {
            key: 'completeness',
            label: pick(['资料缺项', 'Completeness']),
            children: (
              <>
                <Select
                  aria-label={pick(['档案类型', 'Archive type'])}
                  value={entityType}
                  onChange={setEntityType}
                  options={['TEAM', 'PERSON', 'SHOW', 'ORG', 'MUSIC'].map((value) => ({
                    value,
                    label: label(value, locale),
                  }))}
                />
                <ResourceTable
                  key={entityType}
                  resource={{
                    list: 'completeness',
                    columns: ['entityType', 'entityId', 'score', 'missingFields'],
                    filters: [],
                  }}
                  initialFilters={{ targetType: entityType }}
                />
              </>
            ),
          },
          {
            key: 'merge',
            label: pick(['合并重复档案', 'Merge duplicates']),
            children: (
              <Space direction="vertical">
                <Alert
                  type="warning"
                  showIcon
                  message={pick([
                    '合并会迁移关联并保留旧链接，不能在此撤销。保留目标档案的介绍和图片；身份、成绩或权限设置有冲突时整笔取消。',
                    'Merging moves references and preserves old links. It cannot be undone here. Target text and images are retained; conflicting identities, results or policies cancel the merge.',
                  ])}
                />
                {writable && (
                  <Button onClick={() => setForm('merge')}>
                    {pick(['选择要合并的档案', 'Choose records to merge'])}
                  </Button>
                )}
              </Space>
            ),
          },
        ]}
      />
      {form && (
        <FormSheet
          title={pick(
            form === 'settings'
              ? ['补录范围与提示', 'Backfill settings']
              : ['合并重复档案', 'Merge duplicates'],
          )}
          schema={fieldsFor(
            form === 'settings' ? 'backfill-settings' : 'entities/merge',
            form === 'settings' ? 'put' : 'post',
          )}
          initial={form === 'settings' ? settings.data! : { entityType: 'TEAM', sourceIds: [] }}
          submit={async (input) => {
            const result = await request(
              form === 'settings' ? 'put' : 'post',
              form === 'settings' ? 'backfill-settings' : 'entities/merge',
              {
                body:
                  form === 'settings'
                    ? {
                        yearFrom: input.yearFrom,
                        yearTo: input.yearTo,
                        eventSlugs: input.eventSlugs,
                        note: input.note,
                      }
                    : input,
                idempotencyKey: crypto.randomUUID(),
              },
            );
            await settings.refetch();
            refresh((n) => n + 1);
            return result;
          }}
          close={() => setForm(null)}
        />
      )}
    </>
  );
}
